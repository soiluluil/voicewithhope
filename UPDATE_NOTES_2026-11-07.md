# Voice With Hope — update notes (7 Nov 2026)

## Implemented

- Homepage hero now uses one administrator-supplied image URL as a full-viewport cover image, with mobile positioning and responsive sizing. The preset image picker/rotation controls were removed from Appearance.
- Replacing the homepage image archives the previous URL. Appearance admins can restore a saved URL or delete an archived entry.
- Added a thin broadcast status strip directly below the hero and above `01 / Our Purpose`.
- Added a Social Pulse strip in the Purpose section. It requests recent public X posts through the official API, ranks the returned posts by engagement and refreshes every two minutes. It is not a verified global X trends feed. The X bearer token stays on the backend and the response is cached for two minutes.
- Analytics page-view tracking now follows public SPA route changes and excludes the admin route. Analytics date filtering uses SQLite datetime parsing.
- Added per-admin feature permissions for Overview, Analytics, Broadcasts, Appearance, Posts, Issues, Subscribers and Reports. The Super Admin can choose permissions on creation and edit them later. Protected API routes enforce the permissions server-side.
- Added a Super Admin-only Ads Manager with campaign create/edit/delete, active/paused state, placement, HTTPS creative/destination URLs, impression counts and click counts. It does not process payments.
- Added three broadcast modes:
  - External provider embed.
  - Uploaded video premiere: uploaded video is synchronised to the broadcast start timestamp for late viewers. This is a premiere-style playback, not an encoder-based live stream.
  - Camera broadcast: browser camera/microphone is sent to viewers using WebRTC peer-to-peer signalling. A short-lived, one-time camera ticket protects broadcaster signalling.
- Added local broadcast scheduling: during development the backend checks due broadcasts every 10 seconds. Production defaults to the external scheduler; see README and `.env.example`.

## Important setup requirements and limitations

- To show Social Pulse content, configure `X_BEARER_TOKEN` in `backend/.env`. X API access is usage-based and may incur charges. The feed shows recent matching posts, not the platform-wide trending topics list.
- Camera broadcasts require browser camera/microphone permission and HTTPS (localhost is treated as secure). The built-in STUN server is suitable for basic testing, but some networks require a TURN relay or a managed media server for reliable public streaming. The WebRTC implementation is peer-to-peer and is intended for small-group testing, not large-scale broadcast infrastructure.
- Uploaded video premieres are synchronised HTML video playback. They do not create an RTMP/HLS stream at an external provider.
- The Ads Manager creates and tracks placements; it does not collect advertiser payments, issue invoices or provide ad-network targeting.
- The new WebRTC camera signalling is in the FastAPI backend. A Cloudflare-only deployment needs a compatible WebSocket signalling service (for example a Durable Object) or a managed media provider before camera mode can be used there.

## Validation performed

- Backend Python compilation: passed.
- Backend integration checks: passed for analytics events, homepage image URL saving/history/deletion, ad campaign CRUD/public display, granular admin permissions and forbidden-route checks, uploaded-video endpoint validation, camera ticket and WebSocket signalling, and automatic local scheduling.
- Frontend JSX syntax transpilation check: passed for `App.jsx` and `Broadcasts.jsx`.
- A full Vite production build could not be run in this environment because `npm ci` did not finish installing dependencies. Run `npm install` and `npm run build` locally after extracting the ZIP.
