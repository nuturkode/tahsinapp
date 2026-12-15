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

/*
 * Font ikon subset (32 KB) ditanam langsung sebagai data URI. Dengan begitu
 * tidak ada permintaan font ikon ke CDN sama sekali: ikon sudah tersedia saat
 * paint pertama, tidak pernah tampil sebagai nama ikon, dan tidak bergantung
 * pada jangkauan fonts.gstatic.com. Segarkan dengan `npm run icons:fetch`.
 */
let iconFont;
try {
  iconFont = readFileSync('assets/material-symbols-rounded.woff2').toString('base64');
} catch (err) {
  throw new Error('assets/material-symbols-rounded.woff2 tidak ada. Jalankan `npm run icons:fetch` dulu.');
}
const iconFace = `@font-face{font-family:'Material Symbols Rounded';font-style:normal;font-weight:300 600;font-display:block;src:url(data:font/woff2;base64,${iconFont}) format('woff2')}`;

if (/<\?/.test(css) || /<\?/.test(js)) {
  throw new Error('Kode mengandung "<?" yang akan dieksekusi sebagai scriptlet Apps Script. Hentikan build.');
}

mkdirSync('ui', { recursive: true });

writeFileSync(
  'ui/Styles.html',
  `<!-- generate otomatis oleh tools/build-gas.mjs — jangan diedit -->\n<style>\n${iconFace}\n${css}\n</style>\n`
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
  <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700&family=Amiri:wght@400;700&display=swap" rel="stylesheet" />
  <!-- Material Symbols Rounded sudah ditanam di ui/Styles.html (tanpa CDN). -->
  <?!= include('ui/Styles') ?>
</head>
<body>
  <div id="app"></div>
  <div id="boot" style="display:grid;min-height:100vh;place-items:center;font:14px sans-serif;color:#0E7C66">
    Memuat IbadahKu…
  </div>
  <!-- SweetAlert2, flatpickr, dan ApexCharts dimuat sesuai kebutuhan oleh
       ui/App (core.js), bukan saat halaman dibuka. -->
  <script src="https://cdn.jsdelivr.net/npm/vue@3/dist/vue.global.prod.js"></script>
  <?!= include('ui/App') ?>
</body>
</html>
`
);

const kb = (s) => `${(Buffer.byteLength(s) / 1024).toFixed(1)} KB`;
console.log(`ui/Styles.html ${kb(css)} · ui/App.html ${kb(js)} · AppShell.html dibuat`);
