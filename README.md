# Media Share

Temporary media sharing application with anonymous uploads, secure links, expiry windows, optional passwords, previews, downloads, QR sharing, and scheduled cleanup.

## Projects

- `frontend`: React + Vite client
- `backend`: Node.js/Express API used by the current frontend integration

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
npm run start
```

Required env vars:

```env
PORT=8081
NODE_ENV=production
MONGO_URI=mongodb://localhost:27017/media-share
APP_PUBLIC_BASE_URL=http://localhost:5173
APP_API_BASE_URL=http://localhost:8081
APP_MAX_FILE_SIZE=10485760
APP_CLEANUP_CRON=0 */2 * * * *
STORAGE_PROVIDER=aws
AWS_ACCESS_KEY_ID=
AWS_SECRET_ACCESS_KEY=
AWS_REGION=
AWS_BUCKET_NAME=
R2_ACCOUNT_ID=
R2_ACCESS_KEY_ID=
R2_SECRET_ACCESS_KEY=
R2_BUCKET_NAME=
# Optional; defaults to https://<R2_ACCOUNT_ID>.r2.cloudflarestorage.com
R2_ENDPOINT=
```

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

## AI Development Experience – Code0

The following activities were completed with Code0 during this project.

### 1. Understanding the project structure

- **Task:** Identify the frontend/backend architecture, dependencies, and configuration.
- **Code0 assistance:** Inspected the repository structure, README files, and package manifests.
- **Independent review:** No separate developer verification is recorded in this session; Code0 checked the summary against the checked-out project files.
- **Outcome:** Confirmed a React/Vite TypeScript frontend and an Express/Mongoose backend with S3 file storage. No files were changed during the analysis.

### 2. Tracing the frontend sharing workflow

- **Task:** Understand upload, routing, and shared-file access in the UI.
- **Code0 assistance:** Reviewed the React routes, upload/download pages, API client, and file API helpers.
- **Independent review:** No separate developer verification is recorded in this session; Code0 traced the behavior through the source files.
- **Outcome:** Mapped the upload settings, share-link and QR flows, password prompt, preview, and download behavior.

### 3. Tracing backend APIs and persistence

- **Task:** Understand file API handling, MongoDB metadata, storage, and cleanup.
- **Code0 assistance:** Reviewed the Express routes, controllers, services, Mongoose model, storage integration, and cleanup job.
- **Independent review:** No separate developer verification is recorded in this session; Code0 checked the documented API summary against the backend source.
- **Outcome:** Confirmed the upload, metadata, content-access, and QR endpoints; MongoDB stores file metadata while S3-compatible object storage holds file bytes. Preview/download access increments the view count, and scheduled cleanup removes expired or exhausted files.

### 4. Adding provider-selectable object storage

- **Task:** Support AWS S3 and Cloudflare R2 through `STORAGE_PROVIDER`.
- **Code0 assistance:** Refactored shared storage configuration and the AWS SDK v3 client, added provider-configuration tests, and documented the environment setup.
- **Verification:** Checked the implementation and examples against the backend configuration and storage-service callers. `cd backend && node --test` passed all 6 tests, and the planned JavaScript syntax checks passed.
- **Outcome:** AWS remains the default; R2 uses the S3-compatible API, provider-specific configuration validation, and an account-derived or custom endpoint. Live provider operations were not tested because no cloud credentials were used.

### 5. Improving sharing and upload reliability

- **Task:** Prevent stale share-page state, make storage cleanup retryable, retain compatibility while strengthening new link tokens, and add upload progress/cancellation.
- **Code0 assistance:** Isolated the download page by token, added backend access/cleanup/token regression tests, preserved metadata when object deletion fails, and implemented progress and cancellation in the upload flow.
- **Verification:** `cd backend && node --test` passed 13 tests and `cd frontend && npm run lint` passed. The frontend build remains blocked by missing `ImportMeta.env` declarations and the unresolved `./index.css` import in the existing frontend setup.
- **Outcome:** Existing five-character links remain accepted; new links use 12-character tokens with duplicate-key retry. Cleanup can retry failed object deletions. Upload cancellation stops the browser request but may race server-side completion, which the UI communicates.
