# Voice With Hope

> **One World. One Voice. Endless Hope.**  
> A community platform focused on raising awareness of social issues, sharing perspectives, and connecting people across borders.

## 1. Project Overview

**Voice With Hope** is a web platform for a global community interested in social awareness and human dignity. It brings together:
- Public information about the platform's mission.
- Global issues submitted by visitors and reviewed by administrators.
- Community/newsletter subscriptions.
- Articles and updates published by the platform team.
- A live external-news section called **Global Pulse**.
- An administrator area for managing platform content and operations.

## 2. Technology Stack

| Layer | Technology |
|---|---|
| Frontend | React |
| Frontend tooling | Vite |
| Routing | React Router |
| UI animation | Framer Motion |
| Icons | Lucide React and React Icons |
| Backend | Python, FastAPI |
| API server | Uvicorn |
| Data validation | Pydantic |
| Database | SQLite |
| Environment configuration | `.env` / python-dotenv |
| News ingestion | External RSS feeds |
| Image uploads | FastAPI multipart upload support |

## 3. Main Website Sections

### Home
- Main Voice With Hope introduction and hero section.
- People/unity visual.
- Navigation to the platform's main sections.
- Mission and community content further down the page.

### Navigation
Intended navigation order:
1. Home
2. Mission
3. Live Pulse
4. Global Issues
5. Community
6. Stories
7. Support Us
8. Admin

The Live Pulse navigation item should appear once. Home should link to `/`.

### Mission
Explains the platform's purpose: raising awareness, encouraging informed conversations, and connecting people across borders.

### Global Pulse
Displays external headlines relating to Europe, politics, human rights, and global issues.
- Headlines are fetched from external publisher RSS feeds.
- Each card identifies its publisher and links to the original article.
- Visitors can filter by category and manually refresh the feed.
- The feed refreshes periodically and uses a short in-memory cache on the backend.
- External news items are not inserted into the Voice With Hope SQLite database.
- The frontend is intended to display no more than **20 news cards at a time**.
- The responsive grid should adapt to available screen width.

Configured RSS sources:
- Euronews
- European Parliament
- Amnesty International
- UN Geneva

Limitations:
- RSS refresh timing depends on publishers; this is not guaranteed second-by-second breaking news.
- If an upstream source is unavailable, fewer results may appear or a source error may be reported.
- This implementation does not scrape X/Twitter. Future social-platform integration must use an authorized official API and follow platform terms.
- News cards link to publisher pages; the publisher remains responsible for the original reporting.

### Global Issues
- Visitors can submit an issue for review.
- Submissions include title, region, category, and description.
- Public issue content is subject to moderation.
- Visitors can vote on approved issues, subject to backend voting rules.
- Administrators can review pending submissions and approve, reject, or delete issues.

### Community
- Visitors can join the community/newsletter list with email and region.
- Email updates require explicit opt-in.
- Existing subscribers migrated from the earlier database are treated as **not opted in** until they provide consent again.
- Subscribers can be managed from the admin area.
- Super Admin can delete a subscriber.

### Stories
- Displays articles/updates published by the platform.
- Administrators can create and delete posts.
- Posts can include an optional image URL and image gallery.
- Gallery upload supports up to 8 images per article: JPEG, PNG, or WebP; maximum 5 MB per image.
- Uploaded images are served from the backend `/uploads/` path.

### Support Us
- Contains platform support/donation information.
- Payment processing is not enabled in the current local project.
- Do not enable payment collection until eligibility, legal requirements, privacy disclosures, and payment-provider rules have been reviewed with a responsible adult and qualified professional.

### Admin
- Admin sign-in.
- Dashboard overview and management tools.
- Access depends on the signed-in user's role and backend permissions.

## 4. Admin Console and Roles

The platform includes role-aware administration. The backend must enforce permissions; hiding a button in the frontend is not sufficient security.

### Super Admin
The Super Admin has the highest level of platform access, including:
- Managing administrator accounts.
- Creating administrator accounts.
- Changing permitted administrator roles.
- Activating/deactivating administrators.
- Permanently deleting another administrator.
- Managing platform content and community records.
- Accessing analytics and reports.
- Creating and restoring database backups.
- Using emergency lockdown controls.
- Reviewing administrator activity/audit records.
- Changing supported platform settings.

