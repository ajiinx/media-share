# Media Share — Thorough QA Report & Technical Guide

This document complements [README.md](./README.md) with an in-depth technical reference, security analysis, complete verification evidence across unit/API/database/storage/concurrency/browser testing, known debt observations, and walkthrough notes.

> **Test Safety Guarantee:** Every live database check ran against an isolated `MEDIA_SHARE_TEST` database (leaving `MEDIA_SHARE` untouched). Every test object written to Cloudflare R2 was deleted, and `MEDIA_SHARE_TEST` was dropped after each suite. No real credentials are included in this document.

---

## 1. Executive Overview

**Media Share** is a MERN-stack temporary file-sharing application (React 19 + TypeScript + Vite frontend, Node.js + Express 4 + Mongoose 8 backend) backed by S3-compatible object storage (**AWS S3** or **Cloudflare R2** selected via `STORAGE_PROVIDER` using AWS SDK v3).

| Metric | Current Verified Status |
| --- | --- |
| Backend automated unit tests (`node --test`) | **13 / 13 PASS** |
| Backend JS syntax checks (`node --check`) | **14 / 14 files PASS** (all `src/`, `server.js`, `scripts/migrate-to-s3.js`) |
| Frontend `tsc --noEmit`, `vite build`, `eslint .` | **PASS** (0 errors) |
| Live MongoDB Atlas (`MEDIA_SHARE_TEST`) | **7 / 7 PASS** (dropped after testing) |
| Live Cloudflare R2 (`STORAGE_PROVIDER=r2`) | **7 / 7 PASS** (all test objects deleted) |
| Live HTTP API functional & validation suite | **43 / 43 PASS** |
| Deep edge-case, security & concurrency suite | **12 / 12 PASS** (`deletedKeys=12/12`, DB dropped) |
| Production error handler (`NODE_ENV=production`) | **PASS** (`errorStack` omitted) |
| Browser E2E (`http://localhost:15173` → `:18081` → R2) | **PASS** (direct browser R2 download redirect blocked by sandbox) |
| Live AWS S3 operations | **BLOCKED / NOT VERIFIED** (no AWS credentials configured; R2 is active) |

---

## 2. System Architecture & Key Flows

```mermaid
flowchart LR
    User["Browser (React 19 + Vite)"] -->|POST /api/files<br/>multipart/form-data| API["Express API<br/>Helmet · CORS · Rate Limit · Validator · Multer"]
    User -->|GET /api/files/:token<br/>X-File-Password| API
    User -->|GET /api/files/:token/content| API
    User -->|GET /api/files/:token/qr| API
    API --> Service["SharedFileService"]
    Service --> DB["MongoDB (Mongoose)<br/>Metadata · Expiry · Views · bcrypt hash"]
    Service --> Storage["FileStorageService<br/>AWS SDK v3 S3Client"]
    Storage -->|STORAGE_PROVIDER=aws| S3["AWS S3 Bucket"]
    Storage -->|STORAGE_PROVIDER=r2| R2["Cloudflare R2 Bucket"]
    Storage -.->|15-min presigned GetObject URL| User
    Cron["node-cron cleanupJob<br/>(0 */2 * * * *)"] --> Service
```

### Core Request Flows

1. **Upload (`POST /api/files`)**
   - Multer streams the uploaded file to `backend/uploads/temp` enforcing `APP_MAX_FILE_SIZE` (`413` on overflow).
   - `express-validator` validates `expiry`, `maxViews`, `alias`, and `password` (`400` and unlinks temp file on failure).
   - `SharedFileService.upload()` sanitizes the filename (`path.basename` + regex whitelist), normalizes `alias`, hashes optional `password` with `bcrypt` (10 rounds), generates a 12-character `crypto.randomInt` token, uploads bytes to R2/S3 via `PutObjectCommand`, and saves the Mongoose document.
   - On a rare unique-index (`11000`) token collision, it retries up to 4 times with a new token **without re-uploading the object**. On any other save failure, it calls `deleteQuietly(storageKey)` to avoid orphaned objects.
