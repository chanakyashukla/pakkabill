/**
 * PakkaBill — DT-01 document generation orchestration.
 *
 * Responsibilities:
 *  - map stored records to document kinds (bill / receipt / quotation)
 *  - build the QR payload (secure, unpredictable verification id)
 *  - render once, store the PDF, keep the document-to-transaction relationship
 *  - idempotent generation: repeated requests re-serve the stored file
 *  - regeneration creates a NEW VERSION; the original file is never overwritten
 *  - integrity hash over the transaction record; regeneration must reproduce the
 *    original financial details or the mismatch is detectable
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { encodeQr } from './qr.mjs';
import { decodePng, downscale } from './png.mjs';
import { buildModel, renderDocument } from './documents.mjs';

let logoCache = null;

export function loadLogo(logoPath) {
  if (!logoCache) {
    const png = decodePng(new Uint8Array(fs.readFileSync(logoPath)));
    logoCache = downscale(png, 256);
  }
  return logoCache;
}

export function makeVerifyId() {
  return crypto.randomBytes(16).toString('hex'); // 128-bit, unguessable
}

/**
 * Canonical JSON of the FINANCIAL CORE for integrity hashing.
 * Bookkeeping fields (document versions, status, history, review metadata)
 * legitimately change over time and are deliberately excluded: the integrity
 * hash guards the money facts, not the workflow state.
 */
const FINANCIAL_CORE = [
  'id', 'docNo', 'sellerId', 'docType', 'customer', 'items', 'total',
  'discount', 'adjustment', 'feePct', 'fee', 'advanceReceived',
  'paymentMode', 'paymentRef', 'paymentBasis', 'quotationDocNo',
  'paidAt', 'createdAt', 'location',
];
export function canonicalRecord(record) {
  const core = {};
  for (const k of FINANCIAL_CORE) {
    if (record[k] !== undefined) core[k] = record[k];
  }
  return JSON.stringify(core);
}

export function integrityHash(record) {
  return crypto.createHash('sha256').update(canonicalRecord(record)).digest('hex');
}

export function kindFor(record, isQuotationRecord) {
  if (isQuotationRecord || record.docType === 'quotation') return 'quotation';
  return record.docType === 'receipt' ? 'receipt' : 'bill';
}

export function paymentStatusText(record, isQuotationRecord) {
  if (isQuotationRecord && !(Number(record.advanceReceived) > 0)) return 'ESTIMATE — NOT PAID';
  const total = Number(record.total) || 0;
  const received = Number(record.advanceReceived ?? record.total ?? 0);
  if (received <= 0) return 'NOT PAID';
  if (record.advanceReceived != null && received < total) {
    return `PART PAYMENT RECEIVED — ₹${received} of ₹${total}`;
  }
  return 'PAID';
}

/**
 * Generate (or re-serve) the PDF for a record.
 *
 * @param {object} db        in-memory database (records mutated in place)
 * @param {object} record    payment or quotation record
 * @param {object} seller    provider profile
 * @param {object} opts      { baseUrl, docsDir, logoPath, regenerate, saveDb }
 * @returns {{bytes: Buffer, entry: object, created: boolean}}
 */
export function ensureDocumentPdf(db, record, seller, opts) {
  const isQuotationRecord = !record.docType || (record.id || '').startsWith('Q');
  if (!record.verifyId) {
    record.verifyId = makeVerifyId();
    record.docs = record.docs || [];
    record.integrity = integrityHash(record); // legacy records snapshotted here
  }
  record.docs = record.docs || [];

  if (!opts.regenerate && record.docs.length) {
    const entry = record.docs[record.docs.length - 1];
    const file = path.join(opts.docsDir, entry.file);
    return { bytes: fs.readFileSync(file), entry, created: false };
  }

  const kind = kindFor(record, isQuotationRecord);
  const qrUrl = opts.baseUrl + '/verify/' + record.verifyId;
  const model = buildModel(kind, record, seller, { verifyId: record.verifyId, qrUrl });
  const qr = encodeQr(qrUrl, { ecl: 'M' });
  const logo = opts.logoPath ? loadLogo(opts.logoPath) : null;
  const bytes = renderDocument(model, { logo, qr });

  const version = record.docs.length + 1;
  const file = 'PakkaBill-' + record.docNo + '-v' + version + '.pdf';
  if (!fs.existsSync(opts.docsDir)) fs.mkdirSync(opts.docsDir, { recursive: true });
  fs.writeFileSync(path.join(opts.docsDir, file), bytes);

  const entry = {
    v: version,
    file,
    sha256: crypto.createHash('sha256').update(bytes).digest('hex'),
    generatedAt: new Date().toISOString(),
    engine: 'DT-01',
    kind,
    unicodeLimited: !!bytes.unicodeLimited,
  };
  record.docs.push(entry);
  if (opts.saveDb) opts.saveDb();
  return { bytes, entry, created: true };
}
