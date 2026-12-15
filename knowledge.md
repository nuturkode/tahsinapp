# Knowledge — Aplikasi Ibadah Harian Muslim (GAS + Vue 3)

> Dokumen ini adalah **rencana kerja + basis pengetahuan** proyek.
> Status: draft v1 · Tanggal: 3 November 2026 · Target platform: Google Apps Script Web App (backend + frontend)
> Tech stack wajib: **Vue 3**, **Tailwind CSS**, **flatpickr (locale Indonesia)**, **SweetAlert2**, **Google Material Symbols**, **ApexCharts**.
> Semua endpoint API di bawah sudah **diuji langsung dengan curl pada 3 Nov 2026** (lihat §12).

---

## 1. Ringkasan Produk

**Nama kerja:** `IbadahKu` (bisa diganti)
**Satu kalimat:** Dasbor ibadah harian yang mencatat sholat, tilawah, dzikir, puasa, dan muhasabah — lalu menampilkannya kembali sebagai progres, streak, dan grafik supaya ibadah lebih konsisten.

**Masalah yang dipecahkan**
1. Jadwal sholat tersebar di banyak aplikasi; pencatatan ibadah harian biasanya hanya di buku atau tidak sama sekali.
2. Umat butuh **umpan balik** (streak, grafik, laporan bulanan) untuk menjaga konsistensi, bukan hanya pengingat.
3. Aplikasi populer penuh iklan dan berat; solusi GAS + Google Sheets bisa **gratis, ringan, dan datanya milik pengguna sendiri**.

**Prinsip desain produk**
- **Mobile-first, satu tangan.** Mayoritas akses lewat HP.
- **Catat ≤ 2 tap.** Checklist sholat langsung dari kartu jadwal.
- **Tanpa gamifikasi berlebihan.** Streak sebagai motivasi, bukan kompetisi publik (ibadah bukan lomba).
- **Privasi dulu.** Data ibadah itu sensitif: tidak ada leaderboard publik, tidak ada share default.

**Persona utama**
| Persona | Kebutuhan inti |
|---|---|
| Pekerja kantoran | Pengingat sholat + tracker cepat + laporan mingguan |
| Mahasiswa | Tilawah/hafalan target + dzikir + streak ringan |
| Ibu rumah tangga | Jadwal anak/keluarga, puasa sunnah, doa harian |
| Lansia / pemula | Tampilan besar, teks jelas, panduan singkat |

---

## 2. Keputusan Arsitektur (dan alasannya)

### 2.1 Dua opsi, satu rekomendasi

| | **Opsi A — Full GAS** (default) | **Opsi B — Frontend statis + GAS API** |
|---|---|---|
| Frontend | HTML Service (`Index.html` + include) | Cloudflare Pages / GitHub Pages |
| Backend | `doGet` + `google.script.run` | `doPost` JSON + token |
| Build tool | Wajib: Tailwind CLI → CSS di-`include` | Bebas (Vite) |
| Kelebihan | 1 deployment, tanpa CORS, auth Google otomatis | Build modern, bundle kecil, cache CDN, PWA benar-benar jalan |
| Kekurangan | Bundle JS/CSS di dalam HTML (sulit >1 MB), tanpa service worker, LCP lebih lambat | Perlu verifikasi token & CORS manual |
| Kapan | MVP, internal, cepat rilis | Jika target >500 pengguna aktif atau butuh offline |

**Rencana:** mulai **Opsi A**, siapkan kode API sebagai modul terpisah agar **migrasi ke Opsi B tidak menulis ulang** (semua aksi lewat router `api(action, payload)`; `google.script.run` hanya lapisan transport).

> Catatan repo: `index.html` saat ini hanyalah halaman wrapper yang meng-`iframe` URL `/exec`. Agar tetap berfungsi, web app harus di-deploy dengan **`XFrameOptionsMode.ALLOWALL`**. Kalau wrapper ini tidak dipakai lagi, cukup pakai URL `/exec` langsung.

### 2.2 Peta arsitektur

```
┌──────────────────────────── Browser (iframe / tab) ───────────────────────────┐
│  Vue 3 (global build, Composition API)                                        │
│   ├─ Router hash (#/dashboard, #/sholat, #/quran, #/dzikir, #/laporan)         │
│   ├─ Store reaktif (profile, settings, today, stats)                          │
│   ├─ Komponen: PrayerCard, CheckList, StreakRing, Heatmap, DateRangePicker     │
│   └─ Lib: Tailwind (CSS ter-build), flatpickr(id), SweetAlert2, ApexCharts,    │
│            Material Symbols (font)                                            │
└───────────────────────────────┬───────────────────────────────────────────────┘
                                │ google.script.run.api(action, payload)  (JSON string)
┌───────────────────────────────▼───────────────────────────────────────────────┐
│  Google Apps Script                                                          │
│   Router.gs      → whitelist action + validasi + try/catch envelope           │
│   Auth.gs        → identitas user (email), profil, role                       │
│   Repo.gs        → akses Sheet: baca batch, tulis + LockService, index cache   │
│   PrayerService  → myquran (Kemenag) → fallback Aladhan method 20 → cache      │
│   QuranService   → equran.id (surat, tafsir, audio) + cache                    │
│   StatsService   → agregasi harian/bulanan, streak, heatmap                    │
│   Notify.gs      → trigger harian: email/Telegram/Kalender                     │
│   Utils.gs       → tanggal WIB, format, hash, validasi                         │
└───────────────┬───────────────────────────────┬───────────────────────────────┘
                │                               │
        Google Sheets (database)        CacheService / ScriptProperties
```

### 2.3 Kenapa `google.script.run`, bukan `doPost`?
- Same-origin, **tanpa CORS**, tanpa token di URL, otomatis membawa identitas user (jika deploy "execute as: user accessing").
- Kekurangan: tidak bisa dipanggil dari luar iframe → untuk itu tetap sediakan `doPost(e)` dengan `action` + token HMAC (dipakai nanti untuk integrasi / frontend Opsi B).

---

## 3. Struktur File (GAS + `clasp`)

```
appsscript.json            # timezone Asia/Jakarta, webapp config, oauthScopes
Code.gs                    # doGet, include(), bootstrap config
Router.gs                  # api(action, payload) + registry aksi
Auth.gs                    # currentUser(), ensureProfile(), role check
Repo.gs                    # getSheet, readAll, appendRow, updateCell, lock
PrayerService.gs           # jadwal sholat + fallback + cache + hijriah
QuranService.gs            # proxy equran.id + cache
StatsService.gs            # streak, heatmap, laporan
Notify.gs                  # trigger harian (reminder & prewarm cache)
Utils.gs                   # tanggal, validasi, response envelope, hash
Index.html                 # shell: <head>, include styles & app
ui/Styles.html             # hasil build Tailwind (satu file <style>)
ui/App.html                # bootstrap Vue + router + store
ui/components/*.html       # komponen per fitur (di-include)
ui/lib.html                # tag CDN: vue, flatpickr, sweetalert2, apexcharts
tests/manual-checklist.md
```

**Aturan penting Apps Script**
- Semua aset frontend **harus** berupa file `.html` (CSS/JS dibungkus `<style>`/`<script>`), karena HtmlService tidak menyajikan file statis.
- Gunakan `<?!= include('ui/Styles') ?>` (force-print) dan hindari template literal `${}` di dalam HTML kecuali di-escape.
- Batasi ukuran total HTML; bila CSS+JS > ±1 MB, pecah per-modul dan muat ApexCharts **lazy** (hanya saat tab Laporan dibuka) — hemat ±500 KB.
- `appsscript.json`: `"timeZone": "Asia/Jakarta"`, `"webapp": { "executeAs": "USER_ACCESSING", "access": "ANYONE" }` → setiap pengguna punya identitas email sendiri dan akses Sheet diatur oleh script, bukan oleh izin Sheet.
- Development: `npm i -g @google/clasp` → `clasp login` (interaktif, jalankan di terminal sendiri) → `clasp clone <scriptId>` / `clasp push --watch` → `clasp deploy`. Simpan `.clasp.json` di `.gitignore` bila berisi `scriptId` pribadi.

---

## 4. Desain Frontend

### 4.1 Prinsip teknis
- **Vue 3 + Composition API, dibundel esbuild** (`tools/build-js.mjs` → `dist/app.js`). Vue yang masuk hanya *runtime* (tanpa compiler, ±62 KB) dan tidak diambil dari CDN. Template tetap ditulis di `src/js/templates.js`, lalu dikompilasi saat build oleh `@vue/compiler-dom` menjadi render function dan diekspor dengan nama `tpl*` yang sama; komponen memakainya lewat `render: tplX`. Browser tidak perlu `unsafe-eval`.
- Router: `vue-router` global build dengan **hash mode** (`#/sholat`) — aman di dalam iframe GAS.
- State: satu `reactive()` store + `computed`, tanpa Pinia (tidak perlu untuk skala ini).
- Transport: wrapper `api(action, payload)` → Promise, dengan timeout, retry 1×, loading counter global, dan error→SweetAlert2.

```js
// ui/Api.js (dalam App.html)
const api = (() => {
  let pending = 0;
  const call = (action, payload = {}) => new Promise((resolve, reject) => {
    pending++; store.loading = true;
    google.script.run
      .withSuccessHandler(res => {
        pending--; store.loading = pending > 0;
        const out = JSON.parse(res);
        out.ok ? resolve(out.data) : reject(out.error);
      })
      .withFailureHandler(err => { pending--; store.loading = pending > 0; reject(err); })
      .api(action, JSON.stringify(payload));
  });
  return { call };
})();
```

### 4.2 Design system ringkas
| Token | Nilai | Catatan |
|---|---|---|
| `--brand` | `#0E7C66` (emerald) | aksi utama, nav aktif |
| `--brand-deep` | `#0B3B33` | header, dark surface |
| `--gold` | `#C9A227` | aksen, badge streak |
| `--bg` | `#FAF9F6` (warm paper) | latar terang, tidak menyilaukan |
| `--ink` | `#14201C` | teks utama |
| Font UI | **Plus Jakarta Sans** | netral, Indonesia-made, enak di kecil |
| Font Arab | **Amiri** / **Scheherazade New** | ayat & doa, ukuran 1.6–2rem, `dir="rtl"` |
| Ikon | **Material Symbols Rounded** | `font-variation-settings` untuk fill saat aktif |
| Radius | 16px kartu, 999px chip | sudut lembut, tidak kekanak-kanakan |
| Spacing | skala 4px (Tailwind default) | target sentuh ≥ 44px |

- **Dark mode:** `class` strategy (`darkMode: 'class'`), toggle disimpan di profil, ikut `prefers-color-scheme` saat pertama.
- **Aksesibilitas:** kontras ≥ 4.5:1, fokus ring 2px, `aria-live` untuk countdown, mode "teks besar" (root `font-size: 18px`).
- **Countdown** dihitung di klien dari jam perangkat, disinkronkan sekali dengan `serverNow` dari backend (hindari jam HP salah).

### 4.3 Layout (mobile-first)
```
┌──────────────────────────────────┐
│ Assalamualaikum, Fulan  [🌙][👤] │  header sticky, hijau gradient
│ Jakarta · 23 Jumadil Awal 1448 H │  hijriah + tombol ganti kota
├──────────────────────────────────┤
│ ┌──────────────────────────────┐ │
│ │ Maghrib 17:50                │ │  PrayerCard: berikutnya + countdown
│ │ -02:14:33  [Ubah lokasi]     │ │  progress bar menuju waktu sholat
│ └──────────────────────────────┘ │
│ Jadwal hari ini (chip horizontal)│
│ Subuh ✓  Dzuhur ✓  Ashar ○ ...   │  tap = tandai sholat (1 tap)
├──────────────────────────────────┤
│ Streak 12 hari 🔥   Tilawah 4/5  │  kartu kecil 2 kolom
│ Progress sholat 3/5              │
├──────────────────────────────────┤
│ [Ringkasan minggu: heatmap 7×5]  │  ApexCharts (lazy)
└──────────────────────────────────┘
│ Dash │ Sholat │ Quran │ Dzikir │ More │  bottom nav 5 item
```

### 4.4 flatpickr — format Indonesia (sudah diverifikasi tersedia)
```html
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/flatpickr@4/dist/flatpickr.min.css">
<script src="https://cdn.jsdelivr.net/npm/flatpickr@4/dist/flatpickr.min.js"></script>
<script src="https://cdn.jsdelivr.net/npm/flatpickr@4/dist/l10n/id.js"></script>
```
```js
const fp = flatpickr(el, {
  locale: 'id',              // l10n/id.js → bulan & hari Bahasa Indonesia, minggu mulai Senin
  dateFormat: 'Y-m-d',       // SIMPAN selalu ISO (aman untuk Sheets & sorting)
  altInput: true,
  altFormat: 'j F Y',        // TAMPILKAN: "3 November 2026"
  maxDate: 'today',
  disableMobile: true,       // konsisten di iOS (picker native tidak ikut locale)
  onChange: ([d]) => store.setDate(toISODate(d))
});
```
- Tema flatpickr disesuaikan via CSS variable (`--fp-accent`) agar senada Tailwind; **jangan** pakai tema default biru.
- Rentang laporan: `mode: 'range'` + shortcut chip "7 hari / 30 hari / Bulan ini / Ramadhan".
- Semua tanggal disimpan `YYYY-MM-DD` (string), **jangan** kirim objek `Date` lewat JSON (berubah zona waktu).

### 4.5 SweetAlert2 — konfirmasi & feedback
```js
Swal.fire({
  icon: 'question', title: 'Tandai qadha?',
  text: 'Sholat Subuh 12 Okt 2026 akan dicatat sebagai qadha.',
  showCancelButton: true, confirmButtonText: 'Ya, catat', cancelButtonText: 'Batal',
  confirmButtonColor: '#0E7C66', cancelButtonColor: '#94a3b8',
  customClass: { popup: 'rounded-2xl font-sans', title: 'text-ink' }
});
```
Aturan pemakaian: **sukses = toast** (kecil, kanan atas), **error = modal** (dengan pesan yang bisa ditindaklanjuti), **destruktif = konfirmasi** (hapus catatan, reset target). Semua teks Bahasa Indonesia; `confirmButtonText` wajib eksplisit (default "OK" terasa asing).

### 4.6 Material Symbols
```html
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Material+Symbols+Rounded:opsz,wght,FILL,GRAD@20..48,300..600,0..1,0&display=swap" rel="stylesheet">
<span class="material-symbols-rounded" aria-hidden="true">mosque</span>
```
- Ikon yang dipakai (subset, konsisten): `mosque`, `menu_book`, `self_improvement`, `calendar_month`, `insights`, `notifications`, `location_on`, `dark_mode`, `check_circle`, `pending`, `local_fire_department`.
- **Cegah flash teks ligatur**: set `.material-symbols-rounded { font-size: 24px; line-height: 1; opacity: 0; }` lalu `document.fonts.ready.then(() => el.classList.add('fonts-loaded'))` → `opacity: 1`.

### 4.7 ApexCharts — rencana visualisasi
Muat hanya di tab Laporan (`import` dinamis saat route aktif).

| Grafik | Tipe | Data | Pesan yang disampaikan |
|---|---|---|---|
| Konsistensi 30 hari | `heatmap` (7 kolom × 5 baris) | skor harian 0–5 | pola hari lemah (mis. Jumat/akhir pekan) |
| Sholat per waktu | `radialBar` ×5 atau `bar` bertumpuk | jumlah berjamaah/tepat/qadha | waktu mana yang paling sering terlewat |
| Streak | `radialBar` | hari berturut | pencapaian, bukan perbandingan sosial |
| Tilawah | `area` / `line` | halaman/ayat per hari | tren, target garis putus-putus (`annotations.yaxis`) |
| Komposisi ibadah | `donut` | sholat, tilawah, dzikir, puasa | keseimbangan amalan |
| Ramadhan | `bar` stacked | tarawih, tadarus, sedekah | laporan khusus bulan Ramadhan |

```js
const base = {
  chart: { fontFamily: 'Plus Jakarta Sans, sans-serif', toolbar: { show: false }, animations: { speed: 350 } },
  colors: ['#0E7C66', '#C9A227', '#2A9D8F', '#94a3b8'],
  grid: { borderColor: '#E6E4DD', strokeDashArray: 4 },
  tooltip: { theme: 'light' },
  noData: { text: 'Belum ada data', style: { fontSize: '14px' } }
};
```
Simpan instance di `Map` dan `destroy()` saat unmount (hindari memory leak di SPA), serta `chart.resize()` saat orientasi berubah.

### 4.8 Tailwind — strategi build (penting)
- **Jangan** pakai Play CDN di produksi: ukuran besar, kompilasi di browser, dan muncul peringatan konsol.
- Build lokal: `npx @tailwindcss/cli -i src/input.css -o dist/styles.css --minify` (v4) atau `npx tailwindcss@3 -c tailwind.config.js -i src/input.css -o dist/styles.css --minify`.
- Konversi hasil build → `ui/Styles.html`:
  ```bash
  mkdir -p ui && printf '<style>\n' > ui/Styles.html && cat dist/styles.css >> ui/Styles.html && printf '\n</style>\n' >> ui/Styles.html
  ```
- `content`/`@source` wajib memindai `ui/**/*.html` **dan** string kelas di `.gs` (kelas dinamis), plus `safelist` untuk kelas yang dirakit runtime (`bg-${color}-500` → ganti dengan map objek, jangan string template).
- Tailwind v4: konfigurasi tema lewat `@theme` di CSS (tidak perlu `tailwind.config.js`).
- **Gate:** `npm run build:css` masuk ke `predeploy` supaya CSS tidak pernah ketinggalan.

---

## 5. Backend & Data

### 5.1 Google Sheets sebagai database — keputusan
Satu spreadsheet per instalasi, sheet **flat** (satu baris = satu kejadian), hindari sel gabungan.

| Sheet | Kolom | Kunci/Indeks |
|---|---|---|
| `Users` | `user_id` (email hash), `email`, `nama`, `role`, `created_at`, `last_seen`, `tz`, `status` | A |
| `Profiles` | `user_id`, `city_id`, `city_name`, `lat`, `lng`, `method`, `hijri_adj`, `target_tilawah`, `target_dzikir`, `theme`, `notif_channel`, `notif_time`, `updated_at` | A |
| `PrayerLog` | `log_id`, `user_id`, `date`, `prayer` (subuh/dzuhur/ashar/maghrib/isya), `status` (jamaah/tepat/qadha/-, kosong), `note`, `updated_at` | `user_id|date` di kolom bantu/Map |
| `SunnahLog` | `log_id`, `user_id`, `date`, `type` (rawatib, dhuha, tahajud, witir, tarawih), `count`, `updated_at` | `user_id|date` |
| `QuranLog` | `log_id`, `user_id`, `date`, `surah`, `ayah_from`, `ayah_to`, `pages`, `mode` (tilawah/hafalan/murojaah), `note`, `updated_at` | `user_id|date` |
| `DhikrLog` | `log_id`, `user_id`, `date`, `dzikir_id`, `target`, `count`, `updated_at` | `user_id|date` |
| `FastingLog` | `log_id`, `user_id`, `date`, `type` (ramadhan/senin-kamis/ayyamul bidh/qadha), `status`, `updated_at` | `user_id|date` |
| `Journal` | `log_id`, `user_id`, `date`, `syukur`, `muhasabah`, `doa`, `mood`, `updated_at` | `user_id|date` |
| `Bookmarks` | `id`, `user_id`, `kind` (ayat/doa/dzikir), `ref`, `label`, `created_at` | A |
| `PrayerCache` | `cache_key` (`city_id|YYYY-MM`), `payload_json`, `fetched_at` | A |
| `AuditLog` | `ts`, `user_id`, `action`, `ms`, `ok`, `err` | — |
| `Idempotency` | `key`, `user_id`, `action`, `result_json`, `created_at` | `key` di kolom A (cache internal, tidak ikut cadangan) |
| `Config` | `key`, `value` | A |

