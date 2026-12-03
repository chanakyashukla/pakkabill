/**
 * PakkaBill — DT-01 Revision: document templates + content-driven renderer.
 *
 * Reusable template architecture over engine v2 (lib/pdf2.mjs):
 *   sales_bill · payment_receipt · advance_payment_receipt · quotation · tax_invoice
 *
 * Layout is content-driven: every block flows after the previous one. There is
 * no fixed vertical positioning — a one-item bill is compact and complete; a
 * many-item bill paginates naturally with repeated table headers.
 *
 * Privacy & legal rules enforced here:
 *   - PAN is masked on customer-facing documents (full PAN stays in the service provider
 *     profile). PAN is never described as proof of identity.
 *   - No internal notes on documents (e.g. what data is not collected).
 *   - Transaction location shows readable locality + PIN only; raw GPS
 *     coordinates are never printed and GPS alone is not treated as proof.
 *   - The platform fee never appears on the document and is never presented as
 *     a statutory tax. Fee lives in the internal ledger.
 *   - All tax/legal wording comes from the versioned register (lib/legal.mjs).
 *   - Provider's brand is the dominant identity; PakkaBill is labelled as the
 *     documentation platform, never as the service provider.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PdfCanvas2, PAGE_W, PAGE_H, hexRgb } from './pdf2.mjs';
import { loadFont } from './ttf.mjs';
import { wordingFor } from './legal.mjs';
import { money, inWords } from './documents.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FONT_PATH = process.env.PAKKABILL_FONT || path.join(HERE, '..', 'assets', 'fonts', 'Gotu-Regular.ttf');

const MARGIN = 46;
const RIGHT = PAGE_W - MARGIN;
const CONTENT_W = RIGHT - MARGIN;
const FOOTER_LIMIT = MARGIN + 74; // content may not enter the footer band

export const BRAND = {
  navy: hexRgb('#12336b'),
  navyDark: hexRgb('#0e2a5c'),
  orange: hexRgb('#f4560f'),
  green: hexRgb('#2fa84f'),
  ink: hexRgb('#14231b'),
  muted: hexRgb('#5c6f65'),
  line: hexRgb('#d9e4dd'),
  zebra: hexRgb('#f5f7fb'),
  white: '1 1 1',
};

// --------------------------------------------------------------- fonts
let fontCache = null;
export function docFont() {
  if (!fontCache) fontCache = loadFont(FONT_PATH);
  return fontCache;
}

// --------------------------------------------------------------- helpers
export function maskPan(pan) {
  const p = String(pan || '').toUpperCase();
  if (p.length < 8) return p ? '••••' : '—';
  return p.slice(0, 3) + '•'.repeat(Math.max(3, p.length - 5)) + p.slice(-2);
}

const TYPE_META = {
  sales_bill: { title: 'SERVICE BILL', paid: true },
  payment_receipt: { title: 'PAYMENT RECEIPT', paid: true },
  advance_payment_receipt: { title: 'ADVANCE PAYMENT RECEIPT', paid: true },
  quotation: { title: 'QUOTATION / ESTIMATE', paid: false },
  tax_invoice: { title: 'TAX INVOICE', paid: true },
};

const LEGACY_TYPES = {
  bill: 'sales_bill', invoice: 'sales_bill', receipt: 'payment_receipt',
  advance: 'advance_payment_receipt', quotation: 'quotation',
};

export function normaliseDocType(docType) {
  return TYPE_META[docType] ? docType : (LEGACY_TYPES[docType] || 'sales_bill');
}

function fmtWhen(s) {
  if (!s) return '—';
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? String(s)
    : d.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
}

/** Sale/service location: readable locality + PIN only. Coordinates never. */
export function locationText(loc) {
  if (!loc) return null;
  const label = String(loc.label || '').replace(/-?\s*\d{1,3}\.\d+\s*,\s*-?\s*\d{1,3}\.\d+/g, '').trim();
  const pin = loc.pin ? 'PIN ' + loc.pin : '';
  const parts = [label, pin].filter(Boolean);
  return parts.length ? parts.join(' — ') : null;
}

/**
 * Build the neutral document model (single source for every template).
 * Financial values come from the stored record snapshot — never recomputed
 * from anything else.
 */
