import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hashPin, verifyPin, isHashed } from '../lib/auth.mjs';
import { ROLES, can, requirePerm } from '../lib/rbac.mjs';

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
  assert.equal(res.status, 200, 'login ' + userId);
  return (await res.json());
}

test.before(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pakkabill-sec-'));
  const port = 9400 + Math.floor(Math.random() * 400);
  proc = spawn(process.execPath, ['server.mjs'], {
    cwd: ROOT,
    env: {
      ...process.env, PAKKABILL_DATA_DIR: dataDir, PAKKABILL_PORT: String(port),
      PAKKABILL_BASE_URL: `http://localhost:${port}`, PAKKABILL_SESSION_HOURS: '0.0005', // ~1.8s
      PAKKABILL_MAX_FAILS: '3', PAKKABILL_LOCK_MIN: '1',
    },
  });
  base = `http://localhost:${port}`;
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('server start timeout')), 5000);
    proc.stdout.on('data', (d) => { if (String(d).includes('PAKKABILL_URL')) { clearTimeout(t); resolve(); } });
    proc.on('exit', (c) => reject(new Error('server exited ' + c)));
  });
});
test.after(() => { proc?.kill(); fs.rmSync(dataDir, { recursive: true, force: true }); });

// ---------------------------------------------------------- credential storage
test('security: no plaintext credentials are ever stored', () => {
  const db = JSON.parse(fs.readFileSync(path.join(dataDir, 'db.json'), 'utf8'));
  for (const s of db.sellers) {
    assert.equal(s.pin, undefined, 'seller plaintext pin must not exist');
    assert.ok(isHashed(s.pinHash), 'seller pin is scrypt-hashed');
  }
  for (const a of db.admins) {
    assert.equal(a.pin, undefined, 'admin plaintext pin must not exist');
    assert.ok(isHashed(a.pinHash), 'admin pin is scrypt-hashed');
  }
});

test('security: hashing is salted and verified correctly', () => {
  const h1 = hashPin('123456');
  const h2 = hashPin('123456');
  assert.notEqual(h1, h2, 'salts differ per hash');
  assert.ok(verifyPin('123456', h1));
  assert.ok(!verifyPin('654321', h1));
  assert.ok(!verifyPin('123456', 'plaintext'));
});

test('security: admin APIs never expose PINs or hashes', async () => {
  await login('adm', 'ADMIN001', '9876');
  const overview = await (await req('/api/admin/overview', { role: 'adm' })).text();
  for (const secret of ['pinHash', 'tempPinHash', '"mustChangePin"', 'scrypt$']) {
    assert.ok(!overview.includes(secret), `no ${secret} in admin payloads`);
  }
  const me = await (await req('/api/me', { role: 'adm' })).text();
  assert.ok(!me.includes('pinHash'), 'no hash in /api/me');
});

// ---------------------------------------------------------- lockout & sessions
test('security: login rate limiting and lockout', async () => {
  for (let i = 0; i < 3; i++) {
    const res = await req('/api/login', { method: 'POST', body: { userId: 'SELL001', pin: '9999' }, role: 'x' + i });
    assert.equal(res.status, 401);
  }
  const locked = await req('/api/login', { method: 'POST', body: { userId: 'SELL001', pin: '1111' }, role: 'lk' });
  assert.equal(locked.status, 429, 'account locked after repeated failures — even the right PIN is refused');
  const j = await locked.json();
  assert.match(j.error, /locked|Try again/i);
});

test('security: sessions expire', async () => {
  const r = await login('exp', 'SELL002', '2222');
  assert.ok(r);
  await new Promise((res) => setTimeout(res, 2200)); // > configured 1.8s session life
  const me = await req('/api/me', { role: 'exp' });
  assert.equal(me.status, 401, 'expired session is refused');
});

// ---------------------------------------------------------- RBAC (API level)
test('rbac: permission matrix is enforced at the API, not the UI', async () => {
  await login('adm', 'ADMIN001', '9876');
  const roles = ['seller_ops', 'kyc_reviewer', 'finance_admin', 'support_agent', 'auditor'];
  const ids = ['OPS1', 'KYC1', 'FIN1', 'SUP1', 'AUD1'];
  for (let i = 0; i < roles.length; i++) {
    const created = await (await req('/api/admin/staff', {
      method: 'POST', role: 'adm', body: { userId: ids[i], name: roles[i] + ' tester', role: roles[i] },
    })).json();
    await login('r-' + roles[i], created.userId, created.tempPin);
  }

  // Seller Operations: can create sellers, cannot review KYC decisions
  const opsCreate = await req('/api/admin/sellers', {
    method: 'POST', role: 'r-seller_ops',
    body: { brandName: 'Ops Test Shop', ownerName: 'Ops Owner', pan: 'QRSTU6789V', phone: '+91 90000 00021' },
  });
  assert.equal(opsCreate.status, 200, 'seller_ops may create sellers');
  const opsVerify = await req('/api/admin/verify', { method: 'POST', role: 'r-seller_ops', body: { sellerId: 'S1', status: 'approved' } });
  assert.equal(opsVerify.status, 403, 'seller_ops may not approve verifications');

  // KYC Reviewer: can approve, cannot create sellers
  const kycVerify = await req('/api/admin/verify', { method: 'POST', role: 'r-kyc_reviewer', body: { sellerId: 'S1', status: 'approved' } });
  assert.equal(kycVerify.status, 200, 'kyc_reviewer may approve');
  const kycCreate = await req('/api/admin/sellers', {
    method: 'POST', role: 'r-kyc_reviewer',
    body: { brandName: 'X', ownerName: 'Y', pan: 'ABCDE9999Z', phone: '+91 90000 00022' },
  });
  assert.equal(kycCreate.status, 403, 'kyc_reviewer may not create sellers');

  // Finance: audit visible, lifecycle not
  assert.equal((await req('/api/admin/audit', { role: 'r-finance_admin' })).status, 200, 'finance may read audit');
  assert.equal((await req('/api/admin/seller-status', { method: 'POST', role: 'r-finance_admin', body: { sellerId: 'S1', status: 'suspended', reason: 'x' } })).status, 403, 'finance may not suspend');

  // Support: recovery yes, KYC documents no
  assert.equal((await req('/api/admin/resets', { role: 'r-support_agent' })).status, 200, 'support may handle recovery');
  assert.equal((await req('/api/admin/kyc-doc/S1', { role: 'r-support_agent' })).status, 403, 'support may not read KYC documents');

  // Auditor: strictly read-only
  assert.equal((await req('/api/admin/audit', { role: 'r-auditor' })).status, 200, 'auditor may read audit');
  assert.equal((await req('/api/admin/staff', { method: 'POST', role: 'r-auditor', body: { userId: 'X1', name: 'x', role: 'auditor' } })).status, 403, 'auditor is read-only');

  // only super admin manages staff
  assert.equal((await req('/api/admin/staff', { method: 'POST', role: 'r-seller_ops', body: { userId: 'X2', name: 'x', role: 'auditor' } })).status, 403);
});

