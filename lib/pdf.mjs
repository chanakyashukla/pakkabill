/**
 * PakkaBill — DT-01 server-side PDF generation engine.
 *
 * Self-written PDF 1.4 writer (DR-040 project convention: zero dependencies).
 * Text is drawn with the Base-14 Helvetica / Helvetica-Bold fonts using
 * WinAnsiEncoding (correctly referenced, not embedded); the rupee sign U+20B9
 * has no WinAnsi byte and is drawn as a vector path, exactly as the DR-040
 * engine does, so amounts remain correct and printable. The approved logo is
 * embedded as a Flate-compressed RGB image XObject (decoded from the project's
 * own PNG asset — never redrawn or substituted). QR codes are drawn as vector
 * rectangles: resolution-independent and razor sharp in print.
 *
 * Provenance: the text metrics, WinAnsi mapping, rupee vector glyph and xref
 * assembly techniques follow 02_Application/js/output/pdf.js (DR-040) which
 * remains untouched.
 */
import zlib from 'node:zlib';

export const PAGE_W = 595.28; // A4 in points
export const PAGE_H = 841.89;

// ------------------------------------------- Adobe core advance widths (1/1000 em)
const HELV = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278,
  556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556,
  1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778,
  667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556,
  333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556,
  556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
];
const HELV_BOLD = [
  278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278,
  556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611,
  975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778,
  667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556,
  333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611,
  611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584,
];
const WINANSI = {
  0x2013: 0x96, 0x2014: 0x97, 0x2018: 0x91, 0x2019: 0x92, 0x201c: 0x93,
  0x201d: 0x94, 0x2026: 0x85, 0x20ac: 0x80, 0x00a0: 0x20, 0x00b7: 0xb7, 0x2212: 0x2d,
};
const RUPEE = 0x20b9;

export function hexRgb(hex) {
  const n = parseInt(hex.replace('#', ''), 16);
  return `${((n >> 16) & 255) / 255} ${((n >> 8) & 255) / 255} ${(n & 255) / 255}`;
}

function widthsFor(font) {
  return font === 'F2' ? HELV_BOLD : HELV;
}

export function textWidth(str, size, font = 'F1') {
  const W = widthsFor(font);
  let units = 0;
  for (const ch of String(str)) {
    const code = ch.codePointAt(0);
    if (code === RUPEE) units += 500;
    else if (code >= 32 && code <= 126) units += W[code - 32];
    else if (WINANSI[code]) units += 500;
    else units += 556;
  }
  return (units / 1000) * size;
}

/** Wrap text to a max width (points), breaking on spaces. Honours explicit \n. */
export function wrapText(str, size, maxWidth, font = 'F1') {
  const out = [];
  for (const para of String(str ?? '').split('\n')) {
    let line = '';
    for (const word of para.split(' ')) {
      const probe = line ? line + ' ' + word : word;
      if (textWidth(probe, size, font) <= maxWidth || !line) line = probe;
      else { out.push(line); line = word; }
    }
    out.push(line);
  }
  return out;
}

function escBytes(bytes) {
  let out = '';
  for (const b of bytes) {
    const c = String.fromCharCode(b);
    if (c === '(' || c === ')' || c === '\\') out += '\\' + c;
    else if (b < 32 || b > 126) out += '\\' + b.toString(8).padStart(3, '0');
    else out += c;
  }
  return out;
}

function toBytes(str) {
  const out = [];
  for (const ch of String(str)) {
    const code = ch.codePointAt(0);
    if (code === RUPEE) continue; // vector glyph
    if (code >= 32 && code <= 126) out.push(code);
    else if (WINANSI[code]) out.push(WINANSI[code]);
    else if (code <= 0xff) out.push(code);
    else out.push(0x3f); // '?' — outside the WinAnsi route (see documents.mjs detect)
  }
  return out;
}

/** TRUE when the string needs glyphs the Base-14 route cannot draw (DR-050 rule). */
export function isOutsideWinAnsi(str) {
  for (const ch of String(str ?? '')) {
    const code = ch.codePointAt(0);
    if (code === RUPEE) continue;
    if (code > 0xff && !WINANSI[code]) return true;
  }
  return false;
}

// ------------------------------------------------------------- canvas
export class PdfCanvas {
  constructor() {
    this.pages = [[]];
    this.images = new Map();
    this.title = 'PakkaBill';
    this.author = 'PakkaBill';
  }

  get ops() { return this.pages[this.pages.length - 1]; }

  newPage() { this.pages.push([]); }

