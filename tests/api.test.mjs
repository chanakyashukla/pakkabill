import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..');

let proc, base, dataDir;
const cookies = {};

async function req(pathname, { method = 'GET', body, role } = {}) {
  const res = await fetch(base + pathname, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(role ? { Cookie: cookies[role] } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    redirect: 'manual',
  });
  const setCookie = res.headers.get('set-cookie');
  if (setCookie && role) cookies[role] = setCookie.split(';')[0];
  return res;
}

test.before(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pakkabill-test-'));
  const port = 8100 + Math.floor(Math.random() * 800);
  proc = spawn(process.execPath, ['server.mjs'], {
    cwd: ROOT,
    env: { ...process.env, PAKKABILL_DATA_DIR: dataDir, PAKKABILL_PORT: String(port), PAKKABILL_BASE_URL: `http://localhost:${port}` },
  });
  base = `http://localhost:${port}`;
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('server start timeout')), 5000);
    proc.stdout.on('data', (d) => { if (String(d).includes('PAKKABILL_URL')) { clearTimeout(t); resolve(); } });
    proc.on('exit', (code) => reject(new Error('server exited ' + code)));
  });
});

test.after(() => {
  proc?.kill();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

async function login(role, userId, pin) {
  const res = await req('/api/login', { method: 'POST', body: { userId, pin }, role });
  assert.equal(res.status, 200, 'login ok');
  return (await res.json()).role;
}

test('auth: wrong credentials rejected, roles resolve correctly', async () => {
  const bad = await req('/api/login', { method: 'POST', body: { userId: 'SELL001', pin: '0000' }, role: 'bad' });
  assert.equal(bad.status, 401);
  assert.equal(await login('seller', 'SELL001', '1111'), 'seller');
  assert.equal(await login('admin', 'ADMIN001', '9876'), 'admin');
});

test('unpaid transaction rejection: no document without a received payment', async () => {
  await login('seller', 'SELL001', '1111');
  const zero = await req('/api/payments', {
    method: 'POST', role: 'seller',
    body: {
      docType: 'quotation', customer: { name: 'X', phone: '9' },
      items: [{ desc: 'Job', qty: 1, rate: 5000 }], advanceReceived: 0,
    },
  });
  assert.equal(zero.status, 400, 'zero payment refused');
  const missing = await req('/api/payments', {
    method: 'POST', role: 'seller',
    body: { docType: 'bill', customer: { name: '', phone: '' }, items: [{ desc: 'J', qty: 1, rate: 100 }] },
  });
  assert.equal(missing.status, 400, 'missing customer refused');
});

test('generation: real PDF downloads with correct headers; dedupe prevents duplicates', async () => {
  await login('seller', 'SELL001', '1111');
  const gen = await req('/api/payments', {
    method: 'POST', role: 'seller',
    body: {
      docType: 'bill', paymentMode: 'UPI', paymentRef: 'UPI/998877',
      customer: { name: 'Priya Nair', phone: '+91 98200 11223' },
      items: [{ desc: 'Water tank cleaning', qty: 1, rate: 1500 }],
      location: { lat: '19.07,72.87', pin: '400050', label: 'Andheri West (mobile service)' },
    },
  });
  assert.equal(gen.status, 200);
  const { id, fee, feePct } = await gen.json();
  assert.equal(feePct, 0.02);
  assert.equal(fee, 30, 'fee on actual amount received: 1500 -> 30');

  const pdf1 = await req(`/api/document/pdf?id=${id}&download=1`, { role: 'seller' });
  assert.equal(pdf1.status, 200);
  assert.equal(pdf1.headers.get('content-type'), 'application/pdf');
  assert.match(pdf1.headers.get('content-disposition'), /attachment; filename="PakkaBill-PB-\d{4}-\d{4}-v1\.pdf"/);
  assert.equal(pdf1.headers.get('x-pakkabill-doc-created'), 'true');
  const body1 = Buffer.from(await pdf1.arrayBuffer());
  assert.equal(body1.subarray(0, 5).toString(), '%PDF-', 'genuine PDF bytes');

  const pdf2 = await req(`/api/document/pdf?id=${id}&download=1`, { role: 'seller' });
  assert.equal(pdf2.headers.get('x-pakkabill-doc-created'), 'false', 'second request re-serves, does not re-create');
  const body2 = Buffer.from(await pdf2.arrayBuffer());
  assert.ok(body1.equals(body2), 'stored bytes are byte-identical (no silent change)');
});

test('versioning: regeneration creates v2 and preserves the original file', async () => {
  await login('seller', 'SELL001', '1111');
  const list = await (await req('/api/bootstrap', { role: 'seller' })).json();
  const p = list.payments.find((x) => x.customer.name === 'Priya Nair');
  const first = Buffer.from(await (await req(`/api/document/pdf?id=${p.id}`, { role: 'seller' })).arrayBuffer());

  const regen = await req(`/api/document/pdf?id=${p.id}&regenerate=1`, { role: 'seller' });
  assert.equal(regen.headers.get('x-pakkabill-doc-version'), '2');
  assert.equal(regen.headers.get('x-pakkabill-doc-created'), 'true');
  const second = Buffer.from(await(regen.arrayBuffer()));
  // v2 semantics: the version label advances, the financial snapshot does not
  const { extractTextV2 } = await import('./helpers.mjs');
  assert.ok(extractTextV2(second).includes('₹1,500.00'), 'regeneration reproduces the original financial details');
  assert.ok(extractTextV2(first).includes('₹1,500.00') && extractTextV2(second).includes('v2'), 'v2 label on regeneration');

  const files = fs.readdirSync(path.join(dataDir, 'documents')).filter((f) => f.includes(p.docNo)).sort();
  assert.equal(files.length, 2, 'v1 file preserved alongside v2');
});

test('access control: seller isolation, unauthenticated refusal, admin allowance', async () => {
  await login('seller', 'SELL001', '1111');
  const list = await (await req('/api/bootstrap', { role: 'seller' })).json();
  const id = list.payments[0].id;

  const anon = await req(`/api/document/pdf?id=${id}`);
  assert.equal(anon.status, 403, 'unauthenticated refused');

  await login('other', 'SELL002', '2222');
  const cross = await req(`/api/document/pdf?id=${id}`, { role: 'other' });
  assert.equal(cross.status, 403, "another seller's document refused");

  await login('admin', 'ADMIN001', '9876');
  const admin = await req(`/api/document/pdf?id=${id}`, { role: 'admin' });
  assert.equal(admin.status, 200, 'admin may read');
});

test('method discipline: PDF route is read-only GET', async () => {
  await login('seller', 'SELL001', '1111');
  const post = await req('/api/document/pdf?id=P1', { method: 'POST', role: 'seller' });
  assert.equal(post.status, 405);
});

test('pending seller cannot generate documents', async () => {
  await login('other', 'SELL002', '2222');
  const res = await req('/api/payments', {
    method: 'POST', role: 'other',
    body: { docType: 'bill', customer: { name: 'A', phone: '9' }, items: [{ desc: 'x', qty: 1, rate: 100 }] },
  });
  assert.equal(res.status, 403, 'verification pending blocks generation');
});

test('quotation: no fee, no PAID, estimate verification status', async () => {
  await login('seller', 'SELL001', '1111');
  const q = await (await req('/api/quotations', {
    method: 'POST', role: 'seller',
    body: {
      customer: { name: 'Kumar Residence', phone: '+91 98100 55555' },
      items: [{ desc: 'Full house rewiring', qty: 1, rate: 45000 }], validityDays: 10,
    },
  })).json();
  assert.ok(q.docNo.startsWith('PQ-'));

  const doc = await (await req(`/api/document?id=${q.id}`, { role: 'seller' })).json();
  assert.equal(doc.fee, 0, 'quotation triggers no platform fee');

  const pdf = await req(`/api/document/pdf?id=${q.id}`, { role: 'seller' });
  const bytes = Buffer.from(await pdf.arrayBuffer());
  const text = bytes.toString('latin1');
  assert.ok(!/\(PAID\)/.test(text), 'no PAID stamp on an unpaid estimate');

  const docFull = await (await req(`/api/document?id=${q.id}`, { role: 'seller' })).json();
  const verifyRes = await fetch(base + '/verify/' + docFull.verifyId);
  assert.equal(verifyRes.status, 200);
  const html = await verifyRes.text();
  assert.ok(html.includes('ESTIMATE — NOT PAID'), 'verification shows estimate status');
  assert.ok(html.includes(q.docNo), 'verification shows document number');
});

test('verification: privacy-filtered and read-only; invalid ids fail honestly', async () => {
  await login('seller', 'SELL001', '1111');
  const list = await (await req('/api/bootstrap', { role: 'seller' })).json();
  const p = list.payments[0];
  const doc = await (await req(`/api/document?id=${p.id}`, { role: 'seller' })).json();

  const ok = await fetch(base + '/verify/' + doc.verifyId);
  assert.equal(ok.status, 200);
  const html = await ok.text();
  assert.ok(html.includes(p.docNo) && html.includes('Sharma Electricals'), 'public facts shown');
  assert.ok(html.includes('record intact'), 'integrity status shown');
  for (const secret of ['ABCDE1234F', '98110 12345', 'Anita Desai', 'Priya Nair', p.id, 'aadhaar']) {
    assert.ok(!html.includes(secret), `verification must not expose ${secret}`);
  }

  const invalid = await fetch(base + '/verify/deadbeefdeadbeefdeadbeefdeadbeef');
  assert.equal(invalid.status, 404);
  assert.ok((await invalid.text()).includes('Document not found'));

  const post = await fetch(base + '/verify/' + doc.verifyId, { method: 'POST' });
  assert.equal(post.status, 405, 'verification endpoint is read-only');
});