2. **Metadata Check (`GET /api/files/:token`)**
   - Reads metadata without consuming a view (`Cache-Control: no-store`).
   - Accepts password from `X-File-Password` header (used by frontend) or `?password=` query fallback.
   - If password-protected and unverified, returns HTTP `200` with `passwordProtected: true`, `passwordVerified: false`, and redacted `name: null`, `sizeBytes: 0`, `previewUrl: null`, `downloadUrl: null`.
3. **Preview / Download (`GET /api/files/:token/content?download=true|false`)**
   - Checks existence (`404`), expiry (`410`), and bcrypt password (`401` — **before** touching `currentViews`).
   - Atomically increments `currentViews` with `findOneAndUpdate({ token, currentViews: { $lt: maxViews } }, { $inc: { currentViews: 1 } })` (`410` if exhausted).
   - Returns a 15-minute presigned `GetObjectCommand` URL. Forces `Content-Disposition: attachment` for 7 dangerous MIME types even when `download=false`.
4. **QR Code (`GET /api/files/:token/qr`)**
   - Validates token exists (`404` if missing) and returns a `320px` PNG (`image/png`, `Cache-Control: no-store`) encoding the public share URL.
5. **Scheduled Cleanup (`node-cron`)**
   - Finds records where `expiryTime <= now` or (`maxViews > 0 && currentViews >= maxViews`).
   - Deletes the object from R2/S3 **first**; only deletes the MongoDB record when `deleteQuietly` returns `true`, ensuring transient storage errors retry automatically on the next run.

---

## 3. Data Model (`SharedFile`)

Defined in `backend/src/models/SharedFile.js`:

| Field | Type | Constraints | Purpose |
| --- | --- | --- | --- |
| `name` | `String` | required, `maxlength: 180` | Sanitized original filename |
| `token` | `String` | required, `unique`, `maxlength: 64` | Public link ID (12-char new, 5-char legacy) |
| `alias` | `String` | optional, `maxlength: 64` | Normalized custom URL slug |
| `storageKey` | `String` | required, `maxlength: 255` | Object key (`${token}-${sanitizedName}`) |
| `contentType` | `String` | required, `maxlength: 120` | MIME type (`application/octet-stream` fallback) |
| `sizeBytes` | `Number` | required | Uploaded byte size |
| `expiryTime` | `Date` | required, **indexed** | Absolute expiration timestamp |
| `maxViews` | `Number` | required, default `0` | `0` = unlimited views |
| `currentViews` | `Number` | required, default `0` | Atomically incremented view counter |
| `passwordHash` | `String` | optional, `maxlength: 120` | bcrypt hash (10 rounds) |
| `createdAt` / `updatedAt` | `Date` | Mongoose `timestamps: true` | Audit timestamps |

---

## 4. REST API Contract & Validation Matrix

| Method & Path | Inputs | Success | Errors Verified |
| --- | --- | --- | --- |
| `GET /` | — | `200` `{ success: true, message }` | — |
| `GET /health` | — | `200` `{ success: true, status: "ok" }` | — |
| `POST /api/files` | `multipart/form-data`: `file` (required), `expiry` (`TEN_MINUTES` \| `ONE_HOUR` \| `TWENTY_FOUR_HOURS`), `maxViews` (int ≥ 0), `alias` (`^[a-zA-Z0-9-]{0,40}$`), `password` (≤ 72 chars) | `200` `{ success: true, data: FileUploadResponse }` | `400` missing file / bad expiry / negative `maxViews` / bad alias / 41-char alias / 73-char password; `413` > `APP_MAX_FILE_SIZE`; `429` upload limit (30 / 15m) |
| `GET /api/files/:token` | `token`: 5 or 12 alphanumeric chars; optional `X-File-Password` or `?password=` | `200` `{ success: true, data: FileMetadataResponse }` (`Cache-Control: no-store`) | `400` invalid token format/length; `404` not found |
| `GET /api/files/:token/content` | `token`; optional `download=true\|false`; optional `X-File-Password` or `?password=` | `200` `{ success: true, data: { url } }` (`Cache-Control: no-store`) | `400` invalid token; `401` wrong/missing password; `404` not found; `410` expired or exhausted |
| `GET /api/files/:token/qr` | `token` | `200` `image/png` (`Cache-Control: no-store`) | `400` invalid token; `404` not found |
| Any unmatched path | — | — | `404` `{ success: false, error: "Not found" }` |

