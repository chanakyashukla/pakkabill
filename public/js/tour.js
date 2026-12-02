/* PakkaBill — first-login guided tour (no dependencies).
   Shows each part of the service provider app with a short plain-language explanation.
   Shown once automatically; replayable from Support. */
window.PBTour = (() => {
  const steps = [
    {
      sel: '.side-brand', title: 'Welcome to PakkaBill 👋',
      text: 'This is your billing home. Everything you need to bill customers and understand ' +
        'your business lives in this menu. Let us show you around — it takes one minute.',
    },
    {
      sel: 'a[href="#dashboard"]', title: 'Dashboard',
      text: 'Your business at a glance: how much you sold this week, this month and this year, ' +
        'plus your latest transactions.',
    },
    {
      sel: 'a[href="#create-bill"]', title: 'Create Bill — the main action',
      text: 'When a customer pays you, come here. Pick the document type, add your services ' +
        'and charges, and generate a professional paid bill with your brand on top.',
    },
    {
      sel: 'a[href="#products"]', title: 'Products & Services',
      text: 'Save the services you provide regularly — like “Haircut” or “Home visit” — and just ' +
        'pick them from a dropdown while billing. No more typing the same thing again and again.',
    },
    {
      sel: 'a[href="#transactions"]', title: 'Transactions',
      text: 'Every payment you have recorded, with the small platform service fee kept in view.',
    },
    {
      sel: 'a[href="#documents"]', title: 'Documents',
      text: 'Download PDFs, share verification links with customers, see version history, or ' +
        'cancel a document with a reason. Originals are never lost.',
    },
    {
      sel: 'a[href="#quotations"]', title: 'Quotations',
      text: 'For bigger jobs: send an estimate before starting work. Estimates carry no fee — ' +
        'you only pay when the money comes in.',
    },
    {
      sel: 'a[href="#expenses"]', title: 'Business Expenses',
      text: 'Record what you spend — parts, rent, fuel, anything. It improves your surplus ' +
        'estimate and keeps your accounts organised.',
    },
    {
      sel: 'a[href="#analytics"]', title: 'Business Analytics',
      text: 'Monthly sales charts, top customers and your estimated surplus — so you always ' +
        'know how the business is doing.',
    },
    {
      sel: 'a[href="#profile"]', title: 'Profile, Locations & Security',
      text: 'Your verified business identity and account safety live in these three sections.',
    },
    {
      sel: 'a[href="#support"]', title: 'Support — we are here',
      text: 'Questions, account recovery, anything at all — message us here. You can also ' +
        'replay this tour at any time. That was it — happy billing! 🎉',
    },
  ];

  let idx = 0;
  let overlay = null;

  function position() {
    const step = steps[idx];
    const target = document.querySelector(step.sel);
    const tip = overlay.querySelector('.tour-tip');
    const box = overlay.querySelector('.tour-box');
    if (!target) { tip.style.display = 'none'; return; }
    tip.style.display = '';
    const r = target.getBoundingClientRect();
    box.style.outlineOffset = '4px';
    box.style.left = Math.max(4, r.left - 4) + 'px';
    box.style.top = Math.max(4, r.top - 4) + 'px';
    box.style.width = (r.width + 8) + 'px';
    box.style.height = (r.height + 8) + 'px';
    // tooltip below the target, clamped to the viewport
    const w = Math.min(360, window.innerWidth - 32);
    let left = Math.min(Math.max(12, r.left), window.innerWidth - w - 12);
    let top = r.bottom + 12;
    if (top + 220 > window.innerHeight) top = Math.max(12, r.top - 232);
    tip.style.left = left + 'px';
    tip.style.top = top + 'px';
    tip.style.width = w + 'px';
    tip.querySelector('h3').textContent = step.title;
    tip.querySelector('p').textContent = step.text;
    tip.querySelector('[data-step]').textContent = `Step ${idx + 1} of ${steps.length}`;
  }

  function render() {
    overlay.innerHTML = `
      <div class="tour-shade"></div>
      <div class="tour-box"></div>
      <div class="tour-tip" role="dialog" aria-label="Guided tour">
        <div class="tour-step" data-step></div>
        <h3></h3><p></p>
        <div class="tour-actions">
          <button class="btn btn-ghost btn-sm" data-tour="skip">Skip tour</button>
          <span style="flex:1"></span>
          <button class="btn btn-ghost btn-sm" data-tour="back">Back</button>
          <button class="btn btn-primary btn-sm" data-tour="next">Next</button>
        </div>
      </div>`;
    position();
    overlay.querySelector('[data-tour="next"]').addEventListener('click', () => {
      idx += 1;
      if (idx >= steps.length) return finish();
      render();
    });
    overlay.querySelector('[data-tour="back"]').addEventListener('click', () => {
      idx = Math.max(0, idx - 1);
      render();
    });
    overlay.querySelector('[data-tour="skip"]').addEventListener('click', finish);
  }

  function start() {
    if (overlay) return;
    idx = 0;
    overlay = document.createElement('div');
    overlay.className = 'tour-overlay';
    document.body.appendChild(overlay);
    render();
    window.addEventListener('resize', position);
  }

  function finish() {
    try { localStorage.setItem('pb_tour_done', '1'); } catch { /* private mode */ }
    window.removeEventListener('resize', position);
    overlay?.remove();
    overlay = null;
  }

  function maybeAutoStart() {
    let done = null;
    try { done = localStorage.getItem('pb_tour_done'); } catch { /* private mode */ }
    if (!done) setTimeout(start, 700);
  }

  return { start, maybeAutoStart, finish };
})();
