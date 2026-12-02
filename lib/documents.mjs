/**
 * PakkaBill — DT-01 document layer.
 *
 * ONE reusable generation architecture: every document type (sales bill /
 * payment receipt / quotation estimate) is first mapped to a neutral document
 * model, then rendered by a single layout renderer. Three PDF generators do
 * not exist.
 *
 * Mandatory financial rules (DT-01 brief):
 *   - Platform fee on the ACTUAL AMOUNT RECEIVED: below Rs 1,000 -> 3%,
 *     Rs 1,000 and above -> 2% (999 -> 29.97, 1,000 -> 20, 1,500 -> 30).
 *   - The fee is PakkaBill's service charge. It is never GST, never a tax
 *     substitute and never added to the customer's bill as a statutory levy.
 *     It is kept in the transaction ledger, not exposed as a customer-facing
 *     tax component: the document shows the seller's transaction only.
 *   - Quotations/estimates are not completed transactions: no fee, and no PAID
 *     stamp unless a payment has actually been received.
 */
import { PdfCanvas, PAGE_W, PAGE_H, hexRgb, textWidth, wrapText, isOutsideWinAnsi } from './pdf.mjs';

export const BRAND = {
  navy: hexRgb('#12336b'),
  navyDark: hexRgb('#0e2a5c'),
  orange: hexRgb('#f4560f'),
  green: hexRgb('#2fa84f'),
  ink: hexRgb('#14231b'),
  muted: hexRgb('#5c6f65'),
  line: hexRgb('#d9e4dd'),
  white: '1 1 1',
};

const MARGIN = 42;

