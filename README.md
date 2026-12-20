# Media Share

Temporary media sharing application with anonymous uploads, shareable links, expiry windows, view limits, optional password protection, previews, downloads, QR sharing, and scheduled cleanup.

## Problem Statement

Sharing temporary files or media quickly often requires creating accounts, keeping permanent cloud links online, or manually remembering to delete sensitive files later. Media Share solves this by letting users upload a file without an account, apply automatic expiry and view limits (with optional password protection and custom aliases), share it via link or QR code, and rely on scheduled cleanup to delete expired or exhausted metadata and stored objects automatically.

## Projects

- `frontend`: React + Vite TypeScript client
- `backend`: Node.js/Express REST API backed by MongoDB and S3-compatible object storage

## Features and Functionality

- Anonymous file upload with drag-and-drop or file picker, upload progress bar, and cancellation.
- Configurable expiry (`10 minutes`, `1 hour`, `24 hours`) and view limits (`1`, `3`, `10`, or unlimited).
- Optional password protection (bcrypt-hashed on the backend) and optional custom URL alias.
- Shareable short links using 12-character collision-safe tokens (legacy 5-character tokens remain supported), plus generated PNG QR codes.
- File access page with countdown timer, remaining-views indicator, inline image/video previews, and direct downloads via short-lived presigned URLs.
- Automatic background cleanup (`node-cron`) that removes expired or view-exhausted records and objects; MongoDB records are retained if object deletion fails so cleanup can retry.
- Configurable object storage supporting **AWS S3** and **Cloudflare R2** via `STORAGE_PROVIDER` using AWS SDK v3, with no application code changes needed to switch providers.
- Security hardening including Helmet headers, CORS origin restriction, global and upload rate limiting, `express-validator` request validation, `Cache-Control: no-store` on sensitive responses, and forced `attachment` disposition for dangerous MIME types (e.g., HTML, SVG, JS, XML).

## Technologies Used

- **Frontend:** React 19, TypeScript, Vite 7, React Router 7, Tailwind CSS 4, Radix UI / shadcn components, Lucide icons, Sonner toasts.
- **Backend:** Node.js, Express 4, Multer, `express-validator`, Helmet, `express-rate-limit`, `bcrypt`, `node-cron`, `qrcode`.
- **Database:** MongoDB with Mongoose 8.
- **Object Storage:** AWS SDK for JavaScript v3 (`@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner`), compatible with AWS S3 and Cloudflare R2.
- **Testing:** Node.js built-in test runner (`node --test`), `node --check`, Vite/TypeScript build, and ESLint.

## Application Architecture

```text
React + Vite Frontend (VITE_API_BASE_URL)
        │  HTTP / JSON / multipart uploads
        ▼
Express API (Helmet, CORS, rate-limit, express-validator, Multer)
   ├── SharedFileService ──► MongoDB (Mongoose: metadata, expiry, view counts, bcrypt passwordHash)
   ├── FileStorageService ─► AWS SDK v3 S3Client (STORAGE_PROVIDER=aws | r2)
   │                             ├── PutObject (upload) / DeleteObject (cleanup)
   │                             └── Presigned GetObject URL (15-min expiry, inline or attachment)
   ├── QRCode generator ──► PNG QR image for the public share URL
   └── Cleanup Scheduler ──► node-cron job removing expired / exhausted objects + DB records
```

- MongoDB stores metadata only (`name`, `token`, `alias`, `storageKey`, `contentType`, `sizeBytes`, `expiryTime`, `maxViews`, `currentViews`, `passwordHash`); file bytes live in the selected S3-compatible object store.
- View consumption uses an atomic `findOneAndUpdate` check so concurrent requests cannot exceed `maxViews`.
- Locked password-protected metadata responses redact `name`, `sizeBytes`, `previewUrl`, and `downloadUrl`.

## Project Structure