export function buildModel2(docType, record, seller, opts = {}) {
  const type = normaliseDocType(docType);
  const meta = TYPE_META[type];

  if (type === 'tax_invoice') {
    const gst = seller.gst || {};
    if (gst.status !== 'registered' || !gst.gstin) {
      throw new Error('Tax Invoice requires the service provider’s verified GST configuration (GSTIN).');
    }
  }

  const items = (record.items || []).map((it) => {
    const qty = Number(it.qty || 0);
    const rate = Number(it.rate || 0);
    const gross = Math.round(qty * rate * 100) / 100;
    const discountPct = Math.min(100, Math.max(0, Number(it.discountPct || 0)));
    const discount = Math.round(gross * discountPct) / 100;
    return {
      desc: String(it.desc || ''), qty, rate, discountPct,
      discount, amount: Math.round((gross - discount) * 100) / 100,
    };
  });

  // ONE discount concept in the summary: line discounts (legacy) + the
  // bill-level discount (amount ↔ percentage), always shown as a single entry.
  const subtotal = round2(items.reduce((s, i) => s + i.qty * i.rate, 0));
  const lineDiscount = round2(items.reduce((s, i) => s + i.discount, 0));
  const billDiscount = record.discount ? round2(Math.max(0, Number(record.discount.amount) || 0)) : 0;
  const discountTotal = round2(lineDiscount + billDiscount);
  const discountPct = subtotal > 0 ? Math.round((discountTotal / subtotal) * 10000) / 100 : 0;
  const adjustment = record.adjustment ? { label: String(record.adjustment.label || 'Adjustment'), amount: round2(record.adjustment.amount) } : null;
  const total = round2(subtotal - discountTotal + (adjustment ? adjustment.amount : 0));

  const isEstimate = type === 'quotation';
  const received = isEstimate ? 0 : round2(record.advanceReceived ?? record.total ?? total);
  const isPartial = !isEstimate && record.advanceReceived != null && round2(record.advanceReceived) !== round2(record.total ?? total);

  const status = record.docStatus || 'valid';
  const statusLabel = { valid: 'VALID', cancelled: 'CANCELLED', superseded: 'SUPERSEDED', invalid: 'INVALID' }[status] || 'VALID';

  return {
    type, typeLabel: meta.title,
    stamp: !isEstimate && received > 0 ? (isPartial ? 'ADVANCE RECEIVED' : 'PAID') : (isEstimate ? null : null),
    status, statusLabel,
    docNo: record.docNo,
    version: (record.docs?.length || 0) + (opts.version || 1),
    dateText: fmtWhen(record.createdAt || record.paidAt),
    seller: {
      brandName: seller.brandName,
      enterpriseName: seller.enterpriseName || '',
      ownerName: seller.ownerName || '',
      panMasked: type === 'tax_invoice' ? String(seller.pan || '') : maskPan(seller.pan),
      gstin: type === 'tax_invoice' ? String((seller.gst || {}).gstin || '') : '',
      phone: seller.phone || '',
      address: (seller.location?.label || seller.address || ''),
      pin: seller.location?.pin || '',
    },
    customer: {
      name: record.customer?.name || '',
      phone: record.customer?.phone || '',
      email: record.customer?.email || '',
      address: record.customer?.address || '',
    },
    saleLocation: locationText(record.location),
    items,
    totals: {
      subtotal, discountTotal, discountPct, adjustment, total, received,
      balance: isPartial ? round2(total - received) : 0,
      isPartial, isEstimate,
    },
    amountInWords: inWords(isEstimate ? total : received),
    payment: isEstimate ? null : {
      method: record.paymentMode || '—',
      ref: record.paymentRef || '',
      receivedAt: fmtWhen(record.paidAt),
      basis: record.paymentBasis === 'gateway_verified' ? 'gateway_verified' : 'seller_confirmed',
    },
    quoteLink: record.quotationDocNo ? String(record.quotationDocNo) : '',
    validityDays: record.validityDays || null,
    note: record.note || '',
    legal: wordingFor(type).map((w) => w.text),
    verifyId: opts.verifyId || record.verifyId || '',
    qrUrl: opts.qrUrl || '',
  };
}

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

// ------------------------------------------------------------- renderer
/**
 * Render a document model to PDF bytes (content-driven flow).
 * @returns {Buffer & { missingGlyphs?: boolean }}
 */
