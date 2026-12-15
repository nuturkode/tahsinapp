/**
 * Membaca ekspor CSV sheet AuditLog dan menghitung p95 durasi dari perangkat.
 *
 * Ekspor dari Google Sheets: buka spreadsheet database → tab sheet `AuditLog`
 * → File → Download → CSV (satu sheet). Lalu jalankan:
 *
 *   npm run audit:p95 -- /path/AuditLog.csv
 *
 * Yang dihitung dari baris `action` = `perf.bootstrap` / `perf.save`:
 *   - perangkat : kolom `ms` (total dari perangkat, termasuk jaringan)
 *   - server    : angka `server=<ms>` di kolom `err` (waktu di Apps Script)
 *   - jaringan  : perangkat − server (perkiraan; hanya baris yang punya keduanya)
 * p95 memakai nearest-rank: nilai ke-ceil(0,95 × n) setelah diurutkan.
 */
import { existsSync, readFileSync } from 'node:fs';

const file = process.argv[2] || 'AuditLog.csv';
if (!existsSync(file)) {
  console.error(`Berkas tidak ditemukan: ${file}`);
  console.error('Ekspor sheet AuditLog dari Google Sheets ke CSV, lalu jalankan: npm run audit:p95 -- <berkas.csv>');
  process.exit(1);
}

/* --------------------------------------------------------------- CSV */
function parseCsv(text, delim) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delim) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (ch !== '\r') cell += ch;
  }
  if (cell.length || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

const raw = readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
const firstLine = raw.slice(0, raw.indexOf('\n') >= 0 ? raw.indexOf('\n') : raw.length);
const delim = firstLine.split(';').length > firstLine.split(',').length ? ';' : ',';
const rows = parseCsv(raw, delim);
if (rows.length < 2) {
  console.log(`Berkas ${file} kosong atau hanya berisi header.`);
  process.exit(0);
}

const header = rows[0].map((h) => h.trim().toLowerCase());
const col = (name) => header.indexOf(name);
const iTs = col('ts');
const iAction = col('action');
const iMs = col('ms');
const iErr = col('err');
if (iAction < 0 || iMs < 0) {
  console.error('Kolom `action` atau `ms` tidak ada di header. Pastikan ini ekspor sheet AuditLog.');
  process.exit(1);
}

/* ------------------------------------------------------------- data */
const groups = { bootstrap: [], save: [] };
const byOp = new Map();
const days = new Set();
const users = new Set();
let totalRows = 0;
let skipped = 0;

for (let r = 1; r < rows.length; r++) {
  const row = rows[r];
  if (!row || (row.length === 1 && !String(row[0] || '').trim())) continue;
  totalRows++;
  const action = String(row[iAction] || '').trim();
  if (action !== 'perf.bootstrap' && action !== 'perf.save') continue;
  const kind = action.slice(5);
  const ms = Number(String(row[iMs] || '').trim());
  if (!Number.isFinite(ms) || ms < 0) {
    skipped++;
    continue;
  }
  const err = iErr >= 0 ? String(row[iErr] || '') : '';
  const serverMatch = err.match(/server=(\d+)/);
  const server = serverMatch ? Number(serverMatch[1]) : null;
  const opMatch = err.match(/op=([^;]*)/);
  const op = opMatch && opMatch[1] ? opMatch[1] : '(tidak dicatat)';
  const net = server != null && ms >= server ? ms - server : null;
  groups[kind].push({ ms, server, net });
  if (iTs >= 0) {
    const ts = String(row[iTs] || '').trim().slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(ts)) days.add(ts);
  }
  const key = `${kind}|${op}`;
  if (!byOp.has(key)) byOp.set(key, { kind, op, ms: [], server: [] });
  byOp.get(key).ms.push(ms);
  if (server != null) byOp.get(key).server.push(server);
}

/* --------------------------------------------------------- persentil */
function p95(values) {
  if (!values.length) return null;
  const sorted = values.slice().sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(0.95 * sorted.length) - 1)];
}
function p50(values) {
  if (!values.length) return null;
  const sorted = values.slice().sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(0.5 * sorted.length) - 1)];
}
const ms = (n) => (n == null ? '—' : String(Math.round(n)));
const pad = (s, n) => String(s).padEnd(n);
const padS = (s, n) => String(s).padStart(n);

const dayList = [...days].sort();
console.log(`Berkas   : ${file}`);
console.log(`Baris    : ${totalRows} baris data · ${groups.bootstrap.length + groups.save.length} baris perf.* (dilewati ${skipped} karena ms tidak valid)`);
if (dayList.length) console.log(`Periode  : ${dayList[0]} s.d. ${dayList[dayList.length - 1]}`);
console.log('');

const L = 24;
console.log(`${pad('Kelompok', L)} ${padS('n', 5)} ${padS('p50', 7)} ${padS('p95', 7)} ${padS('maks', 7)}   (ms)`);
function line(label, list) {
  const values = list.map((x) => x.ms);
  const max = values.length ? Math.max(...values) : null;
  console.log(`${pad(label, L)} ${padS(list.length || '—', 5)} ${padS(ms(p50(values)), 7)} ${padS(ms(p95(values)), 7)} ${padS(ms(max), 7)}`);
}
const pick = (kind, field) => groups[kind].map((x) => x[field]).filter((x) => x != null);
for (const [kind, title] of [
  ['bootstrap', 'Bootstrap'],
  ['save', 'Simpan']
]) {
  line(`${title} · perangkat`, groups[kind]);
  line(`${title} · server`, pick(kind, 'server').map((v) => ({ ms: v })));
  line(`${title} · jaringan`, pick(kind, 'net').map((v) => ({ ms: v })));
}
console.log('');

const saveOps = [...byOp.values()].filter((g) => g.kind === 'save').sort((a, b) => b.ms.length - a.ms.length);
if (saveOps.length) {
  console.log('Rincian simpan per aksi:');
  const W = Math.max(14, ...saveOps.map((g) => g.op.length));
  console.log(`${pad('Aksi', W)} ${padS('n', 5)} ${padS('p95 perangkat', 14)} ${padS('p95 server', 11)}`);
  for (const g of saveOps) {
    console.log(`${pad(g.op, W)} ${padS(g.ms.length, 5)} ${padS(ms(p95(g.ms)), 14)} ${padS(ms(p95(g.server)), 11)}`);
  }
  console.log('');
}

if (!groups.bootstrap.length && !groups.save.length) {
  console.log('Belum ada baris perf.* di berkas ini. Data mulai terkumpul setelah rilis instrumentasi dipakai pengguna (sampel 25%).');
} else {
  console.log('Keterangan: perangkat = total di perangkat (termasuk jaringan) · server = waktu di Apps Script dari kolom err ·');
  console.log('jaringan = perangkat − server. p95 = nearest-rank (nilai ke-ceil(0,95 × n) setelah diurutkan).');
}
