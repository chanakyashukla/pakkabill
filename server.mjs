/**
 * PakkaBill — local prototype server (DT-01-CR-009).
 * Node stdlib only. Serves 127.0.0.1. JSON file storage.
 *
 * Usage: node server.mjs [port]   (default 8100)
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';
import { execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { feeFor } from './lib/documents.mjs';
import { ensureDocumentPdf, integrityHash, makeVerifyId, paymentStatusText, kindFor } from './lib/generate.mjs';
import { ensureDocumentPdf2, paymentStatusText2, statusOf, cancelDocument, supersedeDocument } from './lib/generate2.mjs';
import { normaliseDocType } from './lib/documents2.mjs';
import { resolvePublicUrl } from './lib/config.mjs';
import { decodePng } from './lib/png.mjs';

const execFileP = promisify(execFile);
import { hashPin, verifyPin, isHashed, lockStatus, recordFailure, recordSuccess, newSession, revokeSession, revokeAllSessions, sessionValid } from './lib/auth.mjs';
import { requirePerm, roleLabel, ROLES } from './lib/rbac.mjs';

const IS_PRODUCTION = (process.env.PAKKABILL_ENV || '').toLowerCase() === 'production';
const LOCK_MINUTES = () => Number(process.env.PAKKABILL_LOCK_MIN || 10);

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUB = path.join(ROOT, 'public');
const DATA_DIR = process.env.PAKKABILL_DATA_DIR || path.join(ROOT, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const DOCS_DIR = path.join(DATA_DIR, 'documents');
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
const LOGO_FILE = path.join(PUB, 'assets', 'logo.png');
// PAKKABILL_PORT/argv win (local + tests); PORT is the hosting-provider
// convention (Render/Fly/Heroku all inject PORT) — without this the app
// would listen on8100 while the platform expects its own port -> deploy fails
const PORT = Number(process.env.PAKKABILL_PORT || process.argv[2] || process.env.PORT || 8100);

// Public URL = where QR/verification links point. Validated ONCE at boot so a
// bad production config (http, localhost, private IP) fails immediately with a
// clear message instead of exploding when the first document is generated.
// Same env for both PDF engines (v1 read PAKKABILL_BASE_URL, v2 PUBLIC_APP_URL
// — unified here).
const urlEnv = { ...process.env };
if (!urlEnv.PUBLIC_APP_URL && !urlEnv.PAKKABILL_BASE_URL) {
  urlEnv.PAKKABILL_BASE_URL = 'http://localhost:' + PORT;
}
let PUBLIC_URL;
try {
  PUBLIC_URL = resolvePublicUrl(urlEnv);
} catch (e) {
  console.error('Configuration error: ' + e.message);
  console.error('Set PUBLIC_APP_URL to the HTTPS URL customers will scan (e.g. https://billing.example.com)');
  process.exit(1);
}
const BASE_URL = PUBLIC_URL.baseUrl;

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8',
};

// ----------------------------------------------------------------- storage
function seedDb() {
  return {
    admins: [{ id: 'A1', userId: 'ADMIN001', pin: '9876', name: 'Platform Admin' }],
    sellers: [
      {
        id: 'S1', userId: 'PB001', pin: '1111', status: 'approved',
        brandName: 'Sharma Electricals', enterpriseName: 'Sharma Electricals & Repair Works',
        ownerName: 'Rakesh Sharma', pan: 'ABCDE1234F', aadhaarLast4: '4321',
        phone: '+91 98110 12345', email: 'sharma.electricals@example.com',
        location: { lat: 28.5665, lng: 77.2430, pin: '110024', label: 'Shop 12, Lajpat Nagar, New Delhi' },
        joinedAt: '2026-10-12',
      },
      {
        id: 'S2', userId: 'PB002', pin: '2222', status: 'pending',
        brandName: 'Verma Ji Chaap Cart', enterpriseName: 'Verma Ji Chaap Cart (mobile unit)',
        ownerName: 'Suresh Verma', pan: 'FGHIJ5678K', aadhaarLast4: '8765',
        phone: '+91 99100 22222', email: '',
        location: { lat: 28.6139, lng: 77.2090, pin: '110001', label: 'Near Connaught Place, New Delhi (mobile cart)' },
        joinedAt: '2026-11-01',
      },
    ],
    payments: [
      {
        id: 'P1', docNo: 'PB-2026-0001', sellerId: 'S1', docType: 'bill',
        customer: { name: 'Anita Desai', phone: '+91 98765 43210', email: '', address: '' },
        items: [{ desc: 'Fan repair + parts', qty: 1, rate: 1200 }],
        total: 1200, feePct: 0.02, fee: 24, paymentMode: 'UPI', paidAt: '2026-10-18T11:20:00',
        location: { lat: 28.5665, lng: 77.2430, pin: '110024', label: 'Shop 12, Lajpat Nagar, New Delhi' },
      },
      {
        id: 'P2', docNo: 'PB-2026-0002', sellerId: 'S1', docType: 'bill',
        customer: { name: 'Mohit Jain', phone: '+91 99887 76655', email: '', address: '' },
        items: [{ desc: 'Inverter servicing', qty: 1, rate: 850 }],
        total: 850, feePct: 0.03, fee: 25.5, paymentMode: 'Cash', paidAt: '2026-10-25T16:05:00',
        location: { lat: 28.5665, lng: 77.2430, pin: '110024', label: 'Shop 12, Lajpat Nagar, New Delhi' },
      },
      {
        id: 'P3', docNo: 'PB-2026-0003', sellerId: 'S1', docType: 'quotation',
        customer: { name: 'Kumar Residence', phone: '+91 98100 55555', email: 'kumar@example.com', address: 'Block C, Saket, New Delhi' },
        items: [{ desc: 'Full house rewiring (project)', qty: 1, rate: 45000 }, { desc: 'Modular switches upgrade', qty: 18, rate: 450 }],
        total: 53100, advanceReceived: 15000, feePct: 0.02, fee: 300, paymentMode: 'UPI', paidAt: '2026-11-02T10:00:00',
        location: { lat: 28.5665, lng: 77.2430, pin: '110024', label: 'Shop 12, Lajpat Nagar, New Delhi' },
      },
    ],
    expenses: [
      { id: 'E1', sellerId: 'S1', amount: 3500, note: 'Parts restock', date: '2026-10-22' },
      { id: 'E2', sellerId: 'S1', amount: 1200, note: 'Cart fuel / travel', date: '2026-10-29' },
    ],
    sessions: {},
    seq: 3,
  };
}

function loadDb() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DB_FILE)) { const db = seedDb(); fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2)); return db; }
  return JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
}
const db = loadDb();
db.quotations = db.quotations || [];
db.tickets = db.tickets || [];
db.audit = db.audit || [];
db.resetRequests = db.resetRequests || [];

// ------------------------------------------------- one-time security migration
// Hashes any legacy plaintext credentials and removes them from storage.
(function migrate() {
  let changed = false;
  for (const s of db.sellers) {
    if (!isHashed(s.pinHash) && s.pin) {
      s.pinHash = hashPin(s.pin);
      delete s.pin; // plaintext PINs are never retained
      changed = true;
    }
    s.status = s.status || 'pending';
  }
  for (const a of db.admins) {
    if (!isHashed(a.pinHash) && a.pin) {
      a.pinHash = hashPin(a.pin);
      delete a.pin;
      changed = true;
    }
    a.role = a.role || 'super_admin';
    a.status = a.status || 'active';
  }
  for (const s of Object.values(db.sessions)) {
    if (!s.expiresAt) { s.expiresAt = new Date(Date.now() + 12 * 3600000).toISOString(); s.revoked = false; }
  }
  // support tickets: migrate legacy single-message tickets to the conversation
  // model (messages[] + unread flags)
  for (const t of db.tickets) {
    if (!t.messages) {
      t.messages = t.message ? [{ id: 'M1', by: 'seller', byName: 'provider', at: t.createdAt, text: t.message }] : [];
      delete t.message;
      t.status = t.status || 'open';
      t.priority = t.priority || 'normal';
      t.adminUnread = true;
      t.sellerUnread = false;
      t.internalNotes = [];
    }
  }

  // User IDs: service providers are identified with the PB (PakkaBill service
  // provider) prefix — legacy SELL* ids are renamed once, audited
  let renamed = 0;
  for (const s2 of db.sellers) {
    if (/^SELL/i.test(s2.userId || '')) {
      const old = s2.userId;
      let next = 'PB' + String(s2.userId).replace(/^SELL/i, '');
      while (db.sellers.some((x) => x !== s2 && x.userId === next) || db.admins.some((x) => x.userId === next)) next += 'X';
      s2.userId = next;
      renamed++;
      db.audit = db.audit || [];
      db.audit.push({
        id: 'AU-migrate-uid-' + Date.now().toString(36) + renamed, ts: new Date().toISOString(),
        actor: { type: 'system', id: '-', name: 'migration' },
        action: 'provider.userid_reprefixed', target: old + ' -> ' + next, result: 'ok',
        detail: 'service-provider User IDs carry the PB prefix (no selling terminology)',
      });
      changed = true;
    }
  }

  // logo format normalisation: early uploads stored the original bytes
  // (.jpg/.webp) which the PNG-only PDF engine cannot embed — bills silently
  // fell back to the PakkaBill mark. Convert once, audited.
  for (const s3 of db.sellers) {
    const lf = s3.logoFile || '';
    if (lf && !lf.toLowerCase().endsWith('.png')) {
      try {
        const src = path.join(UPLOADS_DIR, path.basename(lf));
        const dst = path.join(UPLOADS_DIR, 'logo-' + s3.id + '.png');
        if (fs.existsSync(src)) {
          execFileSync('sips', ['-s', 'format', 'png', src, '--out', dst], { timeout: 20000 });
          decodePng(new Uint8Array(fs.readFileSync(dst))); // must be embeddable
          s3.logoFile = 'logo-' + s3.id + '.png';
          changed = true;
          db.audit = db.audit || [];
          db.audit.push({
            id: 'AU-migrate-logo-' + Date.now().toString(36), ts: new Date().toISOString(),
            actor: { type: 'system', id: '-', name: 'migration' },
            action: 'provider.logo_normalised', target: lf + ' -> ' + s3.logoFile, result: 'ok',
            detail: 'stored as PNG so the PDF engine can embed it',
          });
        }
      } catch { /* keep the original: bills fall back to the PakkaBill mark, same as before */ }
    }
  }

  // record integrity: ONE-TIME financial-core baseline (migration v2).
  // After this runs, a mismatching hash is tampering and must stay visible —
  // the migration never self-heals integrity again.
  const needsBaseline = (db.integrityVersion || 1) < 2;
  let baselined = 0;
  for (const r of [...db.payments, ...(db.quotations || [])]) {
    if (!r.verifyId) { r.verifyId = makeVerifyId(); changed = true; }
    r.docs = r.docs || [];
    r.docStatus = r.docStatus || 'valid';
    r.statusHistory = r.statusHistory || [];
    if (needsBaseline || !r.integrity) {
      r.integrity = integrityHash(r);
      baselined++; changed = true;
    }
  }
  if (needsBaseline) { db.integrityVersion = 2; changed = true; }
  if (baselined) {
    db.audit = db.audit || [];
    db.audit.push({
      id: 'AU-migrate-' + Date.now().toString(36), ts: new Date().toISOString(),
      actor: { type: 'system', id: '-', name: 'migration' },
      action: 'record.integrity_baselined', target: baselined + ' record(s)', result: 'ok',
      detail: 'one-time financial-core integrity baseline (migration v2) — mismatches after this are treated as tampering',
    });
  }
  if (changed) saveDb();
})();

