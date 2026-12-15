import fs from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const sandbox = {
  console,
  today: '2026-12-15',
  tables: {},
  readTable_(name) {
    return sandbox.tables[name] || [];
  },
  appendRow_(name, obj) {
    sandbox.tables[name] = sandbox.tables[name] || [];
    sandbox.tables[name].push(obj);
  },
  updateRow_(name, idField, idValue, patch) {
    const rows = sandbox.tables[name] || [];
    for (const row of rows) {
      if (String(row[idField]) === String(idValue)) {
        Object.assign(row, patch);
        return true;
      }
    }
    return false;
  },
  withLock_(fn) {
    return fn();
  },
  nowIso_() {
    return sandbox.today + 'T10:00:00+07:00';
  },
  todayISO_() {
    return sandbox.today;
  },
  parseISO_(iso) {
    const parts = String(iso || '').split('-');
    return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]), 12, 0, 0);
  },
  isValidISODate_(iso) {
    const text = String(iso || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
    const parts = text.split('-');
    const date = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    return (
      date.getFullYear() === Number(parts[0]) &&
      date.getMonth() === Number(parts[1]) - 1 &&
      date.getDate() === Number(parts[2])
    );
  },
  addDaysISO_(iso, days) {
    const date = sandbox.parseISO_(iso);
    date.setDate(date.getDate() + Number(days));
    return (
      date.getFullYear() +
      '-' +
      String(date.getMonth() + 1).padStart(2, '0') +
      '-' +
      String(date.getDate()).padStart(2, '0')
    );
  },
  clamp_(value, min, max, fallback) {
    const n = Number(value);
    if (isNaN(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  },
  clean_(value, maxLength) {
    return String(value == null ? '' : value).slice(0, maxLength || 300);
  },
  userError_(code, message) {
    const err = new Error(message);
    err.code = code;
    err.isUserError = true;
    return err;
  },
};

for (const file of ['QuranService.gs', 'Auth.gs']) {
  const path = fileURLToPath(new URL('../' + file, import.meta.url));
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path, 'utf8'), sandbox);
}

const checks = [];
const check = (name, ok) => checks.push([name, Boolean(ok)]);

function fresh(profilePatch = {}, logs = []) {
  const base = sandbox.defaultProfile_({ id: 'u1', nama: 'Uji' });
  Object.assign(base, profilePatch);
  sandbox.tables = {
    Profiles: [base],
    QuranLog: logs.map((row, i) => ({
      log_id: 'l' + i,
      user_id: 'u1',
      date: row.date || '2026-12-15',
      surah: 'Al-Fatihah',
      ayah_from: 1,
      ayah_to: 7,
      pages: row.pages,
      mode: 'tilawah',
      note: '',
      updated_at: ''
    }))
  };
  return base;
}

const catchError = (fn) => {
  try {
    fn();
    return null;
  } catch (err) {
    return err;
  }
};

// Perhitungan dasar: target 30 hari (15 Des 2026 – 13 Jan 2027), belum ada halaman.
sandbox.today = '2026-12-15';
const target30 = '2027-01-13';
const plan = (totalPages, profilePatch = {}) =>
  sandbox.khatamPlan_({ khatam_target: target30, khatam_start: '2026-12-15', khatam_base_pages: 0, ...profilePatch }, totalPages);

check('tanpa target: rencana null', sandbox.khatamPlan_({}, 100) === null);
check('target tidak valid: rencana null', sandbox.khatamPlan_({ khatam_target: '2027-02-30' }, 100) === null);

const awal = plan(0);
check('awal: sisa 604 halaman', awal && awal.remaining === 604);
check('awal: 21 halaman/hari (604/30 dibulatkan ke atas)', awal && awal.dailyPages === 21);
check('awal: 30 hari tersisa', awal && awal.daysLeft === 30);
check('awal: ketertinggalan 21 halaman', awal && awal.behind === 21 && awal.ahead === 0);
check('awal: status tertinggal', awal && awal.status === 'tertinggal');

const cepat = plan(30);
check('lebih cepat: tanpa ketertinggalan', cepat && cepat.behind === 0 && cepat.ahead === 9);
check('lebih cepat: status didepan', cepat && cepat.status === 'didepan');
check('lebih cepat: sisa 574 halaman', cepat && cepat.remaining === 574);
check('lebih cepat: 20 halaman/hari', cepat && cepat.dailyPages === 20);

// Garis dasar dipakai bila rencana dimulai setelah 100 halaman dibaca.
const dasar = plan(117, { khatam_base_pages: 100 });
check('garis dasar: sisa 487 halaman', dasar && dasar.remaining === 487);
check('garis dasar: 17 halaman/hari', dasar && dasar.dailyPages === 17);
check('garis dasar: tepat di target s.d. hari ini', dasar && dasar.behind === 0 && dasar.ahead === 0 && dasar.status === 'sesuai');
const dasarKurang = plan(100, { khatam_base_pages: 100 });
check('garis dasar: kurang 17 halaman', dasarKurang && dasarKurang.behind === 17 && dasarKurang.status === 'tertinggal');

// Selesai: 604 halaman atau lebih.
const selesai = plan(604);
check('selesai: sisa 0 & halaman harian 0', selesai && selesai.remaining === 0 && selesai.dailyPages === 0);
check('selesai: status selesai', selesai && selesai.status === 'selesai' && selesai.behind === 0);
const lewat = plan(610);
check('lewat 604: tetap selesai', lewat && lewat.remaining === 0 && lewat.status === 'selesai' && lewat.dailyPages === 0);

