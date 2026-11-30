# Project Lumos - Actionable Subtasks (TODO)

Tracked subtasks for Papa & Lumi — incremental, thin vertical slices.

---

## Completed Milestones (`v0.1 – v0.4.1+`)
- [x] **v0.1 – v0.2 (Tasks 1–12):** Monorepo scaffold, Kuro Sakura 🌸 & Kuro Midori 🌿, PWA Service Worker, Memo checklist, inline `#tag` tracker, archive, 30-day trash, retired paid-API Kanban/9router.
- [x] **v0.3 (Tasks 13.1–13.4):** Full-Cloud Firestore (IndexedDB offline cache) + Google Auth owner-locked (`firestore.rules`) + Firebase Hosting (`https://lumos-project-shiro.web.app`) + Always-On Windows `#agy` Watcher (`LumosAgyWatcher.vbs`) + `lumos-inbox` AGY skill.
- [x] **v0.3.1 (Tasks 14.1–14.3):** Mobile touch ergonomics (`44px`/`40px`/`36px`) + Custom Workbox `src/sw.ts` (`injectManifest`) + FCM Web Push token management & live phone verification.
- [x] **v0.4 – v0.4.1+ (Task 14.4 + `0bc404d`):** Apple-style Desktop 3-pane & Mobile iOS Calendar, WIB-safe recurrence engine + 7 unit tests, Manual Calendar Tag CRUD + RI holidays preset, Global & Per-Tag anti-clutter Timeline, basic 1-slot FCM reminders + deep-link, inline Memo editing, read-more truncation, collapsible tag/timeline controls, top search/add bar polish.

---

## Active Milestone — Phase 4 (`v0.5`): "Hari Ini", Memos Power-Up, Multi-Format Export & 24/7 Cloudflare Reminders

### Slice 0 — Docs & Repo Sync
- [x] **Task 15.0:** Revisi [ROADMAP.md](./ROADMAP.md), [TODO.md](./TODO.md), [TECH_SPEC.md](./TECH_SPEC.md), [TECH_STACK.md](./TECH_STACK.md), dan [DESIGN.md](./DESIGN.md) sesuai keputusan Phase 4 (`v0.5`).
- [x] **Task 15.0b:** Update `CHANGELOG.md` ke `v0.5.0` & hapus file legacy `src/web/src/lib/calendarStorage.ts`.

### Slice 1 — Shared Contracts, Privacy Flags & Date/Reminder Helpers
- [x] **Task 15.1:** Perluas tipe di `src/shared/types.ts` (`pinned`, `isPrivate`, `defaultReminderOffsets`, `reminderOffsets`, `ReminderIndexDoc`, `ScheduleDraftFromMemo`).
- [x] **Task 15.1b:** Perluas `src/shared/recurrence.ts`, buat `memoDateParser.ts` & `memoChecklist.ts`, update `firestore.rules` + `firestore.rules.example` (`meta/{docId}`), dan lolos unit tests.

### Slice 2 — Memos Power-Up (`DD/MM/YYYY`, Search/Date Filter, Pin, Sub-Checklist, Empty Trash, Memo→Kalender)
- [x] **Task 15.2 – 15.2c:** Implementasi `toggleFirestoreMemoPin`, `emptyFirestoreTrash`, stempel `DD/MM/YYYY` kanan bawah `MemoCard`, sub-checklist `- [ ]` klik langsung, tombol *Jadwal* + deteksi tanggal lokal, Search + Date Filter popover di `MemoStream`, dan 2-step *Kosongkan Sampah*.

### Slice 3 — Tab ke-3 `"Hari Ini"` (Default Landing Tab)
- [x] **Task 15.3:** Buat `TodayView.tsx`, ubah primary switcher jadi 3 tab (`Hari Ini | Memos | Kalender`, default `Hari Ini`), lift shared Calendar subscription ke `App.tsx`, dan hubungkan Memo → Kalender ke `EventModalSheet`.

### Slice 4 — Selective Multi-Format Schedule Export (100% Client-Side, 6 Format)
- [x] **Task 15.4 – 15.4c:** Buat pure generator `src/shared/exportSchedule.ts` (6 format: `.ics` + `VALARM`, native `.xlsx`, `.csv` UTF-8 BOM, `.md` Checklist/Tabel, Teks WA, `.json`) + unit tests, toggle `Tag Privat` di `TagManagerSheet`, dan `ExportScheduleSheet.tsx` dengan 4 preset dinamis.

### Slice 5 — Multi-Reminder UI, Default Reminder, Dual-Device Watcher & `meta/reminderIndex`
- [x] **Task 15.5 – 15.5b:** Multi-Reminder chips (hingga 3 offset + default 30m untuk jadwal berjam), auto-sync `meta/reminderIndex` di `firestoreCalendar.ts` & `reminders.ts`, serta Dual-Device Alert (FCM HP + Windows Toast Laptop).

### Slice 6 — Cloudflare Workers 24/7 Cron (`src/worker`) & End-to-End Verification
- [x] **Task 15.6:** Buat workspace `@lumos/worker` (`src/worker/`, Web Crypto RS256, Firestore REST 1-doc read `meta/reminderIndex`, FCM v1 REST, optional 07:00 WIB Morning Briefing) + unit tests + `docs/SETUP_CLOUDFLARE.md`.
- [x] **Task 15.6b:** Full verification (`npm test` 16/16, `npm run typecheck` 3 workspaces, `npm run build`, Playwright Desktop & Mobile 0 errors / 0 overflow), deploy Firestore rules & Firebase Hosting, dan restart local watcher.
- [ ] **Task 15.6c (Papa):** Jalankan 3 perintah `wrangler login` → `wrangler secret put` → `wrangler deploy` di `src/worker` (lihat `docs/SETUP_CLOUDFLARE.md`) untuk aktivasi cron 24/7 saat laptop mati, dan konfirmasi `git push origin main` bila siap.