Rate limits:
- Global: `100` requests / 15 min per IP (`draft-7` `RateLimit` headers).
- Upload (`POST /api/files`): `30` uploads / 15 min per IP.

---

## 5. Storage Provider Abstraction & Migration Script

- **`backend/src/config/storageConfig.js`** exports `getStorageConfig(env = process.env)`:
  - Reads `STORAGE_PROVIDER` (defaults to `"aws"` if unset; rejects anything outside `aws` / `r2`).
  - Validates **only** the selected provider's required variables and returns a frozen configuration object.
  - **`aws`:** requires `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION`, `AWS_BUCKET_NAME`.
  - **`r2`:** requires `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, and either `R2_ENDPOINT` (validated HTTP/HTTPS URL) or `R2_ACCOUNT_ID` (derives `https://<R2_ACCOUNT_ID>.r2.cloudflarestorage.com`). Sets `region: "auto"` and `forcePathStyle: true`.
- **`backend/src/config/config.js`** calls `getStorageConfig(process.env)` at module load and exits with code `1` on missing/invalid config (fail-fast startup).
- **`backend/src/services/FileStorageService.js`** constructs a single AWS SDK v3 `S3Client` using `config.STORAGE` for `PutObjectCommand`, `DeleteObjectCommand`, and presigned `GetObjectCommand`.
- **`backend/scripts/migrate-to-s3.js`** uses the same `config.STORAGE` to migrate legacy local `uploads/` files to the active provider (`aws` or `r2`), skipping objects that already exist via `HeadObjectCommand` and preserving local files for manual cleanup.

---

## 6. Security Posture

| Control | Implementation | Verification |
| --- | --- | --- |
| HTTP Security Headers | `helmet({ crossOriginResourcePolicy: false })` | Verified `x-content-type-options` present |
| CORS Restriction | Explicit allowlist from `APP_PUBLIC_BASE_URL` | Verified allowed origin echoed; `https://evil.example.com` rejected |
| Rate Limiting | `express-rate-limit` (global 100, upload 30 / 15m) | Verified `RateLimit` draft-7 headers returned |
| Sensitive Caching | `Cache-Control: no-store` on metadata, content URL, QR | Verified on live responses |
| XSS / Inline File Risk | Forces `Content-Disposition: attachment` for 7 dangerous MIME types | Verified all 7 types (`text/html`, `application/xhtml+xml`, `application/javascript`, `text/javascript`, `image/svg+xml`, `application/xml`, `text/xml`) |
| Path Traversal | `path.basename` + regex char whitelist (`sanitizeName`) | Verified `../../etc/passwd?a=<b>&c.txt` → `passwd_a__b__c.txt` |
| Password Storage & Transport | `bcrypt` (10 rounds); frontend sends `X-File-Password` header | Verified wrong password returns `401` without consuming view; locked metadata redacted |
| Token Entropy | `crypto.randomInt` over 56-char ambiguity-free alphabet, length 12 | Verified 200/200 unique, valid, no `0`/`O`/`1`/`I`/`l` |
| Error Stack Leakage | `globalErrorHandler` omits `errorStack` outside `development` | Verified `NODE_ENV=production` returns `{"success":false,"error":"prod-boom"}` |
| Secret Hygiene | Root + nested `.gitignore`; only `.env.example` tracked | Verified with `git check-ignore`, `git ls-files`, and tracked-file regex scan |

