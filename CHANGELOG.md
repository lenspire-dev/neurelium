# Changelog

All notable changes to Neurelium are documented in this file.

## Unreleased (`mobile-loop` — v2 Aşama A)

### Added
- Four-section v2 navigation: **Plan (`/`)**, **Görevler (`/tasks`)**, **Turtle (`/turtle`)**, and **Dashboard (`/dashboard`)**, plus `/week` → `/`, `/plan` → `/tasks`, `/hierarchy` → `/tasks?tab=hierarchy`, and `/milestones` → `/tasks?tab=milestones` redirects.
- Turkish (`tr`) and English (`en`) i18n support with persistent locale selection.
- Cumulative streak tracking (`computeStreak` / `dayResults`), 8-week streak calendar, and Sunday/overdue week close card with rollover and per-week dismissal.
- Milestone behind-pace alert on Plan (`/`) and rule-based Turtle assistant view (`/turtle`).
- PWA manifest, icons, and service worker.
- Static host security headers (`static/_headers`) and SPA fallback (`static/_redirects`).
- `.editorconfig` and `.prettierrc` formatting configuration.
- Draft GitHub Release job in `.github/workflows/desktop.yml` for `v*` tags.

### Changed
- Tightened `src-tauri/tauri.conf.json` CSP (`img-src 'self' data: blob:`, Google Fonts allowed, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'`).
- Pinned Bun `1.4.5` in CI and Desktop workflows, added CI concurrency cancellation, removed unused `setup-node`, and passed `PUBLIC_APPWRITE_*` variables into CI and Desktop builds.
- Pinned Rust `1.85.0` in `.github/workflows/desktop.yml`.
- Updated `.env.example` with EU Cloud endpoint (`https://fra.cloud.appwrite.io/v1`), commented server API key, and `APP_ALLOWED_ORIGINS` function variable note.
- Hardened server permissions, `admin`/`learner` role enforcement, invite redirect allowlist (`APP_ALLOWED_ORIGINS`), domain atomicity, realtime/state isolation, modal error feedback, and Turkish UX fixes across `mobile-loop`.

### Removed
- Unused `@internationalized/date` devDependency from `package.json`.
