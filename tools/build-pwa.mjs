/**
 * Menyiapkan berkas PWA untuk versi statis di dist/:
 * - menyalin manifest.webmanifest dan ikon 192/512,
 * - membuat dist/sw.js dari src/sw.js dengan versi cache = hash isi build,
 *   supaya setiap perubahan app.js/styles.css/index.html memicu pembaruan SW.
 *
 * Jalankan lewat `npm run build` (build:html).
 */
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const FILES = [
  'dist/index.html',
  'dist/styles.css',
  'dist/app.js',
  'dist/manifest.webmanifest',
  'dist/icons/icon-192.png',
  'dist/icons/icon-512.png'
];

if (!existsSync('dist/index.html') || !existsSync('dist/app.js') || !existsSync('dist/styles.css')) {
  console.error('dist/ belum lengkap — jalankan build:css, build:js, dan copy-index lebih dulu.');
  process.exit(1);
}

mkdirSync('dist/icons', { recursive: true });
copyFileSync('src/manifest.webmanifest', 'dist/manifest.webmanifest');
copyFileSync('assets/icons/icon-192.png', 'dist/icons/icon-192.png');
copyFileSync('assets/icons/icon-512.png', 'dist/icons/icon-512.png');

const hash = createHash('sha256');
for (const file of FILES) hash.update(readFileSync(file));
const version = hash.digest('hex').slice(0, 10);

const sw = readFileSync('src/sw.js', 'utf8');
if (!sw.includes('__CACHE_VERSION__')) {
  console.error('src/sw.js tidak memuat penanda __CACHE_VERSION__.');
  process.exit(1);
}
writeFileSync('dist/sw.js', sw.split('__CACHE_VERSION__').join(version));
console.log(`dist/sw.js siap (versi cache ${version}), manifest + ikon PWA disalin`);
