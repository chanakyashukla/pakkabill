import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolvePublicUrl } from '../lib/config.mjs';
import { cancelDocument, supersedeDocument, paymentStatusText2, statusOf } from '../lib/generate2.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..');

// ------------------------------------------------- public URL configuration
test('production URL policy: HTTPS required, localhost/private rejected', () => {
  assert.throws(() => resolvePublicUrl({ PAKKABILL_ENV: 'production', PUBLIC_APP_URL: 'http://pakkabill.example.in' }), /HTTPS/);
  assert.throws(() => resolvePublicUrl({ PAKKABILL_ENV: 'production', PUBLIC_APP_URL: 'https://localhost:8100' }), /localhost/);
  assert.throws(() => resolvePublicUrl({ PAKKABILL_ENV: 'production', PUBLIC_APP_URL: 'https://192.168.1.10:8100' }), /private/);
  assert.throws(() => resolvePublicUrl({ PAKKABILL_ENV: 'production', PUBLIC_APP_URL: 'not a url' }), /valid URL/);
  const prod = resolvePublicUrl({ PAKKABILL_ENV: 'production', PUBLIC_APP_URL: 'https://pakkabill.example.in/' });
  assert.equal(prod.baseUrl, 'https://pakkabill.example.in');
  assert.equal(prod.verifyUrl('abc'), 'https://pakkabill.example.in/verify/abc');
  const dev = resolvePublicUrl({ PAKKABILL_ENV: 'development', PUBLIC_APP_URL: 'http://localhost:8100' });
  assert.equal(dev.isProduction, false, 'development URLs allowed when explicitly configured');
});

// ------------------------------------------------- document status workflow
test('status workflow: cancel preserves record and flips status', () => {
  const rec = { id: 'P1', docNo: 'PB-1', docType: 'bill', total: 100, docStatus: 'valid', statusHistory: [] };
  cancelDocument(rec, { reason: 'Entered twice', by: 'admin:A1' });
  assert.equal(statusOf(rec), 'cancelled');
  assert.equal(rec.docNo, 'PB-1', 'record preserved');
  assert.equal(rec.statusHistory.length, 1);
  assert.match(rec.statusHistory[0].reason, /Entered twice/);
  assert.equal(paymentStatusText2(rec), 'PAID', 'payment reality unchanged by cancellation');
});

test('status workflow: superseded documents keep their verification record', () => {
  const old = { docNo: 'PB-1', docStatus: 'valid', statusHistory: [] };
  const replacement = { docNo: 'PB-2' };
  supersedeDocument(old, replacement, { reason: 'correction', by: 'seller:S1' });
  assert.equal(statusOf(old), 'superseded');
  assert.equal(old.supersededBy, 'PB-2', 'original points at the correction');
  assert.equal(old.statusHistory[0].supersededBy, 'PB-2');
});

test('payment status wording matches payment reality', () => {
  assert.equal(paymentStatusText2({ id: 'Q1' }), 'ESTIMATE — NOT PAID');
  assert.equal(paymentStatusText2({ id: 'Q2', docType: 'quotation' }), 'ESTIMATE — NOT PAID');
  assert.equal(paymentStatusText2({ docType: 'bill', total: 100 }), 'PAID');
  assert.equal(paymentStatusText2({ docType: 'bill', total: 500, advanceReceived: 200 }), 'ADVANCE RECEIVED — ₹200 of ₹500');
  assert.equal(paymentStatusText2({ docType: 'bill', total: 500, advanceReceived: 0 }), 'NOT PAID');
});

