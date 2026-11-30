# Changelog

All notable changes to **Project Lumos** (*Lumi + Memos*) are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and uses Semantic Versioning.

---

## [0.5.0] — 2026-11-30

### Added
- **Default `"Hari Ini"` Command Center (`TodayView.tsx`, 3-Tab Shell):**
  - Expanded primary navigation to **`Hari Ini | Memos | Kalender`** with **`Hari Ini`** as the default landing tab (preserving `/?tab=...` deep-links).
  - Calm focus dashboard combining today's agenda + upcoming 48h events, Pinned Memos, recent active memos, `#agy` pending alert banner, quick `+ Jadwal`, and a 0-tap inline Quick Dump bar.
- **Memos Power-Up (`MemoCard.tsx`, `MemoStream.tsx`, `Composer.tsx`, `firestoreMemos.ts`):**
  - Fixed creation date stamp in **`DD/MM/YYYY`** (`tabular-nums`) anchored at the bottom-right of every memo card.
  - Real-time Memo Search (matches text, `#tags`, and `DD/MM/YYYY` date strings) + collapsible Date Filter (*Hari ini*, *7 Hari*, *Bulan ini*, *Pilih Tanggal/Rentang*).
  - **Pin / Unpin** memos to the top of Active stream & Today hub, clickable inline **`- [ ]` / `- [x]` sub-checklists** directly inside cards (plus `+ List` composer button), and 2-step **Kosongkan Sampah (Empty Trash)**.
  - **Memo → Kalender (Zero-AI Bridge):** 1-click *Jadwal* action on memos + local Indonesian date/time detector (`src/shared/memoDateParser.ts`) suggesting pre-filled calendar drafts with Rp 0 API cost.
- **Selective Multi-Format Schedule Export (`src/shared/exportSchedule.ts`, `ExportScheduleSheet.tsx`):**
  - Privacy-first `Tag Privat` toggle (`isPrivate`, enabled by default on `#personal`) inside `TagManagerSheet`.
  - 4 dynamic quick presets (*Aman di-Share* excluding all private tags including multi-tagged events, *Ikuti Kalender*, *Pilih 1–2+ Tag*, *Backup Penuh*) + range selector (*Minggu Ini*, *Bulan Ini*, *Semester*, *Semua*) + description/untagged privacy switches.
  - 6 100%-client-side formats with zero external bundle bloat: **`.ics`** (RFC 5545 + `RRULE` + `EXDATE` + `VALARM`), native **`.xlsx`** (zero-dependency OOXML workbook), **`.csv`** (UTF-8 BOM for Google Sheets/Notion/Airtable), **`.md`** (Obsidian Checklist & Notion Table), **Plain Text** (WhatsApp/Chat), and **`.json`**, with live preview & Copy/Download buttons.
- **Multi-Reminder, Dual-Device Watcher & 24/7 Cloudflare Workers Cron (`src/worker/`):**
  - Support up to **3 reminder offsets per event** (`H-1`, `1j`, `30m`, `15m`, `Tepat waktu`, backward-compatible with `reminderMinutes`) with smart 30-minute default on new timed schedules.
  - **Dual-Device Alert:** Always-on Windows Watcher (`src/watcher/src/reminders.ts`) now fires **FCM Push to HP + native Windows Toast to laptop** simultaneously.
  - Compact single-document `meta/reminderIndex` sync (protected by owner-locked `firestore.rules`) enabling **`@lumos/worker`** (`src/worker/`) 1-minute Cloudflare Workers Cron (<3% Spark Free Firestore daily reads) + optional 07:00 WIB Morning Briefing + setup guide (`docs/SETUP_CLOUDFLARE.md`).

### Changed
- Reorganized Calendar top search/add bar, enlarged month navigation controls, unified collapsible tag bars (`0bc404d`), and lifted shared Calendar Firestore subscriptions to `App.tsx` for instant tab switching.
- Switched `.github/workflows/lumos-reminders.yml` to manual backup only (`workflow_dispatch`) in favor of Cloudflare Workers Cron.

### Removed
- Removed unused legacy `src/web/src/lib/calendarStorage.ts`.

---

## [0.4.1] — 2026-11-28

