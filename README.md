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
APP_STORAGE_LOCAL_ROOT=uploads
APP_MAX_FILE_SIZE=10485760
APP_CLEANUP_CRON=0 */2 * * * *
```

Health checks:

- `GET /health`
- `GET /`

## API Summary

- `POST /api/files` uploads a file
- `GET /api/files/{token}` returns metadata
- `GET /api/files/{token}/content?download=true|false` streams bytes
- `GET /api/files/{token}/qr` returns a QR code image

## Production Notes

- CORS must include the frontend origin.
- File and request limits are enforced by the backend.
- Expired or exhausted files are removed by the cleanup job.
- File storage is local filesystem based in the Node backend.