---

## 7. Complete Verification Log

### A. Static Checks & Unit Tests
- `node --test backend/test/*.test.js` → **13 passed, 0 failed**
  - `sharedFileService.test.js` (7): atomic view consumption, expired rejection without increment, view-limit failure on atomic miss, cleanup deletes expired objects + DB docs, cleanup retains DB doc on delete failure for retry, 12-char tokens + legacy 5-char compatibility, unique-index collision retry without re-upload.
  - `storageConfig.test.js` (6): default AWS, explicit AWS ignoring R2 vars, derived R2 endpoint, custom R2 endpoint without account ID, selected-provider-only required checks, invalid provider & malformed endpoint rejection.
- `node --check` on all **14 backend JS files** → **PASS** (`server.js`, `scripts/migrate-to-s3.js`, and all 12 files under `src/`).
- `npm --prefix frontend run typecheck` (`tsc --noEmit`) → **PASS**.
- `npm --prefix frontend run build` (`tsc -b && vite build`) → **PASS** (after merge `067d69f` and after `DownloadPage.tsx` fixes).
- `npm --prefix frontend run lint` (`eslint .`) → **PASS** (0 errors).

### B. Storage Provider Startup Validation
- `getStorageConfig()` matrix (7 cases) → **PASS**.
- `config.js` with `STORAGE_PROVIDER=aws` (no AWS creds) → exited code `1`: `Missing required AWS storage environment variable(s): AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, AWS_BUCKET_NAME`.
- `config.js` with `STORAGE_PROVIDER=gcs` → exited code `1`: `Unsupported STORAGE_PROVIDER "gcs". Use "aws" or "r2".`.

### C. Live Integration Suite (`verify_live.mjs` — MongoDB Atlas `MEDIA_SHARE_TEST` + Cloudflare R2 + Express API)
- **MongoDB (7/7 PASS):** connect, missing required fields `ValidationError`, `name` maxlength `ValidationError`, CRUD create, unique `token` `code=11000`, CRUD read/persistence, atomic `$inc` update, CRUD delete.
- **Cloudflare R2 (7/7 PASS):** `PutObject` + temp cleanup, presigned `GET` inline, presigned `GET` attachment, `text/html` forced `attachment`, `DeleteObject` + post-delete `404`, blank key error handling, invalid credentials rejected (`InvalidArgument`).
- **HTTP API (29/29 checks — 43 total in suite):** `/`, `/health` + headers, CORS restriction, unknown route `404`, invalid token `400`, missing 5-char & 12-char tokens `404` (13-char token `400`), missing file `400`, bad expiry `400`, negative `maxViews` `400`, invalid alias `400`, spaces/`!` alias `400`, password > 72 chars `400`, oversized file `413`, unprotected upload + metadata + PNG QR + view 1/2/3 (`410`), password-protected upload + locked redaction + wrong password `401` (0 views consumed) + right password unlock & fetch + exhausted `410`, cleanup removes exhausted records & R2 objects, expired file `410` + cleanup removal, 0 leftover temp files.
- **Cleanup:** `MEDIA_SHARE_TEST` dropped; all test objects deleted from R2.

