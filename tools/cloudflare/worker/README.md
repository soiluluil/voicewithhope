# Cloudflare Worker API starter

This folder is the first migration slice. It contains broadcast CRUD/public-read routes, a basic PBKDF2 admin login verifier for the existing hash format, and a Durable Object WebSocket signalling relay. It is **not** a full replacement for every route in `backend/main.py` yet.

## Local checks

```bash
npm install
npm run typecheck
npm run dev
```

Before deployment:
1. Create a new D1 database and R2 bucket.
2. Put the D1 database ID into `../wrangler.jsonc`.
3. Set `FRONTEND_ORIGIN` to the exact Pages origin.
4. Set `APP_SECRET` using `npx wrangler secret put APP_SECRET`.
5. Apply the schema to a staging database first.
6. Complete the remaining FastAPI route migrations listed in the root migration plan.

The Durable Object currently relays signalling messages. It does not carry audio/video media. A separate media transport and broadcaster/viewer client are required for production direct streaming.
