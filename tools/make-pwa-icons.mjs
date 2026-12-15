/**
 * Membuat ikon PWA (192×192 dan 512×512) untuk versi statis tanpa pustaka luar.
 * Latar penuh hijau gelap + siluet masjid krem + bulan sabit emas, isi berada
 * di dalam zona aman 80% sehingga bisa dipakai sebagai ikon `any` dan `maskable`.
 *
 * Jalankan: node tools/make-pwa-icons.mjs
 */
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

const DEEP = [11, 59, 51];
const PAPER = [244, 250, 247];
const GOLD = [201, 162, 39];

const inRect = (x, y, x0, y0, x1, y1) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
const inCircle = (x, y, cx, cy, r) => (x - cx) ** 2 + (y - cy) ** 2 <= r * r;

/* Koordinat digambar pada kanvas 512×512 lalu diskalakan 0,9 ke tengah. */
function colorAt(ux, uy) {
  const x = (ux - 256) / 0.9 + 256;
  const y = (uy - 256) / 0.9 + 256;

  // Bulan sabit emas di atas kubah
  if (inCircle(x, y, 256, 160, 38) && !inCircle(x, y, 274, 150, 34)) return GOLD;

  // Menara kiri & kanan
  const minaretL = inRect(x, y, 128, 232, 158, 420) || inCircle(x, y, 143, 232, 15);
  const minaretR = inRect(x, y, 354, 232, 384, 420) || inCircle(x, y, 369, 232, 15);
  if (minaretL || minaretR) return PAPER;
  if (inCircle(x, y, 143, 206, 6) || inCircle(x, y, 369, 206, 6)) return GOLD;

  // Kubah + badan masjid
  if (inCircle(x, y, 256, 300, 86) || inRect(x, y, 176, 300, 336, 420)) {
    // Pintu lengkung
    if (inRect(x, y, 236, 356, 276, 420) || inCircle(x, y, 256, 356, 20)) return DEEP;
    return PAPER;
  }

  // Pijakan
  if (inRect(x, y, 112, 420, 400, 436)) return PAPER;
  return DEEP;
}

function crcTable() {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
}
const CRC_TABLE = crcTable();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'ascii');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, 'ascii'), data])), 8 + data.length);
  return out;
}

function renderPng(size) {
  const stride = size * 3;
  const raw = Buffer.alloc((stride + 1) * size);
  const SS = 3; // supersampling 3×3 untuk tepi halus
  for (let py = 0; py < size; py++) {
    raw[py * (stride + 1)] = 0; // filter None
    for (let px = 0; px < size; px++) {
      let r = 0;
      let g = 0;
      let b = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const ux = ((px + (sx + 0.5) / SS) * 512) / size;
          const uy = ((py + (sy + 0.5) / SS) * 512) / size;
          const c = colorAt(ux, uy);
          r += c[0];
          g += c[1];
          b += c[2];
        }
      }
      const off = py * (stride + 1) + 1 + px * 3;
      const n = SS * SS;
      raw[off] = Math.round(r / n);
      raw[off + 1] = Math.round(g / n);
      raw[off + 2] = Math.round(b / n);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
  return png;
}

mkdirSync('assets/icons', { recursive: true });
for (const size of [192, 512]) {
  const png = renderPng(size);
  writeFileSync(`assets/icons/icon-${size}.png`, png);
  console.log(`assets/icons/icon-${size}.png ${(png.length / 1024).toFixed(1)} KB`);
}