### D. Deep Edge-Case, Integrity & Concurrency Suite (`verify_deep.mjs` — 12/12 PASS)
1. Token generator: 200 unique valid 12-char tokens, no ambiguous characters (`0O1Il`).
2. **Concurrency:** 10 simultaneous `GET /api/files/:token/content` calls on `maxViews=3` → **3 × `200`, 7 × `410`, DB `currentViews === 3`**.
3. Legacy 5-char token (`AbC23`): metadata, QR, content URL, and R2 fetch all returned `200` with exact body.
4. Unlimited views (`maxViews=0`): 5 consecutive accesses `200`, `remainingViews === -1`, cleanup deleted exhausted siblings (`2`) and preserved active unlimited file.
5. All 7 dangerous MIME types forced `response-content-disposition: attachment`.
6. **Binary integrity:** 256 KB random buffer uploaded & downloaded through R2 → exact **SHA-256 match**.
7. Path traversal filename `../../etc/passwd?a=<b>&c.txt` → sanitized to `passwd_a__b__c.txt`.
8. All 3 expiry windows accurate within milliseconds (`TEN_MINUTES: +23ms`, `ONE_HOUR: +15ms`, `TWENTY_FOUR_HOURS: +15ms`).
9. Password boundaries: 72-char accepted, `?password=` query fallback works, whitespace-only `"   "` treated as unprotected.
10. Alias boundaries: 40-char accepted, 41-char rejected (`400`), `--My--File--` normalized to `my-file`.
11. Temp directory clean (`0` leftover files).
12. `globalErrorHandler`: structured JSON error (`errorStack` verified omitted under `NODE_ENV=production`).
- **Cleanup:** `deletedKeys=12/12`, dropped `MEDIA_SHARE_TEST`.

### E. Browser End-to-End QA (`http://localhost:15173` → `http://localhost:18081` → `MEDIA_SHARE_TEST` → R2)
- Upload page render, `/nonexist1234` friendly error state, `/this/is/not/a/route` 404 route → **PASS**.
- Upload `qa-e2e.png` (expiry `10 min`, `3 views`, alias `qa-browser`, password `TestPass123!`), Share QR dialog PNG render (`192×192`) → **PASS**.
- Locked share state redacts filename & URLs, shows `Size · Hidden` (post-fix), empty/wrong password inline errors & clear-on-type (post-fix), unlock reveals `qa-e2e.png` & `Size · 70 B` → **PASS**.
- R2 image preview (`457×457`) decrements `3 views left → 2 views left` → **PASS**.
- View exhaustion transitions UI to `Link unavailable` / `0 remaining`, and backend `node-cron` auto-cleaned the record & R2 object → **PASS**.
- Re-verification after `DownloadPage.tsx` fixes: **0 console errors, 0 failed network requests**.

### F. Blocked / Not Verified Items
- **Live AWS S3 operations:** `BLOCKED / NOT VERIFIED` — AWS credentials intentionally unconfigured; Cloudflare R2 is the active provider.
- **Browser-initiated cross-origin R2 file download completion:** `BLOCKED / NOT VERIFIED` in browser automation — sandbox policy blocked redirecting back from `r2.cloudflarestorage.com` to `localhost`. Direct presigned HTTP `GET` download (`attachment`) passed.
- **Full Git history secret scan:** Not executed (only tracked paths and current tracked file contents scanned).
- **Automated frontend test suite:** None configured in `frontend/package.json` (no Vitest/Playwright).

---

## 8. Bugs Identified & Fixed

| # | Location | Root Cause | Fix & Verification |
| --- | --- | --- | --- |
| 1 | `frontend/tsconfig.app.json` | `"types": []` excluded Vite's `vite/client` types (`ImportMeta.env`, CSS imports) | Changed to `"types": ["vite/client"]`; `npm run build` passes |
| 2 | `frontend/src/pages/DownloadPage.tsx` | Wrong password returns HTTP `200` (`passwordVerified: false`), so `loadMetadata` showed no error | Added `passwordError` state with `role="alert"` inline feedback clearing on input; browser-verified |
| 3 | `frontend/src/pages/DownloadPage.tsx` | Redacted `sizeBytes: 0` rendered as `Size · 0 B` on locked files | Renders `"Hidden"` when `locked`; browser-verified |
| 4 | `frontend/src/pages/DownloadPage.tsx` | `Copy URL` and `Show QR code` buttons stayed rendered on `/nonexist1234` | Hidden when `currentError && !currentMetadata`; browser-verified |
| 5 | `README.md` | Unresolved merge conflict markers committed in `067d69f` | Resolved conflict and updated all 14 required sections |
| 6 | `.gitignore` (root) | Missing root ignore rules for root-level `.env` / build / upload files | Added root `.gitignore` preserving `!.env.example` |

