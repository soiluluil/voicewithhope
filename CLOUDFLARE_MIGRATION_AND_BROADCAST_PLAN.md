# Voice With Hope — Cloudflare migration workspace

This workspace is a **migration build**, not yet a production deployment. The original React/FastAPI source is retained, with a Cloudflare Worker/D1/R2 migration layer and broadcast module added. Do not point the public domain at this workspace until the remaining API routes are ported and the migration checklist passes.

## What was found in the uploaded project

- React + Vite frontend.
- FastAPI backend using SQLite, local filesystem uploads/backups, in-memory caches and in-memory rate-limit dictionaries.
- Existing API routes include admin authentication, posts, issue moderation/voting, community subscriptions, analytics, admin roles, audit, lockdown/settings, backups, RSS news and reports.
- The ZIP also contained a SQLite database at `frontend/voice_with_hope.db`. It was deliberately excluded from this output package because it contains private platform data. Keep the original database and backup private.
- The project contains no production Cloudflare bindings yet.

## New Cloudflare files

- `tools/cloudflare/migrations/0001_initial_schema.sql`: D1 schema for the existing application data plus broadcast records and placeholder chat-message storage.
- `tools/cloudflare/wrangler.jsonc`: Worker, D1, R2 and Durable Object binding template. Replace the D1 ID and Pages origin.
- `tools/cloudflare/worker/src/index.ts`: partial Worker API for health, admin login and external-platform broadcast routes. Broadcast management is Super Admin only. The signalling endpoint is disabled.
- `frontend/src/Broadcasts.jsx`: Home Page player and Admin Panel broadcast manager.
- `tools/export_sqlite_for_d1.py`: local-only export helper. It creates a private SQL file containing user/admin data. Never commit or upload that output.

## Broadcast feature scope

### External platform mode
Admin can create, edit, save, delete, schedule, go live and end a broadcast. The public Home Page shows the current live player, title, description, thumbnail, scheduled items and recording links. Supported provider choices in the UI are YouTube, Twitch, Facebook and Vimeo. The API only accepts HTTPS embed URLs from an allowlist; provider embed/privacy rules still apply. Viewer counts and chat are only available if the external platform exposes them or a later authorized provider API integration is added.

### Direct website mode
The D1 schema retains `mode=direct` for compatibility, but the current UI and Worker reject new direct broadcasts, do not show legacy direct rows publicly and do not expose the prototype signalling path. **Direct streaming is unavailable.** A reliable direct broadcast to public viewers needs a WebRTC SFU/managed media service (or a separately hosted media server), TURN where required, moderation, recording storage and bandwidth, plus authenticated broadcaster/viewer clients and load testing.

### Additional broadcast features to implement/verify before launch
- Live/offline state, scheduled broadcasts and time-zone-safe display.
- Broadcaster preview, camera/microphone permission handling, device selection and connection status.
- Viewer join/leave, participant count and reconnect handling.
- Chat moderation (slow mode, delete, mute/ban, report) and rate limits.
- Recording start/stop, consent notice, retention/deletion controls and R2 storage.
- Broadcast announcements, share links, playback archive, admin audit trail.
- Accessibility captions/subtitles and mobile layout.
- Role permissions: only authorized admins can create/control broadcasts; moderators can moderate chat; public users are read-only unless chat is enabled.
- Provider-specific embed validation and CSP/frame-src policy.

## Important backend migration gap

The Worker currently implements the broadcast routes and a minimal admin-login route. It does **not yet port every existing FastAPI endpoint**. The production migration must also port the routes listed below before the React app can fully work on Cloudflare:

`/api/posts`, `/api/issues`, `/api/issues`, `/api/issues/{id}/vote`, `/api/community/join`, `/api/community/unsubscribe/{token}`, `/api/admin/overview`, `/api/admin/posts`, `/api/admin/issues`, `/api/admin/community`, `/api/admin/uploads/images`, `/api/analytics/event`, `/api/admin/me`, `/api/admin/analytics`, `/api/admin/analytics/export`, `/api/admin/admins`, `/api/admin/audit`, `/api/admin/security`, `/api/admin/lockdown`, `/api/admin/settings`, `/api/admin/health`, `/api/admin/backups`, `/api/news/live`, `/api/admin/reports` and the remaining admin mutations. Filesystem backups must become D1 export/restore operations; local image files must move to R2. RSS fetching/cache and email delivery need Cloudflare-compatible scheduled/queue/provider integrations.

The original frontend still expects these APIs. Do not treat the site as fully migrated merely because the Worker deploys.

## Safe local workflow

1. Keep the original folder and backup unchanged.
2. Work only in this migration copy.
3. Install frontend dependencies in `frontend/` with `npm ci`, then run `npm run build`.
4. Review the SQL migration against the exact original DB schema.
5. Create a **new empty staging D1 database** and apply `0001_initial_schema.sql`.
6. Verify the SQLite backup with `PRAGMA integrity_check` before exporting data.
7. Run the exporter against a copy of the SQLite DB, not the only backup:
   `python tools/export_sqlite_for_d1.py "PATH_TO_BACKUP_DB" --output migration-export/import_existing_data.sql`
8. Inspect row counts and constraints. Import into staging D1 only. Do not import the SQL export into GitHub.
9. Port and test all remaining API routes; test admin login, public writes, voting uniqueness, moderation, uploads, newsletter consent, analytics, broadcasts and recovery.
10. Only after a successful staging test, schedule a controlled production cutover and retain the original SQLite backup.

## Cloudflare setup (after API completion)

From `tools/cloudflare/worker/` run `npm ci` and authenticate Wrangler. Create D1 and R2 resources, copy their generated IDs/names into `tools/cloudflare/wrangler.jsonc`, then run the D1 migration against staging. Set `APP_SECRET` with Wrangler secrets and set `FRONTEND_ORIGIN` to the exact Cloudflare Pages URL. Never put secrets in Vite `VITE_*` variables because those are public browser values.

Deploy frontend to Cloudflare Pages with:
- Root directory: `frontend`
- Build command: `npm run build`
- Output directory: `dist`
- Environment variable: `VITE_API_URL=https://YOUR-WORKER-DOMAIN`

Deploy the Worker only after completing all routes and the direct-streaming media service. Keep public embeds restricted to trusted providers. Apply CSP, admin rate limits, bot controls and data-retention policies before public launch.

## Zero-budget expectation

Static Pages, D1, R2, Workers and Durable Objects have free allowances subject to current account limits. High traffic, large media storage, direct streaming bandwidth, SFU usage, TURN relay, recordings, email delivery and high-volume realtime chat can exceed free allowances. External platform embeds are the practical no-cost public-live option. Direct broadcast is a prototype until a media delivery service is funded or a suitable free tier is verified.
