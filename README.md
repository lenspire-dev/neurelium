# Neurelium

A weighted study planner built around daily recommendations, weekly task pools, streaks, week close rollovers, milestones, and activity history.

## Stack

- SvelteKit 3 and Svelte 5
- Tailwind CSS 4
- Appwrite (Auth, TablesDB, Teams, Functions)
- Bun (`1.4.5`)
- PWA (`@sveltejs/adapter-static`, service worker, web manifest)
- Tauri 2 desktop app (`src-tauri`, Rust `1.85.0`)

## Features (`mobile-loop` v2 Aşama A)

- **Four-section navigation:**
  - **Plan (`/`)** — Turtle recommendation card, weekly weighted progress and pace, milestone alert, week close card, interactive day strip, alternatives, and weekly pool.
  - **Görevler (`/tasks`)** — Hierarchy, Milestones, and current-week pool management tabs (read-only for `learner` and `viewer`).
  - **Turtle (`/turtle`)** — Rule-based study assistant with primary pick, alternatives, pace/streak summary, and weekend close overview.
  - **Dashboard (`/dashboard`)** — Current/longest streak, 8-week streak calendar, weekly ring, daily completion chart, category balance, and link to full activity (`/logs`).
- **Legacy route redirects:** `/week` → `/`, `/plan` → `/tasks`, `/hierarchy` → `/tasks?tab=hierarchy`, `/milestones` → `/tasks?tab=milestones`.
- **Additional routes:** `/logs`, `/settings`, `/account`, `/accept-invite`.
- **i18n:** Full Turkish (`tr`) and English (`en`) UI support with persistent locale selection.
- **Streak & week close:** Cumulative weighted daily target tracking across non-empty weeks, plus Sunday/overdue rollover with per-week dismissal.
- **PWA & Desktop:** Installable web app with offline shell (`static/manifest.webmanifest`, `src/service-worker.ts`) and cross-platform Tauri builds (Linux, Windows, macOS).

## Local setup

```bash
bun install --frozen-lockfile
cp .env.example .env
bun run dev
```

Set the Appwrite values in `.env`:

```env
PUBLIC_APPWRITE_ENDPOINT=https://fra.cloud.appwrite.io/v1
PUBLIC_APPWRITE_PROJECT_ID=neurelium
PUBLIC_APPWRITE_DATABASE_ID=neurelium
```

## Appwrite setup

### 1. Database schema

The schema and composite indexes are defined in `src/lib/infrastructure/appwrite/schema.ts`.

To create or update the database and tables, pass a server API key and run:

```bash
APPWRITE_API_KEY=... bun run db:setup
```

The setup script is idempotent and adds missing columns and indexes to existing tables. It never drops columns: `weekly_pool_entries.plannedDate` and `workspaces.defaultView` are no longer used and can be removed manually in the Appwrite console.

### 2. Server function (`import-tree`)

Privileged writes (tree import, workspace settings/deletion, ownership transfer, member invites/role changes, and role-checked mutations) live in `functions/import-tree`. Deploy it with the Appwrite CLI:

```bash
appwrite push functions
```

Set the required function environment variable in the Appwrite Console for `import-tree`:

```env
APP_ALLOWED_ORIGINS=https://your-app.example,http://localhost:5173
```

`APP_ALLOWED_ORIGINS` is a comma-separated allowlist of origins permitted for invite redirect URLs (`/accept-invite`).

## Roles

`owner`, `admin`, `member`, `learner`, and `viewer`:

- **`owner`:** Full control, including workspace deletion and ownership transfer.
- **`admin`:** Manages workspace members and invitations via the server function (`import-tree`) alongside plan editing. Workspace row ownership fields (`ownerId`) remain server-controlled.
- **`member`:** Edits the plan (categories, topics, tasks, milestones, weekly pool) and records progress.
- **`learner`:** Records progress only (completes tasks, updates weekly entry status, adds repeats and notes) without modifying the plan. Enforced by team-scoped row permissions and the `import-tree` function.
- **`viewer`:** Read-only access across the workspace.

## Scripts

```bash
bun run dev                 # development server
bun run check               # Svelte/TypeScript checks
bun test                    # unit tests
bun run build               # static production build
bun run preview             # preview the build
bun run db:setup            # idempotent Appwrite schema setup
bun run tauri:dev           # Tauri desktop dev server
bun run tauri:build:linux   # build Linux .deb and .AppImage
bun run tauri:android:init  # initialize Android project (src-tauri/gen/android)
bun run tauri:android:dev   # run on connected Android device/emulator
bun run tauri:android:build # build arm64 Android APK
```

### Android (Tauri v2 Mobile)

Set `ANDROID_HOME`, `NDK_HOME`, and a compatible `JAVA_HOME` (JDK 17 or 21), then initialize and build:

```bash
export ANDROID_HOME=/opt/android-sdk
export NDK_HOME=/opt/android-sdk/ndk/<installed-version>
export JAVA_HOME=/usr/lib/jvm/java-21-openjdk

bun run tauri:android:init
bun run tauri:android:build
```

The arm64 APK is written under `src-tauri/gen/android/app/build/outputs/apk/universal/` (or `arm64/`). `.github/workflows/android.yml` builds and attaches the APK to draft `v*` releases.

## Deploy

### Web (static hosting)

The app uses `@sveltejs/adapter-static` with an `index.html` fallback and ships host configuration in `static/`:

- `static/_headers` — CSP, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, and `HSTS`.
- `static/_redirects` — SPA fallback (`/* /index.html 200`).

Deploy the `build` directory to Cloudflare Pages, Netlify, or any static host that supports `_headers` and `_redirects`. If you self-host Appwrite on a custom domain, update `connect-src` in `static/_headers` and `src-tauri/tauri.conf.json`.

### Desktop releases (Tauri)

`.github/workflows/desktop.yml` builds Linux (`.deb`, `.rpm`, `.AppImage`), Windows (`.nsis`, `.msi`), and macOS (`.dmg`) bundles using pinned Bun `1.4.5` and Rust `1.85.0`.

Configure these repository variables before running desktop builds:

- `PUBLIC_APPWRITE_ENDPOINT`
- `PUBLIC_APPWRITE_PROJECT_ID`
- `PUBLIC_APPWRITE_DATABASE_ID`

Pushing a `v*` git tag automatically uploads the built bundles into a draft GitHub Release.
