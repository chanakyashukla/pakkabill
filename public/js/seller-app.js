/* PakkaBill v0.3 — service provider application controller (SPA sections + business logic).
   Talks to the existing API only: /api/me, /api/bootstrap, /api/payments,
   /api/quotations, /api/expenses, /api/support, /api/document*, /verify/*.
   Financial rules are unchanged: paid-only documents, fee on amount received
   (3% below ₹1,000 · 2% at/above), quotations trigger no fee. */
(async function () {
  const { money, moneyShort, dateShort, esc, toast, modal, emptyState, badge, statusBadge } = PBUI;

  const state = { me: null, data: null, items: [], products: [], section: 'dashboard' };
  const $ = (id) => document.getElementById(id);

  // ------------------------------------------------------------- auth
  try {
    state.me = await api('/api/me');
    if (state.me.role !== 'seller') { location.href = '/admin.html'; return; }
  } catch { location.href = '/login.html'; return; }

  // ---- mandatory first-login credential replacement (temp PIN flow)
  if (state.me.pinChangeRequired) {
    const wrap = document.createElement('div');
    wrap.className = 'modal-backdrop';
    wrap.innerHTML = `
      <div class="modal" role="dialog" aria-modal="true" aria-label="Set your new PIN">
        <h3>Set your new PIN</h3>
        <p class="muted">Your one-time credential must be replaced before you can use the dashboard.
          Choose a PIN of 4–8 digits that only you know.</p>
        <div class="field"><label for="np1">New PIN</label><input id="np1" type="password" inputmode="numeric" maxlength="8"></div>
        <div class="field"><label for="np2">Confirm new PIN</label><input id="np2" type="password" inputmode="numeric" maxlength="8"></div>
        <div class="alert no" id="np-err" style="display:none"></div>
        <div class="modal-actions"><button class="btn btn-primary" id="np-save">Save PIN and continue</button></div>
      </div>`;
    document.body.appendChild(wrap);
    wrap.querySelector('#np-save').addEventListener('click', async () => {
      const err = wrap.querySelector('#np-err');
      err.style.display = 'none';
      try {
        await api('/api/account/pin', 'POST', {
          newPin: wrap.querySelector('#np1').value, newPin2: wrap.querySelector('#np2').value,
        });
        location.reload();
      } catch (ex) { err.textContent = '⚠ ' + ex.message; err.style.display = ''; }
    });
    return; // dashboard stays hidden until activation completes
  }

  $('who-name').textContent = state.me.name;
  const st = $('who-status');
  st.textContent = state.me.status === 'approved' ? 'Verified ✓' : state.me.status === 'pending' ? 'Verification pending' : 'Suspended';
  st.className = 'badge ' + (state.me.status === 'approved' ? 'ok' : state.me.status === 'pending' ? 'wait' : 'no');
  $('logout-btn').addEventListener('click', async () => { await api('/api/logout', 'POST'); location.href = '/login.html'; });

  // ------------------------------------------------------------- routing
  const TITLES = {
    dashboard: 'nav_dashboard', 'create-bill': 'nav_create', transactions: 'nav_transactions',
    documents: 'nav_documents', quotations: 'nav_quotations', customers: 'nav_customers',
    customer: 'nav_customers', products: 'nav_services', expenses: 'nav_expenses', analytics: 'nav_analytics',
    profile: 'nav_profile', locations: 'nav_locations', security: 'nav_security', support: 'nav_support',
  };
  function goto(name) {
    if (!TITLES[name]) name = 'dashboard';
    state.section = name;
    document.querySelectorAll('.section').forEach((s) => s.classList.remove('active'));
    $('sec-' + name)?.classList.add('active');
    document.querySelectorAll('.nav-item').forEach((a) => a.classList.toggle('active', a.getAttribute('href') === '#' + name));
    $('page-title').textContent = t(TITLES[name]);
    if (location.hash !== '#' + name) history.replaceState(null, '', '#' + name);
    window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });
    renderSection(name);
  }
  window.addEventListener('hashchange', () => goto(location.hash.slice(1)));
  document.querySelectorAll('[data-goto]').forEach((b) => b.addEventListener('click', () => goto(b.dataset.goto)));

  // ------------------------------------------------------------- data
  async function load() {
    state.data = await api('/api/bootstrap');
    state.data.quotations = state.data.quotations || [];
    state.data.expenses = state.data.expenses || [];
    try {
      state.products = (await api('/api/products')).products || [];
      populateCatalog();
    } catch { state.products = []; }
  }

  function populateCatalog() {
    $('catalog-list').innerHTML = state.products
      .map((p) => `<option value="${esc(p.name)}">${esc(p.kind === 'goods' ? 'Part' : 'Service')} · ${moneyShort(p.rate)}</option>`)
      .join('');
  }

  const docTypeLabel = (t) => ({
    sales_bill: 'Service Bill', payment_receipt: 'Receipt', advance_payment_receipt: 'Advance Receipt',
    quotation: 'Quotation', tax_invoice: 'Tax Invoice', bill: 'Service Bill', invoice: 'Service Bill', receipt: 'Receipt',
  }[t] || t);

  const isQuote = (r) => String(r.id || '').startsWith('Q') || r.docType === 'quotation';
  const receivedOf = (r) => (isQuote(r) && !(r.advanceReceived > 0)) ? 0 : Number(r.advanceReceived ?? r.total ?? 0);

  function paymentStatus(r) {
    if (isQuote(r) && !(r.advanceReceived > 0)) return 'ESTIMATE — NOT PAID';
    const recv = receivedOf(r);
    if (recv <= 0) return 'NOT PAID';
    if (r.advanceReceived != null && Math.round(recv * 100) !== Math.round(Number(r.total) * 100)) return 'ADVANCE RECEIVED';
    return 'PAID';
  }

  // ------------------------------------------------------------- dashboard
  function renderDashboard() {
    const d = state.data;
    const a = d.analytics;
    const allDocs = [...d.payments, ...d.quotations];
    const avg = a.year.count ? a.year.sales / a.year.count : 0;
    $('stat-grid').innerHTML = [
      [t('stat_week'), moneyShort(a.week.sales), a.week.count + ' document(s)', false],
      [t('stat_month'), moneyShort(a.month.sales), a.month.count + ' document(s)', false],
      [t('stat_year'), moneyShort(a.year.sales), a.year.count + ' document(s)', false],
      [t('stat_alltime'), moneyShort(allDocs.reduce((s, r) => s + receivedOf(r), 0)), 'all documents', true],
      [t('stat_docs'), String(allDocs.length), 'bills, receipts & estimates', false],
      [t('stat_fees'), moneyShort(a.year.fees), 'service charge — not a tax', true],
      [t('stat_avg'), moneyShort(avg), 'per document this year', false],
    ].map(([lbl, num, hint, accent]) => `
      <div class="stat-card ${accent ? 'accent' : ''}">
        <div class="lbl">${lbl}</div><div class="num">${num}</div><div class="hint">${hint}</div>
      </div>`).join('');

    const notice = $('status-notice');
    if (state.me.status !== 'approved') {
      notice.style.display = '';
      notice.textContent = 'Your verification is pending admin approval — documents unlock after approval.';
    } else notice.style.display = 'none';

    $('recent-tx').innerHTML = d.payments.slice(0, 5).map((p) => `
      <tr><td class="cell-main">${esc(p.docNo)}<div class="cell-sub">${esc(docTypeLabel(p.docType))}</div></td>
      <td>${esc(p.customer.name)}</td><td class="num">${money(receivedOf(p))}</td>
      <td>${statusBadge(paymentStatus(p))}</td></tr>`).join('')
      || `<tr><td colspan="4">${emptyState('🧾', 'No transactions yet', 'Record your first payment with Create Bill.')}</td></tr>`;

    $('profit-mini').innerHTML = profitRows().map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');
  }

  function profitRows() {
    const a = state.data.analytics;
    const surplus = a.profitEstimate;
    return [
      ['Recorded receipts', money(a.year.sales)],
      ['Business expenses', '− ' + money(a.expensesYtd)],
      ['Platform fees', '− ' + money(a.year.fees)],
      ['<b>Estimated operating surplus</b>', '<b>' + money(surplus) + '</b>'],
    ];
  }

  // ------------------------------------------------------------- create bill
  const EXPENSE_CATS = null;

  function addItemRow(item = { desc: '', qty: 1, rate: 0 }) {
    state.items.push(item);
    renderItems();
  }

  /* Structural rebuild — ONLY on add/remove/load. Typing never rebuilds the
     table: rebuilding on every keypress destroyed the focused input and caret.
     That was the root cause of the discount-entry bug (v0.7 fix). */
  function renderItems() {
    $('items-body').innerHTML = state.items.map((it, i) => `
      <tr>
        <td><input list="catalog-list" value="${esc(it.desc)}" placeholder="Type or pick from your saved services" data-i="${i}" data-f="desc" aria-label="Service ${i + 1} description"></td>
        <td class="num"><input inputmode="decimal" value="${it.qty}" data-i="${i}" data-f="qty" aria-label="Service ${i + 1} quantity"></td>
        <td class="num"><input inputmode="decimal" value="${it.rate}" data-i="${i}" data-f="rate" aria-label="Service ${i + 1} rate"></td>
        <td class="num"><b data-amount="${i}">${money(it.qty * it.rate)}</b></td>
        <td class="actions-cell"><button class="btn btn-danger btn-sm" data-remove="${i}" aria-label="Remove service ${i + 1}">✕</button></td>
      </tr>`).join('');
    $('items-body').querySelectorAll('input').forEach((inp) => inp.addEventListener('input', onItemInput));
    $('items-body').querySelectorAll('[data-remove]').forEach((b) => b.addEventListener('click', () => {
      state.items.splice(Number(b.dataset.remove), 1);
      renderItems();
    }));
    updateTotals();
  }

  /* Non-destructive per-row refresh: only state + derived cells change, so
     focus, caret position and rapid typing are preserved. */
  function onItemInput(e) {
    const { i, f } = e.target.dataset;
    const idx = Number(i);
    state.items[idx][f] = f === 'desc' ? e.target.value : Number(e.target.value || 0);
    if (f === 'desc') {
      const hit = (state.services || []).find((p) => p.name.toLowerCase() === e.target.value.trim().toLowerCase());
      if (hit && !state.items[idx].rate) {
        state.items[idx].rate = Number(hit.rate) || 0;
        const rateInput = document.querySelector(`[data-i="${i}"][data-f="rate"]`);
        if (rateInput) rateInput.value = hit.rate;
      }
    }
    const row = $('items-body').children[idx];
    const cell = row && row.querySelector(`[data-amount="${i}"]`);
    if (cell) cell.textContent = money(state.items[idx].qty * state.items[idx].rate);
    updateTotals();
  }

  const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
  function billSubtotal() {
    return round2(state.items.reduce((s, i) => s + i.qty * i.rate, 0));
  }

  /* Bill-level discount in ₹ or % — the last field you edit is the
     source of truth; the other field is a derived display value. */
  state.discount = { amount: 0, pct: 0, source: 'amount' };
  function onDiscountInput(source) {
    const subtotal = billSubtotal();
    if (source === 'amount') {
      state.discount.source = 'amount';
      state.discount.amount = Math.max(0, round2(Number($('disc-amount').value || 0)));
      state.discount.pct = subtotal > 0 ? Math.round((state.discount.amount / subtotal) * 10000) / 100 : 0;
      $('disc-pct').value = state.discount.amount > 0 ? state.discount.pct : '';
    } else {
      state.discount.source = 'pct';
      state.discount.pct = Math.max(0, Number($('disc-pct').value || 0));
      state.discount.amount = round2((subtotal * state.discount.pct) / 100);
      $('disc-amount').value = state.discount.pct > 0 ? state.discount.amount : '';
    }
    updateTotals();
  }
  function discountProblem() {
    if (state.discount.amount > billSubtotal() + 0.005) return 'Discount cannot be greater than the subtotal';
    return '';
  }
  function billTotal() {
    return round2(Math.max(0, billSubtotal() - state.discount.amount));
  }

  const PAY_MAP = { full_payment: 'sales_bill', part_payment: 'advance_payment_receipt', advance_payment: 'advance_payment_receipt' };
  function updateTotals() {
    const subtotal = billSubtotal();
    const total = billTotal();
    const type = $('doc-type').value;
    const isPartial = type !== 'full_payment';
    $('view-subtotal').value = money(subtotal);
    $('view-total').value = money(total);
    $('wrap-advance').style.display = isPartial ? '' : 'none';
    $('advance').placeholder = 'e.g. 15000';
    $('advance-hint').textContent = type === 'advance_payment'
      ? 'Advance against an estimate or future work — the balance is billed when it is received.'
      : 'The document covers the amount actually received. The balance can be billed later.';
    const problem = discountProblem();
    $('disc-amount').classList.toggle('invalid', !!problem);
    $('disc-pct').classList.toggle('invalid', !!problem);
    const received = isPartial ? Number($('advance').value || 0) : total;
    const pct = received > 1000 ? 0.05 : 0.03;
    const fee = round2(received * pct);
    const discountLine = state.discount.amount > 0
      ? `Discount applied: <b>${money(state.discount.amount)}</b> (${state.discount.pct}% of subtotal).<br>` : '';
    $('fee-preview').innerHTML = (problem ? `<span style="color:var(--red)"><b>⚠ ${problem}</b></span><br>` : '') +
      discountLine +
      `Platform service charge preview (borne by you — <b>not a tax</b>): <b>${money(fee)}</b> — ${pct * 100}% of ${money(received)} received.<br>
       <span style="font-size:var(--fs-xs)">The service fee is recorded in your ledger; it never appears on the customer's document.</span>`;
  }

  const DOC_HINTS = {
    full_payment: 'The whole amount is received — a complete paid service bill.',
    part_payment: 'Part of a larger job is received now — the balance is billed later.',
    advance_payment: 'Money received before the work — billed against your estimate.',
  };

  async function generateDocument() {
    const err = $('form-error'); err.style.display = 'none';
    const type = $('doc-type').value;
    try {
      if (!state.items.length || !state.items.some((it) => it.desc.trim())) throw new Error('Add at least one service line');
      const problem = discountProblem();
      if (problem) throw new Error(problem);
      const base = {
        customer: { name: $('c-name').value, phone: $('c-phone').value, email: $('c-email').value, address: $('c-address').value },
        items: state.items.map(({ desc, qty, rate }) => ({ desc, qty, rate })),
        discount: state.discount.amount > 0 ? { amount: state.discount.amount, pct: state.discount.pct } : undefined,
        location: { pin: $('loc-pin').value, label: $('loc-label').value, lat: $('gps-btn').dataset.coords || '' },
      };
      const body = {
        ...base,
        docType: PAY_MAP[type] || 'sales_bill',
        paymentMode: $('pay-mode').value,
        paymentBasis: $('pay-basis').value,
        paymentRef: $('pay-ref').value,
      };
      if (type !== 'full_payment') body.advanceReceived = Number($('advance').value || 0);
      const r = await api('/api/payments', { method: 'POST', body });
      toast(`✅ ${r.docNo} generated — service charge ${money(r.fee)} (${r.feePct * 100}%) in ledger`, 'ok');
      if ($('save-new-items')?.checked) await saveNewItemsToCatalog();
      await load();
      goto('documents');
    } catch (ex) {
      err.textContent = '⚠ ' + ex.message;
      err.style.display = '';
    }
  }

  function resetBillForm() {
    ['c-name', 'c-phone', 'c-email', 'c-address', 'pay-ref', 'advance', 'loc-label', 'loc-pin'].forEach((id) => ($(id).value = ''));
    state.items = [];
    addItemRow();
    updateTotals();
    $('form-error').style.display = 'none';
  }

  async function saveNewItemsToCatalog() {
    const known = new Set((state.products || []).map((p) => p.name.toLowerCase()));
    for (const it of state.items) {
      const name = String(it.desc || '').trim();
      if (!name || known.has(name.toLowerCase())) continue;
      try {
        await api('/api/products', 'POST', { name, kind: 'service', rate: Number(it.rate) || 0 });
        known.add(name.toLowerCase());
      } catch { /* catalog saving is best-effort */ }
    }
  }

  // ------------------------------------------------------------- transactions
  function renderTransactions() {
    const q = $('tx-search').value.trim().toLowerCase();
    const type = $('tx-type').value;
    const from = $('tx-from').value, to = $('tx-to').value;
    const rows = state.data.payments.filter((p) => {
      const t = String(p.createdAt || p.paidAt).slice(0, 10);
      if (q && !(p.docNo.toLowerCase().includes(q) || p.customer.name.toLowerCase().includes(q))) return false;
      if (type && docTypeLabel(p.docType) !== docTypeLabel(type) && p.docType !== type) return false;
      if (from && t < from) return false;
      if (to && t > to) return false;
      return true;
    });
    $('tx-body').innerHTML = rows.map((p) => `
      <tr>
        <td class="cell-main">${esc(p.docNo)}</td>
        <td>${dateShort(p.createdAt || p.paidAt)}</td>
        <td>${esc(docTypeLabel(p.docType))}</td>
        <td>${esc(p.customer.name)}<div class="cell-sub">${esc(p.customer.phone)}</div></td>
        <td class="num"><b>${money(receivedOf(p))}</b>${p.advanceReceived ? `<div class="cell-sub">of ${money(p.total)}</div>` : ''}</td>
        <td class="num">${money(p.fee)}<div class="cell-sub">${(p.feePct * 100)}% · ledger</div></td>
        <td>${esc(p.paymentMode || '—')}<div class="cell-sub">${p.paymentBasis === 'gateway_verified' ? 'gateway-verified' : 'confirmed by you'}</div></td>
      </tr>`).join('')
      || `<tr><td colspan="7">${emptyState('⇄', 'No matching transactions', 'Try widening your filters.')}</td></tr>`;
  }

  // ------------------------------------------------------------- documents
  function renderDocuments() {
    const rows = [...state.data.payments, ...state.data.quotations]
      .sort((a, b) => String(b.createdAt || b.paidAt).localeCompare(String(a.createdAt || a.paidAt)));
    $('docs-body').innerHTML = rows.map((r) => {
      const status = r.docStatus || 'valid';
      return `
      <tr>
        <td class="cell-main">${esc(r.docNo)}</td>
        <td>${dateShort(r.createdAt || r.paidAt)}</td>
        <td>${esc(docTypeLabel(r.docType))}</td>
        <td>${esc(r.customer.name)}</td>
        <td class="num">${money(receivedOf(r) || r.total)}</td>
        <td>${statusBadge(status === 'valid' ? paymentStatus(r) : status)}</td>
        <td>v${(r.docs?.length || 1)}</td>
        <td class="actions-cell">
          <a class="btn btn-ghost btn-sm" href="/bill.html?id=${r.id}" target="_blank">View</a>
          <a class="btn btn-sm" href="/api/document/pdf?id=${r.id}&download=1">Download</a>
          <button class="btn btn-ghost btn-sm" data-history="${r.id}">History</button>
          ${status === 'valid' ? `<button class="btn btn-danger btn-sm" data-cancel="${r.id}">Cancel</button>` : ''}
        </td>
      </tr>`;
    }).join('') || `<tr><td colspan="8">${emptyState('▤', 'No documents yet', 'Documents appear here once a payment is recorded.')}</td></tr>`;

    $('docs-body').querySelectorAll('[data-cancel]').forEach((b) => b.addEventListener('click', () => askCancel(b.dataset.cancel)));
    $('docs-body').querySelectorAll('[data-history]').forEach((b) => b.addEventListener('click', () => showHistory(b.dataset.history)));
  }

  function findRecord(id) {
    return state.data.payments.find((x) => x.id === id) || state.data.quotations.find((x) => x.id === id);
  }

  function askCancel(id) {
    const rec = findRecord(id);
    modal({
      title: 'Cancel document ' + rec.docNo,
      body: `<p class="muted">The document stays available for verification with status <b>CANCELLED</b>.
             Financial records are never deleted.</p>
             <div class="field"><label for="cancel-reason">Reason (required)</label><input id="cancel-reason" placeholder="e.g. Entered twice"></div>`,
      confirmLabel: 'Cancel document', danger: true,
      onConfirm: async (root) => {
        const reason = root.querySelector('#cancel-reason').value.trim();
        if (!reason) throw new Error('A reason is required');
        await api('/api/document/cancel', { method: 'POST', body: { id, reason } });
        toast('Document cancelled — original preserved', 'ok');
        await load(); renderDocuments();
      },
    });
  }

  function showHistory(id) {
    const rec = findRecord(id);
    const docs = rec.docs || [];
    const rows = docs.length ? docs.map((e) => `
      <tr><td>v${e.v}</td><td>${dateShort(e.generatedAt)}</td>
      <td><code>${esc(String(e.sha256).slice(0, 16))}…</code></td>
      <td><a class="btn btn-ghost btn-sm" href="/api/document/pdf?id=${rec.id}&download=1">Download</a></td></tr>`).join('')
      : '<tr><td colspan="4" class="muted">Not generated yet.</td></tr>';
    modal({
      title: 'Version history — ' + rec.docNo,
      body: `<div class="table-scroll"><table class="s-table"><thead><tr><th>Version</th><th>Generated</th><th>SHA-256</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>
        <p class="muted" style="margin-top:10px">Regeneration creates a new version — the original file is always preserved.</p>`,
      confirmLabel: 'Regenerate new version',
      onConfirm: async () => {
        await api(`/api/document/pdf?id=${rec.id}&regenerate=1`, {});
        toast('New version generated — original preserved', 'ok');
        await load(); renderDocuments();
      },
    });
  }

  // ------------------------------------------------------------- quotations
  function renderQuotations() {
    $('q-body').innerHTML = state.data.quotations.map((q) => `
      <tr><td class="cell-main">${esc(q.docNo)}</td><td>${dateShort(q.createdAt)}</td>
      <td>${esc(q.customer.name)}<div class="cell-sub">${esc(q.customer.phone)}</div></td>
      <td class="num">${money(q.total)}</td>
      <td>${statusBadge(q.docStatus === 'valid' ? 'ESTIMATE — NOT PAID' : (q.docStatus || 'valid'))}</td>
      <td class="actions-cell">
        <a class="btn btn-ghost btn-sm" href="/bill.html?id=${q.id}" target="_blank">View</a>
        <a class="btn btn-sm" href="/api/document/pdf?id=${q.id}&download=1">Download</a>
      </td></tr>`).join('')
      || `<tr><td colspan="6">${emptyState('✎', 'No estimates yet', 'Create your first estimate above.')}</td></tr>`;
  }

  async function createQuotation() {
    try {
      const r = await api('/api/quotations', {
        method: 'POST',
        body: {
          customer: { name: $('q-name').value, phone: $('q-phone').value },
          items: [{ desc: $('q-desc').value, qty: Number($('q-qty').value || 1), rate: Number($('q-rate').value || 0) }],
          validityDays: Number($('q-validity').value || 7),
          note: $('q-note').value,
        },
      });
      toast(`✅ ${r.docNo} created — estimate, no fee`, 'ok');
      await load(); renderQuotations();
    } catch (ex) { toast('⚠ ' + ex.message, 'no'); }
  }

  // ------------------------------------------------------------- derived: customers / products / locations
  function renderCustomers() {
    const map = new Map();
    for (const r of [...state.data.payments, ...state.data.quotations]) {
      const k = r.customer.name + '|' + r.customer.phone;
      const e = map.get(k) || { name: r.customer.name, phone: r.customer.phone, count: 0, total: 0, last: '' };
      e.count++; e.total += receivedOf(r) || Number(r.total) || 0;
      const t = String(r.createdAt || r.paidAt);
      if (t > e.last) e.last = t;
      map.set(k, e);
    }
    const rows = [...map.values()].sort((a, b) => b.total - a.total);
    $('cust-body').innerHTML = rows.map((c) => `
      <tr><td class="cell-main"><a href="#customer" data-cust="${esc(c.name)}" data-phone="${esc(c.phone)}"><b>${esc(c.name)}</b></a></td><td>${esc(c.phone)}</td>
      <td class="num">${c.count}</td><td class="num">${money(c.total)}</td><td>${dateShort(c.last)}</td></tr>`).join('')
      || `<tr><td colspan="5">${emptyState('☺', 'No customers yet', 'Customers appear from your documents.')}</td></tr>`;
    $('cust-body').querySelectorAll('[data-cust]').forEach((a) => a.addEventListener('click', (e) => {
      e.preventDefault();
      openCustomer(a.dataset.cust, a.dataset.phone);
    }));
  }

  // ------------------------------------------------------------- customer profile
  async function openCustomer(name, phone) {
    try {
      const q = new URLSearchParams({ name, phone });
      state.customer = await api('/api/customers/profile?' + q.toString());
      goto('customer');
    } catch (ex) { toast('⚠ ' + ex.message, 'no'); }
  }

  function renderCustomerProfile() {
    const c = state.customer;
    if (!c) { goto('customers'); return; }
    $('cp-name').textContent = c.name;
    $('cp-sub').textContent = [c.phone, c.email, c.address].filter(Boolean).join(' · ');
    $('cp-stats').innerHTML = [
      [t('stat_alltime'), money(c.totals.allTime), c.totals.docs + ' document(s)', false],
      [t('stat_week'), money(c.totals.week), 'last 7 days', false],
      [t('stat_month'), money(c.totals.month), 'this month', false],
      [t('stat_year'), money(c.totals.year), 'this year', false],
      [t('stat_avg'), money(c.totals.avg), 'per transaction', true],
    ].map(([lbl, num, hint, accent]) => `
      <div class="stat-card ${accent ? 'accent' : ''}">
        <div class="lbl">${lbl}</div><div class="num">${num}</div><div class="hint">${hint}</div>
      </div>`).join('');
    $('cp-monthly').innerHTML = c.monthly.map((m) => `
      <tr><td class="cell-main">${esc(m.month)}</td><td class="num">${m.count}</td>
      <td class="num">${money(m.amount)}</td>
      <td><div class="bar" style="height:8px;border-radius:999px;background:var(--line);overflow:hidden">
        <div style="height:100%;width:${Math.min(100, (m.amount / Math.max(...c.monthly.map((x) => x.amount), 1)) * 100)}%;background:var(--navy);border-radius:999px"></div></div></td></tr>`).join('')
      || '<tr><td colspan="4" class="muted">No transactions yet.</td></tr>';
    $('cp-services').innerHTML = c.services.map((x) => `
      <tr><td>${esc(x.desc)}</td><td class="num">${x.n}</td></tr>`).join('')
      || '<tr><td colspan="2" class="muted">—</td></tr>';
    $('cp-tx').innerHTML = c.transactions.map((x) => `
      <tr>
        <td class="cell-main">${esc(x.docNo)}</td>
        <td>${esc(x.date)}</td>
        <td>${esc(docTypeName(x.type))}</td>
        <td>${esc(x.paymentMode)}</td>
        <td class="num"><b>${money(x.amount)}</b></td>
        <td>${statusBadge(x.status === 'valid' ? 'PAID' : x.status)}</td>
        <td class="actions-cell">
          <a class="btn btn-ghost btn-sm" href="/bill.html?id=${x.id}" target="_blank">View</a>
          <a class="btn btn-sm" href="/api/document/pdf?id=${x.id}&download=1">Download</a>
          <a class="btn btn-ghost btn-sm" href="/verify.html?code=${x.docNo}" target="_blank">Verify</a>
        </td>
      </tr>`).join('')
      || '<tr><td colspan="7" class="muted">No bills yet.</td></tr>';
    $('cp-back').onclick = () => goto('customers');
  }

  function renderProducts() {
    // 1 — saved catalog
    const catalog = state.products || [];
    $('prod-body').innerHTML = catalog.map((p) => `
      <tr><td class="cell-main">${esc(p.name)}${p.note ? `<div class="cell-sub">${esc(p.note)}</div>` : ''}</td>
      <td class="num">${money(p.rate)}</td>
      <td class="num">${p.timesUsed || 0}</td>
      <td class="actions-cell">
        <button class="btn btn-ghost btn-sm" data-use="${esc(p.name)}" data-rate="${p.rate}">Use in bill</button>
        <button class="btn btn-ghost btn-sm" data-edit="${p.id}">Edit</button>
        <button class="btn btn-danger btn-sm" data-del="${p.id}">Delete</button>
      </td></tr>`).join('')
      || `<tr><td colspan="5">${emptyState('☰', 'No services saved yet', 'Add your regular services above — then pick them from a dropdown while billing.')}</td></tr>`;

    // 2 — recommendations from the business-type taxonomy
    const bt = state.data.seller.businessType;
    const known2 = new Set(catalog.map((p) => p.name.toLowerCase()));
    const picker = $('prod-type-picker');
    const recActions = $('prod-rec-actions');
    if (bt?.catId && window.PB_TYPES_FIND) {
      picker.style.display = 'none';
      const rec = window.PB_TYPES_FIND.items(bt.catId, bt.subId, bt.leafId)
        .filter((it) => !known2.has(it.name.toLowerCase()));
      recActions.style.display = rec.length ? '' : 'none';
      $('prod-rec-sub').textContent = 'Common items for your business (' + (bt.label || 'your type') + ') — tap to save, edit the rate any time.';
      $('prod-recommended').innerHTML = rec.map((p) => `
        <tr><td class="cell-main">${esc(p.name)}</td>
        <td class="num">${money(p.rate)}</td>
        <td class="actions-cell"><button class="btn btn-sm" data-rec="${esc(p.name)}" data-rate="${p.rate}" data-kind="${p.kind}">＋ Save</button></td></tr>`).join('')
        || `<tr><td colspan="4">${emptyState('✓', 'All recommendations saved', 'Everything for your business type is already in your saved list.')}</td></tr>`;
      $('prod-recommended').querySelectorAll('[data-rec]').forEach((b) => b.addEventListener('click', async () => {
        await api('/api/products', 'POST', { name: b.dataset.rec, kind: b.dataset.kind, rate: Number(b.dataset.rate) });
        toast('Saved — edit the rate any time', 'ok');
        await load(); renderProducts();
      }));
    } else {
      picker.style.display = '';
      recActions.style.display = 'none';
      $('prod-rec-sub').textContent = 'Tell us what kind of business you run and we will suggest common services — with rates you can edit.';
      $('prod-recommended').innerHTML = `<tr><td colspan="4">${emptyState('🧭', 'Choose your business type', 'Use the three simple menus above to get tailored suggestions.')}</td></tr>`;
    }
    // 3 — suggestions derived from past bills, not yet saved
    const known = new Set(catalog.map((p) => p.name.toLowerCase()));
    const map = new Map();
    for (const r of state.data.payments) {
      for (const it of r.items || []) {
        if (known.has(String(it.desc).toLowerCase())) continue;
        const e = map.get(it.desc) || { desc: it.desc, n: 0, sum: 0 };
        e.n++; e.sum += Number(it.rate) || 0;
        map.set(it.desc, e);
      }
    }
    const sugg = [...map.values()].sort((a, b) => b.n - a.n);
    $('prod-suggest').innerHTML = sugg.map((p) => `
      <tr><td class="cell-main">${esc(p.desc)}</td><td class="num">${p.n}</td>
      <td class="num">${money(p.sum / p.n)}</td>
      <td class="actions-cell"><button class="btn btn-sm" data-add="${esc(p.desc)}" data-rate="${(p.sum / p.n).toFixed(2)}">＋ Save</button></td></tr>`).join('')
      || `<tr><td colspan="4">${emptyState('✓', 'All caught up', 'Everything you have billed is already in your saved list.')}</td></tr>`;

    $('prod-body').querySelectorAll('[data-use]').forEach((b) => b.addEventListener('click', () => {
      addItemRow({ desc: b.dataset.use, qty: 1, rate: Number(b.dataset.rate), discountPct: 0 });
      goto('create-bill');
    }));
    $('prod-body').querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => editProduct(b.dataset.edit)));
    $('prod-body').querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
      const p = (state.products || []).find((x) => x.id === b.dataset.del);
      if (!confirm(`Delete "${p ? p.name : 'this service'}" from your saved services?`)) return;
      await api('/api/products', 'DELETE', { id: b.dataset.del });
      toast('Service deleted', 'ok');
      await load(); renderProducts();
    }));
    $('prod-suggest').querySelectorAll('[data-add]').forEach((b) => b.addEventListener('click', async () => {
      await api('/api/products', 'POST', { name: b.dataset.add, kind: 'service', rate: Number(b.dataset.rate) });
      toast('Saved to your products', 'ok');
      await load(); renderProducts();
    }));
  }

  async function saveProduct() {
    try {
      const id = $('p-id').value;
      const body = { name: $('p-name').value, kind: 'service', rate: Number($('p-rate').value || 0), note: $('p-note').value };
      if (id) {
        await api('/api/products', 'PUT', { ...body, id });
        toast('Service updated ✓', 'ok');
      } else {
        await api('/api/products', 'POST', body);
        toast('Saved — it will appear in the bill dropdown', 'ok');
      }
      resetProductForm();
      await load(); renderProducts();
    } catch (ex) { toast('⚠ ' + ex.message, 'no'); }
  }
  function editProduct(id) {
    const p = (state.products || []).find((x) => x.id === id);
    if (!p) return;
    $('p-id').value = p.id;
    $('p-name').value = p.name;
    $('p-rate').value = p.rate;
    $('p-note').value = p.note || '';
    $('p-form-title').textContent = 'Edit service';
    $('p-save').textContent = 'Save changes';
    $('p-cancel').style.display = '';
    document.getElementById('sec-products').scrollIntoView({ behavior: 'smooth' });
    $('p-name').focus();
  }
  function resetProductForm() {
    $('p-id').value = ''; $('p-name').value = ''; $('p-rate').value = ''; $('p-note').value = '';
    $('p-form-title').textContent = 'Add a service';
    $('p-save').textContent = 'Save to My Services';
    $('p-cancel').style.display = 'none';
  }

  async function saveBusinessType() {
    try {
      await api('/api/profile/business-type', { method: 'POST', body: btPicker.get() });
      toast('Thanks — showing recommendations for your business', 'ok');
      await load(); renderProducts();
    } catch (ex) { toast('⚠ ' + ex.message, 'no'); }
  }

  async function addAllRecommended() {
    const bt = state.data.seller.businessType;
    if (!bt?.catId) return;
    const known = new Set((state.products || []).map((p) => p.name.toLowerCase()));
    let added = 0;
    for (const it of window.PB_TYPES_FIND.items(bt.catId, bt.subId, bt.leafId)) {
      if (known.has(it.name.toLowerCase())) continue;
      await api('/api/products', 'POST', { name: it.name, kind: it.kind, rate: it.rate });
      added++;
    }
    toast(added ? `Added ${added} items — edit rates any time` : 'Everything is already saved', 'ok');
    await load(); renderProducts();
  }

  function renderLocations() {
    const s = state.data.seller;
    $('loc-registered').innerHTML = `
      <dt>Address</dt><dd>${esc(s.location?.label || '—')}</dd>
      <dt>PIN code</dt><dd>${esc(s.location?.pin || '—')}</dd>
      <dt>Note</dt><dd>Documents show locality + PIN only — raw GPS is never printed.</dd>`;
    const map = new Map();
    for (const r of state.data.payments) {
      const key = (r.location?.label || '—') + '|' + (r.location?.pin || '');
      const e = map.get(key) || { label: r.location?.label || '—', pin: r.location?.pin || '', n: 0 };
      e.n++; map.set(key, e);
    }
    $('loc-body').innerHTML = [...map.values()].map((l) => `
      <tr><td>${esc(l.label)}</td><td>${esc(l.pin || '—')}</td><td class="num">${l.n}</td></tr>`).join('')
      || `<tr><td colspan="3">${emptyState('◉', 'No transaction locations', 'Locations are recorded per transaction.')}</td></tr>`;
  }

  // ------------------------------------------------------------- expenses
  async function saveExpense() {
    try {
      await api('/api/expenses', {
        method: 'POST',
        body: {
        date: $('e-date').value || undefined,
        category: $('e-category').value,
        amount: Number($('e-amount').value || 0),
        note: $('e-note').value,
        reference: $('e-ref').value,
      }});
      toast('Expense recorded', 'ok');
      $('e-amount').value = ''; $('e-note').value = ''; $('e-ref').value = '';
      await load(); renderExpenses();
    } catch (ex) { toast('⚠ ' + ex.message, 'no'); }
  }

  const CAT_LABEL = {
    operating: 'Operating expense', cost_of_goods: 'Cost of goods', platform_fees: 'Platform fees',
    loan_interest: 'Loan interest', loan_principal: 'Loan principal', capital: 'Capital purchase',
    owner_withdrawal: 'Owner withdrawal',
  };

  function renderExpenses() {
    $('exp-body').innerHTML = state.data.expenses.map((e) => `
      <tr><td>${dateShort(e.date)}</td><td>${esc(CAT_LABEL[e.category] || e.category || '—')}</td>
      <td>${esc(e.note || '—')}</td><td class="cell-sub">${esc(e.reference || '—')}</td>
      <td class="num">${money(e.amount)}</td></tr>`).join('')
      || `<tr><td colspan="5">${emptyState('₹', 'No expenses recorded', 'Record expenses to improve your surplus estimate.')}</td></tr>`;
  }

  // ------------------------------------------------------------- analytics
  function renderAnalytics() {
    const a = state.data.analytics;
    const now = new Date();
    $('an-year').textContent = 'calendar ' + now.getFullYear();
    const max = Math.max(...a.months.map((m) => m.sales), 1);
    $('an-chart').innerHTML = a.months.map((m, i) => {
      const future = i > now.getMonth();
      const h = m.sales > 0 ? Math.max(3, Math.round((m.sales / max) * 100)) : 0;
      return `<div class="bar-col" title="${['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][i]}: ${money(m.sales)}${future ? ' (future — not actual)' : ''}">
        <div class="bar-val">${m.sales ? moneyShort(m.sales) : ''}</div>
        <div class="bar ${future ? 'future' : m.sales ? '' : 'zero'}" style="height:${future ? 4 : h}%"></div>
        <div class="bar-lbl">${['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][i][0]}</div>
      </div>`;
    }).join('');

    $('an-profit').innerHTML = profitRows().map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('') +
      `<dt>Records basis</dt><dd class="muted">Estimate only — based on information recorded in PakkaBill. Not verified accounting profit; loan principal and capital items may need accounting treatment.</dd>`;

    const typeMap = new Map();
    for (const p of state.data.payments) {
      const k = docTypeLabel(p.docType);
      const e = typeMap.get(k) || { n: 0, v: 0 };
      e.n++; e.v += receivedOf(p); typeMap.set(k, e);
    }
    const cust = new Set(state.data.payments.map((p) => p.customer.name + p.customer.phone));
    $('an-breakdown').innerHTML = [...typeMap.entries()].map(([k, e]) =>
      `<tr><td>${esc(k)}</td><td class="num">${e.n}</td><td class="num">${money(e.v)}</td></tr>`).join('') +
      `<tr><td>Unique customers</td><td class="num">${cust.size}</td><td class="num">—</td></tr>` +
      `<tr><td>Estimates (no fee)</td><td class="num">${state.data.quotations.length}</td><td class="num">${money(state.data.quotations.reduce((s, q) => s + q.total, 0))}</td></tr>`;
  }

  function applyRange() {
    const from = $('an-from').value, to = $('an-to').value;
    const rows = state.data.payments.filter((p) => {
      const t = String(p.createdAt || p.paidAt).slice(0, 10);
      return (!from || t >= from) && (!to || t <= to);
    });
    const sum = rows.reduce((s, r) => s + receivedOf(r), 0);
    const fees = rows.reduce((s, r) => s + (r.fee || 0), 0);
    modal({
      title: 'Custom range summary',
      body: `<dl class="kv">
        <dt>Range</dt><dd>${esc(from || 'beginning')} → ${esc(to || 'today')}</dd>
        <dt>Documents</dt><dd>${rows.length}</dd>
        <dt>Recorded receipts</dt><dd>${money(sum)}</dd>
        <dt>Platform fees (ledger)</dt><dd>${money(fees)}</dd>
      </dl>`,
      confirmLabel: 'Close', showCancel: false, onConfirm: async () => {},
    });
  }

  // ------------------------------------------------------------- profile / security
  function renderProfile() {
    const s = state.data.seller;
    $('logo-preview').innerHTML = s.logoFile
      ? `<img src="/api/profile/logo" alt="Your bill logo" style="height:64px;border:1px solid var(--line);border-radius:8px;padding:6px;background:#fff">`
      : '<span class="muted">No logo uploaded yet.</span>';
    $('profile-kv').innerHTML = `
      <dt>Brand / shop name</dt><dd><b>${esc(s.brandName)}</b></dd>
      <dt>Enterprise name</dt><dd>${esc(s.enterpriseName || '—')}</dd>
      <dt>Owner</dt><dd>${esc(s.ownerName || '—')}</dd>
      <dt>PAN (verified)</dt><dd>${esc(String(s.pan || '').slice(0, 3) + '•••••' + String(s.pan || '').slice(-2))}</dd>
      <dt>Phone</dt><dd>${esc(s.phone || '—')}</dd>
      <dt>Email</dt><dd>${esc(s.email || '—')}</dd>
      <dt>Business address</dt><dd>${esc(s.location?.label || '—')}</dd>
      <dt>GST</dt><dd>${s.gst?.status === 'registered' ? 'Registered — GSTIN ' + esc(s.gst.gstin) : 'Not registered (GSTIN optional)'}</dd>`;
  }

  function renderSecurity() {
    const s = state.data.seller;
    $('sec-kv').innerHTML = `
      <dt>User ID</dt><dd><b>${esc(s.userId)}</b></dd>
      <dt>Account status</dt><dd>${s.status === 'approved' ? badge('Verified', 'ok') : badge(s.status, 'wait')}</dd>
      <dt>PIN</dt><dd>•••••• — never visible to anyone (including administrators)</dd>
      <dt>Verification</dt><dd>PAN, Aadhaar reference and phone verified through admin review</dd>
      <dt>Sessions</dt><dd>Logging out ends this session. Resets issued by support revoke all sessions.</dd>`;
    // outstanding document request from the verification team
    const req1 = s.kyc?.requestedDocs;
    const card = $('kyc-request-card');
    if (req1 && req1.status === 'outstanding') {
      card.style.display = '';
      $('kyc-request-note').textContent = req1.note + ' (requested ' + (req1.requestedAt || '').slice(0, 10) + ')';
    } else card.style.display = 'none';
  }

  // Normalise ANY image the browser can decode to PNG BEFORE upload, so the
  // server always receives an embeddable PNG. Hosts without macOS sips
  // (Render/Linux) can then honour every format the UI promises.
  const toPngDataUrl = (file) => new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        if (!img.naturalWidth || !img.naturalHeight) throw new Error('empty image');
        const max = 1024; // bill embeds at 256 px, preview at 64 — 1024 is plenty
        const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
        const cv = document.createElement('canvas');
        cv.width = Math.max(1, Math.round(img.naturalWidth * scale));
        cv.height = Math.max(1, Math.round(img.naturalHeight * scale));
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
        resolve(cv.toDataURL('image/png'));
      } catch (e) { reject(e); } finally { URL.revokeObjectURL(url); }
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('browser could not decode this image')); };
    img.src = url;
  });

  async function saveLogo() {
    const f = document.getElementById('logo-file').files[0];
    const ok = $('logo-ok');
    if (!f) { ok.textContent = 'Choose an image first'; return; }
    try {
      // prefer browser-side PNG normalisation; fall back to the raw file
      // (the server converts with sips where available)
      const dataUrl = await toPngDataUrl(f).catch(() => new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(r.result);
        r.onerror = () => reject(new Error('Could not read the image'));
        r.readAsDataURL(f);
      }));
      await api('/api/profile/logo', 'POST', { imageDataUrl: dataUrl });
      ok.textContent = '✓ Logo uploaded — it will appear on your next bill.';
      await load(); renderProfile();
    } catch (ex) { ok.textContent = '⚠ ' + ex.message; }
  }
  async function removeLogo() {
    await api('/api/profile/logo', 'DELETE', {});
    $('logo-preview').innerHTML = '';
    $('logo-ok').textContent = 'Logo removed — the PakkaBill mark is used.';
    await load(); renderProfile();
  }

  async function submitKycDocs() {
    const read = (id) => new Promise((resolve) => {
      const f = document.getElementById(id).files[0];
      if (!f) return resolve('');
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.readAsDataURL(f);
    });
    try {
      await api('/api/kyc/upload', 'POST', {
        documentPanDataUrl: await read('k-pan'),
        documentAadhaarDataUrl: await read('k-aadhaar'),
      });
      $('k-ok').textContent = '✓ Documents submitted — the verification team will review them.';
      await load();
    } catch (ex) { $('k-ok').textContent = '⚠ ' + ex.message; }
  }

  // ------------------------------------------------------------- support
  let openTk = null;

  async function loadSupport() {
    try {
      const d = await api('/api/support');
      const tickets = d.tickets || [];
      const unread = $('s-unread');
      if (d.newCount > 0) { unread.style.display = ''; unread.textContent = d.newCount + ' new'; }
      else unread.style.display = 'none';
      $('s-body').innerHTML = tickets.map((t) => {
        const last = (t.messages || [])[t.messages.length - 1];
        const preview = last ? `${last.by === 'admin' ? 'PakkaBill' : 'You'}: ${last.text.slice(0, 90)}${last.text.length > 90 ? '…' : ''}` : '';
        return `
        <div class="tk-item" data-tk="${esc(t.id)}" style="border:1px solid var(--line,#e2e8f0);border-radius:10px;margin-bottom:8px;padding:10px 12px;cursor:pointer;${t.unread ? 'background:#fff7ed;border-color:#fdba74' : ''}">
          <div style="display:flex;justify-content:space-between;gap:8px;align-items:center">
            <b>${t.unread ? '● ' : ''}${esc(t.subject)}</b>
            <span>${statusBadge(t.status === 'resolved' || t.status === 'closed' ? 'verified' : t.status === 'open' ? 'pending' : 'open')}</span>
          </div>
          <div class="muted" style="font-size:13px">${esc(t.category)} · ${dateShort(t.createdAt)}${preview ? ' — ' + esc(preview) : ''}</div>
          <div class="tk-thread" data-thread="${esc(t.id)}" style="display:none;margin-top:10px"></div>
        </div>`;
      }).join('')
        || emptyState('✉', 'No requests yet', 'We usually respond within one business day.');
      // wire expansion
      $('s-body').querySelectorAll('.tk-item').forEach((el) => {
        el.addEventListener('click', () => toggleThread(el.dataset.tk, tickets));
      });
      if (openTk) { const el = $('s-body').querySelector(`[data-tk="${openTk}"]`); if (el) toggleThread(openTk, tickets, true); }
    } catch { /* support list is best-effort */ }
  }

  function toggleThread(id, tickets, keepOpen) {
    const t = tickets.find((x) => x.id === id);
    const host = document.querySelector(`[data-thread="${id}"]`);
    if (!t || !host) return;
    if (host.style.display !== 'none' && !keepOpen) { host.style.display = 'none'; openTk = null; return; }
    openTk = id;
    host.style.display = '';
    host.innerHTML = `
      ${(t.messages || []).map((m) => `
        <div style="margin:8px 0;padding:8px 10px;border-radius:8px;background:${m.by === 'admin' ? '#dbeafe' : '#f1f5f9'};border:1px solid var(--line,#e2e8f0)">
          <div style="font-size:12px;color:#64748b"><b>${m.by === 'admin' ? 'PakkaBill support' : 'You'}</b> · ${dateShort(m.at)}</div>
          <div style="white-space:pre-wrap">${esc(m.text)}</div>
        </div>`).join('')}
      <div style="display:flex;gap:8px;margin-top:8px;align-items:center">
        <input data-reply="${esc(t.id)}" placeholder="Write a reply…" style="flex:1">
        <button class="btn btn-sm" data-send="${esc(t.id)}">Send</button>
      </div>`;
    host.querySelector(`[data-send="${id}"]`).addEventListener('click', (e) => {
      e.stopPropagation();
      const box = host.querySelector(`[data-reply="${id}"]`);
      const text = box.value.trim();
      if (!text) return;
      api('/api/support', { method: 'POST', body: { id, message: text } })
        .then(() => { toast('Reply sent', 'ok'); loadSupport(); })
        .catch((ex) => toast('⚠ ' + ex.message, 'no'));
    });
    // opening marks it seen
    api('/api/support/seen', { method: 'POST', body: { id } }).catch(() => {});
    if (t.unread) { const badge = $('s-unread'); const n = parseInt(badge.textContent, 10) - 1; badge.style.display = n > 0 ? '' : 'none'; badge.textContent = n + ' new'; }
  }

  async function sendSupport() {
    try {
      await api('/api/support', {
        method: 'POST',
        body: { category: $('s-category').value, subject: $('s-subject').value, message: $('s-message').value },
      });
      toast('Request sent — PakkaBill will reply right here', 'ok');
      $('s-subject').value = ''; $('s-message').value = '';
      await loadSupport();
    } catch (ex) { toast('⚠ ' + ex.message, 'no'); }
  }

  // ------------------------------------------------------------- section dispatcher
  function renderSection(name) {
    switch (name) {
      case 'dashboard': return renderDashboard();
      case 'create-bill': {
        // billing stays locked until the account is verified
        const locked = state.me.status !== 'approved';
        $('bill-notice').style.display = locked ? '' : 'none';
        $('generate-btn').disabled = locked;
        renderItems();
        return;
      }
      case 'transactions': return renderTransactions();
      case 'documents': return renderDocuments();
      case 'quotations': return renderQuotations();
      case 'customers': return renderCustomers();
      case 'customer': return renderCustomerProfile();
      case 'products': return renderProducts();
      case 'expenses': return renderExpenses();
      case 'analytics': return renderAnalytics();
      case 'profile': return renderProfile();
      case 'locations': return renderLocations();
      case 'security': return renderSecurity();
      case 'support': return loadSupport();
    }
  }

  // ------------------------------------------------------------- wiring
  $('add-item').addEventListener('click', () => addItemRow());
  $('doc-type').addEventListener('change', () => {
    $('doc-type-hint').textContent = DOC_HINTS[$('doc-type').value] || '';
    if ($('doc-type').value === 'quotation') $('advance').value = '';
    updateTotals();
  });
  $('advance').addEventListener('input', updateTotals);
  $('disc-amount').addEventListener('input', () => onDiscountInput('amount'));
  $('disc-pct').addEventListener('input', () => onDiscountInput('pct'));
  $('generate-btn').addEventListener('click', generateDocument);
  $('reset-btn').addEventListener('click', resetBillForm);
  $('gps-btn').addEventListener('click', () => {
    const btn = $('gps-btn');
    if (!navigator.geolocation) { toast('GPS not available in this browser', 'no'); return; }
    btn.textContent = '📍 Fetching…';
    navigator.geolocation.getCurrentPosition((pos) => {
      btn.dataset.coords = pos.coords.latitude.toFixed(5) + ',' + pos.coords.longitude.toFixed(5);
      btn.textContent = '✓ Location fetched';
      toast('Location fetched — please confirm the locality and PIN', 'ok');
    }, (e) => { btn.textContent = '📍 Fetch GPS location'; toast('Could not fetch: ' + e.message, 'no'); });
  });
  ['tx-search', 'tx-type', 'tx-from', 'tx-to'].forEach((id) => $(id).addEventListener('input', renderTransactions));
  $('q-create').addEventListener('click', createQuotation);
  $('e-save').addEventListener('click', saveExpense);
  $('p-save').addEventListener('click', saveProduct);
  $('p-cancel').addEventListener('click', resetProductForm);
  $('bt-save').addEventListener('click', saveBusinessType);
  $('prod-add-all').addEventListener('click', addAllRecommended);
  $('tour-start').addEventListener('click', () => window.PBTour?.start());
  $('k-submit').addEventListener('click', submitKycDocs);
  $('logo-save').addEventListener('click', saveLogo);
  $('logo-remove').addEventListener('click', removeLogo);
  $('an-apply').addEventListener('click', applyRange);
  $('s-send').addEventListener('click', sendSupport);

  // ------------------------------------------------------------- boot
  PBI18N.apply();
  $('lang-slot').innerHTML = PBI18N.selectorHtml('lang-select');
  $('lang-select').addEventListener('change', (e) => {
    PBI18N.setLang(e.target.value);
    renderSection(state.section); // re-render dynamic labels in the new language
  });
  $('e-date').value = new Date().toISOString().slice(0, 10);
  $('doc-type-hint').textContent = DOC_HINTS.full_payment;
  const btPicker = window.PB_TYPES_FILL ? window.PB_TYPES_FILL($('bt-cat'), $('bt-sub'), $('bt-leaf')) : null;
  addItemRow();
  await load();
  goto(location.hash.slice(1) || 'dashboard');
  window.PBTour?.maybeAutoStart();
})();