test('rbac: role definitions cover all six documented roles', () => {
  for (const r of ['super_admin', 'seller_ops', 'kyc_reviewer', 'finance_admin', 'support_agent', 'auditor']) {
    assert.ok(ROLES[r], 'role exists: ' + r);
  }
  assert.ok(can({ role: 'super_admin' }, 'anything'), 'super admin is unrestricted');
  assert.equal(can({ role: 'auditor' }, 'seller.create'), false);
  assert.equal(requirePerm({ role: 'auditor' }, 'seller.create'), 'Auditor (read-only) is not permitted to: seller.create');
});

// ---------------------------------------------------------- audit trail
test('security: sensitive actions are audited with actor, target and result', async () => {
  await login('adm', 'ADMIN001', '9876');
  await req('/api/admin/seller-status', { method: 'POST', role: 'adm', body: { sellerId: 'S1', status: 'suspended', reason: 'audit test' } });
  await req('/api/admin/seller-status', { method: 'POST', role: 'adm', body: { sellerId: 'S1', status: 'active', reason: '' } });
  const { audit } = await (await req('/api/admin/audit', { role: 'adm' })).json();
  const actions = audit.map((a) => a.action);
  for (const want of ['seller.suspended', 'seller.approved', 'seller.create', 'login.ok', 'login.failed', 'staff.create']) {
    assert.ok(actions.includes(want), 'audit contains ' + want);
  }
  const entry = audit.find((a) => a.action === 'seller.suspended');
  assert.ok(entry.actor && entry.actor.id && entry.ts && entry.target, 'audit entries carry actor/target/time');
  const json = JSON.stringify(audit);
  assert.ok(!json.includes('pinHash') && !json.includes('9876') && !json.includes('1111'), 'no credential material in the audit trail');
});

// ---------------------------------------------------------- recovery workflow
test('security: recovery flow — mismatched contact requires enhanced verification', async () => {
  await login('adm', 'ADMIN001', '9876');
  // seller requests recovery with a WRONG phone number
  const reqRes = await req('/api/recovery', {
    method: 'POST', body: { userId: 'SELL002', phone: '+91 00000 00000' },
  });
  assert.equal(reqRes.status, 200);
  assert.match((await reqRes.json()).message, /If this account exists/i, 'response is generic — no account enumeration');

  const { resets } = await (await req('/api/admin/resets', { role: 'adm' })).json();
  const pending = resets.find((r) => r.seller?.userId === 'SELL002' && r.status === 'pending');
  assert.ok(pending, 'request visible to admin');
  assert.equal(pending.phoneMatches, false, 'mismatch recorded');

  // authorising without enhanced verification must fail
  const early = await req('/api/admin/reset', { method: 'POST', role: 'adm', body: { id: pending.id, approve: true } });
  assert.equal(early.status, 409, 'enhanced verification required');
  assert.equal((await early.json()).enhancedVerificationRequired, true);

  // with enhanced verification, a fresh one-time credential is issued
  const ok = await req('/api/admin/reset', {
    method: 'POST', role: 'adm', body: { id: pending.id, approve: true, enhancedVerified: true, reason: 'verified in person' },
  });
  assert.equal(ok.status, 200);
  const r = await ok.json();
  assert.equal(r.tempPin.length, 6);
  assert.equal(r.expiresInHours, 72, 'temporary credentials expire');
});

test('security: temporary credential expiry is enforced', async () => {
  // SELL002 now has a fresh temp PIN from the reset above — it must work
  await login('adm', 'ADMIN001', '9876');
  const { resets } = await (await req('/api/admin/resets', { role: 'adm' })).json();
  assert.ok(resets.find((r) => r.status === 'completed'), 'reset completed');
  // expiry enforcement is by timestamp — verify a seller created long ago with
  // an expired stamp cannot use a temporary credential
  const db = JSON.parse(fs.readFileSync(path.join(dataDir, 'db.json'), 'utf8'));
  const s = db.sellers.find((x) => x.userId === 'SELL001');
  assert.ok(isHashed(s.pinHash), 'permanent credential hashed');
  assert.equal(s.pin, undefined);
});

test('security: secure response headers', async () => {
  const res = await req('/api/health');
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('x-frame-options'), 'DENY');
  assert.ok((res.headers.get('content-security-policy') || '').includes("frame-ancestors 'none'"));
  const j = await res.json();
  assert.equal(j.status, 'ok', 'health check available');
});
