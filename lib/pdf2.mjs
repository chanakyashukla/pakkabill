/**
 * PakkaBill — DT-01 Revision: PDF engine v2 (Unicode, content-driven).
 *
 * Genuine server-side PDF 1.4 generation with EMBEDDED TrueType fonts:
 *  - CIDFontType2 (FontFile2, Flate) + Identity-H encoding + ToUnicode CMap,
 *    so text is real Unicode: selectable, searchable and extractable,
 *    including ₹ (U+20B9), bullets and Devanagari names.
 *  - Coverage-based font runs: every character is drawn with a font that
 *    actually contains its glyph — nothing is silently substituted.
 *  - Minimal Devanagari shaping: pre-base matras (ि े ै) are reordered before
 *    their base cluster (full conjunct shaping needs HarfBuzz — see report).
 *  - Content-driven layout support: callers flow content with their own cursor;
 *    this module provides accurate measurement so nothing overlaps.
 *
 * The v0.1 engine (lib/pdf.mjs) is preserved untouched for rollback.
 */
import zlib from 'node:zlib';

export const PAGE_W = 595.28; // A4 points
export const PAGE_H = 841.89;

export function hexRgb(hex) {
  const n = parseInt(hex.replace('#', ''), 16);
  return `${((n >> 16) & 255) / 255} ${((n >> 8) & 255) / 255} ${(n & 255) / 255}`;
}

// ------------------------------------------------- Devanagari pre-base matras
// Codepoints that are visually placed BEFORE their base consonant cluster.
const PRE_BASE_MATRAS = new Set([0x093f, 0x0947, 0x0948, 0x094b, 0x094c]); // ि े ै ो ौ
const CONSONANT = (c) => (c >= 0x0915 && c <= 0x0939) || (c >= 0x0958 && c <= 0x095f) || (c >= 0x0978 && c <= 0x097f);
const NUKTA_VIRAMA = (c) => c === 0x093c || c === 0x094d;

/**
 * Reorder pre-base matras before their base cluster (logical → visual order).
 * Returns a new array of codepoints.
 */
export function shapeDevanagari(codepoints) {
  const out = codepoints.slice();
  for (let i = 0; i < out.length; i++) {
    if (!PRE_BASE_MATRAS.has(out[i])) continue;
    // walk back over the base cluster: [consonant|nukta|virama]* consonant [nukta]
    let j = i - 1;
    while (j >= 0 && NUKTA_VIRAMA(out[j])) j--;
    if (j >= 0 && CONSONANT(out[j])) {
      let start = j;
      while (start - 1 >= 0 && (CONSONANT(out[start - 1]) || NUKTA_VIRAMA(out[start - 1]))) {
        start--;
        while (start >= 0 && NUKTA_VIRAMA(out[start])) start--;
      }
      start = Math.max(0, start);
      const [matra] = out.splice(i, 1);
      out.splice(start, 0, matra);
    }
  }
  return out;
}

// ------------------------------------------------------------- canvas
export class PdfCanvas2 {
  constructor() {
    this.pages = [[]];
    this.images = new Map();
    this.fonts = new Map(); // name -> { font, used: Map<gid, codepoint> }
    this.title = 'PakkaBill';
    this.author = 'PakkaBill';
  }

  get ops() { return this.pages[this.pages.length - 1]; }
  newPage() { this.pages.push([]); }

  /**
   * Register an embedded font.
   * @param {string} name  resource name, e.g. 'F1'
   * @param {object} font  from ttf.loadFont()
   */
  addFont(name, font) {
    this.fonts.set(name, { font, used: new Map() });
    return name;
  }

