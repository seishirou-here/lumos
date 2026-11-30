# Setup Cloudflare Workers 24/7 Calendar Reminders (Rp 0)

Panduan ringkas (~5 menit, tanpa kartu kredit) untuk mengaktifkan pengiriman notifikasi pengingat kalender Lumos **24/7 presisi per menit** walau laptop sedang mati/sleep.

---

## Arsitektur Hemat Kuota (Spark Free + Cloudflare Free)
- **Cloudflare Workers Free:** Cron `* * * * *` = 1.440x/hari (<1,5% dari batas 100.000 req/hari).
- **Firestore Spark Free:** Setiap menit Worker **hanya membaca 1 dokumen** (`meta/reminderIndex`) = ~1.440 reads/hari (<3% dari batas 50.000 reads/hari).
- **Anti-Dobel:** Berbagi koleksi dedup atomik `reminderLogs/{dedupId}` dengan Laptop Watcher — jadi kalau laptop nyala, HP tetap cuma terima **1 notif** (+ Windows Toast di laptop).
- **Morning Briefing Opsional:** Setiap jam `07:00 WIB` (bisa dimatikan via `MORNING_BRIEFING_ENABLED = "false"` di `src/worker/wrangler.toml`), kirim ringkasan jadwal hari ini ke HP.

---

## Langkah Aktivasi (Sekali Saja)

### 1. Buat / Login Akun Cloudflare (Gratis)
Daftar gratis di `https://dash.cloudflare.com/sign-up` (tidak perlu kartu kredit).

### 2. Login Wrangler di Terminal
Dari folder `C:\Users\ThinkPad\Projects\lumos\src\worker`:
```powershell
npx wrangler login
```
Browser akan terbuka — klik **Allow** untuk menghubungkan CLI.

### 3. Pasang Secret Service Account Firebase
Pakai file `src/watcher/service-account.json` yang sudah Papa punya (jangan pernah di-commit ke Git!):
```powershell
Get-Content C:\Users\ThinkPad\Projects\lumos\src\watcher\service-account.json -Raw | npx wrangler secret put FIREBASE_SERVICE_ACCOUNT_JSON
```
*(Opsional untuk tes pemicu manual via `POST /run`)*:
```powershell
npx wrangler secret put WORKER_HEALTH_SECRET
```

### 4. Deploy Worker
```powershell
npx wrangler deploy
```
Selesai! Worker akan otomatis aktif menjalankan cron setiap menit dan membaca `meta/reminderIndex` (yang otomatis dibuat oleh web Lumos / watcher laptop saat ada jadwal dengan reminder).

### 5. Verifikasi
- Cek health endpoint: buka `https://lumos-reminders-worker.<subdomain-papa>.workers.dev/health` → harus mengembalikan `{"ok":true,"service":"lumos-reminders-worker"}`.
- Pantau log real-time bila perlu: `npx wrangler tail`.
