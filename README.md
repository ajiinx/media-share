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
- **Code0 assistance:** Updated provider configuration, the shared AWS SDK v3 S3 client, the storage migration script, provider tests, and environment documentation.
- **My independent verification:** No separate developer-run verification was recorded. Code0 ran `cd backend && node --test` (6 tests passed) and the planned backend syntax checks; live AWS/R2 operations were not tested.
- **Outcome:** AWS remains the default and R2 can be selected with provider-specific configuration and an account-derived or custom endpoint. No new dependency was added.
