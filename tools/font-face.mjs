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

/**
 * @font-face Plus Jakarta Sans subset Latin (variabel, bobot 400–700) yang
 * ditanam sebagai data URI. Font ini dipakai seluruh teks UI, jadi dengan
 * ditanam tidak ada permintaan CSS/font ke Google Fonts untuk teks aplikasi
 * dan tidak ada teks yang menunggu font selesai diunduh.
 */
export function textFontFace() {
  let base64;
  try {
    base64 = readFileSync('assets/plus-jakarta-sans-latin.woff2').toString('base64');
  } catch (err) {
    throw new Error('assets/plus-jakarta-sans-latin.woff2 tidak ada — font teks subset Latin belum tersedia.');
  }
  return (
    `@font-face{font-family:'Plus Jakarta Sans';font-style:normal;font-weight:400 700;font-display:swap;` +
    `src:url(data:font/woff2;base64,${base64}) format('woff2');` +
    `unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD}`
  );
}