```text
.
├── .gitignore                 # Root ignore rules for secrets, deps, builds, uploads
├── README.md
├── backend/
│   ├── .env.example           # Placeholder backend environment variables
│   ├── server.js              # Entry point (DB connect, cron start, graceful shutdown)
│   ├── scripts/
│   │   └── migrate-to-s3.js   # Local-file migration utility
│   ├── src/
│   │   ├── app.js             # Express app, Helmet, CORS, rate limit, routes, errors
│   │   ├── config/            # config.js, db.js, storageConfig.js
│   │   ├── controllers/       # SharedFileController.js
│   │   ├── middlewares/       # globalErrorHandler.js
│   │   ├── models/            # SharedFile.js Mongoose schema
│   │   ├── routes/            # fileRoutes.js
│   │   ├── scheduler/         # cleanupJob.js
│   │   ├── services/          # FileStorageService.js, SharedFileService.js
│   │   └── utils/             # fileToken.js
│   └── test/
│       ├── sharedFileService.test.js
│       └── storageConfig.test.js
└── frontend/
    ├── .env.example           # Placeholder frontend environment variables
    ├── tsconfig.app.json      # TypeScript config (includes vite/client types)
    └── src/
        ├── api/               # client.ts (upload progress/cancel), files.ts
        ├── components/        # UI primitives, share cards, QR dialog
        ├── hooks/             # use-countdown.ts
        ├── lib/               # clipboard & formatting helpers
        ├── pages/             # UploadPage.tsx, DownloadPage.tsx
        └── types/             # TypeScript API response types
```

## Installation Instructions

**Prerequisites:** Node.js 20+, npm 10+, a MongoDB database (local or Atlas), and a Cloudflare R2 or AWS S3 bucket.

1. Clone the repository and enter the project directory.
2. Install backend dependencies:
   ```bash
   cd backend
   npm install
   ```
3. Install frontend dependencies:
   ```bash
   cd ../frontend
   npm install
   ```
4. Return to the project root:
   ```bash
   cd ..
   ```

## Environment Variable Configuration

Copy each `.env.example` file to `.env` and fill in your own test/local values. **Never commit `.env` files or real credentials.**

### Backend (`backend/.env`, from `backend/.env.example`)

| Variable | Required | Description |
| --- | --- | --- |
| `PORT` | No (default `8081`) | Express server port |
| `NODE_ENV` | No (default `development`) | Runtime environment (`development` includes error stacks) |
| `MONGO_URI` | Yes | MongoDB connection string (use an isolated test database for QA) |
| `APP_PUBLIC_BASE_URL` | Yes | Frontend origin for CORS and generated share URLs (use a single origin with no trailing slash, e.g. `http://localhost:5173`) |
| `APP_API_BASE_URL` | Yes | Public base URL of the backend API (used in metadata/QR URLs) |
| `APP_MAX_FILE_SIZE` | No (default `52428800`) | Max upload size in bytes (example uses `10485760`, 10 MB) |
| `APP_CLEANUP_CRON` | No (default `0 */2 * * * *`) | 6-field `node-cron` schedule (with seconds) for cleanup |
| `STORAGE_PROVIDER` | No (default `aws`) | Storage backend selector: `aws` or `r2` |
| `AWS_ACCESS_KEY_ID` | When `STORAGE_PROVIDER=aws` | AWS IAM access key ID |
| `AWS_SECRET_ACCESS_KEY` | When `STORAGE_PROVIDER=aws` | AWS IAM secret access key |
| `AWS_REGION` | When `STORAGE_PROVIDER=aws` | AWS S3 bucket region |
| `AWS_BUCKET_NAME` | When `STORAGE_PROVIDER=aws` | AWS S3 bucket name |
| `R2_ACCOUNT_ID` | When `STORAGE_PROVIDER=r2` (unless `R2_ENDPOINT` set) | Cloudflare account ID used to derive `https://<R2_ACCOUNT_ID>.r2.cloudflarestorage.com` |
| `R2_ACCESS_KEY_ID` | When `STORAGE_PROVIDER=r2` | Cloudflare R2 S3-compatible access key ID |
| `R2_SECRET_ACCESS_KEY` | When `STORAGE_PROVIDER=r2` | Cloudflare R2 S3-compatible secret access key |
| `R2_BUCKET_NAME` | When `STORAGE_PROVIDER=r2` | Cloudflare R2 bucket name |
| `R2_ENDPOINT` | Optional (`r2`) | Custom HTTP/HTTPS S3-compatible endpoint override |

