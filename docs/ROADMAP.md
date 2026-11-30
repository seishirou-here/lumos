# Project Lumos - Evolution Roadmap (`docs/ROADMAP.md`)

**Document:** Product Evolution & Phased Roadmap  
**Status:** Active — Phase 4 (`v0.5`) Approved by Papa (Seishirou) & Lumi  
**Architecture:** Full-Cloud Offline-First PWA (Firebase Spark Free) + Always-On Windows Watcher + Cloudflare Workers 24/7 Cron  
**Target:** Calm, Private, Rp 0 Personal Command Center & Academic OS

---

## 🧭 Overview

Project Lumos (*Lumi + Memos*) berevolusi dari quick-dump memo harian menjadi **Personal Command Center** yang menyatukan quick-dump memos, dashboard fokus harian, kalender akademik & pribadi bergaya Apple Calendar, selective schedule export, dan pengingat 24/7 — tetap dengan prinsip **Offline-First, Rp 0 Cloud/AI API Cost, Owner-Locked Privacy, dan Human-in-the-Middle**.

---

## ✅ Completed Milestones (`v0.1 – v0.4.1`)

### Phase 1 (`v0.1 – v0.2`) — Core Quick-Dump, Themes & Memo Lifecycle *(Completed)*
- [x] Monorepo scaffold (`src/web`, `src/shared`) dengan identitas OLED dual-theme **Kuro Sakura** 🌸 dan **Kuro Midori** 🌿.
- [x] Installable PWA (`vite-plugin-pwa`), offline-first persistence, dan mobile docked Composer.
- [x] Memo checklist (`Aktif` / `Selesai` / `Semua`), inline `#hashtag` Tag Tracker, Archive/Restore, dan 30-day soft-delete Trash bin.
- [x] Pensiunkan external paid-API Kanban & 9router pipeline demi prinsip Rp 0 token cost.

### Phase 2 (`v0.3 – v0.3.1`) — Full-Cloud Firestore, `#agy` Watcher & FCM Foundation *(Completed)*
- [x] Migrasi ke **Cloud Firestore** (IndexedDB persistent offline cache) + Google Sign-In owner-locked (`firestore.rules`) + live Firebase Hosting (`https://lumos-project-shiro.web.app`).
- [x] Always-On Windows `#agy` Watcher (`src/watcher`) dengan Windows Toast native & auto-start `.vbs` tanpa admin + `lumos-inbox` CLI/Skill Human-in-the-Middle.
- [x] Custom Workbox Service Worker (`src/web/src/sw.ts` via `injectManifest`) untuk FCM Web Push ke HP & peningkatan touch targets mobile.

### Phase 3 (`v0.4 – v0.4.1+`) — Apple-Style Calendar, Timeline & Inline Memo Editing *(Completed)*
- [x] Dual Apple-style Calendar: Desktop 3-pane (`Bulan` / `Minggu` / `Hari` / `Timeline`) & Mobile iOS split-stack (`Bulan` + Agenda + Bottom Sheets).
- [x] Event CRUD + WIB-safe recurrence engine (`weekly`, `monthly`, `yearly`, `until`, `exdates`) teruji unit test (`npm test`).
- [x] Manual Calendar Tag CRUD dengan 8 OLED-safe swatches + 1-click import libur nasional RI (`#libur`).
- [x] Anti-clutter Global & Per-Tag Timeline (`Ringkas Rutin`, collapsed past, month accordions, horizon selector, `Padat`/`Detail`).
- [x] Basic 1-slot FCM Calendar Reminder scheduler di watcher laptop + atomic `reminderLogs` dedup + deep-link tap notif ke event.
- [x] Inline Memo Editing (`Pencil`, `Ctrl+Enter`), long-memo *Baca selengkapnya* truncation, collapsible Tag Tracker & Calendar controls, serta polish top search/add bar (`0bc404d`).

---

## 🎯 Phase 4 (`v0.5`) — "Hari Ini" Hub, Memos Power-Up, Multi-Format Export & 24/7 Cloudflare Reminders *(Active)*

*Menggantikan rencana lama CalDAV Radicale lokal (yang sudah tidak relevan sejak migrasi ke Full-Cloud Firestore).*

### Pillar 1 — Memos Power-Up & "Hari Ini" Command Center
1. **Tanggal Absolut & Filter Tanggal Memos:**
   - Tampilkan tanggal pembuatan format **`DD/MM/YYYY`** (`tabular-nums`) di **kanan bawah** setiap kartu memo (header atas tetap ringkas dengan waktu relatif/jam).
   - **Search Bar + Filter Tanggal di Memos:** Cari teks atau ketik tanggal (`30/11/2026` / `11/2026`), ditambah popover filter tanggal cepat (*Hari ini*, *7 hari*, *Bulan ini*, atau *Pilih tanggal / rentang*).
2. **Memos CRUD Parity:**
   - **Pin / Unpin Memo** (`pinned?: boolean`) agar catatan penting selalu menempel di bagian atas tab Aktif.
   - **Interactive Sub-Checklist (`- [ ]` / `- [x]`):** Centang item di dalam isi memo langsung dari kartu tanpa harus masuk mode edit.
   - **Kosongkan Sampah (Empty Trash):** Hapus permanen seluruh isi tab Sampah dalam 1 aksi dengan konfirmasi 2 langkah.
3. **Memo → Kalender (Zero-AI Bridge):**
   - Tombol 1-klik **"Jadikan Jadwal"** pada kartu memo (membuka `EventModalSheet` dengan isi memo & tag yang cocok sudah terisi).
   - Parser tanggal/jam lokal berbahasa Indonesia tanpa AI API (mis. `"besok 14:00"`, `"jumat 23:59"`, `"12 des 09:00"`) yang memunculkan suggestion chip halus *"+ Tambah ke Kalender"*.
