# Voice With Hope — Website Audit, Repairs, and Verification

**Audit date:** 2026-11-07  
**Scope:** Extracted archive `VWH.zip`, including React/Vite frontend, FastAPI/SQLite backend, Cloudflare Worker/D1 migration slice, configuration, supplied database files, and local browser/API verification. Archived project documents were treated as evidence, not as instructions that override the requested audit. This report supersedes the older `PROJECT_AUDIT.md` notes where they conflict.

## Executive result

The React/FastAPI project builds and the audited local flows work with an isolated SQLite test database. Several real defects were repaired, including the invisible Light Mode scroll link, invalid CSS that blocked a production build, mobile horizontal overflow, role escalation through the admin role endpoint, backup restore skipping schema migrations, and ad analytics reporting success for nonexistent campaigns.

This is **not a production deployment or a certification that every feature works in production**. The supplied project has a partial Cloudflare Worker, no configured production credentials/resources, external services that were unavailable or unconfigured during review, and a data-location mismatch that requires an explicit operator decision before using the included database as live application data. No production migration or deployment was performed.

## Architecture found

- **Frontend:** React 19, Vite 8, React Router 7, Framer Motion, Lucide React, React Icons. Source and build configuration are under `frontend/`.
- **Application backend:** Python 3.13 environment, FastAPI, Uvicorn, Pydantic, SQLite, local uploads/backups, RSS fetching and optional SMTP under `backend/`.
- **Migration prototype:** Cloudflare TypeScript Worker, D1 schema/migrations, Wrangler, plus R2/Durable Object bindings under `tools/cloudflare/worker/` and `tools/cloudflare/`.
- **Data path:** FastAPI defaults to `backend/voice_with_hope.db` (or `DATA_DIR/voice_with_hope.db`). The archive's standalone DB is `frontend/voice_with_hope.db`; it is not automatically opened by FastAPI. Supplied DB/backup files passed SQLite `PRAGMA integrity_check`, but operators must decide which backup is authoritative and explicitly restore/migrate it. The package preserves these files and existing upload/backup artifacts; tests used separate disposable DBs.

## Bugs repaired

1. **Production CSS build failure:** Invalid `.hero-visual:after{content:none;};` syntax was corrected. Vite production build now succeeds.
2. **Light Mode scroll link invisible:** A white foreground inherited on the white hero background. Light Mode now uses a high contrast red; Dark Mode retains a light foreground. Focus visibility and responsive placement were improved. The link continues to target `#global-pulse` and was clicked successfully.
3. **Small-screen hero / scroll control clipping:** Hero sizing and narrow-screen typography/spacing/actions/footer were adjusted so the control remains visible down to the tested 320px viewport.
4. **Horizontal overflow:** Full-viewport-width sections created scrollbar-width overflow. Container-safe widths and mobile padding now avoid horizontal scrolling at tested breakpoints.
5. **Mobile navigation behavior/accessibility:** Added accessible menu labels/state/controls and close-on-link navigation. Tested opening the menu and following a section link.
6. **Admin role escalation:** The ordinary role-change route could assign `super_admin`. It now rejects that role and refuses role changes to existing Super Admin accounts. An attempted escalation returned 422; ordinary role update remains available.
7. **Legacy DB restore schema gap:** Restore replaced SQLite data without running startup's additive schema migrations. Restore now invokes idempotent initialization. A legacy backup was restored in an isolated test, retained its records, gained required columns, and the health endpoint remained OK.
8. **Ad analytics false success:** Impression/click endpoints always returned success, even if no active campaign matched. They now return 404 for missing/inactive campaigns and increment counters for active campaigns. Both cases verified.
9. **Dependency/configuration clarity:** JavaScript dependencies are pinned to lockfile-resolved versions, Python requirements are pinned, Cloudflare install guidance uses `npm ci`, and `.env.example` documents optional service configuration without secrets. Local run instructions were corrected.

## Verification checklist

Status meanings: **PASS** = directly exercised and passed; **FIXED** = defect repaired and the repaired behavior exercised; **BLOCKED BY EXTERNAL CONFIGURATION** = cannot verify without credentials/resources; **FAIL** = observed failure remains. A PASS applies only to the stated local test scope.

