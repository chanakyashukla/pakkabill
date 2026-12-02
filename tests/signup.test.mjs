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
}

const png = 'data:image/png;base64,' + Buffer.from('demo-pan-document-bytes').toString('base64');
const png2 = 'data:image/png;base64,' + Buffer.from('demo-aadhaar-document-bytes').toString('base64');
const SIGNUP = {
  brandName: 'Kumar Mobile Repair', ownerName: 'Ravi Kumar', pan: 'FGHJK5678L',
  phone: '+91 98222 33444', userId: 'KUMAR1', pin: '4321', pin2: '4321',
  sellerType: 'fixed_shop', address: 'Navi Mumbai', pinCode: '400703',
  aadhaarLast4: '1234', consent: true,
  businessType: { catId: 'repair', subId: 'device-repair', leafId: 'mobile-laptop', label: 'Repair · device repair · mobile & laptop' },
  documentPanDataUrl: png, documentAadhaarDataUrl: png2,
};

test.before(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pakkabill-signup-'));
  const port = 9900 + Math.floor(Math.random() * 90);
  proc = spawn(process.execPath, ['server.mjs'], {
    cwd: ROOT,
    env: { ...process.env, PAKKABILL_DATA_DIR: dataDir, PAKKABILL_PORT: String(port), PAKKABILL_BASE_URL: `http://localhost:${port}` },
  });
  base = `http://localhost:${port}`;
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('server start timeout')), 5000);
    proc.stdout.on('data', (d) => { if (String(d).includes('PAKKABILL_URL')) { clearTimeout(t); resolve(); } });
    proc.on('exit', (c) => reject(new Error('server exited ' + c)));
  });
});
test.after(() => { proc?.kill(); fs.rmSync(dataDir, { recursive: true, force: true }); });

test('signup: new seller creates an account waiting for approval', async () => {
  const res = await req('/api/signup', { method: 'POST', body: SIGNUP });
  assert.equal(res.status, 200);
  const r = await res.json();
  assert.equal(r.status, 'pending');
  assert.equal(r.userId, 'KUMAR1');
  assert.match(r.message, /waiting for approval/i);
  assert.match(r.message, /log in now/i, 'applicant may log in immediately');

  await login('ku', 'KUMAR1', '4321');
  const me = await (await req('/api/me', { role: 'ku' })).json();
  assert.equal(me.status, 'pending', 'account shows pending state');
  assert.equal(me.seller.businessType.leafId, 'mobile-laptop', 'business type saved');

  const blocked = await req('/api/payments', {
    method: 'POST', role: 'ku',
    body: { docType: 'sales_bill', customer: { name: 'C', phone: '9' }, items: [{ desc: 'x', qty: 1, rate: 100 }] },
  });
  assert.equal(blocked.status, 403, 'billing locked until admin verification');
  assert.match((await blocked.json()).error, /approval|pending/i);
});

test('signup: both PAN and Aadhaar documents are mandatory', async () => {
  const noDocs = await req('/api/signup', {
    method: 'POST',
    body: { ...SIGNUP, userId: 'NODOC1', pan: 'ABCDE9999Z', phone: '+91 90000 00011', documentPanDataUrl: '', documentAadhaarDataUrl: '' },
  });
  assert.equal(noDocs.status, 400);
  assert.match((await noDocs.json()).error, /PAN card and your Aadhaar card/);

  const onlyOne = await req('/api/signup', {
    method: 'POST',
    body: { ...SIGNUP, userId: 'ONEDOC', pan: 'ABCDE9999Z', phone: '+91 90000 00012', documentAadhaarDataUrl: '' },
  });
  assert.equal(onlyOne.status, 400, 'one document is not enough');
});

test('signup: validation — bad PAN, PIN mismatch, duplicate PAN and phone', async () => {
  assert.equal((await req('/api/signup', { method: 'POST', body: { ...SIGNUP, pan: 'BADPAN', userId: 'USR001' } })).status, 400);
  assert.equal((await req('/api/signup', { method: 'POST', body: { ...SIGNUP, userId: 'USR002', pin: '1111', pin2: '2222' } })).status, 400);
  const dupPan = await req('/api/signup', { method: 'POST', body: { ...SIGNUP, userId: 'USR003', phone: '+91 90000 00001' } });
  assert.equal(dupPan.status, 409);
  assert.match((await dupPan.json()).error, /already exists/);
  const dupPhone = await req('/api/signup', { method: 'POST', body: { ...SIGNUP, pan: 'ABCDE9999Z', userId: 'USR004' } });
  assert.equal(dupPhone.status, 409);
  const dupUser = await req('/api/signup', { method: 'POST', body: { ...SIGNUP, pan: 'ABCDE9999Z', phone: '+91 90000 00009', userId: 'KUMAR1' } });
  assert.equal(dupUser.status, 409, 'User ID must be unique');
  const noConsent = await req('/api/signup', { method: 'POST', body: { ...SIGNUP, pan: 'QRSTU6789V', phone: '+91 90000 00010', userId: 'USR005', consent: false } });
  assert.equal(noConsent.status, 400, 'consent is required');
});

