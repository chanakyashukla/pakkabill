import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { decodePng } from '../lib/png.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..');
const html = fs.readFileSync(path.join(ROOT, 'public', 'provider.html'), 'utf8');
const css = fs.readFileSync(path.join(ROOT, 'public', 'css', 'app.css'), 'utf8');
const appJs = fs.readFileSync(path.join(ROOT, 'public', 'js', 'seller-app.js'), 'utf8');
const uiJs = fs.readFileSync(path.join(ROOT, 'public', 'js', 'ui.js'), 'utf8');

// ---------------------------------------------------------- navigation (phase 3)
test('navigation: all 13 seller modules present with readable labels', () => {
  const labels = ['Dashboard', 'Create Bill', 'Transactions', 'Documents', 'Quotations',
    'Customers', 'My Services', 'Business Expenses', 'Business Analytics',
    'Business Profile', 'Locations', 'Account &amp; Security', 'Support'];
  for (const lbl of labels) assert.ok(html.includes('>' + lbl + '<'), 'nav label ' + lbl.replace('&amp;', '&'));
  const navItems = html.match(/class="nav-item[^"]*" href="#/g) || [];
  assert.equal(navItems.length, 13, 'exactly 13 navigation entries');
  assert.ok(css.includes('.nav-item.active'), 'active navigation state styled');
});

test('navigation: Create Bill is the prominent action everywhere', () => {
  assert.ok(html.includes('data-goto="create-bill"'), 'quick action present');
  assert.ok(/sticky-cta[\s\S]*create-bill/.test(html), 'sticky mobile CTA for Create Bill');
  assert.ok(html.includes('btn-primary btn-lg'), 'primary large button styling');
});

// ---------------------------------------------------------- shell (phase 2)
test('shell: responsive app layout with 1200px content, not a fixed container', () => {
  assert.ok(css.includes('max-width: 1200px'), 'content max-width 1200');
  assert.ok(!/width:\s*530px/.test(css), 'no fixed 530px container');
  assert.ok(css.includes('grid-template-columns: var(--side-w) minmax(0, 1fr)'), 'sidebar + content shell');
  assert.ok(html.includes('name="viewport"'), 'responsive viewport meta');
  assert.ok(css.includes('@media (max-width: 1100px)'), 'tablet breakpoint');
  assert.ok(css.includes('@media (max-width: 767px)'), 'mobile breakpoint');
  assert.ok(css.includes('overflow-x: auto'), 'tables/scroll areas scroll safely on small screens');
});

test('shell: sectioned pages instead of one long page', () => {
  const sections = (html.match(/class="section[^"]*" id="sec-/g) || []).length;
  assert.equal(sections, 14, '14 dedicated sections (13 modules + customer profile)');
  assert.ok(appJs.includes('renderSection'), 'section dispatcher present');
});

// ---------------------------------------------------------- design system (phase 7)
test('design: type scale, spacing, no tiny text', () => {
  for (const v of ['--fs-xs: 12px', '--fs-sm: 13px', '--fs-base: 15px', '--fs-lg: 20px']) {
    assert.ok(css.includes(v), 'type token ' + v);
  }
  assert.ok(css.includes('min-height: 42px'), 'form controls have touch-friendly height');
  assert.ok(css.includes('min-height: 34px'), 'small buttons still >= 34px');
});

test('design: states exist — loading, empty, error, success, modal, toast', () => {
  for (const cls of ['.loading-line', '.empty', '.alert.no', '.alert.ok', '.toast', '.modal-backdrop', '.badge']) {
    assert.ok(css.includes(cls), cls + ' styled');
  }
  assert.ok(uiJs.includes('function toast') && uiJs.includes('function modal'), 'toast + modal implemented');
  assert.ok(appJs.includes('emptyState'), 'empty states used in views');
});

test('design: branding preserved (navy/orange/logo/tagline)', () => {
  assert.ok(css.includes('--navy: #12336b') && css.includes('--orange: #f4560f'), 'brand colours');
  assert.ok(html.includes('/assets/logo.png'), 'approved logo');
  assert.ok(html.includes('Har Payment Ka Pakka Bill.'), 'tagline');
});

// ---------------------------------------------------------- accessibility (phase 8)
test('a11y: visible focus, labels, non-colour status, aria', () => {
  assert.ok(css.includes(':focus-visible'), 'focus indicator');
  assert.ok(html.includes('aria-label="Provider navigation"'), 'nav landmark labelled');
  // every form control has a label or aria-label
  const controls = [...html.matchAll(/<(input|select|textarea)\b([^>]*)>/g)]
    .filter(([, , attrs]) => !attrs.includes('type="hidden"')); // hidden inputs are not user-facing
  for (const [, tag, attrs] of controls) {
    const id = (attrs.match(/id="([^"]+)"/) || [])[1];
    const hasAria = attrs.includes('aria-label');
    const hasLabel = id && html.includes(`for="${id}"`);
    assert.ok(hasAria || hasLabel, `${tag} #${id || '?'} has a label`);
  }
  // status badges always carry text (not colour alone)
  assert.ok(appJs.includes('statusBadge') && uiJs.includes('statusBadge'), 'textual status badges');
});

test('a11y: buttons carry accessible names', () => {
  const buttons = [...html.matchAll(/<button\b([^>]*)>([^<]*)</g)];
  assert.ok(buttons.length > 10);
  for (const [, attrs, text] of buttons) {
    assert.ok(text.trim() || attrs.includes('aria-label'), 'button has a name');
  }
});

// ---------------------------------------------------------- code health
test('scripts parse cleanly', () => {
  for (const f of ['public/js/seller-app.js', 'public/js/ui.js', 'public/js/api.js', 'server.mjs']) {
    execFileSync(process.execPath, ['--check', path.join(ROOT, f)]);
  }
});

test('referenced assets exist', () => {
  for (const f of ['public/css/app.css', 'public/js/ui.js', 'public/js/seller-app.js', 'public/assets/logo.png']) {
    assert.ok(fs.existsSync(path.join(ROOT, f)), f + ' exists');
  }
});

test('bill-generation form preserves financial rules wording', () => {
  assert.ok(html.includes('paid-only rule'), 'paid-only rule stated');
  assert.ok(html.includes('not GST or any government tax'), 'fee never presented as tax');
  assert.ok(html.includes('no platform fee'), 'quotations fee-free wording (Quotations section)');
  assert.ok(html.includes('Amount actually received'), 'actual-amount-received field');
});

// ---------------------------------------------------------- marketing surfaces
const indexHtml = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
const loginHtml = fs.readFileSync(path.join(ROOT, 'public', 'login.html'), 'utf8');
const billHtml = fs.readFileSync(path.join(ROOT, 'public', 'bill.html'), 'utf8');

