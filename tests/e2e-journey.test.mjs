import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/* Phase 12 — end-to-end release journey, executed against the real server:
   admin creates seller → temp credential → forced PIN change → verification →
   paid bill → genuine PDF → public verification → admin audit → recovery →
   new temp credential → forced change again → lifecycle controls. */
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..');
let proc, base, dataDir;
const cookies = {};

async function req(p, { method = 'GET', body, role } = {}) {
  const res = await fetch(base + p, {
    method,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(role ? { Cookie: cookies[role] } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    redirect: 'manual',
  });
  const sc = res.headers.get('set-cookie');
  if (sc && role) cookies[role] = sc.split(';')[0];
  return res;
}
async function login(role, userId, pin) {
  const res = await req('/api/login', { method: 'POST', body: { userId, pin }, role });
  assert.equal(res.status, 200, `login ${userId}`);
  return res.json();
}

test.before(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pakkabill-e2e-'));
  const port = 9800 + Math.floor(Math.random() * 50);
  proc = spawn(process.execPath, ['server.mjs'], {
    cwd: ROOT,
    env: { ...process.env, PAKKABILL_DATA_DIR: dataDir, PAKKABILL_PORT: String(port), PAKKABILL_BASE_URL: `http://localhost:${port}`, PUBLIC_APP_URL: 'https://pakkabill.example.in' },
  });
  base = `http://localhost:${port}`;
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('server start timeout')), 5000);
    proc.stdout.on('data', (d) => { if (String(d).includes('PAKKABILL_URL')) { clearTimeout(t); resolve(); } });
    proc.on('exit', (c) => reject(new Error('server exited ' + c)));
  });
});
test.after(() => { proc?.kill(); fs.rmSync(dataDir, { recursive: true, force: true }); });

