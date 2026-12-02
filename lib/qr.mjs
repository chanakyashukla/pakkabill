/**
 * PakkaBill — QR code encoder (DT-01).
 *
 * Self-written QR Code Model 2 encoder: byte mode, versions 1-40, error
 * correction levels L/M/Q/H. Follows ISO/IEC 18004. Zero dependencies (DR-040
 * project convention). The module outputs a plain module matrix that the PDF
 * engine draws as vector rectangles — crisp at any print size.
 *
 * Tables below (EC codewords per block, EC block counts) are the published
 * standard values of ISO/IEC 18004. Everything else — Reed-Solomon over
 * GF(2^8/0x11D), BCH(15,5)/BCH(18,6) check bits, masking and penalty scoring —
 * is computed algorithmically.
 */

// ------------------------------------------------------------- GF(2^8/0x11D)
function gfMul(x, y) {
  let z = 0;
  for (let i = 7; i >= 0; i--) {
    z = ((z << 1) ^ ((z >> 7) * 0x11d)) & 0xff;
    z ^= ((y >> i) & 1) * x;
  }
  return z;
}

function rsDivisor(degree) {
  const result = new Uint8Array(degree);
  result[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < degree; j++) {
      result[j] = gfMul(result[j], root);
      if (j + 1 < degree) result[j] ^= result[j + 1];
    }
    root = gfMul(root, 0x02);
  }
  return result;
}

function rsRemainder(data, divisor) {
  const result = new Uint8Array(divisor.length);
  for (const b of data) {
    const factor = b ^ result[0];
    result.copyWithin(0, 1);
    result[result.length - 1] = 0;
    for (let i = 0; i < divisor.length; i++) result[i] ^= gfMul(divisor[i], factor);
  }
  return result;
}

