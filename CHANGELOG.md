# Changelog

## Unreleased

### Phase 2 in progress

- Added the first authenticated path for email/Google sign-in, private books and text posts.
- Added ownership policies for profiles, books and entries, plus a cross-owner entry guard.
- Created the free Marginalia Development Supabase project, applied both migrations, fixed the function search path advisory, and configured the local browser with its publishable key.
- Added per-account text-post drafts in IndexedDB and idempotent retries on reconnect or reopening.
- Added browser dictation to the post composer with an editable transcript and clear unsupported/permission-denied states.
- Live service testing, media, offline drafts and sync remain to be completed.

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