// ------------------------------------------------- response sanitisation
// Credential material never leaves the server — not in API payloads, not in
// logs. Postal PIN codes (location.pin) are business data and remain.
function safeSeller(s) {
  const { pin, pinHash, tempPinHash, ...rest } = s;
  return rest;
}

function saveDb() { fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2)); }

// ------------------------------------------------- append-only audit trail
function audit(actor, action, target, result = 'ok', detail = '') {
  db.audit.push({
    id: 'AU' + (db.audit.length + 1) + '-' + Date.now().toString(36),
    ts: new Date().toISOString(),
    actor: actor ? { type: actor.role === 'admin' ? 'admin' : 'provider', id: actor.admin?.id || actor.seller?.id || actor.id, name: actor.admin?.name || actor.seller?.brandName || actor.name } : { type: 'system', id: '-', name: 'system' },
    action, target: String(target || ''), result, detail: String(detail || '').slice(0, 300),
  });
  if (db.audit.length > 5000) db.audit = db.audit.slice(-4000);
  saveDb();
}

// ------------------------------------------------------------------ auth
function parseCookies(req) {
  const out = {};
  (req.headers.cookie || '').split(';').forEach((p) => {
    const i = p.indexOf('='); if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim());
  });
  return out;
}
function auth(req) {
  const sid = parseCookies(req).pb_sid;
  const s = sessionValid(db, sid);
  if (!s) return null;
  if (s.role === 'admin') {
    const admin = db.admins.find((a) => a.id === s.userId);
    return admin ? { role: 'admin', admin, sid } : null;
  }
  const seller = db.sellers.find((x) => x.id === s.sellerId);
  return seller ? { role: 'seller', seller, sid, pinChangeRequired: !!s.pinChangeRequired } : null;
}

// ----------------------------------------------------------------- helpers
function json(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; frame-ancestors 'none'",
  });
  res.end(body);
}
function readBody(req, maxLen = 200_000) {
  return new Promise((resolve) => {
    let data = '';
    let over = false;
    req.on('data', (c) => {
      if (over) return;
      data += c;
      // stop storing past the cap (memory stays bounded) but keep draining
      // so the client gets a clean JSON error instead of a dropped socket
      if (data.length > maxLen) { over = true; data = ''; }
    });
    req.on('end', () => {
      if (over) { resolve({ __tooLarge: true }); return; }
      try { resolve(JSON.parse(data || '{}')); } catch { resolve({}); }
    });
    req.on('error', () => { if (!over) resolve({}); });
  });
}

