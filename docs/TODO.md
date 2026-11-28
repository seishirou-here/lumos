# Project Lumos - Actionable Subtasks (TODO)

Tracked subtasks for Papa & Lumi:

## Completed Foundation (v0.1 – v0.2)
- [x] **Tasks 1–4, 7–9:** Monorepo scaffold, Kuro Sakura & Kuro Midori themes, PWA Service Worker (`vite-plugin-pwa`), offline-first memo stream, real-time sync.
- [x] **Task 10 & Cleanup:** Removed Hermes Kanban & 9router AI refinement pipeline (`kanban.ts`, `queue.ts`, `refinement.ts`) to eliminate external API costs.
- [x] **Task 12:** Memo checklist (`completed`), tag tracker, archive/restore, and 30-day soft-delete trash system.
- [x] **Task 11.2:** FullCalendar UI (`CalendarView.tsx`) styled with Lumos OLED dark palette.

## Active Milestone (v0.3.1 — Mobile Ergonomics + Phone Notifications Foundation)
- [x] **Task 14.1: Mobile Tab Touch Targets**
  - [x] Memos/Kalender switcher → full-width segmented control, 44px (`min-h-11`) targets.
  - [x] Memo status tabs (Aktif/Selesai/Semua/Arsip/Sampah) → horizontally scrollable chips, 40px (`min-h-10`), 13px labels + count badges.
  - [x] Tag Tracker chips & "Reset filter" bumped to 36px (`min-h-9`).
- [x] **Task 14.2: Phone Notifications Foundation (FCM Web Push, Spark free)**
  - [x] Custom `src/sw.ts` via `injectManifest` (synchronous top-level `push` + `notificationclick` with high-priority options).
  - [x] `lib/push.ts` + 🔔 `NotificationButton` in header (enable / local test / disable, iOS Home Screen hint).
  - [x] Device tokens stored in owner-locked `pushTokens/{sha256(token)}`.
  - [x] Watcher `push.ts` (`sendPushToAllDevices`, stale-token pruning) + `npm run push:test`.
- [x] **Task 14.3: Validate on Papa's phone**
  - [x] `npm run deploy` (rules + hosting) → custom `sw.ts` deployed → `npm run push:test` verified.
- [x] **Task 14.4 (v0.4): Apple-Style Calendar Upgrade + Timeline + FCM Reminders**
  - [x] Shared recurrence engine (`weekly`/`monthly`/`yearly` + `exdates`/`until`) & local timezone date helpers + 7 unit tests (`npm test`).
  - [x] Firestore `calendarTags` & `reminderLogs` owner-locked rules + Manual Tag CRUD with 8 dual-theme swatches (`#kuliah` teal, `#event` amber, `#personal` violet) + 1-click annual RI holidays preset.
  - [x] Desktop (macOS split-pane: Sidebar Mini-Month + Tag Checklist + Month/Week/Day + Right Inspector) & Mobile (iOS dot-grid + Day Agenda + Agenda + Bottom Sheets) Event CRUD.
  - [x] Global & Per-Tag Timeline View with anti-clutter controls (`Ringkas Rutin`, collapsed past, month accordions, horizon selector, `Grup Tag` & `Padat/Detail`).
  - [x] FCM Calendar Reminder scheduler in `src/watcher` + atomic `reminderLogs` dedup + optional GitHub Actions fallback workflow + notification deep-link (`/?tab=calendar&event=<id>`).
  - [x] Build, Playwright Desktop & Mobile visual check (Sakura & Midori), deploy rules & hosting, and live calendar push test.

## Milestone v0.3 — Full Cloud Firestore + `#agy` Always-On Watcher
- [x] **Task 13.1: Checkpoint & Architecture Docs Update**
  - [x] Commit v0.2.0 checkpoint (`1376c46`).
  - [x] Update `TECH_SPEC.md`, `NETWORKING.md`, `TECH_STACK.md`, `TODO.md`, and create `SETUP_FIREBASE.md`.
  - [x] Add `firebase.json`, `firestore.rules`, `firestore.indexes.json`.
  - [x] Extend `MemoItem` in `src/shared/types.ts` with `agyStatus`, `agyNote`, and `agyUpdatedAt`.
- [x] **Task 13.2: Migrate `src/web` (Memos + Calendar) to Cloud Firestore**
  - [x] Install `firebase` SDK and add `src/web/src/lib/firebase.ts` (persistent IndexedDB cache + Google Auth).
  - [x] Implement `firestoreMemos.ts` and `firestoreCalendar.ts` with real-time `onSnapshot`.
  - [x] Add `AuthGate.tsx` login screen & setup guide fallback.
  - [x] Auto-tag `#agy` memos with `agyStatus: 'pending'` and render AGY status badges + outcome notes in `MemoCard.tsx`.
  - [x] Connect `CalendarView.tsx` to Firestore `calendarEvents`.
- [x] **Task 13.3: Always-On Laptop Watcher & AGY Inbox CLI (`src/watcher`)**
  - [x] Create `@lumos/watcher` workspace with `firebase-admin` real-time `#agy` listener.
  - [x] Implement native Windows Toast notifications (`notify.ts`).
  - [x] Implement `inbox.ts` CLI (`list`, `done`, `dismiss`, `test-toast`).
  - [x] Implement Windows Startup Task Scheduler manager (`watcher:install`, `watcher:start`, `watcher:stop`, `watcher:status`).
  - [x] Create AGY skill (`lumos-inbox/SKILL.md`) for Human-in-the-Middle review & approval.
- [ ] **Task 13.4: Firebase Project Provisioning & End-to-End Validation**
  - [ ] Papa creates new Firebase project (Spark Free), enables Google Auth & Firestore, and adds `src/web/.env` + `src/watcher/service-account.json`.
  - [ ] Deploy Firestore Rules & PWA to Firebase Hosting (`npm run deploy`).
  - [ ] Register & start `LumosAgyWatcher` (`npm run watcher:install`).
  - [ ] Test mobile `#agy` dump while laptop offline → boot laptop → verify Windows Toast → approve in `agy`.

## Future Roadmap (See `docs/ROADMAP.md`)
- [ ] **Phase 2:** Semester Timeline View (`#kuliah`, `#event`, `#personal`).
- [ ] **Phase 3:** Scheduled reminders on top of the FCM foundation (pick sender: laptop watcher vs. free GitHub Actions cron).
