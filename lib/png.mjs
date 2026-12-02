/**
 * PakkaBill — minimal PNG decoder + box-filter downscaler (DT-01).
 *
 * Decodes PNG to8-bit RGB for PDF image XObjects. Handles colour types
 * 0 (grayscale), 2 (RGB), 3 (palette, with tRNS transparency), 4
 * (grayscale+alpha) and 6 (RGBA, composited on white) at bit depths 8
 * and 16 (16-bit samples are reduced to their high byte), plus PNG
 * filters 0-4. Interlaced PNGs are rejected — the upload pipeline
 * normalises every logo through sips, which de-interlaces.
 * Zero dependencies (node:zlib only).
 */
import zlib from 'node:zlib';

/**
 * @param {Uint8Array} bytes PNG file bytes
 * @returns {{width:number, height:number, pixels:Uint8Array}} RGB pixels
 */
export function decodePng(bytes) {
  if (bytes[0] !== 0x89 || bytes[1] !== 0x50) throw new Error('Not a PNG');
  let at = 8;
  let width = 0, height = 0, bitDepth = 0, colorType = 0;
  const idat = [];
  let palette = null;
  let trns = null;
  while (at < bytes.length) {
    const len = (bytes[at] << 24) | (bytes[at + 1] << 16) | (bytes[at + 2] << 8) | bytes[at + 3];
    const type = String.fromCharCode(bytes[at + 4], bytes[at + 5], bytes[at + 6], bytes[at + 7]);
    const data = bytes.subarray(at + 8, at + 8 + len);
    if (type === 'IHDR') {
      width = (data[0] << 24) | (data[1] << 16) | (data[2] << 8) | data[3];
      height = (data[4] << 24) | (data[5] << 16) | (data[6] << 8) | data[7];
      bitDepth = data[8];
      colorType = data[9];
      if (data[12] !== 0) throw new Error('Interlaced PNG not supported');
      if ((bitDepth !== 8 && bitDepth !== 16) || ![0, 2, 3, 4, 6].includes(colorType)) {
        throw new Error(`Unsupported PNG (depth ${bitDepth}, colour ${colorType})`);
      }
      if (colorType === 3 && bitDepth !== 8) throw new Error('Unsupported palette depth');
    } else if (type === 'PLTE') {
      palette = Buffer.from(data);
    } else if (type === 'tRNS') {
      trns = Buffer.from(data);
    } else if (type === 'IDAT') {
      idat.push(Buffer.from(data));
    } else if (type === 'IEND') {
      break;
    }
    at += 12 + len;
  }
  if (colorType === 3 && (!palette || !palette.length)) throw new Error('Palette PNG missing PLTE');
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const channels = colorType === 6 ? 4 : colorType === 4 ? 2 : colorType === 2 ? 3 : 1; // 0 and 3 -> 1
  const bps = bitDepth === 16 ? 2 : 1; // bytes per sample
  const bpp = channels * bps; // bytes per pixel = filter stride
  const stride = width * bpp;
  const out = new Uint8Array(width * height * 3);

  // un-filter scanlines (filters: 0 none, 1 sub, 2 up, 3 average, 4 paeth)
  const prev = new Uint8Array(stride);
  const line = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    for (let i = 0; i < stride; i++) line[i] = raw[y * (stride + 1) + 1 + i];
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? line[i - bpp] : 0;
      const b = prev[i];
      const c = i >= bpp ? prev[i - bpp] : 0;
      let v = line[i];
      switch (filter) {
        case 0: break;
        case 1: v = (v + a) & 0xff; break;
        case 2: v = (v + b) & 0xff; break;
        case 3: v = (v + ((a + b) >> 1)) & 0xff; break;
        case 4: {
          const p = a + b - c;
          const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
          v = (v + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 0xff;
          break;
        }
        default: throw new Error('Bad PNG filter ' + filter);
      }
      line[i] = v;
    }
    // expand to 8-bit RGB (16-bit samples: keep the high byte; alpha: composite on white)
    const base = y * width * 3;
    for (let x = 0; x < width; x++) {
      const s = x * bpp;
      let r, g, b2;
      if (colorType === 0) {
        r = g = b2 = line[s];
      } else if (colorType === 3) {
        const idx = line[s];
        const p = idx * 3;
        if (p + 2 >= palette.length) throw new Error('Palette index out of range');
        r = palette[p]; g = palette[p + 1]; b2 = palette[p + 2];
        if (trns && idx < trns.length && trns[idx] !== 255) {
          const al = trns[idx] / 255; // composite on white
          r = Math.round(r * al + 255 * (1 - al));
          g = Math.round(g * al + 255 * (1 - al));
          b2 = Math.round(b2 * al + 255 * (1 - al));
        }
      } else if (colorType === 4) {
        // grayscale + alpha:2 channels (gray, alpha) — NOT rgb+alpha
        const gr = line[s];
        const al = line[s + bps] / 255;
        r = g = b2 = Math.round(gr * al + 255 * (1 - al));
      } else {
        r = line[s]; g = line[s + bps]; b2 = line[s + 2 * bps];
        if (colorType === 6) {
          const al = line[s + 3 * bps] / 255;
          r = Math.round(r * al + 255 * (1 - al));
          g = Math.round(g * al + 255 * (1 - al));
          b2 = Math.round(b2 * al + 255 * (1 - al));
        }
      }
      out[base + x * 3] = r;
      out[base + x * 3 + 1] = g;
      out[base + x * 3 + 2] = b2;
    }
    prev.set(line);
  }
  return { width, height, pixels: out };
}

/** Box-filter downscale to `targetWidth` (aspect preserved). */
export function downscale(img, targetWidth) {
  if (img.width <= targetWidth) return img;
  const scale = img.width / targetWidth;
  const targetHeight = Math.round(img.height / scale);
  const out = new Uint8Array(targetWidth * targetHeight * 3);
  for (let y = 0; y < targetHeight; y++) {
    const y0 = Math.floor(y * scale), y1 = Math.min(img.height, Math.ceil((y + 1) * scale));
    for (let x = 0; x < targetWidth; x++) {
      const x0 = Math.floor(x * scale), x1 = Math.min(img.width, Math.ceil((x + 1) * scale));
      let r = 0, g = 0, b = 0, n = 0;
      for (let yy = y0; yy < y1; yy++) {
        for (let xx = x0; xx < x1; xx++) {
          const s = (yy * img.width + xx) * 3;
          r += img.pixels[s]; g += img.pixels[s + 1]; b += img.pixels[s + 2]; n++;
        }
      }
      const d = (y * targetWidth + x) * 3;
      out[d] = Math.round(r / n); out[d + 1] = Math.round(g / n); out[d + 2] = Math.round(b / n);
    }
  }
  return { width: targetWidth, height: targetHeight, pixels: out };
}