4. **Tab ke-3 `"Hari Ini"` (Default Landing Tab):**
   - Top switcher menjadi 3 tab setara (`Hari Ini | Memos | Kalender`, default terbuka di **`Hari Ini`**).
   - Menampilkan 1 layar tenang: agenda hari ini + upcoming 48 jam, **Pinned Memos**, checklist aktif prioritas, ringkasan `#agy` pending, dan aksi cepat *+ Memo* / *+ Jadwal*.

### Pillar 2 — Selective Multi-Format Schedule Export (100% Client-Side, Rp 0)
1. **Privacy-First Tag Flag (`isPrivate`):**
   - Tambah flag opsional `isPrivate?: boolean` di `CalendarTagItem` (default `true` untuk `#personal`) agar proteksi privasi tetap jalan walau tag di-rename atau Papa membuat tag privat baru.
2. **4 Preset Cepat Dinamis + Custom Checklist:**
   - **Aman di-Share (`Semua kecuali Privat` — default):** otomatis exclude semua tag bertanda privat termasuk event bertag ganda (mis. `#kuliah` + `#personal`), event tanpa tag default tidak ikut, dan catatan/deskripsi default **OFF**.
   - **Ikuti Kalender (`Sesuai Filter Aktif`):** langsung menyalin filter tag yang sedang aktif di layar Kalender.
   - **Custom (`1 / 2 / N Tag`):** reset cepat + checklist bebas tag (bisa pilih 1 tag mis. `#kuliah`, 2 tag, atau kombinasi bebas).
   - **Backup Penuh (`Semua + Privat`):** seluruh tag termasuk privat + catatan/deskripsi **ON** (dengan badge peringatan `Privat`).
3. **Rentang Waktu & Live Counter:**
   - Pilihan cepat *Minggu Ini* · *Bulan Ini* · *Semester (6 Bln)* · *Semua Jadwal*, plus counter live pada tombol aksi (`Export 12 jadwal`).
4. **6 Format Tools Kekinian (Zero Bundle Bloat):**
   - **`.ics` (iCalendar RFC 5545):** Google Calendar, Apple Calendar, Outlook, Notion Calendar — menyertakan `RRULE`, `EXDATE`, dan **`VALARM`** dari setting reminder Lumos.
   - **`.xlsx` (Excel Asli):** lazy-loaded hanya saat klik Export agar ukuran awal PWA tetap ringan, kolom auto-rapi bebas drama separator `,` vs `;`.
   - **`.csv` (UTF-8 BOM):** Google Sheets, Notion Database Import, Airtable, Coda.
   - **`.md` (Markdown — Download & Salin):** Obsidian (`Base Knowledge`), Notion, Logseq, GitHub (pilihan gaya *Tabel* atau *Checklist per tanggal*).
   - **Plain Text (Salin & `.txt`):** WhatsApp, Telegram, Discord, grup kelas.
   - **`.json` (Download & Salin):** Backup struktur penuh & automasi.

### Pillar 3 — Multi-Reminder, Dual-Device Alert & 24/7 Cloudflare Workers Cron
1. **Multi-Reminder & Default Reminder:**
   - Dukung hingga **3 pengingat per event** (`reminderOffsets?: number[]`, tetap backward-compatible dengan `reminderMinutes`), mis. `H-1` + `30m sebelum` + `Tepat waktu`.
   - Default reminder otomatis (mis. event berjam default `30m sebelum`, opsional bisa diatur per tag di Tag Manager).
2. **Dual-Device Alert:**
   - Laptop Watcher (`src/watcher`) mengirim **FCM Push ke HP + Windows Native Toast ke laptop** sekaligus saat event jatuh tempo (plus opsi bunyi notifikasi singkat saat tab web Lumos aktif).
3. **24/7 Precise Cloud Fallback via Cloudflare Workers Cron (`src/worker`):**
   - Menggantikan GitHub Actions sebagai sender utama saat laptop mati/sleep (presisi per menit, 100k req/hari gratis, tidak auto-disable 60 hari).
   - **Firestore Spark Read-Quota Guard (`meta/reminderIndex`):** Web app & watcher menjaga 1 dokumen ringkas `meta/reminderIndex` berisi daftar event aktif yang punya reminder; Cloudflare Worker cron (tiap 1 menit) hanya membaca **1 dokumen/tick** (`1.440 reads/hari` = <3% kuota 50.000 reads/hari Spark Free!).
   - Menggunakan Web Crypto API (RS256 JWT) + Firestore REST API + FCM v1 REST API + dedup atomik `reminderLogs/{dedupId}` yang sama dengan laptop watcher (zero double notification).
   - Morning Briefing FCM opsional (mis. 07:00 WIB ringkasan jadwal hari ini).

---

## 🔮 Phase 5 (`v0.6`+) — Future Backlog *(Ditunda agar v0.5 tetap fokus)*
- **Zero-Friction Capture:** Android PWA `share_target` (share link/teks dari WA/IG/Chrome langsung jadi memo), Voice-to-Text dump (Web Speech API), dan Desktop `Ctrl+K` Command Palette.
- **Obsidian Vault Bridge (`#vault`):** Watcher laptop otomatis / via approval menyimpan memo `#vault` menjadi catatan Markdown ke `Base Knowledge`.
- **Public Busy/Free Availability View:** Halaman publik terpisah (`publicBusy` collection tanpa judul/deskripsi privat) sesuai guardrail privasi di `GEMINI.md`.
- **Habit / Weekly Review Digest:** Check-in harian ringan & rangkuman mingguan otomatis.