### Added
- **Inline Memo Editing (`MemoCard.tsx`, `firestoreMemos.ts`):** Edit saved memos directly in-place (`Pencil` button, `Ctrl/Cmd + Enter` save, `Escape` cancel, `· diedit` indicator) with automatic `#tag` & `#agy` status synchronization.
- **Long Memo Read-More Truncation:** Memos over 400 characters collapse cleanly around ~350 characters on word/line boundaries with a `"Baca selengkapnya"` / `"Tampilkan lebih sedikit"` toggle while keeping bottom `#tags` visible as clickable chips.

### Changed
- **Collapsible Tags & Timeline Controls:** Made Memos Tag Tracker, Calendar Tag filters (Mobile drawer + Desktop sidebar compact dot summary), and Timeline Scope & Options (`1 Bln / Semester / 1 Tahun`, `Ringkas Rutin`, `Kronologis / Grup Tag`, `Padat / Detail`, *Jadwal Rutin Aktif*) collapsible by default for a cleaner, calmer layout.

---

## [0.4.0] — 2026-11-28

### Added
- **Apple Calendar–Style Dual Design (Desktop & Mobile):**
  - **Desktop (`>= 1024px`, `1380px` workspace):** 3-pane macOS Calendar layout featuring a collapsible Left Sidebar (Mini-Month navigator, Apple-style Tag Checklist, Upcoming preview), `Bulan` / `Minggu` / `Hari` / `Timeline` views, 24-hour time grid with sticky All-Day tray & glowing current-time indicator, inline search, and Right Day/Event Inspector.
  - **Mobile (`< 1024px`, zero horizontal overflow):** iOS Calendar split-stack (`Bulan` ≥44px dot-indicator grid + selected-day agenda cards directly underneath), `Agenda` chronological feed, horizontally scrollable tag chips, and native-feeling iOS Bottom Sheets (`safe-area-inset-bottom`).
- **Full Event CRUD & Recurring Schedules (`src/shared/recurrence.ts`):**
  - Create, read, edit, and 2-step delete events with All-Day / multi-day or timed (`HH:mm`) ranges, location, notes, and multi-tag support.
  - Timezone-safe local wall-clock date math (`Asia/Jakarta` WIB — fixes UTC midnight date-shift bugs) backed by automated Node unit tests (`npm test`).
  - **Weekly** (custom weekday picker + interval), **Monthly** (safe end-of-month clamping), and **Yearly** (leap-year safe) recurrence rules with optional `until` end date and single-date skip (`exdates`).
- **Manual Calendar Tag CRUD & Dual-Theme Color Palette (`calendarTags`):**
  - Create, rename (with automatic event reference migration), recolor, and safely delete custom calendar tags.
  - 8 curated OLED-safe swatches harmonious across both **Kuro Sakura** 🌸 and **Kuro Midori** 🌿, seeded with `#kuliah` (Jade/Teal), `#event` (Lumos Gold/Amber), and `#personal` (Wisteria/Violet).
  - 1-click idempotent importer for fixed annual Indonesian national holidays (`#libur`).
- **Anti-Clutter Global & Per-Tag Timeline View (`TimelineView.tsx`):**
  - Switch between **Global** (chronological rail or grouped-by-tag accordion lanes) and focused **Per-Tag** timelines.
  - Anti-overload controls: `Ringkas Rutin` (rolls up weekly/monthly series into a collapsible *Jadwal Rutin Aktif* tray while keeping milestones & annual holidays on the rail), collapsed past-events toggle, collapsible Month accordions, time horizon selector (`1 Bln` / `Semester` / `1 Tahun`), and `Padat` / `Detail` row density.
- **FCM Calendar Phone Reminders & Deep-Linking (`src/watcher/src/reminders.ts`):**
  - Per-event reminder offsets (`Tepat waktu`, `15m`, `30m`, `1j`, `H-1` + custom WIB time for all-day events).
  - Live 30-second reminder loop inside the always-on Windows watcher using `onSnapshot` cache + atomic Firestore `reminderLogs/{dedupId}` deduplication (zero duplicate notifications).
  - Notification tap deep-links directly into the Calendar tab and opens the reminded event (`/?tab=calendar&event=<id>&date=<YYYY-MM-DD>`).
  - Ready-to-enable optional GitHub Actions 15-minute fallback cron (`.github/workflows/lumos-reminders.yml`) for Rp 0 delivery when the laptop is off.
  - New CLI commands: `npm run push:test-calendar` and `npm run reminders:check`.

