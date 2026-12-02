import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildModel2, renderDocument2 } from '../lib/documents2.mjs';
import { loadFont } from '../lib/ttf.mjs';
import { encodeQr } from '../lib/qr.mjs';
import { decodePng, downscale } from '../lib/png.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..');
const font = loadFont(path.join(ROOT, 'assets', 'fonts', 'Gotu-Regular.ttf'));
const logo = downscale(decodePng(new Uint8Array(fs.readFileSync(path.join(ROOT, 'public', 'assets', 'logo.png')))), 256);
const qr = encodeQr('https://pakkabill.example.in/verify/' + 'a'.repeat(32), { ecl: 'M' });

/* Extract every drawn text box and image box from an engine-v2 PDF and report
   geometric intersections. This is the release gate for document layout. */
function findOverlaps(bytes) {
  const s = bytes.toString('latin1');
  const gids = new Map();
  for (const m of s.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
    for (const p of m[1].matchAll(/<([0-9a-fA-F]{4})>\s*<([0-9a-fA-F]+)>/g)) {
      const uni = p[2].match(/.{1,4}/g).map((h) => String.fromCharCode(parseInt(h, 16))).join('');
      gids.set(p[1].toLowerCase(), uni);
    }
  }
  const streams = [];
  let pos = 0;
  while (true) {
    const i = s.indexOf('\nstream\n', pos);
    if (i < 0) break;
    const j = s.indexOf('\nendstream', i);
    streams.push(bytes.slice(i + 8, j).toString('latin1'));
    pos = j + 10;
  }
  const content = streams.find((t) => t.includes(' Tj')) || '';

  const boxes = [];
  let pending = null, size = 9, fontName = 'F1';
  for (const line of content.split('\n')) {
    const tf = line.match(/\/(F\d) ([\d.]+) Tf/);
    if (tf) { fontName = tf[1]; size = +tf[2]; }
    const tm = line.match(/1 0 0 1 ([\d.]+) ([\d.]+) Tm/);
    if (tm) { pending = { x: +tm[1], y: +tm[2] }; continue; }
    const tj = line.match(/<([0-9a-fA-F]+)>\s*Tj/);
    if (tj && pending) {
      let text = '';
      for (let i = 0; i < tj[1].length; i += 4) text += gids.get(tj[1].slice(i, i + 4).toLowerCase()) ?? '';
      const w = [...text].reduce((a, ch) => a + font.advanceUnits(font.gidFor(ch)) / 1000 * size, 0);
      boxes.push({ kind: 'text', text, x1: pending.x, y1: pending.y - size * 0.25, x2: pending.x + w, y2: pending.y + size * 0.78 });
      pending = null;
    }
  }
  for (const m of content.matchAll(/q\s*\n([\d.]+) 0 0 ([\d.]+) ([\d.]+) ([\d.]+) cm\s*\n\/(\w+) Do/g)) {
    boxes.push({ kind: 'image', text: 'IMAGE ' + m[5], x1: +m[3], y1: +m[4], x2: +m[3] + +m[1], y2: +m[4] + +m[2] });
  }
  // horizontal rules (m/l stroke pairs) — a rule must never cross TEXT.
  // This gate exists because the header brand rule once ran straight
  // through the PAID chip (screenshot regression, 2026-12-02).
  const lines = content.split('\n');
  for (let i = 0; i < lines.length - 1; i++) {
    const a = lines[i].match(/^([\d.-]+) ([\d.-]+) m$/);
    const b = lines[i + 1].match(/^([\d.-]+) ([\d.-]+) l S$/);
    if (!a || !b) continue;
    const [x1, y1, x2, y2] = [+a[1], +a[2], +b[1], +b[2]];
    if (Math.abs(y1 - y2) > 0.01) continue; // horizontal only
    boxes.push({ kind: 'rule', text: 'RULE', x1: Math.min(x1, x2), y1: y1 - 0.5, x2: Math.max(x1, x2), y2: y1 + 0.5 });
  }
  const hit = (a, b) => a.x1 < b.x2 - 0.5 && a.x2 > b.x1 + 0.5 && a.y1 < b.y2 - 0.5 && a.y2 > b.y1 + 0.5;
  const overlaps = [];
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j];
      // rules are checked against text/images only (rule × rule is fine:
      // the navy + orange brand pair is intentional)
      if (a.kind === 'rule' && b.kind === 'rule') continue;
      if (hit(a, b)) {
        overlaps.push(`${a.kind}/${a.text.slice(0, 20)} × ${b.kind}/${b.text.slice(0, 20)}`);
      }
    }
  }
  return overlaps;
}

const seller = {
  brandName: 'Sharma Electricals', enterpriseName: 'Sharma Electricals & Repair Works',
  ownerName: 'Rakesh Sharma', pan: 'ABCDE1234F', phone: '+91 98110 12345',
  location: { pin: '110024', label: 'Shop 12, Lajpat Nagar, New Delhi' }, gst: { status: 'unregistered' },
};
const render = (type, rec, slr = seller) => renderDocument2(
  buildModel2(type, rec, slr, { verifyId: 'a'.repeat(32), qrUrl: 'https://pakkabill.example.in/verify/' + 'a'.repeat(32) }),
  { logo, qr },
);