// ------------------------------------------------- end-to-end (real server)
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
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pakkabill-v2-'));
  const port = 9200 + Math.floor(Math.random() * 600);
  proc = spawn(process.execPath, ['server.mjs'], {
    cwd: ROOT,
    env: {
      ...process.env, PAKKABILL_DATA_DIR: dataDir, PAKKABILL_PORT: String(port),
      PAKKABILL_BASE_URL: `http://localhost:${port}`, PUBLIC_APP_URL: 'https://pakkabill.example.in',
    },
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
  assert.equal(res.status, 200);
}

test('server: generated PDF carries production verification URL, never localhost', async () => {
  await login('seller', 'SELL001', '1111');
  const gen = await (await req('/api/payments', {
    method: 'POST', role: 'seller',
    body: {
      docType: 'sales_bill', customer: { name: 'Test Customer', phone: '+91 90000 00001' },
      items: [{ desc: 'Service', qty: 1, rate: 1500, discountPct: 0 }],
      paymentMode: 'UPI', paymentRef: 'UPI/1', paymentBasis: 'gateway_verified',
      location: { pin: '110024', label: 'Lajpat Nagar, New Delhi' },
    },
  })).json();
  const pdf = await req(`/api/document/pdf?id=${gen.id}`, { role: 'seller' });
  assert.equal(pdf.status, 200);
  assert.equal(pdf.headers.get('x-pakkabill-doc-status'), 'valid');
  const buf = Buffer.from(await pdf.arrayBuffer());
  const { extractTextV2 } = await import('./helpers.mjs');
  const text = extractTextV2(buf);
  assert.ok(text.includes('https://pakkabill.example.in/verify/'), 'production URL embedded');
  assert.ok(!text.includes('localhost'), 'localhost never embedded in production-configured documents');
});

test('server: repeated generation does not duplicate; regeneration versions without touching v1', async () => {
  await login('seller', 'SELL001', '1111');
  const list = await (await req('/api/bootstrap', { role: 'seller' })).json();
  const p = list.payments.find((x) => x.customer.name === 'Test Customer');
  const first = Buffer.from(await (await req(`/api/document/pdf?id=${p.id}`, { role: 'seller' })).arrayBuffer());
  const again = await req(`/api/document/pdf?id=${p.id}`, { role: 'seller' });
  assert.equal(again.headers.get('x-pakkabill-doc-created'), 'false', 'deduplicated');
  const regen = await req(`/api/document/pdf?id=${p.id}&regenerate=1`, { role: 'seller' });
  assert.equal(regen.headers.get('x-pakkabill-doc-version'), '2');
  const second = Buffer.from(await regen.arrayBuffer());
  // regeneration advances the visible version label but must reproduce the
  // original financial snapshot exactly
  const { extractTextV2 } = await import('./helpers.mjs');
  const t1 = extractTextV2(first);
  const t2 = extractTextV2(second);
  for (const money of ['₹1,500.00']) {
    assert.ok(t1.includes(money) && t2.includes(money), 'identical financial values in both versions');
  }
  assert.ok(t1.includes('v1') && t2.includes('v2'), 'version labels advance');
  assert.ok(!first.equals(second), 'version label differs by design');
  const files = fs.readdirSync(path.join(dataDir, 'documents')).filter((f) => f.includes(p.docNo)).sort();
  assert.equal(files.length, 2, 'v1 preserved alongside v2');
});

test('server: cancellation and supersede are recorded and reflected in verification', async () => {
  await login('seller', 'SELL001', '1111');
  const list = await (await req('/api/bootstrap', { role: 'seller' })).json();
  const p = list.payments.find((x) => x.customer.name === 'Test Customer');
  const doc = await (await req(`/api/document?id=${p.id}`, { role: 'seller' })).json();

  const cancel = await req('/api/document/cancel', { method: 'POST', role: 'seller', body: { id: p.id, reason: 'Duplicate entry' } });
  assert.equal(cancel.status, 200);
  assert.equal((await cancel.json()).status, 'cancelled');
  const v1 = await fetch(base + '/verify/' + doc.verifyId);
  const html1 = await v1.text();
  assert.ok(html1.includes('CANCELLED'), 'verification reports cancellation');
  assert.ok(html1.includes(p.docNo), 'original record still verifiable');

  // supersede flow with a second document
  const p2 = await (await req('/api/payments', {
    method: 'POST', role: 'seller',
    body: {
      docType: 'sales_bill', customer: { name: 'Test Customer', phone: '+91 90000 00001' },
      items: [{ desc: 'Service (corrected)', qty: 1, rate: 1500 }],
    },
  })).json();
  const sup = await req('/api/document/supersede', {
    method: 'POST', role: 'seller', body: { id: p.id, replacementId: p2.id, reason: 'correction' },
  });
  assert.equal((await sup.json()).status, 'superseded');
  const html2 = await (await fetch(base + '/verify/' + doc.verifyId)).text();
  assert.ok(html2.includes('SUPERSEDED') && html2.includes(p2.docNo), 'original verification points to the correction');
});

test('server: verification page privacy holds on v2 output', async () => {
  await login('seller', 'SELL001', '1111');
  const list = await (await req('/api/bootstrap', { role: 'seller' })).json();
  const p = list.payments.find((x) => x.customer.name === 'Test Customer');
  const doc = await (await req(`/api/document?id=${p.id}`, { role: 'seller' })).json();
  const html = await (await fetch(base + '/verify/' + doc.verifyId)).text();
  for (const secret of ['ABCDE1234F', 'Test Customer', '90000 00001', 'Lajpat', 'UPI/1', p.id, 'aadhaar', '28.56']) {
    assert.ok(!html.includes(secret), `verification must not expose ${secret}`);
  }
});

test('server: access control unchanged — cross-seller and unauthorised regeneration blocked', async () => {
  await login('seller', 'SELL001', '1111');
  const list = await (await req('/api/bootstrap', { role: 'seller' })).json();
  const id = list.payments[0].id;
  await login('other', 'SELL002', '2222');
  assert.equal((await req(`/api/document/pdf?id=${id}&regenerate=1`, { role: 'other' })).status, 403);
  assert.equal((await req(`/api/document/pdf?id=${id}`, {})).status, 403, 'unauthenticated refused');
  assert.equal((await req(`/api/document/cancel`, { method: 'POST', role: 'other', body: { id, reason: 'x' } })).status, 403);
});
