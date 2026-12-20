# Media Share

Temporary media sharing application with anonymous uploads, secure links, expiry windows, optional passwords, previews, downloads, QR sharing, and scheduled cleanup.

## Projects

- `frontend`: React + Vite client
- `backend`: Node.js/Express API used by the current frontend integration

## Features

- Anonymous file upload with configurable expiry and view limits.
- Optional password protection and custom link aliases.
- Shareable links, QR codes, image/video previews, and downloads.
- Scheduled removal of expired or exhausted files.
- AWS S3 or Cloudflare R2 object storage selected with `STORAGE_PROVIDER`.

## Technologies

- Frontend: React 19, TypeScript, Vite, React Router, Tailwind CSS.
- Backend: Node.js, Express, Multer, express-validator, Helmet, and express-rate-limit.
- Data: MongoDB through Mongoose.
- Object storage: AWS SDK for JavaScript v3 S3 client and presigner, compatible with AWS S3 and Cloudflare R2.

## Architecture

The React application calls the Express API using `VITE_API_BASE_URL`. Express validates and rate-limits upload and file-access requests. MongoDB stores file metadata, expiry and view counts, and password hashes; file bytes are stored in the selected S3-compatible object store. The backend returns short-lived presigned URLs for file access, and a scheduled job cleans up expired or exhausted records and objects.

## Project structure

```text
backend/
  scripts/       # Local-file migration utility
  src/config/    # Environment and database/storage configuration
  src/controllers/
  src/middlewares/
  src/models/    # Mongoose schemas
  src/routes/
  src/scheduler/ # Expired-file cleanup
  src/services/  # File metadata and object storage
  test/          # Backend configuration tests
frontend/
  src/api/       # API client and file endpoints
  src/components/
  src/hooks/
  src/pages/     # Upload and download views
  src/types/
```

## Current Production Path

The React frontend is configured to call the Node backend at `APP_API_BASE_URL` / `VITE_API_BASE_URL`.

## Frontend

```bash
cd frontend
npm install
npm run build
```

Required env vars:

```env
VITE_API_BASE_URL=http://localhost:8081
VITE_PUBLIC_BASE_URL=http://localhost:5173
```

## Node Backend

```bash
cd backend
npm install
npm run dev
```

Create `backend/.env` from `backend/.env.example`. The backend requires MongoDB, public/API URLs, and credentials for the selected storage provider. Configure `STORAGE_PROVIDER=aws` (or omit it to default to AWS) with the documented `AWS_*` values, or set `STORAGE_PROVIDER=r2` with the documented `R2_*` values. Do not commit `.env` files or real credentials.

## Run locally

1. Configure a **disposable local/test MongoDB database** and a test AWS S3 or R2 bucket; set their connection/credentials in `backend/.env`. Do not use production resources for testing.
2. Start the backend with `cd backend && npm install && npm run dev`.
3. Set `VITE_API_BASE_URL=http://localhost:8081` and `VITE_PUBLIC_BASE_URL=http://localhost:5173` in `frontend/.env`.
4. Start the frontend in a second terminal with `cd frontend && npm install && npm run dev`.
5. In the browser, select a file, choose expiry/view limits, optionally set a password, upload, then open the returned share link to try metadata, password unlock, preview/download, and QR sharing.

There are no screenshots or recorded browser demonstrations in this repository. The steps above describe how to try the application locally; they are not evidence that the full workflow has been tested.

## Security and repository hygiene

- `backend/.gitignore` and `frontend/.gitignore` ignore `.env` files and generated directories. The two example environment files contain placeholders.
- A tracked-filename check found the two `.env.example` files only; this does not audit Git history or prove credentials were never committed.
- The repository has no root `.gitignore`; root-level secret/config files are not covered by the nested ignore rules.
- The application has no user accounts or authentication. A share token is a bearer link; optional file passwords are checked by the backend.

## Known limitations

- MongoDB CRUD and connectivity, HTTP API requests, browser interactions, AWS/R2 object operations, and full frontend-to-backend workflows have not been verified in an isolated test environment.
- No frontend interaction or end-to-end testing framework is configured.
- The frontend and backend must be configured with matching URLs, CORS origins, database and selected object-storage settings.
- The README's local demo requires user-provided test MongoDB and storage resources; live provider credentials are not included.