// ------------------------------------------------------------- spec tables
// [eclOrdinal][version] — ISO/IEC 18004 published values. Index 0 unused.
const ECC_PER_BLOCK = [
  [-1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
  [-1, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  [-1, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
];
const NUM_EC_BLOCKS = [
  [-1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
  [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
  [-1, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68],
  [-1, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81],
];
const ECL = { L: { ord: 0, bits: 1 }, M: { ord: 1, bits: 0 }, Q: { ord: 2, bits: 3 }, H: { ord: 3, bits: 2 } };

const MASKS = [
  (x, y) => (x + y) % 2,
  (x, y) => y % 2,
  (x, y) => x % 3,
  (x, y) => (x + y) % 3,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2,
  (x, y) => ((x * y) % 2) + ((x * y) % 3),
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2,
];
const PENALTY = { N1: 3, N2: 3, N3: 40, N4: 10 };

// ------------------------------------------------------------- helpers
function getBit(x, i) { return ((x >> i) & 1) !== 0; }

function rawDataModules(ver) {
  let result = (16 * ver + 128) * ver + 64;
  if (ver >= 2) {
    const numalign = Math.floor(ver / 7) + 2;
    result -= (25 * numalign - 10) * numalign - 55;
    if (ver >= 7) result -= 36;
  }
  return result;
}

function dataCodewords(ver, eclOrd) {
  return Math.floor(rawDataModules(ver) / 8)
    - ECC_PER_BLOCK[eclOrd][ver] * NUM_EC_BLOCKS[eclOrd][ver];
}

function alignmentPositions(ver) {
  if (ver === 1) return [];
  const numalign = Math.floor(ver / 7) + 2;
  const step = Math.floor((ver * 8 + numalign * 3 + 5) / (numalign * 4 - 4)) * 2;
  const result = [];
  for (let i = 0; i < numalign - 1; i++) result.push(0); // placeholder, filled below
  const pos = [];
  for (let i = 0; i < numalign - 1; i++) pos.push((ver * 4 + 17) - 7 - i * step);
  pos.push(6);
  return pos.reverse();
}

// ------------------------------------------------------------- encoder
/**
 * Encode text (UTF-8, byte mode) into a QR matrix.
 * @returns {{size:number, version:number, mask:number, modules:Uint8Array,
 *            ecl:string, eclOrd:number}}
 */
export function encodeQr(text, opts = {}) {
  const eclName = opts.ecl || 'M';
  const ecl = ECL[eclName];
  if (!ecl) throw new Error('Bad EC level');
  const minVersion = opts.minVersion || 1;
  const maxVersion = opts.maxVersion || 40;

  const data = new TextEncoder().encode(String(text));

  // ---- version selection (byte mode: 4 bit mode + count + 8*len bits)
  let version = -1;
  let capacityBits = 0;
  for (let v = minVersion; v <= maxVersion; v++) {
    const ccbits = v <= 9 ? 8 : 16;
    const needed = 4 + ccbits + data.length * 8;
    capacityBits = dataCodewords(v, ecl.ord) * 8;
    if (needed <= capacityBits) { version = v; break; }
  }
  if (version === -1) throw new Error('QR data too long');

  // ---- bit stream
  const bits = [];
  const append = (val, n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >> i) & 1); };
  append(0b0100, 4); // byte mode
  append(data.length, version <= 9 ? 8 : 16);
  for (const b of data) append(b, 8);
  append(0, Math.min(4, capacityBits - bits.length)); // terminator
  while (bits.length % 8 !== 0) bits.push(0);
  for (let pad = 0xec; bits.length < capacityBits; pad ^= 0xec ^ 0x11) append(pad, 8);

  const dataCw = new Uint8Array(bits.length / 8);
  bits.forEach((bit, i) => { dataCw[i >> 3] |= bit << (7 - (i & 7)); });

  // ---- ECC + interleave
  const numblocks = NUM_EC_BLOCKS[ecl.ord][version];
  const ecLen = ECC_PER_BLOCK[ecl.ord][version];
  const rawCw = Math.floor(rawDataModules(version) / 8);
  const numshort = numblocks - (rawCw % numblocks);
  const shortlen = Math.floor(rawCw / numblocks);
  const divisor = rsDivisor(ecLen);
  const blocks = [];
  let k = 0;
  for (let i = 0; i < numblocks; i++) {
    const dat = dataCw.slice(k, k + shortlen - ecLen + (i < numshort ? 0 : 1));
    k += dat.length;
    const ecc = rsRemainder(dat, divisor);
    const padSlot = i < numshort ? 1 : 0; // short blocks carry one skipped pad slot
    const blk = new Uint8Array(dat.length + padSlot + ecc.length);
    blk.set(dat, 0);
    if (padSlot) blk[dat.length] = 0;
    blk.set(ecc, dat.length + padSlot);
    blocks.push(blk);
  }
  const allCw = new Uint8Array(rawCw);
  let at = 0;
  for (let i = 0; i < blocks[0].length; i++) {
    for (let j = 0; j < blocks.length; j++) {
      if (i === shortlen - ecLen && j < numshort) continue; // skip short-block pad slot
      allCw[at++] = blocks[j][i];
    }
  }

  // ---- matrix
  const size = version * 4 + 17;
  const modules = new Uint8Array(size * size);
  const isFn = new Uint8Array(size * size);
  const setFn = (x, y, dark) => {
    modules[y * size + x] = dark ? 1 : 0;
    isFn[y * size + x] = 1;
  };

  // timing patterns
  for (let i = 0; i < size; i++) {
    setFn(6, i, i % 2 === 0);
    setFn(i, 6, i % 2 === 0);
  }
  // finder patterns (centre at 3,3 / size-4,3 / 3,size-4)
  const finder = (cx, cy) => {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const x = cx + dx, y = cy + dy;
        if (x >= 0 && x < size && y >= 0 && y < size) {
          const d = Math.max(Math.abs(dx), Math.abs(dy));
          setFn(x, y, d !== 2 && d !== 4);
        }
      }
    }
  };
  finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
  // alignment patterns
  const pos = alignmentPositions(version);
  const n = pos.length;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      if ((i === 0 && j === 0) || (i === 0 && j === n - 1) || (i === n - 1 && j === 0)) continue;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          setFn(pos[i] + dx, pos[j] + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
        }
      }
    }
  }
  // format + version info
  const drawFormat = (mask) => {
    const data = (ecl.bits << 3) | mask;
    let rem = data;
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >> 9) * 0x537);
    const b = ((data << 10) | rem) ^ 0x5412;
    for (let i = 0; i <= 5; i++) setFn(8, i, getBit(b, i));
    setFn(8, 7, getBit(b, 6));
    setFn(8, 8, getBit(b, 7));
    setFn(7, 8, getBit(b, 8));
    for (let i = 9; i < 15; i++) setFn(14 - i, 8, getBit(b, i));
    for (let i = 0; i < 8; i++) setFn(size - 1 - i, 8, getBit(b, i));
    for (let i = 8; i < 15; i++) setFn(8, size - 15 + i, getBit(b, i));
    setFn(8, size - 8, true);
  };
  const drawVersion = () => {
    if (version < 7) return;
    let rem = version;
    for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >> 11) * 0x1f25);
    const b = (version << 12) | rem;
    for (let i = 0; i < 18; i++) {
      const bit = getBit(b, i);
      const a = size - 11 + (i % 3);
      const bb = Math.floor(i / 3);
      setFn(a, bb, bit);
      setFn(bb, a, bit);
    }
  };
  drawFormat(0);
  drawVersion();

  // codeword placement (zigzag)
  let bitIdx = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const upward = ((right + 1) & 2) === 0;
        const y = upward ? size - 1 - vert : vert;
        if (!isFn[y * size + x] && bitIdx < allCw.length * 8) {
          modules[y * size + x] = getBit(allCw[bitIdx >> 3], 7 - (bitIdx & 7));
          bitIdx++;
        }
      }
    }
  }

  // ---- masking: choose lowest penalty
  const applyMask = (mask) => {
    const f = MASKS[mask];
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (!isFn[y * size + x] && f(x, y) === 0) modules[y * size + x] ^= 1;
      }
    }
  };
  const penalty = () => {
    let score = 0;
    // rows and columns: runs of 5+ and finder-like patterns
    for (let dir = 0; dir < 2; dir++) {
      for (let a = 0; a < size; a++) {
        let runColor = 0, runLen = 0;
        const hist = [0, 0, 0, 0, 0, 0, 0];
        const addHist = (len) => {
          if (hist[0] === 0) len += size;
          hist.pop(); hist.unshift(len);
        };
        const countPatterns = () => {
          const n = hist[1];
          const core = n > 0 && hist[2] === n && hist[4] === n && hist[5] === n && hist[3] === n * 3;
          return (core && hist[0] >= n * 4 && hist[6] >= n ? 1 : 0) + (core && hist[6] >= n * 4 && hist[0] >= n ? 1 : 0);
        };
        for (let b = 0; b < size; b++) {
          const cell = dir === 0 ? modules[a * size + b] : modules[b * size + a];
          if (cell === runColor) {
            runLen++;
            if (runLen === 5) score += PENALTY.N1;
            else if (runLen > 5) score += 1;
          } else {
            addHist(runLen);
            if (!runColor) score += countPatterns() * PENALTY.N3;
            runColor = cell;
            runLen = 1;
          }
        }
        // terminate
        if (runColor) { addHist(runLen); runLen = 0; }
        runLen += size;
        addHist(runLen);
        score += countPatterns() * PENALTY.N3;
      }
    }
    // 2x2 blocks
    for (let y = 0; y < size - 1; y++) {
      for (let x = 0; x < size - 1; x++) {
        const c = modules[y * size + x];
        if (c === modules[y * size + x + 1] && c === modules[(y + 1) * size + x] && c === modules[(y + 1) * size + x + 1]) {
          score += PENALTY.N2;
        }
      }
    }
    // dark/light balance
    let dark = 0;
    for (const m of modules) dark += m;
    const total = size * size;
    const kk = Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1;
    score += Math.max(0, kk) * PENALTY.N4;
    return score;
  };

  let bestMask = 0, bestScore = Infinity;
  if (opts.mask != null) {
    bestMask = opts.mask;
  } else {
    for (let m = 0; m < 8; m++) {
      applyMask(m);
      drawFormat(m);
      const s = penalty();
      if (s < bestScore) { bestScore = s; bestMask = m; }
      applyMask(m);
    }
  }
  applyMask(bestMask);
  drawFormat(bestMask);

  return {
    size, version, mask: bestMask, modules, ecl: eclName, eclOrd: ecl.ord,
    // exposed for tests: pre-ECC data codewords and the final interleaved stream
    dataCw: dataCw.slice(), allCw: allCw.slice(),
  };
}

/** ASCII rendering for tests/debug: '#' dark, '.' light. */
export function qrToText(qr) {
  const lines = [];
  for (let y = 0; y < qr.size; y++) {
    let line = '';
    for (let x = 0; x < qr.size; x++) line += qr.modules[y * qr.size + x] ? '#' : '.';
    lines.push(line);
  }
  return lines.join('\n');
}
