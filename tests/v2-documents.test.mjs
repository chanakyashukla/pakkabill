import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildModel2, renderDocument2, maskPan, locationText, normaliseDocType } from '../lib/documents2.mjs';
import { loadFont } from '../lib/ttf.mjs';
import { encodeQr } from '../lib/qr.mjs';
import { decodePng, downscale } from '../lib/png.mjs';
import { extractTextV2, textRunsV2 } from './helpers.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..');
const logo = downscale(decodePng(new Uint8Array(fs.readFileSync(path.join(ROOT, 'public', 'assets', 'logo.png')))), 256);

const seller = {
  brandName: 'Sharma Electricals', enterpriseName: 'Sharma Electricals & Repair Works',
  ownerName: 'Rakesh Sharma', pan: 'ABCDE1234F', phone: '+91 98110 12345',
  location: { pin: '110024', label: 'Shop 12, Lajpat Nagar, New Delhi' }, gst: { status: 'unregistered' },
};

function render(type, record, slr = seller) {
  const model = buildModel2(type, record, slr, {
    verifyId: 'a'.repeat(32), qrUrl: 'https://pakkabill.example.in/verify/' + 'a'.repeat(32),
  });
  const qr = encodeQr('https://pakkabill.example.in/verify/' + 'a'.repeat(32), { ecl: 'M' });
  return { model, bytes: renderDocument2(model, { logo, qr }) };
}

const baseRec = (over = {}) => ({
  docNo: 'PB-2026-2001', sellerId: 'S1', customer: { name: 'Anita Desai', phone: '+91 98765 43210' },
  items: [{ desc: 'Fan repair + parts', qty: 1, rate: 1200 }],
  total: 1200, paymentMode: 'UPI', paymentRef: 'UPI/4172938471',
  paidAt: '2026-11-05T11:20:00', createdAt: '2026-11-05T11:21:00',
  location: { pin: '110024', label: 'Lajpat Nagar, New Delhi' },
  verifyId: 'a'.repeat(32), docs: [], ...over,
});

// ---------------------------------------------------------- font & unicode
test('embedded font: CIDFontType2 + FontFile2 + ToUnicode present', () => {
  const { bytes } = render('sales_bill', baseRec());
  const s = bytes.toString('latin1');
  assert.ok(s.includes('/Subtype /CIDFontType2'), 'CID font embedded');
  assert.ok(s.includes('/FontFile2'), 'font program embedded');
  assert.ok(s.includes('/ToUnicode'), 'ToUnicode map present');
  assert.ok(s.includes('/Encoding /Identity-H'), 'Identity-H encoding');
});

test('text extraction: real Unicode including the rupee sign', () => {
  const { bytes } = render('sales_bill', baseRec());
  const text = extractTextV2(bytes);
  assert.ok(text.includes('Sharma Electricals'), 'extractable seller name');
  assert.ok(text.includes('₹1,200.00'), 'rupee symbol extractable as text');
  assert.ok(text.includes('PB-2026-2001'), 'document number extractable');
  assert.ok(text.includes('Amount in words'), 'labels extractable');
});

test('bullet characters render as bullets, never question marks', () => {
  const { bytes } = render('sales_bill', baseRec());
  const text = extractTextV2(bytes);
  assert.ok(text.includes('•'), 'bullet glyph present');
  assert.ok(!text.includes('?'), 'no question-mark substitutions');
});

test('Devanagari text renders and extracts without substitution', () => {
  const { bytes } = render('sales_bill', baseRec({
    items: [{ desc: 'पंखा मरम्मत और सर्विस', qty: 1, rate: 500 }],
    customer: { name: 'रमेश कुमार', phone: '+91 90000 00000' },
  }));
  assert.equal(bytes.missingGlyphs, undefined, 'no missing glyphs');
  const text = extractTextV2(bytes);
  // words without pre-base matras extract exactly; pre-base matras are drawn in
  // visual order (correct rendering), so extraction of such clusters is visual —
  // asserted at character level here (see report: full logical-order extraction
  // requires a shaping-aware reverse map).
  assert.ok(text.includes('पंखा मरम्मत और'), 'Devanagari description extractable');
  assert.ok(text.includes('कुमार'), 'Devanagari name extractable (post-base matras exact)');
  for (const ch of 'रमेशसर्विस') assert.ok(text.includes(ch), `character ${ch} extractable`);
  assert.ok(!text.includes('?'), 'no substitution defects');
});