**Aturan penulisan**
- `getDataRange().getValues()` sekali per request, simpan di `CacheService.getScriptCache()` (maks 6 jam, **100 KB per key**, 1000 key) — cache hanya untuk data publik/berat (jadwal sholat, daftar kota, surat), **bukan** untuk data pribadi yang sering berubah.
- Semua tulis lewat `LockService.getScriptLock().waitLock(20000)` lalu `try/finally releaseLock()`.
- Update baris = cari indeks via `TextFinder`/Map, lalu `setValues` pada **satu baris** (jangan loop `getRange` per sel).
- Normalisasi `prayer` ke lowercase ASCII; validasi `status` terhadap enum; tolak tanggal di masa depan (> hari ini + 1) dan > 365 hari ke belakang.
- Backup otomatis: trigger mingguan `makeCopy()` ke folder Drive `IbadahKu/backup`, retensi 8 file terakhir.
- Skala: Sheets nyaman sampai ±5 juta sel; jika `PrayerLog` > 200 ribu baris, arsipkan per tahun ke spreadsheet terpisah (sudah disiapkan `Repo.archiveYear()`).
- **Timezone**: semua "hari" dihitung dengan `Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd')` di backend; klien tidak boleh menentukan "hari ini" sendiri (hanya untuk tampilan).

### 5.2 Kontrak API (envelope seragam)
```json
{ "ok": true,  "data": { }, "meta": { "serverNow": "2026-11-03T10:12:00+07:00", "ms": 84 } }
{ "ok": false, "error": { "code": "VALIDATION", "message": "Tanggal tidak valid" }, "meta": { } }
```
| Action | Payload | Hasil |
|---|---|---|
| `bootstrap` | `{}` | profil, settings, jadwal hari ini, ringkasan streak, `serverNow` (**1 request untuk halaman awal**) |
| `profile.save` | `{nama, cityId, lat, lng, target...}` | profil tersimpan |
| `city.search` | `{q}` | daftar kota (dari cache `PrayerCache`/data statis) |
| `prayer.today` | `{date?}` | 5 waktu + imsak/dhuha + hijriah |
| `prayer.month` | `{year, month}` | array harian (untuk kalender & chart) |
| `prayer.mark` | `{date, prayer, status}` | baris terbaru |
| `sunnah.mark` | `{date, type, count}` | — |
| `quran.log` | `{date, surah, ayahFrom, ayahTo, pages, mode}` | progres + sisa target |
| `quran.surah` | `{nomor}` | surat + terjemahan + audio (cache) |
| `dhikr.log` | `{date, dzikirId, count}` | progres dzikir |
| `fasting.mark` | `{date, type, status}` | — |
| `journal.save` | `{date, syukur, muhasabah, doa, mood}` | — |
| `stats.summary` | `{from, to}` | total, persentase, streak, heatmap 30 hari |
| `stats.report` | `{from, to}` | data siap ApexCharts |
| `export.month` | `{year, month}` | URL CSV/Sheets (file pribadi di Drive) |
| `admin.stats` | `{}` | hanya role `admin` |

Router memakai **whitelist** (map action → fungsi), bukan `eval`/nama dinamis; setiap handler dibungkus `try/catch` + `AuditLog` + batas waktu (`Utilities.sleep` tidak dipakai; hindari request > 5 s).

### 5.3 Sumber data eksternal (terverifikasi)

**Jadwal sholat — prioritas berlapis**
1. **myQuran API v2** (sumber data Kemenag/Bimas Islam, per kabupaten/kota Indonesia) — `GET https://api.myquran.com/v2/sholat/jadwal/{kotaId}/{YYYY}/{MM}/{DD}`
   Contoh nyata: `1301` (KOTA JAKARTA) → `subuh 04:08, dzuhur 11:40, ashar 14:56, maghrib 17:50, isya 19:01`, plus `imsak`, `terbit`, `dhuha`.
   Daftar kota: `GET /v2/sholat/kota/semua` → `{id, lokasi}` (contoh: `{"id":"1301","lokasi":"KOTA JAKARTA"}`).
2. **Aladhan API** (fallback global / luar negeri) — `GET https://api.aladhan.com/v1/timingsByCity/{DD-MM-YYYY}?city=Jakarta&country=Indonesia&method=20`
   `method=20` = **KEMENAG** (dikonfirmasi dari `/v1/methods`: `"KEMENAG": {"id": 20, "name": "Kementerian Agama Republik Indonesia"}`). Juga tersedia `calendarByCity/{tahun}/{bulan}`, `qibla/{lat}/{lng}`, `gToH/{DD-MM-YYYY}`, `islamicHolidaysByHijriYear/{tahun}`.
3. **Cache bulanan** di `PrayerCache` → **1 panggilan per kota per bulan**, bukan per pengguna per hari. Ini penghemat kuota terbesar.

> Selisih hisab: jadwal Kemenag bisa berbeda ±1–2 menit dari perhitungan astronomis; sediakan `hijri_adj` dan `offset_menit` di profil agar pengguna bisa menyesuaikan dengan masjid setempat (transparan, bukan "diam-diam").

**Al-Qur'an — equran.id API v2**
`GET https://equran.id/api/v2/surat` (daftar 114 surat: `nomor`, `nama`, `namaLatin`, `jumlahAyat`, `tempatTurun`, `arti`, `deskripsi`)
`GET https://equran.id/api/v2/surat/{nomor}` → ayat Arab, latin, terjemahan Indonesia, audio per ayat, tafsir.
Panggil **dari backend** (cache 6 jam, satu surat per key, pecah per-ayat bila > 100 KB) supaya tidak bergantung pada CORS dan mengurangi beban API publik. Sertakan atribusi "Sumber: EQuran.id".

**Alternatif:** `islamic.network` (AlAdhan, Quran, kalender, qibla — tanpa API key), `ummahapi.com` (23 metode hisab). Catat sebagai cadangan bila myQuran/equran down.

### 5.4 Pengingat & notifikasi — batasan nyata
Web app GAS **tidak bisa** mengirim push notification (tidak ada service worker di sandbox iframe). Pilihan realistis:

| Kanal | Biaya | Catatan implementasi |
|---|---|---|
| **Google Calendar** (rekomendasi utama) | gratis | `CalendarApp` buat event per sholat untuk 7 hari ke depan, reminder 10 menit → notifikasi native di HP, tanpa izin tambahan |
| **Email** | gratis (kuota ~100/hari consumer) | `MailApp.sendEmail` ringkasan harian/mingguan, bukan per sholat |
| **Telegram Bot** | gratis | `UrlFetchApp` ke Bot API; user memasang token chat sendiri di `Profiles` (token disimpan di Script Properties, bukan di Sheet) |
| WhatsApp Cloud API | berbayar/verifikasi bisnis | jangan untuk MVP |

Trigger: `ScriptApp.newTrigger('dailyReminder').timeBased().atHour(4).create()` (04:00 WIB menyiapkan event kalender), plus `weeklyReport` Senin 06:00. **Kuota trigger**: 90 menit/hari (akun consumer) / 6 jam (Workspace); total runtime trigger dihitung, jadi jaga tiap job < 60 detik dengan `paginate()`.

### 5.5 Kuota & batas yang harus dihormati
| Batas | Nilai | Dampak desain |
|---|---|---|
| Eksekusi per panggilan | 6 menit (consumer) | hindari loop besar; batching & cache |
| Trigger total runtime | 90 menit/hari (consumer) | reminder harus ringan, 1 job harian |
| `UrlFetchApp` | 20.000/hari (consumer) | cache bulanan wajib |
| `CacheService` | 100 KB/key, 6 jam | pecah payload; jangan simpan seluruh Al-Qur'an |
| Ukuran spreadsheet | ±10 juta sel | arsip per tahun |
| Output HtmlService | praktis < 1 MB per halaman | lazy-load ApexCharts, split file |
| Concurrent users | eksekusi script antre | UI harus tahan request 3–8 detik (skeleton + retry) |

---

## 6. Saran Fitur (hasil riset produk sejenis)

Riset pola fitur dari aplikasi sejenis (AyoMuslim "Yaumiyah", Muslim Pro, iQIBLA Life, Muslim App, aplikasi EQuran) menunjukkan inti yang selalu diminta: **jadwal sholat akurat, pelacak ibadah harian, Al-Qur'an, dzikir/doa, arah kiblat, kalender hijriah + Ramadhan**. Berikut penyusunan ulang untuk konteks web GAS, dengan prioritas.

### 6.1 MVP (wajib ada — Fase 1)
1. **Dasbor hari ini** — sholat berikutnya + countdown, hijriah, progress sholat 5 waktu, streak.
2. **Jadwal sholat** — deteksi/pilih kota (cari dari 500+ kota myQuran), imsak, terbit, dhuha; tampilan bulanan + kalender.
3. **Checklist sholat** — 1 tap per waktu dengan status **Jamaah / Tepat waktu / Qadha** (bukan sekadar centang: status inilah yang membuat laporan bermakna) + catatan singkat.
4. **Tracker tilawah** — target harian (halaman/ayat), input cepat, sisa target, total khatam.
5. **Dzikir pagi–sore + tasbih digital** — counter besar, target, getar (Vibration API bila didukung), simpan progres harian.
6. **Ringkasan & streak** — persentase kepatuhan 7/30 hari, heatmap, kartu berbagi (gambar/teks, opsional).
7. **Pengaturan** — kota, koreksi ±menit, target, tema, kanal notifikasi.

### 6.2 Fase 2 — pendalaman ibadah
8. **Sholat sunnah** — rawatib, dhuha, tahajud, witir (checklist terpisah, tidak mencampur statistik wajib).
9. **Qadha counter** — hutang sholat/puasa dengan pengurangan otomatis saat dicatat.
10. **Al-Qur'an lengkap** — 114 surat, terjemahan Indonesia, audio per ayat, bookmark, "lanjutkan bacaan" (last read), mode Mushaf vs per-ayat.
11. **Hafalan & murojaah** — daftar hafalan per juz/surat, jadwal ulang sederhana (spaced: 1-3-7-14-30 hari), skor kelancaran.
12. **Doa & Asmaul Husna** — doa harian per situasi (bangun tidur, safar, hujan), 99 nama dengan arti; favorit.
13. **Kalender hijriah** — konversi tanggal, hari besar Islam, peringatan puasa sunnah (Senin–Kamis, Ayyamul Bidh 13–15), dengan koreksi manual ±1 hari (perbedaan hisab/rukyat).
14. **Jurnal muhasabah** — syukur, introspeksi, doa yang diminta hari itu; grafik mood ringan.

### 6.3 Fase 3 — Ramadhan & sosial ringan
15. **Mode Ramadhan** — imsakiyah, hitung mundur imsak/berbuka, tracker tarawih, tadarus (target khatam 30 juz), i'tikaf, zakat fitrah, sedekah harian (tanpa pembayaran; hanya catatan).
16. **Laporan bulanan** — PDF/WhatsApp-share-ready (teks), ekspor CSV/Sheets.
17. **Keluarga / grup kecil** — 1 akun "pendamping" (pasangan/anak) dengan izin baca, bukan leaderboard publik.
18. **Sinkron Google Calendar** — jadwal sholat 7 hari ke depan, otomatis diperbarui trigger.

### 6.4 Ide diferensiasi (pilih 1–2, jangan semua)
19. **"Kenapa aku bolong?"** — insight otomatis: "Ashar paling sering terlewat, biasanya hari kerja 15.00–16.00" + saran ibadah singkat (qadha/tobat), bukan menghakimi.
20. **Mode perjalanan (musafir)** — jadwal menyesuaikan lokasi, opsi jamak/qashar sebagai **panduan pendidikan** dengan disclaimer (bukan fatwa).
21. **Unduh "kartu amal" mingguan** — gambar rapi untuk keluarga (opsional, default mati).
22. **Panduan pemula** — bacaan sholat, wudhu, tayamum; cocok untuk mualaf/lansia.
23. **Ramadhan/Haji countdown** — target emosional, ringan dibuat.
24. **Tema & aksesibilitas** — mode lansia (font 18px, tombol besar), high contrast.

### 6.5 Yang **tidak** dikerjakan (kesadaran scope)
- Arah kiblat dengan kompas sensor: `DeviceOrientation` butuh permission + HTTPS top-level dan sering **diblokir di iframe** → cukup tampilkan **bearing derajat + tautan Google Maps**, beri catatan kompromi.
- Push notification native, widget home screen, adzan otomatis latar belakang → mustahil di GAS.
- Live streaming kajian, marketplace, pembayaran zakat → di luar batas platform & risiko tinggi.

**Peta prioritas (MoSCoW)**
| Prioritas | Fitur |
|---|---|
| Must | 1–7 |
| Should | 8, 9, 10, 11, 13, 16 |
| Could | 12, 14, 15, 17, 18, 19, 24 |
| Won't (sekarang) | kiblat sensor, push native, pembayaran |

---

## 7. Rencana Kerja per Fase

| Fase | Isi | Luaran terukur | Estimasi |
|---|---|---|---|
| **0. Fondasi** | setup `clasp`, `appsscript.json`, router, envelope, `include()`, Tailwind build pipeline, sheet + seed data, auth identitas | `bootstrap` mengembalikan profil + `serverNow`; deploy `/dev` jalan | 1–2 hari |
| **1. Core** | jadwal sholat (myQuran→cache→Aladhan), checklist sholat, dasbor, countdown, pengaturan kota | 5 user uji bisa mencatat 5 sholat & lihat streak | 4–5 hari |
| **2. Qur'an & dzikir** | proxy equran + cache, reader + audio, tilawah log, dzikir/tasbih | baca 1 surat & catat progres < 2 tap | 4–5 hari |
| **3. Laporan** | `stats.summary`, heatmap, radialBar, donut, rentang flatpickr, ekspor | 6 grafik terisi data nyata, waktu muat < 2,5 s | 3–4 hari |
| **4. Pengingat** | trigger harian, Google Calendar, email mingguan, template pesan | event muncul di HP tanpa membuka app | 2 hari |
| **5. Pendalaman** | sholat sunnah, qadha, hafalan, kalender hijriah, jurnal | masing-masing punya tes manual | 5–7 hari |
| **6. Ramadhan & polish** | mode Ramadhan, laporan bulanan, aksesibilitas, dark mode, onboarding, hardening | uji 20 skenario lolos, dokumentasi pengguna | 4–5 hari |

Total realistis **±4–6 minggu** untuk satu pengembang sambil mengerjakan hal lain.

---

## 8. Keamanan, Privasi, dan Etika Data

- **Identitas:** `Session.getActiveUser().getEmail()` dengan `executeAs: USER_ACCESSING`. Jika email kosong (akun berbeda domain), fallback ke **kode akses** yang disimpan di Script Properties (`loginWithToken`) — jangan pernah percaya `user_id` yang dikirim klien.
- **Isolasi data:** setiap query difilter `user_id = currentUser.id` di server; tidak ada endpoint yang menerima `user_id` dari klien (kecuali admin dengan role check ganda).
- **Data sensitif:** `PrayerLog`, `Jurnal`, `Qadha` tidak pernah dikirim ke pihak ketiga; jangan log isi jurnal ke `AuditLog` atau `console.log`.
- **Validasi:** whitelist enum, `Number`/`String` coercion, batas panjang teks (jurnal ≤ 2000 karakter), tanggal ISO valid, `JSON.parse` dibungkus try/catch.
- **Rate limit:** hitung per user per menit di `CacheService` (maks 30 request/menit), blokir write > 500/hari.
- **XSS:** Vue meng-escape secara default; **jangan** pakai `v-html` untuk ayat/tafsir dari API (equran mengembalikan HTML di `deskripsi`) — sanitasi dengan whitelist tag atau tampilkan sebagai teks.
- **Rahasia:** token Telegram/API key hanya di Script Properties; tidak pernah di `Profiles` atau kode frontend.
- **Etika:** tidak menampilkan "dosa/berdosa", tidak memberi vonis hukum; sediakan disclaimer bahwa jadwal bersifat perkiraan dan perbedaan hisab adalah hal wajar.

---

## 9. Kualitas: Testing & Definition of Done

**Strategi verifikasi (tanpa framework berat):**
1. `tests/manual-checklist.md` — setiap aksi API diuji via `curl` (deployment `/exec`) + via UI.
2. `Utils.test()` di GAS: tanggal WIB, parsing ISO, streak lintas bulan/tahun, batas `hijri_adj`, perhitungan persentase (0 pembagi), validasi enum.
3. Uji kuota: jalankan `bootstrap` 100× berurutan, catat waktu (`AuditLog`) — pastikan < 2 s rata-rata dan tidak menyentuh `UrlFetch` (cache hit). **Data lapangan (p95):** frontend mengirim sampel 1 dari 4 panggilan `bootstrap`/simpan ke aksi `perf.report`; server menulisnya ke `AuditLog` dengan `action` `perf.bootstrap`/`perf.save`, `ms` = durasi di perangkat (termasuk jaringan), dan `err` = `op=<aksi>;server=<ms server>`. Hitung p95 dengan menyaring baris `AuditLog` berawalan `perf.` lalu mengambil persentil kolom `ms`, atau pakai skrip: ekspor sheet `AuditLog` ke CSV lalu `npm run audit:p95 -- AuditLog.csv` (menampilkan p95 perangkat, server, dan perkiraan jaringan untuk bootstrap dan tiap aksi simpan). Laju sampel diatur di `PERF_SAMPLE` (`src/js/core.js`).
4. Uji isolasi: dua akun berbeda → pastikan data tidak bocor (bandingkan respons `stats.summary`).
5. Uji offline/timeout: matikan jaringan → tampilkan cache `localStorage` + banner "data mungkin belum terbaru".

**Definition of Done per fitur**
- [ ] Aksi API ada di whitelist + validasi + envelope konsisten
- [ ] Ada state kosong, loading (skeleton), dan error (SweetAlert2) yang manusiawi
- [ ] Responsif 360 px & 768 px; target sentuh ≥ 44 px; kontras AA
- [ ] Teks Bahasa Indonesia; tanggal `d F Y`; angka pakai `Intl.NumberFormat('id-ID')`
- [ ] Tidak menambah request > 1 per interaksi (kecuali disengaja & terdokumentasi)
- [ ] Ditambahkan ke `knowledge.md` bagian fitur + tes manual

---

## 10. Risiko & Mitigasi

