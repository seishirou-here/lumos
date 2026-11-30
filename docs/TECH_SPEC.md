# Project Lumos - Technical Specification (TECH_SPEC)

**Project Name:** Project Lumos (*Lumi + Memos*)  
**Tagline:** Full-Cloud Offline-First Command Center — Today Hub, Quick-Dump Memos, Apple-Style Calendar, Multi-Format Export & 24/7 Reminders  
**Status:** Active (`v0.4.1` live → `v0.5` Phase 4 spec locked)  
**Authors:** Papa (Seishirou) & Lumi  

---

## 1. Project Overview & Philosophy

Project Lumos captures thoughts, checklists, calendar events, and `#agy` task requests instantly on mobile or desktop with zero friction, persists them offline-first in Cloud Firestore (Spark Always Free tier), delivers 24/7 precise calendar reminders via Cloudflare Workers + Laptop Watcher, and bridges `#agy` requests to Papa's laptop with zero paid LLM API overhead.

### Core Principles
- **Zero Friction on Mobile & Desktop:** Default `"Hari Ini"` focus hub + instant quick-dump memos, checklist, tag tracking, and Apple-style calendar scheduling.
- **Offline-First Cloud Sync:** Powered by Cloud Firestore's persistent local IndexedDB cache — writes succeed even offline and synchronize automatically on reconnect.
- **Zero Cloud/AI API Cost (Rp 0):** Firebase Spark Free + Cloudflare Workers Free + local pattern parsing (no paid LLM APIs). `#agy` memos queue passively as `pending` until Papa explicitly approves them in Antigravity (`agy`).
- **Owner-Locked Privacy:** All user collections remain strictly locked to Papa's verified Google email; selective schedule exports exclude private tags (`isPrivate: true`, default on `#personal`) by default.

---

## 2. High-Level Architecture (`v0.5`)

```text
┌──────────────────────────────────────────────────────────────────────┐
│                   HP & Laptop Browser (Lumos PWA)                    │
│                 Hosted on Firebase Hosting (HTTPS)                   │
│                                                                      │
│  [ Hari Ini (Default) ]  [ Memos + Date/Search ]  [ Calendar + Export ]
│  [ Firestore Offline Cache (IndexedDB) + Google Auth + Custom sw.ts ] │
└───────────────────────────────┬──────────────────────────────────────┘
                                │ HTTPS / WebChannel (Real-Time)
                                ▼
┌──────────────────────────────────────────────────────────────────────┐
│              Google Cloud Firestore (Spark Free Tier)                │
│                                                                      │
│  - memos/{id}               (memos, pinned, sub-checklist, #agy)     │
│  - calendarEvents/{id}      (events, recurrence, multi-reminders)    │
│  - calendarTags/{id}        (tags, swatches, isPrivate, defaults)    │
│  - meta/reminderIndex       (1-doc compact index for 1m cron)        │
│  - pushTokens/{sha256}      (FCM device tokens)                      │
│  - reminderLogs/{dedupId}   (atomic dedup across Watcher & Worker)   │
│  - Security Rules: locked strictly to Papa's verified Google email   │
└───────────────┬───────────────────────────────────┬──────────────────┘
                │ Firebase Admin SDK (onSnapshot)   │ REST API (1-doc read / 1m)
                ▼                                   ▼
┌────────────────────────────────────┐ ┌───────────────────────────────┐
│     Laptop Papa (Always-On)        │ │  Cloudflare Workers (Rp 0)    │
│                                    │ │  `src/worker` (`* * * * *`)   │
│  [ Lumos Watcher (`src/watcher`) ] │ │                               │
│    ├─► `#agy` -> Windows Toast     │ │  - Web Crypto RS256 OAuth2    │
│    ├─► Due Calendar ->             │ │  - Reads 1 doc:               │
│    │   FCM Push + Windows Toast    │ │    `meta/reminderIndex`       │
│    └─► Keeps `reminderIndex` fresh │ │    (~1,440 reads/day < 3%)    │
│                                    │ │  - Atomic claim `reminderLogs`│
│  [ Antigravity (`agy`) + CLI ]     │ │  - Sends FCM v1 Push 24/7     │
│    └─► Human-in-the-Middle review  │ │  - Optional 07:00 WIB digest  │
└────────────────────────────────────┘ └───────────────────────────────┘
```

---

## 3. Data Collections (Firestore)

### A. `memos/{id}`
Matches `MemoItem` in `src/shared/types.ts`:
- `id`: string (UUID)
- `content`: string (raw memo text, inline `#tags`, optional `- [ ]` / `- [x]` checklist lines)
- `createdAt`: number (epoch ms — rendered in card footer as `DD/MM/YYYY` WIB)
- `updatedAt?`: number
- `tags?`: string[] (extracted lowercase tags)
- `pinned?`: boolean *(v0.5 — pins memo to top of Active stream & Today hub)*
- `completed?`: boolean, `completedAt?`: number
- `archived?`: boolean
- `deletedAt?`: number (soft-delete with 30-day retention; supports bulk Empty Trash)
- `agyStatus?`: `'pending' | 'done' | 'dismissed'`
- `agyNote?`: string, `agyUpdatedAt?`: number