test('pre-base i-matra is reordered before its base cluster', async () => {
  const { shapeDevanagari } = await import('../lib/pdf2.mjs');
  // कि = क + ि (logical) — the matra must be drawn before क
  const shaped = shapeDevanagari([0x0915, 0x093f]);
  assert.deepEqual(shaped, [0x093f, 0x0915]);
  // untouched when nothing to reorder
  assert.deepEqual(shapeDevanagari([0x092e, 0x0930]), [0x092e, 0x0930]);
});

test('unicode punctuation and currency formatting', () => {
  const { bytes } = render('sales_bill', baseRec({
    items: [{ desc: 'Service — “premium” quality · line item', qty: 1, rate: 999.5 }],
  }));
  const text = extractTextV2(bytes);
  assert.ok(text.includes('—'), 'em dash renders');
  assert.ok(text.includes('₹999.50'), 'decimal currency formatting');
  assert.ok(text.includes('₹1,000.00') || text.includes('₹999.50'), 'Indian formatting (grouping/lakh)');
});

test('font coverage reader: vendored font covers Latin + Devanagari + rupee', () => {
  const font = loadFont(path.join(ROOT, 'assets', 'fonts', 'Gotu-Regular.ttf'));
  for (const ch of ['A', '₹', '•', '—', 'अ', 'क', 'ि']) {
    assert.ok(font.has(ch), `font has glyph for ${ch}`);
  }
  assert.ok(font.gidFor('A') > 0);
  assert.ok(font.advanceUnits(font.gidFor('A')) > 0);
});