test('admin: creates a seller with a one-time credential and approves signups', async () => {
  await login('adm', 'ADMIN001', '9876');
  const created = await (await req('/api/admin/sellers', {
    method: 'POST', role: 'adm',
    body: {
      brandName: 'Verma AC Care', ownerName: 'Suresh Verma', pan: 'PQRST9012K', phone: '+91 98111 22222',
      category: 'services', sellerType: 'service_provider', pinCode: '110001', address: 'New Delhi',
    },
  })).json();
  assert.ok(created.userId && created.tempPin, 'one-time credentials issued');
  assert.equal(created.tempPin.length, 6);

  await login('nv', created.userId, created.tempPin);
  const me = await (await req('/api/me', { role: 'nv' })).json();
  assert.equal(me.status, 'pending', 'admin-created seller starts pending');

  // approve both new sellers
  const overview = await (await req('/api/admin/overview', { role: 'adm' })).json();
  const kumar = overview.sellers.find((s) => s.brandName === 'Kumar Mobile Repair');
  const verma = overview.sellers.find((s) => s.brandName === 'Verma AC Care');
  assert.equal(kumar.createdBy, 'self');
  assert.equal(verma.createdBy, 'admin');
  for (const s of [kumar, verma]) {
    const ok = await req('/api/admin/verify', { method: 'POST', role: 'adm', body: { sellerId: s.id, status: 'approved' } });
    assert.equal(ok.status, 200);
  }

  // now the self-signed-up seller can generate documents
  const gen = await req('/api/payments', {
    method: 'POST', role: 'ku',
    body: {
      docType: 'sales_bill', customer: { name: 'First Customer', phone: '9' },
      items: [{ desc: 'Screen repair', qty: 1, rate: 1200 }],
    },
  });
  assert.equal(gen.status, 200, 'approved seller can bill');
});

test('products: catalog CRUD and suggestions feed', async () => {
  await login('ku', 'KUMAR1', '4321');
  const add = await (await req('/api/products', {
    method: 'POST', role: 'ku',
    body: { name: 'Screen replacement — 15.6" HD', kind: 'goods', rate: 4500, note: 'original part' },
  })).json();
  assert.ok(add.product.id);
  const list = await (await req('/api/products', { role: 'ku' })).json();
  assert.equal(list.products.length, 1);
  assert.equal(list.products[0].kind, 'goods');

  const svc = await (await req('/api/products', {
    method: 'POST', role: 'ku', body: { name: 'Professional service — installation & testing', kind: 'service', rate: 500 },
  })).json();
  assert.equal((await (await req('/api/products', { role: 'ku' })).json()).products.length, 2);

  await req('/api/products', { method: 'DELETE', role: 'ku', body: { id: svc.product.id } });
  assert.equal((await (await req('/api/products', { role: 'ku' })).json()).products.length, 1);

  // catalog is per-seller
  await login('adm', 'ADMIN001', '9876');
  await login('nv', 'SELL004', '000000').catch(() => {});
  await login('nv2', 'SELL001', '1111');
  assert.equal((await (await req('/api/products', { role: 'nv2' })).json()).products.length, 0, 'other sellers see their own catalog');
});

test('kyc: both documents stored, admin-only access per document', async () => {
  const res = await req('/api/signup', {
    method: 'POST',
    body: {
      ...SIGNUP, brandName: 'Iyer Electronics', ownerName: 'Meera Iyer',
      pan: 'LMNOP3456Q', phone: '+91 98333 44444', userId: 'IYER1', pin: '5555', pin2: '5555',
    },
  });
  assert.equal(res.status, 200);
  const overview = await (await req('/api/admin/overview', { role: 'adm' })).json();
  const iy = overview.sellers.find((s) => s.brandName === 'Iyer Electronics');
  assert.ok(iy.kyc.panDocFile, 'PAN document stored');
  assert.ok(iy.kyc.aadhaarDocFile, 'Aadhaar document stored');

  const panDoc = await req(`/api/admin/kyc-doc/${iy.id}`, { role: 'adm' });
  assert.equal(panDoc.status, 200, 'admin can view the PAN document');
  const aadhaarDoc = await req(`/api/admin/kyc-doc/${iy.id}?type=aadhaar`, { role: 'adm' });
  assert.equal(aadhaarDoc.status, 200, 'admin can view the Aadhaar document');
  const sellerView = await req(`/api/admin/kyc-doc/${iy.id}`, { role: 'ku' });
  assert.equal(sellerView.status, 403, 'sellers cannot access KYC documents');
  const anon = await req(`/api/admin/kyc-doc/${iy.id}`);
  assert.equal(anon.status, 403);
});

