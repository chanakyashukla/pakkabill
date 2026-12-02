import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { encodeQr, qrToText } from '../lib/qr.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const GOLDEN = JSON.parse(fs.readFileSync(path.join(HERE, 'fixtures', 'qr-golden.json'), 'utf8'));

test('QR matches the independent reference matrices exactly (versions 1-17)', () => {
  for (const g of GOLDEN) {
    const qr = encodeQr(g.payload, { ecl: 'M' });
    assert.equal(qr.version, g.version, `version for ${g.payload.slice(0, 20)}`);
    assert.equal(qr.mask, g.mask, `mask for ${g.payload.slice(0, 20)}`);
    assert.equal(qrToText(qr), g.rows.join('\n'), `matrix for ${g.payload.slice(0, 20)}`);
  }
});

test('QR structure: size, finder patterns, timing, dark module', () => {
  const qr = encodeQr('http://localhost:8100/verify/' + 'a'.repeat(32), { ecl: 'M' });
  const expected = qr.version * 4 + 17;
  assert.equal(qr.size, expected);
  const at = (x, y) => qr.modules[y * qr.size + x];
  // finder pattern centres
  for (const [cx, cy] of [[3, 3], [qr.size - 4, 3], [3, qr.size - 4]]) {
    assert.equal(at(cx, cy), 1, 'finder centre dark');
    assert.equal(at(cx + 1, cy + 1), 1, 'finder ring dark');
    assert.equal(at(cx + 2, cy + 2), 0, 'finder inner gap light');
    assert.equal(at(cx + 3, cy + 3), 1, 'finder core dark');
  }
  // timing pattern alternates
  for (let i = 8; i < qr.size - 8; i++) {
    assert.equal(at(6, i), i % 2 === 0 ? 1 : 0, 'vertical timing');
    assert.equal(at(i, 6), i % 2 === 0 ? 1 : 0, 'horizontal timing');
  }
  // dark module
  assert.equal(at(8, qr.size - 8), 1);
});

test('QR is deterministic and forced masks are stable', () => {
  const a = encodeQr('hello', { ecl: 'M' });
  const b = encodeQr('hello', { ecl: 'M' });
  assert.deepEqual(Array.from(a.modules), Array.from(b.modules));
  for (let m = 0; m < 8; m++) {
    const q = encodeQr('hello', { ecl: 'M', mask: m });
    assert.equal(q.mask, m);
    assert.equal(q.size, a.size);
  }
});

test('QR rejects payloads that cannot fit', () => {
  assert.throws(() => encodeQr('z'.repeat(3000), { ecl: 'M' }), /too long/);
});
