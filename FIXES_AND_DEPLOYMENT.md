# Voice With Hope — targeted repair package

This package preserves the original project structure and applies targeted compatibility fixes.

## Changes applied

1. **Camera broadcasting:** frontend API and WebSocket signalling now default to the deployed Cloudflare Worker in production, rather than the Pages origin. WebRTC still requires a TURN relay for reliable connections across restrictive NAT/mobile networks; STUN-only is best-effort.
2. **Automatic scheduling:** retained the existing one-minute Cron trigger and D1 `processSchedule` implementation. Verify `ends_at` and `scheduled_at` behaviour with test broadcasts before relying on it.
3. **Ads Manager:** retained existing D1-backed CRUD endpoints and frontend campaign controls. Runtime CRUD must be tested with a Super Admin account.
4. **Database section:** explicitly states Cloudflare D1 backup/restore is managed in Cloudflare; it does not pretend local SQLite backup files exist in Workers. No database reset or migration is run by this package.
5. **Super Admin PFP:** retained authenticated R2 upload/read routes, 2 MB cap and private avatar fetch. Runtime test requires the `MEDIA` binding.
6. **Admin permissions:** frontend now normalizes permissions whether the API returns an array or JSON string; it does not reset permissions on load. Existing Worker authorization remains role/permission based.
7. **Hope AI:** retained grounded retrieval from published stories and approved issues plus optional Workers AI generation. It will correctly say when no matching published context exists; quality depends on the live D1 content and `AI` binding.

## Important production configuration

- `APP_SECRET`: required Worker secret, at least 32 characters.
- `BROADCAST_SCHEDULER_SECRET`: required only for the internal scheduler endpoint; the Cloudflare Cron handler itself invokes scheduling directly.
- `MEDIA`: R2 binding named exactly `MEDIA`.
- `AI`: Workers AI binding named exactly `AI` (optional; grounded retrieval fallback remains).
- `FRONTEND_ORIGIN`: must include `https://voicewithhope.pages.dev`. If using a Pages preview hostname, add that exact origin for preview testing or use the main Pages domain.
- `ADMIN_RECOVERY_SECRET`: temporary only. Existing 310,000-iteration PBKDF2 hashes are not accepted by this Worker verifier; use the one-time recovery route with a temporary secret to reset the active Super Admin password to the Worker-supported hash, then immediately remove the secret. Never put secret values in source control.
- Camera relay: configure a TURN service and short-lived credentials in a later hardening step for reliable cross-network WebRTC. The current implementation uses public STUN only and cannot guarantee connectivity across all networks.

## Build and deploy

Frontend (from `frontend/`):

```powershell
npm ci
npm run build
npx wrangler pages deploy dist --project-name=voicewithhope
```

Worker (from `tools/cloudflare/worker/`):

```powershell
npx tsc --noEmit
npx wrangler deploy --config ..\wrangler.jsonc
```

## Verification checklist

1. Open `https://voicewithhope.withsohil.workers.dev/api/health`; expect `ok: true` and `database: d1`.
2. Open `https://voicewithhope.pages.dev`; verify public posts, issues, news, broadcasts and community.
3. Test Super Admin login; if it returns `Invalid credentials` with a known-good legacy password, inspect the stored hash format and follow the one-time recovery procedure.
4. Test PFP upload using a JPG/PNG/WebP under 2 MB.
5. Test Ads create/edit/pause/delete with a disposable test campaign.
6. Test scheduling with a disposable broadcast scheduled a few minutes ahead and an `ends_at` value; verify Cron updates D1 status.
7. Test camera on two separate devices/networks; STUN-only may fail on restrictive networks without TURN.
8. Test Hope AI with questions clearly covered by published stories/approved issues and one question not in the knowledge base.

No live D1 data is modified by build or deployment commands. Do not run migrations or reset the production database as part of this repair without a verified Cloudflare restore point.
