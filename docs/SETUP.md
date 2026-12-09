# Setup: asisten AI

Panduan untuk pemilik. Bagian lain (WhatsApp, Vercel) ditambahkan di fase berikutnya.

## 1. API key AI

Cukup **Gemini** untuk mulai. **Groq** sebagai cadangan saat kuota Gemini habis.
**Cloudflare** opsional (cadangan ketiga). Semua punya tingkat gratis.

> Catatan privasi: di tingkat gratis Gemini, percakapan boleh dipakai Google untuk meningkatkan
> produknya. Jangan memasukkan data rahasia saat menguji, dan widget nanti memberi tahu pengunjung.

### a. Google Gemini (utama)

1. Buka https://aistudio.google.com dan masuk dengan akun Google.
2. Setujui ketentuan layanan saat diminta.
3. Buka menu **Get API key** (https://aistudio.google.com/apikey) → **Create API key**.
4. Salin key-nya ke `.env.local`:
   ```
   GOOGLE_GENERATIVE_AI_API_KEY=isi-key-di-sini
   ```
5. Batas pemakaian gratis per key terlihat di AI Studio (menu usage / rate limit).

### b. Groq (cadangan)

1. Buka https://console.groq.com dan daftar (Google/GitHub/email).
2. Buka **API Keys** (https://console.groq.com/keys) → **Create API Key**, beri nama mis. `allend-site`.
3. Salin key (hanya ditampilkan sekali):
   ```
   GROQ_API_KEY=isi-key-di-sini
   ```

### c. Cloudflare Workers AI (opsional)

1. Buka https://dash.cloudflare.com dan buat akun gratis.
2. **Account ID**: buka menu **AI → Workers AI**; Account ID tampil di halaman itu (juga di URL
   dashboard: `dash.cloudflare.com/<account-id>/...`).
3. **API token**: ikon profil → **My Profile → API Tokens → Create Token** → pakai template
   **Workers AI** → Continue → Create Token. Salin token-nya.
   ```
   CLOUDFLARE_ACCOUNT_ID=isi-account-id
   CLOUDFLARE_API_TOKEN=isi-token
   ```

### d. Uji

```bash
npm run ai:test -- --fallback
```

Hasilnya tersimpan di `docs/ai-eval/<tanggal>.md`: jawaban tiap provider untuk 12 pertanyaan
(ID/EN, termasuk jebakan harga dan prompt injection) beserta waktunya. Provider tanpa key otomatis
dilewati.

### Aturan keamanan key

- Key hanya di `.env.local` (tidak ikut git) dan nanti di **Vercel → Settings → Environment
  Variables**. Jangan pernah menaruh key di kode atau mengirimnya lewat chat.
- Bila key bocor: hapus di dashboard penyedia, buat yang baru, ganti di `.env.local` dan Vercel.
- Jangan membuat banyak akun/key untuk menghindari batas gratis; itu melanggar ketentuan layanan.

## 2. Chat web (Fase 2)

1. **Jalankan migrasi.** Supabase → SQL Editor → tempel isi
   `supabase/migrations/20261124000000_v2_ai_assistant.sql` → Run. Membuat tabel `v2_ai_*` dan
   fungsi anti-spam. Tabel v1 tidak disentuh.
2. **Service role key.** Supabase → Project Settings → API Keys → salin `service_role` (atau
   *secret key*) ke `SUPABASE_SERVICE_ROLE_KEY` di `.env.local` dan Vercel. Key ini melewati
   semua RLS: hanya untuk server, jangan diberi awalan `NEXT_PUBLIC_`.
3. **Env lain** (opsional, ada default): `SPAM_MAX_MESSAGES`, `SPAM_WINDOW_MINUTES`,
   `WEB_IP_MAX_MESSAGES`. Pastikan `MESSAGE_SALT` sudah terisi.
4. **Vercel.** Tambahkan semua key AI (bagian 1) dan langkah 2–3 ke Environment Variables, lalu
   redeploy.

### Membuka blokir (sementara, sebelum halaman admin ada)

```sql
-- lihat yang sedang diblokir
select id, channel, identifier, message_count, blocked_at from v2_ai_blocked where unblocked_at is null;
-- buka blokir
update v2_ai_blocked set unblocked_at = now(), unblocked_by = 'admin' where id = '<id>';
delete from v2_ai_events where identifier = '<identifier>';
```

### Membaca obrolan

```sql
select c.channel, m.role, m.content, m.created_at
from v2_ai_messages m join v2_ai_conversations c on c.id = m.conversation_id
order by m.created_at desc limit 50;
```

## 3. WhatsApp (Fase 3)

Hanya lewat **WhatsApp Cloud API resmi dari Meta**. Jangan memakai aplikasi/library tidak resmi
(Baileys, whatsapp-web.js): nomor bisa diblokir permanen.

### a. Pilih mode nomor (keputusan Anda)

| | Nomor baru khusus API | Nomor WhatsApp Business yang sudah ada (coexistence) |
|---|---|---|
| Aplikasi WA Business di HP | Tidak bisa dipakai untuk nomor itu | Tetap bisa dipakai |
| Ambil alih chat | Manual (halaman admin, Fase 4) | Otomatis: begitu Anda membalas dari aplikasi, AI berhenti untuk kontak itu |
| Biaya pesan dari aplikasi | - | Gratis |
| Syarat | Nomor yang belum terdaftar di WhatsApp | Aplikasi WA Business versi 2.24.17+, onboarding lewat Embedded Signup |

### b. Buat app Meta

1. Buka developers.facebook.com → **My Apps → Create app** → tipe **Business**, hubungkan ke
   Business Portfolio Anda.
2. Tambahkan produk **WhatsApp**. Di **API Setup** catat **Phone number ID** →
   `WA_PHONE_NUMBER_ID`. Tambahkan nomor asli Anda (atau nomor tes bawaan untuk uji).
3. **App settings → Basic → App secret** → `WA_APP_SECRET`.
4. Token permanen: business.facebook.com → **Settings → Users → System users** → buat system user
   (Admin) → **Add assets** (app + akun WhatsApp) → **Generate token** dengan izin
   `whatsapp_business_messaging` dan `whatsapp_business_management` → `WA_ACCESS_TOKEN`.
   Token sementara di halaman API Setup kedaluwarsa dalam 24 jam, hanya untuk coba-coba.
5. Isi `WA_VERIFY_TOKEN` dengan teks acak panjang buatan Anda sendiri.

### c. Webhook

Webhook harus bisa diakses dari internet, jadi pakai URL production (atau tunnel seperti
`cloudflared tunnel --url http://localhost:3000` untuk uji lokal).

1. Masukkan semua env `WA_*` ke Vercel (dan `.env.local` bila uji lokal), lalu deploy.
2. Meta → WhatsApp → **Configuration → Webhook → Edit**:
   - Callback URL: `https://allend.site/api/whatsapp`
   - Verify token: nilai `WA_VERIFY_TOKEN` → **Verify and save**.
3. **Webhook fields → Subscribe**: `messages`. Untuk coexistence juga `smb_message_echoes`.
4. Kirim pesan ke nomor bisnis dari HP lain. Log Vercel menampilkan `ai.reply`; error muncul
   sebagai `wa.error` / `wa.send_failed`.

### d. Kuota dan biaya

Sejak 1 Okt 2026 balasan di jendela 24 jam berbayar setelah **1.000 pesan gratis per bulan per
nomor**. Situs menghitung balasannya sendiri (`v2_ai_usage`, kunci `wa_replies`). Saat batas
tercapai dan `WA_OVER_LIMIT=stop`, AI berhenti membalas sampai bulan berikutnya, dan Anda membalas
manual. Ubah ke `continue` hanya bila metode pembayaran sudah dipasang di Meta Billing.

```sql
select * from v2_ai_usage order by period desc, key;
```

### e. Mengembalikan chat ke AI setelah diambil alih

```sql
update v2_ai_conversations set status = 'ai' where channel = 'whatsapp' and external_id = '<nomor, mis. 6281234567890>';
```

## 4. Koleksi feed desain

1. **Jalankan migrasi** sebelum deploy kode ini: Supabase → SQL Editor → tempel isi
   `supabase/migrations/20261203000000_v2_design_feeds.sql` → Run. Menambah kolom
   `layout` di `v2_projects` dan `source_url`, `thumb_path`, `featured`, `posted_on` di
   `v2_project_images`. Tanpa migrasi ini halaman Karya akan error.
2. **Buat koleksi:** Admin → Proyek baru → Kategori *Desain*, Tampilan *Koleksi feed*. Satu
   koleksi per perusahaan; isi Klien, Peran, dan Periode (tampil di kepala grid).
3. **Isi desain:** di halaman proyek, tempel link post Instagram (satu per baris) → *Ambil desain*.
   Gambar diambil dari halaman embed publik Instagram, dikompres jadi WebP ≤100 KB + thumbnail
   ≤40 KB, dan disimpan di Storage. Tanggal post dihitung dari kode link.
4. Link yang gagal (post privat, dihapus, atau dibatasi Instagram): klik *Coba lagi*, atau
   *Unggah gambar* di barisnya untuk memakai file sendiri dengan link yang sama.

## 5. Cetak portofolio PDF

Buka **Admin → Cetak PDF** (`/admin/print`).

1. Pilih bahasa, halaman profil & CV (sertakan/tanpa), mode gambar desain, dan batas gambar per koleksi.
2. Centang proyek yang mau dimasukkan, lalu klik **Perbarui pratinjau**. Tanpa pilihan, yang tercentang adalah proyek unggulan ditambah semua koleksi desain.
3. Klik **Cetak / simpan PDF**, pilih tujuan "Simpan sebagai PDF", ukuran A4, dan aktifkan "Grafis latar".

Untuk koleksi desain, gambar bertanda ★ di halaman proyek dipakai lebih dulu. Pilihan tersimpan di URL, jadi halaman bisa di-bookmark untuk dicetak ulang.
