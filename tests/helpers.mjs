// Shared fixtures for the DT-01 test suite. Test data only — never used by
// production logic (production records live in data/db.json demo seed).
export function makeSeller(over = {}) {
  return {
    id: 'S9', userId: 'SELL009', pin: '9999', status: 'approved',
    brandName: 'Sharma Electricals', enterpriseName: 'Sharma Electricals & Repair Works',
    ownerName: 'Rakesh Sharma', pan: 'ABCDE1234F', aadhaarLast4: '4321',
    phone: '+91 98110 12345',
    location: { lat: 28.5665, lng: 77.243, pin: '110024', label: 'Shop 12, Lajpat Nagar, New Delhi' },
    joinedAt: '2026-10-12',
    ...over,
  };
}

export function makePayment(over = {}) {
  return {
    id: 'P9', docNo: 'PB-2026-0009', sellerId: 'S9', docType: 'bill',
    customer: { name: 'Anita Desai', phone: '+91 98765 43210', email: '', address: '' },
    items: [{ desc: 'Fan repair + parts', qty: 1, rate: 1200 }],
    total: 1200, feePct: 0.02, fee: 24, paymentMode: 'UPI', paymentRef: 'UPI/4172938471',
    paidAt: '2026-11-04T11:20:00', createdAt: '2026-11-04T11:20:00',
    location: { lat: 28.5665, lng: 77.243, pin: '110024', label: 'Shop 12, Lajpat Nagar, New Delhi' },
    ...over,
  };
}

export function makeQuotation(over = {}) {
  return {
    id: 'Q9', docNo: 'PQ-2026-0009', sellerId: 'S9',
    customer: { name: 'Kumar Residence', phone: '+91 98100 55555', email: '', address: '' },
    items: [{ desc: 'Full house rewiring (project)', qty: 1, rate: 45000 }],
    total: 45000, fee: 0, feePct: 0,
    validityDays: 7, note: '', createdAt: '2026-11-04T12:00:00',
    location: { lat: 28.5665, lng: 77.243, pin: '110024', label: 'Shop 12, Lajpat Nagar, New Delhi' },
    ...over,
  };
}

/** Extract text drawn with (…) Tj from uncompressed PDF content streams. */
export function pdfText(bytes) {
  const s = bytes.toString('latin1');
  const out = [];
  const re = /\((?:[^()\\]|\\.)*\)\s*Tj/g;
  for (const m of s.match(re) || []) {
    const inner = m.slice(1, m.lastIndexOf(')'));
    out.push(inner.replace(/\\(\d{1,3})/g, (_, o) => String.fromCharCode(parseInt(o, 8)))
      .replace(/\\([()\\])/g, '$1'));
  }
  return out.join(' ');
}

/**
 * Extract text from engine v2 output: <GIDhex> Tj mapped through the embedded
 * ToUnicode CMaps. This is genuine "selectable/searchable text" verification.
 */
export function extractTextV2(bytes) {
  const s = bytes.toString('latin1');
  // collect ToUnicode mappings per font (in file order of font resources)
  const gids = new Map(); // gid(4hex) -> unicode string
  const tuRe = /beginbfchar([\s\S]*?)endbfchar/g;
  let m;
  while ((m = tuRe.exec(s))) {
    for (const pair of m[1].matchAll(/<([0-9a-fA-F]{4})>\s*<([0-9a-fA-F]+)>/g)) {
      const uni = pair[2].match(/.{1,4}/g).map((h) => String.fromCharCode(parseInt(h, 16))).join('');
      gids.set(pair[1].toLowerCase(), uni);
    }
  }
  const out = [];
  for (const t of s.matchAll(/<([0-9a-fA-F]+)>\s*Tj/g)) {
    let text = '';
    const hex = t[1];
    for (let i = 0; i < hex.length; i += 4) {
      text += gids.get(hex.slice(i, i + 4).toLowerCase()) ?? '';
    }
    out.push(text);
  }
  return out.join(' ');
}

/** Collect decoded text runs with positions from engine v2 output (layout tests). */
export function textRunsV2(bytes) {
  const s = bytes.toString('latin1');
  const gids = new Map();
  for (const m of s.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
    for (const pair of m[1].matchAll(/<([0-9a-fA-F]{4})>\s*<([0-9a-fA-F]+)>/g)) {
      const uni = pair[2].match(/.{1,4}/g).map((h) => String.fromCharCode(parseInt(h, 16))).join('');
      gids.set(pair[1].toLowerCase(), uni);
    }
  }
  const out = [];
  for (const m of s.matchAll(/1 0 0 1 ([\d.]+) ([\d.]+) Tm\s*\n<([0-9a-fA-F]+)>\s*Tj/g)) {
    let text = '';
    const hex = m[3];
    for (let i = 0; i < hex.length; i += 4) text += gids.get(hex.slice(i, i + 4).toLowerCase()) ?? '';
    out.push({ x: +m[1], y: +m[2], text });
  }
  return out;
}
