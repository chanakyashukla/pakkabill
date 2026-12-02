/* PakkaBill — shared client helpers.
   api() accepts both call styles and normalises them:
     api(path, 'POST', body)                 — legacy string form
     api(path, { method: 'POST', body })     — options form
     api(path, body)                         — shorthand: POST when a body is given
   (v0.7 fix: a body object passed as the second argument used to be sent as the
   HTTP method, producing "Method is not valid HTTP token".) */
async function api(path, methodOrOpts, maybeBody) {
  let method, payload;
  if (methodOrOpts !== null && typeof methodOrOpts === 'object') {
    if ('method' in methodOrOpts || 'body' in methodOrOpts) {
      method = methodOrOpts.method || (methodOrOpts.body !== undefined ? 'POST' : 'GET');
      payload = methodOrOpts.body;
    } else {
      method = 'POST'; // plain object = request body
      payload = methodOrOpts;
    }
  } else {
    method = methodOrOpts || (maybeBody !== undefined ? 'POST' : 'GET');
    payload = maybeBody;
  }
  const res = await fetch(path, {
    method,
    credentials: 'same-origin',
    headers: payload !== undefined && !(payload instanceof FormData) ? { 'Content-Type': 'application/json' } : undefined,
    body: payload instanceof FormData ? payload : (payload !== undefined ? JSON.stringify(payload) : undefined),
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && !location.pathname.endsWith('login.html')) {
    // session ended — send the user back to login instead of showing a raw error
    if (window.PBUI) PBUI.toast('Your session has ended — please log in again.', 'no');
    setTimeout(() => { location.href = '/login.html'; }, 600);
    throw new Error('Session expired — please log in again');
  }
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}

async function apiUpload(path, formData) {
  const res = await fetch(path, { method: 'POST', credentials: 'same-origin', body: formData });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Upload failed');
  return data;
}

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function money(n) {
  return '₹' + Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function pctLabel(pct) { return (pct * 100).toFixed(pct * 100 % 1 ? 1 : 0) + '%'; }
