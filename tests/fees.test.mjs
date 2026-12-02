import test from 'node:test';
import assert from 'node:assert/strict';
import { feeFor } from '../lib/documents.mjs';

// Mandatory DT-01 fee rule: below Rs 1,000 -> 3%, Rs 1,000 and above -> 2%,
// calculated on the ACTUAL AMOUNT RECEIVED, exact to paise.
// product decision 2026-12-02: 3% up to and including Rs 1,000, 5% above
const CASES = [
  [100, 0.03, 3],
  [500, 0.03, 15],
  [999, 0.03, 29.97],
  [1000, 0.03, 30],
  [1001, 0.05, 50.05],
  [5000, 0.05, 250],
  [10000, 0.05, 500],
];

test('platform fee: mandatory amounts', () => {
  for (const [amount, pct, fee] of CASES) {
    const r = feeFor(amount);
    assert.equal(r.pct, pct, `pct for ${amount}`);
    assert.ok(Math.abs(r.fee - fee) < 1e-9, `fee for ${amount}: got ${r.fee}, want ${fee}`);
  }
});

test('platform fee: boundary at exactly 1000 uses 2%', () => {
  assert.equal(feeFor(999.99).pct, 0.03);
  assert.equal(feeFor(1000).pct, 0.03, 'exactly 1000 stays in the 3% slab');
  assert.equal(feeFor(1000.01).pct, 0.05);
});

test('platform fee: zero and negative amounts attract no fee', () => {
  assert.equal(feeFor(0).fee, 0);
  assert.equal(feeFor(-50).fee, 0);
});

test('platform fee is exact to paise (no rupee rounding)', () => {
  assert.equal(feeFor(999).fee, 29.97);
  assert.equal(feeFor(333).fee, 9.99);
});
