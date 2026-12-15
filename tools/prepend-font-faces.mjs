/**
 * Menyisipkan @font-face font ikon dan font teks (Plus Jakarta Sans subset
 * Latin) ke dist/styles.css supaya build web statis sama dengan build GAS:
 * keduanya tersedia tanpa permintaan ke CDN.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { iconFontFace, textFontFace } from './font-face.mjs';

const path = 'dist/styles.css';
let css = readFileSync(path, 'utf8');
const added = [];

if (!css.includes("font-family:'Material Symbols Rounded'")) {
  css = `${iconFontFace()}\n${css}`;
  added.push('font ikon');
}
if (!css.includes("font-family:'Plus Jakarta Sans'")) {
  css = `${textFontFace()}\n${css}`;
  added.push('font teks');
}

if (added.length) {
  writeFileSync(path, css);
  console.log(`${added.join(' + ')} disisipkan ke dist/styles.css`);
} else {
  console.log('dist/styles.css sudah memuat font ikon dan font teks');
}