  /**
   * Resolve which registered font draws each character (coverage-based).
   * Returns [{ fontName, chars: number[] }] runs. `preferred` wins when it has
   * the glyph; otherwise the first font with the glyph; otherwise the preferred
   * font draws .notdef and the char is reported via `missing`.
   */
  _runs(chars, preferred) {
    const names = [...this.fonts.keys()];
    const first = this.fonts.has(preferred) ? preferred : names[0];
    const runs = [];
    let missing = false;
    for (const cp of chars) {
      let pick = null;
      if (this.fonts.get(first).font.has(String.fromCodePoint(cp))) pick = first;
      else {
        for (const n of names) {
          if (n !== first && this.fonts.get(n).font.has(String.fromCodePoint(cp))) { pick = n; break; }
        }
        if (!pick) { pick = first; missing = true; }
      }
      const last = runs[runs.length - 1];
      if (last && last.fontName === pick) last.chars.push(cp);
      else runs.push({ fontName: pick, chars: [cp] });
    }
    return { runs, missing };
  }

  /** Advance width of shaped text in points. */
  textWidth(str, size, fontName) {
    const cps = shapeDevanagari([...String(str ?? '')].map((c) => c.codePointAt(0)));
    let w = 0;
    for (const { fontName: fn, chars } of this._runs(cps, fontName).runs) {
      const f = this.fonts.get(fn).font;
      for (const cp of chars) w += f.advanceUnits(f.gidFor(String.fromCodePoint(cp))) / 1000 * size;
    }
    return w;
  }

  /**
   * Draw Unicode text at (x, baseline). align: left|center|right.
   * Returns the width drawn. Sets `this.missingGlyphs = true` if any character
   * had to fall back to .notdef (honesty flag for the caller).
   */
  text(str, x, y, opts = {}) {
    const size = opts.size || 9;
    const fontName = opts.font || 'F1';
    const color = opts.color || '0 0 0';
    const align = opts.align || 'left';
    const raw = String(str ?? '');
    const cps = shapeDevanagari([...raw].map((c) => c.codePointAt(0)));
    const { runs, missing } = this._runs(cps, fontName);
    if (missing) this.missingGlyphs = true;

    let width = 0;
    for (const run of runs) {
      const f = this.fonts.get(run.fontName).font;
      for (const cp of run.chars) width += f.advanceUnits(f.gidFor(String.fromCodePoint(cp))) / 1000 * size;
    }
    let cursor = align === 'right' ? x - width : align === 'center' ? x - width / 2 : x;

    for (const run of runs) {
      const reg = this.fonts.get(run.fontName);
      const f = reg.font;
      let hex = '';
      let runW = 0;
      for (const cp of run.chars) {
        const ch = String.fromCodePoint(cp);
        const gid = f.gidFor(ch);
        reg.used.set(gid, cp);
        hex += gid.toString(16).padStart(4, '0');
        runW += f.advanceUnits(gid) / 1000 * size;
      }
      this.ops.push('BT');
      this.ops.push('/' + run.fontName + ' ' + size.toFixed(2) + ' Tf');
      this.ops.push(color + ' rg');
      this.ops.push('1 0 0 1 ' + cursor.toFixed(2) + ' ' + y.toFixed(2) + ' Tm');
      this.ops.push('<' + hex + '> Tj');
      this.ops.push('ET');
      cursor += runW;
    }
    return width;
  }

  rect(x, y, w, h, color) {
    this.ops.push(color + ' rg');
    this.ops.push(x.toFixed(2) + ' ' + y.toFixed(2) + ' ' + w.toFixed(2) + ' ' + h.toFixed(2) + ' re f');
  }

  line(x1, y1, x2, y2, color = '0.8 0.8 0.8', width = 0.6) {
    this.ops.push(color + ' RG');
    this.ops.push(width.toFixed(2) + ' w');
    this.ops.push(x1.toFixed(2) + ' ' + y1.toFixed(2) + ' m');
    this.ops.push(x2.toFixed(2) + ' ' + y2.toFixed(2) + ' l S');
  }

  registerImage(name, img) {
    this.images.set(name, {
      name, width: img.width, height: img.height,
      data: zlib.deflateSync(Buffer.from(img.pixels)),
    });
    return name;
  }

