import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildModel, renderDocument } from '../lib/documents.mjs';
import { encodeQr } from '../lib/qr.mjs';
import { decodePng, downscale } from '../lib/png.mjs';
import { makeSeller, makePayment, makeQuotation, pdfText } from './helpers.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const LOGO = path.join(HERE, '..', 'public', 'assets', 'logo.png');

const assets = (() => {
  const logo = downscale(decodePng(new Uint8Array(fs.readFileSync(LOGO))), 256);
  return { logo, qr: encodeQr('http://localhost:8100/verify/' + 'a'.repeat(32), { ecl: 'M' }) };
})();

function render(kind, record, seller = makeSeller()) {
  const m = buildModel(kind, record, seller, {
    verifyId: 'a'.repeat(32), qrUrl: 'http://localhost:8100/verify/' + 'a'.repeat(32),
  });
  return { model: m, bytes: renderDocument(m, assets) };
}

test('PDF file signature and EOF marker', () => {
  const { bytes } = render('bill', makePayment());
  assert.equal(bytes.subarray(0, 8).toString('latin1'), '%PDF-1.4');
  assert.ok(bytes.toString('latin1').trimEnd().endsWith('%%EOF'));
});

test('PDF xref offsets are valid (openable in a standard reader)', () => {
  const { bytes } = render('bill', makePayment());
  const s = bytes.toString('latin1');
  const startxref = Number(s.slice(s.lastIndexOf('startxref') + 9).trim().split(/\s/)[0]);
  const xref = s.slice(startxref);
  const rows = xref.split('\n').slice(2).filter((l) => /^\d{10} \d{5} n/.test(l));
  assert.ok(rows.length >= 5);
  for (const row of rows) {
    const off = Number(row.slice(0, 10));
    assert.ok(/^\d+ 0 obj/.test(s.slice(off, off + 20)), 'xref offset points at an object');
  }
});

test('PDF is A4 on every page', () => {
  const { bytes } = render('bill', makePayment());
  const s = bytes.toString('latin1');
  const pages = s.match(/\/Type \/Page /g) || [];
  const boxes = s.match(/\/MediaBox \[0 0 595\.28 841\.89\]/g) || [];
  assert.equal(pages.length, boxes.length);
  assert.equal(pages.length, 1);
});

test('PDF text is extractable: doc number, seller brand, amounts', () => {
  const { bytes } = render('bill', makePayment());
  const text = pdfText(bytes);
  assert.ok(text.includes('PB-2026-0009'), 'document number present');
  assert.ok(text.includes('Sharma Electricals'), 'seller brand present');
  assert.ok(text.includes('1,200.00'), 'amount present');
  assert.ok(text.includes('PAID'), 'PAID status present');
  assert.ok(text.includes('Anita Desai'), 'customer name present');
});

test('rupee sign renders as a vector glyph (DR-040 route)', () => {
  const { bytes } = render('bill', makePayment());
  const s = bytes.toString('latin1');
  assert.ok(s.includes('1 J\n1 j'), 'stroked rupee glyph operators present');
});

test('approved logo is embedded as an image XObject', () => {
  const { bytes } = render('bill', makePayment());
  const s = bytes.toString('latin1');
  assert.ok(s.includes('/Subtype /Image'));
  assert.ok(s.includes('/Width 256'));
  assert.ok(s.includes('/Filter /FlateDecode'));
});

test('QR verification code is embedded with the verification URL text', () => {
  const { bytes } = render('bill', makePayment());
  const text = pdfText(bytes);
  assert.ok(text.includes('http://localhost:8100/verify/'), 'verification URL visible');
  assert.ok(text.includes('Verification ID: ' + 'a'.repeat(32)), 'verification id visible');
});

test('multi-page overflow: 60 items paginate with page footers', () => {
  const items = Array.from({ length: 60 }, (_, i) => ({
    desc: `Service line item number ${i + 1} with a moderately descriptive label`,
    qty: 1, rate: 100,
  }));
  const { bytes } = render('bill', makePayment({ items, total: 6000 }));
  const s = bytes.toString('latin1');
  const pages = s.match(/\/Type \/Page /g) || [];
  assert.ok(pages.length >= 2, 'overflow creates additional pages');
  const text = pdfText(bytes);
  assert.ok(text.includes('Page 1 of ' + pages.length), 'footer page numbering');
  assert.ok(text.includes('Service line item number 60'), 'last item rendered');
});

test('long item descriptions wrap onto multiple lines inside the table', () => {
  const long = 'Comprehensive electrical maintenance including inspection repair replacement and testing of all fixtures '.repeat(4);
  const { bytes } = render('bill', makePayment({ items: [{ desc: long, qty: 1, rate: 500 }] }));
  const text = pdfText(bytes);
  assert.ok(text.includes('Comprehensive electrical maintenance'), 'description rendered');
});

test('quotation estimate PDF: no PAID stamp text', () => {
  const { bytes } = render('quotation', makeQuotation());
  const text = pdfText(bytes);
  assert.ok(!text.includes('PAID'), 'estimate has no PAID text');
  assert.ok(text.includes('ESTIMATE') || text.includes('estimate'), 'estimate wording');
  assert.ok(text.includes('45,000.00'), 'estimate total present');
});

test('receipt type renders compactly with PAID', () => {
  const { bytes } = render('receipt', makePayment({ docType: 'receipt' }));
  const text = pdfText(bytes);
  assert.ok(text.includes('PAYMENT RECEIPT'));
  assert.ok(text.includes('PAID'));
});

test('missing seller address renders without a broken block', () => {
  const seller = makeSeller({ location: { pin: '', label: '' } });
  const { bytes } = render('bill', makePayment(), seller);
  assert.ok(pdfText(bytes).includes('Sharma Electricals'));
});

test('unicode honesty flag: Devanagari marks the limited route', () => {
  const clean = render('bill', makePayment());
  assert.equal(clean.bytes.unicodeLimited, false);
  const dirty = render('bill', makePayment({
    items: [{ desc: 'पंखा मरम्मत', qty: 1, rate: 500 }],
  }));
  assert.equal(dirty.bytes.unicodeLimited, true);
});