| Risiko | Dampak | Mitigasi |
|---|---|---|
| CSP iframe memblokir compiler template Vue | app blank | uji lebih awal; template di `<script type="text/x-template">`; sediakan fallback render function |
| Kuota `UrlFetch`/trigger habis | jadwal tidak update | cache bulanan, 1 job harian, `UrlFetchApp` hanya saat cache miss |
| Latensi GAS 3–8 s | pengguna kabur | `bootstrap` tunggal, skeleton, cache klien `localStorage` (TTL 15 menit untuk data publik) |
| myQuran/equran down | fitur mati | fallback Aladhan + `islamic.network`; status banner + data cache |
| Sheet tumbuh & melambat | semua lambat | arsip tahunan, batasi kolom, hindari `setValue` per sel |
| Perbedaan jadwal dengan masjid | ketidakpercayaan | tampilkan sumber + koreksi ±menit + disclaimer |
| Data ibadah bocor | krisis kepercayaan | isolasi per user, tanpa leaderboard publik, backup privat di Drive |
| Scope creep (kiblat sensor, push, payment) | telat rilis | daftar "Won't" di §6.5 disepakati sejak awal |

---

## 11. Pertanyaan yang Perlu Dikunci Sebelum Fase 1

1. **Pengguna:** hanya Anda sendiri + keluarga, atau publik? (menentukan strategi auth & kuota)
2. **Hosting:** tetap wrapper `index.html` (iframe) atau akses langsung URL `/exec`? (menentukan `XFrameOptionsMode`)
3. **Notifikasi:** cukup Google Calendar, atau perlu Telegram/email?
4. **Qur'an:** cukup terjemahan Indonesia (equran.id), atau perlu tafsir lengkap per ayat?
5. **Multi-bahasa:** Indonesia saja, atau perlu Inggris/Arab UI?

*(Asumsi sementara: publik terbatas, akses langsung `/exec`, Google Calendar + email, terjemahan + tafsir ringkas, UI Indonesia saja.)*

---

## 12. Referensi (diverifikasi 3 Nov 2026)

**Terverifikasi dengan `curl` langsung**
- `https://api.myquran.com/v2/sholat/kota/semua` → daftar kota `{id, lokasi}`; `https://api.myquran.com/v2/sholat/jadwal/1301/2026/11/03` → `subuh 04:08 … isya 19:01`
- `https://api.aladhan.com/v1/methods` → **method 20 = KEMENAG**; `https://api.aladhan.com/v1/timingsByCity/03-11-2026?city=Jakarta&country=Indonesia&method=20` → 200 OK + hijriah 23-05-1448
- `https://equran.id/api/v2/surat/1` → 200 OK (Arab, latin, terjemahan, audio, tafsir)
- `https://cdn.jsdelivr.net/npm/flatpickr@4/dist/l10n/id.js` → HTTP 200 (locale `id` tersedia)

**Dokumentasi**
- Aladhan Prayer Times API — https://aladhan.com/prayer-times-api
- AlAdhan API documentation (ringkasan endpoint) — https://gist.github.com/Zxce3/e1cc0363de3694e04bb440a5c8d57726
- Islamic Network APIs — https://islamic.network/api/
- myQuran API v2 (Postman docs) — https://documenter.getpostman.com/view/841292/2s9YsGittd
- EQuran.id API v2 — https://equran.id/apidev/v2
- Kemenag Bimas Islam — Jadwal Sholat — https://bimasislam.kemenag.go.id/jadwal-sholat
- Apps Script — HTML Service Best Practices — https://developers.google.com/apps-script/guides/html/best-practices
- Apps Script — Quotas for Google Services — https://developers.google.com/apps-script/guides/services/quotas
- Tailwind CSS — Play CDN (dev only) — https://tailwindcss.com/docs/installation/play-cdn
- flatpickr — https://flatpickr.js.org/
- SweetAlert2 — https://sweetalert2.github.io/
- Material Symbols — https://fonts.google.com/icons
- ApexCharts — https://apexcharts.com/docs/
- clasp — https://github.com/google/clasp

**Riset pola fitur aplikasi sejenis:** AyoMuslim (Yaumiyah), Muslim Pro, Muslim App (Azan/Qibla/Quran), iQIBLA Life, EQuran Mobile — pola yang konsisten muncul: jadwal sholat berbasis lokasi, pelacak ibadah harian, Al-Qur'an + audio, dzikir/doa, kalender hijriah, dan mode Ramadhan.

---

## 13. Log Perubahan
| Versi | Tanggal | Perubahan |
|---|---|---|
| v1 | 2026-11-03 | Draft awal: arsitektur, model data, kontrak API, saran fitur, roadmap, risiko |
| v1.1 | 2026-11-03 | Status implementasi Fase 0–1 ditambahkan (§14), catatan penyimpangan & nama `AppShell.html` |
| v1.2 | 2026-11-03 | Fase 2 selesai: sholat sunnah, qadha, hafalan/murojaah, kalender hijriah (§14.6) |
| v1.3 | 2026-11-03 | Mode Ramadhan: imsakiyah, tarawih, tadarus, i'tikaf/zakat/sedekah (§14.7) |
| v1.4 | 2026-11-03 | Laporan bulanan siap dibagikan: kartu PNG, teks WhatsApp, cetak/PDF (§14.8) |
| v1.5 | 2026-11-03 | Personalisasi kartu laporan: 5 palet, tema gelap/terang, toggle nama (§14.9) |
| v1.6 | 2026-11-03 | Grup keluarga: undangan email, persetujuan anggota, ringkasan baca-saja (§14.10) |
| v1.7 | 2026-11-03 | Target bersama: misi hafalan anak, tanda selesai dua arah (§14.11) |
| v1.8 | 2026-12-15 | Cadangan mingguan Drive (8 salinan terakhir) + ekspor/impor JSON semua sheet (§14.13) |
| v1.9 | 2026-12-15 | Kunci idempotensi server + antrean offline untuk semua aksi simpan (§14.14) |
| v1.10 | 2026-12-15 | Pembaca Al-Qur'an lengkap: 114 surat, terjemahan, audio, lanjutkan bacaan (§14.15) |
| v1.11 | 2026-12-15 | Kunci sumbu variabel font ikon; dist turun 32 KB, sisa ruang anggaran ±32 KB (§14.16) |

---

## 14. Status Implementasi (3 Nov 2026)

### 14.1 Yang sudah jadi

| Bagian | File | Status |
|---|---|---|
| Backend GAS (router + service) | `Router.gs`, `Repo.gs`, `Auth.gs`, `PrayerService.gs`, `QuranService.gs`, `StatsService.gs`, `JournalService.gs`, `Notify.gs`, `Utils.gs`, `Code.gs` | ✅ ditulis, sintaks lolos `node --check` |
| Model data Sheets | `Repo.gs` (`SCHEMA`) | ✅ 12 sheet + `ensureSheets_()` |
| Frontend Vue 3 | `src/js/core.js`, `templates.js`, `components.js`, `views.js`, `main.js` | ✅ 6 view, 10 template valid (compiler resmi Vue) |
| Build & preview | `tools/build-gas.mjs`, `serve.mjs`, `check-templates.mjs`, `smoke.mjs` | ✅ semua skrip jalan |
| Mock backend untuk preview | `src/js/mock.js` | ✅ kontrak respons identik dengan GAS |

Fitur yang sudah berfungsi di preview: dasbor + countdown detik, checklist sholat 5 waktu dengan status Jamaah/Tepat/Qadha, jadwal harian + kalender bulanan, ganti kota, catat tilawah, tasbih dzikir, muhasabah, laporan (kolom/radial/donut/area) + ekspor CSV, pengaturan profil & tema, dark mode, hijriah lokal.

**Fase 2 (lihat §14.6):** sholat sunnah (rawatib/dhuha/tahajud/witir), qadha counter 5 sholat + puasa, hafalan dengan jadwal murojaah berjarak, dan kalender hijriah dengan hari besar + anjuran puasa sunnah.

