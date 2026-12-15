/**
 * Menyisipkan @font-face font ikon ke dist/styles.css supaya build web statis
 * (npm run build / npm run dev / hosting statis) sama dengan build GAS:
 * ikon tersedia tanpa permintaan ke CDN dan tanpa kilatan teks.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { iconFontFace } from './icon-face.mjs';

const path = 'dist/styles.css';
const css = readFileSync(path, 'utf8');

if (css.includes("font-family:'Material Symbols Rounded'")) {
  console.log('dist/styles.css sudah memuat font ikon');
} else {
  writeFileSync(path, `${iconFontFace()}\n${css}`);
  console.log('font ikon disisipkan ke dist/styles.css');
}