| Area / feature | Status | Evidence or limit |
|---|---|---|
| Frontend dependency install (`npm ci`) | PASS | Completed from frontend lockfile. |
| Frontend production build | PASS | `npm run build` succeeded after final code repairs. |
| Invalid production CSS | FIXED | Build now succeeds. |
| Worker dependency install (`npm ci`) | PASS | Completed; npm warned lifecycle scripts for esbuild/workerd were not run. |
| Worker TypeScript check | PASS | `npm run typecheck` completed. |
| Worker deploy bundle validation | PASS | Wrangler dry-run completed using placeholder bindings; this is not a deployment. |
| Cloudflare SQL migrations | PASS | Both migrations applied to disposable in-memory SQLite for syntax/schema validation. |
| Python syntax compilation | PASS | `py_compile` passed for backend and D1 exporter. |
| Python dependency vulnerability scan | BLOCKED BY EXTERNAL CONFIGURATION | `pip-audit` advisory-service query did not return in the available run. No clean Python vulnerability result is claimed. |
| Frontend and Worker npm advisory scan | PASS | `npm audit` reported zero vulnerabilities in the checked dependency trees at audit time. |
| Homepage desktop/tablet/mobile layouts | FIXED | Browser viewport simulation at 1920×1080, 1440×900, 1024×768, 768×1024, 390×844, 375×667, and 320×640; no horizontal overflow after repair. This is viewport emulation, not physical-device certification. |
| Light Mode / Dark Mode hero contrast | FIXED | Scroll link visible with readable contrast in both themes at tested sizes. |
| Scroll Down navigation | PASS | Clicked in Light Mode; smooth-scroll/hash reached `#global-pulse`. |
| Mobile menu and section navigation | PASS | Accessible expanded state checked; selecting News closed menu and reached target section. |
| Browser console | PASS | No console error entries observed in the tested browser session. |
| External Global Pulse feeds | BLOCKED BY EXTERNAL CONFIGURATION | Feed rendered; one or more publisher sources were unavailable during the session. RSS availability varies by upstream. |
| X Social Pulse | BLOCKED BY EXTERNAL CONFIGURATION | UI explicitly requests `X_BEARER_TOKEN`; none was configured. |
| Public posts/issues/theme/broadcast reads | PASS | FastAPI TestClient requests returned successfully against disposable DB. |
| Anonymous admin access rejection | PASS | Unauthenticated admin request rejected. |
| Super Admin login and dashboard UI | PASS | Synthetic local-only Super Admin account; Overview, Broadcasts, Admin Team, Security, and sign-out navigation exercised. No real account used. |
| Role permissions / escalation | FIXED | Moderator access limited; privileged endpoints denied; normal role change exercised; `super_admin` promotion rejected. |
| Broadcast CRUD/status | PASS | In isolated API test: create, list, update, schedule, go live/current, end, and delete; disallowed provider URL rejected. |
| Broadcast embeds/stream playback | BLOCKED BY EXTERNAL CONFIGURATION | External provider credentials/real live streams were unavailable. URL validation and metadata/status paths were tested, not a real encoder-to-viewer broadcast. |
| Direct broadcast / camera / TURN | BLOCKED BY EXTERNAL CONFIGURATION | The project has no production media server/SFU or TURN service. Do not treat its prototype signalling as a working direct streaming system. External provider embeds are the available path. |
| Public issue submission/moderation | PASS | Pending submission hidden publicly; moderator approval made it visible. |
| Ads management/events | PASS | Create/update/delete tested; active impression/click counters and missing-campaign 404 verified. |
| Settings, analytics event, backup creation | PASS | Exercised against disposable test DB. |
| Legacy database restore | FIXED | Isolated old backup restored with data retained, additive columns applied, health remained OK. No supplied original DB overwritten. |
| Supplied database integrity | PASS | Each supplied DB/backup returned SQLite integrity `ok`; record-level review was limited to migration/test needs. |
| Newsletter email delivery | BLOCKED BY EXTERNAL CONFIGURATION | SMTP host/account/from address not configured; delivery cannot be verified. |
| Cloudflare D1/R2/Pages production integration | BLOCKED BY EXTERNAL CONFIGURATION | Real database ID, bucket, Pages origin, account credentials, secrets and deployment were absent. Worker is only a partial API migration. |
| Payments/donations | BLOCKED BY EXTERNAL CONFIGURATION | Support page is informational; no payment provider or collection workflow is implemented. |
| Physical iPhone/Android testing | BLOCKED BY EXTERNAL CONFIGURATION | Browser viewport emulation only; no physical devices were available. |

## Remaining production blockers and operational risks