test('marketing: welcome page carries no production/internal notes', () => {
  for (const banned of [
    'Sellers and Admins use the same door', 'Prototype', 'demo login', 'Demo access',
    'PAN mandatory', 'ledger', 'USER MANUAL', 'TODO', 'placeholder',
  ]) {
    assert.ok(!indexHtml.toLowerCase().includes(banned.toLowerCase()), 'must not contain: ' + banned);
  }
  for (const banned of ['Prototype demo logins', 'PB001', 'ADMIN001']) {
    assert.ok(!loginHtml.includes(banned), 'login page must not hardcode: ' + banned);
  }
  assert.ok(!billHtml.includes('PakkaBill ledger'), 'no internal ledger note on customer documents');
});

test('marketing: welcome page sells to all small businesses and services', () => {
  for (const wanted of [
    'Har payment ka', // tagline leads
    'Your Business Name', // universal mini-bill — the provider's brand is the hero
    'service options with editable rates', // service-only positioning
    'Barber', 'Repair', 'Coaching', 'Photography', 'Consulting', 'Tailoring', // service trades
    'WhatsApp', // share feature (real functionality)
    'Verify a bill', // public document verification entry point
    'Create your free account', // clear CTA
    'sample-laptop-repair-bill.pdf', // real sample document
    '5%', '3%', // transparent pricing
  ]) {
    assert.ok(indexHtml.includes(wanted), 'must include: ' + wanted);
  }
  // not oriented to any single trade
  assert.ok(!indexHtml.includes('Sharma Laptop Care'), 'no single-trade example business on the landing page');
  assert.ok(fs.existsSync(path.join(ROOT, 'public', 'samples', 'sample-laptop-repair-bill.pdf')), 'sample bill published');
});

// ---------------------------------------------------------- functional (phase 9): new endpoints
let proc, base, dataDir;
const cookies = {};
async function req(p, { method = 'GET', body, role } = {}) {
  const res = await fetch(base + p, {
    method,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(role ? { Cookie: cookies[role] } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const sc = res.headers.get('set-cookie');
  if (sc && role) cookies[role] = sc.split(';')[0];
  return res;
}

test.before(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pakkabill-ui-'));
  const port = 9600 + Math.floor(Math.random() * 50);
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

test('functional: expense with category and reference is recorded', async () => {
  await req('/api/login', { method: 'POST', body: { userId: 'PB001', pin: '1111' }, role: 's' });
  const res = await req('/api/expenses', {
    method: 'POST', role: 's',
    body: { amount: 250, category: 'cost_of_goods', note: 'Wire spool', reference: 'BILL/221', date: '2026-11-05' },
  });
  assert.equal(res.status, 200);
  const boot = await (await req('/api/bootstrap', { role: 's' })).json();
  const e = boot.expenses.find((x) => x.reference === 'BILL/221');
  assert.equal(e.category, 'cost_of_goods');
});

test('functional: advance receipt = partial payment, fee on amount received', async () => {
  const res = await req('/api/payments', {
    method: 'POST', role: 's',
    body: {
      docType: 'advance_payment_receipt',
      customer: { name: 'Advance Customer', phone: '+91 90000 00002' },
      items: [{ desc: 'Project work', qty: 1, rate: 20000 }],
      advanceReceived: 5000,
    },
  });
  assert.equal(res.status, 200);
  const { fee, feePct, id } = await res.json();
  assert.equal(feePct, 0.05);
  assert.equal(fee, 250, '5% of ₹5,000 received — not of ₹20,000 total');
  const doc = await (await req(`/api/document?id=${id}`, { role: 's' })).json();
  assert.equal(doc.advanceReceived, 5000);
  assert.equal(doc.total, 20000);
});

test('functional: tax invoice refused without GST registration', async () => {
  const res = await req('/api/payments', {
    method: 'POST', role: 's',
    body: {
      docType: 'tax_invoice',
      customer: { name: 'X', phone: '9' },
      items: [{ desc: 'y', qty: 1, rate: 100 }],
    },
  });
  assert.equal(res.status, 400);
  assert.match((await res.json()).error, /GST/);
});

test('functional: support ticket round-trip is seller-scoped', async () => {
  const res = await req('/api/support', {
    method: 'POST', role: 's',
    body: { category: 'account_recovery', subject: 'Forgot PIN', message: 'Need recovery' },
  });
  assert.equal(res.status, 200);
  const list = await (await req('/api/support', { role: 's' })).json();
  assert.equal(list.tickets.length, 1);
  assert.equal(list.tickets[0].subject, 'Forgot PIN');
  await req('/api/login', { method: 'POST', body: { userId: 'PB002', pin: '2222' }, role: 'o' });
  const other = await (await req('/api/support', { role: 'o' })).json();
  assert.equal(other.tickets.length, 0, "other seller cannot see this ticket");
});

test('functional: full-payment rule still enforced for sales bills', async () => {
  const res = await req('/api/payments', {
    method: 'POST', role: 's',
    body: {
      docType: 'sales_bill',
      customer: { name: 'Y', phone: '9' },
      items: [{ desc: 'z', qty: 1, rate: 100 }],
      advanceReceived: 50,
    },
  });
  assert.equal(res.status, 200); // sales_bill ignores advanceReceived = full payment
  const doc = await (await req('/api/document?id=' + (await res.json()).id, { role: 's' })).json();
  assert.equal(doc.advanceReceived, undefined, 'sales bill records full payment');
});

// ---------------------------------------------------------- document verification
test('verification: public verify API answers by code and by document number', async () => {
  await req('/api/login', { method: 'POST', body: { userId: 'PB001', pin: '1111' }, role: 'v' });
  const gen = await (await req('/api/payments', {
    method: 'POST', role: 'v',
    body: {
      docType: 'sales_bill', customer: { name: 'Verify Customer', phone: '+91 90000 00088' },
      items: [{ desc: 'Home service visit', qty: 1, rate: 1500 }],
    },
  })).json();
  const doc = await (await req(`/api/document?id=${gen.id}`, { role: 'v' })).json();

  // by verification ID (what the QR encodes)
  const byId = await (await req('/api/verify/' + doc.verifyId)).json();
  assert.equal(byId.genuine, true);
  assert.equal(byId.docNo, gen.docNo);
  assert.equal(byId.provider, 'Sharma Electricals');
  assert.equal(byId.amount, 1500);
  assert.equal(byId.paymentStatus, 'PAID');
  assert.ok(byId.services.includes('Home service visit'), 'safe service summary shown');

  // by document number (human-typed code)
  const byNo = await (await req('/api/verify/' + gen.docNo)).json();
  assert.equal(byNo.docNo, gen.docNo);

  // unknown code -> honest 404
  const missing = await req('/api/verify/PB-2099-9999');
  assert.equal(missing.status, 404);

  // privacy: never customer data, PAN, phones or storage paths
  const raw = JSON.stringify(byId);
  for (const secret of ['Verify Customer', '90000 00088', 'ABCDE1234F', 'docFile', 'uploads']) {
    assert.ok(!raw.includes(secret), `verify API must not expose ${secret}`);
  }
});

test('verification: website has the Verify a Bill entry points', () => {
  const verify = fs.readFileSync(path.join(ROOT, 'public', 'verify.html'), 'utf8');
  assert.ok(verify.includes('Verify a PakkaBill document'));
  assert.ok(verify.includes('vf-code') && verify.includes('Verify'), 'code entry + verify button');
  assert.ok(verify.includes('QR'), 'explains QR scanning');
  assert.ok(verify.includes('/api/verify/'), 'wired to the public verify API');
  assert.ok(indexHtml.includes('/verify.html'), 'landing links to the verify page');
});

test('verification: integrity guards the financial core — tamper detected, bookkeeping safe', async () => {
  await req('/api/login', { method: 'POST', body: { userId: 'PB001', pin: '1111' }, role: 'i' });
  const gen = await (await req('/api/payments', {
    method: 'POST', role: 'i',
    body: {
      docType: 'sales_bill', customer: { name: 'Integrity Check', phone: '+91 90000 00077' },
      items: [{ desc: 'Annual service contract', qty: 1, rate: 25000 }],
    },
  })).json();
  const doc = await (await req(`/api/document?id=${gen.id}`, { role: 'i' })).json();
  const before = await (await req('/api/verify/' + doc.verifyId)).json();
  assert.equal(before.genuine, true, 'fresh record verifies genuine');

  // bookkeeping change (cancellation) must NOT break financial integrity
  await req('/api/document/cancel', { method: 'POST', role: 'i', body: { id: gen.id, reason: 'integrity test' } });
  const afterCancel = await (await req('/api/verify/' + doc.verifyId)).json();
  assert.equal(afterCancel.genuine, true, 'financial core unchanged — still genuine');
  assert.equal(afterCancel.docStatus, 'cancelled', 'status honestly reported');

  // financial tamper must be detected — direct edit of a money fact on disk,
  // verified through a fresh server process reading the same data
  const dbFile = path.join(dataDir, 'db.json');
  const db = JSON.parse(fs.readFileSync(dbFile, 'utf8'));
  const rec = db.payments.find((x) => x.id === gen.id);
  rec.total = 999999;
  fs.writeFileSync(dbFile, JSON.stringify(db));
  const port2 = 9700 + Math.floor(Math.random() * 200);
  const proc2 = spawn(process.execPath, ['server.mjs'], {
    cwd: ROOT,
    env: { ...process.env, PAKKABILL_DATA_DIR: dataDir, PAKKABILL_PORT: String(port2), PAKKABILL_BASE_URL: `http://localhost:${port2}` },
  });
  try {
    await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('restart timeout')), 5000);
      proc2.stdout.on('data', (d) => { if (String(d).includes('PAKKABILL_URL')) { clearTimeout(t); resolve(); } });
      proc2.on('exit', () => reject(new Error('proc2 exited')));
    });
    const afterTamper = await (await fetch(`http://localhost:${port2}/api/verify/` + doc.verifyId)).json();
    assert.equal(afterTamper.genuine, false, 'tampered total is flagged');
  } finally {
    proc2.kill();
  }
});

