/**
 * Mengunduh font ikon Material Symbols Rounded yang sudah disubset sesuai
 * `MATERIAL_ICONS`, lalu menyimpannya di `assets/` supaya build bisa
 * menanamkannya langsung ke CSS (tanpa permintaan font dari CDN).
 *
 * Jalankan: npm run icons:fetch
 * Setiap kali menambah ikon di tools/icon-subset.mjs, jalankan ini lagi —
 * `npm run check` akan menolak build bila daftar ikon dan font tidak sinkron.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { MATERIAL_ICONS } from './icon-subset.mjs';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
/* Tiga sumbu dikunci ke nilai yang dipakai CSS (opsz 24, wght 500, GRAD 0);
 * hanya FILL yang bervariasi (0/1). Tanpa penguncian ini Google Fonts mengirim
 * font ±33 KB; dengan penguncian ±8 KB, tampilan ikon tetap sama. */
const AXES = 'opsz,wght,FILL,GRAD@24,500,0..1,0';
const CSS_URL =
  'https://fonts.googleapis.com/css2?family=Material+Symbols+Rounded:' +
  AXES +
  '&icon_names=' +
  MATERIAL_ICONS.join(',') +
  '&display=block';

const cssRes = await fetch(CSS_URL, { headers: { 'User-Agent': UA } });
if (!cssRes.ok) {
  console.error(`Google Fonts menolak permintaan (HTTP ${cssRes.status}).`);
  process.exit(1);
}
const css = await cssRes.text();

const face = css
  .split('@font-face')
  .slice(1)
  .find((block) => /Material Symbols Rounded/.test(block));
const src = face && face.match(/url\((https:[^)]+)\)/);
if (!src) {
  console.error('URL font tidak ditemukan di CSS Google Fonts. Periksa daftar ikon di tools/icon-subset.mjs.');
  process.exit(1);
}

const fontRes = await fetch(src[1], { headers: { 'User-Agent': UA } });
if (!fontRes.ok) {
  console.error(`Gagal mengunduh font (HTTP ${fontRes.status}).`);
  process.exit(1);
}
const font = Buffer.from(await fontRes.arrayBuffer());
if (font.length < 1024) {
  console.error(`Font terlalu kecil (${font.length} bita) — kemungkinan respons galat.`);
  process.exit(1);
}

mkdirSync('assets', { recursive: true });
writeFileSync('assets/material-symbols-rounded.woff2', font);
writeFileSync(
  'tools/icon-subset.lock.json',
  `${JSON.stringify({ icons: MATERIAL_ICONS, bytes: font.length, fetchedAt: new Date().toISOString() }, null, 2)}\n`
);

console.log(
  `assets/material-symbols-rounded.woff2 · ${(font.length / 1024).toFixed(1)} KB · ${MATERIAL_ICONS.length} ikon`
);
