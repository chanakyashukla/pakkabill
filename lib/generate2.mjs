/**
 * PakkaBill — DT-01 Revision: generation orchestration v2.
 *
 * Builds documents from an authorised transaction snapshot (the stored record),
 * with controlled versioning and explicit document statuses:
 *   valid · cancelled · superseded · invalid
 * A corrected document never makes the original verification record disappear:
 * files are preserved, statuses are recorded with history, and the verification
 * page reports the status honestly.
 *
 * The v0.1 orchestration (lib/generate.mjs) is preserved for rollback.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { encodeQr } from './qr.mjs';
import { decodePng, downscale } from './png.mjs';
import { buildModel2, renderDocument2, normaliseDocType } from './documents2.mjs';
import { integrityHash, makeVerifyId } from './generate.mjs';
import { resolvePublicUrl } from './config.mjs';

let logoCache = null;
export function loadLogo(logoPath) {
  if (!logoCache) logoCache = downscale(decodePng(new Uint8Array(fs.readFileSync(logoPath))), 256);
  return logoCache;
}

// per-provider bill logos (service provider's own mark on their own bill)
const sellerLogoCache = new Map();
export function loadSellerLogo(file) {
  if (!file) return null;
  try {
    const st = fs.statSync(file);
    // mtime in the key: re-uploads overwrite the same path, so a plain path
    // key would keep serving the OLD logo until restart
    const key = file + '@' + st.mtimeMs;
    if (!sellerLogoCache.has(key)) {
      sellerLogoCache.set(key, downscale(decodePng(new Uint8Array(fs.readFileSync(file))), 256));
    }
    return sellerLogoCache.get(key);
  } catch { return null; }
}

export function statusOf(record) {
  return record.docStatus || 'valid';
}

/** Quotation/estimate records carry no docType; infer from id namespace. */
function docTypeOf(record) {
  return record.docType || (String(record.id || '').startsWith('Q') ? 'quotation' : 'bill');
}

export function paymentStatusText2(record) {
  const type = normaliseDocType(docTypeOf(record));
  if (type === 'quotation') return 'ESTIMATE — NOT PAID';
  const total = Number(record.total) || 0;
  const received = Number(record.advanceReceived ?? record.total ?? 0);
  if (received <= 0) return 'NOT PAID';
  if (record.advanceReceived != null && Math.round(received * 100) !== Math.round(total * 100)) {
    return `ADVANCE RECEIVED — ₹${received} of ₹${total}`;
  }
  return 'PAID';
}

/**
 * Generate (or re-serve) the PDF for a record. Idempotent: repeated requests
 * re-serve the stored file. `regenerate` creates a NEW VERSION — the original
 * file is preserved and the financial values come from the same snapshot.
 */
export function ensureDocumentPdf2(db, record, seller, opts) {
  const cfg = resolvePublicUrl(opts.env || process.env);
  if (!record.verifyId) {
    record.verifyId = makeVerifyId();
    record.docs = record.docs || [];
    record.docStatus = record.docStatus || 'valid';
    record.statusHistory = record.statusHistory || [{ status: 'valid', at: new Date().toISOString(), by: 'system', reason: 'document record created' }];
    record.integrity = integrityHash(record);
  }
  record.docs = record.docs || [];

  if (!opts.regenerate && record.docs.length) {
    const entry = record.docs[record.docs.length - 1];
    return { bytes: fs.readFileSync(path.join(opts.docsDir, entry.file)), entry, created: false };
  }

  const qrUrl = cfg.verifyUrl(record.verifyId);
  const model = buildModel2(docTypeOf(record), record, seller, {
    verifyId: record.verifyId, qrUrl,
  });
  const qr = encodeQr(qrUrl, { ecl: 'M' });
  const logo = opts.logoPath ? loadLogo(opts.logoPath) : null;
  const sellerLogo = seller.logoFile ? loadSellerLogo(path.join(opts.uploadsDir || '.', path.basename(seller.logoFile))) : null;
  const bytes = renderDocument2(model, { logo, sellerLogo, qr });

  const version = record.docs.length + 1;
  const file = 'PakkaBill-' + record.docNo + '-v' + version + '.pdf';
  if (!fs.existsSync(opts.docsDir)) fs.mkdirSync(opts.docsDir, { recursive: true });
  fs.writeFileSync(path.join(opts.docsDir, file), bytes);

  const entry = {
    v: version,
    file,
    sha256: crypto.createHash('sha256').update(bytes).digest('hex'),
    generatedAt: new Date().toISOString(),
    engine: 'DT-01-R',
    docType: normaliseDocType(record.docType),
    qrUrl,
  };
  record.docs.push(entry);
  if (opts.saveDb) opts.saveDb();
  return { bytes, entry, created: true };
}

/**
 * Cancel a document. The file and record are preserved; the status flips to
 * `cancelled` with an auditable reason. Verification then reports CANCELLED.
 */
export function cancelDocument(record, { reason, by }) {
  record.docStatus = 'cancelled';
  record.statusHistory = record.statusHistory || [];
  record.statusHistory.push({ status: 'cancelled', at: new Date().toISOString(), by: by || 'system', reason: String(reason || '') });
  return record;
}

/**
 * Mark a document superseded by a corrected one. The original remains
 * verifiable (status SUPERSEDED + replacement reference).
 */
export function supersedeDocument(record, replacement, { reason, by }) {
  record.docStatus = 'superseded';
  record.supersededBy = replacement.docNo;
  record.statusHistory = record.statusHistory || [];
  record.statusHistory.push({
    status: 'superseded', at: new Date().toISOString(), by: by || 'system',
    reason: String(reason || ''), supersededBy: replacement.docNo,
  });
  return record;
}