The signed-in Super Admin must not be able to delete their own account through the admin deletion action. Historical audit records should remain meaningful when an administrator account is deleted.

### Other administrator roles
Role choices include:
- **Admin** — content and operations access as allowed by backend policy.
- **Moderator** — moderation-focused access.
- **Analyst** — report/analytics-focused access.

Check backend permissions before adding new actions. Never rely only on frontend visibility.

### Admin management
- Create administrator account.
- Change role where permitted.
- Activate or deactivate an account.
- Permanently delete an eligible administrator.
- Preserve audit history when an account is removed.

### Content management
- Publish and delete platform posts.
- Upload article gallery images.
- Review and moderate submitted issues.
- Manage subscriber records.

### Analytics and reports
- Dashboard overview of platform content/community counts.
- Traffic page views and unique-session summaries for the selected period.
- Traffic source summaries.
- CSV export for supported analytics data.
- The privacy-oriented analytics implementation does not intentionally collect precise visitor location or raw IP addresses.

### Backups and recovery
- Create a manual database backup.
- Review available backup files.
- Restore a selected backup.
- Restore should create a safety backup before replacing the active database.
- An automatic daily backup is triggered when the admin dashboard is accessed; this is not a continuously running scheduled backup service.

### Security Center
- Emergency lockdown can block selected public write actions and admin content changes while leaving public read-only pages available.
- System-health information includes API/database checks and database integrity status.
- A maintenance-mode setting exists as a platform flag. It does not currently guarantee a public maintenance page.

### Activity Log
Displays recorded administrator actions for accountability.

## 5. Newsletter Email Updates

Email delivery is optional and requires SMTP configuration.

Expected behaviour:
1. A visitor submits the community form.
2. The visitor actively opts in to email updates.
3. Only opted-in subscribers are eligible for article notifications.
4. Published posts can trigger email notifications.
5. Emails include an unsubscribe link.
6. If SMTP is not configured or delivery fails, the post should still be saved/published and the API should report delivery status.

Consent and privacy:
- Do not send email to people who have not opted in.
- Existing subscribers are migrated with `email_opt_in=0`.
- Do not upload, paste, or commit SMTP credentials.
- For a public launch, have a responsible adult/platform owner review the email provider, consent wording, unsubscribe process, privacy notice, and applicable rules.

Optional `backend/.env` settings:

```dotenv
SMTP_HOST=
SMTP_PORT=587
SMTP_USERNAME=
SMTP_PASSWORD=
SMTP_FROM=
PUBLIC_SITE_URL=http://localhost:5173
PUBLIC_API_URL=http://127.0.0.1:8000
```

Use provider-issued SMTP credentials, not an ordinary personal account password. Keep `.env` private and out of Git.

## 6. Backend API Areas

| API area | Purpose |
|---|---|
| `/api/posts` | Read published posts |
| `/api/issues` | Read and submit issues |
| `/api/issues/{id}/vote` | Vote on an issue |
| `/api/community/join` | Join the community/newsletter |
| `/api/news/live` | Fetch external Global Pulse headlines |
| `/api/admin/...` | Protected admin management operations |
| `/api/admin/uploads/images` | Upload article gallery images |
| `/api/analytics/...` | Record and read supported analytics |
| `/uploads/` | Serve uploaded article images |

Exact methods, request fields, and permission requirements are defined by the current backend source and can be inspected in FastAPI's OpenAPI documentation. Admin endpoints require authentication and appropriate role permissions.

API docs: `http://127.0.0.1:8000/docs`

## 7. Local Project Structure

Expected high-level structure:

```text
Voice-With-Hope/
├── backend/
│   ├── main.py
│   ├── .env
│   ├── .venv/
│   ├── voice_with_hope.db
│   └── uploads/
└── frontend/
    ├── src/
    │   ├── App.jsx
    │   └── assets/
    ├── package.json
    └── node_modules/
```

Your actual project may contain additional files, stylesheets, assets, configuration files, and database/backup folders. Do not delete files just because they are not shown in this simplified tree.

