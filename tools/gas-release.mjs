/**
 * Rilis dan verifikasi deployment Apps Script IbadahKu.
 *
 *   npm run gas:verify           periksa & cetak URL produksi (tidak mengubah apa pun)
 *   npm run gas:release [catatan]  build + push + versi baru + perbarui deployment produksi
 *
 * Satu-satunya deployment yang dibagikan adalah deployment di deployment.json
 * (URL /exec-nya sama dengan iframe di index.html). Deployment @HEAD tanpa nomor
 * versi hanya untuk uji coba. Deployment lain dianggap sisa dan membuat verifikasi gagal.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const mode = process.argv[2] === 'release' ? 'release' : 'verify';
const cfg = JSON.parse(readFileSync(join(root, 'deployment.json'), 'utf8'));
const PROD_ID = String(cfg.productionDeploymentId || '').trim();
const PROD_DESC = cfg.description || 'IbadahKu produksi';
const URL_BASE = 'https://script.google.com/macros/s/';
const urlOf = (id) => `${URL_BASE}${id}/exec`;
const shortId = (id) => `${id.slice(0, 12)}…`;

if (!/^AKfycb[A-Za-z0-9_-]{20,}$/.test(PROD_ID)) {
  console.error(`deployment.json: productionDeploymentId tidak valid ("${PROD_ID}").`);
  process.exit(1);
}

function clasp(...args) {
  try {
    return execFileSync('npx', ['--no-install', 'clasp', ...args], {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'inherit']
    }).trim();
  } catch (err) {
    throw new Error(`clasp ${args.join(' ')} gagal. Periksa pesan di atas.`);
  }
}

function listDeployments() {
  const out = clasp('deployments', '--json');
  const a = out.indexOf('[');
  const b = out.lastIndexOf(']');
  if (a < 0 || b < a) throw new Error('Output `clasp deployments --json` tidak terbaca.');
  return JSON.parse(out.slice(a, b + 1));
}

function listVersions() {
  const out = clasp('versions');
  return [...out.matchAll(/^\s*(\d+)\s+-\s*(.*)$/gm)].map((m) => ({ n: Number(m[1]), desc: m[2].trim() }));
}

function iframeDeploymentId() {
  const html = readFileSync(join(root, 'index.html'), 'utf8');
  const m = html.match(/<iframe[\s\S]*?src="https:\/\/script\.google\.com\/macros\/s\/([A-Za-z0-9_-]+)\/exec"/);
  return m ? m[1] : '';
}

function verify() {
  const deps = listDeployments();
  // Daftar versi dari Google kadang tertinggal sesaat; baca dua kali dan ambil yang tertinggi.
  let vers = listVersions();
  const maxOf = (list) => Math.max(0, ...list.map((v) => v.n));
  for (let i = 0; i < 2; i++) {
    execFileSync('sleep', ['0.8']);
    const again = listVersions();
    if (maxOf(again) > maxOf(vers)) vers = again;
  }
  let latest = maxOf(vers);
  const prod = deps.find((d) => d.deploymentId === PROD_ID);
  if (prod && prod.versionNumber != null && prod.versionNumber > latest) latest = prod.versionNumber;
  const others = deps.filter((d) => d.deploymentId !== PROD_ID);
  const head = others.find((d) => d.versionNumber == null);
  const extras = others.filter((d) => d.versionNumber != null);
  const iframeId = iframeDeploymentId();
  const fail = [];

  console.log('');
  if (prod && prod.versionNumber != null) {
    console.log('Produksi   : ' + urlOf(PROD_ID));
    console.log(`             deployment ${shortId(PROD_ID)} · versi ${prod.versionNumber}${prod.description ? ` · "${prod.description}"` : ''}`);
  } else if (prod) {
    console.log(`Produksi   : deployment ${shortId(PROD_ID)} tidak punya nomor versi (hanya @HEAD tidak boleh jadi produksi).`);
    fail.push('deployment produksi tidak ber-versi');
  } else {
    console.log(`Produksi   : deployment ${shortId(PROD_ID)} TIDAK ADA di proyek Apps Script ini.`);
    fail.push('deployment produksi tidak ditemukan');
  }

  if (iframeId === PROD_ID) {
    console.log('index.html : cocok — iframe memakai URL produksi');
  } else {
    console.log(`index.html : TIDAK cocok — iframe memakai ${iframeId ? urlOf(iframeId) : 'URL lain/tidak ada'}`);
    fail.push('index.html tidak memakai deployment produksi');
  }

  if (prod && prod.versionNumber != null && prod.versionNumber === latest) {
    console.log(`Versi      : produksi memakai versi terbaru (${latest})`);
  } else if (prod) {
    console.log(`Versi      : produksi memakai versi ${prod.versionNumber ?? '?'}, versi terbaru ${latest} → jalankan \`npm run gas:release\``);
    fail.push('produksi belum memakai versi terbaru');
  }

  if (head) console.log(`Pratinjau  : @HEAD ${urlOf(head.deploymentId)} — hanya untuk uji coba, jangan dibagikan`);

  if (extras.length === 0) {
    console.log('Lainnya    : tidak ada deployment lain');
  } else {
    console.log(`Lainnya    : ${extras.length} deployment sisa — hapus agar tidak tertukar:`);
    for (const d of extras) {
      console.log(`             ${shortId(d.deploymentId)} · versi ${d.versionNumber ?? '?'}${d.description ? ` · "${d.description}"` : ''}`);
      console.log(`             → npx --no-install clasp delete-deployment ${d.deploymentId}`);
    }
    fail.push('ada deployment lain selain produksi dan @HEAD');
  }

  console.log('');
  if (fail.length) {
    console.log(`GAGAL: ${fail.join('; ')}.`);
    return false;
  }
  console.log('OK: satu deployment produksi, index.html cocok, versi terbaru terpasang.');
  return true;
}

function release() {
  const msg = process.argv.slice(3).join(' ').trim() || `Rilis ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`;

  console.log(`\n1/4 build + push kode (catatan versi: "${msg}")`);
  execFileSync('npm', ['run', 'gas:push'], { cwd: root, stdio: 'inherit' });

  console.log('\n2/4 buat versi Apps Script');
  const before = Math.max(0, ...listVersions().map((v) => v.n));
  clasp('version', msg);
  // Daftar versi kadang belum langsung memuat versi baru; coba lagi sampai ±15 dtk.
  let created = null;
  for (let i = 0; i < 10 && !created; i++) {
    if (i > 0) execFileSync('sleep', ['1.5']);
    created = listVersions().find((v) => v.n > before);
  }
  if (!created) throw new Error('Versi tidak ditemukan setelah `clasp version` — periksa `npx --no-install clasp versions`, lalu jalankan `npm run gas:release` lagi.');
  console.log(`    versi ${created.n} dibuat`);

  console.log(`\n3/4 arahkan deployment produksi ${shortId(PROD_ID)} ke versi ${created.n}`);
  clasp('redeploy', PROD_ID, '-V', String(created.n), '-d', PROD_DESC);

  console.log('\n4/4 verifikasi');
  if (!verify()) process.exitCode = 1;
}

try {
  if (mode === 'release') release();
  else if (!verify()) process.exitCode = 1;
} catch (err) {
  console.error(`\n${err.message}`);
  process.exitCode = 1;
}