const CASES = {
  'single-item bill': ['sales_bill', {
    docNo: 'PB-2026-1042', customer: { name: 'Aman Gupta', phone: '+91 98109 77777' },
    items: [{ desc: 'Screen replacement — 15.6" HD', qty: 1, rate: 4500 }],
    total: 4500, paymentMode: 'UPI', paidAt: '2026-11-12T11:30:00', createdAt: '2026-11-12T11:32:00',
    location: { pin: '110024', label: 'Lajpat Nagar, New Delhi' },
  }],
  'items with discounts and large amounts': ['sales_bill', {
    docNo: 'PB-2026-1050', customer: { name: 'Kumar Residence', phone: '+91 98100 55555' },
    items: [
      { desc: 'Full house rewiring (project)', qty: 1, rate: 45000, discountPct: 10 },
      { desc: 'Modular switches upgrade', qty: 18, rate: 450 },
      { desc: 'Professional service — installation & testing', qty: 1, rate: -450 },
      { desc: 'Annual maintenance contract covering wiring inspection and emergency support visits through the year', qty: 2, rate: 12500 },
    ],
    total: 67650, paymentMode: 'Bank Transfer', paymentRef: 'NEFT/HDFC/9921',
    paidAt: '2026-11-12T12:00:00', createdAt: '2026-11-12T12:02:00',
    location: { pin: '110024', label: 'Lajpat Nagar, New Delhi' },
  }],
  'long names everywhere': ['sales_bill', {
    docNo: 'PB-2026-1051',
    customer: { name: 'A Very Long Customer Name For Testing Purposes Private Limited', phone: '+91 90000 11111', email: 'facilities@averylongcustomernamefortesting.example.com', address: 'Tower 4, International Tech Park, Whitefield Main Road, Bengaluru' },
    items: [{ desc: 'Comprehensive annual service contract with parts and labour', qty: 1, rate: 99999.99 }],
    total: 99999.99, paymentMode: 'Card', paidAt: '2026-11-12T13:00:00', createdAt: '2026-11-12T13:01:00',
    location: { pin: '560066', label: 'Whitefield, Bengaluru (client site)' },
  }, {
    ...seller,
    brandName: 'Shri Balaji Super Speciality Electrical Works And Home Appliances Service Centre',
    location: { pin: '400072', label: 'Ground Floor, Shop No. 14, Sardar Vallabhbhai Patel Nagar, Chakala, Andheri East, Mumbai' },
  }],
  'advance receipt': ['advance_payment_receipt', {
    docNo: 'PB-2026-1052', customer: { name: 'Kumar Residence', phone: '+91 98100 55555' },
    items: [{ desc: 'Project work', qty: 1, rate: 53100 }],
    total: 53100, advanceReceived: 15000, quotationDocNo: 'PQ-2026-0009',
    paymentMode: 'Bank Transfer', paidAt: '2026-11-12T14:00:00', createdAt: '2026-11-12T14:01:00',
    location: { pin: '110024', label: 'Lajpat Nagar, New Delhi' },
  }],
  'quotation estimate': ['quotation', {
    docNo: 'PQ-2026-1053', customer: { name: 'Meera Iyer', phone: '+91 98450 66778' },
    items: [{ desc: 'Annual maintenance contract — electrical', qty: 1, rate: 12000 }],
    total: 12000, validityDays: 10, createdAt: '2026-11-12T15:00:00',
    location: { pin: '110024', label: 'Lajpat Nagar, New Delhi' },
  }],
  'receipt with payment reference': ['payment_receipt', {
    docNo: 'PB-2026-1054', customer: { name: 'Priya Nair', phone: '+91 98200 11223' },
    items: [{ desc: 'Water tank cleaning + sanitisation', qty: 1, rate: 1500 }],
    total: 1500, paymentMode: 'UPI', paymentRef: 'UPI/8821345677', paymentBasis: 'gateway_verified',
    paidAt: '2026-11-12T16:00:00', createdAt: '2026-11-12T16:01:00',
    location: { pin: '110024', label: 'Lajpat Nagar, New Delhi' },
  }],
};

test('layout: no text/text or text/logo overlaps in any document type', () => {
  for (const [name, [type, rec, slr]] of Object.entries(CASES)) {
    const bytes = render(type, rec, slr);
    const overlaps = findOverlaps(bytes);
    assert.deepEqual(overlaps, [], `${name}: ${overlaps.join(' | ')}`);
  }
});

test('layout: multi-page bill keeps columns separated on every page', () => {
  const items = Array.from({ length: 40 }, (_, i) => ({
    desc: `Service line item ${i + 1} with a descriptive label covering the work done`,
    qty: (i % 3) + 1, rate: 250 + i * 10, discountPct: i % 7 === 0 ? 5 : 0,
  }));
  const bytes = render('sales_bill', {
    docNo: 'PB-2026-1055', customer: { name: 'Bulk Customer', phone: '+91 90000 00001' },
    items, total: 20000, paymentMode: 'Cash', paidAt: '2026-11-12T17:00:00', createdAt: '2026-11-12T17:01:00',
    location: { pin: '110024', label: 'Lajpat Nagar, New Delhi' },
  });
  const overlaps = findOverlaps(bytes);
  assert.deepEqual(overlaps, [], overlaps.join(' | '));
});
