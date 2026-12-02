import test from 'node:test';
import assert from 'node:assert/strict';
import { buildModel, feeFor, inWords, collectStrings } from '../lib/documents.mjs';
import { wrapText } from '../lib/pdf.mjs';
import { makeSeller, makePayment, makeQuotation } from './helpers.mjs';

test('paid bill model: PAID stamp, received amount, no fee exposure', () => {
  const m = buildModel('bill', makePayment(), makeSeller(), { verifyId: 'abc', qrUrl: 'http://x/verify/abc' });
  assert.equal(m.stamp, 'PAID');
  assert.ok(collectStrings(m).join(' ').includes('PAID'));
  // MANDATORY: the platform fee is a ledger item — never a customer-facing
  // document line and never presented as tax.
  const all = collectStrings(m).join(' ');
  assert.ok(!all.includes('Platform fee'), 'fee must not appear on the document');
  assert.ok(!all.includes('GSTIN: ABCDE'), 'no GSTIN claim');
  assert.ok(!('fee' in m), 'model has no fee property');
  for (const t of m.totals) assert.ok(!/fee/i.test(t.label), 'no fee line in totals');
});

test('partial payment model: advance + balance + PAID stamp', () => {
  const m = buildModel('quotation', makePayment({
    docType: 'quotation', docNo: 'PQ-2026-0001', total: 53100, advanceReceived: 15000,
  }), makeSeller(), {});
  assert.equal(m.stamp, 'PAID'); // payment HAS been received — stamp is honest
  const labels = m.totals.map((t) => t.label).join(' ');
  assert.ok(labels.includes('Balance'));
  assert.ok(labels.includes('Amount received'));
});

test('quotation estimate: no PAID stamp, no fee, estimate wording', () => {
  const m = buildModel('quotation', makeQuotation(), makeSeller(), {});
  assert.equal(m.stamp, null);
  const all = collectStrings(m).join(' ');
  assert.ok(!all.includes('PAID'), 'estimate must never show PAID');
  assert.ok(all.includes('estimate'));
  assert.ok(!('fee' in m));
});

test('payment status text matches payment reality', async () => {
  const { paymentStatusText } = await import('../lib/generate.mjs');
  assert.equal(paymentStatusText(makeQuotation(), true), 'ESTIMATE — NOT PAID');
  assert.equal(paymentStatusText(makePayment(), false), 'PAID');
  assert.equal(paymentStatusText(makePayment({ advanceReceived: 500, total: 1200 }), false),
    'PART PAYMENT RECEIVED — ₹500 of ₹1200');
  assert.equal(paymentStatusText(makePayment({ advanceReceived: 0 }), false), 'NOT PAID');
});

test('missing optional customer info and missing seller address do not break the model', () => {
  const seller = makeSeller({ location: { pin: '', label: '' } });
  const m = buildModel('bill', makePayment({ customer: { name: 'Only Name', phone: '999' } }), seller, {});
  assert.equal(m.customer.email, undefined);
  assert.equal(m.seller.address, '');
  assert.ok(collectStrings(m).join(' ').includes('Only Name'));
});

test('long names and descriptions wrap without loss', () => {
  const longDesc = 'Complete annual maintenance contract covering wiring inspection replacement of worn components and emergency support '.repeat(3);
  const m = buildModel('bill', makePayment({
    items: [{ desc: longDesc, qty: 1, rate: 100 }],
    customer: { name: 'A Very Long Customer Name For Testing Purposes Pvt Ltd Representative', phone: '1' },
  }), makeSeller({ brandName: 'Shri Balaji Super Speciality Electrical Works And Home Appliances Service Centre' }), {});
  const all = collectStrings(m).join(' ');
  assert.ok(all.includes('Shri Balaji Super Speciality'));
  assert.ok(all.includes('Complete annual maintenance contract'));
  const wrapped = wrapText(longDesc, 8.5, 200);
  assert.ok(wrapped.length > 3, 'long description wraps to multiple lines');
});

test('amount in words handles rupees and paise', () => {
  assert.equal(inWords(1500), 'One Thousand Five Hundred Rupees Only');
  assert.equal(inWords(29.97), 'Twenty Nine Rupees and Ninety Seven Paise Only');
  assert.equal(inWords(45000), 'Forty Five Thousand Rupees Only');
  assert.equal(inWords(0), 'Zero Rupees Only');
});

test('multiple line items compute totals correctly', () => {
  const m = buildModel('bill', makePayment({
    items: [
      { desc: 'A', qty: 2, rate: 250 },
      { desc: 'B', qty: 1, rate: 500 },
      { desc: 'C', qty: 3.5, rate: 100 },
    ],
    total: 1350,
  }), makeSeller(), {});
  const amounts = m.items.map((i) => i.amount);
  assert.deepEqual(amounts, [500, 500, 350]);
});