## Screenshots and demonstration

No screenshots or video are currently included. Use the local run steps above to demonstrate the upload, generated link/QR, password prompt, preview, and download flows after configuring isolated test services.

Health checks:

- `GET /health`
- `GET /`

## API Summary

- `POST /api/files` uploads a file
- `GET /api/files/{token}` returns metadata
- `GET /api/files/{token}/content?download=true|false` returns a short-lived presigned object URL
- `GET /api/files/{token}/qr` returns a QR code image

## Production Notes

- CORS must include the frontend origin.
- File and request limits are enforced by the backend.
- Expired or exhausted files are removed by the cleanup job.
- File objects are stored in AWS S3 or Cloudflare R2 using the AWS SDK v3 S3 API. Set `STORAGE_PROVIDER=aws` (the default) and supply `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION`, and `AWS_BUCKET_NAME`; or set `STORAGE_PROVIDER=r2` and supply `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, and `R2_BUCKET_NAME`. `R2_ENDPOINT` is optional and overrides the endpoint derived from the account ID. Only the selected provider's credentials are required.

## Testing and Quality Assurance

### Testing environment

- Frontend: Vite production build and ESLint using the dependencies declared in `frontend/package.json`.
- Backend: Node.js built-in test runner and `node --check`; tests use in-memory configuration values and do not connect to MongoDB or object storage.
- Environment examples: `frontend/.env.example` and `backend/.env.example`. No real credentials or production data were used.

### Frontend testing

- **Executed:** `cd frontend && npm run build` — passed after the TypeScript configuration fix; Vite produced the production bundle.
- **Executed:** `cd frontend && npm run lint` — passed.
- **Not executed:** Browser startup, route navigation, responsive behavior, form interactions, and frontend-to-API workflows were not manually or automatically tested. There is no frontend interaction test suite configured.

### Backend API and database testing

- **Backend automated tests:** `cd backend && node --test` — 6 passed, 0 failed. These tests cover AWS/R2 storage configuration selection and validation, not HTTP requests or storage operations.
- **Syntax checks:** `node --check` passed for all 10 checked backend JavaScript files: the server entry point and the app, routes, controller, services, config, model, and scheduler modules.
- **API routes:** Upload (`POST /api/files`), metadata (`GET /api/files/{token}`), content URL (`GET /api/files/{token}/content`), QR (`GET /api/files/{token}/qr`), and health endpoints were inspected in source but not exercised over HTTP.
- **MongoDB:** Connectivity, create/read/update/delete operations, schema rejection, and database failure behavior were **not tested**. No database connection was made, and no data was changed.
- **Authentication/authorization:** There is no user authentication or account CRUD; file access uses a share token and optional password. These behaviors were not verified through live requests.

### File storage and integration testing

- **Configuration verified by tests:** AWS is selected by default; R2 selection, derived/custom endpoints, unsupported providers, and missing selected-provider settings are covered.
- **AWS S3 and Cloudflare R2 operations:** Upload, retrieval, presigned URL access, and deletion were **not tested** against either provider; no live credentials or buckets were used.
- **End-to-end workflows:** Upload through React → Express → MongoDB/object storage → share/download were **not tested**. No user data or production files were accessed or deleted.

### Bug identified and fixed

- The frontend TypeScript app configuration set `"types": []`, preventing Vite's client declarations from supplying `ImportMeta.env` and stylesheet side-effect module types. This caused the production build to fail. Setting it to `"types": ["vite/client"]` fixed the reported type errors; the subsequent production build passed.

### Known limitations and final summary

- Live MongoDB, AWS/R2, HTTP API, browser interaction, and end-to-end testing remain outstanding and require a confirmed isolated test environment.
- The backend suite contains **6 automated test cases**. It passed on both runs (**12 passing test executions, 0 failed**). In final verification, the frontend build, frontend lint, and backend syntax checks also passed. The initial frontend build failed with the TypeScript declaration issue above and passed after the fix.
- The tracked-path check found only `backend/.env.example` and `frontend/.env.example` among environment/credential-like filenames. This filename check does not inspect Git history or prove that secrets were never committed.

## AI Development Experience – Code0

The entries below reflect Code0 activities confirmed in the project conversation and current repository. No independent developer verification is claimed where none was recorded.

### 1. Analyzing the existing application

- **Task:** Understand the existing frontend/backend structure, dependencies, and configuration before proposing changes.
- **Code0 assistance:** Inspected the project tree, READMEs, and package manifests.
- **My independent verification:** No separate developer verification was recorded; this was a read-only analysis.
- **Outcome:** Identified a React/Vite TypeScript client and an Express/Mongoose API using S3-compatible object storage. No project files were changed for this activity.

### 2. Tracing the frontend sharing workflow

- **Task:** Follow how users upload files and open shared links.
- **Code0 assistance:** Reviewed `App.tsx`, `UploadPage.tsx`, `DownloadPage.tsx`, and the frontend API helpers.
- **My independent verification:** No separate developer verification was recorded; Code0 traced these flows through the source.
- **Outcome:** Mapped upload settings, QR/link sharing, password entry, preview, and download interactions.

### 3. Tracing backend APIs and persistence

- **Task:** Understand how file API requests, metadata, storage, and expiry cleanup are handled.
- **Code0 assistance:** Traced the Express routes through controllers and services to the Mongoose model, object storage, and cleanup scheduler.
- **My independent verification:** No separate developer verification was recorded; Code0 checked the API summary against the backend source.
- **Outcome:** Mapped upload, metadata, content-access, and QR endpoints; MongoDB stores file metadata, while the object store holds file bytes.

### 4. Adding provider-selectable object storage

- **Task:** Support AWS S3 and Cloudflare R2 through `STORAGE_PROVIDER`.
<<<<<<< HEAD
- **Code0 assistance:** Updated provider configuration, the shared AWS SDK v3 S3 client, the storage migration script, provider tests, and environment documentation.
- **My independent verification:** No separate developer-run verification was recorded. Code0 ran `cd backend && node --test` (6 tests passed) and the planned backend syntax checks; live AWS/R2 operations were not tested.
- **Outcome:** AWS remains the default and R2 can be selected with provider-specific configuration and an account-derived or custom endpoint. No new dependency was added.

### 5. Fixing the frontend TypeScript production build

- **Task:** Resolve TypeScript errors blocking the Vite production build.
- **Code0 assistance:** Identified that the app TypeScript configuration excluded Vite's client declarations and enabled `vite/client` types.
- **My independent verification:** No separate developer-run verification was recorded. Code0 reran `cd frontend && npm run build`, which passed and generated the production bundle.
- **Outcome:** The build now type-checks Vite environment variables and CSS side-effect imports; this compile-time change does not add runtime functionality.
=======
- **Code0 assistance:** Refactored shared storage configuration and the AWS SDK v3 client, added provider-configuration tests, and documented the environment setup.
- **Verification:** Checked the implementation and examples against the backend configuration and storage-service callers. `cd backend && node --test` passed all 6 tests, and the planned JavaScript syntax checks passed.
- **Outcome:** AWS remains the default; R2 uses the S3-compatible API, provider-specific configuration validation, and an account-derived or custom endpoint. Live provider operations were not tested because no cloud credentials were used.

### 5. Improving sharing and upload reliability

- **Task:** Prevent stale share-page state, make storage cleanup retryable, retain compatibility while strengthening new link tokens, and add upload progress/cancellation.
- **Code0 assistance:** Isolated the download page by token, added backend access/cleanup/token regression tests, preserved metadata when object deletion fails, and implemented progress and cancellation in the upload flow.
- **Verification:** `cd backend && node --test` passed 13 tests and `cd frontend && npm run lint` passed. The frontend build remains blocked by missing `ImportMeta.env` declarations and the unresolved `./index.css` import in the existing frontend setup.
- **Outcome:** Existing five-character links remain accepted; new links use 12-character tokens with duplicate-key retry. Cleanup can retry failed object deletions. Upload cancellation stops the browser request but may race server-side completion, which the UI communicates.
>>>>>>> origin/code0/sharing-reliability-improvements