### Changed
- Replaced `@fullcalendar/react` rendering with a lightweight, theme-native custom React + Tailwind Calendar engine (`src/web/src/components/calendar/*`).
- Expanded owner-locked Firestore security rules (`firestore.rules` & `firestore.rules.example`) to protect `calendarTags` and `reminderLogs`.

### Removed
- Deleted unused legacy `src/web/src/lib/calendarStorage.ts` (v0.2 IndexedDB stub) and obsolete FullCalendar CSS overrides from `src/web/src/index.css`.

---

## [0.3.1] — 2026-11-25

### Added
- **FCM Phone Notifications Foundation (Firebase Spark Free):**
  - Custom Workbox Service Worker (`src/web/src/sw.ts` via `vite-plugin-pwa` `injectManifest`) registering synchronous top-level `push` and `notificationclick` listeners for reliable Android cold-start delivery.
  - Header 🔔 `NotificationButton` (enable, local test notification, disable, and iOS Add-to-Home-Screen hint).
  - Owner-locked `pushTokens/{sha256}` Firestore storage + `src/watcher/src/push.ts` multicast sender with automatic stale-token pruning and `npm run push:test`.
- **Mobile Touch Ergonomics Upgrade:**
  - Full-width 44px (`min-h-11`) Memos/Kalender switcher, 40px (`min-h-10`) horizontally scrollable status filter chips, and 36px (`min-h-9`) Tag Tracker chips.

### Fixed
- Migrated push handler from `generateSW` + `importScripts('/push-sw.js')` to `injectManifest` (`src/web/src/sw.ts`) with `Cache-Control: no-cache` on `/sw.js` and high-priority Android/WebPush headers so phone push notifications wake reliably in the background.

---

## [0.3.0] — 2026-11-24

### Added
- **Full-Cloud Offline-First Architecture (Firebase Spark Free Tier):**
  - Migrated Memos and Calendar to Cloud Firestore with persistent IndexedDB offline cache, Google Sign-In (`AuthGate.tsx`), and strict owner-only `firestore.rules`.
  - Deployed live PWA on Firebase Hosting (`https://lumos-project-shiro.web.app`).
- **Always-On `#agy` Windows Watcher & Human-in-the-Middle Inbox (`src/watcher`):**
  - Background `firebase-admin` real-time listener for `#agy` memos with exponential-backoff auto-reconnect after sleep/wake.
  - Native Windows Toast notifications (zero native dependencies) and Windows Startup `.vbs` auto-start manager (`watcher:install`, `watcher:start`, `watcher:stop`, `watcher:status`) requiring no admin elevation.
  - Terminal `inbox` CLI (`list`, `done`, `dismiss`, `test-toast`) syncing approval status (`AGY · Done` / `AGY · Dismissed`) and summary notes straight back to the phone.
- Public repository release polish: `*.example` config templates, `docs/SETUP_FIREBASE.md`, MIT `LICENSE`, and comprehensive `README.md`.

---

## [0.2.0] — 2026-11-24

### Added
- Memo completion checklists (`Aktif` / `Selesai` / `Semua`), inline `#hashtag` Tag Tracker with progress counters, Archive/Restore, and 30-day soft-delete Trash bin.
- Initial Calendar view foundation (`Bulan` / `Minggu` / `Agenda`) and multi-week product roadmap (`docs/ROADMAP.md`).

### Removed
- Retired external paid-API Kanban & 9router AI refinement pipeline in favor of zero-cost Human-in-the-Middle `#agy` queuing.

---

## [0.1.0] — 2026-10-28 to 2026-11-12

### Added
- Initial Lumos monorepo scaffold (`src/web`, `src/shared`, legacy `src/server`).
- Dual OLED dark visual identity: **Kuro Sakura** 🌸 (`#fb7185`) and **Kuro Midori** 🌿 (`#34d399`) on obsidian `#09090b` with film grain, ambient glow, and Inter `cv02–cv11` typography.
- Mobile-first docked quick-dump Composer, haptic micro-interactions, installable PWA Service Worker (`vite-plugin-pwa`), local SQLite archive, and real-time SSE cross-device sync.