export function renderDocument2(model, assets = {}) {
  const font = docFont();
  let c;
  const state = { y: 0, page: 1 };
  // fresh canvas per pass — pass 1 measures, pass 2 (optionally) lays out
  const initCanvas = () => {
    c = new PdfCanvas2();
    c.addFont('F1', font);
    c.title = model.docNo + ' — ' + model.seller.brandName;
    c.author = model.seller.brandName;
    state.y = 0;
    state.page = 1;
  };
  initCanvas();

  // ---------- reusable text helpers bound to the flow cursor
  const line = (str, opts = {}) => {
    const size = opts.size || 8.5;
    const lh = opts.lh || size * 1.35;
    if (state.y - lh < FOOTER_LIMIT) newContentPage();
    state.y -= lh;
    c.text(str, opts.x ?? MARGIN, state.y, {
      size, font: opts.font || 'F1', color: opts.color || BRAND.ink, align: opts.align,
    });
    return state.y;
  };
  const space = (h) => { state.y -= h; };
  const ensure = (h) => { if (state.y - h < FOOTER_LIMIT) newContentPage(); };
  const rule = (color = BRAND.line, width = 0.8, x1 = MARGIN, x2 = RIGHT) => {
    ensure(6);
    state.y -= 6;
    c.line(x1, state.y, x2, state.y, color, width);
  };

  const drawHeader = (continued) => {
    state.y = PAGE_H - MARGIN;
    const mark = assets.sellerLogo || assets.logo;
    if (mark) {
      c.registerImage('Logo', mark);
      c.drawImage('Logo', RIGHT - 44, state.y - 44, 44, 44);
    }
    // provider identity — dominant. Constrained to the left band so long names
    // can never run under the logo or the document column (release gate:
    // tests/layout-overlap.test.mjs).
    const leftW = 323;
    const fitLine = (str, size, maxW) => {
      if (c.textWidth(str, size, 'F1') <= maxW) return str;
      let s = str;
      while (s.length > 1 && c.textWidth(s + '…', size, 'F1') > maxW) s = s.slice(0, -1);
      return s + '…';
    };
    const brandLines = wrap(c, model.seller.brandName, 19, leftW);
    const shown = brandLines.slice(0, 2);
    if (brandLines.length > 2) shown[1] = fitLine(shown[1], 19, leftW);
    for (const ln of shown) {
      state.y -= ln === shown[0] ? 18 : 22;
      c.text(ln, MARGIN, state.y, { size: 19, font: 'F1', color: BRAND.navyDark });
    }
    state.y -= 13;
    if (model.seller.enterpriseName) {
      c.text(fitLine(model.seller.enterpriseName, 9, leftW), MARGIN, state.y, { size: 9, color: BRAND.muted });
      state.y -= 11;
    }
    const contact = [
      model.seller.ownerName ? 'Owner: ' + model.seller.ownerName : '',
      model.seller.phone ? 'Phone: ' + model.seller.phone : '',
      model.seller.gstin ? 'GSTIN: ' + model.seller.gstin : 'PAN: ' + model.seller.panMasked,
    ].filter(Boolean).join('   ·   ');
    c.text(fitLine(contact, 8, leftW), MARGIN, state.y, { size: 8, color: BRAND.muted });
    state.y -= 10.5;
    if (model.seller.address) {
      c.text(fitLine(model.seller.address + (model.seller.pin ? ' — PIN ' + model.seller.pin : ''), 8, leftW),
        MARGIN, state.y, { size: 8, color: BRAND.muted });
      state.y -= 10.5;
    }

    // document identity — right column, kept clear of the logo block
    const docRight = RIGHT - 56; // logo occupies RIGHT-44..RIGHT; leave 12pt gutter
    const yTop = PAGE_H - MARGIN - 16;
    c.text(model.typeLabel + (continued ? ' (CONTINUED)' : ''), docRight, yTop, { size: 11.5, color: BRAND.orange, align: 'right' });
    c.text('No. ' + model.docNo, docRight, yTop - 12, { size: 8.5, color: BRAND.ink, align: 'right' });
    c.text(model.dateText, docRight, yTop - 22.5, { size: 8, color: BRAND.muted, align: 'right' });
    c.text('Status: ' + model.statusLabel + '  ·  v' + model.version, docRight, yTop - 33, { size: 7.5, color: BRAND.muted, align: 'right' });

    // payment status chip — sits clear of the status line above it
    let chipBottom = 0;
    if (model.stamp) {
      const label = model.stamp;
      const w = c.textWidth(label, 10.5, 'F1') + 16;
      chipBottom = yTop - 58;
      c.rect(docRight - w, chipBottom, w, 18, BRAND.white);
      c.line(docRight - w, chipBottom, docRight, chipBottom, BRAND.green, 1.1);
      c.line(docRight - w, chipBottom + 18, docRight, chipBottom + 18, BRAND.green, 1.1);
      c.text(label, docRight - w / 2, chipBottom + 5, { size: 10.5, color: BRAND.green, align: 'center' });
    }

    // brand rules + platform strip — always below BOTH the left column
    // flow and the payment chip, so a rule can never cross the chip or
    // any header text (release gate: tests/layout-overlap.test.mjs)
    if (chipBottom && state.y > chipBottom - 4) state.y = chipBottom - 4;
    state.y -= 4;
    rule(BRAND.navy, 2.2);
    rule(BRAND.orange, 1.2, MARGIN, MARGIN + CONTENT_W * 0.3);
    state.y -= 8;
    if (continued) {
      c.text(model.typeLabel + ' ' + model.docNo + ' — continued', MARGIN, state.y - 2, { size: 8, color: BRAND.muted });
      state.y -= 12;
    }
  };

  const drawParties = () => {
    const colX = MARGIN + CONTENT_W / 2 + 8;
    const leftW = colX - 12 - MARGIN;
    const rightW = RIGHT - colX;
    // values are wrapped to their own column so long names can never cross over
    const build = (values) => values.flatMap((v, i) =>
      wrap(c, v, 8.5, (i === 0 ? leftW : leftW) - 0).map((t, j) => ({ t, strong: i === 0 && j === 0 })));
    const left = build([
      model.seller.brandName,
      model.seller.enterpriseName,
      model.seller.ownerName ? 'Owner: ' + model.seller.ownerName : '',
      'PAN: ' + model.seller.panMasked + (model.seller.gstin ? '   ·   GSTIN: ' + model.seller.gstin : ''),
    ].filter(Boolean));
    const rightVals = [model.customer.name, 'Phone: ' + model.customer.phone];
    if (model.customer.email) rightVals.push('Email: ' + model.customer.email);
    if (model.customer.address) rightVals.push(model.customer.address);
    const right = rightVals.flatMap((v, i) =>
      wrap(c, v, 8.5, rightW).map((t, j) => ({ t, strong: i === 0 && j === 0 })));

    const rows = Math.max(left.length, right.length);
    ensure(rows * 11 + 24);
    const yLabel = state.y;
    c.text('SERVICE PROVIDER', MARGIN, yLabel, { size: 7, color: BRAND.muted });
    c.text('CUSTOMER', colX, yLabel, { size: 7, color: BRAND.muted });
    for (let i = 0; i < rows; i++) {
      state.y -= 11;
      if (left[i]) c.text(left[i].t, MARGIN, state.y, { size: 8.5, color: left[i].strong ? BRAND.ink : BRAND.muted });
      if (right[i]) c.text(right[i].t, colX, state.y, { size: 8.5, color: right[i].strong ? BRAND.ink : BRAND.muted });
    }
    if (model.saleLocation) {
      state.y -= 12;
      c.text('Service location (where the service was provided): ' + model.saleLocation, MARGIN, state.y, { size: 7.5, color: BRAND.muted });
    }
    rule();
    space(4);
  };

  const cols = () => {
    // Fixed right edges with reserved widths so columns can never collide.
    // No per-line discount column: discounts are a single entry in the
    // financial summary (amount ↔ percentage), per the product rule.
    const descX = MARGIN + 26;
    return [
      { label: '#', x: MARGIN + 3, w: 22, align: 'left' },
      { label: 'DESCRIPTION OF SERVICE', x: descX, w: 370 - descX, align: 'left' },
      { label: 'QTY', x: 400 - 36, w: 36, align: 'right' },
      { label: 'UNIT PRICE', x: 470 - 56, w: 56, align: 'right' },
      { label: 'AMOUNT', x: RIGHT - 3, w: 0, align: 'right' },
    ];
  };

  const drawTableHead = () => {
    ensure(30);
    state.y -= 4;
    c.rect(MARGIN, state.y - 12, CONTENT_W, 15, BRAND.navy);
    for (const col of cols()) {
      c.text(col.label, col.align === 'right' ? col.x + col.w : col.x, state.y - 7.5,
        { size: 7, color: BRAND.white, align: col.align });
    }
    state.y -= 15;
  };

  const drawItems = () => {
    drawTableHead();
    const cc = cols();
    model.items.forEach((it, i) => {
      const lines = wrap(c, it.desc || '—', 8.5, cc[1].w - 6);
      const rowH = Math.max(17, lines.length * 10.5 + 6);
      if (state.y - rowH < FOOTER_LIMIT) { newContentPage(); drawTableHead(); }
      state.y -= rowH;
      if (i % 2 === 1) c.rect(MARGIN, state.y + rowH - 14, CONTENT_W, rowH - 2, BRAND.zebra);
      const yFirst = state.y + rowH - 12;
      lines.forEach((ln, li) => c.text(ln, cc[1].x, yFirst - li * 10.5, { size: 8.5 }));
      c.text(String(i + 1), cc[0].x, yFirst, { size: 8.5, color: BRAND.muted });
      c.text(String(it.qty), cc[2].x + cc[2].w, yFirst, { size: 8.5, align: 'right' });
      c.text(money(it.rate), cc[3].x + cc[3].w, yFirst, { size: 8.5, align: 'right' });
      c.text(money(it.amount), RIGHT - 3, yFirst, { size: 8.5, align: 'right' });
    });
    rule();
  };

  const drawFinancials = () => {
    const t = model.totals;
    const blockW = 210;
    const labelX = RIGHT - blockW;
    ensure(120);
    space(10); // clear the rule above: 8.5–9.5pt ascenders need >6pt
    const discLabel = t.discountTotal
      ? 'Discount (' + (Math.round((t.discountPct || 0) * 100) / 100) + '%)' : 'Discount';
    const rows = [
      ['Subtotal', money(t.subtotal), false],
      t.discountTotal ? [discLabel, '− ' + money(t.discountTotal), false] : null,
      t.adjustment ? [t.adjustment.label, (t.adjustment.amount < 0 ? '− ' : '+ ') + money(Math.abs(t.adjustment.amount)), false] : null,
      t.isEstimate ? ['Estimated total', money(t.total), true] : ['Total', money(t.total), true],
    ].filter(Boolean);
    if (!t.isEstimate) {
      rows.push([t.isPartial ? 'Advance received' : 'Amount received (PAID)', money(t.received), true]);
      if (t.isPartial) rows.push(['Balance (not yet due)', money(t.balance), false]);
    }
    const yBefore = state.y;
    for (const [label, value, strong] of rows) {
      if (strong) c.rect(labelX - 8, state.y - 4, blockW + 8, 16, hexRgb('#eef2f9'));
      c.text(label, labelX, state.y, { size: 8.5, color: strong ? BRAND.ink : BRAND.muted });
      c.text(value, RIGHT - 3, state.y, { size: strong ? 9.5 : 8.5, align: 'right' });
      state.y -= strong ? 18 : 14;
    }
    // words block on the left, aligned to the same band
    let wy = yBefore;
    c.text('Amount in words', MARGIN, wy, { size: 7, color: BRAND.muted });
    wy -= 11;
    for (const ln of wrap(c, model.amountInWords, 9, labelX - MARGIN - 16)) {
      c.text(ln, MARGIN, wy, { size: 9 });
      wy -= 11;
    }
    state.y = Math.min(state.y, wy);
    rule();
  };

  const drawPayment = () => {
    if (!model.payment) return;
    ensure(64);
    space(9); // clear the rule above: size-7 caps reach ~5pt over the baseline
    c.text('PAYMENT DETAILS', MARGIN, state.y, { size: 7, color: BRAND.muted });
    state.y -= 12;
    const basis = model.payment.basis === 'gateway_verified'
      ? 'Verified via payment gateway reference'
      : 'Recorded and confirmed by the service provider';
    const rows = [
      ['Payment method', model.payment.method],
      ['Payment received on', model.payment.receivedAt],
      model.payment.ref ? ['Transaction reference', model.payment.ref] : null,
      ['Payment confirmation', basis],
      model.quoteLink ? ['Against estimate', model.quoteLink] : null,
    ].filter(Boolean);
    for (const [k, v] of rows) {
      c.text(k + ':', MARGIN, state.y, { size: 8, color: BRAND.muted });
      c.text(String(v), MARGIN + 120, state.y, { size: 8 });
      state.y -= 11;
    }
    rule();
  };

  const drawLegal = () => {
    space(2);
    for (const text of model.legal) {
      for (const ln of wrap(c, '• ' + text, 7.5, CONTENT_W - 118)) {
        if (state.y - 9.5 < FOOTER_LIMIT) newContentPage();
        state.y -= 9.5;
        c.text(ln, MARGIN, state.y, { size: 7.5, color: BRAND.muted });
      }
      state.y -= 1.5;
    }
    if (model.note) {
      for (const ln of wrap(c, 'Note: ' + model.note, 7.5, CONTENT_W - 118)) {
        if (state.y - 9.5 < FOOTER_LIMIT) newContentPage();
        state.y -= 9.5;
        c.text(ln, MARGIN, state.y, { size: 7.5, color: BRAND.muted });
      }
    }
  };

  const drawVerification = () => {
    const blockH = 92;
    ensure(blockH + 8);
    space(6);
    const yTop = state.y;
    if (assets.qr) {
      const msize = Math.min(1.5, 70 / assets.qr.size);
      c.drawQr(assets.qr, MARGIN + 2, yTop, msize);
    }
    const x = MARGIN + 96;
    c.text('DOCUMENT VERIFICATION', x, yTop - 8, { size: 7, color: BRAND.muted });
    c.text('Verification ID: ' + (model.verifyId || '—'), x, yTop - 19, { size: 8 });
    if (model.qrUrl) c.text(model.qrUrl, x, yTop - 29.5, { size: 7, color: BRAND.muted });
    let y = yTop - 41;
    for (const ln of wrap(c, 'Scan the QR code or open the link to confirm this document is genuine. ' +
      'The verification page shows the document number, service provider name, date, amount, payment status and ' +
      'document status (valid, cancelled, superseded or invalid).', 7.5, CONTENT_W - 110)) {
      c.text(ln, x, y, { size: 7.5, color: BRAND.muted });
      y -= 9.5;
    }
    state.y = Math.min(y, yTop - blockH);
    rule();
  };

  const drawFooterBand = (pageNo, pageCount) => {
    c.line(MARGIN, FOOTER_LIMIT - 12, RIGHT, FOOTER_LIMIT - 12, BRAND.line, 0.6);
    c.text('PakkaBill — Har Payment Ka Pakka Bill.', MARGIN, FOOTER_LIMIT - 22, { size: 7, color: BRAND.muted });
    c.text(model.docNo + '  ·  ' + model.statusLabel + '  ·  Page ' + pageNo + ' of ' + pageCount,
      RIGHT, FOOTER_LIMIT - 22, { size: 7, color: BRAND.muted, align: 'right' });
  };

  const newContentPage = () => {
    c.newPage();
    state.page += 1;
    drawHeader(true);
    if (state.y - 30 < FOOTER_LIMIT) state.y = FOOTER_LIMIT + 30;
  };

  // ---------- flow
  // Two passes: measure with tight spacing, then — if the document is a
  // single page with slack below it — re-render with the slack spread
  // evenly across the six section gaps so short bills use the whole
  // sheet instead of cramping into the top half (founder report,
  // 2026-12-02: "poora page khali hai").
  const runFlow = (gap) => {
    const gapIt = () => { if (gap > 0) { ensure(gap + 6); space(gap); } };
    drawHeader(false);
    gapIt(); drawParties();
    gapIt(); drawItems();
    gapIt(); drawFinancials();
    gapIt(); drawPayment();
    gapIt(); drawLegal();
    gapIt(); drawVerification();
  };

  initCanvas();
  runFlow(0);
  if (state.page === 1) {
    const slack = state.y - (FOOTER_LIMIT + 12);
    if (slack > 30) {
      const gap = Math.min(slack / 6, 60);
      initCanvas();
      runFlow(gap);
      if (state.page > 1) { initCanvas(); runFlow(0); } // pagination appeared: keep tight layout
    }
  }

  c.addFooters(drawFooterBand);

  const bytes = c.toBytes();
  if (c.missingGlyphs) bytes.missingGlyphs = true;
  return bytes;
}

/** Wrap using real font metrics. */
function wrap(c, str, size, maxW) {
  const out = [];
  for (const para of String(str ?? '').split('\n')) {
    let lineSoFar = '';
    for (const word of para.split(' ')) {
      const probe = lineSoFar ? lineSoFar + ' ' + word : word;
      if (c.textWidth(probe, size, 'F1') <= maxW || !lineSoFar) lineSoFar = probe;
      else { out.push(lineSoFar); lineSoFar = word; }
    }
    out.push(lineSoFar);
  }
  return out;
}