### B. `calendarEvents/{id}`
Matches `CalendarEventItem` in `src/shared/types.ts`:
- `id`: string, `title`: string
- `start`: string (local wall-clock `YYYY-MM-DD` or `YYYY-MM-DDTHH:mm`)
- `end?`: string (local inclusive end date or end datetime)
- `allDay?`: boolean, `description?`: string, `location?`: string
- `tags?`: string[] (tag IDs/slugs referencing `calendarTags`)
- `color?`: `CalendarColorKey`
- `recurrence?`: `{ freq: 'none' | 'weekly' | 'monthly' | 'yearly', interval?, byWeekday?, until?, exdates? }`
- `reminderMinutes?`: number | null *(legacy single-offset, kept backward-compatible)*
- `reminderOffsets?`: number[] *(v0.5 multi-reminder, up to 3 offsets e.g. `[1440, 30, 0]`)*
- `reminderTime?`: string (`HH:mm` WIB for all-day event reminders, default `'07:00'`)
- `createdAt?` / `updatedAt?`: number

### C. `calendarTags/{id}`
Matches `CalendarTagItem` in `src/shared/types.ts`:
- `id`: string (slug), `name`: string (display name without `#`)
- `color`: `'teal' | 'amber' | 'violet' | 'rose' | 'sky' | 'emerald' | 'coral' | 'slate'`
- `isPrivate?`: boolean *(v0.5 — default `true` on `#personal`; excluded automatically by "Aman di-Share" export preset)*
- `defaultReminderOffsets?`: number[] *(v0.5 — optional per-tag auto-filled reminders on new events)*
- `sortOrder`: number, `createdAt`: number

### D. `meta/reminderIndex` *(v0.5 — Quota-Safe Cron Index)*
Compact single-document mirror of active calendar events that have at least one reminder enabled:
- Updated automatically by `src/web` on event create/update/delete and reconciled by `src/watcher` on startup.
- Allows Cloudflare Workers Cron (`* * * * *`) to evaluate due reminders using **1 Firestore read per minute** (~1,440 reads/day = <3% of the 50,000 reads/day Spark Free limit).

### E. `pushTokens/{sha256}` & `reminderLogs/{dedupId}`
- `pushTokens`: FCM Web Push device tokens registered from Papa's phone/desktop PWA.
- `reminderLogs`: Idempotent delivery log (`{ eventId, occurrenceDate, reminderMinutes, title, sentAt, sentBy }`) using atomic `.create()` (and Firestore REST `exists=false` precondition in Cloudflare Worker) so Laptop Watcher and Cloudflare Worker never double-send.

---

## 4. Client-Side Selective Schedule Export (`v0.5`)

100% browser-side (offline-capable, Rp 0) via `src/shared/exportSchedule.ts` + lazy-loaded Excel module (`src/web/src/lib/exportXlsx.ts`):
- **4 Dynamic Presets:**
  1. *Aman di-Share* (`!isPrivate` — excludes any event carrying a private tag even if multi-tagged; untagged excluded by default; descriptions OFF by default)
  2. *Ikuti Kalender* (mirrors currently active calendar tag filters)
  3. *Custom* (quick clear + multi-select tag chips for 1, 2, or N tags)
  4. *Backup Penuh* (all tags + untagged + descriptions ON, badged `Privat`)
- **Date Ranges:** *Minggu Ini* · *Bulan Ini* · *Semester (6 Bln)* · *Semua Jadwal*
- **6 Export Formats:** `.ics` (RFC 5545 + `RRULE` + `EXDATE` + `VALARM`), `.xlsx` (lazy-loaded native Excel), `.csv` (UTF-8 BOM), `.md` (Table / Checklist), Plain Text (WA/Chat), `.json` (full structured backup).

---

## 5. Legacy Local Stack Note
- `src/server` (Express + SQLite + Radicale CalDAV) is archived `v0.2.0` reference and is not used in cloud operation.