Important files:
- `frontend/src/App.jsx` — main React application and page/component logic.
- `frontend/src/assets/` — logo and visual assets.
- `backend/main.py` — FastAPI application, API routes, database logic, and server-side permissions.
- `backend/.env` — private environment settings and secrets.
- `backend/voice_with_hope.db` — SQLite application database.
- `backend/uploads/` — uploaded article images, if configured there.
- `frontend/package.json` — frontend scripts and dependencies.

## 8. Run the Project Locally on Windows

Open the project folder in VS Code.

### Start backend

In a VS Code terminal:

```powershell
cd backend
```

Create the backend environment and install the pinned requirements:

```powershell
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
Copy-Item .env.example .env
```

Edit `backend\.env` before starting the API. Set a unique administrator password and a random `APP_SECRET` of at least 32 characters. The backend refuses to start without them.

Start FastAPI:

```powershell
.\.venv\Scripts\python.exe -m uvicorn main:app --reload --port 8000
```

Backend:
- API: `http://127.0.0.1:8000`
- API docs: `http://127.0.0.1:8000/docs`

Keep this terminal running.

### Start frontend

Open a **second** VS Code terminal:

```powershell
cd frontend
```

Start Vite:

```powershell
npm ci
npm run dev
```

Frontend: `http://localhost:5173`

Keep both terminals running while using the local website.

### Stop servers
Press `Ctrl + C` in each terminal.

## 9. Installation and Update Safety

Before replacing or updating source code:
1. Stop frontend and backend servers.
2. Make a separate copy of the SQLite database.
3. Keep the existing `.env` file safe and unchanged unless a specific configuration update is required.
4. Keep existing frontend assets and CSS.
5. Review the exact files being replaced.
6. Install newly required dependencies in the existing virtual environment.
7. Restart frontend and backend.
8. Check API docs and test affected pages.
9. Check browser console and both terminal windows for errors.

Never:
- Delete the database to fix an ordinary frontend issue.
- Replace `.env` with a sample file.
- Share `.env`, SMTP credentials, admin passwords, or secret keys.
- Test database restore using the only copy of the database.
- Assume a feature is production-ready just because the page renders.

## 10. Manual Testing Checklist

### Public website
- [ ] Home page loads.
- [ ] Home navigation returns to `/`.
- [ ] Mission link scrolls to the mission section.
- [ ] Live Pulse appears once in navigation.
- [ ] Global Pulse section loads.
- [ ] Global Pulse displays no more than 20 cards.
- [ ] Category filters work.
- [ ] Refresh button works.
- [ ] News cards open the publisher's original page.
- [ ] Global Issues section loads.
- [ ] Issue submission works and follows moderation rules.
- [ ] Voting works for eligible issues.
- [ ] Community join form validates input and consent.
- [ ] Stories display published posts.
- [ ] Support Us page loads.
- [ ] Instagram link opens the intended profile.
- [ ] Layout remains usable on desktop, tablet, and mobile.

### Admin
- [ ] Admin sign-in works.
- [ ] Dashboard loads its counts.
- [ ] Role restrictions are enforced by the backend.
- [ ] Admin creation works for Super Admin.
- [ ] Role change and activate/deactivate actions work.
- [ ] Eligible admin deletion works.
- [ ] Super Admin cannot delete their own signed-in account.
- [ ] Subscriber list loads.
- [ ] Subscriber deletion requires confirmation and works for Super Admin.
- [ ] Post creation and deletion work.
- [ ] Image gallery upload, preview, and display work.
- [ ] Issue approve/reject/delete actions work.
- [ ] Analytics and CSV export work.
- [ ] Manual backup works.
- [ ] Restore is tested only after making a separate database copy.
- [ ] Emergency lockdown blocks intended write actions.
- [ ] Activity log displays administrator actions.
- [ ] Supported platform settings can be updated.

### Email and external feeds
- [ ] Unconsented subscribers do not receive article emails.
- [ ] Opted-in test address receives an email when SMTP is configured.
- [ ] Unsubscribe link works.
- [ ] Global Pulse handles an unavailable RSS source without crashing.
- [ ] External news is not written to SQLite.
- [ ] News source attribution and original article links are visible.

