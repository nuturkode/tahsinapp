/**
 * Anggaran performa untuk `npm run check` (dipakai juga oleh `npm run build`).
 *
 * Gagal (exit 1) bila:
 *   1. total ukuran dist/ melewati batas,
 *   2. ada script atau stylesheet CDN/eksternal di luar daftar yang diizinkan,
 *      baik di HTML (dist/index.html, AppShell.html, ui/*.html) maupun di app.js,
 *   3. ada ikon di luar subset yang ditanam di font, font ikon di dist/styles.css
 *      tidak cocok dengan tools/icon-subset.lock.json, atau font teks
 *      Plus Jakarta Sans tidak cocok dengan assets/plus-jakarta-sans-latin.woff2.
 *
 * Jalankan setelah build: `npm run build` (yang otomatis memanggil `npm run check`).
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { MATERIAL_ICONS } from './icon-subset.mjs';

/* Batas total isi dist/ (app.js + styles.css + index.html + lain-lain).
 * Dinaikkan dari 350 KB ke 355 KB agar ada ruang tumbuh untuk fitur kecil
 * (termasuk label input tanggal khatam), tetapi tetap cukup ketat untuk
 * menangkap library besar atau font penuh yang tanpa sengaja masuk lagi. */
const DIST_BUDGET_KB = 355;
const DIST_BUDGET_BYTES = DIST_BUDGET_KB * 1024;

/* Semua URL eksternal yang boleh muncul di HTML atau app.js.
 * Tambah entri di sini HANYA bila memang disengaja dan sudah diukur dampaknya.
 * Vue, font ikon, dan font teks Plus Jakarta Sans (subset Latin) sudah ditanam,
 * jadi tidak ada lagi entri CDN untuk ketiganya. */
const ALLOWED_CDN = [
  /^https:\/\/cdn\.jsdelivr\.net\/npm\/sweetalert2@11$/, // dimuat saat dibutuhkan
  /^https:\/\/cdn\.jsdelivr\.net\/npm\/flatpickr@4\/dist\/flatpickr\.min\.(js|css)$/, // dimuat saat dibutuhkan
  /^https:\/\/cdn\.jsdelivr\.net\/npm\/flatpickr@4\/dist\/l10n\/id\.js$/, // locale flatpickr
  /^https:\/\/cdn\.jsdelivr\.net\/npm\/apexcharts@3$/, // dimuat saat dibutuhkan
  /^https:\/\/fonts\.googleapis\.com\/css2\?family=Amiri:wght@400;700&display=swap$/, // font Arab Amiri
  /^https:\/\/fonts\.(googleapis|gstatic)\.com\/?$/, // preconnect font
  /^https:\/\/equran\.id\/api\/v2\/surat\/$/, // data surat untuk mode demo statis
  /^https:\/\/cdn\.equran\.id\/audio-(partial|full)\/$/ // audio murattal untuk mode demo statis
];

const errors = [];
const kb = (b) => (b / 1024).toFixed(1);

/* 1. Ukuran dist/ */
if (!existsSync('dist')) {
  console.error('✗ dist/ belum ada — jalankan `npm run build` dulu.');
  process.exit(1);
}
const walk = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(join(dir, d.name)) : [join(dir, d.name)]));
const distFiles = walk('dist').sort();
const sizes = distFiles.map((f) => ({ f, bytes: statSync(f).size }));
const totalBytes = sizes.reduce((sum, x) => sum + x.bytes, 0);
const detail = sizes.map((s) => `${s.f.replace(/^dist\//, '')} ${kb(s.bytes)} KB`).join(', ');
if (totalBytes > DIST_BUDGET_BYTES) {
  errors.push(
    `total dist/ ${kb(totalBytes)} KB melewati anggaran ${DIST_BUDGET_KB} KB (lebih ${kb(totalBytes - DIST_BUDGET_BYTES)} KB): ${detail}`
  );
} else {
  console.log(`✓ ukuran dist/: ${kb(totalBytes)} KB dari anggaran ${DIST_BUDGET_KB} KB (${detail})`);
}