Only the selected provider's credentials are validated and required at startup. Switching between AWS S3 and Cloudflare R2 requires only changing `STORAGE_PROVIDER` and setting that provider's variables.

### Frontend (`frontend/.env`, from `frontend/.env.example`)

```env
VITE_API_BASE_URL=http://localhost:8081
VITE_PUBLIC_BASE_URL=http://localhost:5173
VITE_NODE_ENV=development
```

## Running Frontend and Backend

1. Create both environment files from the templates:
   ```bash
   cp backend/.env.example backend/.env
   cp frontend/.env.example frontend/.env
   ```
2. Fill in `backend/.env` with your MongoDB URI (`MONGO_URI`) and credentials for the selected storage provider (`STORAGE_PROVIDER=r2` with `R2_*`, or `STORAGE_PROVIDER=aws` with `AWS_*`). Keep `APP_PUBLIC_BASE_URL=http://localhost:5173` (no trailing slash) and `APP_API_BASE_URL=http://localhost:8081`.
3. Fill in `frontend/.env` with:
   ```env
   VITE_API_BASE_URL=http://localhost:8081
   VITE_PUBLIC_BASE_URL=http://localhost:5173
   VITE_NODE_ENV=development
   ```
4. Start the backend **from inside `backend/`** (so `dotenv` loads `.env` and Multer uses `backend/uploads/temp`):
   ```bash
   cd backend
   npm run dev
   ```
   (Use `npm start` for a non-watching Node process.)
5. In a second terminal, start the frontend:
   ```bash
   cd frontend
   npm run dev
   ```
6. Open `http://localhost:5173` in a browser.

Health checks: `GET http://localhost:8081/health` and `GET http://localhost:8081/`.

### API Summary

- `POST /api/files` — upload a file (`multipart/form-data`: `file`, optional `expiry`, `maxViews`, `alias`, `password`)
- `GET /api/files/:token` — fetch metadata (optional `X-File-Password` header or `password` query parameter)
- `GET /api/files/:token/content?download=true|false` — atomically consume a view and return a 15-minute presigned object URL
- `GET /api/files/:token/qr` — return a PNG QR code image for the public share URL

## Screenshots and Demonstration Instructions

No screenshots or recordings are committed in the repository. To demonstrate the application locally:

1. Start both servers against isolated test services using the instructions above.
2. On `/`, drag or pick a file, expand **Security & Link Settings**, choose expiry, view limit, optional alias, and optional password, then click **Generate secure link**.
3. Open **Show QR Code** to verify the PNG QR dialog.
4. Open the generated share URL in a browser tab:
   - Try submitting an empty or wrong password to verify inline error feedback.
   - Verify the **Size** tile reads `Hidden` while locked.
   - Unlock with the correct password to reveal metadata, preview/download buttons, and remaining views.
   - Click **Preview** to render an image/video from the presigned storage URL, or **Download** to download it as an attachment.
   - Repeat access until views are exhausted to observe the `Link unavailable` / `0 remaining` state and subsequent scheduled cleanup.

## Testing and Quality Assurance

All live database, storage, and end-to-end checks were run in an **isolated test database (`MEDIA_SHARE_TEST`)** so the empty `MEDIA_SHARE` database remained untouched; test records, test R2 objects, and `MEDIA_SHARE_TEST` were removed afterward. No real credentials are committed or printed.

### Verified Checks