test('business type: taxonomy provides respected categories and suggestions', async () => {
  const data = fs.readFileSync(path.join(ROOT, 'public', 'js', 'catalog-data.js'), 'utf8');
  // the user's own examples must be present
  for (const label of ['Barber shop', 'Tyre services', 'Fruit & vegetable stall', 'Fish & seafood seller', 'Tailor shop', 'Kirana & grocery store', 'Medical store', 'Chaat & snack stall']) {
    assert.ok(data.includes(label), 'taxonomy includes: ' + label);
  }
  // research-grade breadth (measured: 18 categories · 49 sub-categories · 132 specialisations · 422 items)
  const cats = (data.match(/subs: \[/g) || []).length;
  const subCount = (data.match(/leaves: \[/g) || []).length;
  const leaves = (data.match(/items: \[/g) || []).length;
  const items = (data.match(/rate: \d+/g) || []).length;
  assert.ok(cats >= 15, `categories: ${cats} >= 15`);
  assert.ok(subCount >= 40, `sub-categories: ${subCount} >= 40`);
  assert.ok(leaves >= 100, `specialisations: ${leaves} >= 100`);
  assert.ok(items >= 350, `suggested items: ${items} >= 350`);
  // no demeaning labels
  for (const banned of ['cheap', 'low-class', 'unskilled', 'labourer only', 'hawker (informal)']) {
    assert.ok(!data.toLowerCase().includes(banned), 'must not contain: ' + banned);
  }
  assert.ok(data.includes('Haircut — men') && data.includes('Puncture repair'), 'practical service suggestions present');

  // seller can update their business type and receive recommendations
  await login('ku', 'KUMAR1', '4321');
  const set = await req('/api/profile/business-type', {
    method: 'POST', role: 'ku',
    body: { catId: 'grooming', subId: 'barber', leafId: 'barber-core', label: 'Grooming · barber' },
  });
  assert.equal(set.status, 200);
  const me = await (await req('/api/me', { role: 'ku' })).json();
  assert.equal(me.seller.businessType.leafId, 'barber-core');
});

test('guided tour and self-explanatory support exist', () => {
  const tour = fs.readFileSync(path.join(ROOT, 'public', 'js', 'tour.js'), 'utf8');
  assert.ok(tour.includes('maybeAutoStart'), 'tour shown on first login');
  assert.ok(tour.includes('Support'), 'tour explains Support');
  const sellerHtml = fs.readFileSync(path.join(ROOT, 'public', 'seller.html'), 'utf8');
  assert.ok(sellerHtml.includes('tour.js') && sellerHtml.includes('tour-start'), 'tour wired with replay button');
  assert.ok(sellerHtml.includes('How PakkaBill works'), 'Support explains what is where');
  assert.ok(sellerHtml.includes('bill-notice'), 'billing lock notice for pending sellers');
});

test('signup page and catalog UI exist', () => {
  const signup = fs.readFileSync(path.join(ROOT, 'public', 'signup.html'), 'utf8');
  assert.ok(signup.includes('waiting for approval'), 'signup shows the pending state');
  assert.ok(/consent/i.test(signup) && signup.includes('f-consent'), 'consent collected');
  const sellerHtml = fs.readFileSync(path.join(ROOT, 'public', 'seller.html'), 'utf8');
  assert.ok(sellerHtml.includes('catalog-list'), 'bill form has the saved-items dropdown');
  assert.ok(sellerHtml.includes('save-new-items'), 'option to save new items while billing');
  const adminHtml = fs.readFileSync(path.join(ROOT, 'public', 'admin.html'), 'utf8');
  assert.ok(adminHtml.includes('Add a service provider'), 'admin can add service providers');
  assert.ok(adminHtml.includes('kyc-doc'), 'admin reviews submitted documents');
});