  drawImage(name, x, yTop, w, h) {
    this.ops.push('q');
    this.ops.push(w.toFixed(2) + ' 0 0 ' + h.toFixed(2) + ' ' + x.toFixed(2) + ' ' + yTop.toFixed(2) + ' cm');
    this.ops.push('/' + name + ' Do');
    this.ops.push('Q');
  }

  /** QR matrix drawn as vector runs — sharp at any resolution. */
  drawQr(qr, x, yTop, moduleSize) {
    const dark = hexRgb('#14231b');
    // quiet zone: bottom edge sits one margin below the lowest module so the
    // white box never extends above the QR area (it used to paint over notes)
    this.rect(x - moduleSize * 2, yTop - (qr.size + 2) * moduleSize,
      (qr.size + 4) * moduleSize, (qr.size + 4) * moduleSize, '1 1 1');
    for (let row = 0; row < qr.size; row++) {
      let run = 0;
      for (let col = 0; col <= qr.size; col++) {
        const isDark = col < qr.size && qr.modules[row * qr.size + col];
        if (isDark) run++;
        else if (run) {
          this.rect(x + (col - run) * moduleSize, yTop - (row + 1) * moduleSize,
            run * moduleSize, moduleSize, dark);
          run = 0;
        }
      }
    }
  }

  addFooters(draw) {
    this.pages.forEach((ops, i) => {
      const saved = this.pages;
      this.pages = [ops];
      draw(i + 1, saved.length);
      this.pages = saved;
    });
  }