| Area | Check / Command | Result |
| --- | --- | --- |
| Backend unit tests | `node --test backend/test/*.test.js` (post-merge `067d69f`) | **PASS** — 13 passed, 0 failed (7 in `sharedFileService.test.js`, 6 in `storageConfig.test.js`) |
| Backend syntax checks | `node --check` on `fileRoutes.js`, `FileStorageService.js`, `SharedFileService.js`, `fileToken.js` (plus prior 10-file check) | **PASS** |
| Provider config switching | `getStorageConfig()` matrix + `config.js` startup with `STORAGE_PROVIDER=aws` (no creds) and `STORAGE_PROVIDER=gcs` | **PASS** — fails fast with exit code `1` and clear errors; defaults to AWS; accepts valid R2/AWS configs |
| Frontend build & lint | `npm --prefix frontend run build && npm --prefix frontend run lint` (post-merge and after `DownloadPage.tsx` fixes) | **PASS** — TypeScript + Vite bundle and ESLint pass with 0 errors |
| MongoDB Atlas (`MEDIA_SHARE_TEST`) | Connect, missing-field & `name` maxlength `ValidationError`, unique `token` duplicate `code=11000`, CRUD create/read/atomic `$inc` update/delete | **PASS** (7/7 checks; database dropped after testing) |
| Live Cloudflare R2 (`STORAGE_PROVIDER=r2`) | `PutObject` + temp cleanup, presigned `GET` inline & attachment, `text/html` forced `attachment`, `DeleteObject` + post-delete `404`, blank key error, invalid credentials rejected (`InvalidArgument`) | **PASS** (7/7 checks; all test objects deleted) |
| Live HTTP API | `/`, `/health`, Helmet & draft-7 `RateLimit-*` headers, CORS allow/deny, unknown route `404`, invalid token `400`, missing 5-char & 12-char tokens `404`, 13-char token `400`, missing file/bad expiry/negative `maxViews`/invalid alias/password > 72 chars `400`, oversized file `413`, upload + metadata + PNG QR + presigned preview/download + exhausted `410`, password-protected flow (redacted metadata, wrong password `401` with 0 view consumption, right password unlock & bytes, exhausted `410`), expired file `410`, cleanup deleting expired & exhausted DB docs + R2 objects, 0 leftover temp files | **PASS** (43/43 checks — initial test script used a 13-char missing token which returned `400`; 5-char and 12-char missing tokens were then confirmed `404`) |
| Browser E2E (`http://localhost:15173` → `:18081` → `MEDIA_SHARE_TEST` → R2) | Upload page render, `/nonexist1234` error UI, `/this/is/not/a/route` 404, `qa-e2e.png` upload with alias/password/expiry/3 views, QR dialog PNG render (`192×192`), locked metadata redaction, unlock with password, R2 image preview (`457×457`) + view decrement (`3 → 2`), exhaustion state (`Link unavailable` / `0 remaining`), and `node-cron` auto-cleanup | **PASS** (after fixing 3 `DownloadPage.tsx` bugs below; 0 console errors & 0 failed network requests on re-verification) |

### Blocked / Not Verified

- **Live AWS S3 operations:** **BLOCKED / NOT VERIFIED** — AWS credentials are intentionally not configured in this environment (`AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_BUCKET_NAME` are empty). Project currently uses Cloudflare R2; AWS configuration code and unit tests remain intact.
- **Browser-initiated R2 download completion:** **BLOCKED / NOT VERIFIED in browser automation** — the automated browser sandbox blocked the cross-origin redirect from `r2.cloudflarestorage.com` back to `localhost`. Direct HTTP `GET` on the backend-generated presigned `attachment` URL was verified separately (`200`, `Content-Disposition: attachment`).
- **Git history secret audit:** Only tracked filenames and current tracked content were checked (`backend/.env.example` and `frontend/.env.example` only; no obvious hardcoded secrets found). Full historical commit scanning was not performed.

