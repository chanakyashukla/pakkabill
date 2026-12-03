# PakkaBill — Build & Deploy Workflow (Handover Doc)

> How PakkaBill is built and operated: **GitHub → Render → Cloudflare
> (pakkabill.deezipa.com)**. Same model as `chankarts-lms-2026`, adapted for a
> single Node-stdlib service with file storage. No secrets in this doc —
> env var names only.

---

## 1. Architecture (one sentence)

A **single Node.js service (stdlib only, zero npm dependencies)** serves the
landing page, dashboards, JSON API, PDF generation and public QR-verification
pages from **one origin**, with **all state in `data/` (JSON files)**,
deployed automatically from GitHub `main` to **Render** and served at
**https://pakkabill.deezipa.com** through Cloudflare DNS.

```
Browser ──► Cloudflare DNS (CNAME pakkabill → Render target)
                 │
                 ▼
           Render (node server.mjs — one web service)
              ├── /                  → landing page (welcome)
              ├── /provider.html …     → dashboards (session cookie)
              ├── /api/*             → JSON API; /api/health = health check
              ├── /verify/* , /shared/*.pdf → public QR scan targets
              └── data/              → db.json + documents/ + uploads/
                                          ⚠ ephemeral on the free plan
```

Why this shape works:
- **No CORS, no version skew** — page, API and PDFs deploy together, same origin.
- **No build step** — plain HTML/CSS/JS served from `public/`. Fewer moving parts.
- **Free tier friendly** — one Render Free web service, no external database.

---

## 2. Repository layout

```
pakkabill/
├── server.mjs              # single HTTP server: routes, auth, sessions, audit
├── lib/
│   ├── documents2.mjs      # primary PDF engine (bills, quotes, receipts)
│   ├── documents.mjs       # v1 rollback engine (?engine=v1)
│   ├── pdf2.mjs / pdf.mjs  # low-level PDF writers (fonts, images, QR)
│   ├── png.mjs             # PNG decoder (logo embeds) + downscaler
│   ├── qr.mjs / ttf.mjs    # QR encoder, TrueType subsetter
│   ├── generate2.mjs       # document lifecycle: render, version, integrity
│   ├── legal.mjs           # versioned legal wording register
│   ├── fees.mjs            # versioned platform-fee rules (effective-dated)
│   ├── auth.mjs / rbac.mjs # PIN hashing, sessions, roles & permissions
│   └── config.mjs          # PUBLIC_APP_URL validation (boot-time fail-fast)
├── public/                 # static frontend (no build): html + js + css
│   ├── index.html          # welcome/landing page
│   ├── provider.html         # provider dashboard (SPA sections)
│   ├── admin.html          # admin console
│   ├── verify.html / bill.html / login.html / signup.html …
│   └── js/ (seller-app.js, api.js, i18n.js, ui.js, tour.js)
├── tests/                  # node --test suites (141+ tests) + fixtures/
├── scripts/                # make-samples.mjs, make-credentials.mjs
├── render.yaml             # Render blueprint (infra as code)
├── package.json            # name/scripts/engines — platform detection
└── DEPLOYMENT.md           # this file
```

---

## 3. GitHub → Render deployment workflow

### One-time setup
1. **GitHub repo** `chanakyashukla/pakkabill` (private) — Render watches `main`
   (pinned in `render.yaml`, no special deploy branch).
2. **Render Blueprint**: dashboard → **New → Blueprint** → select the repo.
   `render.yaml` supplies everything:

   ```yaml
   runtime: node
   plan: free
   branch: main
   buildCommand: npm install --no-audit --no-fund
   startCommand: npm start
   healthCheckPath: /api/health
   envVars: PAKKABILL_ENV=production, PUBLIC_APP_URL=https://pakkabill.deezipa.com,
            PAKKABILL_HOST=0.0.0.0
   ```

3. **Cloudflare custom domain** (one-time, ~5 min):
   - Render → service → **Settings → Custom Domains** → add
     `pakkabill.deezipa.com` → Render shows a **CNAME target** to create.
   - Cloudflare dashboard → `deezipa.com` → **DNS → Add record**:
     Type `CNAME`, Name `pakkabill`, Target `<Render's CNAME value>`.
   - Render provisions HTTPS automatically once DNS resolves.
   - **Order matters:** finish DNS *before* generating real bills — every QR
     link inside a bill is baked from `PUBLIC_APP_URL` at render time.
4. Never commit secrets — env only (Render Dashboard → Environment).

### Every change (the daily loop)
```
edit code → node --test tests/ (green or no ship)
        → git add/commit → git push origin main
        → Render picks up the commit, builds, restarts (~1–3 min)
        → curl https://pakkabill.deezipa.com/api/health  → {"status":"ok",…}
        → smoke test the changed feature on the live URL
```

### What happens on every boot (server.mjs — order matters)
1. `seedDb()` — **only if `data/db.json` does not exist** (fresh instance →
   demo accounts ADMIN001/PB001…).
2. `migrate()` — idempotent, additive, audited: PIN rehashing, PB user-id
   prefix, ticket conversation model, logo→PNG normalisation, one-time
   integrity baseline. Re-runs are no-ops; nothing destructive.