  /** Draw text at (x, baseline). align: left | center | right. */
  text(str, x, y, opts = {}) {
    const size = opts.size || 9;
    const font = opts.font || 'F1';
    const color = opts.color || '0 0 0';
    const align = opts.align || 'left';
    const raw = String(str ?? '');
    const width = textWidth(raw, size, font);
    let cursor = align === 'right' ? x - width : align === 'center' ? x - width / 2 : x;
    const ops = this.ops;

    const openText = () => {
      ops.push('BT');
      ops.push('/' + font + ' ' + size.toFixed(2) + ' Tf');
      ops.push(color + ' rg');
      ops.push('1 0 0 1 ' + cursor.toFixed(2) + ' ' + y.toFixed(2) + ' Tm');
    };
    const rupee = (chCursor, ch) => {
      ops.push('ET');
      chCursor = this._drawRupee(chCursor, y, size, color);
      openText();
      return chCursor;
    };

    openText();
    let buffer = '';
    const flush = () => {
      if (buffer) {
        ops.push('(' + escBytes(toBytes(buffer)) + ') Tj');
        buffer = '';
      }
    };
    for (const ch of raw) {
      if (ch.codePointAt(0) === RUPEE) {
        flush();
        cursor = rupee(cursor, ch);
      } else {
        buffer += ch;
        cursor += textWidth(ch, size, font);
      }
    }
    flush();
    ops.push('ET');
    return cursor;
  }

  // ₹ as a vector path (DR-040 technique). Returns advance width.
  _drawRupee(x, baseline, size, color) {
    const h = size * 0.72;
    const top = baseline + h * 0.72;
    const mid = baseline + h * 0.36;
    const w = size * 0.5;
    const stemX = x + w * 0.18;
    const lw = Math.max(0.4, size / 14);
    const ops = this.ops;
    ops.push(color + ' RG');
    ops.push(lw.toFixed(2) + ' w');
    ops.push('1 J');
    ops.push('1 j');
    ops.push(stemX.toFixed(2) + ' ' + top.toFixed(2) + ' m');
    ops.push((x + w).toFixed(2) + ' ' + top.toFixed(2) + ' l S');
    ops.push(x.toFixed(2) + ' ' + mid.toFixed(2) + ' m');
    ops.push((x + w).toFixed(2) + ' ' + mid.toFixed(2) + ' l S');
    ops.push(stemX.toFixed(2) + ' ' + top.toFixed(2) + ' m');
    ops.push(stemX.toFixed(2) + ' ' + (baseline + h * 0.06).toFixed(2) + ' l S');
    ops.push(stemX.toFixed(2) + ' ' + (top - h * 0.16).toFixed(2) + ' m');
    ops.push((x + w * 0.55).toFixed(2) + ' ' + (top - h * 0.16).toFixed(2) + ' l S');
    ops.push(stemX.toFixed(2) + ' ' + mid.toFixed(2) + ' m');
    ops.push((x + w * 0.92).toFixed(2) + ' ' + (baseline + h * 0.04).toFixed(2) + ' l S');
    return w;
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

  /** Register a decoded RGB image; returns its resource name. */
  registerImage(name, img) {
    this.images.set(name, {
      name,
      width: img.width,
      height: img.height,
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

  /** Draw a QR matrix (from lib/qr.mjs) with its top-left corner at (x, yTop). */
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
          this.rect(
            x + (col - run) * moduleSize,
            yTop - (row + 1) * moduleSize,
            run * moduleSize, moduleSize, dark,
          );
          run = 0;
        }
      }
    }
  }

  /** Append footer ops to every page once the page count is known. */
  addFooters(draw) {
    this.pages.forEach((ops, i) => {
      const saved = this.pages;
      this.pages = [ops]; // temporarily target this page's op list
      draw(i + 1, saved.length);
      this.pages = saved;
    });
  }

  toBytes() {
    const objects = [];
    const add = (body) => { objects.push(body); return objects.length; };

    const fontF1 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    const fontF2 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');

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
      const names = Array.from(this.images.keys());
      xobjects = ' /XObject << ' + names.map((n, i) => '/' + n + ' ' + imageNums[i] + ' 0 R').join(' ') + ' >>';
    }

    const pageNums = this.pages.map((_, i) => add(
      '<< /Type /Page /Parent 0 /MediaBox [0 0 ' + PAGE_W + ' ' + PAGE_H + '] /Contents ' +
      contentNums[i] + ' 0 R /Resources << /Font << /F1 ' + fontF1 + ' 0 R /F2 ' + fontF2 + ' 0 R >>' +
      xobjects + ' >> >>',
    ));
    const pagesNum = add('<< /Type /Pages /Kids [' + pageNums.map((n) => n + ' 0 R').join(' ') +
      '] /Count ' + pageNums.length + ' >>');
    pageNums.forEach((n) => {
      objects[n - 1] = objects[n - 1].replace('/Parent 0', '/Parent ' + pagesNum + ' 0 R');
    });
    const catalogNum = add('<< /Type /Catalog /Pages ' + pagesNum + ' 0 R >>');
    const infoNum = add('<< /Title (' + escBytes(toBytes(this.title)) + ') /Author (' +
      escBytes(toBytes(this.author)) + ') /Creator (PakkaBill DT-01 PDF engine) >>');

    // ---- serialise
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