### Bugs Identified and Fixed

1. **Frontend TypeScript build configuration (`frontend/tsconfig.app.json`):** `"types": []` excluded Vite's `vite/client` declarations (`ImportMeta.env` and CSS imports). Updated to `"types": ["vite/client"]`; production build passes.
2. **Silent wrong-password failure (`frontend/src/pages/DownloadPage.tsx`):** Because `GET /api/files/:token` returns HTTP `200` with `passwordVerified: false` on a wrong password, submitting an empty or incorrect password gave no feedback. Added `passwordError` state with `role="alert"` inline messages (`"Please enter the password."` / `"Incorrect password. Please try again."`) that clear on typing; verified in browser.
3. **Locked share page displayed `Size · 0 B` (`frontend/src/pages/DownloadPage.tsx`):** Backend redacts `sizeBytes` to `0` while locked, which rendered as `0 B`. Now displays `"Hidden"` while locked and the real byte size once unlocked; verified in browser.
4. **Header actions shown on missing-file error page (`frontend/src/pages/DownloadPage.tsx`):** `Copy URL` and `Show QR code` remained visible on `/nonexist1234`. Now hidden when `currentError && !currentMetadata`; verified in browser.
5. **Committed merge conflict markers (`README.md`):** Resolved unresolved `<<<<<<< HEAD` / `=======` / `>>>>>>> origin/code0/sharing-reliability-improvements` markers left from merge `067d69f`.

## Known Limitations

- Live AWS S3 object operations are unverified because no AWS test credentials are configured.
- Browser-initiated cross-origin file download completion was blocked by the browser automation sandbox's redirect policy (presigned download URLs were verified over HTTP).
- No automated frontend unit/component/E2E test suite (e.g., Vitest/Playwright) is configured in `frontend/package.json`.
- There are no user accounts or login sessions; share tokens act as bearer links with optional per-file passwords.
- Minor UI details left unchanged to keep scope minimal:
  - The upload page's view limit selector offers `1`, `3`, `10`, and `Unlimited` (no `2 views` option).
  - The alias preview in `UploadPage.tsx` shows a random 5-character placeholder ID while newly created backend tokens are 12 characters.
  - `DownloadPage.tsx` triggers downloads with `window.location.href = url` immediately before `loadMetadata()`, which can race with navigation cancellation if a browser aborts the request.
  - `SharedFileController.js` contains an unused `DANGEROUS_MIME_TYPES` constant (the enforced check lives in `FileStorageService.js`).

## Security and Repository Hygiene

- Root `.gitignore` added to guard `.env`, `.env.*` (except `!.env.example`), `node_modules/`, `dist/`, `uploads/`, logs, and local/editor files, complementing `backend/.gitignore` and `frontend/.gitignore`.
- Only `backend/.env.example` and `frontend/.env.example` exist among tracked environment files, containing placeholder/empty values only.
- A regex scan of tracked files found no obvious hardcoded AWS keys, MongoDB credentials, or bucket URLs.
- No production data was modified during testing.

## AI Development Experience — Code0 (`frigga.code0`)

The entries below are grounded in the repository's `.code0/tasks/` plan notes, git commits, and verified test runs. No developer actions are fabricated where none were recorded.

### 1. Adding Provider-Selectable Object Storage (AWS S3 & Cloudflare R2)

