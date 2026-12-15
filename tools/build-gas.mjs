/**
 * Build untuk Google Apps Script:
 * - dist/styles.css  → ui/Styles.html  (satu <style>, di-include oleh Index.html)
 * - dist/app.js      → ui/App.html     (satu <script>, di-include oleh Index.html)
 * - AppShell.html    → shell HtmlService dengan include()
 *
 * Catatan: nama AppShell.html dipakai (bukan Index.html) agar tidak bentrok dengan
 * index.html milik situs wrapper pada filesystem case-insensitive (macOS/Windows).
 *
 * Jalankan `npm run release` (build web + build GAS) sebelum `clasp push`.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const read = (p) => readFileSync(p, 'utf8');
const css = read('dist/styles.css');
const js = read('dist/app.js');

/* Font ikon dan font teks sudah ditanam di dist/styles.css oleh
 * tools/prepend-font-faces.mjs; jangan disisipkan dua kali. */
if (!css.includes("font-family:'Material Symbols Rounded'") || !css.includes("font-family:'Plus Jakarta Sans'")) {
  throw new Error('dist/styles.css belum memuat font ikon dan font teks — jalankan `npm run build` dulu.');
}

if (/<\?/.test(css) || /<\?/.test(js)) {
  throw new Error('Kode mengandung "<?" yang akan dieksekusi sebagai scriptlet Apps Script. Hentikan build.');
}

mkdirSync('ui', { recursive: true });

writeFileSync(
  'ui/Styles.html',
  `<!-- generate otomatis oleh tools/build-gas.mjs — jangan diedit -->\n<style>\n${css}\n</style>\n`
);

writeFileSync(
  'ui/App.html',
  `<!-- generate otomatis oleh tools/build-gas.mjs — jangan diedit -->\n<script>\n${js}\n</script>\n`
);

writeFileSync(
  'AppShell.html',
  `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <title>IbadahKu — Ibadah Harian Muslim</title>
  <meta name="theme-color" content="#0B3B33" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <!-- Hanya font Arab Amiri yang diambil dari CDN. Font ikon Material Symbols
       dan font teks Plus Jakarta Sans (subset Latin) ditanam di ui/Styles.html. -->
  <link href="https://fonts.googleapis.com/css2?family=Amiri:wght@400;700&display=swap" rel="stylesheet" />
  <?!= include('ui/Styles') ?>
</head>
<body>
  <div id="app"></div>
  <div id="boot" style="display:grid;min-height:100vh;place-items:center;font:14px sans-serif;color:#0E7C66">
    Memuat IbadahKu…
  </div>
  <!-- Vue, AppShell, dan komponen lain sudah dibundel di ui/App (tanpa CDN).
       SweetAlert2, flatpickr, dan ApexCharts dimuat sesuai kebutuhan oleh
       ui/App (core.js), bukan saat halaman dibuka. -->
  <?!= include('ui/App') ?>
</body>
</html>
`
);

const kb = (s) => `${(Buffer.byteLength(s) / 1024).toFixed(1)} KB`;
console.log(`ui/Styles.html ${kb(css)} · ui/App.html ${kb(js)} · AppShell.html dibuat`);