## 11. Known Limitations and Not-Yet-Verified Items

- Global Pulse depends on external RSS publishers and backend internet connectivity.
- The feed is periodically refreshed; it is not guaranteed to deliver instant breaking news.
- X/Twitter scraping or direct social-post ingestion is not included.
- SMTP delivery requires valid provider configuration and must be tested with the chosen provider.
- A successful local syntax check does not prove all features work end-to-end.
- The maintenance flag is not the same as a fully implemented public maintenance page.
- The current support/donation area is informational; payment processing is not enabled.
- Production deployment, HTTPS, domain configuration, backups, monitoring, rate limiting, and security review must be completed before public launch.

## 12. Privacy, Security, and Responsible Operation

- Keep admin credentials and application secrets private.
- Use server-side authentication and role checks for every protected endpoint.
- Use explicit newsletter consent and provide a working unsubscribe route.
- Collect only information the platform needs.
- Keep database backups in a private location.
- Review user-submitted content before publishing it publicly.
- Attribute external news to the original publisher and link to the source.
- Do not present an external headline as independently verified by Voice With Hope.
- Before public launch, arrange an adult-led review of privacy, moderation, email, security, and any payment-related requirements.

## 13. Suggested Next Development Priorities

1. Finish and verify responsive navigation and the Global Pulse 20-card display.
2. Test every public form and admin action end-to-end.
3. Add automated backend tests for authentication, role permissions, and critical API routes.
4. Improve error handling and logging for RSS and SMTP failures.
5. Review accessibility: keyboard navigation, labels, contrast, and screen-reader descriptions.
6. Add deployment configuration, HTTPS, secure secret management, and production database backup procedures.
7. Complete privacy, moderation, and security reviews before public launch.

## 14. Development Notes

This README describes the intended/current project behaviour based on the implementation and changes discussed so far. Verify each checklist item against the actual code and local environment before treating it as complete. Keep this document updated whenever routes, roles, database fields, environment variables, or user-facing features change.

**Project:** Voice With Hope  
**Frontend:** React + Vite  
**Backend:** FastAPI  
**Database:** SQLite  
**Local frontend:** `http://localhost:5173`  
**Local backend docs:** `http://127.0.0.1:8000/docs`

## Optional Social Pulse integration

## Broadcast modes

- **External platform:** embeds an official provider player URL; the external platform must already be streaming.
- **Uploaded video premiere:** uploads an MP4/WebM/OGG/MOV file and synchronizes playback using the broadcast start time. This creates a scheduled premiere experience, not a real encoder-based live stream.
- **Camera (WebRTC):** sends the browser camera/microphone stream peer-to-peer to viewers. Use HTTPS (or localhost) and grant camera/microphone permission. The included STUN configuration may not connect viewers on every network; reliable public use requires a properly configured TURN relay/media service and staging tests. Do not expose private information or locations on public camera feeds.

## Admin feature permissions

The Super Admin can assign Overview, Analytics, Broadcasts, Appearance, Posts, Issues, Subscribers, and Reports individually when creating or editing an administrator. The backend checks these permissions on the protected API routes; hiding a tab in React is not the security boundary. Super Admin-only tools (admin team, backups, security, activity log, and ad manager) remain restricted.

## Sponsored ad manager

The Super Admin-only Ads manager creates clearly labelled sponsored placements with an image, destination URL, placement, active/paused status, impression count and click count. It does not collect advertiser payments or guarantee campaign delivery. Destination and creative URLs must be HTTPS.


### Local automatic broadcast scheduling

For localhost development, the FastAPI backend runs a small scheduler worker by default and checks due broadcasts every 10 seconds. Set `ENABLE_LOCAL_BROADCAST_SCHEDULER=0` to disable it. In production, set `APP_ENV=production`; the local worker is disabled by default and you should use the configured hosting scheduler (for example the Cloudflare Cron Worker) instead. The database transaction serializes overlapping scheduler checks.

### Run locally on Windows

Backend (PowerShell):