- **Development task:** Refactor storage configuration so the backend supports both AWS S3 and Cloudflare R2 via `STORAGE_PROVIDER` without modifying application code (`06c0535`, plan `6b2804351b66acaa64cf8fdd`).
- **How Code0 assisted:** Created `backend/src/config/storageConfig.js`, updated `FileStorageService.js` and `migrate-to-s3.js` to consume the shared AWS SDK v3 client config, added `backend/test/storageConfig.test.js`, and documented `STORAGE_PROVIDER`, `AWS_*`, and `R2_*` variables in `.env.example` and `README.md`.
- **What I independently reviewed/verified:** Reviewed `storageConfig.js` and `FileStorageService.js`; executed `node --test backend/test/storageConfig.test.js` (6/6 passed), startup failure checks (`STORAGE_PROVIDER=aws` missing creds and `gcs` invalid both exited `1`), and live Cloudflare R2 upload, presigned `GET` (inline/attachment/dangerous MIME), `DeleteObject` + `404`, and invalid-credential rejection. Live AWS S3 remains unverified (no credentials configured).
- **Actual final outcome:** AWS S3 remains the default provider, Cloudflare R2 works live via S3-compatible configuration with derived or custom endpoints, and no extra npm dependencies were added.

### 2. Sharing and Upload Reliability Improvements

- **Development task:** Prevent stale download-page state across token changes, add access/cleanup regression tests, retry failed object cleanup, strengthen generated tokens while keeping legacy compatibility, and add upload progress/cancellation (`7e77461`, merged in `067d69f`, plan `6b280d121e966c2ba1d62315`).
- **How Code0 assisted:** Keyed `DownloadFilePage` by token with request IDs, preserved MongoDB records when `deleteQuietly` fails in `SharedFileService.cleanupExpiredAndExhausted`, added `fileToken.js` (12-char tokens + collision retry + legacy 5-char regex), added `client.ts` XHR progress/cancellation support, and wrote 7 tests in `backend/test/sharedFileService.test.js`.
- **What I independently reviewed/verified:** After merging into `main`, ran all 13 backend unit tests (`13/13` passed), `node --check` on the 4 changed backend files, `frontend` build/lint, live API token-length checks (`5-char=404`, `12-char=404`, `13-char=400`), live cleanup tests, and browser E2E testing on `UploadPage` and `DownloadPage`.
- **Actual final outcome:** All 5 reliability improvements are integrated and passing unit/live checks; browser QA caught 3 UI/functional edge cases in `DownloadPage.tsx` (silent wrong password, `0 B` locked size, error-page header buttons), which were subsequently fixed and re-verified.

### 3. Fixing the Frontend TypeScript Production Build & Initial QA Doc

- **Development task:** Resolve TypeScript errors blocking `npm run build` and record initial evidence-based QA status (`187d42e`, plan `6b2814ee1e966c2ba1d6288b`).
- **How Code0 assisted:** Diagnosed `"types": []` in `frontend/tsconfig.app.json` excluding `vite/client` declarations (`ImportMeta.env` and CSS side-effect imports), updated it to `"types": ["vite/client"]`, and added the initial Testing and QA section to `README.md`.
- **What I independently reviewed/verified:** Re-ran `npm --prefix frontend run build` and `npm --prefix frontend run lint` on the merged codebase and again after subsequent `DownloadPage.tsx` fixes; both pass with 0 errors.
- **Actual final outcome:** Frontend production build and ESLint pass cleanly with zero runtime behavior changes from the tsconfig fix.

### 4. Assessment README & Security/Repository Hygiene Review

- **Development task:** Complete root `README.md` coverage, assess repository hygiene, and clearly distinguish verified results from unverified/blocked checks (`187d42e`, plan `6b2816891e966c2ba1d6297d`).
- **How Code0 assisted:** Drafted structured architecture, setup, limitation, and QA sections in `README.md` and checked tracked `.env` files and `.gitignore` coverage, flagging the missing root `.gitignore`.
- **What I independently reviewed/verified:** Found and resolved committed merge conflict markers in `README.md` (lines 192–214 from merge `067d69f`), added a root `.gitignore`, verified tracked files contain only `.env.example` templates with no obvious secrets, and updated `README.md` with actual live MongoDB Atlas (`MEDIA_SHARE_TEST`), Cloudflare R2, HTTP API, and browser E2E evidence.
- **Actual final outcome:** Documentation is conflict-free, accurate, and separates verified evidence from blocked items (live AWS S3 and sandbox-blocked browser download redirect).