// Hari target: masih boleh dikejar hari ini.
sandbox.today = '2027-01-13';
const hariH = plan(500);
check('hari target: 1 hari tersisa', hariH && hariH.daysLeft === 1);
check('hari target: 104 halaman/hari', hariH && hariH.dailyPages === 104);
check('hari target: ketertinggalan 104 & tertinggal', hariH && hariH.behind === 104 && hariH.status === 'tertinggal');

// Setelah target lewat: status terlambat.
sandbox.today = '2027-01-20';
const telat = plan(500);
check('terlambat: 0 hari tersisa', telat && telat.daysLeft === 0);
check('terlambat: status terlambat', telat && telat.status === 'terlambat');
check('terlambat: sisa & ketertinggalan 104', telat && telat.remaining === 104 && telat.behind === 104);
check('terlambat: halaman harian = sisa', telat && telat.dailyPages === 104);

// quranSummary_ menyertakan rencana khatam dari profil dan log.
sandbox.today = '2026-12-15';
fresh(
  { khatam_target: target30, khatam_start: '2026-12-15', khatam_base_pages: 100 },
  [{ pages: 95, date: '2026-12-10' }, { pages: 5, date: '2026-12-15' }]
);
const user = { id: 'u1' };
const summary = sandbox.quranSummary_(user, sandbox.tables.Profiles[0]);
check('ringkasan: total & hari ini', summary.totalPages === 100 && summary.todayPages === 5);
check('ringkasan: memuat rencana khatam', summary.khatam && summary.khatam.targetDate === target30);
check('ringkasan: sisa 504 halaman', summary.khatam && summary.khatam.remaining === 504);
check('ringkasan: ketertinggalan 17 halaman', summary.khatam && summary.khatam.behind === 17 && summary.khatam.status === 'tertinggal');
fresh({}, []);
const tanpaTarget = sandbox.quranSummary_(user, sandbox.tables.Profiles[0]);
check('ringkasan: tanpa target khatam null', tanpaTarget.khatam === null);

// Validasi tanggal lewat saveProfile_.
sandbox.today = '2026-12-15';
fresh({}, [{ pages: 100, date: '2026-12-14' }]);
const profileRow = () => sandbox.tables.Profiles[0];

let err = catchError(() => sandbox.saveProfile_(user, { khatamTarget: '2026-12-14' }));
check('validasi: tanggal lampau ditolak DATE_OLD', err && err.code === 'DATE_OLD' && profileRow().khatam_target === '');
err = catchError(() => sandbox.saveProfile_(user, { khatamTarget: '2027-02-30' }));
check('validasi: tanggal tidak ada ditolak BAD_DATE', err && err.code === 'BAD_DATE');
err = catchError(() => sandbox.saveProfile_(user, { khatamTarget: '13-01-2027' }));
check('validasi: format salah ditolak BAD_DATE', err && err.code === 'BAD_DATE');
err = catchError(() => sandbox.saveProfile_(user, { khatamTarget: '2028-12-15' }));
check('validasi: lebih dari 2 tahun ditolak DATE_FAR', err && err.code === 'DATE_FAR');
check('validasi: input salah tidak mengubah profil', profileRow().khatam_target === '' && profileRow().khatam_start === '');

const simpan = sandbox.saveProfile_(user, { khatamTarget: target30 });
check(
  'simpan: target, mulai & garis dasar terisi',
  simpan.khatam_target === target30 && simpan.khatam_start === '2026-12-15' && Number(simpan.khatam_base_pages) === 100
);
const ubah = sandbox.saveProfile_(user, { khatamTarget: '2027-02-13' });
check(
  'ubah target: garis dasar tetap',
  ubah.khatam_target === '2027-02-13' && ubah.khatam_start === '2026-12-15' && Number(ubah.khatam_base_pages) === 100
);
err = catchError(() => sandbox.saveProfile_(user, { khatamTarget: '2026-12-01' }));
check('ubah target lampau: target lama dipertahankan', err && err.code === 'DATE_OLD' && profileRow().khatam_target === '2027-02-13');
const batas = sandbox.saveProfile_(user, { khatamTarget: sandbox.addDaysISO_('2026-12-15', 730) });
check('simpan: batas tepat 730 hari diterima', batas.khatam_target === sandbox.addDaysISO_('2026-12-15', 730));

const hapus = sandbox.saveProfile_(user, { khatamTarget: '' });
check(
  'hapus: target, mulai & garis dasar dikosongkan',
  hapus.khatam_target === '' && hapus.khatam_start === '' && Number(hapus.khatam_base_pages) === 0
);

// Rencana baru setelah dihapus memakai tanggal dan total halaman terbaru.
sandbox.today = '2026-12-20';
sandbox.tables.QuranLog.push({
  log_id: 'l-baru',
  user_id: 'u1',
  date: '2026-12-20',
  surah: 'Al-Baqarah',
  ayah_from: 1,
  ayah_to: 1,
  pages: 10,
  mode: 'tilawah',
  note: '',
  updated_at: ''
});
const baru = sandbox.saveProfile_(user, { khatamTarget: '2027-03-01' });
check(
  'rencana baru: mulai & garis dasar diperbarui',
  baru.khatam_start === '2026-12-20' && Number(baru.khatam_base_pages) === 110
);

for (const [name, ok] of checks) console.log((ok ? '✓' : '✗') + ' ' + name);
const failed = checks.filter(([, ok]) => !ok);
if (failed.length) {
  console.error(`${failed.length}/${checks.length} cek rencana khatam gagal`);
  process.exit(1);
}
console.log(`${checks.length}/${checks.length} cek rencana khatam lolos`);