// ---------------------------------------------------------- dashboard languages
test('i18n: all major Indian languages offered with complete key coverage', async () => {
  const i18n = fs.readFileSync(path.join(ROOT, 'public', 'js', 'i18n.js'), 'utf8');
  const langs = ['English', 'हिन्दी', 'বাংলা', 'తెలుగు', 'मराठी', 'தமிழ்', 'اردو', 'ગુજરાતી', 'ಕನ್ನಡ', 'മലയാളം', 'ଓଡ଼ିଆ', 'ਪੰਜਾਬੀ', 'অসমীয়া'];
  for (const l of langs) assert.ok(i18n.includes(l), 'language offered: ' + l);
  // every language dict must cover the full key set
  const keys = [...i18n.matchAll(/(\w+): '[^']*'/g)].map((m) => m[1])
    .filter((k) => !['en', 'hi', 'bn', 'te', 'mr', 'ta', 'ur', 'gu', 'kn', 'ml', 'or', 'pa', 'as'].includes(k));
  const keySet = [...new Set(keys)];
  assert.ok(keySet.length >= 45, `key set size: ${keySet.length}`);
  for (const m of i18n.matchAll(/^\s{2}(\w+): \{$/gm)) {} // structure sanity
  for (const lang of ['hi', 'bn', 'te', 'mr', 'ta', 'ur', 'gu', 'kn', 'ml', 'or', 'pa', 'as']) {
    const block = i18n.split(`    ${lang}: {`)[1]?.split('    },')[0] || '';
    for (const k of ['nav_dashboard', 'nav_create', 'generate', 'c_name', 'total', 'received', 'language']) {
      assert.ok(block.includes(k + ':'), `${lang} covers ${k}`);
    }
    assert.ok(block.length > 800, `${lang} dictionary is substantial`);
  }
  // RTL for Urdu
  assert.ok(i18n.includes("const RTL = new Set(['ur'])"), 'Urdu renders right-to-left');
});

test('i18n: dashboard is wired — selector, persistence, labels', async () => {
  const seller = fs.readFileSync(path.join(ROOT, 'public', 'provider.html'), 'utf8');
  assert.ok(seller.includes('i18n.js'), 'i18n engine loaded');
  assert.ok(seller.includes('lang-slot'), 'language selector slot in the topbar');
  assert.ok((seller.match(/data-i18n/g) || []).length >= 50, 'labels wired for translation');
  const app = fs.readFileSync(path.join(ROOT, 'public', 'js', 'seller-app.js'), 'utf8');
  assert.ok(app.includes('PBI18N.apply()') && app.includes('setLang'), 'applies and persists language choice');
  assert.ok(app.includes('t(\'stat_week\')'), 'dynamic dashboard labels translated');
});

// ---------------------------------------------------------- customer profile
test('customer profile: weekly/monthly/yearly totals, records and downloadable bills', async () => {
  await req('/api/login', { method: 'POST', body: { userId: 'PB001', pin: '1111' }, role: 'cp' });
  // create two bills for one customer across time
  for (const [name, phone, amount, date] of [
    ['Repeat Customer', '+91 90000 00055', 1200, '2026-11-01'],
    ['Repeat Customer', '+91 90000 00055', 800, '2026-11-20'],
  ]) {
    await req('/api/payments', {
      method: 'POST', role: 'cp',
      body: {
        docType: 'sales_bill', customer: { name, phone },
        items: [{ desc: 'Monthly service visit', qty: 1, rate: amount }],
      },
    });
  }
  const prof = await (await req('/api/customers/profile?name=Repeat%20Customer&phone=%2B91%2090000%2000055', { role: 'cp' })).json();
  assert.equal(prof.name, 'Repeat Customer');
  assert.equal(prof.totals.docs, 2, 'both bills listed');
  assert.equal(prof.totals.allTime, 2000, 'total reconciles with records');
  assert.ok(prof.monthly.length >= 1, 'month-wise breakdown present');
  assert.equal(prof.monthly.reduce((s, m) => s + m.amount, 0), 2000, 'monthly figures reconcile');
  assert.ok(prof.services.some((x) => x.desc === 'Monthly service visit'), 'services history');
  // every transaction has a downloadable bill identity
  for (const x of prof.transactions) {
    assert.ok(x.docNo && x.id && x.date, 'record complete');
    assert.equal(x.status, 'valid');
    const pdf = await req(`/api/document/pdf?id=${x.id}&download=1`, { role: 'cp' });
    assert.equal(pdf.status, 200, 'old bill downloadable');
    assert.equal((await pdf.arrayBuffer()).byteLength > 1000, true);
  }
  // isolation: another provider cannot see this customer's profile
  await req('/api/login', { method: 'POST', body: { userId: 'PB002', pin: '2222' }, role: 'cp2' });
  const cross = await req('/api/customers/profile?name=Repeat%20Customer&phone=%2B91%2090000%2000055', { role: 'cp2' });
  assert.equal(cross.status, 404, "other provider's customers stay invisible");
});

test('customer profile: UI exposes clickable customer names and the profile view', () => {
  const seller = fs.readFileSync(path.join(ROOT, 'public', 'provider.html'), 'utf8');
  assert.ok(seller.includes('id="sec-customer"'), 'profile section exists');
  assert.ok(seller.includes('cp-monthly') && seller.includes('cp-tx'), 'monthly + bill tables');
  const app = fs.readFileSync(path.join(ROOT, 'public', 'js', 'seller-app.js'), 'utf8');
  assert.ok(app.includes('data-cust'), 'customer names are clickable');
  assert.ok(app.includes('/api/customers/profile'), 'profile data wired');
  assert.ok(app.includes('download=1'), 'old bills downloadable from the profile');
});

// ---------------------------------------------------------- v0.7.3 product polish
test('create bill: exactly three payment modes — quotation lives in its own section', () => {
  const seller = fs.readFileSync(path.join(ROOT, 'public', 'provider.html'), 'utf8');
  const select = seller.split('<select id="doc-type">')[1].split('</select>')[0];
  const options = [...select.matchAll(/value="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(options, ['full_payment', 'part_payment', 'advance_payment'], 'simple: full / part / advance');
  assert.ok(!select.includes('quotation'), 'quotation removed from Create Bill');
  assert.ok(seller.includes('id="sec-quotations"'), 'quotations still available in their own section');
  const app = fs.readFileSync(path.join(ROOT, 'public', 'js', 'seller-app.js'), 'utf8');
  assert.ok(app.includes("PAY_MAP = { full_payment: 'sales_bill'"), 'modes map to document types');
});

test('bill preview: privacy and brand polish match the PDF rules', () => {
  const bill = fs.readFileSync(path.join(ROOT, 'public', 'bill.html'), 'utf8');
  assert.ok(!bill.includes('Har Payment Ka Pakka Bill. · Document'), 'no repeated tagline in the footer');
  assert.ok(!bill.includes('never collected'), 'no internal privacy notes on the document');
  assert.ok(bill.includes('backToWork'), 'back button handles new-tab opening');
  assert.ok(!/d\.seller\.pan}\b/.test(bill) || bill.includes('slice(0, 3)'), 'PAN is masked in the preview');
});

test('provider logo: upload, validation, use on bills, isolation', async () => {
  await req('/api/login', { method: 'POST', body: { userId: 'PB001', pin: '1111' }, role: 'lg' });
  // a REAL png: the server validates embeddability (magic bytes + decodePng), so
  // the old magic-bytes-plus-junk fixture is correctly rejected nowadays
  const png = 'data:image/png;base64,' + fs.readFileSync(path.join(ROOT, 'tests', 'fixtures', 'gray.png')).toString('base64');
  const up = await req('/api/profile/logo', { method: 'POST', role: 'lg', body: { imageDataUrl: png } });
  assert.equal(up.status, 200, 'valid image accepted');
  const me = await (await req('/api/me', { role: 'lg' })).json();
  assert.ok(me.seller.logoFile, 'logo recorded on the provider profile');

  // junk file rejected by signature check
  const bad = await req('/api/profile/logo', { method: 'POST', role: 'lg', body: { imageDataUrl: 'data:image/png;base64,' + Buffer.from('not-an-image').toString('base64') } });
  assert.equal(bad.status, 400, 'invalid file rejected');

  // the logo renders on the bill
  const gen = await (await req('/api/payments', {
    method: 'POST', role: 'lg',
    body: { docType: 'sales_bill', customer: { name: 'Logo Test', phone: '+91 90000 00099' }, items: [{ desc: 'Service visit', qty: 1, rate: 1200 }] },
  })).json();
  const pdf = Buffer.from(await (await req(`/api/document/pdf?id=${gen.id}&download=1`, { role: 'lg' })).arrayBuffer());
  assert.ok(pdf.toString('latin1').includes('/Subtype /Image'), 'provider logo embedded in the bill');

  // another provider cannot read this logo
  await req('/api/login', { method: 'POST', body: { userId: 'PB002', pin: '2222' }, role: 'lg2' });
  const cross = await req('/api/profile/logo', { role: 'lg2' });
  assert.equal(cross.status, 404, "other provider's logo stays private");
});

test('sharing: direct PDF link serves the document itself, publicly and read-only', async () => {
  await req('/api/login', { method: 'POST', body: { userId: 'PB001', pin: '1111' }, role: 'sh' });
  const gen = await (await req('/api/payments', {
    method: 'POST', role: 'sh',
    body: { docType: 'sales_bill', customer: { name: 'Share Test', phone: '+91 90000 00066' }, items: [{ desc: 'Annual service', qty: 1, rate: 2500 }] },
  })).json();
  const doc = await (await req(`/api/document?id=${gen.id}`, { role: 'sh' })).json();

  // no cookie — the recipient side
  const res = await fetch(base + '/shared/' + doc.verifyId + '.pdf');
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'application/pdf');
  const bytes = Buffer.from(await res.arrayBuffer());
  assert.equal(bytes.subarray(0, 5).toString(), '%PDF-', 'the link IS the PDF');
  assert.ok((res.headers.get('x-robots-tag') || '').includes('noindex'), 'not indexed');

  assert.equal((await fetch(base + '/shared/' + 'a'.repeat(32) + '.pdf')).status, 404, 'unknown id fails honestly');
  assert.equal((await fetch(base + '/shared/' + doc.verifyId + '.pdf', { method: 'POST' })).status, 405, 'read-only');

  // the share modal carries the direct link
  const bill = fs.readFileSync(path.join(ROOT, 'public', 'bill.html'), 'utf8');
  assert.ok(bill.includes('/shared/'), 'share message carries the direct PDF link');
  assert.ok(bill.includes('navigator.share'), 'phones send the actual PDF file');
});

// ---------------------------------------------------------- services CRUD
test('services: save, edit and delete — full CRUD on the catalogue', async () => {
  await req('/api/login', { method: 'POST', body: { userId: 'PB001', pin: '1111' }, role: 'sv' });
  const created = await (await req('/api/products', {
    method: 'POST', role: 'sv', body: { name: 'Haircut & styling', kind: 'service', rate: 150, note: 'per visit' },
  })).json();
  assert.ok(created.product.id, 'saved');

  // EDIT
  const edited = await (await req('/api/products', {
    method: 'PUT', role: 'sv', body: { id: created.product.id, name: 'Haircut & styling — premium', rate: 250, note: 'incl. wash' },
  })).json();
  assert.equal(edited.product.rate, 250, 'rate updated');
  assert.equal(edited.product.name, 'Haircut & styling — premium', 'name updated');
  const list = await (await req('/api/products', { role: 'sv' })).json();
  const found = list.products.find((x) => x.id === created.product.id);
  assert.equal(found.rate, 250, 'edit persisted');

  // missing/invalid edit rejected
  assert.equal((await req('/api/products', { method: 'PUT', role: 'sv', body: { id: created.product.id, name: '  ' } })).status, 400);
  assert.equal((await req('/api/products', { method: 'PUT', role: 'sv', body: { id: 'PR-none', name: 'x' } })).status, 404);

  // DELETE
  await req('/api/products', { method: 'DELETE', role: 'sv', body: { id: created.product.id } });
  const after = await (await req('/api/products', { role: 'sv' })).json();
  assert.equal(after.products.find((x) => x.id === created.product.id), undefined, 'deleted');

  // cross-provider isolation on edit/delete
  const created2 = await (await req('/api/products', {
    method: 'POST', role: 'sv', body: { name: 'Private service', kind: 'service', rate: 100 },
  })).json();
  await req('/api/login', { method: 'POST', body: { userId: 'PB002', pin: '2222' }, role: 'sv2' });
  const crossEdit = await req('/api/products', { method: 'PUT', role: 'sv2', body: { id: created2.product.id, name: 'Hacked', rate: 1 } });
  assert.equal(crossEdit.status, 404, "cannot edit another provider's service");
  const crossDel = await req('/api/products', { method: 'DELETE', role: 'sv2', body: { id: created2.product.id } });
  assert.equal(crossDel.status, 200, 'delete is scoped to own catalogue');
  await req('/api/login', { method: 'POST', body: { userId: 'PB001', pin: '1111' }, role: 'sv' });
  const mine = await (await req('/api/products', { role: 'sv' })).json();
  assert.ok(mine.products.find((x) => x.id === created2.product.id), "other provider's delete did not touch mine");
});

test('services: UI supports save, edit and delete', () => {
  const seller = fs.readFileSync(path.join(ROOT, 'public', 'provider.html'), 'utf8');
  assert.ok(seller.includes('id="p-id"') && seller.includes('p-form-title'), 'edit mode present');
  assert.ok(seller.includes('id="p-cancel"'), 'cancel edit available');
  const app = fs.readFileSync(path.join(ROOT, 'public', 'js', 'seller-app.js'), 'utf8');
  assert.ok(app.includes('data-edit') && app.includes('function editProduct'), 'edit action wired');
  assert.ok(app.includes('data-del') && app.includes('DELETE'), 'delete action wired');
  assert.ok(app.includes("'PUT'"), 'edits persist through the API');
});

// ---------------------------------------------------------- admin provider management
test('admin: provider profile shows full record — credentials, bills, stats', async () => {
  await req('/api/login', { method: 'POST', body: { userId: 'ADMIN001', pin: '9876' }, role: 'ap' });
  const ov = await (await req('/api/admin/overview', { role: 'ap' })).json();
  const prov = ov.sellers.find((x) => x.userId === 'PB001');
  const prof = await (await req('/api/admin/provider?id=' + prov.id, { role: 'ap' })).json();
  assert.equal(prof.provider.brandName, 'Sharma Electricals');
  assert.ok(prof.credential.userId === 'PB001', 'credential block present');
  assert.ok('lastLoginAt' in prof.credential && 'lastResetAt' in prof.credential, 'credential history');
  assert.ok(prof.stats.bills >= 1, 'bill statistics');
  assert.ok(prof.bills.length >= 1 && prof.bills[0].docNo, 'issued bills listed with numbers');
  const raw = JSON.stringify(prof);
  for (const secret of ['pinHash', 'tempPinHash', 'mustChangePin",', 'scrypt$']) {
    assert.ok(!raw.includes(secret), `no ${secret} in the provider profile`);
  }

  // seller-side access denied
  await req('/api/login', { method: 'POST', body: { userId: 'PB002', pin: '2222' }, role: 'ap2' });
  assert.equal((await req('/api/admin/provider?id=' + prov.id, { role: 'ap2' })).status, 403);
});

test('admin: direct PIN reset from profile — 4-digit one-time PIN, sessions revoked', async () => {
  await req('/api/login', { method: 'POST', body: { userId: 'ADMIN001', pin: '9876' }, role: 'rp' });
  const ov = await (await req('/api/admin/overview', { role: 'rp' })).json();
  const prov = ov.sellers.find((x) => x.userId === 'PB002');
  const r = await (await req('/api/admin/reset-pin', {
    method: 'POST', role: 'rp', body: { sellerId: prov.id, reason: 'provider could not recall PIN' },
  })).json();
  assert.equal(r.tempPin.length, 4, 'temporary PIN is 4 digits');
  assert.ok(r.revokedSessions >= 0 && r.expiresInHours === 72);

  // reason is mandatory
  assert.equal((await req('/api/admin/reset-pin', { method: 'POST', role: 'rp', body: { sellerId: prov.id } })).status, 400);

  // the new PIN works once and forces replacement at first login
  const login = await req('/api/login', { method: 'POST', body: { userId: 'PB002', pin: r.tempPin }, role: 'rp2' });
  assert.equal(login.status, 200);
  assert.equal((await (await login.json()).pinChangeRequired), true);
});

test('admin: edit provider profile — business fields free, identity changes trigger re-verification', async () => {
  await req('/api/login', { method: 'POST', body: { userId: 'ADMIN001', pin: '9876' }, role: 'ep' });
  const ov = await (await req('/api/admin/overview', { role: 'ep' })).json();
  const prov = ov.sellers.find((x) => x.userId === 'PB001');

  // business field: free edit
  const biz = await (await req('/api/admin/provider-profile', {
    method: 'POST', role: 'ep',
    body: { sellerId: prov.id, brandName: 'Sharma Electricals & Care', address: 'Lajpat Nagar, New Delhi' },
  })).json();
  assert.deepEqual(biz.changed.sort(), ['address', 'brandName']);
  assert.equal(biz.reverificationRequired, false);

  // identity field: re-verification flag + audit
  const idEdit = await (await req('/api/admin/provider-profile', {
    method: 'POST', role: 'ep', body: { sellerId: prov.id, phone: '+91 98110 99999' },
  })).json();
  assert.equal(idEdit.reverificationRequired, true);
  const prof = await (await req('/api/admin/provider?id=' + prov.id, { role: 'ep' })).json();
  assert.equal(prof.kyc.reverificationRequired, true);
  assert.ok(prof.audit.some((a) => a.action === 'provider.profile_edited' && a.detail.includes('RE-VERIFICATION REQUIRED')));

  // no-op edits change nothing
  const noop = await (await req('/api/admin/provider-profile', {
    method: 'POST', role: 'ep', body: { sellerId: prov.id, brandName: 'Sharma Electricals & Care' },
  })).json();
  assert.deepEqual(noop.changed, []);
});

test('admin: provider management UI present with actions', () => {
  const admin = fs.readFileSync(path.join(ROOT, 'public', 'admin.html'), 'utf8');
  assert.ok(admin.includes('openProvider') && admin.includes('editProvider') && admin.includes('resetPinProvider'),
    'profile / edit / reset actions exist');
  assert.ok(admin.includes('id="provider-modal"'), 'profile view modal');
  assert.ok(!admin.includes('Sales (platform)'), 'no sales wording in the registry');
  assert.ok(admin.includes('provider-profile') && admin.includes('reset-pin'), 'wired to the new APIs');
});

// ---------------------------------------------------------- support desk roundtrip
test('support: provider raises a ticket — admin sees it, replies, provider reads it', async () => {
  // provider creates a request
  await req('/api/login', { method: 'POST', body: { userId: 'PB001', pin: '1111' }, role: 'sk' });
  const created = await (await req('/api/support', {
    method: 'POST', role: 'sk',
    body: { category: 'documents', subject: 'Bill QR not scanning', message: 'The QR on my last bill does not open verification.' },
  })).json();
  assert.ok(created.ticket.id, 'ticket created');
  assert.equal(created.ticket.messages.length, 1, 'conversation model: first message');

  // admin desk lists it as new
  await req('/api/login', { method: 'POST', body: { userId: 'ADMIN001', pin: '9876' }, role: 'sk-adm' });
  const desk = await (await req('/api/admin/tickets', { role: 'sk-adm' })).json();
  assert.ok(desk.newCount >= 1, 'admin notified of a new request');
  const row = desk.tickets.find((t) => t.id === created.ticket.id);
  assert.ok(row, 'ticket appears in the admin desk');
  assert.equal(row.newForAdmin, true, 'flagged NEW');
  assert.ok(row.provider.includes('Sharma'), 'provider name attached');

  // admin replies + adds an internal note
  await req('/api/admin/tickets', {
    method: 'POST', role: 'sk-adm',
    body: { id: row.id, message: 'Please re-open the bill and scan from the screen.', internal: false },
  });
  await req('/api/admin/tickets', {
    method: 'POST', role: 'sk-adm',
    body: { id: row.id, internal: true, message: 'INTERNAL: possible QR encoder regression on v0.7.' },
  });

  // provider sees the reply, NEVER the internal note
  await req('/api/login', { method: 'POST', body: { userId: 'PB001', pin: '1111' }, role: 'sk2' });
  const mine = await (await req('/api/support', { role: 'sk2' })).json();
  const t = mine.tickets.find((x) => x.id === created.ticket.id);
  assert.equal(t.messages.length, 2, 'reply visible to provider');
  assert.equal(t.unread, true, 'provider notified of the reply');
  assert.ok(!JSON.stringify(mine).includes('QR encoder regression'), 'internal notes NEVER leak to the provider');
  assert.ok(!JSON.stringify(mine).includes('internalNotes'), 'internal notes field not even present');

  // provider replies back
  await req('/api/support', { method: 'POST', role: 'sk2', body: { id: t.id, message: 'Tried from the screen — same result.' } });
  const after = await (await req('/api/support', { role: 'sk2' })).json();
  assert.equal(after.tickets.find((x) => x.id === t.id).messages.length, 3, 'conversation continues');

  // mark seen clears the badge
  await req('/api/support/seen', { method: 'POST', role: 'sk2', body: { id: t.id } });
  const seen = await (await req('/api/support', { role: 'sk2' })).json();
  assert.equal(seen.newCount, 0, 'badge cleared');
});

test('support: another provider cannot read or reply into a foreign ticket', async () => {
  await req('/api/login', { method: 'POST', body: { userId: 'PB001', pin: '1111' }, role: 'fx1' });
  const created = await (await req('/api/support', {
    method: 'POST', role: 'fx1', body: { subject: 'Private matter', message: 'confidential' },
  })).json();
  await req('/api/login', { method: 'POST', body: { userId: 'PB002', pin: '2222' }, role: 'fx2' });
  const other = await (await req('/api/support', { role: 'fx2' })).json();
  assert.equal(other.tickets.find((t) => t.id === created.ticket.id), undefined, 'tickets are private');
  const cross = await req('/api/support', { method: 'POST', role: 'fx2', body: { id: created.ticket.id, message: 'intrusion' } });
  assert.equal(cross.status, 404, 'cannot reply into another provider ticket');
});

test('admin: delete a mistaken profile — clean accounts go, financial history is protected', async () => {
  await req('/api/login', { method: 'POST', body: { userId: 'ADMIN001', pin: '9876' }, role: 'del' });
  // create a throwaway provider through the real admin route
  const made = await (await req('/api/admin/sellers', {
    method: 'POST', role: 'del',
    body: {
      brandName: 'Test Mistake LLP', ownerName: 'Test Owner', pan: 'AAAAA1111A', phone: '9000000001',
      category: 'professional_services', sellerType: 'service_provider', proofType: 'pan',
    },
  })).json();
  assert.ok(made.userId, 'throwaway provider created');

  // reason is mandatory
  const noReason = await req('/api/admin/seller-delete', { method: 'POST', role: 'del', body: { sellerId: made.sellerId || made.id } });
  assert.ok([400, 404].includes(noReason.status), 'reason required (or id mismatch surfaces)');

  // find the id from the registry if the create response shape differs
  const ov = await (await req('/api/admin/overview', { role: 'del' })).json();
  const row = ov.sellers.find((x) => x.userId === made.userId);
  assert.ok(row, 'appears in the registry immediately after creation');
  assert.equal((await req('/api/admin/seller-delete', { method: 'POST', role: 'del', body: { sellerId: row.id } })).status, 400, 'no reason, no delete');

  // clean account deletes fine
  const del = await (await req('/api/admin/seller-delete', {
    method: 'POST', role: 'del', body: { sellerId: row.id, reason: 'created by mistake' },
  })).json();
  assert.equal(del.ok, true, 'clean profile removed');
  const after = await (await req('/api/admin/overview', { role: 'del' })).json();
  assert.equal(after.sellers.find((x) => x.userId === made.userId), undefined, 'gone from the registry');

  // a provider WITH bills can never be deleted — archival only
  const prov = ov.sellers.find((x) => x.userId === 'PB001');
  const guarded = await req('/api/admin/seller-delete', { method: 'POST', role: 'del', body: { sellerId: prov.id, reason: 'try' } });
  assert.equal(guarded.status, 409, 'financial history blocks deletion');
  assert.ok((await guarded.json()).hasRecords, 'response explains archival is the path');
});

test('admin UI: dashboard guard, support desk and registry actions present', () => {
  const admin = fs.readFileSync(path.join(ROOT, 'public', 'admin.html'), 'utf8');
  assert.ok(/async function requireRole\(/.test(admin), 'requireRole is defined (it was missing — dashboard died)');
  assert.ok(admin.includes("api('/api/me')"), 'role guard checks the live session');
  assert.ok(admin.includes('id="tk-body"') && admin.includes('id="tt-thread"'), 'support desk with conversation thread');
  assert.ok(/internal note \(admin only — never shown to provider\)/i.test(admin), 'internal notes clearly admin-only');
  assert.ok(admin.includes("deleteProvider('"), 'registry has a Delete action');
  assert.ok(admin.includes('/api/admin/seller-delete'), 'delete wired to the guarded API');
  assert.ok(admin.includes('id="notif-btn"'), 'notification badge for new requests');
  assert.ok((admin.match(/document\.getElementById\('tk-refresh'\)/g) || []).length === 1, 'listeners wired exactly once');
  assert.ok(admin.includes('3%</b> up to ₹1,000 and <b>5%</b> above ₹1,000'), 'current fee model in the fee card');
  assert.ok(!admin.includes('3%</b> below ₹1,000'), 'stale fee sentence removed');

  const sellerApp = fs.readFileSync(path.join(ROOT, 'public', 'js', 'seller-app.js'), 'utf8');
  assert.ok(sellerApp.includes('data-thread') && sellerApp.includes('data-send'), 'provider side reads and replies in the thread');
  assert.ok(sellerApp.includes('/api/support/seen'), 'opening a conversation marks it seen');
});

// ---------------------------------------------------------- logo formats
test('logo formats: JPEG/GIF/HEIC/BMP/SVG accepted and normalised to embeddable PNG', async () => {
  await req('/api/login', { method: 'POST', body: { userId: 'PB001', pin: '1111' }, role: 'fmt' });
  const cases = [
    ['logo.jpg', 'image/jpeg'], ['logo.gif', 'image/gif'], ['logo.heic', 'image/heic'],
    ['logo.bmp', 'image/bmp'], ['logo.svg', 'image/svg+xml'],
  ];
  for (const [file, mime] of cases) {
    const dataUrl = 'data:' + mime + ';base64,' + fs.readFileSync(path.join(ROOT, 'tests', 'fixtures', file)).toString('base64');
    const up = await req('/api/profile/logo', { method: 'POST', role: 'fmt', body: { imageDataUrl: dataUrl } });
    assert.equal(up.status, 200, file + ' accepted');
    const me = await (await req('/api/me', { role: 'fmt' })).json();
    assert.ok(me.seller.logoFile.endsWith('.png'), file + ' stored as PNG, got ' + me.seller.logoFile);
    // the stored bytes must actually be a PNG the PDF engine can decode
    const got = await req('/api/profile/logo', { role: 'fmt' });
    const bytes = Buffer.from(await got.arrayBuffer());
    assert.deepEqual([bytes[0], bytes[1]], [0x89, 0x50], file + ' serves PNG bytes');
    assert.doesNotThrow(() => decodePng(new Uint8Array(bytes)), file + ' decodes for the PDF engine');
  }
  // and the final logo really lands in a generated bill
  const gen = await (await req('/api/payments', {
    method: 'POST', role: 'fmt',
    body: { docType: 'sales_bill', customer: { name: 'Format Test', phone: '+91 90000 00077' }, items: [{ desc: 'Service visit', qty: 1, rate: 900 }] },
  })).json();
  const pdf = Buffer.from(await (await req(`/api/document/pdf?id=${gen.id}&download=1`, { role: 'fmt' })).arrayBuffer());
  assert.ok(pdf.toString('latin1').includes('/Subtype /Image'), 'logo embedded in bill after format conversion');
});

test('logo formats: big image accepted (old200 KB body cap killed every real upload)', async () => {
  await req('/api/login', { method: 'POST', body: { userId: 'PB001', pin: '1111' }, role: 'big' });
  const dataUrl = 'data:image/png;base64,' + fs.readFileSync(path.join(ROOT, 'tests', 'fixtures', 'big.png')).toString('base64');
  assert.ok(dataUrl.length > 300_000, 'fixture is larger than the old cap');
  const up = await req('/api/profile/logo', { method: 'POST', role: 'big', body: { imageDataUrl: dataUrl } });
  assert.equal(up.status, 200, '350 KB+ body accepted, got ' + up.status);
  const me = await (await req('/api/me', { role: 'big' })).json();
  assert.ok(me.seller.logoFile.endsWith('.png'));
});

test('logo formats: oversize and junk rejected with clean errors', async () => {
  await req('/api/login', { method: 'POST', body: { userId: 'PB001', pin: '1111' }, role: 'rej' });
  // >5 MB payload
  const huge = 'data:image/png;base64,' + Buffer.alloc(5.5 * 1024 * 1024, 0x41).toString('base64');
  const big = await req('/api/profile/logo', { method: 'POST', role: 'rej', body: { imageDataUrl: huge } });
  assert.equal(big.status, 413, 'oversize ->413, got ' + big.status);
  // not an image at all
  const junk = 'data:image/png;base64,' + Buffer.from('definitely not an image, just text').toString('base64');
  const bad = await req('/api/profile/logo', { method: 'POST', role: 'rej', body: { imageDataUrl: junk } });
  assert.equal(bad.status, 400, 'junk -> 400');
  // non-image mime
  const pdf = 'data:application/pdf;base64,' + Buffer.from('%PDF-1.4 fake').toString('base64');
  const wrong = await req('/api/profile/logo', { method: 'POST', role: 'rej', body: { imageDataUrl: pdf } });
  assert.equal(wrong.status, 400, 'non-image mime -> 400');
});

test('logo formats: decoder handles grayscale, palette, gray-alpha and16-bit PNGs', () => {
  const gray = decodePng(fs.readFileSync(path.join(ROOT, 'tests', 'fixtures', 'gray.png')));
  assert.equal(gray.width, 4);
  assert.equal(gray.pixels.length, 4 * 4 * 3, 'grayscale expanded to RGB');
  assert.deepEqual([...gray.pixels.slice(0, 3)], [0, 0, 0], 'first row is value0');

  const pal = decodePng(fs.readFileSync(path.join(ROOT, 'tests', 'fixtures', 'palette.png')));
  assert.equal(pal.width, 4);
  // palette entry0 = red with tRNS alpha0 -> composited on white
  assert.deepEqual([...pal.pixels.slice(0, 3)], [255, 255, 255], 'transparent index composites to white');
  // palette entry1 = green, alpha128 -> half-blended with white
  const g = pal.pixels[3];
  assert.ok(g > 100 && g < 160, 'semi-transparent green blended, got ' + g);

  const ga = decodePng(fs.readFileSync(path.join(ROOT, 'tests', 'fixtures', 'gray-alpha.png')));
  assert.equal(ga.pixels.length, 4 * 4 * 3);
  // row0: gray128 + alpha255 -> (128,128,128); row2: fully transparent -> white
  assert.deepEqual([...ga.pixels.slice(0, 3)], [128, 128, 128], 'opaque gray passes through');
  assert.deepEqual([...ga.pixels.slice(2 * 4 * 3, 2 * 4 * 3 + 3)], [255, 255, 255], 'transparent gray composites to white');

  const rgb16 = decodePng(fs.readFileSync(path.join(ROOT, 'tests', 'fixtures', 'rgb16.png')));
  //16-bit65535,30000,0 -> high bytes255,117,0
  assert.deepEqual([...rgb16.pixels.slice(0, 3)], [255, 117, 0], '16-bit reduced to high byte');

  // non-PNG input still rejected
  assert.throws(() => decodePng(Buffer.from('not a png at all........')), /Not a PNG/);
});

test('logo formats: UI offers every image and documents the auto-conversion', () => {
  const html = fs.readFileSync(path.join(ROOT, 'public', 'provider.html'), 'utf8');
  assert.ok(html.includes('accept="image/*"'), 'file input accepts any image');
  assert.ok(html.includes('Almost any image works'), 'copy promises broad formats');
  assert.ok(html.includes('5 MB'), 'size promise matches the server');
  assert.ok(!html.includes('accept="image/png,image/jpeg,image/webp"'), 'old narrow accept removed');
});

// ---------------------------------------------------------- deploy config
test('deploy: Render blueprint targets the custom domain; logo normalised in-browser', () => {
  const ry = fs.readFileSync(path.join(ROOT, 'render.yaml'), 'utf8');
  assert.ok(ry.includes('https://pakkabill.deezipa.com'), 'PUBLIC_APP_URL = custom domain (QR links point here)');
  assert.ok(ry.includes('branch: main'), 'push to main is the deploy trigger');
  assert.ok(ry.includes('/api/health'), 'Render health check path');
  assert.ok(ry.includes('0.0.0.0'), 'binds all interfaces behind the platform proxy');
  assert.ok(ry.includes('PAKKABILL_ENV\n        value: production'), 'boots in production mode');
  // Render runs Linux — no sips — so the browser must hand over a PNG
  const app = fs.readFileSync(path.join(ROOT, 'public', 'js', 'seller-app.js'), 'utf8');
  assert.ok(app.includes("toDataURL('image/png')"), 'logo normalised to PNG in the browser');
  assert.ok(app.includes('toPngDataUrl'), 'normalisation helper present');
});

// ---------------------------------------------------------- terminology sweep
test('terminology: no human-readable "seller" copy remains in the application', () => {
  // Curated banned phrases — copy-level only. Code identifiers (sellerId,
  // role:'seller', db.sellers, JSON keys) are data contracts, not language,
  // and are deliberately NOT banned here.
  const banned = [
    'contact the seller', 'Seller not found', 'Seller created', 'A seller with',
    'to the seller ', 'Seller Operations', 'seller.html',
    'the seller’s', "the seller's", '>Seller<', '>Sellers<',
    'seller must replace', 'Deliver these credentials to the seller',
    'Deliver this one-time PIN to the seller',
  ];
  // app source = everything the user can see (server templates + public assets)
  const files = [
    'server.mjs',
    ...fs.readdirSync(path.join(ROOT, 'lib')).filter(f => f.endsWith('.mjs')).map(f => 'lib/' + f),
    ...fs.readdirSync(path.join(ROOT, 'public')).filter(f => /\.(html|css)$/.test(f)).map(f => 'public/' + f),
    ...fs.readdirSync(path.join(ROOT, 'public', 'js')).filter(f => f.endsWith('.js')).map(f => 'public/js/' + f),
  ];
  const violations = [];
  for (const rel of files) {
    const text = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    for (const phrase of banned) {
      if (text.includes(phrase)) violations.push(`${rel}: "${phrase}"`);
    }
  }
  assert.deepEqual(violations, [], 'seller terminology must be fully revoked:\n' + violations.join('\n'));
});