test('e2e journey: admin → seller activation → paid bill → verification → recovery', async () => {
  // 1 — admin logs in
  await login('adm', 'ADMIN001', '9876');

  // 2 — admin creates a seller with a one-time credential
  const created = await (await req('/api/admin/sellers', {
    method: 'POST', role: 'adm',
    body: {
      brandName: 'Ravi Electronics Repair', ownerName: 'Ravi Kumar', pan: 'FGHJK5678L',
      phone: '+91 98222 33444', category: 'repair', sellerType: 'fixed_shop',
      pinCode: '400703', address: 'Navi Mumbai',
      businessType: { catId: 'repair', subId: 'device-repair', leafId: 'mobile-laptop', label: 'Repair · devices' },
    },
  })).json();
  assert.ok(created.tempPin && created.expiresInHours === 72, '3 — one-time credential with expiry delivered');

  // 4 — seller logs in with the temporary credential: activation required
  const first = await login('sell', created.userId, created.tempPin);
  assert.equal(first.pinChangeRequired, true, '4 — first login requires PIN replacement');
  const blocked = await req('/api/bootstrap', { role: 'sell' });
  assert.equal(blocked.status, 403, '5 — dashboard blocked until activation');

  // 5 — seller replaces the PIN
  const change = await req('/api/account/pin', {
    method: 'POST', role: 'sell', body: { newPin: '884422', newPin2: '884422' },
  });
  assert.equal(change.status, 200, 'PIN replaced');
  const afterChange = await req('/api/bootstrap', { role: 'sell' });
  assert.equal(afterChange.status, 200, 'dashboard unlocked after activation');

  // 6 — verification workflow: admin requests documents, seller responds, admin approves
  const docsReq = await req('/api/admin/request-docs', {
    method: 'POST', role: 'adm', body: { sellerId: created.id, note: 'Please re-send a clearer PAN photo' },
  });
  assert.equal(docsReq.status, 200);
  const png = 'data:image/png;base64,' + Buffer.from('clearer-pan-photo').toString('base64');
  const resubmit = await req('/api/kyc/upload', { method: 'POST', role: 'sell', body: { documentPanDataUrl: png } });
  assert.equal(resubmit.status, 200, 'seller resubmits requested documents');
  const approve = await req('/api/admin/verify', {
    method: 'POST', role: 'adm', body: { sellerId: created.id, status: 'approved', reason: 'documents verified' },
  });
  assert.equal(approve.status, 200, 'verification approved with recorded reason');

  // 7 — seller records a transaction and generates a paid bill
  const gen = await (await req('/api/payments', {
    method: 'POST', role: 'sell',
    body: {
      docType: 'sales_bill', paymentMode: 'UPI', paymentRef: 'UPI/TEST/1', paymentBasis: 'seller_confirmed',
      customer: { name: 'Test Customer', phone: '+91 90000 00001' },
      items: [{ desc: 'Screen replacement', qty: 1, rate: 4500 }],
      location: { pin: '400703', label: 'Navi Mumbai (mobile service)' },
    },
  })).json();
  assert.equal(gen.fee, 225, '5% fee on ₹4,500 received');

  // 8 — seller downloads the genuine PDF
  const pdf = await req(`/api/document/pdf?id=${gen.id}&download=1`, { role: 'sell' });
  assert.equal(pdf.status, 200);
  const bytes = Buffer.from(await pdf.arrayBuffer());
  assert.equal(bytes.subarray(0, 5).toString(), '%PDF-', 'genuine PDF');
  const { extractTextV2 } = await import('./helpers.mjs');
  const asText = extractTextV2(bytes);
  assert.ok(asText.includes('https://pakkabill.example.in/verify/'), 'production verification URL');
  assert.ok(!asText.includes('localhost'), 'no localhost in the document');

  // 9 — customer opens the public verification URL (privacy-clean)
  const doc = await (await req(`/api/document?id=${gen.id}`, { role: 'sell' })).json();
  const verifyRes = await fetch(base + '/verify/' + doc.verifyId);
  assert.equal(verifyRes.status, 200);
  const html = await verifyRes.text();
  assert.ok(html.includes('Ravi Electronics Repair') && html.includes(gen.docNo), 'public facts shown');
  for (const secret of ['FGHJK5678L', 'Test Customer', '90000 00001', 'Navi Mumbai']) {
    assert.ok(!html.includes(secret), `verification must not expose ${secret}`);
  }

  // 10 — admin reviews seller, transactions and audit trail
  const overview = await (await req('/api/admin/overview', { role: 'adm' })).json();
  const row = overview.sellers.find((s) => s.id === created.id);
  assert.equal(row.status, 'approved');
  assert.ok(row.docCount >= 1, 'admin sees the seller’s documents');
  const { audit } = await (await req('/api/admin/audit', { role: 'adm' })).json();
  const acts = audit.map((a) => a.action);
  for (const want of ['provider.create', 'login.ok', 'credential.pin_changed', 'kyc.request_docs', 'kyc.docs_resubmitted', 'provider.approved']) {
    assert.ok(acts.includes(want), 'audit shows ' + want);
  }

  // 11 — seller forgets PIN → recovery request
  const rec = await req('/api/recovery', { method: 'POST', body: { userId: created.userId, phone: '+91 98222 33444' } });
  assert.match((await rec.json()).message, /If this account exists/i);
  const { resets } = await (await req('/api/admin/resets', { role: 'adm' })).json();
  const pending = resets.find((r) => r.seller?.userId === created.userId && r.status === 'pending');
  assert.equal(pending.phoneMatches, true, 'registered contact confirmed');

  // 12 — admin authorises after verification → fresh temporary credential
  const issued = await (await req('/api/admin/reset', {
    method: 'POST', role: 'adm', body: { id: pending.id, approve: true },
  })).json();
  assert.equal(issued.tempPin.length, 4);
  assert.ok(issued.revokedSessions >= 1, 'existing sessions revoked on reset');

  // 13 — seller logs in with the new temp credential → forced change again
  const again = await login('sell2', created.userId, issued.tempPin);
  assert.equal(again.pinChangeRequired, true, 'replacement required on next login');
  const change2 = await req('/api/account/pin', {
    method: 'POST', role: 'sell2', body: { newPin: '135790', newPin2: '135790' },
  });
  assert.equal(change2.status, 200);
  assert.equal((await req('/api/bootstrap', { role: 'sell2' })).status, 200);

  // 14 — lifecycle: suspension blocks billing, reactivation restores it
  const susp = await req('/api/admin/seller-status', {
    method: 'POST', role: 'adm', body: { sellerId: created.id, status: 'suspended', reason: 'payment dispute review' },
  });
  assert.equal(susp.status, 200);
  const blockedBill = await req('/api/payments', {
    method: 'POST', role: 'sell2',
    body: { docType: 'sales_bill', customer: { name: 'C', phone: '9' }, items: [{ desc: 'x', qty: 1, rate: 100 }] },
  });
  assert.ok([401, 403].includes(blockedBill.status), 'suspended provider cannot bill (session revoked or blocked)');
  await req('/api/admin/seller-status', { method: 'POST', role: 'adm', body: { sellerId: created.id, status: 'active', reason: 'review complete' } });
  // suspension revoked the seller's sessions (by design) — a fresh login is required
  await login('sell3', created.userId, '135790');
  assert.equal((await req('/api/bootstrap', { role: 'sell3' })).status, 200, 'reactivated seller works again after fresh login');

  // archive preserves history (no deletion)
  const arch = await req('/api/admin/seller-status', {
    method: 'POST', role: 'adm', body: { sellerId: created.id, status: 'archived', reason: 'business closed' },
  });
  assert.equal(arch.status, 200);
  assert.equal((await arch.json()).historyPreserved, true);
  const { audit: audit2 } = await (await req('/api/admin/audit', { role: 'adm' })).json();
  assert.ok(audit2.map((a) => a.action).includes('provider.archived'));
});