---

## 9. Non-Blocking Code Quality & Tech Debt Observations

These items were intentionally left unchanged to keep the QA diff minimal:

1. `frontend/src/api/client.ts:6` logs `console.log("API Base URL:", API_BASE_URL)` on startup and retains a commented-out `defaultApiBaseUrl` block (lines 248–251).
2. `frontend/src/api/files.ts` trims passwords before sending (`.trim()`), so passwords relying on leading/trailing spaces are altered.
3. `frontend/src/pages/UploadPage.tsx` view-limit selector provides `1`, `3`, `10`, and `Unlimited` (no `2 views` option), and the alias preview uses a 5-character placeholder ID (`randomAlias()`) while backend tokens are 12 characters.
4. `frontend/src/pages/DownloadPage.tsx` triggers downloads with `window.location.href = url` immediately before `await loadMetadata(password)`, which can race with browser navigation cancellation on some clients.
5. `backend/src/controllers/SharedFileController.js:47-50` declares an unused `DANGEROUS_MIME_TYPES` set (actual enforcement happens in `FileStorageService.js`).
6. `backend/scripts/migrate-to-s3.js:107` exits with code `0` even if `failed > 0`, and line `54` checks `err.name !== "NotFound"` (AWS SDK v3 R2/S3 may also expose `$metadata.httpStatusCode === 404`).

---

## 10. Operational & GitHub Readiness Checklist

- [x] Root `.gitignore`, `backend/.gitignore`, and `frontend/.gitignore` protect `.env` files while keeping `.env.example`.
- [x] No tracked `.env` secrets or obvious hardcoded credentials in current tracked files.
- [x] `git diff --check` clean; zero merge conflict markers.
- [x] `README.md` covers architecture, setup, env vars, demo steps, QA evidence, limitations, and 4 genuine Code0 activities.
- [x] `MEDIA_SHARE` untouched; `MEDIA_SHARE_TEST` dropped; all test R2 objects removed.
- [ ] Before deploying to production: set `NODE_ENV=production`, configure exact production `APP_PUBLIC_BASE_URL` (CORS) and `APP_API_BASE_URL`, verify a real browser download in a non-sandboxed browser, and optionally scan Git history with a secret scanner.

---

## 11. Concise Technical Walkthrough Notes (Q&A)

- **Why store file bytes in R2/S3 instead of MongoDB?** MongoDB is suited for indexed metadata, expiry queries, and atomic view counters; object storage handles large binary files cheaply and serves them directly via short-lived presigned URLs without tying up Node.js memory/bandwidth.
- **How does switching between AWS S3 and Cloudflare R2 work?** Only `STORAGE_PROVIDER` and that provider's env vars change. Both speak the S3 API via AWS SDK v3; R2 sets `region: "auto"`, `forcePathStyle: true`, and either a derived account endpoint or explicit `R2_ENDPOINT`.
- **How are concurrent downloads prevented from exceeding `maxViews`?** `findOneAndUpdate` puts `currentViews: { $lt: maxViews }` inside the query filter alongside `{ $inc: { currentViews: 1 } }`, making the check-and-increment atomic in MongoDB (verified with 10 simultaneous requests on `maxViews=3` → exactly 3 succeeded, 7 got `410`).
- **What happens if object deletion fails during cleanup?** The MongoDB record is intentionally **not** deleted unless `FileStorageService.deleteQuietly()` returns `true`, so the next `node-cron` run automatically retries deleting the orphaned cloud object.
- **How are old 5-character links kept working after upgrading to 12-character tokens?** `generateFileToken()` always outputs 12-char tokens, while `isValidFileToken()` accepts either 5 or 12 alphanumeric characters (`^[A-Za-z0-9]{5}(?:[A-Za-z0-9]{7})?$`).