  // ---------------------------------------------------------- serialisation
  toBytes() {
    const objects = [];
    const add = (body) => { objects.push(body); return objects.length; };

    // ---- fonts: Type0 + CIDFontType2 + descriptor + FontFile2 + ToUnicode
    const fontNums = new Map();
    for (const [name, reg] of this.fonts) {
      const f = reg.font;
      const fileData = zlib.deflateSync(Buffer.from(f.data));
      const fontFileNum = add([
        '<< /Length ' + fileData.length + ' /Filter /FlateDecode /Length1 ' + f.data.length + ' >>\nstream\n',
        fileData, '\nendstream',
      ]);
      const scale = 1000 / f.unitsPerEm;
      const bbox = f.bbox.map((v) => Math.round(v * scale));
      const descNum = add(
        '<< /Type /FontDescriptor /FontName /' + name + '0 /Flags 32 /FontBBox [' + bbox.join(' ') +
        '] /ItalicAngle 0 /Ascent ' + Math.round(f.ascent * scale) + ' /Descent ' + Math.round(f.descent * scale) +
        ' /CapHeight ' + Math.round(f.ascent * scale * 0.7) + ' /StemV 80 /FontFile2 ' + fontFileNum + ' 0 R >>',
      );
      // W array: [gid [width]] entries for used glyphs + default DW 1000
      const wParts = [];
      for (const gid of new Set([...reg.used.keys()])) {
        wParts.push(gid + ' [' + f.advanceUnits(gid) + ']');
      }
      const cidNum = add(
        '<< /Type /Font /Subtype /CIDFontType2 /BaseFont /' + name + '0 /CIDSystemInfo ' +
        '<< /Registry (Adobe) /Ordering (Identity) /Supplement 0 >>' +
        ' /FontDescriptor ' + descNum + ' 0 R /DW 1000 /W [' + wParts.join(' ') + '] /CIDToGIDMap /Identity >>',
      );
      // ToUnicode CMap
      const entries = [...reg.used.entries()].sort((a, b) => a[0] - b[0]);
      let cmap = '/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n' +
        '/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n' +
        '/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n' +
        '1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n';
      for (let i = 0; i < entries.length; i += 100) {
        const chunk = entries.slice(i, i + 100);
        cmap += chunk.length + ' beginbfchar\n';
        for (const [gid, cp] of chunk) {
          const uni = [...String.fromCodePoint(cp)].map((c) => c.codePointAt(0).toString(16).padStart(4, '0')).join('');
          cmap += '<' + gid.toString(16).padStart(4, '0') + '> <' + uni + '>\n';
        }
        cmap += 'endbfchar\n';
      }
      cmap += 'endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend';
      const tuNum = add('<< /Length ' + cmap.length + ' >>\nstream\n' + cmap + '\nendstream');
      fontNums.set(name, add(
        '<< /Type /Font /Subtype /Type0 /BaseFont /' + name + '0 /Encoding /Identity-H ' +
        '/DescendantFonts [' + cidNum + ' 0 R] /ToUnicode ' + tuNum + ' 0 R >>',
      ));
    }

    const contentNums = this.pages.map((ops) => {
      const stream = ops.join('\n');
      return add('<< /Length ' + stream.length + ' >>\nstream\n' + stream + '\nendstream');
    });

    const imageNums = [];
    for (const img of this.images.values()) {
      imageNums.push(add([
        '<< /Type /XObject /Subtype /Image /Width ' + img.width + ' /Height ' + img.height +
        ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length ' + img.data.length +
        ' >>\nstream\n', img.data, '\nendstream',
      ]));
    }
    let xobjects = '';
    if (imageNums.length) {
      const names = [...this.images.keys()];
      xobjects = ' /XObject << ' + names.map((n, i) => '/' + n + ' ' + imageNums[i] + ' 0 R').join(' ') + ' >>';
    }
    const fontRes = [...fontNums.entries()].map(([n, num]) => '/' + n + ' ' + num + ' 0 R').join(' ');

    const pageNums = this.pages.map((_, i) => add(
      '<< /Type /Page /Parent 0 /MediaBox [0 0 ' + PAGE_W + ' ' + PAGE_H + '] /Contents ' +
      contentNums[i] + ' 0 R /Resources << /Font << ' + fontRes + ' >>' + xobjects + ' >> >>',
    ));
    const pagesNum = add('<< /Type /Pages /Kids [' + pageNums.map((n) => n + ' 0 R').join(' ') +
      '] /Count ' + pageNums.length + ' >>');
    pageNums.forEach((n) => {
      objects[n - 1] = objects[n - 1].replace('/Parent 0', '/Parent ' + pagesNum + ' 0 R');
    });
    const catalogNum = add('<< /Type /Catalog /Pages ' + pagesNum + ' 0 R >>');
    const infoNum = add('<< /Title ' + infoStr(this.title) + ' /Author ' + infoStr(this.author) +
      ' /Creator (PakkaBill DT-01-R PDF engine v2) >>');

    const chunks = [];
    let offset = 0;
    const push = (data) => {
      const buf = typeof data === 'string' ? Buffer.from(data, 'latin1') : data;
      chunks.push(buf);
      offset += buf.length;
    };
    push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
    const xref = [];
    objects.forEach((body, i) => {
      xref.push(offset);
      push((i + 1) + ' 0 obj\n');
      if (typeof body === 'string') push(body);
      else body.forEach((part) => push(part));
      push('\nendobj\n');
    });
    const xrefStart = offset;
    let xrefTable = 'xref\n0 ' + (objects.length + 1) + '\n0000000000 65535 f \n';
    xref.forEach((o) => { xrefTable += String(o).padStart(10, '0') + ' 00000 n \n'; });
    push(xrefTable);
    push('trailer\n<< /Size ' + (objects.length + 1) + ' /Root ' + catalogNum + ' 0 R /Info ' +
      infoNum + ' 0 R >>\nstartxref\n' + xrefStart + '\n%%EOF\n');
    return Buffer.concat(chunks);
  }
}

/** Info-dictionary string: ASCII literal, or UTF-16BE hex when Unicode
 *  (a plain escape would mangle em dashes into '?' in document titles). */
function escStr(s) {
  return String(s ?? '').replace(/[\\()]/g, (c) => '\\' + c).replace(/[^\x20-\x7e]/g, '?');
}
function infoStr(s) {
  const str = String(s ?? '');
  if (/^[\x20-\x7e]*$/.test(str)) return '(' + escStr(str) + ')';
  const hex = [...str].map((ch) => ch.codePointAt(0).toString(16).padStart(4, '0')).join('');
  return '<FEFF' + hex + '>';
}