```powershell
cd VWH\backend
py -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
# Create backend\.env from .env.example and set APP_SECRET, ADMIN_USERNAME, ADMIN_PASSWORD
uvicorn main:app --reload --port 8000
```

Frontend (a second terminal):

```powershell
cd VWH\frontend
npm ci
npm run dev
```

The frontend lockfile pins the tested package versions. In local development it defaults to the API at `http://127.0.0.1:8000`; set `VITE_API_URL` in a frontend `.env.local` when the API runs at another origin. For production, set `VITE_API_URL` at build time if the API is not served from the same origin, and set the backend `FRONTEND_ORIGIN` to the exact deployed website origin.

Open the Vite URL printed in the terminal (normally `http://localhost:5173`).


## 15. Recent Feature Updates

This section records later development work discussed after the original README was written. A feature listed here is not automatically production-ready: use the status notes and the testing checklist to distinguish implemented code from work that still needs verification.

### Stories and article discovery

- Stories can be explored using support/popularity and time/relevance sorting options:
  - Most Support
  - Recently
  - Relevant
  - Less Support
- These sorting controls have been reported as present in the interface, but their filtering behaviour still needs end-to-end verification. In particular, confirm that each option changes the displayed order and that empty/error states behave correctly.
- Article gallery uploads accept up to 8 JPEG, PNG, or WebP images, with a 5 MB limit per image. The backend checks the declared MIME type and the file signature and generates a random stored filename.
- The current upload handler may leave earlier files saved if a later file in the same multi-file request fails. Consider adding all-or-nothing cleanup before treating this flow as complete.

### Broadcast management

The admin broadcast area is intended to support managing broadcasts and their lifecycle:

- Create, edit, and delete broadcast entries.
- Preview a broadcast and manage its scheduled start/end time.
- Start and end broadcasts.
- Display broadcast title, description, thumbnail, status, and player.
- Use an external provider player/embed URL when the stream is hosted elsewhere.
- Upload a video file for a synchronized premiere.
- Use browser camera/microphone broadcasting through WebRTC camera signaling.

Supported uploaded video formats in the current backend upload handler:
- MP4
- WebM
- OGG
- QuickTime/MOV

The backend upload handler enforces a 300 MB application-level limit, reads the upload in 1 MB chunks, checks the file signature, generates a random filename, and removes the partial file when validation or writing fails. Hosting, proxy, and platform request-size limits may be lower; verify actual production upload limits before relying on 300 MB uploads.

**Important broadcast distinctions and limitations:**
- An uploaded video premiere is synchronized playback of an uploaded file; it is not an encoder-based live stream.
- Camera broadcasting uses WebRTC peer-to-peer signaling. Reliable connections across restrictive networks require a correctly configured TURN relay or media service and real network testing.
- The camera broadcaster receives a short-lived ticket from a protected admin endpoint. The signaling WebSocket checks that ticket for broadcaster connections.
- Do not assume that five simultaneous streams, automatic scheduling, or every external embed provider is production-verified until tested on the deployed hosting environment.
- In production, configure the external scheduler/hosting cron as appropriate and set `APP_ENV=production`. The local scheduler is disabled by default in production. Avoid running multiple competing scheduler workers unless the deployment design explicitly supports them.

### Admin profile and account controls

- Admins can have profile images/avatars.
- The backend avatar upload path decodes and re-encodes the image rather than trusting the browser-supplied filename or MIME type.
- Admin avatar retrieval validates the stored filename and serves a constrained image MIME type.
- Super Admin can manage administrator accounts, subject to safeguards:
  - A signed-in Super Admin cannot delete their own account through the deletion endpoint.
  - The last active Super Admin cannot be deleted.
  - Historical audit records are retained when an administrator account is deleted.
- Admin permissions are enforced server-side. Frontend tab visibility is only a user-interface convenience, not an authorization boundary.

### Activity, security, and operations

- The admin Activity Log records administrator actions for accountability.
- The Security Center includes emergency lockdown controls and system-health checks.
- The platform includes database backup and restore tools. Keep backups private and test restore procedures only with a separate database copy.
- Admin login/session controls and role-based access checks should be tested before each public deployment.
- Login throttling, CORS origins, upload limits, scheduler configuration, and secret handling must be reviewed against the actual production environment.