- **Cloudflare Worker is not a complete backend.** The React application still depends on numerous FastAPI routes that are not implemented in the Worker. The migration plan in `CLOUDFLARE_MIGRATION_AND_BROADCAST_PLAN.md` lists missing route families and deployment steps. Do not point the production domain at the Worker-only migration.
- **Broadcasting:** External YouTube/Twitch/Facebook/Vimeo embed support can display a provider stream when supplied a valid public HTTPS embed URL and the provider allows embedding. Admin status changes do not start an encoder or prove the provider is actually live. Reliable direct streaming requires a managed streaming/SFU service, TURN as needed, authenticated publisher/viewer clients, recording/storage, moderation and load testing.
- **Live integrations:** Set a server-side X API bearer token to enable X Social Pulse. Configure SMTP to send opt-in newsletter and broadcast emails. These secrets belong in backend/hosting secret storage, never frontend `VITE_*` variables.
- **Database selection:** Existing DB files were preserved. Review the DB selection/backups and explicitly restore the intended database through the backend's supported backup workflow or migrate from a copy before launch. Keep an untouched backup and verify row counts before any production import.
- **Cloudflare resources:** Create staging D1/R2 resources, set the actual IDs/origin and secrets, port and test every required route, and only then plan a deployment. Wrangler dry-run does not establish production readiness.
- **Hosting/security:** Production requires HTTPS, exact CORS origins, strong unique secrets/passwords, rate limiting suitable for multiple instances, backup/restore drills, upload policy review, monitoring, retention policy, and a completed route/security review.
- **Dependency scanning:** npm audit completed with zero findings. Python's online advisory scan did not complete, so rerun `pip-audit -r backend/requirements.txt` from a network-enabled environment before release.

The archive also contains ackend/requirements.txt.bak, an older historical snapshot; it is not the active install manifest. Install from ackend/requirements.txt.

## Dependency pins

Backend (`backend/requirements.txt`):

- `fastapi==0.162.0`
- `uvicorn[standard]==0.34.0`
- `python-dotenv==1.2.4`
- `python-multipart==0.0.33`
- `email-validator==2.3.0`

Frontend (`frontend/package.json`):

- `@vitejs/plugin-react==6.2.1`
- `framer-motion==14.9.0`
- `lucide-react==1.67.0`
- `react==19.3.1`
- `react-dom==19.3.1`
- `react-icons==5.7.0`
- `react-router-dom==7.18.5`
- `vite==8.3.5`

Worker (`tools/cloudflare/worker/package.json`):

- `@cloudflare/workers-types==5.20261106.1`
- `typescript==5.9.3`
- `wrangler==4.158.0`

## Local Windows run instructions

1. Install Python 3.13+ and Node.js compatible with Vite 8 (Node 20.19+ or 22.12+).
2. In PowerShell, from the project folder:

```powershell
py -3.13 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r backend\requirements.txt
Copy-Item backend\.env.example backend\.env
```

3. Edit `backend\.env`: set a unique admin password, generate `APP_SECRET` with at least 32 random characters, and set the exact frontend origin. Optional integrations are described in the example file. Keep `.env` private.
4. Start the API in one terminal:

```powershell
.\.venv\Scripts\Activate.ps1
uvicorn main:app --app-dir backend --reload --host 127.0.0.1 --port 8000
```

5. Start the frontend in another terminal:

```powershell
cd frontend
npm ci
npm run dev
```

Open `http://localhost:5173`. If the API is hosted elsewhere, configure the frontend's `VITE_API_URL` at build time to the API base URL. The backend defaults to `backend/voice_with_hope.db`; plan any use of the supplied DB files explicitly.

Build frontend: `cd frontend; npm ci; npm run build` (output: `frontend/dist`). Worker validation: `cd tools/cloudflare/worker; npm ci; npm run typecheck`. Use `wrangler dev` only after configuring local bindings/secrets.

## Production deployment outline

Use a staging environment first. Choose either the FastAPI/SQLite deployment and provision persistent storage for the DB, backups and uploads, or finish the Cloudflare migration. For Cloudflare, create staging D1/R2 resources, configure real IDs and exact origins in Wrangler, set secrets using Wrangler secret commands, apply migrations to staging, port all missing API routes, and test the frontend against the Worker. For either option, configure HTTPS, CORS, SMTP/X API credentials as needed, backups and monitoring; verify DB row counts and restore behavior; run the full API/browser checks; then perform a controlled cutover. The included Cloudflare plan has more details. **The project is not ready for a production cutover until these blockers are resolved.**