// ------------------------------------------------------------ money / words
export function money(n) {
  return '₹' + Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function inWords(num) {
  const a = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten',
    'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const two = (n) => (n < 20 ? a[n] : b[Math.floor(n / 10)] + (n % 10 ? ' ' + a[n % 10] : ''));
  const three = (n) => (n > 99 ? a[Math.floor(n / 100)] + ' Hundred' + (n % 100 ? ' ' + two(n % 100) : '') : two(n));
  let n = Math.floor(Math.abs(Number(num) || 0));
  const paise = Math.round((Math.abs(Number(num) || 0) - n) * 100);
  if (!n && !paise) return 'Zero Rupees Only';
  const parts = [];
  const cr = Math.floor(n / 10000000); n %= 10000000;
  const lakh = Math.floor(n / 100000); n %= 100000;
  const th = Math.floor(n / 1000); n %= 1000;
  if (cr) parts.push(three(cr) + ' Crore');
  if (lakh) parts.push(three(lakh) + ' Lakh');
  if (th) parts.push(three(th) + ' Thousand');
  if (n) parts.push(three(n));
  let out = parts.join(' ') + ' Rupees';
  if (paise) out += ' and ' + two(paise) + ' Paise';
  return out + ' Only';
}

// ------------------------------------------------------------ fee rules
/**
 * Platform fee on the actual amount received: 3% below Rs 1,000, 2% at or
 * above. Exact to paise (999 -> 29.97). Seller-borne service charge.
 */
export function feeFor(amount) {
  const a = Math.max(0, Number(amount) || 0);
  const pct = a >= 1000 ? 0.02 : 0.03;
  return { pct, fee: Math.round(a * pct * 100) / 100 };
}

// ------------------------------------------------------------ models
const TYPE_META = {
  bill: { title: 'SERVICE BILL', stamp: 'PAID', kindLabel: 'Service Bill' },
  receipt: { title: 'PAYMENT RECEIPT', stamp: 'PAID', kindLabel: 'Payment Receipt' },
  quotation: { title: 'QUOTATION / ESTIMATE', stamp: 'PAID', kindLabel: 'Quotation' },
};

/**
 * Build the neutral document model from a stored transaction/quotation record.
 * `record.fee` is deliberately NOT part of the customer-facing document:
 * the platform fee stays in the transaction ledger (mandatory rule).
 *
 * A quotation is a pure estimate (no fee, no PAID stamp) unless a payment has
 * actually been received against it — e.g. a project advance — in which case
 * the received amount is shown and the stamp reflects reality.
 */
export function buildModel(kind, record, seller, opts = {}) {
  const meta = TYPE_META[kind] || TYPE_META.bill;
  const items = (record.items || []).map((it) => ({
    desc: String(it.desc || ''),
    qty: Number(it.qty || 0),
    rate: Number(it.rate || 0),
    amount: Math.round(Number(it.qty || 0) * Number(it.rate || 0) * 100) / 100,
  }));
  const total = items.reduce((s, i) => s + i.amount, 0);
  const isEstimate = kind === 'quotation' && !(Number(record.advanceReceived) > 0);
  const received = isEstimate ? 0 : Number(record.advanceReceived ?? record.total ?? total);
  const paid = received > 0;

  const totals = [];
  if (isEstimate) {
    totals.push({ label: 'Estimated total', value: money(total), strong: true });
  } else if (record.advanceReceived != null && record.advanceReceived !== record.total) {
    totals.push({ label: 'Total', value: money(total) });
    totals.push({ label: 'Amount received (PAID)', value: money(received) });
    totals.push({ label: 'Balance', value: money(total - received), muted: true });
    totals.push({ label: 'Amount received', value: money(received), strong: true });
  } else {
    totals.push({ label: 'Total', value: money(total) });
    totals.push({ label: 'Amount received (PAID)', value: money(received), strong: true });
  }

  const paymentLines = [];
  if (!isEstimate) {
    paymentLines.push({ label: 'Payment method', value: record.paymentMode || '—' });
    if (record.paymentRef) paymentLines.push({ label: 'Transaction reference', value: record.paymentRef });
    paymentLines.push({ label: 'Payment received on', value: fmtDateTime(record.paidAt) });
  } else {
    paymentLines.push({ label: 'Validity', value: (record.validityDays || 7) + ' days from the date above' });
    if (record.note) paymentLines.push({ label: 'Note', value: record.note });
  }

  const notes = [];
  if (isEstimate) {
    notes.push('This is an estimate — not a bill and not proof of payment. No payment has been received against this document.');
    notes.push('A paid bill/receipt is generated by PakkaBill only when a payment is received.');
  } else {
    notes.push('This document was generated after the payment was received.');
    if (record.advanceReceived != null && record.advanceReceived !== record.total) {
      notes.push('A further paid receipt will be generated when the balance payment is received.');
    }
  }
  notes.push('No GST is charged on this transaction (seller is below the GST registration threshold). GSTIN: — (optional). PAN is the verified identity.');
  notes.push('Scan the QR code or visit the verification link to confirm this document is genuine.');

  return {
    kind,
    kindLabel: meta.kindLabel,
    title: meta.title,
    stamp: paid ? meta.stamp : null,
    docNo: record.docNo,
    dateText: fmtDateTime(record.createdAt || record.paidAt),
    seller: {
      brandName: seller.brandName,
      enterpriseName: seller.enterpriseName || seller.brandName,
      ownerName: seller.ownerName,
      pan: seller.pan,
      phone: seller.phone,
      address: seller.location?.label || seller.address || '',
      pin: seller.location?.pin || '',
    },
    customer: record.customer || {},
    items,
    totals,
    paymentLines,
    notes,
    amountInWords: inWords(isEstimate ? total : received),
    verifyId: opts.verifyId,
    qrUrl: opts.qrUrl,
  };
}

function fmtDateTime(s) {
  if (!s) return '—';
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return String(s);
  return d.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
}

export function collectStrings(model) {
  const out = [];
  const put = (v) => { if (v) out.push(String(v)); };
  put(model.title); put(model.docNo); put(model.dateText); put(model.amountInWords);
  Object.values(model.seller).forEach(put);
  Object.values(model.customer).forEach(put);
  model.items.forEach((i) => put(i.desc));
  model.totals.forEach((t) => { put(t.label); put(t.value); });
  model.paymentLines.forEach((t) => { put(t.label); put(t.value); });
  model.notes.forEach(put);
  return out;
}

// ------------------------------------------------------------ renderer
/**
 * Render a document model to PDF bytes. Reusable across all types.
 * @param {object} model  from buildModel()
 * @param {object} assets { logo: {width,height,pixels}, qr: {size,modules} }
 */
export function renderDocument(model, assets = {}) {
  const c = new PdfCanvas();
  c.title = model.docNo + ' — ' + model.seller.brandName;
  c.author = model.seller.brandName;

  const contentRight = PAGE_W - MARGIN;
  const itemsTop = 340;

  const drawHeader = (pageNo, continued) => {
    // logo block (approved asset, embedded — never recreated)
    if (assets.logo) {
      c.registerImage('Logo', assets.logo);
      c.rect(MARGIN, PAGE_H - MARGIN - 52, 52, 52, BRAND.white);
      c.drawImage('Logo', MARGIN + 2, PAGE_H - MARGIN - 50, 48, 48);
    }
    const xText = MARGIN + 62;
    c.text(model.seller.brandName, xText, PAGE_H - MARGIN - 22, { size: 20, font: 'F2', color: BRAND.navyDark });
    c.text(model.seller.enterpriseName, xText, PAGE_H - MARGIN - 36, { size: 9, color: BRAND.muted });
    c.text('Har Payment Ka Pakka Bill.', xText, PAGE_H - MARGIN - 48, { size: 8, font: 'F2', color: BRAND.orange });

    c.text(model.title + (continued ? ' (CONTINUED)' : ''), contentRight, PAGE_H - MARGIN - 16,
      { size: 12, font: 'F2', color: BRAND.navy, align: 'right' });
    c.text('No. ' + model.docNo, contentRight, PAGE_H - MARGIN - 30, { size: 9, font: 'F2', align: 'right' });
    c.text(model.dateText, contentRight, PAGE_H - MARGIN - 42, { size: 8.5, color: BRAND.muted, align: 'right' });
    if (model.stamp && !continued) {
      const w = textWidth(model.stamp, 12, 'F2') + 18;
      c.rect(contentRight - w, PAGE_H - MARGIN - 72, w, 22, BRAND.white);
      c.line(contentRight - w, PAGE_H - MARGIN - 72, contentRight, PAGE_H - MARGIN - 72, BRAND.green, 1.2);
      c.line(contentRight - w, PAGE_H - MARGIN - 50, contentRight, PAGE_H - MARGIN - 50, BRAND.green, 1.2);
      c.text(model.stamp, contentRight - w / 2, PAGE_H - MARGIN - 65,
        { size: 12, font: 'F2', color: BRAND.green, align: 'center' });
    }
    c.rect(MARGIN, PAGE_H - MARGIN - 86, PAGE_W - 2 * MARGIN, 3, BRAND.navy);
    c.rect(MARGIN, PAGE_H - MARGIN - 90, (PAGE_W - 2 * MARGIN) * 0.28, 1.6, BRAND.orange);
  };

  const drawParties = () => {
    let y = PAGE_H - MARGIN - 112;
    c.text('SELLER', MARGIN, y, { size: 7.5, font: 'F2', color: BRAND.muted });
    c.text('BILLED TO', PAGE_W / 2 + 10, y, { size: 7.5, font: 'F2', color: BRAND.muted });
    y -= 13;
    const left = [
      model.seller.brandName,
      model.seller.enterpriseName,
      'Owner: ' + model.seller.ownerName,
      'PAN: ' + model.seller.pan + '  ·  Phone: ' + model.seller.phone,
    ];
    if (model.seller.address) left.push(model.seller.address + (model.seller.pin ? ' — PIN ' + model.seller.pin : ''));
    const right = [model.customer.name || '—', 'Phone: ' + (model.customer.phone || '—')];
    if (model.customer.email) right.push('Email: ' + model.customer.email);
    if (model.customer.address) right.push(model.customer.address);
    right.push('(customer location is not collected)');
    const rows = Math.max(left.length, right.length);
    for (let i = 0; i < rows; i++) {
      if (left[i]) c.text(left[i], MARGIN, y, { size: 8.5, font: i === 0 ? 'F2' : 'F1', color: i === 0 ? BRAND.ink : BRAND.muted });
      if (right[i]) c.text(right[i], PAGE_W / 2 + 10, y, { size: 8.5, font: i === 0 ? 'F2' : 'F1', color: i === 0 ? BRAND.ink : BRAND.muted });
      y -= 12;
    }
    c.line(MARGIN, y - 2, contentRight, y - 2, BRAND.line, 0.8);
  };

  const drawTableHead = (y) => {
    const cols = tableCols();
    c.rect(MARGIN, y - 4, PAGE_W - 2 * MARGIN, 16, BRAND.navy);
    cols.forEach((col) => {
      c.text(col.label, col.x + (col.align === 'right' ? col.w : 0), y + 1,
        { size: 7.5, font: 'F2', color: BRAND.white, align: col.align });
    });
    return y - 20;
  };

  const tableCols = () => {
    const w = PAGE_W - 2 * MARGIN;
    return [
      { label: '#', x: MARGIN + 4, w: 20, align: 'left' },
      { label: 'DESCRIPTION', x: MARGIN + 26, w: w - 26 - 150, align: 'left' },
      { label: 'QTY', x: MARGIN + w - 150, w: 34, align: 'right' },
      { label: 'RATE', x: MARGIN + w - 106, w: 52, align: 'right' },
      { label: 'AMOUNT', x: MARGIN + w - 4, w: 0, align: 'right' },
    ];
  };

  const drawItems = (from, yTop) => {
    const cols = tableCols();
    let y = drawTableHead(yTop);
    let i = from;
    for (; i < model.items.length; i++) {
      const it = model.items[i];
      const lines = wrapText(it.desc || '—', 8.5, cols[1].w - 8);
      const rowH = Math.max(18, lines.length * 11 + 7);
      if (y - rowH < MARGIN + 110) return { next: i, y }; // page break
      if (i % 2 === 1) c.rect(MARGIN, y - rowH + 12, PAGE_W - 2 * MARGIN, rowH - 2, hexRgb('#f5f7fb'));
      lines.forEach((ln, li) => c.text(ln, cols[1].x, y - li * 11, { size: 8.5 }));
      c.text(String(i + 1), cols[0].x, y, { size: 8.5, color: BRAND.muted });
      c.text(String(it.qty), cols[2].x + cols[2].w, y, { size: 8.5, align: 'right' });
      c.text(money(it.rate), cols[3].x + cols[3].w, y, { size: 8.5, align: 'right' });
      c.text(money(it.amount), contentRight - 4, y, { size: 8.5, font: 'F2', align: 'right' });
      y -= rowH;
    }
    return { next: i, y };
  };

  const drawTotals = (yTop) => {
    let y = yTop - 6;
    const labelX = contentRight - 190;
    for (const t of model.totals) {
      if (t.strong) {
        c.rect(labelX - 8, y - 5, 198, 18, hexRgb('#eef2f9'));
      }
      c.text(t.label, labelX, y, { size: 9, font: t.strong ? 'F2' : 'F1', color: t.muted ? BRAND.muted : BRAND.ink });
      c.text(t.value, contentRight - 4, y, { size: 9, font: t.strong ? 'F2' : 'F1', align: 'right' });
      y -= t.strong ? 22 : 16;
    }
    c.text('Amount in words: ' + model.amountInWords, MARGIN, yTop - 6, { size: 8, font: 'F2', color: BRAND.ink });
    return y;
  };

  const drawPaymentAndNotes = (y) => {
    let yy = y - 14;
    for (const p of model.paymentLines) {
      c.text(p.label + ':', MARGIN, yy, { size: 8.5, font: 'F2', color: BRAND.muted });
      c.text(String(p.value), MARGIN + 110, yy, { size: 8.5 });
      yy -= 12;
    }
    yy -= 4;
    c.line(MARGIN, yy + 6, contentRight, yy + 6, BRAND.line, 0.8);
    for (const note of model.notes) {
      const lines = wrapText('• ' + note, 7.5, PAGE_W - 2 * MARGIN - 120);
      for (const ln of lines) {
        c.text(ln, MARGIN, yy, { size: 7.5, color: BRAND.muted });
        yy -= 9.5;
      }
      yy -= 1.5;
    }
    return yy;
  };

  const drawVerification = () => {
    const yTop = MARGIN + 78;
    if (assets.qr) {
      const msize = Math.min(1.6, 76 / assets.qr.size);
      c.drawQr(assets.qr, MARGIN, yTop, msize);
      c.text('Scan to verify', MARGIN, yTop - assets.qr.size * msize - 22, { size: 7.5, font: 'F2', color: BRAND.muted });
    }
    const x = MARGIN + 100;
    c.text('DOCUMENT VERIFICATION', x, yTop - 8, { size: 7.5, font: 'F2', color: BRAND.muted });
    c.text('Verification ID: ' + (model.verifyId || '—'), x, yTop - 20, { size: 8, font: 'F2' });
    if (model.qrUrl) c.text(model.qrUrl, x, yTop - 31, { size: 7.5, color: BRAND.muted });
    let y = yTop - 44;
    for (const ln of wrapText('To confirm this document is genuine, open the link above or scan the QR code. The verification page shows the document number, seller name, date, amount and payment status. It never shows private customer details.', 7.5, PAGE_W - 2 * MARGIN - 110)) {
      c.text(ln, x, y, { size: 7.5, color: BRAND.muted });
      y -= 9.5;
    }
  };

  // ---- page 1
  drawHeader(1, false);
  drawParties();
  let state = drawItems(0, itemsTop);
  // continuation pages
  while (state.next < model.items.length) {
    c.newPage();
    drawHeader(state.next + 1, true);
    state = drawItems(state.next, PAGE_H - MARGIN - 120);
  }
  let y = drawTotals(state.y);
  y = drawPaymentAndNotes(y);
  drawVerification();

  c.addFooters((pageNo, pageCount) => {
    c.line(MARGIN, MARGIN + 18, contentRight, MARGIN + 18, BRAND.line, 0.6);
    c.text('PakkaBill — Har Payment Ka Pakka Bill.', MARGIN, MARGIN + 8, { size: 7, color: BRAND.muted });
    c.text(model.docNo + '  ·  Page ' + pageNo + ' of ' + pageCount, contentRight, MARGIN + 8,
      { size: 7, color: BRAND.muted, align: 'right' });
  });

  // honesty flag for scripts outside the DR-040/WinAnsi route
  const limited = collectStrings(model).some(isOutsideWinAnsi);
  const bytes = c.toBytes();
  bytes.unicodeLimited = limited;
  return bytes;
}