3. Config validation — `PAKKABILL_ENV=production` requires an **HTTPS,
   non-private** `PUBLIC_APP_URL`; a bad config **fails the boot immediately**
   with a clear message (never at first document generation).
4. `server.listen(PORT, HOST)` — platform `PORT` honoured; `0.0.0.0` on Render.

---

## 4. Data & storage conventions

- **Single file database**: `data/db.json` (pretty-printed, human-auditable).
  Every mutation goes through `saveDb()` — one writer, no concurrent instances.
- **Documents are versioned files**: `data/documents/PakkaBill-<docNo>-vN.pdf`
  with a `docs[]` array on each record (sha256, generatedAt, engine, qrUrl).
  Regeneration appends a new version; history is never overwritten.
- **Integrity**: financial records carry `integrity` hashes (one-time baseline
  migration). A mismatch after the baseline = tampering, stays visible.
- **Audit trail**: every sensitive action appends to `db.audit`
  (actor, action, target, result, detail) — append-only, never rewritten.
- **Backups before risky ops**: `cp -R data ../Backups/data-$(date +%Y%m%d-%H%M%S)`
  (last known-good: `Backups/data-20261202-224818/`).

---

## 5. Conventions (build like the rest of the codebase)

- **Money**: rupees as numbers with `round2()` at every boundary; fee rules are
  **versioned + effective-dated** (`lib/fees.mjs`) — old documents keep the fee
  that applied when they were issued. Never recompute history.
- **No "seller" wording anywhere user-visible** — the platform says
  *service provider* / *customer*, documents say *SERVICE BILL*. Terminology
  sweeps are enforced by tests.
- **Auth**: PB-prefixed User IDs, scrypt-hashed 4-digit PINs, sessions with
  12h expiry, login lockout, `401 = session expired` vs `403 = wrong role`.
- **Roles**: `admin | seller` via `requirePerm()` / role guards — never trust
  the client. Admin-only routes double-check (401 vs 403 split).
- **PDFs are a release gate**: `tests/layout-overlap.test.mjs` parses the
  rendered PDF and fails on any text/text, text/logo or **rule/text** overlap.
  Legal wording comes only from `lib/legal.mjs`.
- **i18n**: dashboard labels in 13 languages (`public/js/i18n.js`), English
  fallback; new user-visible strings get `data-i18n` keys.
- **Zero npm dependencies** — Node stdlib only. `package.json` exists purely
  for platform detection (`npm start`).

---

## 6. Testing workflow (run before EVERY push)

```bash
node --test tests/          # 141+ tests, ~3 s
```

Layers:
- **API/E2E journeys** — real spawned servers on disjoint test ports with
  throwaway `dataDirs` (login → bill → verify → recovery → admin flows).
- **PDF geometry gates** — render every document type, parse the PDF content
  stream, assert zero overlaps (text × text, text × logo, rule × text).
- **Source assertions** — terminology sweeps, no secrets, deploy config
  (`render.yaml` targets the custom domain), UI wiring.

Rule: **green suite or it doesn't ship.**

---

## 7. Gotchas we hit (so you don't)

1. **Render free tier cold start** — first request after idle can take 30–60s
   and time out; retry on 502/503 with backoff.
2. **Render free plan has an ephemeral disk** — `data/` is wiped on redeploy/
   restart and the app reseeds demo data. Preview-friendly; for real money
   data, attach a persistent disk (paid plan) or self-host before go-live.
3. **Node caches modules at import** — after pulling code changes the server
   must be **restarted**; a long-running process keeps serving stale code
   (this caused a whole 'fixes not live' session).
4. **QR links are baked at render time** from `PUBLIC_APP_URL` — changing the
   domain later means regenerating documents (`?regenerate=1`) or keeping the
   old URL pointing at the service.
5. **macOS `sips` does not exist on Linux** — the browser normalises logos to
   PNG before upload (`toPngDataUrl` in seller-app.js) so Render accepts every
   format; direct API uploads on Linux must be PNG.
6. **`readBody` has per-route limits** — JSON defaults to 200 KB; upload routes
   opt into 7 MB. Raising a limit without a matching file-size check = OOM.
7. **Server-side `sellerLogoCache` is keyed by path+mtime** — a plain path key
   serves the stale logo after re-upload until restart.
8. **Push to `main` deploys** — unlike the LMS (which used a separate
   `cloudflare-containers-deploy` branch), this repo deploys from `main`.

---

## 8. Cloning this model for the *next* project — order of build

1. Repo skeleton: `server.mjs` + `lib/` + `public/` + `render.yaml` +
   `package.json` (`npm start`) — get `/api/health` green on day one.
2. Auth first: User IDs + hashed PINs + sessions + role guards + lockout.
3. One vertical slice end-to-end with tests (e.g. "create bill → PDF → QR
   verify") — proves model → storage → API → page → test chain.
4. Wire Render + Cloudflare domain early; smoke-test on the live URL.
5. Ship feature-by-feature; every feature lands with its tests in the same
   commit; back up `data/` before any data migration.
6. Keep this doc updated — it is the source of truth for the next developer.
