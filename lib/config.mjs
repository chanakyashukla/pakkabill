/**
 * PakkaBill — DT-01 Revision: public URL configuration (phase 5).
 *
 * Documents carry verification links built from PUBLIC_APP_URL. In production
 * the URL must be HTTPS and must not point at localhost or private networks.
 * In development an explicitly configured base URL is used and clearly marked
 * as development.
 */
const PRIVATE_HOST = /^(localhost|127\.|0\.0\.0\.0|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[?::1)/i;

export function resolvePublicUrl(env = process.env) {
  const mode = (env.PAKKABILL_ENV || 'development').toLowerCase();
  const raw = env.PUBLIC_APP_URL || env.PAKKABILL_BASE_URL || 'http://localhost:8100';
  const trimmed = String(raw).replace(/\/+$/, '');
  let url;
  try { url = new URL(trimmed); } catch { throw new Error('PUBLIC_APP_URL is not a valid URL: ' + trimmed); }

  if (mode === 'production') {
    if (url.protocol !== 'https:') throw new Error('PUBLIC_APP_URL must use HTTPS in production');
    if (PRIVATE_HOST.test(url.hostname)) throw new Error('PUBLIC_APP_URL must not point at localhost/private hosts in production');
  }
  return {
    mode,
    baseUrl: trimmed,
    isProduction: mode === 'production',
    verifyUrl(vid) { return trimmed + '/verify/' + vid; },
  };
}