// ---------------------------------------------------------- image handling
/** Identify an uploaded image from its real bytes (never trust the MIME). */
function sniffImage(buf) {
  if (buf.length < 12) return null;
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'png';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpeg';
  if (buf.toString('latin1', 0, 4) === 'GIF8') return 'gif';
  if (buf[0] === 0x42 && buf[1] === 0x4d) return 'bmp';
  if (buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  if ((buf[0] === 0x49 && buf[1] === 0x49 && buf[2] === 0x2a && buf[3] === 0x00) ||
      (buf[0] === 0x4d && buf[1] === 0x4d && buf[2] === 0x00 && buf[3] === 0x2a)) return 'tiff';
  if (buf.toString('latin1', 4, 8) === 'ftyp') {
    return buf.toString('latin1', 8, 12).startsWith('avi') ? 'avif' : 'heic';
  }
  if (buf[0] === 0x00 && buf[1] === 0x00 && buf[2] === 0x01 && buf[3] === 0x00) return 'ico';
  const head = buf.toString('utf8', 0, Math.min(2048, buf.length)).replace(/^\uFEFF/, '').trimStart();
  if (head.startsWith('<') && head.includes('<svg')) return 'svg';
  return null;
}

const IMG_EXT = { png: '.png', jpeg: '.jpg', gif: '.gif', bmp: '.bmp', webp: '.webp',
  tiff: '.tiff', heic: '.heic', avif: '.avif', ico: '.ico', svg: '.svg' };

/**
 * Normalise any accepted image to the PNG the PDF engine can embed.
 * macOS sips does the rasterising/converting (zero npm deps); the result is
 * always validated with decodePng so a bill can never silently lose its logo.
 * @returns {Buffer|null} embeddable PNG bytes, or null if unprocessable
 */
async function logoToPng(buf, kind) {
  if (kind === 'png') {
    try { decodePng(new Uint8Array(buf)); return buf; } catch { /* normalise via sips below */ }
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pblogo-'));
  try {
    const src = path.join(dir, 'in' + (IMG_EXT[kind] || '.img'));
    let out = path.join(dir, 'out.png');
    fs.writeFileSync(src, buf);
    await execFileP('sips', ['-s', 'format', 'png', src, '--out', out], { timeout: 20000 });
    let png = fs.readFileSync(out);
    // cap runaway dimensions (sips -Z would also UPSCALE small logos, so only
    // resample when the conversion actually exceeded the bound)
    const w = png.readUInt32BE(16), h = png.readUInt32BE(20);
    if (Math.max(w, h) > 2048) {
      out = path.join(dir, 'small.png');
      await execFileP('sips', ['-Z', '2048', path.join(dir, 'out.png'), '--out', out], { timeout: 20000 });
      png = fs.readFileSync(out);
    }
    decodePng(new Uint8Array(png)); // throws if the PDF engine could not embed it
    return png;
  } catch {
    return null;
  } finally {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* best effort */ }
  }
}
function safeJoin(root, urlPath) {
  const decoded = decodeURIComponent(urlPath.split('?')[0]);
  const resolved = path.resolve(root, '.' + decoded);
  return resolved === root || resolved.startsWith(root + path.sep) ? resolved : null;
}

// -------------------------------------------------------------- analytics
function analyticsFor(sellerId) {
  const pays = db.payments.filter((p) => p.sellerId === sellerId);
  const exps = db.expenses.filter((e) => e.sellerId === sellerId);
  const now = new Date();
  const ytd = pays.filter((p) => new Date(p.paidAt).getFullYear() === now.getFullYear());
  const weekAgo = new Date(now.getTime() - 7 * 864e5);
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const sum = (arr) => arr.reduce((s, p) => s + (p.advanceReceived ?? p.total), 0);
  const feeSum = (arr) => arr.reduce((s, p) => s + p.fee, 0);
  const expSum = (arr) => arr.reduce((s, e) => s + e.amount, 0);
  const months = [];
  for (let m = 0; m < 12; m++) {
    const inM = ytd.filter((p) => new Date(p.paidAt).getMonth() === m);
    months.push({ month: m, sales: sum(inM), count: inM.length });
  }
  const receiptsYtd = sum(ytd);
  const expensesYtd = expSum(exps.filter((e) => new Date(e.date).getFullYear() === now.getFullYear()));
  const feesYtd = feeSum(ytd);
  return {
    week: { sales: sum(pays.filter((p) => new Date(p.paidAt) >= weekAgo)), count: pays.filter((p) => new Date(p.paidAt) >= weekAgo).length },
    month: { sales: sum(pays.filter((p) => new Date(p.paidAt) >= monthStart)), count: pays.filter((p) => new Date(p.paidAt) >= monthStart).length },
    year: { sales: receiptsYtd, count: ytd.length, fees: feesYtd },
    months,
    profitEstimate: Math.round((receiptsYtd - expensesYtd - feesYtd) * 100) / 100,
    expensesYtd: Math.round(expensesYtd * 100) / 100,
    feesTotal: Math.round(paySum(pays) * 100) / 100,
    taxFreeLimit: 1200000,
  };
}
const paySum = (arr) => arr.reduce((s, p) => s + p.fee, 0);

function docView(p) {
  const seller = db.sellers.find((s) => s.id === p.sellerId);
  return { ...p, seller: { brandName: seller.brandName, enterpriseName: seller.enterpriseName, ownerName: seller.ownerName, pan: seller.pan, phone: seller.phone, location: seller.location, status: seller.status } };
}

// ----------------------------------------------------------------- router
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const route = url.pathname;

  // ---- API
  if (route.startsWith('/api/')) {
    if (route === '/api/env') {
      const demoMode = process.env.PAKKABILL_DEMO_SESSION === '1';
      return json(res, 200, {
        demoMode,
        demoHint: demoMode
          ? 'Demo access — Service provider: <b>PB001 / 1111</b> · Pending: <b>PB002 / 2222</b> · Admin: <b>ADMIN001 / 9876</b>'
          : '',
      });
    }

    // ---- public document verification (JSON) — used by /verify.html
    // Privacy rule: only public document facts. Never PAN, customer data,
    // phones, GPS or internal identifiers.
    if (route.startsWith('/api/verify/')) {
      const code = decodeURIComponent(route.slice('/api/verify/'.length)).trim();
      const all = [...db.payments, ...db.quotations];
      const rec = all.find((r) => r.verifyId === code)
        || all.find((r) => String(r.docNo).toUpperCase() === code.toUpperCase());
      if (!rec) return json(res, 404, { error: 'Document not found' });
      const isQ = (rec.id || '').startsWith('Q');
      const services = (rec.items || []).slice(0, 4).map((i) => String(i.desc || '').slice(0, 90));
      return json(res, 200, {
        genuine: rec.integrity === integrityHash(rec),
        docNo: rec.docNo,
        provider: (db.sellers.find((s) => s.id === rec.sellerId) || {}).brandName || '—',
        date: String(rec.createdAt || rec.paidAt || '').slice(0, 10),
        services,
        amount: isQ && !(Number(rec.advanceReceived) > 0) ? rec.total : Number(rec.advanceReceived ?? rec.total),
        estimate: isQ && !(Number(rec.advanceReceived) > 0),
        paymentStatus: paymentStatusText2(rec),
        docStatus: statusOf(rec),
        supersededBy: rec.supersededBy || '',
        version: (rec.docs || []).length || 1,
      });
    }
    const who = auth(req);
    if (route === '/api/login' && req.method === 'POST') {
      const { userId, pin } = await readBody(req);
      const key = 'login:' + String(userId || '').trim().toUpperCase();
      const lock = lockStatus(key);
      if (lock.locked) {
        audit({ id: '-', name: String(userId || '') }, 'login.blocked', userId, 'locked', `too many attempts; locked ${lock.minutesLeft}m`);
        return json(res, 429, { error: `Too many attempts. Try again in ${lock.minutesLeft} minute(s).` });
      }
      const admin = db.admins.find((a) => a.userId === userId);
      const seller = db.sellers.find((s) => s.userId === userId);
      const account = admin || seller;
      // permanent credential OR active temporary credential
      const okPerm = account && verifyPin(pin, account.pinHash);
      const tempActive = seller?.tempPinHash
        && (!seller.tempPinExpiresAt || new Date(seller.tempPinExpiresAt).getTime() > Date.now());
      const okTemp = seller && tempActive && verifyPin(pin, seller.tempPinHash);
      if (!okPerm && !okTemp) {
        const r = recordFailure(key);
        audit({ id: account?.id || '-', name: String(userId || '') }, 'login.failed', userId, 'denied', r.locked ? 'lockout triggered' : '');
        return json(res, 401, { error: r.locked
          ? `Too many attempts. Account locked for ${LOCK_MINUTES()} minute(s).`
          : 'Wrong User ID or PIN' });
      }
      recordSuccess(key);
      if (okTemp && !okPerm) {
        // temporary credential: single use, forces replacement at first login
        seller.tempPinConsumedAt = new Date().toISOString();
      }
      (account.credential = account.credential || {}).lastLoginAt = new Date().toISOString();
      const pinChangeRequired = okTemp && !okPerm ? true : !!account.mustChangePin;
      const sid = newSession(db, admin
        ? { role: 'admin', userId: admin.id, pinChangeRequired }
        : { role: 'seller', sellerId: seller.id, userId: seller.id, pinChangeRequired });
      audit({ role: admin ? 'admin' : 'seller', admin, seller }, 'login.ok', admin ? admin.userId : seller.userId,
        'ok', okTemp && !okPerm ? 'temporary credential used' : '');
      res.setHeader('Set-Cookie', `pb_sid=${sid}; Path=/; HttpOnly; SameSite=Lax${IS_PRODUCTION ? '; Secure' : ''}`);
      return json(res, 200, {
        role: admin ? 'admin' : 'seller',
        name: admin ? admin.name : seller.brandName,
        status: seller ? seller.status : undefined,
        pinChangeRequired,
      });
    }
    if (route === '/api/logout' && req.method === 'POST') {
      const sid = parseCookies(req).pb_sid; if (sid) { revokeSession(db, sid); saveDb(); }
      res.setHeader('Set-Cookie', 'pb_sid=; Path=/; Max-Age=0');
      return json(res, 200, { ok: true });
    }
    if (route === '/api/health') {
      return json(res, 200, { status: 'ok', time: new Date().toISOString(), mode: IS_PRODUCTION ? 'production' : 'development' });
    }
    if (route === '/api/me') {
      if (!who) return json(res, 401, { error: 'Session expired — please log in again' });
      if (who.role === 'admin') {
        return json(res, 200, {
          role: 'admin', name: who.admin.name,
          adminRole: who.admin.role || 'super_admin', adminRoleLabel: roleLabel(who.admin.role || 'super_admin'),
          pinChangeRequired: !!who.pinChangeRequired,
        });
      }
      return json(res, 200, {
        role: 'seller', name: who.seller.brandName, status: who.seller.status, seller: safeSeller(who.seller),
        pinChangeRequired: !!who.pinChangeRequired,
      });
    }
    if (route === '/api/bootstrap') {
      if (!who) return json(res, 401, { error: 'Session expired — please log in again' });
      if (who.role !== 'seller') return json(res, 403, { error: 'Service providers only' });
      if (who.pinChangeRequired) return json(res, 403, { error: 'PIN change required before using the dashboard', pinChangeRequired: true });
      const pays = db.payments.filter((p) => p.sellerId === who.seller.id).sort((a, b) => (b.paidAt || '').localeCompare(a.paidAt || ''));
      const quotes = db.quotations.filter((q) => q.sellerId === who.seller.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      const exps = db.expenses.filter((e) => e.sellerId === who.seller.id).sort((a, b) => b.date.localeCompare(a.date));
      return json(res, 200, { seller: safeSeller(who.seller), payments: pays, quotations: quotes, expenses: exps, analytics: analyticsFor(who.seller.id) });
    }

    // ------------------------------------------------ credential lifecycle
    if (route === '/api/account/pin' && req.method === 'POST') {
      if (!who) return json(res, 401, { error: 'Session expired — please log in again' });
      const b = await readBody(req);
      const account = who.role === 'admin' ? who.admin : who.seller;
      const pin = String(b.newPin || '');
      if (!/^\d{4,8}$/.test(pin)) return json(res, 400, { error: 'PIN must be 4–8 digits' });
      if (pin !== String(b.newPin2 || '')) return json(res, 400, { error: 'PIN confirmation does not match' });
      // identity: temp-credential session may change without the old PIN once
      if (!who.pinChangeRequired) {
        const ok = verifyPin(String(b.currentPin || ''), account.pinHash) ||
          (account.tempPinHash && verifyPin(String(b.currentPin || ''), account.tempPinHash));
        if (!ok) return json(res, 403, { error: 'Current PIN is incorrect' });
      }
      account.pinHash = hashPin(pin);
      delete account.mustChangePin;
      delete account.tempPinHash; // consumed single-use credential
      delete account.tempPinExpiresAt;
      const revoked = revokeAllSessions(db, who.role === 'admin' ? 'admin' : 'seller', account.id);
      audit(who, 'credential.pin_changed', account.userId || account.id, 'ok', `${revoked} session(s) revoked`);
      saveDb();
      // issue a fresh session so the account is not logged out mid-change
      const sid = newSession(db, who.role === 'admin'
        ? { role: 'admin', userId: account.id, pinChangeRequired: false }
        : { role: 'seller', sellerId: account.id, userId: account.id, pinChangeRequired: false });
      res.setHeader('Set-Cookie', `pb_sid=${sid}; Path=/; HttpOnly; SameSite=Lax${IS_PRODUCTION ? '; Secure' : ''}`);
      return json(res, 200, { ok: true, revokedSessions: revoked });
    }

    // provider response to an outstanding document request
    if (route === '/api/kyc/upload' && req.method === 'POST') {
      if (!who) return json(res, 401, { error: 'Session expired — please log in again' });
      if (who.role !== 'seller') return json(res, 403, { error: 'Service providers only' });
      const b = await readBody(req, 7 * 1024 * 1024); // two 2 MB docs as base64
      if (b.__tooLarge) return json(res, 413, { error: 'Documents too large (2 MB each maximum)' });
      const docRe = /^data:(image\/(png|jpeg|webp)|application\/pdf);base64,/;
      const saveUpload = (dataUrl, tag) => {
        const m = dataUrl.match(/^data:([^;]+);base64,(.*)$/);
        const buf = Buffer.from(m[2], 'base64');
        if (buf.length > 2 * 1024 * 1024) throw new Error('Document too large (2 MB maximum)');
        if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });
        const ext = m[1] === 'application/pdf' ? 'pdf' : m[1].split('/')[1];
        const file = 'kyc-' + who.seller.id + '-' + tag + '-r' + Date.now().toString(36) + '.' + ext;
        fs.writeFileSync(path.join(UPLOADS_DIR, file), buf);
        return file;
      };
      try {
        if (b.documentPanDataUrl) {
          if (!docRe.test(String(b.documentPanDataUrl))) return json(res, 400, { error: 'Unsupported file type' });
          who.seller.kyc.panDocFile = saveUpload(b.documentPanDataUrl, 'pan');
        }
        if (b.documentAadhaarDataUrl) {
          if (!docRe.test(String(b.documentAadhaarDataUrl))) return json(res, 400, { error: 'Unsupported file type' });
          who.seller.kyc.aadhaarDocFile = saveUpload(b.documentAadhaarDataUrl, 'aadhaar');
        }
        if (!b.documentPanDataUrl && !b.documentAadhaarDataUrl) return json(res, 400, { error: 'No document supplied' });
        if (who.seller.kyc.requestedDocs) who.seller.kyc.requestedDocs.status = 'submitted';
        saveDb();
        audit(who, 'kyc.docs_resubmitted', who.seller.userId, 'ok', '');
        return json(res, 200, { ok: true });
      } catch (e) { return json(res, 400, { error: e.message }); }
    }

    if (route === '/api/recovery' && req.method === 'POST') {
      // Public, deliberately generic: never reveals whether an account exists.
      const b = await readBody(req);
      const userId = String(b.userId || '').trim();
      const phone = String(b.phone || '').replace(/\D/g, '');
      const seller = db.sellers.find((s) => s.userId.toUpperCase() === userId.toUpperCase());
      db.resetRequests = db.resetRequests || [];
      if (seller) {
        const phoneMatches = phone && seller.phone.replace(/\D/g, '').endsWith(phone.slice(-10));
        db.resetRequests.push({
          id: 'R' + (db.resetRequests.length + 1), sellerId: seller.id,
          requestedAt: new Date().toISOString(), status: 'pending',
          phoneMatches: !!phoneMatches,
          note: phoneMatches ? 'registered contact confirmed by the service provider' : 'contact details do not match — enhanced verification required',
        });
        audit({ id: seller.id, name: seller.brandName }, 'credential.recovery_requested', seller.userId, 'pending', phoneMatches ? '' : 'enhanced verification');
        saveDb();
      }
      return json(res, 200, { ok: true, message: 'If this account exists, a recovery request has been recorded. An administrator will verify your identity and contact you through your registered details.' });
    }
    if (route === '/api/payments' && req.method === 'POST') {
      if (!who) return json(res, 401, { error: 'Session expired — please log in again' });
      if (who.role !== 'seller') return json(res, 403, { error: 'Service providers only' });
      if (who.pinChangeRequired) return json(res, 403, { error: 'Please set your new PIN first', pinChangeRequired: true });
      if (who.seller.status !== 'approved') return json(res, 403, { error: 'Verification pending — documents unlock after admin approval' });
      const b = await readBody(req);
      const items = Array.isArray(b.items) ? b.items.filter((i) => i && i.desc && i.qty > 0 && i.rate >= 0).map((i) => ({
        desc: String(i.desc), qty: Number(i.qty), rate: Number(i.rate),
        discountPct: Math.min(100, Math.max(0, Number(i.discountPct || 0))),
      })) : [];
      if (!items.length || !b.customer?.name || !b.customer?.phone) return json(res, 400, { error: 'Items, customer name and phone are required' });
      const subtotal = Math.round(items.reduce((s, i) => s + i.qty * i.rate * (1 - (i.discountPct || 0) / 100), 0) * 100) / 100;
      const billDiscount = b.discount ? Math.max(0, Math.round(Number(b.discount.amount) || 0) * 100 / 100) : 0;
      if (billDiscount > subtotal + 0.005) return json(res, 400, { error: 'Discount cannot be greater than the subtotal' });
      const total = Math.round((subtotal - billDiscount) * 100) / 100;
      const isAdvance = b.docType === 'advance_payment_receipt';
      const isQuotePayment = b.docType === 'quotation';
      const received = (isQuotePayment || isAdvance) ? Number(b.advanceReceived || 0) : total;
      if (b.docType === 'tax_invoice' && (who.seller.gst || {}).status !== 'registered') {
        return json(res, 400, { error: 'Tax Invoice requires your verified GST registration (GSTIN)' });
      }
      if (!isQuotePayment && !isAdvance && received !== total) return json(res, 400, { error: 'Sales bills and receipts are generated only for payments received in full' });
      if (isAdvance && (received <= 0 || received >= total)) return json(res, 400, { error: 'An advance receipt needs an amount received greater than 0 and less than the total' });
      if (received <= 0) return json(res, 400, { error: 'A payment must be received before a document can be generated (paid-only rule)' });
      const { pct, fee } = feeFor(received);
      db.seq += 1;
      const p = {
        id: 'P' + db.seq, docNo: `PB-${new Date().getFullYear()}-${String(db.seq).padStart(4, '0')}`,
        sellerId: who.seller.id,
        docType: ['bill', 'invoice', 'quotation', 'receipt', 'sales_bill', 'payment_receipt', 'advance_payment_receipt', 'tax_invoice'].includes(b.docType) ? b.docType : 'bill',
        customer: { name: String(b.customer.name), phone: String(b.customer.phone), email: String(b.customer.email || ''), address: String(b.customer.address || '') },
        items, total, feePct: pct, fee,
        adjustment: b.adjustment && Number(b.adjustment.amount) ? { label: String(b.adjustment.label || 'Adjustment'), amount: Number(b.adjustment.amount) } : undefined,
        advanceReceived: (isQuotePayment || isAdvance) ? received : undefined,
        paymentMode: String(b.paymentMode || 'Cash'), paymentRef: String(b.paymentRef || ''),
        paymentBasis: b.paymentBasis === 'gateway_verified' ? 'gateway_verified' : 'seller_confirmed',
        quotationDocNo: String(b.quotationDocNo || ''),
        paidAt: new Date().toISOString().slice(0, 16),
        createdAt: new Date().toISOString(),
        location: b.location?.pin ? { lat: b.location.lat, lng: b.location.lng, pin: String(b.location.pin), label: String(b.location.label || '') } : who.seller.location,
        verifyId: makeVerifyId(), docs: [], docStatus: 'valid', statusHistory: [],
      };
      p.integrity = integrityHash(p);
      db.payments.push(p); saveDb();
      return json(res, 200, { ok: true, docNo: p.docNo, id: p.id, fee, feePct: pct });
    }
    if (route === '/api/quotations' && req.method === 'POST') {
      if (!who) return json(res, 401, { error: 'Session expired — please log in again' });
      if (who.role !== 'seller') return json(res, 403, { error: 'Service providers only' });
      if (who.pinChangeRequired) return json(res, 403, { error: 'Please set your new PIN first', pinChangeRequired: true });
      if (who.seller.status !== 'approved') return json(res, 403, { error: 'Verification pending — documents unlock after admin approval' });
      const b = await readBody(req);
      const items = Array.isArray(b.items) ? b.items.filter((i) => i && i.desc && i.qty > 0 && i.rate >= 0).map((i) => ({ desc: String(i.desc), qty: Number(i.qty), rate: Number(i.rate) })) : [];
      if (!items.length || !b.customer?.name || !b.customer?.phone) return json(res, 400, { error: 'Items, customer name and phone are required' });
      // Mandatory rule: a quotation/estimate is NOT a completed transaction —
      // it triggers no platform fee and carries no payment.
      db.seq += 1;
      const q = {
        id: 'Q' + db.seq, docNo: `PQ-${new Date().getFullYear()}-${String(db.seq).padStart(4, '0')}`,
        sellerId: who.seller.id,
        customer: { name: String(b.customer.name), phone: String(b.customer.phone), email: String(b.customer.email || ''), address: String(b.customer.address || '') },
        items, total: Math.round(items.reduce((s, i) => s + i.qty * i.rate, 0) * 100) / 100,
        fee: 0, feePct: 0,
        validityDays: Number(b.validityDays || 7), note: String(b.note || ''),
        createdAt: new Date().toISOString(),
        location: b.location?.pin ? { lat: b.location.lat, lng: b.location.lng, pin: String(b.location.pin), label: String(b.location.label || '') } : who.seller.location,
        verifyId: makeVerifyId(), docs: [],
      };
      q.integrity = integrityHash(q);
      db.quotations.push(q); saveDb();
      return json(res, 200, { ok: true, docNo: q.docNo, id: q.id });
    }
    if (route === '/api/expenses' && req.method === 'POST') {
      if (!who) return json(res, 401, { error: 'Session expired — please log in again' });
      if (who.role !== 'seller') return json(res, 403, { error: 'Service providers only' });
      const b = await readBody(req);
      if (!(Number(b.amount) > 0)) return json(res, 400, { error: 'Amount required' });
      db.expenses.push({
        id: 'E' + Date.now(), sellerId: who.seller.id, amount: Number(b.amount),
        note: String(b.note || ''), category: String(b.category || 'operating'),
        reference: String(b.reference || ''),
        date: String(b.date || new Date().toISOString().slice(0, 10)),
      });
      saveDb();
      return json(res, 200, { ok: true });
    }
    // ---- support: create ticket OR reply to one
    if (route === '/api/support' && req.method === 'POST') {
      if (!who) return json(res, 401, { error: 'Session expired — please log in again' });
      if (who.role !== 'seller') return json(res, 403, { error: 'Service providers only' });
      const b = await readBody(req);
      db.tickets = db.tickets || [];
      if (b.id) {
        // reply to an existing conversation
        const t = db.tickets.find((x) => x.id === b.id && x.sellerId === who.seller.id);
        if (!t) return json(res, 404, { error: 'Ticket not found' });
        if (!String(b.message || '').trim()) return json(res, 400, { error: 'Message is required' });
        if (['resolved', 'closed'].includes(t.status)) {
          if (!/reopen/i.test(String(b.action || ''))) t.status = 'waiting_for_admin';
        }
        t.messages = t.messages || [];
        t.messages.push({ id: 'M' + (t.messages.length + 1), by: 'seller', byName: who.seller.brandName, at: new Date().toISOString(), text: String(b.message).slice(0, 2000) });
        t.adminUnread = true; t.sellerUnread = false;
        t.updatedAt = new Date().toISOString();
        saveDb();
        return json(res, 200, { ok: true });
      }
      if (!String(b.subject || '').trim() || !String(b.message || '').trim()) {
        return json(res, 400, { error: 'Subject and message are required' });
      }
      const t = {
        id: 'T' + String(db.tickets.length + 1).padStart(3, '0'), sellerId: who.seller.id,
        subject: String(b.subject).slice(0, 160),
        category: String(b.category || 'general'), status: 'open', priority: 'normal',
        messages: [{ id: 'M1', by: 'seller', byName: who.seller.brandName, at: new Date().toISOString(), text: String(b.message).slice(0, 2000) }],
        internalNotes: [], adminUnread: true, sellerUnread: false,
        createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
      };
      db.tickets.push(t); saveDb();
      return json(res, 200, { ok: true, ticket: t });
    }

    // ---- support: provider's own tickets with conversation (no internal notes)
    if (route === '/api/support') {
      if (!who) return json(res, 401, { error: 'Session expired — please log in again' });
      if (who.role !== 'seller') return json(res, 403, { error: 'Service providers only' });
      const mine = (db.tickets || []).filter((t) => t.sellerId === who.seller.id)
        .sort((a, b) => String(b.updatedAt || b.createdAt).localeCompare(String(a.updatedAt || a.createdAt)))
        .map((t) => ({
          id: t.id, subject: t.subject, category: t.category, status: t.status, priority: t.priority,
          createdAt: t.createdAt, updatedAt: t.updatedAt,
          unread: !!t.sellerUnread,
          messages: (t.messages || []).map((m) => ({ at: m.at, by: m.by, byName: m.byName, text: m.text })),
        }));
      return json(res, 200, { tickets: mine, newCount: mine.filter((t) => t.unread).length });
    }

    // ---- support: provider marks conversations seen
    if (route === '/api/support/seen' && req.method === 'POST') {
      if (!who || who.role !== 'seller') return json(res, 401, { error: 'Session expired — please log in again' });
      const b = await readBody(req);
      const t = (db.tickets || []).find((x) => x.sellerId === who.seller.id && (!b.id || x.id === b.id));
      if (t) { t.sellerUnread = false; saveDb(); }
      return json(res, 200, { ok: true });
    }

    // ------------------------------------------------ provider bill logo
    if (route === '/api/profile/logo') {
      if (!who) return json(res, 401, { error: 'Session expired — please log in again' });
      if (who.role !== 'seller') return json(res, 403, { error: 'Service providers only' });
      if (req.method === 'POST') {
        // base64 of a 5 MB image is ~6.7 MB — the default200 KB cap would
        // silently kill every real logo upload (the old "2 MB" promise was a lie)
        const b = await readBody(req, 7 * 1024 * 1024);
        if (b.__tooLarge) return json(res, 413, { error: 'Logo too large (5 MB maximum)' });
        const m = String(b.imageDataUrl || '').match(/^data:image\/[a-z0-9.+-]+;base64,([\s\S]*)$/i);
        if (!m) return json(res, 400, { error: 'Please choose an image file (PNG, JPEG, WebP, GIF, SVG, HEIC…)' });
        const buf = Buffer.from(m[1], 'base64');
        if (!buf.length) return json(res, 400, { error: 'File is empty' });
        if (buf.length > 5 * 1024 * 1024) return json(res, 413, { error: 'Logo too large (5 MB maximum)' });
        const kind = sniffImage(buf); // real signature check, never the declared MIME
        if (!kind) return json(res, 400, { error: 'File is not a valid image' });
        // everything is stored as the PNG the PDF engine can embed — the old
        // .jpg/.webp path silently dropped the logo from every generated bill
        const png = await logoToPng(buf, kind);
        if (!png) return json(res, 400, { error: 'Could not process this image — please re-save it as PNG and upload again' });
        if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });
        const file = 'logo-' + who.seller.id + '.png';
        fs.writeFileSync(path.join(UPLOADS_DIR, file), png);
        who.seller.logoFile = file;
        saveDb();
        audit(who, 'provider.logo_uploaded', who.seller.userId, 'ok',
          file + (kind === 'png' ? '' : ' (normalised from ' + kind + ')'));
        return json(res, 200, { ok: true, normalised: kind === 'png' ? null : kind });
      }
      if (req.method === 'DELETE') {
        who.seller.logoFile = '';
        saveDb();
        audit(who, 'provider.logo_removed', who.seller.userId, 'ok', '');
        return json(res, 200, { ok: true });
      }
      // GET: the provider's (or admin's) own logo preview
      const sellerId = who.role === 'admin' ? (url.searchParams.get('sellerId') || '') : who.seller.id;
      const target = db.sellers.find((x) => x.id === sellerId);
      if (!target?.logoFile) return json(res, 404, { error: 'No logo uploaded' });
      const f = path.join(UPLOADS_DIR, path.basename(target.logoFile));
      if (!fs.existsSync(f)) return json(res, 404, { error: 'Logo file missing' });
      res.writeHead(200, { 'Content-Type': 'image/' + (f.endsWith('.jpg') ? 'jpeg' : f.split('.').pop()), 'Cache-Control': 'private, no-store' });
      return res.end(fs.readFileSync(f));
    }

    // ------------------------------------------------ customer profile (v0.7.2)
    if (route === '/api/customers/profile') {
      if (!who) return json(res, 401, { error: 'Session expired — please log in again' });
      if (who.role !== 'seller') return json(res, 403, { error: 'Service providers only' });
      const name = String(url.searchParams.get('name') || '');
      const phone = String(url.searchParams.get('phone') || '');
      const norm = (v) => String(v || '').replace(/\D/g, '').slice(-10);
      const mine = [...db.payments, ...db.quotations].filter((r) =>
        r.sellerId === who.seller.id && r.customer &&
        (r.customer.name === name && (norm(r.customer.phone) === norm(phone) || !phone || r.customer.phone === phone)));
      if (!mine.length) return json(res, 404, { error: 'Customer not found' });
      const now = new Date();
      const weekAgo = new Date(now.getTime() - 7 * 864e5);
      const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
      const paid = (r) => (Number(r.advanceReceived) > 0 ? Number(r.advanceReceived) : Number(r.total) || 0);
      const isQuote = (r) => (r.id || '').startsWith('Q');
      const txs = mine.filter((r) => !isQuote(r)).sort((a, b) => String(b.paidAt || b.createdAt).localeCompare(String(a.paidAt || a.createdAt)));
      const sum = (arr) => Math.round(arr.reduce((x, r) => x + paid(r), 0) * 100) / 100;
      const monthly = {};
      for (const r of txs) {
        const key = String(r.paidAt || r.createdAt || '').slice(0, 7);
        if (!monthly[key]) monthly[key] = { month: key, count: 0, amount: 0 };
        monthly[key].count++; monthly[key].amount = Math.round((monthly[key].amount + paid(r)) * 100) / 100;
      }
      const services = {};
      for (const r of mine) for (const i of r.items || []) services[i.desc] = (services[i.desc] || 0) + 1;
      return json(res, 200, {
        name, phone: (mine[0].customer || {}).phone || phone,
        email: (mine[0].customer || {}).email || '', address: (mine[0].customer || {}).address || '',
        totals: {
          allTime: sum(txs), docs: txs.length,
          week: sum(txs.filter((r) => new Date(r.paidAt || r.createdAt) >= weekAgo)),
          month: sum(txs.filter((r) => new Date(r.paidAt || r.createdAt) >= monthStart)),
          year: sum(txs.filter((r) => new Date(r.paidAt || r.createdAt).getFullYear() === now.getFullYear())),
          avg: txs.length ? Math.round((sum(txs) / txs.length) * 100) / 100 : 0,
          estimates: mine.filter((r) => isQuote(r)).length,
        },
        monthly: Object.values(monthly).sort((a, b) => b.month.localeCompare(a.month)),
        services: Object.entries(services).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([desc, n]) => ({ desc, n })),
        transactions: txs.map((r) => ({
          id: r.id, docNo: r.docNo, date: String(r.paidAt || r.createdAt || '').slice(0, 10),
          type: r.docType || 'bill', amount: paid(r), total: r.total,
          status: statusOf(r), verifyId: r.verifyId || '',
          paymentMode: r.paymentMode || '—',
        })),
      });
    }

    // ------------------------------------------------ provider onboarding (v0.3.1)
    if (route === '/api/signup' && req.method === 'POST') {
      const b = await readBody(req);
      const userId = String(b.userId || '').trim().toUpperCase();
      const pin = String(b.pin || '');
      const pan = String(b.pan || '').trim().toUpperCase();
      const phone = String(b.phone || '').trim();
      const brandName = String(b.brandName || '').trim();
      if (!brandName || !b.ownerName || !pan || !phone || !userId || !pin) {
        return json(res, 400, { error: 'Business name, owner name, PAN, phone, User ID and PIN are required' });
      }
      if (!/^PB[A-Z0-9_]{2,14}$/.test(userId)) return json(res, 400, { error: 'User ID must start with PB (PakkaBill service provider) — e.g. PB101' });
      if (!/^\d{4,8}$/.test(pin)) return json(res, 400, { error: 'PIN must be 4–8 digits' });
      if (pin !== String(b.pin2 || pin)) return json(res, 400, { error: 'PIN confirmation does not match' });
      if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(pan)) return json(res, 400, { error: 'Please enter a valid PAN (e.g. ABCDE1234F)' });
      // both identity documents are mandatory for the application
      const docRe = /^data:(image\/(png|jpeg|webp)|application\/pdf);base64,/;
      if (!docRe.test(String(b.documentPanDataUrl || '')) || !docRe.test(String(b.documentAadhaarDataUrl || ''))) {
        return json(res, 400, { error: 'Please upload both documents — your PAN card and your Aadhaar card' });
      }
      const dupPan = db.sellers.find((s) => String(s.pan || '').toUpperCase() === pan);
      const dupPhone = db.sellers.find((s) => String(s.phone || '').replace(/\D/g, '') === phone.replace(/\D/g, ''));
      const dupUser = db.sellers.find((s) => s.userId === userId) || db.admins.find((a) => a.userId === userId);
      if (dupUser) return json(res, 409, { error: 'That User ID is already taken' });
      if (dupPan || dupPhone) {
        return json(res, 409, {
          error: 'A provider with these details already exists' + (dupPan || dupPhone ? ' (matching ' + (dupPan ? 'PAN' : 'phone') + ')' : '') +
            ' — please contact support instead of creating a duplicate account.',
        });
      }
      db.seq += 1;
      const id = 'S' + db.seq;
      const seller = {
        id, userId, pinHash: hashPin(pin), status: 'pending', createdBy: 'self',
        brandName, enterpriseName: String(b.enterpriseName || brandName),
        ownerName: String(b.ownerName || ''), pan, aadhaarLast4: String(b.aadhaarLast4 || '').slice(-4),
        phone, email: String(b.email || ''),
        category: String(b.category || 'services'), sellerType: String(b.sellerType || 'fixed_shop'),
        location: { pin: String(b.pinCode || ''), label: String(b.address || '') },
        gst: { status: b.gstStatus === 'registered' ? 'registered' : 'unregistered', gstin: String(b.gstin || '') },
        businessType: b.businessType && b.businessType.catId ? {
          catId: String(b.businessType.catId), subId: String(b.businessType.subId || ''),
          leafId: String(b.businessType.leafId || ''), label: String(b.businessType.label || ''),
        } : undefined,
        kyc: {
          consent: !!b.consent, submittedAt: new Date().toISOString(),
        },
        joinedAt: new Date().toISOString().slice(0, 10),
      };
      if (!seller.kyc.consent) return json(res, 400, { error: 'Consent for verification is required' });
      // store both identity documents (data URL, small images/PDFs)
      if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });
      const saveUpload = (dataUrl, tag) => {
        const m = dataUrl.match(/^data:([^;]+);base64,(.*)$/);
        const buf = Buffer.from(m[2], 'base64');
        if (buf.length > 2 * 1024 * 1024) throw new Error('Document too large (2 MB maximum)');
        const ext = m[1] === 'application/pdf' ? 'pdf' : m[1].split('/')[1];
        const file = 'kyc-' + id + '-' + tag + '.' + ext;
        fs.writeFileSync(path.join(UPLOADS_DIR, file), buf);
        return file;
      };
      try {
        seller.kyc.panDocFile = saveUpload(b.documentPanDataUrl, 'pan');
        seller.kyc.aadhaarDocFile = saveUpload(b.documentAadhaarDataUrl, 'aadhaar');
      } catch (e) { return json(res, 400, { error: e.message }); }
      db.sellers.push(seller); saveDb();
      audit({ role: 'seller', seller }, 'provider.signup', userId, 'ok', 'self-registration submitted for review');
      return json(res, 200, {
        ok: true, userId, status: 'pending',
        message: 'Application submitted — waiting for approval. You can log in now with your User ID and PIN; bill generation unlocks once our team approves your verification.',
      });
    }

    if (route === '/api/profile/business-type' && req.method === 'POST') {
      if (!who) return json(res, 401, { error: 'Session expired — please log in again' });
      if (who.role !== 'seller') return json(res, 403, { error: 'Service providers only' });
      const b = await readBody(req);
      if (!b.catId) return json(res, 400, { error: 'Business category is required' });
      who.seller.businessType = {
        catId: String(b.catId), subId: String(b.subId || ''),
        leafId: String(b.leafId || ''), label: String(b.label || ''),
      };
      saveDb();
      return json(res, 200, { ok: true });
    }

    if (route === '/api/admin/sellers' && req.method === 'POST') {
      if (!who) return json(res, 401, { error: 'Session expired — please log in again' });
      if (who.role !== 'admin') return json(res, 403, { error: 'Administrators only' });
      const denied = requirePerm(who.admin, 'provider.create');
      if (denied) { audit(who, 'provider.create', '-', 'denied', denied); return json(res, 403, { error: denied }); }
      const b = await readBody(req);
      const pan = String(b.pan || '').trim().toUpperCase();
      if (!b.brandName || !b.ownerName || !pan || !b.phone) return json(res, 400, { error: 'Business name, owner name, PAN and phone are required' });
      if (db.sellers.find((s) => String(s.pan || '').toUpperCase() === pan)) { audit(who, 'provider.create', pan, 'rejected', 'duplicate PAN'); return json(res, 409, { error: 'A provider with this PAN already exists' }); }
      if (db.sellers.find((s) => String(s.phone || '').replace(/\D/g, '') === String(b.phone).replace(/\D/g, ''))) { audit(who, 'provider.create', b.phone, 'rejected', 'duplicate phone'); return json(res, 409, { error: 'A provider with this phone already exists' }); }
      db.seq += 1;
      const id = 'S' + db.seq;
      const userId = 'PB' + String(100 + db.seq).slice(-3);
      const tempPin = String(crypto.randomInt(1000, 10000)); // one-time 4-digit credential
      const seller = {
        id, userId, status: 'pending', createdBy: 'admin',
        credential: { tempIssuedAt: new Date().toISOString() },
        pinHash: hashPin(tempPin), mustChangePin: true,
        tempPinHash: hashPin(tempPin),
        tempPinExpiresAt: new Date(Date.now() + 72 * 3600000).toISOString(),
        brandName: String(b.brandName), enterpriseName: String(b.enterpriseName || b.brandName),
        ownerName: String(b.ownerName), pan, aadhaarLast4: String(b.aadhaarLast4 || '').slice(-4),
        phone: String(b.phone), email: String(b.email || ''),
        category: String(b.category || (b.businessType && b.businessType.catId) || 'services'), sellerType: String(b.sellerType || 'fixed_shop'),
        businessType: b.businessType && b.businessType.catId ? {
          catId: String(b.businessType.catId), subId: String(b.businessType.subId || ''),
          leafId: String(b.businessType.leafId || ''), label: String(b.businessType.label || ''),
        } : undefined,
        location: { pin: String(b.pinCode || ''), label: String(b.address || '') },
        gst: { status: b.gstStatus === 'registered' ? 'registered' : 'unregistered', gstin: String(b.gstin || '') },
        kyc: { proofType: String(b.proofType || 'pan'), docName: String(b.docName || ''), consent: true, submittedAt: new Date().toISOString() },
        joinedAt: new Date().toISOString().slice(0, 10),
      };
      db.sellers.push(seller); saveDb();
      audit(who, 'provider.create', userId, 'ok', `one-time credential issued for ${seller.brandName}`);
      // The one-time credential is returned ONCE for delivery through the
      // registered contact channel. It is stored only as a salted hash and
      // expires in 72 hours; the provider must replace it at first login.
      return json(res, 200, {
        ok: true, id, userId, tempPin, expiresInHours: 72,
        message: 'Provider created in "pending" state. Deliver these credentials to the provider once — the PIN expires in 72 hours and must be changed at first login.',
      });
    }

    // ------------------------------------------------ products & services catalog
    if (route === '/api/products') {
      if (!who) return json(res, 401, { error: 'Session expired — please log in again' });
      if (who.role !== 'seller') return json(res, 403, { error: 'Service providers only' });
      if (req.method === 'GET') {
        return json(res, 200, { products: who.seller.products || [] });
      }
      if (req.method === 'POST') {
        const b = await readBody(req);
        if (!String(b.name || '').trim()) return json(res, 400, { error: 'Name is required' });
        who.seller.products = who.seller.products || [];
        const item = {
          id: 'PR' + Date.now(),
          name: String(b.name).trim().slice(0, 120),
          kind: b.kind === 'goods' ? 'goods' : 'service',
          rate: Math.max(0, Number(b.rate || 0)),
          note: String(b.note || '').slice(0, 160),
          timesUsed: 0,
        };
        who.seller.products.push(item); saveDb();
        return json(res, 200, { ok: true, product: item });
      }
      if (req.method === 'PUT') {
        // edit an existing saved service
        const b = await readBody(req);
        const item = (who.seller.products || []).find((x) => x.id === b.id);
        if (!item) return json(res, 404, { error: 'Service not found' });
        if (!String(b.name || '').trim()) return json(res, 400, { error: 'Name is required' });
        item.name = String(b.name).trim().slice(0, 120);
        item.note = String(b.note || '').slice(0, 160);
        item.rate = Math.max(0, Number(b.rate || 0));
        saveDb();
        return json(res, 200, { ok: true, product: item });
      }
      if (req.method === 'DELETE') {
        const b = await readBody(req);
        who.seller.products = (who.seller.products || []).filter((p) => p.id !== b.id);
        saveDb();
        return json(res, 200, { ok: true });
      }
    }

    // ------------------------------------------------ KYC document access (admin only)
    if (route.startsWith('/api/admin/kyc-doc/')) {
      if (!who) return json(res, 401, { error: 'Session expired — please log in again' });
      if (who.role !== 'admin') return json(res, 403, { error: 'Administrators only' });
      const denied = requirePerm(who.admin, 'kyc.view');
      if (denied) return json(res, 403, { error: denied });
      const s = db.sellers.find((x) => x.id === route.split('/').pop());
      const which = url.searchParams.get('type') === 'aadhaar' ? 'aadhaar' : 'pan';
      const name = s?.kyc?.[which + 'DocFile'] || (which === 'pan' ? s?.kyc?.docFile : null);
      if (!s || !name) return json(res, 404, { error: 'No document submitted' });
      audit(who, 'kyc.doc_accessed', s.userId, 'ok', which + ' document');
      const file = path.join(UPLOADS_DIR, path.basename(name));
      if (!fs.existsSync(file)) return json(res, 404, { error: 'Document file missing' });
      const type = file.endsWith('.pdf') ? 'application/pdf' : 'image/' + file.split('.').pop().replace('jpg', 'jpeg');
      res.writeHead(200, { 'Content-Type': type, 'Content-Disposition': 'inline; filename="' + path.basename(file) + '"' });
      return res.end(fs.readFileSync(file));
    }
    if (route === '/api/document') {
      if (!who) return json(res, 401, { error: 'Session expired — please log in again' });
      const id = url.searchParams.get('id');
      const isQ = (id || '').startsWith('Q');
      const p = (isQ ? db.quotations : db.payments).find((x) => x.id === id);
      if (!p) return json(res, 404, { error: 'Document not found' });
      if (who.role === 'seller' && p.sellerId !== who.seller.id) return json(res, 403, { error: 'Not your document' });
      return json(res, 200, { ...docView(p), isQuotation: isQ, docs: p.docs || [], verifyId: p.verifyId });
    }
    if (route === '/api/document/pdf') {
      if (req.method !== 'GET') { res.writeHead(405, { Allow: 'GET' }); return res.end('Method Not Allowed'); }
      if (!who) return json(res, 401, { error: 'Session expired — please log in again' });
      const id = url.searchParams.get('id');
      const isQ = (id || '').startsWith('Q');
      const p = (isQ ? db.quotations : db.payments).find((x) => x.id === id);
      if (!p) return json(res, 404, { error: 'Document not found' });
      if (who.role === 'seller' && p.sellerId !== who.seller.id) return json(res, 403, { error: 'Not your document' });
      const seller = db.sellers.find((s) => s.id === p.sellerId);
      const useV1 = url.searchParams.get('engine') === 'v1'; // rollback switch
      const gen = useV1 ? ensureDocumentPdf : ensureDocumentPdf2;
      let result;
      try {
        result = gen(db, p, seller, {
          baseUrl: BASE_URL, docsDir: DOCS_DIR, uploadsDir: UPLOADS_DIR, logoPath: LOGO_FILE,
          regenerate: url.searchParams.get('regenerate') === '1',
          saveDb,
        });
      } catch (e) {
        return json(res, 400, { error: 'Document cannot be generated: ' + e.message });
      }
      const { bytes, entry, created } = result;
      const download = url.searchParams.get('download') !== '0';
      res.writeHead(200, {
        'Content-Type': 'application/pdf',
        'Content-Disposition': (download ? 'attachment' : 'inline') +
          '; filename="PakkaBill-' + String(p.docNo).replace(/[^A-Za-z0-9._-]+/g, '_') + '-v' + entry.v + '.pdf"',
        'Content-Length': bytes.length,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'X-PakkaBill-Doc-Version': String(entry.v),
        'X-PakkaBill-Doc-Sha256': entry.sha256,
        'X-PakkaBill-Doc-Created': String(created),
        'X-PakkaBill-Doc-Status': statusOf(p),
      });
      return res.end(bytes);
    }
    if (route === '/api/document/cancel' && req.method === 'POST') {
      if (!who) return json(res, 401, { error: 'Session expired — please log in again' });
      const b = await readBody(req);
      const id = String(b.id || '');
      const isQ = id.startsWith('Q');
      const p = (isQ ? db.quotations : db.payments).find((x) => x.id === id);
      if (!p) return json(res, 404, { error: 'Document not found' });
      if (who.role === 'seller' && p.sellerId !== who.seller.id) return json(res, 403, { error: 'Not your document' });
      if (!String(b.reason || '').trim()) return json(res, 400, { error: 'A cancellation reason is required' });
      cancelDocument(p, { reason: b.reason, by: who.role === 'admin' ? 'admin:' + who.admin.id : 'seller:' + who.seller.id });
      saveDb();
      return json(res, 200, { ok: true, status: statusOf(p), history: p.statusHistory });
    }
    if (route === '/api/document/supersede' && req.method === 'POST') {
      if (!who) return json(res, 401, { error: 'Session expired — please log in again' });
      const b = await readBody(req);
      const old = db.payments.find((x) => x.id === b.id) || db.quotations.find((x) => x.id === b.id);
      const rep = db.payments.find((x) => x.id === b.replacementId) || db.quotations.find((x) => x.id === b.replacementId);
      if (!old || !rep) return json(res, 404, { error: 'Document not found' });
      if (who.role === 'seller' && (old.sellerId !== who.seller.id || rep.sellerId !== who.seller.id)) return json(res, 403, { error: 'Not your document' });
      supersedeDocument(old, rep, { reason: b.reason, by: who.role === 'admin' ? 'admin:' + who.admin.id : 'seller:' + who.seller.id });
      saveDb();
      return json(res, 200, { ok: true, status: statusOf(old), supersededBy: old.supersededBy });
    }
    if (route === '/api/admin/overview') {
      if (!who) return json(res, 401, { error: 'Session expired — please log in again' });
      if (who.role !== 'admin') return json(res, 403, { error: 'Administrators only' });
      const denied = requirePerm(who.admin, 'provider.view');
      if (denied) return json(res, 403, { error: denied });
      const sellers = db.sellers.map((s) => {
        const pays = db.payments.filter((p) => p.sellerId === s.id);
        return { ...safeSeller(s), docCount: pays.length, sales: pays.reduce((x, p) => x + (p.advanceReceived ?? p.total), 0), fees: pays.reduce((x, p) => x + p.fee, 0) };
      });
      return json(res, 200, {
        sellers,
        supportNew: (db.tickets || []).filter((t) => t.adminUnread).length,
        openTickets: (db.tickets || []).filter((t) => !['resolved', 'closed'].includes(t.status)).length,
        totals: {
          sellers: db.sellers.length,
          pending: db.sellers.filter((s) => s.status === 'pending').length,
          docs: db.payments.length,
          platformFees: Math.round(paySum(db.payments) * 100) / 100,
        },
      });
    }
    if (route === '/api/admin/verify' && req.method === 'POST') {
      if (!who) return json(res, 401, { error: 'Session expired — please log in again' });
      if (who.role !== 'admin') return json(res, 403, { error: 'Administrators only' });
      const denied = requirePerm(who.admin, 'kyc.review');
      if (denied) { audit(who, 'provider.verify', '-', 'denied', denied); return json(res, 403, { error: denied }); }
      const b = await readBody(req);
      const s = db.sellers.find((x) => x.id === b.sellerId);
      if (!s) return json(res, 404, { error: 'Provider not found' });
      if (!['approved', 'rejected'].includes(b.status)) return json(res, 400, { error: 'Bad status' });
      s.status = b.status;
      if (b.reason) s.statusReason = String(b.reason).slice(0, 300);
      s.reviewedAt = new Date().toISOString();
      saveDb();
      audit(who, 'provider.' + b.status, s.userId, 'ok', b.reason || '');
      return json(res, 200, { ok: true, sellerId: s.id, status: s.status });
    }

    // ------------------------------------------------ provider lifecycle (release audit)
    if (route === '/api/admin/seller-status' && req.method === 'POST') {
      if (!who) return json(res, 401, { error: 'Session expired — please log in again' });
      if (who.role !== 'admin') return json(res, 403, { error: 'Administrators only' });
      const denied = requirePerm(who.admin, 'provider.status');
      if (denied) { audit(who, 'provider.status', '-', 'denied', denied); return json(res, 403, { error: denied }); }
      const b = await readBody(req);
      const s = db.sellers.find((x) => x.id === b.sellerId);
      if (!s) return json(res, 404, { error: 'Provider not found' });
      const allowed = ['approved', 'rejected', 'suspended', 'archived', 'active'];
      if (!allowed.includes(b.status)) return json(res, 400, { error: 'Bad status' });
      if ((b.status === 'suspended' || b.status === 'archived') && !String(b.reason || '').trim()) {
        return json(res, 400, { error: 'A reason is required for suspension or archival' });
      }
      // records are never deleted — archival preserves all financial history
      s.previousStatus = s.status;
      s.status = b.status === 'active' ? 'approved' : b.status;
      s.statusReason = String(b.reason || '').slice(0, 300);
      s.statusChangedAt = new Date().toISOString();
      if (b.status === 'suspended' || b.status === 'archived') {
        s.sessionsRevoked = revokeAllSessions(db, 'seller', s.id);
      }
      saveDb();
      audit(who, 'provider.' + s.status, s.userId, 'ok', b.reason || '');
      return json(res, 200, { ok: true, sellerId: s.id, status: s.status, historyPreserved: true });
    }

    // ---- delete a mistakenly created provider (only if it never issued a record)
    if (route === '/api/admin/seller-delete' && req.method === 'POST') {
      if (!who) return json(res, 401, { error: 'Session expired — please log in again' });
      if (who.role !== 'admin') return json(res, 403, { error: 'Administrators only' });
      const denied = requirePerm(who.admin, 'provider.update');
      if (denied) { audit(who, 'provider.delete', '-', 'denied', denied); return json(res, 403, { error: denied }); }
      const b = await readBody(req);
      const s1 = db.sellers.find((x) => x.id === b.sellerId);
      if (!s1) return json(res, 404, { error: 'Provider not found' });
      if (!String(b.reason || '').trim()) return json(res, 400, { error: 'A reason is required' });
      const payments = db.payments.filter((x) => x.sellerId === s1.id);
      const quotes = db.quotations.filter((x) => x.sellerId === s1.id);
      if (payments.length || quotes.length) {
        // financial history is never destroyed — archival is the only path
        return json(res, 409, {
          error: `This provider already has ${payments.length} bill(s) and ${quotes.length} estimate(s). Financial records are never deleted — use Archive instead.`,
          hasRecords: true,
        });
      }
      db.sellers = db.sellers.filter((x) => x.id !== s1.id);
      db.tickets = (db.tickets || []).filter((t) => t.sellerId !== s1.id);
      db.resetRequests = (db.resetRequests || []).filter((r) => r.sellerId !== s1.id);
      const revoked = revokeAllSessions(db, 'seller', s1.id);
      saveDb();
      audit(who, 'provider.deleted', s1.userId, 'ok', `mistaken profile removed; ${revoked} session(s) revoked; reason: ${String(b.reason).slice(0, 120)}`);
      return json(res, 200, { ok: true, deleted: s1.userId, revokedSessions: revoked });
    }

    if (route === '/api/admin/request-docs' && req.method === 'POST') {
      if (!who) return json(res, 401, { error: 'Session expired — please log in again' });
      if (who.role !== 'admin') return json(res, 403, { error: 'Administrators only' });
      const denied = requirePerm(who.admin, 'docs.request');
      if (denied) { audit(who, 'kyc.request_docs', '-', 'denied', denied); return json(res, 403, { error: denied }); }
      const b = await readBody(req);
      const s = db.sellers.find((x) => x.id === b.sellerId);
      if (!s) return json(res, 404, { error: 'Provider not found' });
      s.kyc = s.kyc || {};
      s.kyc.requestedDocs = {
        note: String(b.note || 'Additional verification document required').slice(0, 300),
        requestedAt: new Date().toISOString(), status: 'outstanding',
      };
      saveDb();
      audit(who, 'kyc.request_docs', s.userId, 'ok', s.kyc.requestedDocs.note);
      return json(res, 200, { ok: true });
    }

    // ------------------------------------------------ provider profile (admin)
    if (route === '/api/admin/provider') {
      if (!who) return json(res, 401, { error: 'Session expired — please log in again' });
      if (who.role !== 'admin') return json(res, 403, { error: 'Administrators only' });
      const denied = requirePerm(who.admin, 'provider.view');
      if (denied) return json(res, 403, { error: denied });
      const s1 = db.sellers.find((x) => x.id === url.searchParams.get('id'));
      if (!s1) return json(res, 404, { error: 'Provider not found' });
      const pays = db.payments.filter((x) => x.sellerId === s1.id).sort((a, b) => String(b.paidAt || '').localeCompare(String(a.paidAt || '')));
      const quotes = db.quotations.filter((x) => x.sellerId === s1.id);
      const fees = pays.reduce((x, p) => x + (p.fee || 0), 0);
      return json(res, 200, {
        provider: safeSeller(s1),
        kyc: {
          panDoc: !!(s1.kyc?.panDocFile || s1.kyc?.docFile),
          aadhaarDoc: !!s1.kyc?.aadhaarDocFile,
          requestedDocs: s1.kyc?.requestedDocs || null,
          reverificationRequired: !!s1.kyc?.reverificationRequired,
        },
        credential: {
          userId: s1.userId,
          mustChangePin: !!s1.mustChangePin,
          tempIssuedAt: s1.credential?.tempIssuedAt || null,
          tempPinConsumedAt: s1.tempPinConsumedAt || null,
          lastResetAt: s1.credential?.lastResetAt || null,
          lastResetBy: s1.credential?.lastResetBy || null,
          lastLoginAt: s1.credential?.lastLoginAt || null,
          lockStatus: lockStatus('login:' + s1.userId),
        },
        stats: {
          documents: pays.length + quotes.length, bills: pays.length, estimates: quotes.length,
          collections: Math.round(pays.reduce((x, p) => x + (p.advanceReceived ?? p.total ?? 0), 0) * 100) / 100,
          fees: Math.round(fees * 100) / 100,
        },
        bills: pays.map((x) => ({
          id: x.id, docNo: x.docNo, date: String(x.paidAt || x.createdAt || '').slice(0, 10),
          customer: x.customer?.name || '', amount: x.advanceReceived ?? x.total,
          status: statusOf(x),
        })),
        audit: db.audit.filter((a) => a.target === s1.userId || (a.actor && a.actor.id === s1.id)).slice(-15).reverse(),
      });
    }

    if (route === '/api/admin/provider-profile' && req.method === 'POST') {
      if (!who) return json(res, 401, { error: 'Session expired — please log in again' });
      if (who.role !== 'admin') return json(res, 403, { error: 'Administrators only' });
      const denied = requirePerm(who.admin, 'provider.update');
      if (denied) { audit(who, 'provider.profile_edit', '-', 'denied', denied); return json(res, 403, { error: denied }); }
      const b = await readBody(req);
      const s1 = db.sellers.find((x) => x.id === b.sellerId);
      if (!s1) return json(res, 404, { error: 'Provider not found' });
      const changed = [];
      const identityChanged = [];
      const mapField = { brandName: 'brandName', enterpriseName: 'enterpriseName', category: 'category',
        sellerType: 'sellerType', email: 'email', address: 'address', pinCode: 'pinCode',
        ownerName: 'ownerName', pan: 'pan', phone: 'phone' };
      for (const [key, field] of Object.entries(mapField)) {
        if (b[key] === undefined) continue;
        const next = String(b[key]).trim();
        const prev = field === 'pinCode' ? s1.location?.pin : field === 'address' ? s1.location?.label : s1[field];
        if (next === String(prev || '')) continue;
        if (field === 'pinCode') { s1.location = { ...(s1.location || {}), pin: next }; }
        else if (field === 'address') { s1.location = { ...(s1.location || {}), label: next }; }
        else s1[field] = next;
        changed.push(key);
        if (['ownerName', 'pan', 'phone'].includes(key)) identityChanged.push(key);
      }
      if (!changed.length) return json(res, 200, { ok: true, changed: [] });
      if (identityChanged.length) {
        // verified identity details are never silently altered
        s1.kyc = s1.kyc || {};
        s1.kyc.reverificationRequired = true;
        s1.kyc.reverificationReason = 'Identity fields updated by administrator: ' + identityChanged.join(', ');
      }
      saveDb();
      audit(who, 'provider.profile_edited', s1.userId, 'ok',
        'updated: ' + changed.join(', ') + (identityChanged.length ? ' | RE-VERIFICATION REQUIRED' : ''));
      return json(res, 200, { ok: true, changed, reverificationRequired: identityChanged.length > 0 });
    }

    // ------------------------------------------------ credential recovery (admin side)
    if (route === '/api/admin/resets') {
      if (!who) return json(res, 401, { error: 'Session expired — please log in again' });
      if (who.role !== 'admin') return json(res, 403, { error: 'Administrators only' });
      const denied = requirePerm(who.admin, 'credential.reset');
      if (denied) return json(res, 403, { error: denied });
      const rows = (db.resetRequests || []).map((r) => ({
        ...r,
        seller: db.sellers.find((s) => s.id === r.sellerId)
          ? { brandName: db.sellers.find((s) => s.id === r.sellerId).brandName, userId: db.sellers.find((s) => s.id === r.sellerId).userId, phone: db.sellers.find((s) => s.id === r.sellerId).phone }
          : null,
      })).sort((a, b) => b.requestedAt.localeCompare(a.requestedAt));
      return json(res, 200, { resets: rows });
    }

    if (route === '/api/admin/reset-pin' && req.method === 'POST') {
      if (!who) return json(res, 401, { error: 'Session expired — please log in again' });
      if (who.role !== 'admin') return json(res, 403, { error: 'Administrators only' });
      const denied = requirePerm(who.admin, 'credential.reset');
      if (denied) { audit(who, 'credential.reset', '-', 'denied', denied); return json(res, 403, { error: denied }); }
      const b = await readBody(req);
      const s1 = db.sellers.find((x) => x.id === b.sellerId);
      if (!s1) return json(res, 404, { error: 'Provider not found' });
      if (!String(b.reason || '').trim()) return json(res, 400, { error: 'A reason is required' });
      const tempPin = String(crypto.randomInt(1000, 10000)); // one-time 4-digit credential
      s1.tempPinHash = hashPin(tempPin);
      s1.tempPinExpiresAt = new Date(Date.now() + 72 * 3600000).toISOString();
      s1.mustChangePin = true;
      s1.credential = s1.credential || {};
      s1.credential.lastResetAt = new Date().toISOString();
      s1.credential.lastResetBy = who.admin.id;
      s1.credential.tempIssuedAt = new Date().toISOString();
      const revoked = revokeAllSessions(db, 'seller', s1.id);
      saveDb();
      audit(who, 'credential.reset_issued', s1.userId, 'ok', `direct reset from provider profile; ${revoked} session(s) revoked; reason: ${String(b.reason).slice(0, 120)}`);
      return json(res, 200, {
        ok: true, tempPin, expiresInHours: 72, revokedSessions: revoked,
        message: 'Deliver this one-time PIN once. It expires in 72 hours and must be replaced at first login.',
      });
    }

    if (route === '/api/admin/reset' && req.method === 'POST') {
      if (!who) return json(res, 401, { error: 'Session expired — please log in again' });
      if (who.role !== 'admin') return json(res, 403, { error: 'Administrators only' });
      const denied = requirePerm(who.admin, 'credential.reset');
      if (denied) { audit(who, 'credential.reset', '-', 'denied', denied); return json(res, 403, { error: denied }); }
      const b = await readBody(req);
      const req1 = (db.resetRequests || []).find((r) => r.id === b.id);
      if (!req1) return json(res, 404, { error: 'Request not found' });
      const s = db.sellers.find((x) => x.id === req1.sellerId);
      if (!s) return json(res, 404, { error: 'Provider not found' });
      if (!b.approve) {
        req1.status = 'rejected'; req1.reviewedAt = new Date().toISOString(); req1.reviewedBy = who.admin.id;
        saveDb();
        audit(who, 'credential.reset_rejected', s.userId, 'ok', b.reason || '');
        return json(res, 200, { ok: true, status: 'rejected' });
      }
      if (!req1.phoneMatches && !b.enhancedVerified) {
        return json(res, 409, { error: 'Contact details do not match the registration — complete enhanced verification before issuing a new credential', enhancedVerificationRequired: true });
      }
      const tempPin = String(crypto.randomInt(1000, 10000));
      s.tempPinHash = hashPin(tempPin);
      s.credential = s.credential || {};
      s.credential.lastResetAt = new Date().toISOString();
      s.credential.lastResetBy = who.admin.id;
      s.credential.tempIssuedAt = new Date().toISOString();
      s.tempPinExpiresAt = new Date(Date.now() + 72 * 3600000).toISOString();
      s.mustChangePin = true;
      const revoked = revokeAllSessions(db, 'seller', s.id);
      req1.status = 'completed'; req1.reviewedAt = new Date().toISOString(); req1.reviewedBy = who.admin.id;
      req1.enhancedVerified = !!b.enhancedVerified;
      saveDb();
      audit(who, 'credential.reset_issued', s.userId, 'ok', `new one-time credential issued; ${revoked} session(s) revoked`);
      return json(res, 200, {
        ok: true, tempPin, expiresInHours: 72, revokedSessions: revoked,
        message: 'Deliver this one-time PIN to the service provider through their verified contact. It expires in 72 hours and must be replaced at first login.',
      });
    }

    // ------------------------------------------------ staff & roles (super admin)
    if (route === '/api/admin/staff') {
      if (!who) return json(res, 401, { error: 'Session expired — please log in again' });
      if (who.role !== 'admin') return json(res, 403, { error: 'Administrators only' });
      const denied = requirePerm(who.admin, 'staff.manage');
      if (denied) return json(res, 403, { error: denied });
      if (req.method === 'GET') {
        return json(res, 200, {
          staff: db.admins.map((a) => ({ id: a.id, userId: a.userId, name: a.name, role: a.role, roleLabel: roleLabel(a.role), status: a.status })),
          roles: Object.entries(ROLES).map(([id, r]) => ({ id, label: r.label, perms: r.perms })),
        });
      }
      if (req.method === 'POST') {
        const b = await readBody(req);
        if (!b.userId || !b.name || !ROLES[b.role]) return json(res, 400, { error: 'User ID, name and a valid role are required' });
        if (db.admins.find((a) => a.userId === b.userId)) return json(res, 409, { error: 'User ID already exists' });
        const tempPin = String(crypto.randomInt(1000, 10000));
        db.admins.push({
          id: 'A' + (db.admins.length + 1), userId: String(b.userId).toUpperCase(), name: String(b.name),
          role: String(b.role), status: 'active', mustChangePin: true,
          pinHash: hashPin(tempPin),
          tempPinHash: hashPin(tempPin),
          tempPinExpiresAt: new Date(Date.now() + 72 * 3600000).toISOString(),
        });
        saveDb();
        audit(who, 'staff.create', b.userId, 'ok', `role ${b.role}`);
        return json(res, 200, { ok: true, userId: String(b.userId).toUpperCase(), tempPin, expiresInHours: 72 });
      }
    }

    // ------------------------------------------------ support desk (admin)
    if (route === '/api/admin/tickets' && req.method !== 'POST') {
      if (!who) return json(res, 401, { error: 'Session expired — please log in again' });
      const denied = requirePerm(who.admin, 'support.view') || requirePerm(who.admin, 'support.manage');
      if (denied && !can(who.admin, 'support.view') && !can(who.admin, 'support.manage')) return json(res, 403, { error: denied });
      const q = url.searchParams.get('q') || '';
      const st = url.searchParams.get('status') || '';
      let rows = (db.tickets || []).slice().sort((a, b) => String(b.updatedAt || b.createdAt).localeCompare(String(a.updatedAt || a.createdAt)));
      if (q) rows = rows.filter((t) => (t.subject + ' ' + t.id + ' ' + (t.messages || []).map((m) => m.text).join(' ')).toLowerCase().includes(q.toLowerCase()));
      if (st) rows = rows.filter((t) => t.status === st);
      const out = rows.map((t) => ({
        id: t.id, subject: t.subject, category: t.category, status: t.status, priority: t.priority,
        assignedTo: t.assignedTo || '', createdAt: t.createdAt, updatedAt: t.updatedAt || t.createdAt,
        newForAdmin: !!t.adminUnread,
        provider: (db.sellers.find((s) => s.id === t.sellerId) || {}).brandName || '—',
        providerId: t.sellerId,
        messages: (t.messages || []).map((m) => ({ at: m.at, by: m.by, byName: m.byName, text: m.text })),
        internalNotes: (t.internalNotes || []).map((n) => ({ at: n.at, byName: n.byName, text: n.text })),
      }));
      return json(res, 200, { tickets: out, newCount: (db.tickets || []).filter((t) => t.adminUnread).length });
    }

    if (route === '/api/admin/tickets' && req.method === 'POST') {
      if (!who) return json(res, 401, { error: 'Session expired — please log in again' });
      const denied = requirePerm(who.admin, 'support.manage') || requirePerm(who.admin, 'support.view');
      if (denied && !can(who.admin, 'support.manage')) { audit(who, 'support.action', '-', 'denied', denied); return json(res, 403, { error: denied }); }
      const b = await readBody(req);
      const t = (db.tickets || []).find((x) => x.id === b.id);
      if (!t) return json(res, 404, { error: 'Ticket not found' });
      if (b.status) t.status = String(b.status);
      if (b.priority) t.priority = String(b.priority);
      if (b.assignedTo !== undefined) t.assignedTo = String(b.assignedTo);
      if (b.internal) {
        // internal notes are NEVER returned to the provider
        t.internalNotes = t.internalNotes || [];
        t.internalNotes.push({ at: new Date().toISOString(), byName: who.admin.name, text: String(b.message || '').slice(0, 2000) });
        audit(who, 'support.internal_note', t.id, 'ok', t.subject.slice(0, 80));
      } else if (String(b.message || '').trim()) {
        t.messages = t.messages || [];
        t.messages.push({ id: 'M' + (t.messages.length + 1), by: 'admin', byName: who.admin.name, at: new Date().toISOString(), text: String(b.message).slice(0, 2000) });
        t.sellerUnread = true; t.adminUnread = false;
        if (t.status === 'open') t.status = 'waiting_for_provider';
        audit(who, 'support.replied', t.id, 'ok', t.subject.slice(0, 80));
      }
      if (b.action === 'resolve') t.status = 'resolved';
      if (b.action === 'close') t.status = 'closed';
      if (b.action === 'reopen') t.status = 'waiting_for_admin';
      if (b.action === 'escalate') { t.priority = 'high'; t.escalated = true; }
      t.updatedAt = new Date().toISOString();
      if (b.markSeen !== false) t.adminUnread = false;
      saveDb();
      return json(res, 200, { ok: true, status: t.status });
    }

    // ------------------------------------------------ audit trail
    if (route === '/api/admin/audit') {
      if (!who) return json(res, 401, { error: 'Session expired — please log in again' });
      if (who.role !== 'admin') return json(res, 403, { error: 'Administrators only' });
      const denied = requirePerm(who.admin, 'audit.view');
      if (denied) return json(res, 403, { error: denied });
      const limit = Math.min(500, Number(url.searchParams.get('limit') || 100));
      const rows = [...db.audit].reverse().slice(0, limit);
      return json(res, 200, { audit: rows, total: db.audit.length });
    }
    return json(res, 404, { error: 'No route' });
  }

  // ---- dev-only demo session (screenshots/automation). NEVER enabled in production.
  if (route === '/demo/session' && process.env.PAKKABILL_DEMO_SESSION === '1') {
    const userId = url.searchParams.get('user') || 'SELL001';
    const seller = db.sellers.find((s) => s.userId === userId);
    const admin = db.admins.find((a) => a.userId === userId);
    const target = seller || admin;
    if (!target) { res.writeHead(404); return res.end('unknown demo user'); }
    const sid = crypto.randomBytes(16).toString('hex');
    db.sessions[sid] = seller
      ? { role: 'seller', sellerId: seller.id, userId: seller.id }
      : { role: 'admin', userId: admin.id };
    saveDb();
    res.writeHead(302, {
      'Set-Cookie': `pb_sid=${sid}; Path=/; HttpOnly; SameSite=Lax`,
      Location: (seller ? '/provider.html' : '/admin.html') + (url.searchParams.get('next') ? '#' + String(url.searchParams.get('next')).replace(/[^a-z-]/g, '') : ''),
    });
    return res.end();
  }

  // ---- public direct-PDF share link (mobile/WhatsApp/Telegram share).
  // Capability security: only the unguessable 128-bit verification id opens
  // its own single document. No listing, no search, no cross-document access.
  if (/^\/shared\/[a-f0-9]{32}(\.pdf)?$/.test(route)) {
    if (req.method !== 'GET') { res.writeHead(405, { Allow: 'GET' }); return res.end('Method Not Allowed'); }
    const vid = route.split('/')[2].replace('.pdf', '');
    const rec = [...db.payments, ...(db.quotations || [])].find((r) => r.verifyId === vid);
    if (!rec) { res.writeHead(404); return res.end('Not found'); }
    const seller = db.sellers.find((x) => x.id === rec.sellerId);
    const useV1 = false;
    let result;
    try {
      result = ensureDocumentPdf2(db, rec, seller, {
        baseUrl: BASE_URL, docsDir: DOCS_DIR, uploadsDir: UPLOADS_DIR, logoPath: LOGO_FILE, saveDb,
      });
    } catch (e) { res.writeHead(500); return res.end('Document error'); }
    res.writeHead(200, {
      'Content-Type': 'application/pdf',
      'Content-Disposition': 'inline; filename="PakkaBill-' + String(rec.docNo).replace(/[^A-Za-z0-9._-]+/g, '_') + '.pdf"',
      'Content-Length': result.bytes.length,
      'Cache-Control': 'private, max-age=300',
      'X-Robots-Tag': 'noindex',
      'X-Content-Type-Options': 'nosniff',
    });
    return res.end(result.bytes);
  }

  // ---- public document verification (read-only, privacy-filtered)
  if (route.startsWith('/verify/')) {
    if (req.method !== 'GET') { res.writeHead(405, { Allow: 'GET' }); return res.end('Method Not Allowed'); }
    const vid = route.slice('/verify/'.length).trim();
    const rec = [...db.payments, ...db.quotations].find((r) => r.verifyId === vid);
    const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
    const page = (body, code = 200) => {
      res.writeHead(code, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' });
      res.end(`<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>PakkaBill — Document verification</title>
<link rel="icon" href="/assets/logo.png"><link rel="stylesheet" href="/styles.css"></head>
<body><div class="wrap" style="max-width:560px"><div class="card" style="margin-top:40px;text-align:center">
<img src="/assets/logo.png" alt="PakkaBill" style="width:170px"><h2 style="margin-top:14px">Document verification</h2>
${body}
<div class="muted" style="margin-top:22px">This page is read-only. It confirms document authenticity and
never shows PAN, customer details, phone numbers or internal identifiers.<br>PakkaBill — Har Payment Ka Pakka Bill.</div>
</div></div></body></html>`);
    };
    if (!rec) return page('<div class="badge no">Document not found</div><p class="muted">This verification ID does not match any PakkaBill document.</p>', 404);
    const intact = rec.integrity === integrityHash(rec);
    const seller = db.sellers.find((s) => s.id === rec.sellerId);
    const isQuote = (rec.id || '').startsWith('Q');
    const docStatus = statusOf(rec);
    const statusBadge = { valid: 'ok', cancelled: 'no', superseded: 'wait', invalid: 'no' }[docStatus] || 'ok';
    const amount = isQuote && !(Number(rec.advanceReceived) > 0)
      ? '₹' + Number(rec.total).toLocaleString('en-IN') + ' (estimate)'
      : '₹' + Number(rec.advanceReceived ?? rec.total).toLocaleString('en-IN');
    return page(`
<div class="badge ${intact ? 'ok' : 'no'}">${intact ? '✓ Genuine PakkaBill document — record intact' : '⚠ Record mismatch — contact the service provider'}</div>
<div class="badge ${statusBadge}" style="margin-top:8px">Document status: ${esc(docStatus.toUpperCase())}${rec.supersededBy ? ' — superseded by ' + esc(rec.supersededBy) : ''}</div>
<table style="margin-top:18px;text-align:left">
<tr><td class="muted">Document number</td><td><b>${esc(rec.docNo)}</b></td></tr>
<tr><td class="muted">Service provider</td><td><b>${esc(seller ? seller.brandName : '—')}</b></td></tr>
<tr><td class="muted">Date</td><td>${esc(String(rec.createdAt || rec.paidAt || '').slice(0, 10))}</td></tr>
<tr><td class="muted">Amount</td><td>${esc(amount)}</td></tr>
<tr><td class="muted">Payment status</td><td><b>${esc(paymentStatusText2(rec))}</b></td></tr>
</table>`);
  }

  // ---- static
  let filePath = safeJoin(PUB, route === '/' ? '/index.html' : route);
  if (!filePath) { res.writeHead(403); return res.end('Forbidden'); }
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(PUB, '404.html');
    if (!fs.existsSync(filePath)) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(404);
  }
  res.setHeader('Content-Type', MIME[path.extname(filePath)] || 'application/octet-stream');
  fs.createReadStream(filePath).pipe(res);
});

const shutdown = (sig) => {
  console.log(sig + ' — saving data and stopping…');
  try { saveDb(); } catch { /* already saved */ }
  process.exit(0);
};
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('uncaughtException', (e) => {
  console.error('[fatal]', e);
  try { saveDb(); } catch { /* best effort */ }
  process.exit(1);
});
process.on('unhandledRejection', (e) => console.error('[unhandled]', e));

const HOST = process.env.PAKKABILL_HOST || '127.0.0.1';
server.listen(PORT, HOST, () => {
  console.log('PAKKABILL_URL=' + BASE_URL + '/');
  console.log('Mode: ' + PUBLIC_URL.mode + ' | QR/verification links: ' + BASE_URL);
  console.log(HOST === '127.0.0.1' ? 'Local only (127.0.0.1). Ctrl+C to stop.' : 'Listening on ' + HOST + ':' + PORT);
});
