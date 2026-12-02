/* PakkaBill v0.3 — shared UI helpers (toast, modal, formatting, states). */
window.PBUI = (() => {
  const money = (n) => '₹' + Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const moneyShort = (n) => '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 });
  const dateShort = (s) => {
    const d = new Date(s);
    return Number.isNaN(d.getTime()) ? String(s || '—') : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  };
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  let toastTimer = null;
  function toast(msg, kind = '') {
    let el = document.querySelector('.toast');
    if (!el) { el = document.createElement('div'); el.className = 'toast'; document.body.appendChild(el); }
    el.textContent = msg;
    el.className = 'toast show ' + kind;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 3800);
  }

  function modal({ title, body, confirmLabel = 'Confirm', danger = false, onConfirm, showCancel = true }) {
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    backdrop.innerHTML = `
      <div class="modal" role="dialog" aria-modal="true" aria-label="${esc(title)}">
        <h3>${esc(title)}</h3>
        <div class="modal-body">${body}</div>
        <div class="modal-actions">
          ${showCancel ? '<button class="btn btn-ghost" data-x>Cancel</button>' : ''}
          <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-ok>${esc(confirmLabel)}</button>
        </div>
      </div>`;
    document.body.appendChild(backdrop);
    const close = () => backdrop.remove();
    backdrop.querySelector('[data-x]')?.addEventListener('click', close);
    backdrop.addEventListener('click', (e) => { if (e.target === backdrop) close(); });
    backdrop.querySelector('[data-ok]').addEventListener('click', async () => {
      const okBtn = backdrop.querySelector('[data-ok]');
      okBtn.disabled = true;
      try {
        const keep = await onConfirm?.(backdrop);
        if (!keep) close();
      } catch (e) {
        okBtn.disabled = false;
        toast(e.message, 'no');
      }
    });
    const focusable = backdrop.querySelector('input, select, textarea, button');
    focusable?.focus();
    return { close, root: backdrop };
  }

  function emptyState(icon, title, sub, actionHtml = '') {
    return `<div class="empty"><div class="big">${icon}</div><div class="t">${esc(title)}</div>
      <div>${esc(sub || '')}</div>${actionHtml}</div>`;
  }

  function badge(text, kind = 'neutral') {
    return `<span class="badge ${kind}">${esc(text)}</span>`;
  }

  function statusBadge(status) {
    const map = {
      PAID: 'ok', 'ADVANCE RECEIVED': 'wait', 'ESTIMATE — NOT PAID': 'neutral', 'NOT PAID': 'no',
      valid: 'ok', cancelled: 'no', superseded: 'wait', invalid: 'no',
      open: 'wait', resolved: 'ok',
    };
    return badge(status, map[status] || 'neutral');
  }

  return { money, moneyShort, dateShort, esc, toast, modal, emptyState, badge, statusBadge };
})();
