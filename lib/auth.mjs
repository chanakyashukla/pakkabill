/**
 * PakkaBill — credential and session security (release-audit hardening).
 *
 * - scrypt password hashing (per-credential random salt) — no plaintext PINs
 *   are ever stored.
 * - Login rate limiting with progressive lockout.
 * - Session records with expiry and revocation.
 *
 * Nothing here ever logs or returns a credential.
 */
import crypto from 'node:crypto';

const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 32 };

/** Hash a PIN/credential. Format: scrypt$N$saltB64$hashB64 */
export function hashPin(pin) {
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(String(pin), salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p });
  return `scrypt$${SCRYPT.N}$${salt.toString('base64')}$${key.toString('base64')}`;
}

export function verifyPin(pin, stored) {
  try {
    const [algo, n, saltB64, hashB64] = String(stored).split('$');
    if (algo !== 'scrypt') return false;
    const salt = Buffer.from(saltB64, 'base64');
    const expected = Buffer.from(hashB64, 'base64');
    const actual = crypto.scryptSync(String(pin), salt, expected.length, { N: Number(n), r: SCRYPT.r, p: SCRYPT.p });
    return crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

/** True when the stored value is a properly hashed credential. */
export function isHashed(stored) {
  return typeof stored === 'string' && stored.startsWith('scrypt$');
}

// ------------------------------------------------------------ rate limiting
const attempts = new Map(); // key -> { fails, lockedUntil }
const MAX_FAILS = Number(process.env.PAKKABILL_MAX_FAILS || 8);
const LOCK_MIN = Number(process.env.PAKKABILL_LOCK_MIN || 10);

export function lockStatus(key) {
  const e = attempts.get(key);
  if (e?.lockedUntil && e.lockedUntil > Date.now()) {
    return { locked: true, minutesLeft: Math.ceil((e.lockedUntil - Date.now()) / 60000) };
  }
  return { locked: false };
}

export function recordFailure(key) {
  const e = attempts.get(key) || { fails: 0, lockedUntil: 0 };
  e.fails += 1;
  if (e.fails >= MAX_FAILS) {
    e.lockedUntil = Date.now() + LOCK_MIN * 60000;
    e.fails = 0; // lockout window resets the counter
  }
  attempts.set(key, e);
  return lockStatus(key);
}

export function recordSuccess(key) {
  attempts.delete(key);
}

// ------------------------------------------------------------ sessions
export function newSession(db, payload, hours = Number(process.env.PAKKABILL_SESSION_HOURS || 12)) {
  const sid = crypto.randomBytes(24).toString('hex');
  db.sessions[sid] = {
    ...payload,
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + hours * 3600000).toISOString(),
    revoked: false,
  };
  return sid;
}

export function revokeSession(db, sid) {
  if (db.sessions[sid]) db.sessions[sid].revoked = true;
}

/** Revoke every session belonging to a provider or admin id. */
export function revokeAllSessions(db, actorType, id) {
  let n = 0;
  for (const [sid, s] of Object.entries(db.sessions)) {
    const match = actorType === 'seller' ? s.sellerId === id : s.userId === id;
    if (match && !s.revoked) { s.revoked = true; n++; }
  }
  return n;
}

export function sessionValid(db, sid) {
  const s = sid && db.sessions[sid];
  if (!s || s.revoked) return null;
  if (new Date(s.expiresAt).getTime() < Date.now()) return null;
  return s;
}
