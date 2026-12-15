import { readFileSync } from 'node:fs';

/**
 * @font-face Material Symbols Rounded dengan subset ikon yang ditanam sebagai
 * data URI, jadi tidak ada permintaan font ikon ke CDN. Dipakai oleh build GAS
 * (ui/Styles.html) dan build web statis (dist/styles.css).
 */
export function iconFontFace() {
  let base64;
  try {
    base64 = readFileSync('assets/material-symbols-rounded.woff2').toString('base64');
  } catch (err) {
    throw new Error('assets/material-symbols-rounded.woff2 tidak ada. Jalankan `npm run icons:fetch` dulu.');
  }
  return `@font-face{font-family:'Material Symbols Rounded';font-style:normal;font-weight:300 600;font-display:block;src:url(data:font/woff2;base64,${base64}) format('woff2')}`;
}
