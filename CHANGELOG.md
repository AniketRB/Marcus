# Changelog

## Unreleased

### Phase 2 in progress

- Added the first authenticated path for email/Google sign-in, private books and text posts.
- Added ownership policies for profiles, books and entries, plus a cross-owner entry guard.
- Created the free Marginalia Development Supabase project, applied all three migrations, fixed the function search path advisory, and configured the local browser with its publishable key.
- Added per-account text-post drafts in IndexedDB and idempotent retries on reconnect or reopening.
- Added browser dictation to the post composer with an editable transcript and clear unsupported/permission-denied states.
- Added display-name onboarding, photo and audio capture, owner-scoped media upload paths, signed media playback, and offline Blob persistence. Applied the private storage policy migration.
- Verified in rollback-only two-user SQL probes that another account sees no private books, entries or media objects. Browser preview tests pass on desktop and mobile.
- Wait for IndexedDB transactions to commit before acknowledging a saved draft. Added desktop/mobile browser checks for offline draft persistence and account separation.
- Show sign-in service errors instead of leaving the opening screen stuck, and disable duplicate account submissions while a request is pending.
- Extracted draft synchronization and tested partial media-upload recovery and duplicate insert acknowledgement.
- Restored the paused free development Supabase project. Live Auth settings now report Google enabled, and OAuth redirects to Google; completing consent and returning to the app remains to be verified.
- Real account sign-in, Google OAuth setup, real media upload, authenticated synchronization, and device offline/reconnect acceptance remain open.

### Added

- Documentation-only repository bootstrap, product flow, design direction and architecture.
- Individual decision records for onboarding, sharing, hosting and AI privacy status.
- Phased build plan with acceptance criteria and approval boundaries.
- Environment template, ignore rules, limited secret-pattern checks, Git hooks and bootstrap CI.

### Phase 1 preview

- Added responsive Library, Journal, Ask and Gallery screens, dark appearance, optional illustrative library, gallery filtering and preview interactions.
- Added React/Vite/TypeScript, portable Hono API, PWA manifest/icons and application shell precaching.
- Added pinned dependencies, lint/format/type/build checks, API and browser behavior tests, and Gitleaks in CI.
- The build plan was approved; interface review remains pending. No live services are deployed.
