# Media Share Backend

Node.js/Express API for the media share application.

## Stack

- Node.js 20+
- Express
- MongoDB via Mongoose
- Multer for uploads
- Helmet, CORS, and rate limiting for basic hardening

## Environment

Create a `.env` file from `.env.example`:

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

File objects are stored in AWS S3 or Cloudflare R2 through the AWS SDK v3 S3 API. Set `STORAGE_PROVIDER=aws` (the default) and the `AWS_*` values for AWS, or set `STORAGE_PROVIDER=r2` and provide `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, and `R2_BUCKET_NAME`. `R2_ENDPOINT` is optional and overrides the endpoint derived from the account ID. Only the selected provider's credentials are required.

## Run

```bash
npm install
npm run dev
```

## Production Checkpoints

- `GET /` returns a basic readiness response.
- `GET /health` returns `{"success":true,"status":"ok"}` for health checks.
- CORS must include the frontend origin via `APP_PUBLIC_BASE_URL`.
- File uploads are capped by `APP_MAX_FILE_SIZE`.
- Cleanup runs on the cron defined by `APP_CLEANUP_CRON`.
- Uploads, deletion, and presigned preview/download URLs use the provider selected by `STORAGE_PROVIDER`.