/* 2. Script/stylesheet CDN di luar daftar */
const htmlFiles = ['dist/index.html', 'AppShell.html', 'ui/Styles.html', 'ui/App.html'].filter((f) => existsSync(f));
const refs = [];
for (const file of htmlFiles) {
  const text = readFileSync(file, 'utf8');
  for (const tag of text.matchAll(/<(?:script|link)\b[^>]*>/g)) {
    const m = tag[0].match(/\b(?:src|href)="(https?:\/\/[^"]+)"/);
    if (m) refs.push({ file, url: m[1] });
  }
}
/* build-js menulis "://" sebagai ":\/\/" agar aman dari bug HtmlService;
 * kembalikan dulu supaya URL CDN tetap ikut diperiksa. */
const js = readFileSync('dist/app.js', 'utf8').replaceAll(String.raw`:\/\/`, '://');
for (const m of js.matchAll(/https?:\/\/[^"'`\\\s)]+/g)) refs.push({ file: 'dist/app.js', url: m[0] });

/* Bukan aset yang diunduh: tautan bagikan, namespace XML/SVG, dan tautan
 * dokumentasi di pesan error Vue (dibundel, tidak memanggil jaringan). */
const NON_ASSET = [
  /^https:\/\/wa\.me\//,
  /^http:\/\/www\.w3\.org\/(2000\/svg|1998\/Math\/MathML|1999\/xlink)$/,
  /^https:\/\/vuejs\.org\/error-reference\//
];
const isNonAsset = (u) => NON_ASSET.some((re) => re.test(u));
const external = new Set();
const offending = new Map();
for (const { file, url } of refs) {
  if (isNonAsset(url)) continue;
  const clean = url.replace(/[),.;]+$/, '');
  external.add(clean);
  if (!ALLOWED_CDN.some((re) => re.test(clean)) && !offending.has(clean)) offending.set(clean, file);
}
if (offending.size) {
  const list = [...offending].map(([url, file]) => `    ${url}  (${file})`).join('\n');
  errors.push(
    `URL eksternal di luar daftar yang diizinkan:\n${list}\n  Bila memang disengaja, tambahkan ke ALLOWED_CDN di tools/check-budget.mjs dan ukur dampaknya.`
  );
} else {
  console.log(`✓ CDN: ${external.size} URL eksternal, semuanya di daftar yang diizinkan`);
}

/* 3. Ikon di luar subset + font tertanam */
function iconsIn(text) {
  const set = new Set();
  for (const m of text.matchAll(/material-symbols-rounded[^>]*>\s*([a-z0-9_]+)\s*</g)) set.add(m[1]);
  for (const m of text.matchAll(/icon:\s*["']([a-z0-9_]+)["']/g)) set.add(m[1]);
  for (const m of text.matchAll(/icon="([a-z0-9_]+)"/g)) set.add(m[1]);
  for (const m of text.matchAll(/material-symbols-rounded[\s\S]{0,160}?\?\s*["']([a-z0-9_]+)["']\s*:\s*["']([a-z0-9_]+)["']/g)) {
    set.add(m[1]);
    set.add(m[2]);
  }
  return set;
}
const usedIcons = iconsIn(js);
const outside = [...usedIcons].filter((i) => !MATERIAL_ICONS.includes(i)).sort();
if (outside.length) {
  errors.push(
    `ikon di luar subset (${MATERIAL_ICONS.length} ikon terdaftar) dipakai di dist/app.js: ${outside.join(', ')}\n  Tambahkan ke tools/icon-subset.mjs lalu jalankan \`npm run icons:fetch\` dan \`npm run build\`.`
  );
}

const css = readFileSync('dist/styles.css', 'utf8');
const faceAt = css.indexOf("font-family:'Material Symbols Rounded'");
const b64 = faceAt >= 0 ? (css.slice(faceAt).match(/base64,([A-Za-z0-9+/=]+)/) || [])[1] : null;
if (!b64) {
  errors.push('font ikon Material Symbols Rounded (data URI) tidak ditemukan di dist/styles.css — font ikon jangan diambil dari CDN.');
} else {
  let lock = null;
  try {
    lock = JSON.parse(readFileSync('tools/icon-subset.lock.json', 'utf8'));
  } catch {
    lock = null;
  }
  const embedded = Buffer.from(b64, 'base64').length;
  if (!lock) {
    errors.push('tools/icon-subset.lock.json tidak terbaca — jalankan `npm run icons:fetch`.');
  } else if (JSON.stringify(lock.icons) !== JSON.stringify(MATERIAL_ICONS)) {
    errors.push('daftar ikon di tools/icon-subset.mjs berbeda dengan tools/icon-subset.lock.json — jalankan `npm run icons:fetch`.');
  } else if (embedded !== lock.bytes) {
    errors.push(
      `font di dist/styles.css ${kb(embedded)} KB berbeda dengan kunci subset ${kb(lock.bytes)} KB — jalankan \`npm run icons:fetch\` lalu \`npm run build\`.`
    );
  } else {
    console.log(`✓ ikon: ${usedIcons.size} ikon di dist/app.js, semuanya di subset (${MATERIAL_ICONS.length} terdaftar); font ${kb(embedded)} KB cocok dengan kunci`);
  }
}

/* 4. Font teks Plus Jakarta Sans subset Latin tertanam dan sama dengan aset */
const pjsB64 = readFileSync('assets/plus-jakarta-sans-latin.woff2').toString('base64');
if (!css.includes("font-family:'Plus Jakarta Sans'") || !css.includes(`base64,${pjsB64}`)) {
  errors.push(
    'font teks Plus Jakarta Sans (subset Latin) tidak ada atau berbeda di dist/styles.css — jalankan `npm run build`.'
  );
} else {
  console.log(`✓ font teks: Plus Jakarta Sans subset Latin tertanam (${kb(pjsB64.length * 0.75)} KB woff2)`);
}

/* 5. Berkas PWA versi statis: manifest + ikon + service worker */
const manifestPath = 'dist/manifest.webmanifest';
const swPath = 'dist/sw.js';
if (!existsSync(manifestPath) || !existsSync(swPath)) {
  errors.push('manifest.webmanifest atau sw.js tidak ada di dist/ — jalankan `npm run build`.');
} else {
  const pwaErrors = [];
  let manifest = null;
  try {
    manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  } catch {
    pwaErrors.push('manifest.webmanifest bukan JSON yang valid');
  }
  if (manifest) {
    if (manifest.display !== 'standalone') pwaErrors.push('manifest.display harus "standalone"');
    if (!manifest.start_url || !manifest.name || !manifest.short_name) pwaErrors.push('manifest kurang name/short_name/start_url');
    const icons = Array.isArray(manifest.icons) ? manifest.icons : [];
    for (const size of ['192x192', '512x512']) {
      const icon = icons.find((i) => i.sizes === size);
      if (!icon) pwaErrors.push(`manifest tidak mencantumkan ikon ${size}`);
      else if (!existsSync(join('dist', icon.src.replace(/^\.\//, '')))) pwaErrors.push(`berkas ikon ${icon.src} tidak ada di dist/`);
    }
  }
  const sw = readFileSync(swPath, 'utf8');
  if (sw.includes('__CACHE_VERSION__')) pwaErrors.push('sw.js masih memuat penanda __CACHE_VERSION__');
  for (const rel of ['index.html', 'styles.css', 'app.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png']) {
    if (!sw.includes(`'./${rel}'`)) pwaErrors.push(`daftar precache sw.js tidak memuat ${rel}`);
    if (!existsSync(join('dist', rel))) pwaErrors.push(`berkas precache dist/${rel} tidak ada`);
  }
  if (pwaErrors.length) errors.push(`PWA tidak valid:\n${pwaErrors.map((e) => `    - ${e}`).join('\n')}`);
  else console.log(`✓ PWA: manifest + ikon 192/512 + sw.js (${kb(statSync(swPath).size)} KB) siap`);
}

if (errors.length) {
  for (const e of errors) console.error(`\n✗ ${e}`);
  process.exit(1);
}
console.log('✓ anggaran performa lolos');