### Appearance and theme controls

- Appearance controls and theme-selection work have been part of the later interface development.
- Theme packs and regional/edition-specific themes have been discussed as planned or requested additions. Do not list an individual theme pack as fully available until it appears in the current Super Admin interface and has been tested in both light and dark modes.
- Check desktop and mobile layouts after changing themes; verify text contrast, navigation, cards, and buttons in each supported appearance.

### Hope AI

- The frontend includes a Hope AI chat widget that sends messages to the backend `/api/hope-ai/chat` endpoint.
- The current interface comment describes the chat as not being saved by the website. Verify the backend's actual logging, retention, and provider handling before making a public privacy claim.
- Do not send passwords, private contact details, precise locations, or other sensitive information to the chat.

### Features not currently active

The following items have been discussed for future development, but are not part of the currently active public experience based on the latest project review:

- Community member accounts and individual member profiles.
- Member-to-member group chat.
- Public member profile pictures and member account management.

The existing Community section is a newsletter/subscriber feature. It should not be described as a full member-account system or group-chat service unless those features are implemented, enabled, and tested.

## 16. Updated Manual Verification Checklist

Add these checks to the original checklist before launch:

### Stories
- [ ] Most Support sorts stories by the correct support count.
- [ ] Recently sorts stories by publication time.
- [ ] Relevant produces the intended relevance order.
- [ ] Less Support sorts in the opposite support order.
- [ ] Sorting works after changing pages/filters and after refreshing data.
- [ ] Failed multi-image uploads do not leave unwanted partial files.

### Broadcasts
- [ ] Admin without the `broadcasts` permission cannot upload or manage broadcasts.
- [ ] Only the allowed video formats are accepted.
- [ ] Oversized video uploads are rejected and partial files are removed.
- [ ] Invalid file signatures are rejected.
- [ ] Uploaded video plays correctly on desktop and mobile.
- [ ] External provider embeds use trusted HTTPS URLs and work on the deployed domain.
- [ ] Scheduled start and end are tested against the production scheduler and timezone.
- [ ] Camera broadcaster tickets expire and cannot be reused.
- [ ] Viewer and broadcaster WebSocket behaviour is tested on separate networks.
- [ ] TURN/media relay configuration is tested before relying on public camera broadcasts.
- [ ] The actual hosting/platform upload limit is compatible with the configured application limit.

### Admin and security
- [ ] Admin avatar uploads reject invalid files and enforce the intended size limit.
- [ ] Admin avatar URLs cannot be used to read arbitrary server files.
- [ ] Admin role/permission checks are tested directly against backend endpoints.
- [ ] Super Admin deletion safeguards and audit-history retention work.
- [ ] Lockdown behaviour is tested for each intended public/admin write action.
- [ ] Production CORS allows only the exact deployed frontend origin(s).
- [ ] Production secrets are configured outside source control.
- [ ] `.env`, databases, private backups, uploads containing private material, and virtual environments are not committed to Git.

### Hope AI and future community features
- [ ] Hope AI handles unavailable providers and invalid requests without exposing secrets or internal errors.
- [ ] Privacy and retention behaviour for Hope AI is verified from the backend and provider configuration.
- [ ] Community member accounts and group chat remain documented as inactive until implemented and tested.

## 17. Recent Development and Release Notes

- The backend upload handlers were reviewed for article images and broadcast videos. Article image uploads currently allow up to 8 images, 5 MB each; broadcast video uploads currently enforce a 300 MB application-level limit.
- The active backend is `backend/main.py`. The root-level `main_broadcast_fixed.py` is a separate/older alternate file and must not be treated as the active backend or copied over it without a deliberate code review.
- The project uses a root `.gitignore` to exclude environment files, SQLite databases, private backups, uploads, virtual environments, Python caches, `node_modules`, build output, and local Cloudflare state. Review `git status --short --ignored` and `git check-ignore` before staging or pushing.
- Before creating a public deployment or pushing a release, run the frontend build, backend syntax/dependency checks, automated tests, secret scan, and manual role/permission tests. A clean dependency audit does not by itself prove application security.

