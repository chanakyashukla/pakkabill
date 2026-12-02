/**
 * PakkaBill — DT-01 Revision: TrueType font reader (phase 7 font requirements).
 *
 * Reads the metrics and character map needed to embed a TrueType font as a
 * CIDFontType2 (FontFile2) with Identity-H encoding and a ToUnicode CMap, so
 * documents carry real Unicode text — selectable, searchable, extractable —
 * including ₹ (U+20B9), bullets and Devanagari. Zero dependencies.
 *
 * This module reads fonts; it never modifies them.
 */
import fs from 'node:fs';

/** Load a single-font TrueType file (.ttf). Collections (.ttc) are not needed. */
export function loadFont(fontPath) {
  const data = new Uint8Array(fs.readFileSync(fontPath));
  if (data[0] !== 0x00 || data[1] !== 0x01) throw new Error('Not a TrueType (glyf) font: ' + fontPath);
  const numTables = u16(data, 4);
  const tables = {};
  for (let i = 0; i < numTables; i++) {
    const p = 12 + i * 16;
    const tag = String.fromCharCode(data[p], data[p + 1], data[p + 2], data[p + 3]);
    tables[tag] = { off: u32(data, p + 8), len: u32(data, p + 12) };
  }
  for (const need of ['head', 'hhea', 'maxp', 'hmtx', 'cmap']) {
    if (!tables[need]) throw new Error('Font missing table ' + need);
  }

  const unitsPerEm = u16(data, tables.head.off + 18);
  const numGlyphs = u16(data, tables.maxp.off + 4);
  const numberOfHMetrics = u16(data, tables.hhea.off + 34);
  const bbox = [i16(data, tables.head.off + 36), i16(data, tables.head.off + 38),
    i16(data, tables.head.off + 40), i16(data, tables.head.off + 42)];
  const ascent = i16(data, tables.hhea.off + 4);
  const descent = i16(data, tables.hhea.off + 6);

  // hmtx: numberOfHMetrics full entries, then trailing lsb-only entries
  const advances = new Uint16Array(numGlyphs);
  const h = tables.hmtx.off;
  for (let i = 0; i < numGlyphs; i++) {
    advances[i] = i < numberOfHMetrics ? u16(data, h + i * 4) : u16(data, h + (numberOfHMetrics - 1) * 4);
  }

  // cmap: prefer a Unicode (3,1) or (3,10) subtable, else (0,x)
  const charToGid = new Map();
  const cmapOff = tables.cmap.off;
  const nSub = u16(data, cmapOff + 2);
  const subs = [];
  for (let i = 0; i < nSub; i++) {
    const p = cmapOff + 4 + i * 8;
    subs.push({ pid: u16(data, p), eid: u16(data, p + 2), off: cmapOff + u32(data, p + 4) });
  }
  const pick = (pid, eid) => subs.find((s) => s.pid === pid && s.eid === eid);
  const sub = pick(3, 1) || pick(3, 10) || pick(0, 3) || pick(0, 4) || pick(1, 0) || subs[0];
  parseCmap(data, sub.off, charToGid);

  const font = {
    data, unitsPerEm, numGlyphs, advances, charToGid, path: fontPath, bbox, ascent, descent,
    gidFor(ch) { return charToGid.get(ch.codePointAt(0)) || 0; },
    has(ch) { return (charToGid.get(ch.codePointAt(0)) || 0) !== 0; },
    /** Advance width of a glyph in 1/1000 em units. */
    advanceUnits(gid) {
      return Math.round((advances[gid] / unitsPerEm) * 1000);
    },
  };
  return font;
}

function parseCmap(data, off, out) {
  const fmt = u16(data, off);
  if (fmt === 4) {
    const segX2 = u16(data, off + 6);
    const seg = segX2 / 2;
    const endO = off + 14;
    const startO = endO + segX2 + 2;
    const deltaO = startO + segX2;
    const rangeO = deltaO + segX2;
    for (let s = 0; s < seg; s++) {
      const end = u16(data, endO + s * 2);
      const start = u16(data, startO + s * 2);
      const delta = i16(data, deltaO + s * 2);
      const rangeOff = u16(data, rangeO + s * 2);
      for (let c = start; c <= end && c !== 0xffff; c++) {
        let gid;
        if (rangeOff === 0) gid = (c + delta) & 0xffff;
        else {
          const gi = rangeO + s * 2 + rangeOff + (c - start) * 2;
          if (gi + 1 >= data.length) continue;
          gid = u16(data, gi);
          if (gid !== 0) gid = (gid + delta) & 0xffff;
        }
        if (gid) out.set(c, gid);
      }
    }
  } else if (fmt === 6) {
    const first = u16(data, off + 6);
    const count = u16(data, off + 8);
    for (let i = 0; i < count; i++) {
      const gid = u16(data, off + 10 + i * 2);
      if (gid) out.set(first + i, gid);
    }
  } else if (fmt === 12) {
    const groups = u32(data, off + 12);
    for (let g = 0; g < groups; g++) {
      const p = off + 16 + g * 12;
      const start = u32(data, p);
      const end = u32(data, p + 4);
      const startGid = u32(data, p + 8);
      for (let c = start; c <= end && c - start < 20000; c++) {
        out.set(c, startGid + (c - start));
      }
    }
  } else {
    throw new Error('Unsupported cmap format ' + fmt);
  }
}

const u16 = (d, o) => (d[o] << 8) | d[o + 1];
const i16 = (d, o) => { const v = (d[o] << 8) | d[o + 1]; return v > 0x7fff ? v - 0x10000 : v; };
const u32 = (d, o) => ((d[o] << 24) | (d[o + 1] << 16) | (d[o + 2] << 8) | d[o + 3]) >>> 0;