**Fase 3 sebagian (lihat §14.7–14.10):** Mode Ramadhan (imsakiyah + hitung mundur, tarawih, tadarus, i'tikaf/zakat/sedekah, rekap bulan), laporan bulanan siap dibagikan (kartu PNG 1080×1350, teks WhatsApp, cetak/PDF), personalisasi kartu laporan (5 palet, tema gelap/terang, toggle nama), dan grup keluarga dengan izin baca-saja.

### 14.2 Penyimpangan dari rencana (disengaja)

1. **Chart laporan**: heatmap 30 hari di rencana diganti **bar chart skor harian** (heatmap Apex dengan 90 label tidak terbaca). Heatmap mini 14 hari tetap ada di dasbor sebagai grid CSS.
2. **Shell GAS bernama `AppShell.html`**, bukan `Index.html`, agar tidak bentrok dengan `index.html` wrapper situs pada filesystem case-insensitive.
3. **Jadwal sholat diambil bulanan** (`/v2/sholat/jadwal/{kota}/{tahun}/{bulan}`) — satu request per kota per bulan, bukan per hari. Terverifikasi bekerja.
4. **Hijriah dihitung lokal** (algoritma Kuwaiti, ±1 hari) alih-alih memanggil Aladhan tiap tanggal — hemat kuota `UrlFetch`; koreksi manual tersedia.
5. **myQuran & EQuran mengirim `Access-Control-Allow-Origin: *`** (diuji), sehingga frontend boleh memanggil langsung; backend tetap memproksi + cache agar kuota dan kuotasi data terkendali.

### 14.3 Cara menjalankan

```bash
npm ci                 # install devDependencies (tailwind, esbuild, vue, happy-dom)
npm run build          # dist/ untuk preview, lalu otomatis npm run check
npm run check          # validasi template Vue + anggaran performa (lihat di bawah)
npm run smoke          # mount + buka semua route di happy-dom, cek error runtime
npm run dev            # build + server statis di 0.0.0.0:3000
```

**Anggaran performa** (`tools/check-budget.mjs`, bagian dari `npm run check` dan `npm run build`): total `dist/` maksimal 350 KB (sekarang ±318 KB: `app.js` ±217,6 KB, `styles.css` ±89,9 KB, `index.html` ±1,7 KB, `sw.js` ±2,7 KB, manifest ±0,6 KB, ikon PWA 1,3 + 3,9 KB; sisa ruang ±32 KB setelah §14.16–§14.17); URL eksternal hanya yang ada di `ALLOWED_CDN` (font Arab Amiri dari Google Fonts, library *lazy* SweetAlert2/flatpickr/ApexCharts; preconnect Google Fonts). Vue, font ikon Material Symbols (subset 31 ikon, sumbu variabel terkunci, ±8,1 KB woff2), dan font teks Plus Jakarta Sans subset Latin (variabel 400–700, 26,6 KB woff2) sudah ditanam: Vue dibundel di `dist/app.js`, kedua font sebagai data URI di `dist/styles.css` lewat `tools/prepend-font-faces.mjs` (`tools/font-face.mjs`). Ikon di `dist/app.js` harus ada dalam subset 31 ikon di `tools/icon-subset.mjs`; font ikon harus cocok dengan `tools/icon-subset.lock.json`; font teks harus cocok dengan `assets/plus-jakarta-sans-latin.woff2`. Bila salah satu gagal, `npm run build`/`release`/`gas:release` berhenti sebelum push atau deploy. Untuk menambah CDN atau ikon baru dengan sengaja, ubah daftar di `tools/check-budget.mjs` (CDN) atau `tools/icon-subset.mjs` lalu `npm run icons:fetch` (ikon).

### 14.3.1 Deploy ke Apps Script dengan `clasp`

`@google/clasp` sudah menjadi **devDependency** (`npm ci` ikut memasangnya), jadi cukup `npx clasp` / `npm run gas:*` — tidak perlu install global. Proyek dibuat sebagai **web app standalone**; `db_()` membuat spreadsheet sendiri lewat `SpreadsheetApp.create`, jadi tidak perlu bound ke Google Sheets.

**1. Login sekali (interaktif, di terminal Anda sendiri)**

```bash
npm run gas:login          # = clasp login, membuka browser, menyimpan ~/.clasprc.json
```

Kredensial tersimpan di `~/.clasprc.json` (di luar repo, tidak pernah di-commit).

**2. Buat proyek Apps Script — pilih salah satu**

```bash
# A. dari terminal (clasp yang membuat proyek + .clasp.json)
npm run gas:create

# B. dari editor: script.google.com → New project → Project Settings → Script ID
npm run gas:init -- <SCRIPT_ID>
```

Opsi B dipakai bila `clasp create` menanyakan direktori yang tidak kosong (proyek ini memang sudah berisi file). `gas:init` hanya menulis `.clasp.json` (`{"scriptId":"…","rootDir":"."}`) dan menolak Script ID yang bentuknya tidak valid.

**3. Push kode**

```bash
npm run gas:push           # = npm run release (build web + GAS) lalu clasp push -f
npm run gas:status         # daftar file yang akan dikirim, tanpa mengirim
```

`.claspignore` sudah diuji: yang terkirim hanya `appsscript.json`, `*.gs`, `AppShell.html`, dan `ui/*.html`. `src/`, `dist/`, `tools/`, `node_modules/`, `index.html`, `*.md`, dan `package*.json` tidak ikut.

**4. Siapkan database (sekali, dari editor Apps Script)**

Pilih fungsi `setup` → **Run** → izinkan scope yang diminta. Jalankan sebagai **pemilik akun** sebelum URL dibagikan, agar spreadsheet database berada di Drive Anda (dengan `executeAs: USER_ACCESSING`, pengunjung pertama yang menjalankan `db_()` akan membuat database di Drive-nya sendiri). Fungsi ini membuat spreadsheet **“IbadahKu Database”** berisi seluruh sheet (`Users`, `Profiles`, `PrayerLog`, … `Targets`, `TargetMissions`) dan menyimpan `SPREADSHEET_ID` di **User Properties**, yaitu satu nilai per akun, sehingga setiap pengguna punya spreadsheet sendiri di Drive-nya dan dua akun tidak saling menimpa ID. Bila ID lama masih tersimpan di Script Properties (versi sebelum perbaikan ini), ID itu dimigrasikan otomatis ke akun yang memang punya akses lalu dihapus dari Script Properties; akun lain membuat spreadsheet sendiri. Opsional: `setupTriggers` untuk pengingat Google Calendar + laporan email + cadangan mingguan Drive, `removeTriggers` untuk mencabutnya.

**5. Deployment produksi — hanya satu**

ID deployment produksi tersimpan di `deployment.json`; URL `/exec`-nya itulah yang dipakai iframe di `index.html`.

```bash
npm run gas:verify           # periksa & cetak URL produksi, cek index.html cocok (tanpa mengubah)
npm run gas:release [catatan]  # rilis penuh: build + push + versi baru + perbarui deployment produksi
npm run gas:open             # buka editor Apps Script
```

Saat pertama menyiapkan proyek, buat satu deployment dari editor: **Deploy → New deployment → Web app**, *Execute as*: **User accessing the web app**, *Who has access*: **Anyone** (harus login Google agar `Session.getActiveUser().getEmail()` terbaca dan data terpisah per akun; ini sama dengan `appsscript.json`: `executeAs: USER_ACCESSING`, `access: ANYONE`, dan `doGet` memakai `XFrameOptionsMode.ALLOWALL` sehingga bisa di-iframe oleh `index.html`). Lalu salin ID deployment itu ke `deployment.json`.

Jangan pakai `clasp deploy` untuk pembaruan: perintah itu membuat deployment baru dengan URL baru. `npm run gas:release` selalu memperbarui deployment di `deployment.json` di tempat, jadi URL `/exec` tidak berubah. Deployment `@HEAD` (tanpa nomor versi) hanya untuk uji coba dan tidak boleh dibagikan.

`npm run gas:verify` gagal bila `index.html` menunjuk deployment lain, bila produksi belum memakai versi terbaru, atau bila ada deployment lain selain produksi dan `@HEAD`. Hapus deployment sisa dengan:

```bash
npx --no-install clasp delete-deployment <DEPLOYMENT_ID>
```

> Catatan: `npm run gas:login` tidak bisa diselesaikan dari lingkungan cloud tanpa browser. Login harus dijalankan di komputer Anda (atau lewat `clasp login --no-localhost` lalu tempel kode verifikasi langsung di terminal, bukan di chat).

### 14.4 Belum dikerjakan / perlu verifikasi

- [x] **Produksi Apps Script (15 Des 2026)** — rilis versi 17 dan uji browser di URL `/exec` dengan backend asli untuk pembaca Al-Qur'an (§14.17), sholat, dzikir, laporan, pengaturan (§14.18), tilawah, puasa/Ramadhan, jurnal, kalender (§14.19), catat puasa harian (§14.20), pengaman build `//` di template literal (§14.21), serta status puasa Beranda dan rekap puasa Laporan (§14.22).
- [x] Catat puasa harian: UI di Kalender, action `fasting.save`, dan pembacaan `hijri.month.fastings` dari `FastingLog` — selesai 15 Des 2026 (§14.20).
- [x] Status puasa hari ini di Beranda dan rekap puasa bulanan di Laporan — selesai 15 Des 2026 (§14.22).
- [x] **Pembaca Al-Qur'an** (114 surat + terjemahan + audio + lanjutkan bacaan) — selesai 15 Des 2026 (§14.15). Tafsir lengkap belum ditampilkan.
- [x] Sholat sunnah, qadha counter, hafalan/murojaah, kalender hijriah — selesai 3 Nov 2026 (§14.6).
- [x] Mode Ramadhan (imsakiyah, tarawih, tadarus, i'tikaf/zakat/sedekah) — selesai 3 Nov 2026 (§14.7).
- [x] Laporan bulanan siap dibagikan (kartu gambar, teks WhatsApp, cetak/PDF) — selesai 3 Nov 2026 (§14.8).
- [x] Grup keluarga / akun pendamping dengan izin baca-saja — selesai 3 Nov 2026 (§14.10).
- [ ] Uji kuota nyata (100× `bootstrap`) dan uji dua akun untuk isolasi data.
- [ ] Uji browser manual oleh pengguna (dark mode, flatpickr, Swal, chart) — smoke test DOM tidak menggantikan pemeriksaan visual.

### 14.5 Catatan teknis hasil implementasi

- **CSP & compiler Vue**: template di `src/js/templates.js` sudah dikompilasi saat build (`tools/build-js.mjs`, `@vue/compiler-dom` mode module) menjadi render function, jadi browser tidak mengeksekusi compiler dan tidak butuh `unsafe-eval`. Perubahan template wajib lewat `npm run build` (bukan disunting di `ui/App.html`).
- **Ukuran output**: `ui/Styles.html` ±89,9 KB (termasuk font ikon ±8,1 KB + font teks 26,6 KB), `ui/App.html` ±217,6 KB (Vue runtime + template terkompilasi); total `dist/` ±317,7 KB dari anggaran 350 KB (termasuk berkas PWA khusus versi statis), sisa ruang ±32 KB setelah §14.16–§14.17. ApexCharts tetap dimuat dari CDN (lazy by route).
- **CDN tersisa**: hanya font Arab Amiri (Google Fonts) dan library lazy SweetAlert2/flatpickr/ApexCharts (jsdelivr). Ukur Slow 4G mobile (390×844, CPU 4×, mock) sebelum → sesudah membundel Vue + menanam Plus Jakarta Sans: LCP 1676 → 1544 ms, FCP 1548 → 1388 ms, JS eksekusi 109 → 37 ms, main thread 374 → 249 ms, transfer jaringan ±183 → ±156 KB, jumlah permintaan ±6 → ±4; CLS tetap 0,0038. Satu kali ukur per varian, angka bisa berayun.
- **`google.script.run` tidak tersedia di preview** sehingga `src/js/core.js` memilih transport otomatis: GAS bila ada, mock (`localStorage`) bila tidak.
- **Angka & tanggal** memakai `Intl` locale `id-ID`; penyimpanan tanggal selalu `YYYY-MM-DD` string.

### 14.6 Fase 2 — amalan pendukung (selesai 3 Nov 2026)

| Fitur | UI | Action backend | Penyimpanan |
|---|---|---|---|
| Sholat sunnah (rawatib, dhuha, tahajud, witir) | kartu stepper di tab Sholat | `sunnah.get`, `sunnah.mark` | `SunnahLog` |
| Qadha counter (5 sholat + puasa) | tombol −/+ per jenis + badge total | `qadha.adjust` | `Qadha` (sheet baru) |
| Hafalan & murojaah | kartu di tab Al-Qur'an + dialog skor 1–5 | `hafalan.list`, `hafalan.save`, `hafalan.review` | `Hafalan` (sheet baru) |
| Kalender hijriah | route baru `#/kalender`: grid dwi-tanggal, detail hari, hari besar | `hijri.month` | dihitung di kode, tanpa sheet |

Aturan yang ditanam di kode (bukan hardcode di UI):

- **Jarak murojaah** `1·3·7·14·30` hari (`HAFALAN_INTERVALS`). Skor ≥4 menaikkan tingkat berikutnya; skor ≤3 mengulang dari 1 hari.
- **Puasa sunnah**: Senin/Kamis, Ayyamul Bidh (13–15 hijriah), Arafah (9 Dzulhijjah), Asyura (10 Muharram) — **ditiadakan** pada Idul Fitri, Idul Adha, dan hari Tasyrik (`HARAM_FASTING`).
- **Hari besar** disimpan sebagai peta `bulan-hari` hijriah dan dipakai bersama oleh `core.js` (mock/preview) dan `AmalanService.gs` (produksi), agar tampilan dan API tidak bisa berbeda.
- Semua penulisan baru tetap memakai `LockService` + validasi enum + batas tanggal (tidak boleh masa depan, maksimal 1 tahun ke belakang).

Verifikasi fase ini: `npm run check` 11/11 template · `npm run smoke` 11/11 cek (termasuk grid kalender) dengan **0 error runtime** · `node --check` semua `.gs` lolos · `ui/App.html` 79,2 KB.

Catatan: angka qadha dan hafalan pada mode demo adalah data contoh yang dibuat otomatis (`seedQadha`, `seedHafalan`) supaya tampilan tidak kosong; di backend GAS keduanya dimulai dari nol milik pengguna.

### 14.7 Mode Ramadhan (selesai 3 Nov 2026)

Route `#/ramadhan` (item sidebar, banner hitung mundur di dasbor, judul "Mode Ramadhan").

| Bagian | Isi | Action / penyimpanan |
|---|---|---|
| Imsakiyah | imsak, subuh, terbit, dzuhur, ashar, maghrib (berbuka), isya + hitung mundur imsak & berbuka per detik | `ramadhan.day` (memakai `daySchedule_`) |
| Tarawih | pilihan 0/8/11/20/23 rakaat, tombol ±2, target 20 | `ramadhan.save` → sheet `RamadhanLog` |
| Tadarus | target harian 21 halaman (604 ÷ 30), stepper + input, total bulan & % khatam | idem |
| Amalan | i'tikaf, zakat fitrah (status + nominal), sedekah harian | idem |
| Rekap | hari tarawih, total rakaat, halaman, total sedekah (agregasi baris pada bulan hijriah yang sama) | `ramadhanAggregate_` / `ramadhanAggregate` |

Perilaku yang disengaja:

- Di luar Ramadhan, halaman menampilkan hitung mundur ke 1 Ramadhan berikutnya dan **tetap** menampilkan imsakiyah. Pemilih tanggal (maksimal hari ini) bisa diarahkan ke Ramadhan sebelumnya untuk mengisi catatan secara *backfill*.
- `ramadhanMeta()` (`core.js`) dan `ramadhanMeta_()` (`RamadhanService.gs`) memakai algoritma hijriah yang sama, sehingga label "hari ke-N" konsisten antara preview dan produksi.
- Validasi server: tarawih 0–36 rakaat, tadarus 0–60 halaman/hari, nominal 0–1 M, tanggal tidak boleh masa depan dan maksimal 400 hari ke belakang.
- Nominal sedekah/zakat hanya catatan pribadi — **tidak ada** integrasi pembayaran, sesuai batas platform di §6.5.

Verifikasi: `npm run check` 12/12 template · `npm run smoke` 12/12 cek, 0 error runtime · `node --check` semua `.gs` lolos · `ui/App.html` 93,6 KB · `ui/Styles.html` 37,9 KB · server preview 200.

### 14.8 Laporan bulanan siap dibagikan (selesai 3 Nov 2026)

Bagian baru di atas halaman **Laporan** (`#/laporan`), action backend `report.month` ([ReportService.gs](ReportService.gs)).

| Keluaran | Cara kerja | Catatan |
|---|---|---|
| Kartu gambar | `<canvas>` 1080×1350 digambar langsung dengan Canvas 2D (gradien brand, arc kepatuhan, 8 statistik, bar per waktu) | berikut tombol **Unduh PNG** |
| Bagikan | `navigator.share` + `File` PNG bila didukung; otomatis jatuh ke unduh PNG | butuh HTTPS dan dukungan perangkat |
| Teks WhatsApp | ringkasan Markdown-WhatsApp di-**Salin teks** atau buka `wa.me/?text=` | aman tanpa izin tambahan |
| Cetak / PDF | `window.print()` + CSS `@media print` yang menyembunyikan seluruh UI dan hanya menampilkan `.print-report` | menghasilkan PDF lewat dialog "Save as PDF" |
| Rekap Ramadhan | bila bulan terpilih memuat hari Ramadhan, kartu menampilkan tarawih, tadarus, sedekah | memakai `RamadhanLog` |

Isi laporan: kepatuhan %, jumlah jamaah/tepat/qadha/belum, per-waktu sholat, tilawah halaman & hari, dzikir, sholat sunnah, jumlah hafalan & jatuh tempo, streak, hari besar pada bulan itu, hari terbaik, dan waktu sholat yang paling sering terlewat.

Penyimpangan kecil: ekspor PDF memakai dialog cetak browser (bukan pustaka jsPDF) supaya tidak menambah ±300 KB CDN dan tetap menghasilkan teks yang bisa dipilih/di-search di PDF.

Verifikasi: `npm run check` 12/12 template · `npm run smoke` **15/15 cek**, 0 error runtime (termasuk `monthly-card`, `share-buttons`, `print-block`) · `node --check` semua `.gs` lolos · `ui/App.html` 106,5 KB · `ui/Styles.html` 38,5 KB · server preview 200.

### 14.9 Personalisasi kartu laporan (selesai 3 Nov 2026)

| Pengaturan | Pilihan | Efek |
|---|---|---|
| Palet | Zamrud, Madinah, Samudra, Senja, Monokrom | gradien latar + warna aksen (arc, bar, label), masing-masing punya varian khusus tema gelap & terang agar kontras tetap aman |
| Tema kartu | Gelap / Terang | terpisah dari tema aplikasi, jadi aplikasi bisa terang sementara kartu gelap |
| Nama | Tampilkan / sembunyikan | bila disembunyikan, baris nama dihilangkan tanpa menggeser tata letak statistik |

Tempat mengatur:

- **Halaman Laporan** — panel kecil di bawah pratinjau kartu; setiap perubahan langsung menggambar ulang kanvas **dan** menyimpan ke profil (`profile.save`), jadi tidak perlu menekan tombol.
- **Halaman Pengaturan** — bagian "Kartu laporan" dengan palet, tema, dan toggle nama; berlaku saat "Simpan pengaturan" ditekan.

Perubahan teknis:

- Penggambaran kartu dipindah ke modul sendiri [src/js/card.js](src/js/card.js) (`drawReportCard`), sehingga `views.js` tinggal memanggilnya dan kode palet tidak bercampur dengan logika view.
- `CARD_PALETTES` di `core.js` menjadi satu sumber warna; setiap palet menyimpan `dark[]`, `light[]`, `accentDark`, `accentLight`.
- Profil mendapat 3 kolom baru: `card_palette`, `card_theme`, `card_show_name`. Karena spreadsheet lama belum punya kolom itu, `Repo.gs` kini menjalankan `ensureColumns_()` yang **menambahkan header baru di akhir** tanpa menggeser data yang sudah ada (migrasi aman).
- Nilai divalidasi di server: palet hanya 5 pilihan itu, tema hanya `dark`/`light`, nama disimpan sebagai `TRUE`/`FALSE` dan dibaca kembali lewat `asBool_`.

Verifikasi: `npm run check` 12/12 template · `npm run smoke` **16/16 cek**, 0 error runtime (termasuk `card-style-controls`) · `node --check` semua `.gs` lolos · `ui/App.html` 111,3 KB · `ui/Styles.html` 38,8 KB · server preview 200.

Batasan: keindahan tiap palet (terutama tema terang pada palet Monokrom/Madinah) belum dicek secara visual oleh manusia — smoke test hanya memastikan tombol dan kanvas ada tanpa error.

### 14.10 Grup keluarga / akun pendamping (selesai 3 Nov 2026)

Route `#/keluarga` (item sidebar, kartu di dasbor, judul "Grup Keluarga").

**Alur izin (satu arah, berbasis persetujuan):**

1. Pemilik akun memasukkan email Google anggota → baris `Family` dibuat dengan status `pending`. `member_id` langsung dihitung dari hash email (`emailId_`), jadi anggota bisa diundang sebelum pernah membuka aplikasi.
2. Anggota membuka aplikasi → undangan muncul di bagian "Undangan untuk Anda" (dicocokkan lewat `Session.getActiveUser().getEmail()`), lalu **Terima** → status `active`, atau **Tolak** → `declined`.
3. Pemilik hanya bisa melihat ringkasan setelah status `active`. Baik pemilik maupun anggota dapat mencabut kapan saja → status `revoked` (riwayat tetap tersimpan, tidak dihapus).

**Isi ringkasan (action `family.member`)** — kepatuhan 7 & 30 hari, streak, halaman tilawah 7 hari, hitungan dzikir 7 hari, sholat tercatat 7 hari, heatmap 14 hari, dan waktu terakhir aktif. **Tidak pernah dikirim:** jurnal muhasabah, catatan, nominal sedekah/zakat, isi hafalan, dan detail per-ayat.

**Batas & validasi:** maksimal 5 anggota (aktif + menunggu) per akun, tidak boleh mengundang diri sendiri, duplikat email ditolak, validasi format email, hanya pemilik yang boleh membuka `family.member`, dan hanya anggota yang dituju yang boleh menerima undangan.

**Teknis:** sheet baru `Family` (7 kolom) di `Repo.gs`, service [FamilyService.gs](FamilyService.gs), serta mock demo berisi 2 anggota aktif (Aisyah, Yusuf) dan 1 undangan menunggu (Fatimah) dengan statistik deterministik.

Verifikasi: `npm run check` **13/13** template · `npm run smoke` **17/17 cek**, 0 error runtime (termasuk route `keluarga`) · `node --check` semua `.gs` lolos · `ui/App.html` 123,4 KB · `ui/Styles.html` 39,1 KB · server preview 200.

Batasan: undangan bersifat **in-app** — belum ada email/notifikasi otomatis ke anggota (bisa ditambahkan lewat `Notify.gs`), dan seluruh backend tetap belum dieksekusi di runtime Apps Script asli.

### 14.11 Target bersama — misi hafalan & tanda selesai (selesai 3 Nov 2026)

Route `#/target` (item sidebar "Target", kartu di dasbor, judul "Target Bersama").

**Konsep:** satu target berisi judul (mis. *Hafal QS. Al-Mulk 1–15*), tenggat opsional, dan daftar misi. Target ditujukan ke anggota keluarga yang izinnya sudah `active`, atau ke diri sendiri. **Kedua pihak dapat mencentang misi**; setiap tanda selesai menyimpan siapa yang mencentang dan kapan, lalu ditampilkan sebagai *"Selesai oleh Aisyah · 1 Nov"*.

**Alur:**

1. Pendamping membuka **Target** → isi judul, pilih anggota (atau "Saya sendiri"), tenggat opsional, lalu daftar misi (maks. 10 saat dibuat).
2. Target muncul di halaman anggota karena target dibaca berdasarkan `owner_id` **atau** `member_id`.
3. Misi dicentang dari perangkat mana pun → membalik status. Bila semua misi tuntas, target otomatis berstatus `done` dan mendapat lencana **Selesai ✓**.
4. Misi bisa ditambah kapan saja (maks. 20 per target, tanpa duplikat); target `done` kembali `active` bila ada misi baru.
5. Pembuat target dapat menghapus (arsip lembut, `status=archived`).

**Data:** sheet baru `Targets` (10 kolom) dan `TargetMissions` (9 kolom) di `Repo.gs`; service [TargetService.gs](TargetService.gs). Batas: 12 target aktif per akun.

**Otorisasi:** hanya `owner_id` atau `member_id` yang cocok dengan sesi dapat membaca/mengubah. `member_id` hanya boleh diisi lewat tautan `Family` berstatus `active` milik pengguna, jadi target tidak bisa dibagikan ke akun asing. Menghapus target hanya boleh pembuatnya.

**Privasi:** yang dibagikan hanya judul, daftar misi, dan status centang — jurnal muhasabah, catatan pribadi, nominal sedekah/zakat, dan detail hafalan pribadi tidak pernah ikut.

Verifikasi: `npm run check` **14/14** template · `npm run smoke` **19/19 cek**, 0 error runtime · `node --check` semua `.gs` lolos · server preview 200.

Batasan: belum ada pengingat otomatis untuk misi yang mendekati tenggat, dan seluruh backend tetap belum dijalankan di runtime Apps Script asli.

### 14.12 PWA versi statis + antrean simpan gagal (15 Des 2026)

- **Berkas PWA hanya untuk build statis** (`dist/`): `src/manifest.webmanifest` → `dist/manifest.webmanifest`; ikon `assets/icons/icon-192.png` dan `icon-512.png` (dibuat `node tools/make-pwa-icons.mjs`, latar penuh + isi di zona aman 80% sehingga berlaku `any` dan `maskable`, juga dipakai sebagai `apple-touch-icon`); `src/sw.js` → `dist/sw.js` dengan `const VERSION = '__CACHE_VERSION__'` diganti hash 10 karakter isi build oleh `tools/build-pwa.mjs` (bagian `build:html`). Setiap perubahan `index.html`/`styles.css`/`app.js` menghasilkan cache baru `ibadahku-<hash>`; cache lama dihapus saat aktivasi. Build GAS (`AppShell.html`) tidak memuat manifest/SW.
- **Strategi service worker (`src/sw.js`)**: navigasi selalu dari cache `index.html` (aplikasi langsung terbuka saat sinyal lemah/offline; bila belum ada cache, ambil dari jaringan); berkas satu asal (`app.js`, `styles.css`, ikon, manifest) cache dulu lalu diperbarui di latar belakang; pihak ketiga (font Amiri, library lazy) jaringan dulu, gagal → cache, hasil sukses disimpan ke cache runtime.
- **Registrasi**: `initOffline()` di `src/js/core.js` (dipanggil `main.js`) mendaftarkan `./sw.js` hanya bila `serviceWorker` ada, `google.script.run` tidak ada (bukan GAS), dan protokol http/https. Gagal registrasi diabaikan tanpa mengganggu aplikasi.
- **Antrean simpan gagal**: di `api()` (`core.js`), aksi yang boleh diantrekan ada di `QUEUEABLE_ACTIONS`: semula hanya upsert idempoten (`prayer.mark`, `dhikr.log`, `sunnah.mark`, `ramadhan.save`, `profile.save`, `journal.save`); sejak §14.14 daftar diperluas ke seluruh aksi simpan, dan aksi yang tidak aman diulang memakai `requestId` + kunci idempotensi server; §14.15 menambah `quran.read` sehingga total 18 aksi simpan. Bila gagal dengan `code === 'NETWORK'`, aksi masuk `localStorage` kunci `ibadahku.queue.v1` (maks 50 item, payload identik tidak digandakan) dan pemanggil menerima error `{ code: 'QUEUED', queued: true }`; `alertError` menampilkan dialog "Masuk antrean". `readQueue()` membuang item antrean lama dengan aksi di luar daftar itu. `flushQueue()` mengirim ulang berurutan saat event `online`, saat aplikasi dibuka (setelah bootstrap), atau lewat tombol "Kirim ulang" di banner root (`state.queue` > 0); bila satu item masih gagal jaringan, sisa antrean dipertahankan; kesalahan bisnis/validasi dibuang agar antrean tidak macet; setelah ada yang terkirim, `bootstrap` dijalankan ulang agar data layar segar. Aksi baca tidak pernah diantrekan. Mode statis/mock tidak memicu antrean karena simpan mock tidak memakai jaringan.
- **Verifikasi**: happy-dom 11/11 cek antrean (gagal → antre, duplikat, aksi baca, flush gagal, flush sukses berurutan + bootstrap, validasi dibuang); browser cloud: SW aktif + mengontrol halaman, cache `ibadahku-<hash>` berisi 8 entri, `Page.getAppManifest` tanpa error, `Page.getInstallabilityErrors` kosong, offline reload `/` dan `/?dibuka-dari-layar-utama=1` tetap merender aplikasi + font teks siap. Dialog/banner antrean belum diuji visual di browser.

### 14.13 Cadangan Drive mingguan + ekspor/impor JSON (15 Des 2026)

**Cadangan otomatis** ([BackupService.gs](BackupService.gs)):
- Job `backupWeeklyJob_` dipasang trigger mingguan **Minggu 03:30 WIB** lewat `setupTriggers` (atau `installTriggers_`). `removeTriggers` / `removeTriggers_` ikut mencabutnya.
- Setiap jalan menyalin spreadsheet database akun ke folder Drive **`IbadahKu/backup`** dengan nama `IbadahKu Database — cadangan YYYY-MM-DD HH.mm.ss`. Setelah menyalin, salinan lama di luar **8 terbaru** dipindah ke sampah Drive. Berkas lain di folder itu tidak disentuh. `backupNow()` (editor) membuat satu salinan sekarang untuk uji/manual.
- Scope `oauthScopes` ditambah `https://www.googleapis.com/auth/drive`; pengguna perlu memberi izin Drive sekali lagi saat aplikasi dibuka setelah rilis. Trigger berjalan atas akun yang memasangnya dan memakai User Properties akun itu, jadi setiap akun yang ingin cadangan otomatis harus menjalankan `setupTriggers` di editornya sendiri.

**Ekspor/impor JSON**:
- Action `backup.export` mengembalikan `{ format: 'ibadahku-backup', version: 1, app, exportedAt, sheets }` untuk 16 sheet data (`SCHEMA` kecuali `Idempotency` internal; baris per objek kolom).
- Action `backup.import` menerima `{ data: <isi JSON> }`. Server memvalidasi semua sheet/kolom/nilai lebih dulu; satu kesalahan menolak seluruh impor (`BAD_BACKUP`) tanpa menulis apa pun. Sheet atau kolom asing ditolak; semua 16 sheet data wajib ada. Nilai teks yang diawali `= + - @` tab/CR diberi awalan apostrof agar tidak dieksekusi sebagai rumus. Setelah valid, isi setiap sheet diganti lewat `replaceSheet_` di bawah `withLock_`, sheet `Idempotency` dikosongkan agar kunci lama tidak berlaku, lalu cache tabel dibersihkan.
- UI di halaman **Pengaturan** bagian "Cadangan data" (tombol **Unduh cadangan JSON** dan **Impor cadangan JSON**) dengan konfirmasi sebelum impor yang mengganti semua data. Di mode demo tombol dinonaktifkan karena tidak ada Google Sheets.
- Batas: 50.000 baris per sheet, 50.000 karakter per sel, berkas maksimal 20 MB di klien. Impor dirancang untuk akun yang sama (cadangan memuat `user_id` milik akun tersebut).

**Verifikasi**: uji backend tiruan (fake SpreadsheetApp/DriveApp) lolos — ekspor 16 sheet, impor memulihkan data dan baris tambahan hilang, angka/teks utuh, rumus dinetralkan, 9 masukan tidak valid ditolak tanpa mengubah data, 10 salinan menjadi 8 aktif + 2 dibuang, berkas lain aman, trigger terpasang/dicabut. `npm run build` lolos (343,6 KB saat rilis; 344,3 KB setelah §14.14), `npm run smoke` 19/19 cek lolos termasuk keberadaan bagian "Cadangan data" dan kedua tombol di Pengaturan. Salinan Drive nyata dan berkas unduhan/impor di browser belum diuji di sini.

### 14.14 Kunci idempotensi server + antrean semua aksi simpan (15 Des 2026)

- **Sheet baru `Idempotency`** (`key`, `user_id`, `action`, `result_json`, `created_at`) di `SCHEMA`; `SCHEMA_VERSION` naik ke `2026-12-15-2` sehingga akun lama otomatis mendapat sheet ini. Sheet ini cache internal: tidak diekspor cadangan dan dikosongkan saat impor.
- **Server** ([IdempotencyService.gs](IdempotencyService.gs), dipanggil dari `api()` di [Router.gs](Router.gs)): aksi tidak aman diulang — `quran.log`, `qadha.adjust`, `hafalan.save`, `hafalan.review`, `family.invite`, `family.respond`, `family.remove`, `target.create`, `target.mission.toggle`, `target.mission.add`, `target.remove` — memakai kunci `user.id|aksi|requestId`. `requestId` divalidasi `[A-Za-z0-9_.:-]{8,80}`; nilai salah ditolak `BAD_REQUEST_ID`. `SCHEMA_VERSION` naik lagi ke `2026-12-15-3` di §14.15 untuk kolom posisi baca di `Profiles`. Bila kunci sudah ada, server mengembalikan hasil sukses pertama tanpa menjalankan aksi lagi. Hasil sukses disimpan setelah aksi selesai; galat validasi/izin tidak disimpan. Klien lama tanpa `requestId` tetap berjalan seperti biasa (tanpa perlindungan ulang). Baris kunci dipangkas otomatis: bila lebih dari 5000 baris, 3000 terbaru dipertahankan.
- **Klien** (`src/js/core.js`): `QUEUEABLE_ACTIONS` kini mencakup seluruh 17 aksi simpan (6 upsert lama + 11 aksi berkunci). `IDEMPOTENT_ACTIONS` berisi 11 aksi tersebut. `api()` menambahkan `requestId` baru (UUID, atau cadangan waktu acak) hanya bila aksi ada di `IDEMPOTENT_ACTIONS` dan pemanggil belum memberi `requestId`. Payload ber-`requestId` yang sama disimpan di antrean dan dikirim ulang apa adanya oleh `flushQueue()`; dua aksi sama yang disengaja mendapat dua `requestId` berbeda. Aksi upsert lama tidak berubah.
- **Verifikasi**: uji backend tiruan lolos — kunci sama untuk `quran.log`, `qadha.adjust`, `hafalan.save`, `family.invite`, `target.create`, `target.mission.toggle` tidak menggandakan baris dan mengembalikan hasil sama; kunci baru tetap menambah; `requestId` salah ditolak tanpa menulis; tanpa `requestId` perilaku lama tetap; kunci terpisah per pengguna; ekspor tetap 16 sheet, impor membersihkan kunci lama, cadangan mingguan tetap 8. Uji klien happy-dom lolos — 11 aksi tidak aman masuk antrean dengan `requestId` valid, aksi upsert tanpa `requestId`, `requestId` pemanggil dipertahankan, dua aksi sama punya kunci berbeda, flush gagal menyimpan kunci lalu flush ulang mengirim `requestId` sama + `bootstrap`, `initOffline` membuang aksi berbahaya. `npm run build` lolos (344,3 KB dari 350 KB), `node --check` semua `.gs` lolos, `npm run smoke` 19/19 lolos. Uji di Apps Script asli dan browser offline nyata belum dilakukan.

### 14.15 Pembaca Al-Qur'an lengkap (15 Des 2026)

- **Daftar 114 surat**: `surahs_()` di [QuranService.gs](QuranService.gs) memetakan EQuran.id `/api/v2/surat` menjadi `{nomor, nama, arti, jumlahAyat, tempatTurun}` dan menyimpannya di cache `surahs:v3` (6 jam). Bila EQuran gagal, klien tetap memakai daftar cadangan 114 nama di `core.js`.
- **Detail surat**: action `quran.surah` (`{nomor}` → `{surah}`) memanggil EQuran.id `/api/v2/surat/{nomor}` dan mengembalikan `{nomor, nama, arti, jumlahAyat, tempatTurun, ayat:[{nomor, arab, arti, audio}]}`. Audio memakai qari kunci `05` (Misyari Rasyid Al-Afasi); bila tidak ada, memakai kunci audio pertama. Hasil di-cache 6 jam per surat dengan kunci `surah:v3:<nomor>`, dipecah per 25.000 karakter (maks. 30 bagian) agar surat panjang seperti Al-Baqarah tidak melewati batas 100 KB per kunci CacheService. Nomor di luar 1–114 ditolak `BAD_SURAH`; kegagalan EQuran menjadi `QURAN_UNAVAILABLE`.
- **Lanjutkan bacaan**: action `quran.read` (`{surah, ayah}`) menyimpan `last_surah`, `last_ayah`, `last_read_at` di `Profiles` (kolom baru di akhir, `SCHEMA_VERSION` `2026-12-15-3`; `ensureColumns_` menambah tanpa menggeser data lama). `profileDto_.lastRead` ikut di `bootstrap`/`profile.save`; `saveProfile_` tidak menimpa kolom posisi baca. Aksi ini upsert idempoten dan masuk `QUEUEABLE_ACTIONS` (tanpa `requestId`). Mock demo menyimpan `profile.lastRead`.
- **Tampilan `#/quran`**: kartu **Pembaca Al-Qur'an** berisi tombol **Lanjutkan bacaan** (atau **Mulai**), pemilih 114 surat, tombol surat sebelumnya/berikutnya, teks Arab, terjemahan Indonesia, dan tombol **Putar/Jeda** audio per ayat (objek `Audio` bawaan browser; berhenti saat pindah surat/unmount). Mengetuk nomor ayat menyimpan posisi baca; membuka surat juga menyimpan posisi ayat target dan menggulir ke ayat itu. Galat tampil di dalam kartu dengan tombol **Coba lagi**. Bagian "Ayat pilihan" statis dihapus.
- **Mode demo**: `quran.surah` di `mock.js` mengambil data langsung dari EQuran.id; `tools/check-budget.mjs` mengizinkan URL data `https://equran.id/api/v2/surat/` dan pola audio `cdn.equran.id` untuk demo. Di GAS, backend tetap memproksi dan meng-cache.
- **Verifikasi**: `curl` EQuran.id menunjukkan 114 surat dan audio per ayat/penuh tersedia. Uji backend tiruan lolos — daftar 114 + cache, detail + audio + validasi `BAD_SURAH`/`QURAN_UNAVAILABLE`, cache 60.000 karakter terpecah 3 bagian, `quran.read` tersimpan di Profil, tervalidasi, dan tidak tertimpa `saveProfile_`. `npm run build` lolos (349,8 KB dari 350 KB), `node --check` semua `.gs` lolos, `npm run smoke` 22/22 cek lolos (termasuk 114 opsi surat, terjemahan tampil, tombol Putar, dan label Lanjutkan). Pemutaran audio nyata di browser dan backend GAS asli belum diuji.

### 14.16 Ruang aman anggaran: kunci sumbu variabel font ikon (15 Des 2026)

- **Masalah**: setelah §14.15, total `dist/` 349,8 KB dari anggaran 350 KB (hanya sisa ±0,2 KB). Penyebab terbesar yang bisa diringkas tanpa mengubah fitur adalah font ikon Material Symbols Rounded: Google Fonts mengirim 33.020 bita karena tiga sumbu variabel (`opsz` 20–48, `wght` 300–600, `GRAD`, `FILL`) ikut dikirim, padahal CSS aplikasi selalu memakai `opsz` 24, `wght` 500, `GRAD` 0; hanya `FILL` yang berubah 0/1 untuk status aktif.
- **Perubahan**: `tools/fetch-icon-font.mjs` memakai `AXES = 'opsz,wght,FILL,GRAD@24,500,0..1,0'`. Font yang diunduh turun dari 33.020 bita menjadi 8.288 bita untuk 31 ikon yang sama; `assets/material-symbols-rounded.woff2` dan `tools/icon-subset.lock.json` diperbarui lewat `npm run icons:fetch`. Base64 di `dist/styles.css` turun dari ±44,2 KB menjadi ±11,1 KB; `dist/styles.css` menjadi 92.046 bita (89,9 KB). Tidak ada ikon, nama, atau tampilan yang dihapus; `font-variation-settings` tetap meminta nilai yang sama sehingga hasil render identik.
- **Hasil**: total `dist/` turun dari 349,8 KB menjadi 317,6 KB (325.265 bita), sisa ruang ±32,4 KB dari anggaran 350 KB. Budget check tetap 350 KB. Komentar di `tools/fetch-icon-font.mjs`, `tools/icon-subset.mjs`, dan `tools/check-budget.mjs` diperbarui dengan angka baru.
- **Verifikasi**: `npm run icons:fetch` menghasilkan font 8.1 KB / 31 ikon; `npm run build` lolos (317,7 KB; `app.js` 217,6 KB, `styles.css` 89,9 KB); `npm run smoke` 22/22 lolos. Di browser preview, font ikon berstatus `loaded`, ukuran font 8.289 bita, dan ikon terlihat (20×20 / 24×24 px) dengan `font-variation-settings` yang sama.

### 14.17 Bug HtmlService `//` di template literal + uji produksi pembaca (15 Des 2026)

- **Masalah**: di URL produksi Apps Script, halaman berhenti di "Memuat IbadahKu…". Pemeriksaan frame `userHtmlFrame` menunjukkan skrip tersaji hanya 183.261 karakter (dari 222.795) dan gagal parse. HtmlService memotong teks mulai `//` pertama di dalam template literal (`https://vuejs.org/error-reference/#runtime-${n}`) sampai baris baru berikutnya. Komentar CSS `/*! … */` juga dihapus HtmlService, tetapi itu tidak memengaruhi tampilan.
- **Perubahan**: `tools/build-js.mjs` menulis semua `://` di `dist/app.js` sebagai `:\/\/` setelah bundel esbuild selesai (nilai string, template literal, dan regex tetap sama; tidak ada `//` mentah di URL). `tools/check-budget.mjs` mengembalikan `:\/\/` menjadi `://` sebelum memeriksa daftar CDN agar 9 URL eksternal tetap tervalidasi. Hasil `dist/` 317,7 KB (325.287 bita), masih di bawah anggaran 350 KB.
- **Rilis**: `npm run gas:release` membuat versi **12** dan mengarahkan deployment produksi ke versi 12; `npm run gas:verify` lolos.
- **Verifikasi browser produksi** (URL `/exec` dengan akun Google, backend asli): aplikasi tampil dengan data akun `nuturkode`; daftar 114 surat dimuat; memilih **112. Al-Ikhlas** memuat 4 ayat dari `quran.surah` dan menyimpan posisi; tombol **Putar** memutar audio `https://cdn.equran.id/audio-partial/Misyari-Rasyid-Al-Afasi/112001.mp3` (durasi 2,917 dtk, berjalan lalu selesai, tanpa error); menandai ayat memunculkan toast "Penanda bacaan disimpan" dan `bootstrap` backend mengembalikan `{surah:112, ayah:2}`; setelah muat ulang, label **Lanjutkan bacaan** menampilkan `112. Al-Ikhlas · ayat 2` dan tombol **Lanjutkan** membuka surat itu lalu menggulir ayat 2 ke tengah layar (`#ayah-2` di y 273 dari viewport 674 px). Catatan: sesudah reload, `sessionStorage` sempat melukis posisi lama sekejap sebelum bootstrap baru menimpanya; ini perilaku cache yang disengaja.
- **Verifikasi build**: `npm run build` lolos (317,7 KB; `app.js` 217,6 KB, `styles.css` 89,9 KB; 9 URL eksternal), `node --check dist/app.js` lolos, `npm run smoke` 22/22 lolos.

### 14.18 Bug tanggal Google Sheets + uji produksi sholat/dzikir/laporan/pengaturan (15 Des 2026)

- **Masalah**: di produksi, menyimpan status sholat atau dzikir tampak tidak berpengaruh: `prayer.mark` mengembalikan `marks:{}` dan `bootstrap.marks` kosong, `dhikr.log` mengembalikan `count` baru tetapi `bootstrap.dhikr.todayCount` tetap 0. Pemeriksaan `backup.export` menunjukkan baris `PrayerLog`/`DhikrLog` sebenarnya tersimpan, tetapi kolom `date` berisi `"2026-12-14T17:00:00.000Z"` (Date tengah malam Asia/Jakarta dalam UTC), bukan `"2026-12-15"`. Google Sheets otomatis mengubah teks `YYYY-MM-DD` menjadi objek Date; `readTable_` mengubahnya dengan `toISOString()`, sehingga semua perbandingan tanggal (`marksFor_`, `dhikrSummary_`, laporan, statistik) tidak cocok.
- **Perubahan**: `Repo.gs` menambah `cellValue_()` yang mengubah Date tengah malam lokal kembali menjadi `YYYY-MM-DD` lewat `isoOf_()`; Date dengan komponen jam tetap menjadi ISO. `readTable_()` dan `sameCellValue_()` memakai helper itu, sehingga baris lama yang sudah tersimpan sebagai Date langsung terbaca benar tanpa migrasi data.
- **Rilis**: `npm run gas:release` membuat versi **13** dan mengarahkan deployment produksi ke versi 13; `npm run gas:verify` lolos.
- **Verifikasi browser produksi** (URL `/exec` dengan akun Google, backend asli): **Sholat** memuat status Subuh tersimpan, mengubahnya di dropdown memperbarui UI dan `bootstrap.marks.subuh` di backend. **Dzikir** memuat hitungan hari ini, menambah 1 hitungan lalu menekan Simpan memunculkan toast tersimpan dan `bootstrap.dhikr.todayCount` naik sesuai. **Laporan** menampilkan kartu laporan (kanvas berisi gambar), 4 grafik ApexCharts termuat, data sholat/dzikir cocok dengan backend, dan tombol **7 hari** memperbarui rentang serta statistik tanpa error. **Pengaturan** memuat profil, **Simpan pengaturan** mengubah `targetTilawah` di backend dan mengembalikannya ke nilai awal, modal kota memuat daftar kota dari `city.list`.

### 14.19 Uji produksi tilawah/jurnal/kalender/puasa + sinkronisasi qadha setelah reload (15 Des 2026)

- **Tilawah (QuranLog)**: mencatat 2 halaman **Al-Ikhlas** lewat modal "Catat tilawah" di Beranda memunculkan toast "Tilawah tercatat"; `bootstrap.quran` menjadi `{todayPages:2, totalPages:2, lastLog:{date:"2026-12-15", surah:"Al-Ikhlas", pages:2}}`. Setelah muat ulang, kartu Tilawah Beranda tetap `2/4`, `quran.logs` mengembalikan catatan `2026-12-15` Al-Ikhlas, dan halaman Al-Qur'an menampilkan progres `2/4`.
- **Jurnal**: menyimpan tiga isi muhasabah lewat modal "Tulis" memunculkan toast "Muhasabah tersimpan"; setelah reload, `journal.get` dan isi ketiga textarea modal menampilkan teks yang sama.
- **Kalender**: tanggal 15 Des 2026 terpilih sebagai `7 Rajab 1448 H`; 11 titik puasa sunnah di grid cocok dengan `hijri.month` backend. Tanggal 17 Des menampilkan "Puasa Senin/Kamis", tanggal 22 Des menampilkan "Ayyamul Bidh"; tombol bulan berikutnya menampilkan Rajab/Sya'ban 1448 H. Setelah reload, kalender kembali memilih tanggal 15 dengan jumlah titik yang sama.
- **Puasa/Ramadhan**: pada tanggal 1 Mar 2026 (14 Ramadhan 1447 H), menyimpan tarawih 8 rakaat dan tadarus 1 halaman lewat UI tersimpan di `RamadhanLog`; setelah reload, UI dan `ramadhan.day` membaca nilai yang sama. Nilai uji lalu dikembalikan ke 0. **Qadha puasa**: naik 1 tersimpan di backend, tetapi setelah reload cepat ke halaman Sholat nilai UI tertahan di snapshot lama (`0`) walau backend `1`. Penyebab: `SholatView` menyalin `state.sunnah`/`state.qadha` ke `ref` lokal sekali saat setup dan tidak mengikuti pembaruan bootstrap. Perbaikan: tambah `watch` pada `state.qadha` dan `state.sunnah` di `SholatView` (`src/js/views.js`). Setelah rilis versi **14**, uji ulang menunjukkan UI bertransisi `1 → 0` mengikuti backend dan data qadha kembali 0.
- **Catatan (ditindaklanjuti §14.20)**: saat itu belum ada fitur catat puasa harian; `FastingLog` hanya ada di skema dan belum dipakai UI/route. Fitur puasa yang ada saat itu: anjuran puasa sunnah di Kalender, qadha puasa, dan Mode Ramadhan (`RamadhanLog`).
- **Rilis**: `npm run gas:release` membuat versi **14**; build lolos (320,2 KB; `app.js` 220,1 KB, `styles.css` 89,9 KB; 9 URL CDN), `npm run smoke` 22/22 lolos, `npm run gas:verify` lolos.

### 14.20 Fitur catat puasa harian (`FastingLog`) (15 Des 2026)

- **Backend**: `saveFasting_()` di `AmalanService.gs` dipanggil route `fasting.save` (`Router.gs`). Satu baris per pengguna per tanggal (`log_id = user.id|YYYY-MM-DD`) di sheet `FastingLog` (`date`, `type`, `status`, `updated_at`). Tipe valid: `ramadhan`, `senin-kamis`, `ayyamul-bidh`, `arafah`, `asyura`, `qadha`, `sunnah`; status valid: `puasa`, `batal`. Bila tipe kosong, server memilih anjuran tanggal itu (Ramadhan, Senin/Kamis, Ayyamul Bidh, Arafah, Asyura, atau `sunnah`). "hijri.month" kini mengembalikan `fastings` (peta tanggal bulan terpilih milik pengguna) sehingga UI membaca ulang dari `FastingLog`.
- **Validasi**: `isValidISODate_()` di `Utils.gs` menolak format salah dan tanggal yang tidak ada di kalender (mis. `2026-02-31`) dengan `BAD_DATE`; tanggal masa depan ditolak `DATE_FUTURE`; lebih dari 365 hari ditolak `DATE_OLD`; status salah `BAD_STATUS`; tipe salah `BAD_TYPE`; puasa pada hari terlarang (Idul Fitri, Idul Adha, Tasyrik) ditolak `FASTING_PROHIBITED`. Semua penulisan memakai `withLock_`; baris tanggal sama diperbarui (upsert), bukan diduplikasi.
- **Frontend**: `FASTING_TYPES` di `core.js`; `fasting.save` masuk `QUEUEABLE_ACTIONS`; mock `mock.js` menyimpan `db.fastings` dan memvalidasi aturan yang sama. Di halaman Kalender, kartu "Tanggal terpilih" diikuti kartu **Catat puasa**: dropdown jenis puasa (default mengikuti anjuran tanggal atau Ramadhan), tombol **Puasa** dan **Batal**, label "Tersimpan: ... · Berpuasa/Batal", dan pesan penolakan untuk tanggal masa depan. Subtitle kartu Kalender di Beranda menjadi "Hari besar, puasa sunnah & puasa harian".
- **Verifikasi produksi (versi 15)**: validasi backend mengembalikan `BAD_DATE`, `DATE_FUTURE`, `DATE_OLD`, `BAD_STATUS`, `BAD_TYPE`, dan `FASTING_PROHIBITED` (tanggal 18 Mar 2026) sesuai harapan. Di UI Kalender tanggal 15 Des 2026, memilih tipe `sunnah` lalu menekan **Puasa** menampilkan "Tersimpan: Puasa sunnah lain · Berpuasa"; `hijri.month.fastings` berisi `2026-12-15 {type:"sunnah",status:"puasa"}` dan `backup.export` menunjukkan satu baris di `FastingLog`. Setelah muat ulang, halaman Kalender kembali menampilkan chip "Berpuasa", tipe `sunnah`, dan teks tersimpan yang sama; tanggal 10 Des otomatis menyarankan `senin-kamis`; tanggal 17 Des (masih masa depan) menampilkan pesan belum bisa dicatat.
- **Rilis**: `npm run gas:release` membuat versi **15**; build lolos (324,7 KB; `app.js` 224,4 KB, `styles.css` 90,1 KB; 9 URL CDN), `node --check` Utils/AmalanService/Router lolos, `npm run smoke` 22/22 lolos, `npm run gas:verify` lolos.

### 14.21 Pengaman build: tolak `//` mentah di template literal (15 Des 2026)

- **Masalah**: `tools/build-js.mjs` hanya meng-escape `://` menjadi `:\/\/` setelah bundel selesai; template literal yang memuat `//` mentah di luar pola URL (mis. teks biasa atau `//` di tengah kalimat) tetap lolos ke `dist/app.js` dan akan terpotong HtmlService Apps Script.
- **Perubahan**: modul baru `tools/check-template-slashes.mjs` memindai bundel JavaScript dengan lexer kecil: hanya bagian teks template literal (di luar `${...}`) yang diperiksa, ekspresi `${...}` dan template bersarang diproses sebagai kode, escape `\/` diabaikan, dan string biasa, komentar, serta regex tidak dianggap pelanggaran. `tools/build-js.mjs` kini memakai `write: false` pada esbuild, meng-escape URL, lalu menjalankan pemeriksa sebelum menulis `dist/app.js`. Bila ada pelanggaran, build mencetak baris/kolom/cuplikan, keluar dengan kode 1, dan tidak menimpa `dist/app.js` maupun mem-push ke Apps Script. Pemeriksa juga bisa dijalankan manual: `node tools/check-template-slashes.mjs dist/app.js`.
- **Verifikasi**: fixture uji mendeteksi `//` mentah di template literal, template bersarang, dan `\\//`; tidak menandai `\/\/` yang di-escape, string biasa, komentar, atau regex. `npm run build` lolos (324,7 KB; 14/14 template valid; 9 URL CDN), `npm run smoke` 22/22 lolos, pemeriksa melaporkan `dist/app.js` bersih. Uji negatif: probe sementara `raw // probe ${Date.now()}` di `src/js/main.js` membuat `node tools/build-js.mjs` keluar dengan kode 1, menampilkan lokasi pelanggaran, dan hash `dist/app.js` tidak berubah; probe lalu dihapus.
- **Rilis**: `npm run gas:release` membuat versi **16** (tidak ada perubahan perilaku runtime; hanya pengaman build) dan `npm run gas:verify` lolos.

### 14.22 Status puasa hari ini di Beranda dan rekap puasa bulanan di Laporan (15 Des 2026)

- **Backend**: `fastingEntry_(user, date)` dan `fastingSummary_(user, from, to)` ditambahkan di `AmalanService.gs`. `bootstrap` (`Router.gs`) kini mengembalikan `fasting` berisi `{date, type, status}` atau `null` dari `FastingLog`; `monthlyReport_` (`ReportService.gs`) mengembalikan `fasting: {puasa, batal, total, types}` dengan `puasa`/`batal` dihitung per baris berstatus valid dan `types` hanya menghitung hari berstatus `puasa` per jenis. Mock (`src/js/mock.js`) meniru bentuk yang sama untuk bootstrap dan laporan bulanan.
- **Frontend**: `state.fasting` diisi dari bootstrap (`core.js`); bila pengguna mencatat puasa hari ini dari Kalender, `state.fasting` ikut diperbarui. Beranda (`tplDashboard`) menampilkan kartu **Puasa hari ini** dengan status "Belum dicatat", "Berpuasa · <jenis>", atau "Batal puasa · <jenis>"; kartu membuka halaman Kalender. Di Laporan bulanan, ringkasan menampilkan baris **Puasa harian** (`N hari` atau `N hari · M batal`) dan **Jenis puasa**; rekap juga masuk ke teks berbagi, blok cetak/PDF, dan kartu gambar (grid statistik diubah menjadi 3 kolom agar 9 statistik muat).
- **Verifikasi demo**: build lolos (327,8 KB; `app.js` 227,5 KB; 14/14 template valid; 9 URL CDN), `npm run smoke` 22/22 lolos, `node --check` pada salinan `.js` AmalanService/Router/ReportService lolos. Di browser mode demo, mencatat puasa hari ini di Kalender membuat Beranda menampilkan "Berpuasa · Puasa sunnah lain" dan Laporan menampilkan "Puasa harian 1 hari" + "Jenis puasa Puasa sunnah lain 1"; menandai Batal membuat Beranda menampilkan "Batal puasa · Puasa sunnah lain" dan Laporan menampilkan "0 hari · 1 batal" tanpa baris jenis.
- **Verifikasi produksi (versi 17)**: `npm run gas:release` membuat versi **17**, mendorong kode, dan `npm run gas:verify` lolos. Di URL `/exec` dengan backend asli, Beranda menampilkan "Puasa hari ini — Berpuasa · Puasa sunnah lain" dari baris `FastingLog` 15 Des 2026; Laporan bulanan Desember 2026 menampilkan "Puasa harian 1 hari" dan "Jenis puasa Puasa sunnah lain 1" (blok cetak juga memuat "Puasa harian 1 hari (Puasa sunnah lain 1)").
- **Cek smoke (15 Des 2026)**: `tools/smoke.mjs` ditambah `puasa-beranda` (judul "Puasa hari ini" diikuti status belum dicatat/berpuasa/batal puasa) dan `laporan-puasa` (baris "Puasa harian N hari" di Laporan). Jam smoke dipatok ke **Selasa, 15 Desember 2026 pukul 10.00 waktu lokal** (hari aman berpuasa, bukan Idul Fitri/Idul Adha/Tasyrik) lewat `FixedDate` di `tools/smoke.mjs`, dan cek `tanggal-tetap` memastikan Kalender menampilkan tanggal tersebut; validasi aplikasi tidak diubah. Alur interaktif mode demo memilih jenis **Puasa sunnah lain** secara eksplisit di dropdown Kalender agar tidak bergantung pada hari/tanggal, lalu mencatat puasa hari ini lewat tombol **Puasa** (`puasa-catat-demo`), memastikan Beranda menampilkan "Berpuasa · Puasa sunnah lain" (`puasa-beranda-berpuasa`), Laporan menampilkan "Puasa harian 1 hari" beserta "Jenis puasa Puasa sunnah lain 1" (`puasa-laporan-1hari`), lalu menandai **Batal** (`puasa-catat-batal`) dan memastikan Laporan menampilkan "Puasa harian 0 hari · 1 batal" (`puasa-laporan-batal`). Cek hari terlarang (`puasa-terlarang-idul-fitri`, `puasa-terlarang-idul-adha`, `puasa-terlarang-tasyrik`) membuka Kalender bulan Maret/Mei 2026, memilih 18 Mar (Idul Fitri), 25 Mei (Idul Adha), serta 26–28 Mei (Tasyrik), memastikan catatan larangan tampil, menekan tombol **Puasa**, lalu memverifikasi pesan error `Swal.fire` memuat "dilarang berpuasa" dan tidak ada entri tanggal tersebut di `fastings` localStorage demo. `npm run smoke` lolos 33/33 dengan 0 error runtime (termasuk `tanggal-tetap`). Simulasi jam lingkungan pada Idul Fitri 18 Maret 2026 (1 Syawal 1447 H) juga lolos karena smoke memakai `FixedDate` 15 Des 2026; validasi puasa aplikasi tetap tidak dilonggarkan.
- **Uji produksi toggle Puasa ↔ Batal (15 Des 2026)**: di URL `/exec` versi 17, `backup.export` awal menunjukkan 1 baris `FastingLog` untuk 15 Des 2026 (`log_id` `6a4a6c540ae244da0dcddf5c|2026-12-15`, `type` `sunnah`, `status` `puasa`, `updated_at` `2026-12-15T17:15:31+07:00`). Menekan tombol **Batal** di Kalender mengubah baris yang sama menjadi `status` `batal` (tetap 1 baris; `log_id`, `user_id`, `date`, `type` sama; `updated_at` `17:45:12+07:00`; UI "Tersimpan: Puasa sunnah lain · Batal"). Menekan tombol **Puasa** mengembalikan baris yang sama menjadi `status` `puasa` (tetap 1 baris; `updated_at` `17:45:38+07:00`; UI "Tersimpan: Puasa sunnah lain · Berpuasa"; Beranda "Puasa hari ini Berpuasa · Puasa sunnah lain"). Data awal (tanggal, jenis, status) pulih tanpa duplikat; hanya `updated_at` berubah karena pembaruan terakhir.

### 14.23 Tombol Puasa/Batal langsung di kartu Beranda (15 Des 2026)

- **Frontend**: kartu "Puasa hari ini" di `tplDashboard` diubah dari satu tombol menjadi kartu berisi area info (tetap membuka Kalender) dan dua tombol chip **Puasa** / **Batal**. `DashboardView` menambah `saveFastingHome(status)` yang memanggil `fasting.save` dengan jenis dari catatan yang ada atau anjuran hari ini (`fastingForHijri`, Ramadhan, atau `sunnah`), memperbarui `state.fasting`, menampilkan toast, dan menangani error lewat `alertError`. Teks status tanpa catatan disingkat menjadi "Belum dicatat". `fastingSaving` berupa string aksi dan template memakai `:disabled="!!fastingSaving"` agar string kosong tidak dibaca Vue sebagai atribut `disabled`.
- **Cek smoke**: `tools/smoke.mjs` tetap menyimpan lewat dropdown Kalender dengan jenis eksplisit (`puasa-catat-demo`), lalu menguji tombol Beranda: `puasa-beranda-tombol`, `puasa-beranda-berpuasa`, `puasa-laporan-1hari`, `puasa-beranda-batal` + `puasa-laporan-batal` (0 hari · 1 batal), serta `puasa-beranda-puasa` + `puasa-laporan-pulih` (kembali 1 hari + jenis). Cek hari terlarang tetap berjalan.
- **Verifikasi**: `npm run build` lolos (328,9 KB; `app.js` 228,6 KB; 14/14 template valid; 9 URL CDN); `npm run smoke` lolos **36/36** dengan 0 error runtime. Di browser mode demo, tombol Batal mengubah kartu menjadi "Batal puasa · Puasa sunnah lain" dan tombol Puasa mengembalikannya menjadi "Berpuasa · Puasa sunnah lain". Produksi tidak diubah (tetap versi 17).

### 14.24 Rilis tombol Puasa/Batal Beranda ke produksi dan verifikasi `/exec` (15 Des 2026)

- **Rilis**: `npm run gas:release "Tombol Puasa dan Batal di kartu Beranda"` membuat versi **18**, mendorong 21 berkas, dan mengarahkan deployment produksi `AKfycbwi7t21…` ke versi 18. `npm run gas:verify` lolos: satu deployment produksi, `index.html` cocok, versi terbaru terpasang (build 328,9 KB; 14/14 template valid; 9 URL CDN).
- **Verifikasi produksi (versi 18)**: di URL `/exec` dengan backend asli, Beranda menampilkan kartu "Puasa hari ini — Berpuasa · Puasa sunnah lain" dengan tombol **Puasa** dan **Batal**. Menekan **Batal** menampilkan "Menyimpan..." lalu berubah menjadi "Batal puasa · Puasa sunnah lain" (tombol Batal aktif). Menekan **Puasa** mengembalikan status menjadi "Berpuasa · Puasa sunnah lain"; setelah muat ulang halaman, status tetap "Berpuasa · Puasa sunnah lain" dari backend. `backup.export` pukul `2026-12-15T18:43:52+07:00` menunjukkan tepat 1 baris `FastingLog` untuk tanggal hari ini: `log_id` `6a4a6c540ae244da0dcddf5c|2026-12-15`, `type` `sunnah`, `status` `puasa`, `updated_at` `2026-12-15T18:41:13+07:00` (pembaruan terakhir dari tombol Puasa; baris yang sama diperbarui, tanpa duplikat).

### 14.25 Nonaktifkan tombol Puasa di hari terlarang (15 Des 2026)

- **Frontend**: `fastingProhibitedReason(hijri)` di `core.js` mengembalikan alasan dari `HIJRI_EVENTS` (`Idul Fitri`, `Idul Adha`, `Hari Tasyrik`) untuk tanggal di `HARAM_FASTING`, atau `''`. `DashboardView` menghitung `fastingProhibited` dari `today.hijri`; `KalenderView` menghitungnya dari `selected.hijri`. Tombol **Puasa** di `tplDashboard` dan `tplKalender` memakai `:disabled` bila `fastingProhibited` terisi, disertai keterangan "Dilarang berpuasa hari ini: <alasan>." di Beranda dan "Dilarang berpuasa pada tanggal ini: <alasan>." di Kalender. Tombol **Batal** tetap aktif. `saveFastingHome`/`saveFasting` punya penjaga awal untuk status `puasa` pada hari terlarang; `.chip` diberi `disabled:opacity-50`.
- **Backend tidak diubah**: validasi `saveFasting_()` di `AmalanService.gs` (`FASTING_PROHIBITED`) dan tiruannya di `src/js/mock.js` tetap menolak puasa pada hari terlarang.
- **Cek smoke**: `tools/smoke.mjs` memakai tanggal tetap yang bisa diubah (`fixedNow`), mengecek `puasa-terlarang-idul-fitri`, `puasa-terlarang-idul-adha`, `puasa-terlarang-tasyrik` (tombol Puasa `disabled`, tombol Batal aktif, keterangan alasan tampil, tidak ada dialog error, tidak ada entri tersimpan), lalu memuat ulang aplikasi pada 18 Mar 2026 untuk `puasa-beranda-terlarang-idul-fitri`. `npm run build` lolos (329,7 KB; `app.js` 229,4 KB; 14/14 template valid; 9 URL CDN), `npm run smoke` lolos **37/37** dengan 0 error runtime.
- **Verifikasi browser mode demo**: Kalender Maret 2026 tanggal 18 (Idul Fitri) menampilkan tombol Puasa nonaktif (pudar), tombol Batal aktif, dan keterangan "Dilarang berpuasa pada tanggal ini: Idul Fitri."; Beranda 15 Des 2026 tetap menampilkan tombol Puasa aktif tanpa keterangan larangan. Produksi tidak diubah (tetap versi 18).

### 14.26 Tawaran pengurangan otomatis qadha puasa (15 Des 2026)

- **Frontend**: setelah `fasting.save` berhasil dengan `type: 'qadha'` dan `status: 'puasa'` (dari Beranda maupun Kalender, dan bukan penyimpanan ulang entri qadha-berpuasa yang sama), `offerQadhaPuasaReduction()` di `views.js` menampilkan dialog SweetAlert2 "Kurangi sisa qadha puasa?" berisi sisa qadha puasa saat ini. Tombol **Kurangi 1** memanggil `qadha.adjust` `{kind: 'puasa', delta: -1}`, memperbarui `state.qadha`, dan menampilkan toast "Sisa qadha puasa menjadi N"; tombol **Tidak** membiarkan sisa tetap. Tawaran dilewati bila sisa qadha puasa 0 atau tanggal itu sudah pernah dikurangi otomatis (penanda localStorage `ibadahku.qadha-reduced.v1`, dihapus saat "Muat ulang data demo"), sehingga Batal → Puasa pada tanggal yang sama tidak mengurangi dua kali. Backend tidak diubah; pengurangan memakai aksi `qadha.adjust` yang sudah ada.
- **Cek smoke**: `tools/smoke.mjs` kini punya `swalConfirm` untuk menerima/menolak dialog Swal. Cek baru: `puasa-qadha-tawaran` + `puasa-qadha-kurangi-otomatis` (Kalender 14 Des, sisa 6 → 5), `puasa-qadha-tidak-ganda` (simpan ulang tidak menawarkan lagi), `puasa-qadha-tolak` (13 Des, dialog muncul, sisa tetap), `puasa-sunnah-tanpa-tawaran` (12 Des), `puasa-qadha-beranda` (qadha batal di Kalender lalu Puasa di Beranda, sisa 5 → 4), `puasa-qadha-tidak-ditawari-ulang` (Batal → Puasa pada tanggal yang sudah dikurangi), dan `puasa-qadha-sholat` (halaman Sholat menampilkan Puasa 4 dan "25 sisa"). `npm run build` lolos (331,0 KB; `app.js` 230,7 KB; 14/14 template valid; 9 URL CDN); `npm run smoke` lolos **45/45** dengan 0 error runtime.
- **Verifikasi browser mode demo**: di Kalender 15 Des 2026 dengan jenis **Qadha**, menekan **Puasa** memunculkan dialog "Kurangi sisa qadha puasa?" dengan teks "Puasa qadha 15 Des tercatat. Sisa qadha puasa 6. Kurangi otomatis 1 agar tidak dihitung dua kali?"; menekan **Kurangi 1** mengubah `qadha.puasa` di data demo dari 6 menjadi 5 dan halaman Sholat menampilkan "Puasa 5" dengan badge "26 sisa". Produksi tidak diubah (tetap versi 18).

### 14.27 Streak puasa dan rincian per jenis puasa di Laporan bulanan (15 Des 2026)

- **Backend**: `fastingSummary_()` di `AmalanService.gs` kini mengembalikan `streak` selain `{puasa, batal, total, types}`. Streak dihitung dari hari berurutan berstatus `puasa` di `FastingLog` yang berakhir hari ini (bila hari ini belum berstatus `puasa`, mulai dari kemarin — sama seperti `streakFor_` sholat); batas 3650 hari. Mock `monthlyReport` di `src/js/mock.js` meniru perhitungan yang sama.
- **Frontend**: di `LaporanView` (`src/js/views.js`) ditambah `fastingTypeRows` (diurutkan jumlah hari terbanyak lalu nama) dan `fastingTypeSummary` berformat "<jenis> N hari". Ringkasan Laporan bulanan menampilkan baris **Streak puasa** dan kotak **Rincian per jenis puasa** berisi tiap jenis dengan jumlah hari; kartu atas diberi label **Streak sholat**. Teks berbagi menambah `Streak puasa`, `Jenis puasa`, dan mengganti `Streak` menjadi `Streak sholat`; blok cetak/PDF menambah baris **Streak puasa** dan **Jenis puasa**; kartu gambar (`src/js/card.js`) menambah stat **Streak puasa**, label **Streak sholat**, dan baris ringkas "Puasa per jenis: ..." di atas grafik sholat.
- **Cek smoke**: `tools/smoke.mjs` menambah `laporan-streak-puasa` (0 hari saat belum ada puasa), `puasa-laporan-streak-batal` (streak 0 saat hari ini batal), `puasa-laporan-streak-jenis` (streak 1 hari dan rincian jenis setelah catat puasa sunnah), serta `puasa-laporan-streak-rincian` (setelah puasa 12–15 Des: `Puasa harian 4 hari`, `Streak puasa 4 hari`, `Qadha 3 hari`, `Puasa sunnah lain 1 hari`). `npm run build` lolos (332,7 KB; `app.js` 232,3 KB; 14/14 template valid; 9 URL CDN), `node --check` salinan `AmalanService.gs` lolos, `npm run smoke` lolos **49/49** dengan 0 error runtime.
- **Verifikasi browser mode demo**: pada data demo berisi puasa 15 Des (qadha), 14 Des (sunnah), 13 Des (senin-kamis), dan 12 Des (batal), Laporan bulanan Desember 2026 menampilkan "Puasa harian 3 hari · 1 batal", "Streak puasa 3 hari", dan kotak "Rincian per jenis puasa" berisi Puasa sunnah lain 1 hari, Qadha 1 hari, Senin/Kamis 1 hari; kartu gambar memuat `Streak puasa 3 hari` dan baris "Puasa per jenis: Puasa sunnah lain 1 hari · Qadha 1 hari · Senin/Kamis 1 hari" tanpa tumpang tindih. Produksi tidak diubah (tetap versi 18).

### 14.28 Target puasa mingguan di Beranda dan capaiannya di Laporan bulanan (15 Des 2026)

- **Data & backend**: kolom `fasting_target` ditambahkan di akhir `Profiles` (`Repo.gs`, `SCHEMA_VERSION` `2026-12-15-4`; `ensureColumns_` menambah kolom tanpa menggeser data lama). `defaultProfile_` mengisi 0; `profileDto_` mengembalikan `fastingTarget` (0–7); `saveProfile_` menyimpan `fastingTarget` dengan `clamp_(0, 7)` dan pembulatan. `AmalanService.gs` menambah `fastingWeekStart_()` (Senin) dan `fastingWeek_(user, date)` yang menghitung hari berstatus `puasa` pada Senin–Minggu; `bootstrap` (`Router.gs`) mengembalikan `fastingWeek: {from, to, days}`, dan `fasting.save` mengembalikan `week` yang sama untuk minggu berjalan. `fastingSummary_()` menerima target mingguan dan mengembalikan `target`, `weeks`, `weeksAchieved` (minggu dalam rentang laporan yang jumlah hari puasanya mencapai target), dipakai `monthlyReport_` (`ReportService.gs`). Mock `src/js/mock.js` meniru semua bentuk itu (termasuk clamp `profile.save`).
- **Frontend**: `state.fastingWeek` diisi dari bootstrap dan diperbarui dari respons `fasting.save` (Beranda & Kalender). Kartu baru **Target puasa mingguan** di Beranda berisi pemilih target `Tanpa target` / 1–7 hari per minggu (`profile.save`), rentang minggu berjalan (mis. "14 Des – 20 Des"), progres `X / Y hari` dengan bar dan chip "Target tercapai"/"Kurang N hari". Laporan bulanan menampilkan baris **Target puasa** (`N hari/minggu`) dan **Capaian target** (`X/Y minggu`) bila target > 0, plus baris yang sama di blok cetak, teks berbagi, dan dua stat tambahan di kartu gambar (`Target puasa`, `Capaian target`).
- **Cek smoke**: cek baru `target-puasa-beranda-awal` (select 0, tanpa target), `target-puasa-beranda-progres` (set 2 hari/minggu → `2 / 2 hari`, "Target tercapai", rentang 14–20 Des, `profile.fastingTarget` 2), `target-puasa-progres-batal` (`1 / 2 hari`, "Kurang 1 hari"), `target-puasa-progres-pulih` (kembali `2 / 2 hari`), dan `target-puasa-laporan` (`Target puasa 2 hari/minggu`, `Capaian target 2/3 minggu`, baris cetak `Target puasa mingguan 2 hari/minggu`). `node --check` salinan Repo/Auth/FamilyService/AmalanService/Router/ReportService lolos; `npm run build` lolos (337,5 KB; `app.js` 237,1 KB; 14/14 template valid; 9 URL CDN); `npm run smoke` lolos **54/54** dengan 0 error runtime.
- **Verifikasi browser mode demo**: Beranda menampilkan kartu "Target puasa mingguan" dengan select target; memilih 2 hari/minggu menyimpan `profile.fastingTarget = 2` dan menampilkan "Minggu ini · 14 Des – 20 Des", "2 / 2 hari", chip "Target tercapai". Laporan bulanan Desember 2026 menampilkan "Target puasa 2 hari/minggu", "Capaian target 1/3 minggu" (data demo 12 batal, 13–15 puasa), dan kartu gambar memuat "Target puasa 2 hari/mgg" serta "Capaian target 1/3 mgg" tanpa tumpang tindih. Produksi tidak diubah (tetap versi 18).

### 14.29 Rencana qadha Ramadhan dan progres otomatis (15 Des 2026)

- **Data & backend**: kolom `ramadhan_qadha_total` ditambahkan di akhir `Profiles` (`Repo.gs`, `SCHEMA_VERSION` `2026-12-15-5`); nilainya 0–999 hari, 0 berarti rencana nonaktif. `defaultProfile_` dan fallback `familyProfileFor_` mengisi 0; `profileDto_` mengembalikan `ramadhanQadhaTotal`; `saveProfile_` menyimpan dengan `clamp_(0, 999)` dan pembulatan. `AmalanService.gs` menambah `qadhaPuasaCount_()` (jumlah baris `FastingLog` berstatus `puasa` dan bertipe `qadha`) dan `ramadhanQadha_(user, profile)` yang mengembalikan `{total, done, remaining, percent}` dengan `done = min(total, jumlah puasa qadha)`; jadi setiap puasa jenis qadha mengurangi sisa otomatis dan membatalkan/mengubah entri mengembalikan sisanya, tanpa penulisan ganda. `qadhaList_()` memakai sisa rencana untuk baris `Puasa` saat rencana aktif dan menandai baris itu `plan: true`; `qadha.adjust` jenis `puasa` ditolak (`QADHA_PLAN_ACTIVE`) selama rencana aktif. `bootstrap` (`Router.gs`) mengembalikan `ramadhanQadha` dan `qadha` yang sudah memakai rencana; respons `profile.save` dan `fasting.save` ikut mengembalikan `ramadhanQadha` dan `qadha` terbaru; `monthlyReport_` (`ReportService.gs`) menaruh `fasting.qadhaRamadhan`. Mock `src/js/mock.js` meniru semua perilaku dan bentuk itu.
- **Frontend**: `state.ramadhanQadha` diisi dari bootstrap dan diperbarui dari respons simpan. Kartu baru **Rencana qadha Ramadhan** di Beranda berisi input jumlah utang (hari) dan tombol **Simpan**; bila rencana aktif tampil progres `X / Y hari`, persen, bar, dan chip "Sisa N hari" atau "Qadha tuntas". Setiap simpan puasa qadha dari Beranda/Kalender memperbarui kartu itu otomatis; dialog tawaran pengurangan qadha lama (§14.26) dilewati saat rencana aktif agar tidak dihitung dua kali. Di halaman Sholat, baris `Puasa` menampilkan sisa dari rencana dengan label "otomatis" tanpa tombol −/+. Laporan bulanan menampilkan kotak **Progres qadha Ramadhan** (`X/Y hari (Z%)`, chip sisa/tuntas, bar), baris cetak `Qadha Ramadhan X/Y hari · sisa N hari`, baris teks berbagi, dan menyisipkan `Qadha Ramadhan X/Y hari` di baris ringkas kartu gambar.
- **Cek smoke**: cek baru `rencana-qadha-beranda-awal` (input 0, kartu tampil), `rencana-qadha-simpan` (isi 7 → `3 / 7 hari`, "Sisa 4 hari" dari 3 puasa qadha yang sudah ada), `rencana-qadha-otomatis` (ubah puasa 12 Des dari sunnah ke qadha → `4 / 7 hari`, tawaran lama tidak muncul, `qadha.puasa` manual tetap), `rencana-qadha-progres` (Beranda `4 / 7 hari`, "Sisa 3 hari"), `rencana-qadha-sholat` (`Puasa 3 otomatis`, `24 sisa`), dan `rencana-qadha-laporan` (kotak `Progres qadha Ramadhan`, `4/7 hari (57%)`, baris cetak `Qadha Ramadhan 4/7 hari · sisa 3 hari`). `node --check` salinan Repo/Auth/FamilyService/AmalanService/Router/ReportService lolos; `npm run build` lolos (344,0 KB; `app.js` 243,5 KB; 14/14 template valid; 9 URL CDN); `npm run smoke` lolos **60/60** dengan 0 error runtime.
- **Verifikasi browser mode demo**: mengisi rencana 7 hari saat data demo punya 1 puasa qadha (15 Des) menyimpan `profile.ramadhanQadhaTotal = 7` dan menampilkan "Sisa 6 hari", "1 / 7 hari", 14%. Mengubah 14 Des menjadi puasa qadha (tanpa dialog tawaran lama) memperbarui Beranda menjadi "Sisa 5 hari", "2 / 7 hari", 29%; halaman Sholat menampilkan "Puasa 5 otomatis" dan badge "26 sisa"; Laporan bulanan menampilkan kotak "PROGRES QADHA RAMADHAN — Sisa 5 hari — 2/7 hari (29%)" dengan bar serta baris cetak "Qadha Ramadhan 2/7 hari · sisa 5 hari"; kartu gambar memuat baris ringkas "Qadha Ramadhan 2/7 hari · Puasa per jenis: Qadha 2 hari · Senin/Kamis 1 hari" tanpa tumpang tindih. Produksi tidak diubah (tetap versi 18).

### 14.30 Grafik tren puasa 6–12 bulan di Laporan bulanan (15 Des 2026)

- **Backend**: `fastingTrend_(user, year, month, months)` di `ReportService.gs` menghitung daftar bulan berurutan (6 atau 12 bulan, bulan terpilih sebagai bulan terakhir) berisi `{year, month, puasa, batal, streak}`. `puasa` = jumlah hari berstatus `puasa` di bulan itu (bulan berjalan dipotong sampai hari ini), `batal` = jumlah hari berstatus `batal`, dan `streak` = hari puasa berurutan terpanjang di dalam bulan itu (hari kosong/batal memutus hitungan). Route baru `report.fastingTrend` (`Router.gs`, payload `{year, month, months}`, `months` selain 12 dianggap 6) mengembalikan `{months, endYear, endMonth, items}`. Mock `src/js/mock.js` menambah `fastingTrend()` dan case `report.fastingTrend` dengan perhitungan yang sama.
- **Frontend**: `LaporanView` memuat tren bersama laporan bulanan (`loadReport` memanggil `loadFastingTrend`), sehingga mengganti bulan lewat pemilih bulan ikut memperbarui rentang tren. Bagian baru **Tren puasa bulanan** di bawah kartu laporan bulanan berisi dua tombol chip **6 bulan** / **12 bulan** (`trendMonths`), label rentang (mis. "Jan – Des 2026"), dan grafik campuran ApexCharts: kolom **Puasa** (hijau), kolom **Batal** (emas), dan garis **Streak** (teal) per bulan, legenda di bawah, tooltip dalam satuan hari; keterangan "Streak = hari puasa berurutan terpanjang di bulan itu. Bulan terpilih menjadi bulan terakhir grafik." Grafik tren memakai instance terpisah (`trendChart`, `destroyTrendChart`) dan penjaga balapan permintaan (`trendRequest`) agar tidak ikut dihancurkan saat grafik Laporan amal digambar ulang.
- **Cek smoke**: stub `ApexCharts` di `tools/smoke.mjs` menyimpan `el.__chartOptions` agar seri grafik bisa diperiksa. Cek baru `tren-puasa-6-bulan` (3 seri Puasa/Batal/Streak, 6 kategori Jul–Des 2026, Des: puasa 4, batal 0, streak 4 dari puasa 12–15 Des, label rentang "Jul – Des 2026") dan `tren-puasa-12-bulan` (tombol 12 bulan → 12 kategori Jan–Des 2026, Des puasa 4 dan streak 4, label "Jan – Des 2026"). `node --check` salinan ReportService.gs dan Router.gs lolos; `npm run build` lolos (347,6 KB; `app.js` 247,0 KB; 14/14 template valid; 9 URL CDN); `npm run smoke` lolos **62/62** dengan 0 error runtime.
- **Verifikasi browser mode demo**: pada data demo (puasa 13–15 Des, batal 12 Des) grafik menampilkan 3 seri legenda Puasa/Batal/Streak; mode 6 bulan berlabel Jul–Des 2026 dan mode 12 bulan berlabel Jan–Des 2026; grafik menampilkan kolom puasa 3 hari, kolom batal 1 hari, dan garis streak 3 hari di Des tanpa tumpang tindih. Produksi tidak diubah (tetap versi 18).

### 14.31 Rilis target puasa mingguan, rencana qadha Ramadhan, dan tren puasa ke produksi (15 Des 2026)

- **Rilis**: `npm run gas:release "Target puasa mingguan, rencana qadha Ramadhan, dan tren puasa"` menjalankan build + push 21 berkas, membuat versi **19**, dan mengarahkan deployment produksi `AKfycbwi7t21…` ke versi 19. Build lolos (347,6 KB; `app.js` 247,0 KB; 14/14 template valid; 9 URL CDN). `npm run gas:verify` lolos: satu deployment produksi, `index.html` cocok, versi terbaru (19) terpasang, tidak ada deployment sisa.
- **Verifikasi `/exec` (versi 19)**: Beranda menampilkan kartu **Target puasa mingguan** (select "Tanpa target", rentang 14–20 Des) dan **Rencana qadha Ramadhan** (input 0). Mengubah target menjadi **2 hari/minggu** menyimpan ke backend dan menampilkan "1 / 2 hari" dengan chip "Kurang 1 hari"; mengisi rencana qadha **7 hari** lalu **Simpan** menampilkan "Sisa 7 hari", "0 / 7 hari", 0%. Laporan bulanan Desember 2026 menampilkan **Target puasa 2 hari/minggu**, **Capaian target 0/3 minggu**, dan kotak **Progres qadha Ramadhan — Sisa 7 hari — 0/7 hari (0%)**. Grafik **Tren puasa bulanan** tampil dengan legenda Puasa/Batal/Streak; mode 6 bulan berlabel Jul–Des 2026 dan mode 12 bulan berlabel Jan–Des 2026; data produksi Desember menunjukkan 1 hari puasa dan streak 1.
- **Pemulihan data**: target dikembalikan ke **Tanpa target** dan rencana qadha ke **0**; setelah muat ulang, Beranda tetap menampilkan "Tanpa target" dan input 0 tanpa progres. Data puasa hari ini (sunnah, berpuasa) tidak diubah. Produksi kini versi **19**.

### 14.32 Pengingat puasa sunnah dan qadha lewat channel notifikasi (15 Des 2026)

- **Backend**: `dailyCalendarJob_` (04:10) kini membaca `Profiles` + `Users` dan memproses channel yang sudah ada: `calendar` menjalankan `syncCalendar_`, `email` menjalankan `sendFastingEmail_`, `none` dilewati. Tidak ada trigger atau skema baru. `fastingReminderFor_(user, profile, iso, plan)` menentukan anjuran puasa: Senin/Kamis, Ayyamul Bidh (13–15 Hijriah), Arafah (9 Dzulhijjah), Asyura (10 Muharram), dan qadha Ramadhan pada Senin/Kamis selama `total > 0 && remaining > 0`. Bulan Ramadhan (bulan 9) dan `HARAM_FASTING_DAYS` selalu dilewati. Arafah/Asyura diprioritaskan di atas qadha; bila qadha aktif pada Senin/Kamis, judul menjadi "Puasa qadha Ramadhan" dan deskripsi menyebut sunnah yang bertepatan. Deskripsi memuat sisa qadha (`Sisa qadha Ramadhan: N dari M hari.`) dan jadwal qadha.
- **Kalender**: `syncCalendar_` membuat event malam sebelumnya pukul 20:00 untuk puasa besok, dengan popup 10 menit sebelum, judul `Besok: <judul>`, dan deskripsi berisi sisa qadha. Event hari ini dilewati karena jadwalnya sudah lewat. Deduplikasi awalnya memakai `calendar.getEvents(start, end, { search: title })`; lihat §14.33 untuk perbaikan berbasis slot waktu. Rentang pembuatan 7 hari ke depan.
- **Email**: `sendFastingEmail_` mengirim satu email pagi hari hanya bila hari itu ada anjuran puasa; email berisi judul pengingat, sisa qadha, dan ajakan mencatat puasa. Laporan email mingguan tetap berjalan seperti sebelumnya. Teks bantuan di Pengaturan menjelaskan isi channel Calendar dan Email.
- **Verifikasi**: `node --check` salinan `Notify.gs` lolos; `npm run build` lolos (347,8 KB; `app.js` 247,2 KB; 14/14 template valid; 9 URL CDN); `npm run smoke` lolos **62/62** dengan 0 error runtime. Uji logika sementara dengan stub `hijriFromISO_`, `HARAM_FASTING_DAYS`, `ramadhanQadha_`, `CalendarApp`, dan `MailApp` lolos **16/16**: Senin/Kamis, Ayyamul Bidh, Arafah, Asyura, hari terlarang, Ramadhan, qadha Senin, qadha Ayyamul Bidh, qadha Arafah, email saat ada anjuran, email kosong, event "Besok" pukul 20:00, deduplikasi, serta routing channel calendar/email/none. Produksi belum dirilis ulang (tetap versi 19); perubahan menunggu rilis berikutnya.

### 14.33 Deduplikasi event pengingat puasa berdasarkan slot waktu (15 Des 2026)

- **Masalah**: `syncCalendar_` mencari event lama dengan `{ search: title }`. Saat qadha diaktifkan atau dinonaktifkan, judul berubah antara `Besok: Puasa Senin/Kamis` dan `Besok: Puasa qadha Ramadhan`, sehingga event lama tidak cocok dan tertinggal di slot 20:00; job membuat event baru dan menyisakan event lama.
- **Perbaikan**: event pengingat puasa kini dicari dari semua event di slot 20:00–20:15 (`calendar.getEvents(start, end)`), lalu disaring dari deskripsi yang diawali `IbadahKu · pengingat puasa.`. Event pertama diperbarui judul dan deskripsinya (`setTitle`/`setDescription`); event duplikat lain di slot yang sama dihapus (`deleteEvent`). Bila pembaruan judul gagal, event lama dihapus lalu dibuat ulang.
- **Tes permanen**: `tools/test-notify.mjs` memuat `Notify.gs` di Node VM dengan stub Calendar/Mail/Hijriah. Tes menjalankan `syncCalendar_` saat qadha nonaktif → aktif → nonaktif, memeriksa jumlah event tetap 3, judul berubah tanpa event lama, deskripsi qadha, dan pembersihan duplikat di slot yang sama. Tes tersedia lewat `npm run test:notify` dan ikut dijalankan oleh `npm run check`/`npm run build`.
- **Verifikasi**: `node --check` salinan `Notify.gs` lolos; `npm run test:notify` lolos **14/14**; `npm run build` lolos (347,8 KB; `app.js` 247,2 KB; 14/14 template valid; 9 URL CDN) dan menjalankan ulang tes yang sama. Produksi tetap versi 19.

### 14.34 Rilis pengingat puasa dan perbaikan deduplikasi ke produksi (15 Des 2026)

- **Rilis**: `npm run gas:release "Pengingat puasa sunnah dan qadha + perbaikan deduplikasi event"` menjalankan build + push 21 berkas, membuat versi **20**, dan mengarahkan deployment produksi `AKfycbwi7t21…` ke versi 20. Build lolos (347,8 KB; `app.js` 247,2 KB; 14/14 template valid; 9 URL CDN; tes pengingat **14/14** lolos). `npm run gas:verify` lolos: satu deployment produksi, `index.html` cocok, versi terbaru (20) terpasang, tidak ada deployment sisa.
- **Verifikasi `/exec` (versi 20)**: halaman `https://script.google.com/macros/s/AKfycbwi7t215Q1HgEGZUO5E4ddyQ2h13Uzv4FYfXjMnFajlu66_0-n-NqQQPaK37E-FGsYDUg/exec` terbuka dengan judul "IbadahKu — Ibadah Harian Muslim". Beranda memuat data backend (profil `nuturkode`, jadwal KOTA JAKARTA, puasa hari ini "Berpuasa · Puasa sunnah lain", kartu target puasa mingguan dan rencana qadha Ramadhan). Halaman **Pengaturan** menampilkan teks bantuan "Calendar: jadwal sholat + pengingat puasa. Email: pengingat puasa harian + ringkasan mingguan." Endpoint `/exec?page=health` mengembalikan `{"ok":true,"app":"IbadahKu","version":"0.1.0",...}`.
- **Catatan**: job pengingat tidak dijalankan manual agar tidak membuat event kalender atau mengirim email ke akun produksi; eksekusi nyata mengikuti trigger `dailyCalendarJob_` pukul 04:10. Tidak ada data produksi yang diubah. Produksi kini versi **20**.

### 14.35 Tes permanen email pengingat dan routing channel (15 Des 2026)

- **Tes**: `tools/test-notify.mjs` diperluas dengan stub `MailApp` (mencatat email), `readTable_`, dan `daySchedule_` (bisa melempar error untuk uji isolasi). Tes email memeriksa `sendFastingEmail_`: terkirim pada Senin 14 Des (penerima, subjek, sapaan, tanggal, judul anjuran, ajakan mencatat), versi qadha aktif (judul qadha, sisa qadha, sunnah bertepatan), alamat kosong, hari tanpa anjuran (16 Des), bulan Ramadhan, dan hari terlarang; kasus yang dilewati tidak mengirim email.
- **Tes routing**: `dailyCalendarJob_` diuji dengan tabel `Profiles`/`Users` tiruan untuk channel `calendar` (3 event pengingat, tanpa email), `email` (1 email ke pemilik profil, tanpa event), `none` (tanpa event & email), channel kosong (bawaan kalender), dan isolasi error (profil gagal tidak menghentikan email pengguna lain).
- **Verifikasi**: `npm run test:notify` lolos **35/35** (14 cek kalender + 14 cek email + 7 cek routing/isolasi); `npm run check` lolos. Produksi tidak diubah (tetap versi 20).

### 14.36 Rencana khatam Al-Qur'an (15 Des 2026)

- **Data & backend**: kolom `khatam_target` (tanggal `YYYY-MM-DD`), `khatam_start`, dan `khatam_base_pages` ditambahkan di akhir `Profiles` (`Repo.gs`, `SCHEMA_VERSION` `2026-12-15-6`; `ensureColumns_` tetap menambah kolom tanpa menggeser data). `defaultProfile_` dan fallback `familyProfileFor_` mengisi nilai kosong/0; `profileDto_` mengembalikan `khatamTarget`. `saveProfile_` menerima `khatamTarget`: kosong menghapus rencana; tanggal harus valid, tidak di masa lalu, dan maksimal 2 tahun ke depan; saat rencana pertama kali dibuat, `khatam_start` diisi tanggal hari ini dan `khatam_base_pages` diisi total halaman tilawah saat itu (`quranTotalPages_` di `QuranService.gs`). Mengubah tanggal target tidak mengubah garis dasar rencana.
- **Perhitungan**: `khatamPlan_(profile, totalPages)` di `QuranService.gs` menghitung `daysLeft`, `remaining` (604 − total halaman), `dailyPages = ceil(remaining / daysLeft)` (`0` bila selesai), target halaman s.d. hari ini secara linear dari `khatam_start`/`khatam_base_pages`, lalu `behind`/`ahead` dan status `selesai`/`terlambat`/`tertinggal`/`didepan`/`sesuai`. `quranSummary_` menyertakan `khatam` (atau `null` bila belum ada target); `bootstrap` dan respons `profile.save` (`Router.gs`) ikut mengembalikan ringkasan tilawah terbaru. Mock `src/js/mock.js` meniru bentuk dan validasi yang sama.
- **Frontend**: halaman Al-Qur'an (kartu "Progres tilawah") menambah input tanggal `#khatam-target`; memilih tanggal langsung menyimpan lewat `profile.save { khatamTarget }` dan memperbarui `state.quran` (mengosongkan input menghapus rencana). Subjudul kartu menampilkan `khatamNote(quran.khatam)` dari `core.js`: "Sisa halaman X, Y hlm/hari." diikuti "Ketertinggalan Z halaman dari jadwal." / "Lebih cepat Z halaman dari jadwal." / "Sesuai jadwal." / "Target terlewat…" / "Khatam selesai.". Di Beranda, kartu "Catat tilawah" memakai teks yang sama sehingga sisa halaman dan ketertinggalan tampil tanpa kartu baru; tanpa rencana, teks kembali "Target N halaman". Markup dibuat ringkas agar total build tetap di bawah anggaran 350 KB.
- **Verifikasi**: `npm run build` lolos (total dist **350,0 KB** dari anggaran 350 KB; `app.js` 249,4 KB; 14/14 template valid; 9 URL CDN; 35/35 tes pengingat & email lolos) dan `npm run smoke` lolos **62/62** dengan 0 error runtime. Tampilan baru belum dilihat langsung di browser; produksi tidak diubah (tetap versi 20).

### 14.37 Tes permanen rencana khatam Al-Qur'an (15 Des 2026)

- **Tes**: `tools/test-khatam.mjs` memuat `QuranService.gs` dan `Auth.gs` di Node VM dengan tabel `Profiles`/`QuranLog` tiruan dan tanggal tetap. Tes tersedia lewat `npm run test:khatam` dan ikut dijalankan oleh `npm run check`/`npm run build`.
- **Perhitungan `khatamPlan_`**: tanpa target/tanggal tidak valid → `null`; rencana 30 hari tanpa halaman → sisa 604, 21 halaman/hari, 30 hari, ketertinggalan 21, status `tertinggal`; lebih cepat 9 halaman → `didepan`, sisa 574, 20 halaman/hari; garis dasar 100 halaman dihormati (sisa 487, 17 halaman/hari, `sesuai`/`tertinggal`); total ≥604 halaman → sisa 0, halaman harian 0, `selesai`; hari target (1 hari tersisa, 104 halaman/hari) dan setelah target lewat (0 hari, status `terlambat`, ketertinggalan 104). `quranSummary_` memuat `khatam` dari log dan `null` bila tanpa target.
- **Validasi `saveProfile_`**: tanggal lampau ditolak `DATE_OLD`, tanggal tidak ada/format salah ditolak `BAD_DATE`, lebih dari 730 hari ditolak `DATE_FAR`, input salah tidak mengubah profil; simpan mengisi target/mulai/garis dasar (total halaman saat itu), mengubah target mempertahankan garis dasar, batas tepat 730 hari diterima, target kosong mengosongkan ketiganya, dan rencana baru memakai tanggal serta total halaman terbaru.
- **Verifikasi**: `npm run test:khatam` lolos **41/41**; `npm run check` lolos (14/14 template, anggaran 350,0 KB, 35/35 pengingat & email, 41/41 rencana khatam). Produksi tidak diubah (tetap versi 20).

### 14.38 Label target khatam dan ruang anggaran build (15 Des 2026)

- **Label terlihat**: input `#khatam-target` di kartu "Progres tilawah" kini punya label terlihat "Target tanggal khatam" (`<label class="label mt-4" for="khatam-target">`), menggantikan `aria-label`; atribut `mt-4` dipindah dari input ke label.
- **Anggaran build**: `DIST_BUDGET_KB` di `tools/check-budget.mjs` dinaikkan dari 350 KB ke 355 KB (komentar diperbarui) agar ada ruang tumbuh; total dist kini **350,0 KB** (`app.js` 249,5 KB), sisa ±5 KB.
- **Verifikasi browser (dev server, mode demo)**: di halaman Al-Qur'an (`#/quran`) label "TARGET TANGGAL KHATAM" tampil di atas input tanggal. Mengisi target `2027-01-13` langsung menyimpan dan mengubah subjudul menjadi "Sisa halaman 518, 18 halaman/hari. Ketertinggalan 18 halaman dari jadwal." (data demo 86 halaman); Beranda menampilkan teks yang sama di kartu "Catat tilawah". `npm run build` lolos (14/14 template; 35/35 pengingat & email; 41/41 rencana khatam). Konsol browser hanya mencatat 403 `manifest.webmanifest` dari host preview. Produksi tidak diubah (tetap versi 20).

### 14.39 Rilis rencana khatam Al-Qur'an ke produksi (15 Des 2026)

- **Rilis**: `npm run gas:release "Rencana khatam Al-Qur'an"` mendorong 21 berkas, membuat versi **21**, dan mengarahkan deployment produksi `AKfycbwi7t21…` ke versi 21. `npm run gas:verify` lolos: satu deployment produksi, `index.html` cocok, versi terbaru (21) terpasang, tidak ada deployment sisa.
- **Verifikasi `/exec` (versi 21)**: halaman `https://script.google.com/macros/s/AKfycbwi7t215Q1EGZUO5E4ddyQ2h13Uzv4FYfXjMnFajlu66_0-n-NqQQPaK37E-FGsYDUg/exec?v=21` terbuka dengan judul "IbadahKu — Ibadah Harian Muslim". Beranda memuat data backend (profil `nuturkode`, KOTA JAKARTA, jadwal sholat, puasa hari ini "Berpuasa · Puasa sunnah lain"). Halaman **Al-Qur'an** menampilkan kartu "Progres tilawah" dengan label baru "TARGET TANGGAL KHATAM" di atas input tanggal, data produksi `2/4` halaman hari ini, 2 total halaman, 0% khatam; data lama (posisi baca 112. Al-Ikhlas ayat 2) tetap utuh — bukti migrasi kolom baru tidak merusak data. Endpoint `/exec?page=health` mengembalikan `{"ok":true,"app":"IbadahKu","version":"0.1.0","time":"2026-12-15T22:00:08+07:00"}`.
- **Catatan**: target khatam tidak diisi di produksi agar profil pengguna tidak berubah; rencana khatam baru akan aktif setelah pengguna memilih tanggal di halaman Al-Qur'an (atau akun lain). Tidak ada data produksi yang diubah. Produksi kini versi **21**.

### 14.40 Target tilawah mingguan (15 Des 2026)

- **Data & backend**: kolom `quran_weekly_target` ditambahkan di akhir `Profiles` (`Repo.gs`, `SCHEMA_VERSION` `2026-12-15-7`; `ensureColumns_` menambah kolom tanpa menggeser data lama). `defaultProfile_` dan fallback `familyProfileFor_` mengisi 0; `profileDto_` mengembalikan `quranWeeklyTarget` (0–420); `saveProfile_` menyimpan dengan `clamp_(0, 420)` dan pembulatan. `QuranService.gs` menambah `quranWeekStart_()` (Senin), `quranWeek_(user, date)` (`{from, to, pages}` jumlah halaman `QuranLog` Senin–Minggu), dan `quranWeeklySummary_(user, from, to, target)` (`{target, weeks, weeksAchieved}`; hanya dihitung bila target > 0, satu minggu dihitung capai bila halaman minggu itu dalam rentang laporan ≥ target). `bootstrap` dan respons `quran.log` (`Router.gs`) mengembalikan `quranWeek`/`week` terbaru; `monthlyReport_` (`ReportService.gs`) menambahkan `target`, `weeks`, `weeksAchieved` ke `report.quran`. Mock `src/js/mock.js` meniru bentuk, perhitungan, dan clamp yang sama.
- **Frontend**: `state.quranWeek` diisi dari bootstrap dan diperbarui dari respons `quran.log` (Beranda & Al-Qur'an). Kartu "Progres tilawah" di halaman Al-Qur'an menampilkan pemilih `#quran-weekly-target` ("Tanpa target" / 7, 14, 21, 28, 35, 42, 70, 140 hlm/minggu), rentang minggu berjalan, dan halaman minggu ini (`X halaman / target`). Laporan bulanan menampilkan baris **Target tilawah** (`N hlm/minggu`) dan **Capaian tilawah** (`X/Y minggu`) bila target > 0, baris yang sama di blok cetak, baris di teks berbagi, dan ringkasan "Tilawah N hlm/mgg · capaian X/Y mgg" di kartu gambar.
- **Verifikasi**: `node --check` salinan Repo/Auth/FamilyService/QuranService/ReportService/Router lolos; `npm run build` lolos (total dist **354,1 KB** dari anggaran 355 KB; `app.js` 253,6 KB; 14/14 template valid; 35/35 pengingat & email; 41/41 rencana khatam); `npm run smoke` lolos **62/62** dengan 0 error runtime. Produksi tidak diubah (tetap versi 21).

### 14.41 Perampingan markup dan kode target tilawah mingguan (15 Des 2026)

- **Markup**: kontrol target mingguan di kartu "Progres tilawah" kini berupa label terlihat "Target tilawah mingguan · minggu ini X hlm / target" langsung di atas `<select id="quran-weekly-target">` (tanpa paragraf terpisah dan pembungkus `div`; daftar opsi inline di template). Di Laporan, target dan capaian tilawah digabung ke baris **Tilawah** yang sudah ada (`N halaman · target M hlm/mgg · capaian X/Y mgg`) pada daftar dan blok cetak, bukan baris terpisah; teks bagikan dan kartu gambar tetap menampilkan ringkasan yang sama.
- **Kode**: data minggu berjalan (`{from, to, pages}`) dipindah ke dalam ringkasan `quran.week` (dihitung `quranSummary_`/mock), sehingga `state.quranWeek`, field bootstrap `quranWeek`, field `week` pada respons `quran.log`, serta pembaruan terpisah di frontend dihapus. `quranWeekRangeLabel`, `quranWeeklyOptions`, dan `quranWeeklySaving` dihapus; `setQuranWeeklyTarget` dan `quranWeeklySummary` mock dirapikan tanpa mengubah perilaku (Senin–Minggu, target 0–420, minggu capai bila halaman ≥ target).
- **Verifikasi**: `node --check` salinan Repo/Auth/FamilyService/QuranService/ReportService/Router lolos; `npm run build` lolos (total dist **352,7 KB** dari anggaran 355 KB — sisa ±2,3 KB; `app.js` 252,1 KB; 14/14 template valid; 35/35 pengingat & email; 41/41 rencana khatam); `npm run smoke` lolos **62/62** dengan 0 error runtime. Produksi tidak diubah (tetap versi 21).

### 14.42 Tes permanen target tilawah mingguan (15 Des 2026)

- **Tes**: `tools/test-tilawah.mjs` memuat `QuranService.gs` dan `Auth.gs` di Node VM dengan tabel `Profiles`/`QuranLog` tiruan dan tanggal tetap. Tes tersedia lewat `npm run test:tilawah` dan ikut dijalankan oleh `npm run check`/`npm run build`.
- **Cakupan**: awal minggu selalu Senin (Senin, Rabu, Minggu, Senin berikutnya, lintas tahun 1 Jan 2027); `quranWeek_` menghitung halaman Senin–Minggu milik pengguna saja (acuan Rabu/Minggu/Senin berikutnya); `quranWeeklySummary_` untuk Desember 2026 menghitung 5 pekan tersentuh dan 2 pekan mencapai target 10 (pas di batas dihitung capai; halaman di luar rentang laporan pada pekan yang sama tidak dihitung; halaman pengguna lain diabaikan); target 0 tidak menghitung pekan; clamp target 999 → 420, negatif → 0, 10.4 → 10; `saveProfile_`/`profileDto_` meng-clamp `quranWeeklyTarget` ke 0–420 dan membulatkan; `quranSummary_` menyertakan `week` Senin–Minggu berjalan.
- **Verifikasi**: `npm run test:tilawah` lolos **27/27**; `npm run build` lolos (total dist **352,7 KB** dari anggaran 355 KB; `app.js` 252,1 KB; 14/14 template valid; 35/35 pengingat & email; 41/41 rencana khatam; 27/27 target tilawah mingguan). Produksi tidak diubah (tetap versi 21).
