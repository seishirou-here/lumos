# Project Lumos - Technology Stack Specification (`docs/TECH_STACK.md`)

**Document:** Technology Stack & Toolchain Specification  
**Status:** Active (`v0.4.1` live → `v0.5` Phase 4)  
**Architecture:** Unified TypeScript Monorepo (`src/web`, `src/watcher`, `src/worker`, `src/shared`)  
**Authors:** Papa (Seishirou) & Lumi  

---

## 1. Client Stack (`src/web` — Mobile & Desktop PWA)

| Component | Technology | Rationale |
| :--- | :--- | :--- |
| **Framework** | **React 19 + TypeScript** | Predictable component architecture sharing contracts with `src/shared`. |
| **Build & PWA** | **Vite 6 + `vite-plugin-pwa` (`injectManifest`)** | Fast builds, custom top-level Push Service Worker (`src/sw.ts`), installable mobile PWA. |
| **Cloud DB & Sync** | **Firebase JS SDK (`firebase/firestore`)** | Real-time `onSnapshot` sync + persistent IndexedDB offline cache (Spark Free). |
| **Authentication** | **Firebase Auth (Google Sign-In)** | Zero-friction login locked strictly to Papa's email via `firestore.rules`. |
| **Calendar Engine** | **Custom React + Tailwind Calendar (`src/web/src/components/calendar/*`)** | Lightweight Apple Calendar–style Desktop 3-pane & Mobile split-stack with WIB-safe recurrence (`src/shared/recurrence.ts`). |
| **Schedule Export** | **Pure TS generators + lazy-loaded Excel writer** | Client-side `.ics` (`VALARM`), `.csv` (UTF-8 BOM), `.md`, Plain Text, `.json`, and dynamic-import `.xlsx` (zero initial bundle overhead). |
| **Styling & Icons** | **Tailwind CSS + Lucide React** | Kuro Sakura 🌸 & Kuro Midori 🌿 OLED dark themes. |
| **Hosting** | **Firebase Hosting** | Free HTTPS static hosting with SPA rewrites and `no-cache` on `/sw.js`. |

---

## 2. Laptop Watcher & AGY Bridge (`src/watcher`)

| Component | Technology | Rationale |
| :--- | :--- | :--- |
| **Runtime** | **Node.js (v26+)** | Native TypeScript test execution (`node --test`) & compiled ESM watcher build. |
| **Firestore Client** | **`firebase-admin`** | Real-time listeners for `#agy` pending memos and `calendarEvents` reminders using local Service Account JSON. |
| **Notifications** | **FCM Web Push + Windows Native Toast (WinRT PowerShell)** | Zero native C++ dependencies; Dual-Device Alert (phone FCM + laptop Action Center toast). |
| **Auto-Start** | **Windows Startup Hidden `.vbs` (`LumosAgyWatcher.vbs`)** | Always-on at Windows logon without UAC admin elevation, toggled via `watcher:start` / `watcher:stop`. |
| **AGY Integration** | **`lumos-inbox` CLI + AGY Skill** | Human-in-the-Middle review & approval of `#agy` memos inside Antigravity (`agy`). |

---

## 3. 24/7 Cloud Fallback Worker (`src/worker` — `v0.5`)

| Component | Technology | Rationale |
| :--- | :--- | :--- |
| **Runtime** | **Cloudflare Workers + Cron Triggers (`* * * * *`)** | Free Tier (100k req/day), minute-level precision, no 60-day auto-disable, works 24/7 when laptop is off/asleep. |
| **Auth & Cloud APIs** | **Web Crypto API (RS256 JWT) + Firestore REST + FCM v1 REST** | Zero heavy Node polyfills, sub-5ms CPU time per tick. |
| **Read Quota Guard** | **Single-doc `meta/reminderIndex`** | 1 Firestore read per tick (~1,440 reads/day = <3% of Spark Free 50k/day limit) + atomic `reminderLogs` dedup shared with Laptop Watcher. |

---

## 4. Root Scripts (`package.json`)

- `npm run dev:web` — run PWA locally via Vite.
- `npm test` — run pure unit tests (`src/shared/*.test.ts`).
- `npm run typecheck` — strict TypeScript checks across workspaces.
- `npm run build` — build `@lumos/web` and `@lumos/watcher`.
- `npm run watcher:install` / `watcher:start` / `watcher:stop` / `watcher:status` — manage the always-on Windows watcher daemon.
- `npm run inbox:list` — inspect pending `#agy` memos from terminal/AGY.
- `npm run deploy` — build PWA and deploy Hosting + Firestore rules via Firebase CLI.
