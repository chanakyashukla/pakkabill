/**
 * DT-01 Revision — sample PDF generator (development fixtures).
 * Produces the Phase 10 sample set from explicit test fixtures — these are
 * labelled development fixtures, not production data.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildModel2, renderDocument2 } from '../lib/documents2.mjs';
import { encodeQr } from '../lib/qr.mjs';
import { decodePng, downscale } from '../lib/png.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = process.argv[2] || path.join(ROOT, 'data', 'samples');
fs.mkdirSync(OUT, { recursive: true });

const logo = downscale(decodePng(new Uint8Array(fs.readFileSync(path.join(ROOT, 'public', 'assets', 'logo.png')))), 256);

const seller = {
  brandName: 'Sharma Electricals', enterpriseName: 'Sharma Electricals & Repair Works',
  ownerName: 'Rakesh Sharma', pan: 'ABCDE1234F', phone: '+91 98110 12345',
  location: { pin: '110024', label: 'Shop 12, Lajpat Nagar, New Delhi' },
  gst: { status: 'unregistered' },
};
const sellerLong = {
  ...seller,
  brandName: 'Shri Balaji Super Speciality Electrical Works And Home Appliances Service Centre',
  location: { pin: '400072', label: 'Ground Floor, Shop No. 14, Sardar Vallabhbhai Patel Nagar, Chakala, Andheri East, Mumbai' },
};
const sellerGst = {
  ...seller, gst: { status: 'registered', gstin: '07ABCDE1234F1Z5' },
};

const BASE = { sellerId: 'S1', verifyId: 'a1b2c3d4e5f60718293a4b5c6d7e8f90', docStatus: 'valid', docs: [] };
const loc = { pin: '110024', label: 'Lajpat Nagar, New Delhi' };

const SAMPLES = [
  ['01-sales-bill-single-item', 'sales_bill', seller, {
    ...BASE, docNo: 'PB-2026-1001', customer: { name: 'Anita Desai', phone: '+91 98765 43210' },
    items: [{ desc: 'Three pin plug replacement', qty: 1, rate: 200 }],
    total: 200, paymentMode: 'Cash', paidAt: '2026-11-05T10:30:00', createdAt: '2026-11-05T10:31:00', location: loc,
  }],
  ['02-sales-bill-multi-item', 'sales_bill', seller, {
    ...BASE, docNo: 'PB-2026-1002', customer: { name: 'Mohit Jain', phone: '+91 99887 76655', email: 'mohit@example.com' },
    items: [
      { desc: 'Fan repair + parts', qty: 2, rate: 650 },
      { desc: 'Wiring check', qty: 1, rate: 300, discountPct: 10 },
      { desc: 'MCB replacement', qty: 3, rate: 250 },
    ],
    adjustment: { label: 'Round-off', amount: -0.5 }, total: 2214.5,
    paymentMode: 'UPI', paymentRef: 'UPI/4172938471', paymentBasis: 'gateway_verified',
    paidAt: '2026-11-05T12:00:00', createdAt: '2026-11-05T12:02:00', location: loc,
  }],
  ['03-payment-receipt', 'payment_receipt', seller, {
    ...BASE, docNo: 'PB-2026-1003', customer: { name: 'Priya Nair', phone: '+91 98200 11223' },
    items: [{ desc: 'Water tank cleaning + sanitisation', qty: 1, rate: 1500 }],
    total: 1500, paymentMode: 'UPI', paymentRef: 'UPI/8821345677',
    paidAt: '2026-11-05T14:45:00', createdAt: '2026-11-05T14:46:00', location: loc,
  }],
  ['04-advance-payment-receipt', 'advance_payment_receipt', seller, {
    ...BASE, docNo: 'PB-2026-1004', customer: { name: 'Kumar Residence', phone: '+91 98100 55555', address: 'Block C, Saket, New Delhi' },
    items: [{ desc: 'Full house rewiring (project)', qty: 1, rate: 45000 }, { desc: 'Modular switches upgrade', qty: 18, rate: 450 }],
    total: 53100, advanceReceived: 15000, quotationDocNo: 'PQ-2026-0009',
    paymentMode: 'Bank Transfer', paymentRef: 'NEFT/HDFC/9921', paymentBasis: 'gateway_verified',
    paidAt: '2026-11-05T16:20:00', createdAt: '2026-11-05T16:22:00', location: loc,
  }],
  ['05-quotation-estimate', 'quotation', seller, {
    ...BASE, docNo: 'PQ-2026-1005', customer: { name: 'Meera Iyer', phone: '+91 98450 66778' },
    items: [{ desc: 'Annual maintenance contract — electrical', qty: 1, rate: 12000 }],
    total: 12000, validityDays: 10, note: 'Includes two scheduled visits.',
    createdAt: '2026-11-05T17:00:00', location: loc,
  }],
  ['06-long-multi-page-bill', 'sales_bill', sellerLong, {
    ...BASE, docNo: 'PB-2026-1006', customer: { name: 'A Very Long Customer Name For Testing Purposes Private Limited', phone: '+91 90000 11111', email: 'facilities@averylongcustomernamefortesting.example.com', address: 'Tower 4, International Tech Park, Whitefield Main Road, Bengaluru' },
    items: Array.from({ length: 42 }, (_, i) => ({
      desc: `Service line item ${i + 1}: comprehensive electrical maintenance including inspection, repair, replacement of worn components and post-service testing of fixtures and fittings`,
      qty: (i % 4) + 1, rate: 250 + i * 10, discountPct: i % 7 === 0 ? 5 : 0,
    })),
    total: 0, paymentMode: 'Card', paymentRef: 'CARD/AXIS/77821', paymentBasis: 'gateway_verified',
    paidAt: '2026-11-05T18:10:00', createdAt: '2026-11-05T18:12:00',
    location: { pin: '560066', label: 'Whitefield, Bengaluru (client site)' },
  }],
  ['07-tax-invoice-gst', 'tax_invoice', sellerGst, {
    ...BASE, docNo: 'PB-2026-1007', customer: { name: 'Nova Retail Pvt Ltd', phone: '+91 114000 55555', address: 'Nehru Place, New Delhi' },
    items: [{ desc: 'Commercial lighting installation', qty: 1, rate: 25000 }],
    total: 25000, paymentMode: 'Bank Transfer', paymentRef: 'RTGS/ICICI/4412', paymentBasis: 'gateway_verified',
    paidAt: '2026-11-05T19:00:00', createdAt: '2026-11-05T19:01:00', location: loc,
  }],
  // Marketing sample (public/samples) — demonstration data for the welcome page.
  ['08-laptop-repair-bill', 'sales_bill', {
    ...seller, brandName: 'Sharma Laptop Care', enterpriseName: 'Sharma Laptop Care — Laptop Sales & Service',
    location: { pin: '110024', label: 'Shop 12, Lajpat Nagar, New Delhi' },
  }, {
    ...BASE, docNo: 'PB-2026-1042', customer: { name: 'Aman Gupta', phone: '+91 98109 77777' },
    items: [
      { desc: 'Screen replacement — 15.6" HD', qty: 1, rate: 4500 },
      { desc: 'Labour — installation & testing', qty: 1, rate: 500 },
      { desc: 'Old-battery disposal', qty: 1, rate: 200 },
      { desc: 'Discount — regular customer', qty: 1, rate: -450 },
    ],
    total: 4750, paymentMode: 'UPI', paymentRef: 'UPI/GPAY/77219',
    paidAt: '2026-11-12T11:30:00', createdAt: '2026-11-12T11:32:00', location: loc,
  }],
];

const qrUrl = (vid) => 'https://pakkabill.example.in/verify/' + vid;
let ok = 0;
for (const [name, type, slr, record] of SAMPLES) {
  try {
    const model = buildModel2(type, record, slr, { verifyId: record.verifyId, qrUrl: qrUrl(record.verifyId) });
    const qr = encodeQr(qrUrl(record.verifyId), { ecl: 'M' });
    const bytes = renderDocument2(model, { logo, qr });
    const file = path.join(OUT, name + '.pdf');
    fs.writeFileSync(file, bytes);
    console.log(`WROTE ${name}.pdf  (${(bytes.length / 1024).toFixed(0)} KB, missingGlyphs=${!!bytes.missingGlyphs})`);
    ok++;
  } catch (e) {
    console.log(`FAIL  ${name}: ${e.message}`);
  }
}
console.log(`SAMPLES ${ok}/${SAMPLES.length}`);

// publish the marketing sample for the welcome page
const marketing = path.join(OUT, '08-laptop-repair-bill.pdf');
if (fs.existsSync(marketing)) {
  const pub = path.join(ROOT, 'public', 'samples');
  fs.mkdirSync(pub, { recursive: true });
  fs.copyFileSync(marketing, path.join(pub, 'sample-laptop-repair-bill.pdf'));
  console.log('PUBLISHED public/samples/sample-laptop-repair-bill.pdf');
}