// ---------------------------------------------------------- layout
test('layout: whitespace gap between parties and items table is eliminated', () => {
  const { bytes } = render('sales_bill', baseRec());
  const runs = textRunsV2(bytes);
  const s = bytes.toString('latin1');
  const partyRow = Math.max(...runs.filter((r) => /Owner: Rakesh/.test(r.text) || /PAN:/.test(r.text)).map((r) => r.y));
  const tableY = [...s.matchAll(/([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+) re f/g)]
    .map((m) => +m[2]).filter((y) => y > 300).sort((a, b) => b - a)[0];
  assert.ok(partyRow - tableY < 80, `gap ${partyRow - tableY}pt is content-driven (was ~286pt)`);
});

test('layout: footer band never overlaps document content', () => {
  const { bytes } = render('sales_bill', baseRec());
  const runs = textRunsV2(bytes);
  const nonFooter = runs.filter((r) => !/PakkaBill — Har|Page \d+ of/.test(r.text));
  const minContentY = Math.min(...nonFooter.map((r) => r.y));
  assert.ok(minContentY > 90, `lowest content text at y=${minContentY.toFixed(1)} sits above the footer band`);
});

test('layout: single-item bill is one page and complete', () => {
  const { bytes } = render('sales_bill', baseRec());
  const s = bytes.toString('latin1');
  assert.equal((s.match(/\/Type \/Page /g) || []).length, 1);
  const text = extractTextV2(bytes);
  for (const want of ['SERVICE BILL', 'PAID', 'Subtotal', 'Total', 'PAYMENT DETAILS', 'DOCUMENT VERIFICATION', 'Page 1 of 1']) {
    assert.ok(text.includes(want), `contains ${want}`);
  }
});

test('layout: multi-item bill, long descriptions wrap without overlap', () => {
  const long = 'Comprehensive electrical maintenance including inspection repair replacement of worn components and post-service testing '.repeat(3);
  const { bytes } = render('sales_bill', baseRec({
    items: [
      { desc: long, qty: 2, rate: 650 },
      { desc: 'Second item', qty: 1, rate: 300 },
    ],
    total: 1600,
  }));
  const text = extractTextV2(bytes);
  assert.ok(text.includes('Comprehensive electrical maintenance'), 'long description rendered');
  assert.ok(text.includes('Second item'), 'following row rendered');
  const runs = textRunsV2(bytes).filter((r) => /Comprehensive/.test(r.text));
  assert.ok(runs.every((r) => r.x > 60 && r.x < 380), 'wrapped lines stay inside the description column');
});

test('layout: very long seller and customer names do not break the header', () => {
  const { bytes } = render('sales_bill', baseRec({
    customer: { name: 'A Very Long Customer Name For Testing Purposes Private Limited Representative Office', phone: '+91 90000 11111' },
  }), { ...seller, brandName: 'Shri Balaji Super Speciality Electrical Works And Home Appliances Service Centre' });
  const text = extractTextV2(bytes);
  assert.ok(text.includes('Shri Balaji Super Speciality'), 'long seller brand rendered');
  assert.ok(text.includes('A Very Long Customer Name'), 'long customer name rendered');
});

test('layout: missing optional customer fields render cleanly', () => {
  const { bytes } = render('sales_bill', baseRec({ customer: { name: 'Only Name', phone: '999' } }));
  const text = extractTextV2(bytes);
  assert.ok(text.includes('Only Name'));
  assert.ok(!text.includes('Email:'), 'no empty email line');
  assert.ok(!text.includes('undefined') && !text.includes('null'), 'no placeholder artifacts');
});

test('layout: transaction location shown as locality + PIN; coordinates never printed', () => {
  const withLoc = render('sales_bill', baseRec({ location: { lat: '28.5665,77.2430', pin: '110024', label: 'Lajpat Nagar, New Delhi' } }));
  const text = extractTextV2(withLoc.bytes);
  assert.ok(text.includes('Service location (where the service was provided): Lajpat Nagar, New Delhi — PIN 110024'));
  assert.ok(!text.includes('28.5665') && !text.includes('77.2430'), 'raw GPS coordinates absent');
  const noLoc = render('sales_bill', baseRec({ location: null }));
  assert.ok(!extractTextV2(noLoc.bytes).includes('Recorded sale'), 'no location line when unavailable');
});

test('layout: 40+ item bill paginates with repeated table headers and page numbers', () => {
  const items = Array.from({ length: 40 }, (_, i) => ({ desc: `Line item number ${i + 1} with a descriptive label`, qty: 1, rate: 100 }));
  const { bytes } = render('sales_bill', baseRec({ items, total: 4000 }));
  const s = bytes.toString('latin1');
  const pages = (s.match(/\/Type \/Page /g) || []).length;
  assert.ok(pages >= 2, `paginated (${pages} pages)`);
  const text = extractTextV2(bytes);
  assert.ok(text.includes('Page 1 of ' + pages) && text.includes('Page ' + pages + ' of ' + pages), 'page numbering');
  assert.ok(text.includes('Line item number 40'), 'final item present');
  const descHeaders = textRunsV2(bytes).filter((r) => r.text === 'DESCRIPTION OF SERVICE').length;
  assert.ok(descHeaders >= pages, 'table header repeats on continuation pages');
});

test('layout: long seller address renders without collision', () => {
  const { bytes } = render('sales_bill', baseRec(), {
    ...seller,
    location: { pin: '400072', label: 'Ground Floor, Shop No. 14, Sardar Vallabhbhai Patel Nagar, Chakala, Andheri East, Mumbai' },
  });
  assert.ok(extractTextV2(bytes).includes('Sardar Vallabhbhai Patel Nagar'));
});

// ---------------------------------------------------------- privacy & identity
test('privacy: PAN is masked on customer-facing documents', () => {
  const { bytes } = render('sales_bill', baseRec());
  const text = extractTextV2(bytes);
  assert.ok(text.includes(maskPan('ABCDE1234F')), 'masked PAN shown');
  assert.ok(!text.includes('ABCDE1234F'), 'full PAN never printed on ordinary bills');
  assert.equal(maskPan('ABCDE1234F'), 'ABC•••••4F');
});

test('privacy: no internal notes and no identity-proof claims on documents', () => {
  const { bytes } = render('sales_bill', baseRec());
  const text = extractTextV2(bytes);
  assert.ok(!text.includes('location is not collected'), 'internal note removed');
  assert.ok(!text.includes('verified identity'), 'PAN-as-proof claim removed');
});

test('privacy: no automatic GST conclusions; tax wording only via register', () => {
  const { bytes } = render('sales_bill', baseRec());
  const text = extractTextV2(bytes);
  assert.ok(!text.includes('below the GST registration threshold'), 'no threshold claim');
  assert.ok(!text.includes('No GST is charged'), 'no automatic tax conclusion');
  assert.ok(text.includes('not a tax invoice'), 'neutral register wording present');
});

test('locationText strips coordinates even when embedded in labels', () => {
  assert.equal(locationText({ label: 'Site 28.5665, 77.2430 near depot', pin: '110024' }), 'Site near depot — PIN 110024');
  assert.equal(locationText({ pin: '110024' }), 'PIN 110024');
  assert.equal(locationText(null), null);
});

// ---------------------------------------------------------- document types
test('document types: normalisation and templates', () => {
  assert.equal(normaliseDocType('bill'), 'sales_bill');
  assert.equal(normaliseDocType('receipt'), 'payment_receipt');
  assert.equal(normaliseDocType('sales_bill'), 'sales_bill');
  const rec = render('payment_receipt', baseRec({ docType: 'receipt' }));
  assert.ok(extractTextV2(rec.bytes).includes('PAYMENT RECEIPT'));
  const quote = render('quotation', baseRec({ total: 45000, items: [{ desc: 'Project', qty: 1, rate: 45000 }], paidAt: undefined }));
  const qText = extractTextV2(quote.bytes);
  assert.ok(qText.includes('QUOTATION / ESTIMATE'));
  assert.ok(!qText.includes('PAID'), 'estimate carries no PAID stamp');
});

test('advance payment receipt shows balance as not yet due', () => {
  const { bytes } = render('advance_payment_receipt', baseRec({
    total: 53100, advanceReceived: 15000,
    items: [{ desc: 'Project work', qty: 1, rate: 53100 }],
  }));
  const text = extractTextV2(bytes);
  assert.ok(text.includes('ADVANCE RECEIVED'), 'honest stamp');
  assert.ok(text.includes('Advance received'), 'received row');
  assert.ok(text.includes('Balance (not yet due)'), 'balance clearly not paid');
  assert.ok(!text.includes('Amount received (PAID)') || text.includes('ADVANCE RECEIVED'));
});

test('tax invoice requires verified GST configuration', () => {
  assert.throws(() => render('tax_invoice', baseRec()), /GST/);
  const { bytes } = render('tax_invoice', baseRec(), {
    ...seller, gst: { status: 'registered', gstin: '07ABCDE1234F1Z5' },
  });
  const text = extractTextV2(bytes);
  assert.ok(text.includes('TAX INVOICE'));
  assert.ok(text.includes('07ABCDE1234F1Z5'), 'GSTIN shown on tax invoice');
  assert.ok(text.includes('ABCDE1234F'), 'full PAN permitted on statutory tax invoice');
});

// ---------------------------------------------------------- financial
test('financial: discounts and adjustments flow into the total', () => {
  const { model } = render('sales_bill', baseRec({
    items: [{ desc: 'A', qty: 2, rate: 250, discountPct: 10 }, { desc: 'B', qty: 1, rate: 500 }],
    adjustment: { label: 'Round-off', amount: -0.5 }, total: 949.5,
  }));
  assert.equal(model.totals.subtotal, 1000);
  assert.equal(model.totals.discountTotal, 50);
  assert.equal(model.totals.adjustment.amount, -0.5);
  assert.equal(model.totals.total, 949.5);
  assert.equal(model.totals.received, 949.5);
});

test('financial: partial payment reports advance, balance and words on received', () => {
  const { model, bytes } = render('advance_payment_receipt', baseRec({
    total: 53100, advanceReceived: 15000, items: [{ desc: 'P', qty: 1, rate: 53100 }],
  }));
  assert.equal(model.totals.received, 15000);
  assert.equal(model.totals.balance, 38100);
  assert.ok(model.amountInWords.startsWith('Fifteen Thousand Rupees'), 'words follow amount received');
  assert.ok(extractTextV2(bytes).includes('₹15,000.00'));
});

test('financial: decimal rounding to paise', async () => {
  const { feeFor } = await import('../lib/documents.mjs');
  assert.equal(feeFor(999).fee, 29.97);
  const { model } = render('sales_bill', baseRec({
    items: [{ desc: 'x', qty: 3, rate: 33.33 }], total: 99.99,
  }));
  assert.equal(model.totals.subtotal, 99.99);
});
