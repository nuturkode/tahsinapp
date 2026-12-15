import fs from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const sandbox = {
  console,
  today: '2026-12-16',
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
  asBool_(value) {
    return value === true || String(value).toUpperCase() === 'TRUE';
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

let nextId = 1;
function log(userId, date, pages) {
  return {
    log_id: 'l' + nextId++,
    user_id: userId,
    date: date,
    surah: 'Al-Fatihah',
    ayah_from: 1,
    ayah_to: 7,
    pages: pages,
    mode: 'tilawah',
    note: '',
    updated_at: ''
  };
}

function fresh(profilePatch = {}, logs = []) {
  const base = sandbox.defaultProfile_({ id: 'u1', nama: 'Uji' });
  Object.assign(base, profilePatch);
  sandbox.tables = {
    Profiles: [base],
    QuranLog: logs
  };
  return base;
}

const user = { id: 'u1' };

// Awal minggu selalu Senin.
check('awal minggu: Senin tetap', sandbox.quranWeekStart_('2026-12-14') === '2026-12-14');
check('awal minggu: Rabu mundur ke Senin', sandbox.quranWeekStart_('2026-12-16') === '2026-12-14');
check('awal minggu: Minggu masuk minggu yang sama', sandbox.quranWeekStart_('2026-12-20') === '2026-12-14');
check('awal minggu: Senin berikutnya pekan baru', sandbox.quranWeekStart_('2026-12-21') === '2026-12-21');
check('awal minggu: lintas tahun (Jumat 1 Jan 2027)', sandbox.quranWeekStart_('2027-01-01') === '2026-12-28');

// Halaman mingguan: Senin–Minggu, hanya milik pengguna.
fresh({}, [
  log('u1', '2026-12-13', 3),
  log('u1', '2026-12-14', 4),
  log('u1', '2026-12-16', 6),
  log('u1', '2026-12-20', 5),
  log('u1', '2026-12-21', 7),
  log('u2', '2026-12-15', 9)
]);
const week = sandbox.quranWeek_(user, '2026-12-16');
check('mingguan: rentang Senin–Minggu', week.from === '2026-12-14' && week.to === '2026-12-20');
check('mingguan: jumlah halaman 15', week.pages === 15);
const weekMinggu = sandbox.quranWeek_(user, '2026-12-20');
check('mingguan: acuan hari Minggu tetap 15', weekMinggu.from === '2026-12-14' && weekMinggu.pages === 15);
const weekSenin = sandbox.quranWeek_(user, '2026-12-21');
check('mingguan: pekan berikutnya 7 halaman', weekSenin.from === '2026-12-21' && weekSenin.pages === 7);

// Capaian per minggu dalam rentang laporan (Desember 2026).
fresh({}, [
  log('u1', '2026-11-30', 5), // Senin pekan pertama, di luar rentang laporan
  log('u1', '2026-12-01', 9), // pekan 30 Nov–6 Des: 9 (tidak capai)
  log('u1', '2026-12-08', 5),
  log('u1', '2026-12-13', 4), // pekan 7–13 Des: 9 (tidak capai)
  log('u1', '2026-12-14', 1),
  log('u1', '2026-12-20', 9), // pekan 14–20 Des: 10 (capai, pas di batas)
  log('u1', '2026-12-22', 20), // pekan 21–27 Des: 20 (capai)
  log('u1', '2026-12-28', 0), // pekan 28 Des–3 Jan: 0
  log('u1', '2027-01-02', 50), // Sabtu pekan yang sama, di luar rentang laporan
  log('u2', '2026-12-02', 50) // pengguna lain tidak dihitung
]);
const dec = sandbox.quranWeeklySummary_(user, '2026-12-01', '2026-12-31', 10);
check('laporan: target 10 tersimpan', dec.target === 10);
check('laporan: 5 pekan tersentuh', dec.weeks === 5);
check('laporan: 2 pekan mencapai target', dec.weeksAchieved === 2);

// Bulan penuh tanpa target => nol tanpa dihitung.
const noTarget = sandbox.quranWeeklySummary_(user, '2026-12-01', '2026-12-31', 0);
check('tanpa target: weeks & achieved 0', noTarget.target === 0 && noTarget.weeks === 0 && noTarget.weeksAchieved === 0);

// Clamp target 0–420 pada perhitungan dan profil.
const clampHigh = sandbox.quranWeeklySummary_(user, '2026-12-01', '2026-12-31', 999);
check('clamp hitung: target 999 menjadi 420', clampHigh.target === 420 && clampHigh.weeks === 5 && clampHigh.weeksAchieved === 0);
const clampLow = sandbox.quranWeeklySummary_(user, '2026-12-01', '2026-12-31', -10);
check('clamp hitung: target negatif menjadi 0', clampLow.target === 0 && clampLow.weeks === 0 && clampLow.weeksAchieved === 0);
const clampFrac = sandbox.quranWeeklySummary_(user, '2026-12-01', '2026-12-31', 10.4);
check('pembulatan hitung: 10.4 menjadi 10', clampFrac.target === 10);

fresh({}, []);
sandbox.today = '2026-12-16';
let saved = sandbox.saveProfile_(user, { quranWeeklyTarget: 500 });
check('simpan: target 500 di-clamp ke 420', Number(saved.quran_weekly_target) === 420);
saved = sandbox.saveProfile_(user, { quranWeeklyTarget: -5 });
check('simpan: target negatif di-clamp ke 0', Number(saved.quran_weekly_target) === 0);
saved = sandbox.saveProfile_(user, { quranWeeklyTarget: 21.6 });
check('simpan: target 21.6 dibulatkan ke 22', Number(saved.quran_weekly_target) === 22);
saved = sandbox.saveProfile_(user, { quranWeeklyTarget: '28' });
check('simpan: string "28" tersimpan 28', Number(saved.quran_weekly_target) === 28);
check('DTO: quranWeeklyTarget 28', sandbox.profileDto_(saved).quranWeeklyTarget === 28);
check('DTO: nilai 500 di-clamp ke 420', sandbox.profileDto_({ quran_weekly_target: 500 }).quranWeeklyTarget === 420);
check('DTO: nilai -3 di-clamp ke 0', sandbox.profileDto_({ quran_weekly_target: -3 }).quranWeeklyTarget === 0);

// Ringkasan quran menyertakan minggu berjalan.
fresh({ target_tilawah: 4 }, [
  log('u1', '2026-12-10', 2),
  log('u1', '2026-12-14', 4),
  log('u1', '2026-12-16', 6)
]);
sandbox.today = '2026-12-16';
const summary = sandbox.quranSummary_(user, sandbox.tables.Profiles[0]);
check('ringkasan: total halaman 12', summary.totalPages === 12);
check('ringkasan: halaman hari ini 6', summary.todayPages === 6);
check('ringkasan: week Senin–Minggu 10 halaman', summary.week && summary.week.from === '2026-12-14' && summary.week.to === '2026-12-20' && summary.week.pages === 10);
check('ringkasan: khatam null tanpa target', summary.khatam === null);

for (const [name, ok] of checks) console.log((ok ? '✓' : '✗') + ' ' + name);
const failed = checks.filter(([, ok]) => !ok);
if (failed.length) {
  console.error(`${failed.length}/${checks.length} cek target tilawah mingguan gagal`);
  process.exit(1);
}
console.log(`${checks.length}/${checks.length} cek target tilawah mingguan lolos`);
