# PakkaBill — Verified Seller Billing Platform (Phase 2)

**Change request:** DT-01-CR-009 (founder instruction, 2026-11-04) — pivot from standalone
document tool to a verified-seller platform. DT-01 rc.5 (`02_Application/`) remains untouched.

## Product rules (founder-specified)

- **Brand name:** PakkaBill. The *seller's* brand name is the hero of every document.
- **Sellers:** professionals and fixed-shop sellers (incl. moving carts) with a valid
  **PAN (mandatory)**, Aadhaar + phone verification. **GSTIN is optional.**
- **Everything is paid-only.** No document (Bill / Invoice / Quotation) is generated until
  the payment for it has been received. No unpaid/dues states exist.
  - Instant services → **Bill** (paid). Big projects → **Quotation** (advance paid) / **Invoice** (paid).
- **The PDF is the product:** one A4 page — seller brand name, enterprise + seller details,
  customer (name, phone, and/or email; address optional — never burden the customer),
  items/services, amounts, seller GPS point-of-sale + PIN, platform fee line. No tax lines.
- **GPS:** seller location only (precise fetch → PIN dropdown). Customer location is never collected.
- **Platform fee:** percentage per bill — **≥ ₹1,000 → 2% · below ₹1,000 → 3%**.
  Borne by the seller (deducted from the sale); shown transparently on the document in place of tax.
- **Analytics:** weekly / monthly / yearly sales and profit tracking so sellers know when they
  approach the tax threshold. Latest rule (incometax.gov.in, AY 2026-27, new regime s.115BAC):
  **income tax is nil up to ₹12,00,000 total income** via the s.87A rebate. Tax applies to
  *profit* (after business expenses and depreciation; loan interest deductible, principal not) —
  not turnover. GST registration threshold is ₹40L goods / ₹20L services — sellers are below it.
- **Sections:** Sellers (their records, documents, analytics) and Admin (registry of all sellers,
  PAN/Aadhaar/phone verification queue, platform fee ledger).

## Running (local only — nothing deployed)

```bash
node server.mjs        # http://localhost:8100/
```

## Demo logins (prototype seed data)

| Role | User ID | PIN |
|---|---|---|
| Admin | ADMIN001 | 9876 |
| Seller (approved) | SELL001 | 1111 |
| Seller (pending verification) | SELL002 | 2222 |

## Status

**Prototype v0.1 — local demonstration.** Storage is `data/db.json` (created on first run).
PIN login is prototype-grade; real onboarding (PAN/Aadhaar/phone KYC) needs licensed
verification providers (UIDAI KUA / Digilocker) and DPDP consent flows in the next stage.
