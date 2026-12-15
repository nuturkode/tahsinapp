import fs from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const RealDate = Date;
const now = new RealDate('2026-12-14T04:10:00+07:00').getTime();

class FakeDate extends RealDate {
  constructor(...args) {
    if (args.length === 0) super(now);
    else super(...args);
  }
  static now() {
    return now;
  }
}

const store = { events: [] };
let nextEventId = 1;

function makeEvent(title, start, end, description) {
  return {
    id: nextEventId++,
    title,
    start,
    end,
    description,
    getTitle() {
      return this.title;
    },
    setTitle(value) {
      this.title = String(value);
      return this;
    },
    getDescription() {
      return this.description;
    },
    setDescription(value) {
      this.description = String(value);
      return this;
    },
    deleteEvent() {
      const index = store.events.indexOf(this);
      if (index >= 0) store.events.splice(index, 1);
    },
  };
}

const calendar = {
  getEvents(start, end, opts) {
    return store.events.filter((event) => {
      if (!(event.start < end && event.end > start)) return false;
      if (opts && opts.search) return event.title.includes(opts.search);
      return true;
    });
  },
  createEvent(title, start, end, opts) {
    const event = makeEvent(title, start, end, opts && opts.description ? String(opts.description) : '');
    store.events.push(event);
    return event;
  },
};

const sandbox = {
  console,
  Date: FakeDate,
  today: '2026-12-14',
  mailLog: [],
  tables: {},
  plan: { total: 0, done: 0, remaining: 0, percent: 0 },
  HARAM_FASTING_DAYS: {
    '10-1': 'Idul Fitri',
    '12-10': 'Idul Adha',
    '12-11': 'Hari Tasyrik',
    '12-12': 'Hari Tasyrik',
    '12-13': 'Hari Tasyrik',
  },
  PRAYER_KEYS: ['subuh', 'dzuhur', 'ashar', 'maghrib', 'isya'],
  hijriMap: {
    '2026-12-14': { month: 7, day: 11 },
    '2026-12-15': { month: 7, day: 13 },
    '2026-12-16': { month: 7, day: 16 },
    '2026-12-17': { month: 7, day: 16 },
    '2026-12-18': { month: 7, day: 17 },
    '2026-12-19': { month: 7, day: 18 },
    '2026-12-20': { month: 7, day: 19 },
    '2026-12-21': { month: 7, day: 20 },
  },
  todayISO_() {
    return sandbox.today;
  },
  readTable_(name) {
    return sandbox.tables[name] || [];
  },
  hijriFromISO_(iso) {
    return sandbox.hijriMap[iso] || { month: 7, day: 20 };
  },
  parseISO_(iso) {
    const parts = iso.split('-').map(Number);
    return new FakeDate(parts[0], parts[1] - 1, parts[2], 12, 0, 0);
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
  ramadhanQadha_() {
    return sandbox.plan;
  },
  daySchedule_(cityId) {
    if (cityId === 'boom') throw new Error('boom');
    return null;
  },
  MailApp: {
    sendEmail(to, subject, body) {
      sandbox.mailLog.push({ to: to, subject: subject, body: body });
    },
  },
  CalendarApp: {
    newReminder() {
      return {
        setMethod() {
          return this;
        },
        setMinutesBefore() {
          return this;
        },
      };
    },
    getCalendarsByName() {
      return [calendar];
    },
    createCalendar() {
      return calendar;
    },
  },
};

const notifyPath = fileURLToPath(new URL('../Notify.gs', import.meta.url));
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(notifyPath, 'utf8'), sandbox);

const checks = [];
const check = (name, ok) => checks.push([name, Boolean(ok)]);
const row = { user_id: 'u1', nama: 'Uji', hijri_adj: 0 };
const fastingEvents = () =>
  store.events.filter((event) => event.getDescription().indexOf('IbadahKu · pengingat puasa.') === 0);
const eventsForDate = (iso) =>
  fastingEvents().filter((event) => event.getDescription().endsWith(' · ' + iso));
const eventForDate = (iso) => eventsForDate(iso)[0];

// Mulai tanpa qadha: 15 Des Ayyamul Bidh, 17 & 21 Des Senin/Kamis.
sandbox.plan = { total: 0, done: 0, remaining: 0, percent: 0 };
sandbox.syncCalendar_(row);
check('awal: 3 event pengingat', fastingEvents().length === 3);
check('awal: 17 Des Senin/Kamis', eventForDate('2026-12-17')?.title === 'Besok: Puasa Senin/Kamis');
check('awal: 21 Des Senin/Kamis', eventForDate('2026-12-21')?.title === 'Besok: Puasa Senin/Kamis');

// Aktifkan qadha: judul event Senin/Kamis berubah menjadi qadha tanpa duplikat.
sandbox.plan = { total: 7, done: 0, remaining: 7, percent: 0 };
sandbox.syncCalendar_(row);
check('qadha aktif: tetap 3 event', fastingEvents().length === 3);
check('qadha aktif: 17 Des jadi qadha', eventForDate('2026-12-17')?.title === 'Besok: Puasa qadha Ramadhan');
check('qadha aktif: 21 Des jadi qadha', eventForDate('2026-12-21')?.title === 'Besok: Puasa qadha Ramadhan');
check(
  'qadha aktif: tidak ada judul lama',
  !fastingEvents().some((event) => event.title === 'Besok: Puasa Senin/Kamis')
);
check(
  'qadha aktif: deskripsi sisa & jadwal qadha',
  /Sisa qadha Ramadhan: 7 dari 7 hari\./.test(eventForDate('2026-12-17')?.description || '') &&
    /Jadwal qadha: Senin & Kamis\./.test(eventForDate('2026-12-17')?.description || '')
);

// Nonaktifkan qadha: judul kembali Senin/Kamis tanpa meninggalkan event qadha.
sandbox.plan = { total: 0, done: 0, remaining: 0, percent: 0 };
sandbox.syncCalendar_(row);
check('qadha nonaktif: tetap 3 event', fastingEvents().length === 3);
check('qadha nonaktif: 17 Des kembali Senin/Kamis', eventForDate('2026-12-17')?.title === 'Besok: Puasa Senin/Kamis');
check('qadha nonaktif: 21 Des kembali Senin/Kamis', eventForDate('2026-12-21')?.title === 'Besok: Puasa Senin/Kamis');
check(
  'qadha nonaktif: tidak ada judul qadha',
  !fastingEvents().some((event) => event.title.indexOf('qadha') >= 0)
);

// Duplikat lama di slot yang sama harus dibersihkan.
const evening = sandbox.parseISO_('2026-12-20');
evening.setHours(20, 0, 0, 0);
calendar.createEvent('Besok: Puasa qadha Ramadhan', evening, new FakeDate(evening.getTime() + 15 * 60000), {
  description: 'IbadahKu · pengingat puasa. · 2026-12-21',
});
sandbox.syncCalendar_(row);
check('duplikat: 21 Des tinggal 1 event', eventsForDate('2026-12-21').length === 1);
check('duplikat: judul benar', eventsForDate('2026-12-21')[0]?.title === 'Besok: Puasa Senin/Kamis');

// Email pengingat puasa hari ini.
sandbox.today = '2026-12-14';
sandbox.plan = { total: 0, done: 0, remaining: 0, percent: 0 };
sandbox.mailLog.length = 0;
const emailRow = { user_id: 'u1', nama: 'Uji', hijri_adj: 0, notif_channel: 'email' };
check('email: terkirim saat hari anjuran', sandbox.sendFastingEmail_(emailRow, 'uji@example.com') === true);
check('email: satu email terkirim', sandbox.mailLog.length === 1);
const mail = sandbox.mailLog[0] || {};
check('email: penerima benar', mail.to === 'uji@example.com');
check('email: subjek benar', mail.subject === 'Pengingat puasa hari ini — IbadahKu');
check(
  'email: isi memuat sapaan, tanggal, anjuran & ajakan catat',
  /^Assalamualaikum Uji,/.test(mail.body || '') &&
    /2026-12-14/.test(mail.body || '') &&
    /• Puasa Senin\/Kamis/.test(mail.body || '') &&
    /Catat puasa Anda di IbadahKu setelah berbuka\./.test(mail.body || '')
);

sandbox.plan = { total: 7, done: 0, remaining: 7, percent: 0 };
sandbox.mailLog.length = 0;
check('email qadha: terkirim', sandbox.sendFastingEmail_({ ...emailRow, nama: 'Aqila' }, 'q@example.com') === true);
const qmail = sandbox.mailLog[0] || {};
check(
  'email qadha: memuat judul qadha, sisa & sunnah bertepatan',
  /^Assalamualaikum Aqila,/.test(qmail.body || '') &&
    /• Puasa qadha Ramadhan/.test(qmail.body || '') &&
    /Sisa qadha Ramadhan: 7 dari 7 hari\./.test(qmail.body || '') &&
    /Bertepatan: Puasa Senin\/Kamis\./.test(qmail.body || '')
);

sandbox.plan = { total: 0, done: 0, remaining: 0, percent: 0 };
sandbox.mailLog.length = 0;
check('email: alamat kosong dilewati', sandbox.sendFastingEmail_(emailRow, '') === false);
check('email: alamat kosong tidak mengirim', sandbox.mailLog.length === 0);
sandbox.today = '2026-12-16';
check('email: hari tanpa anjuran dilewati', sandbox.sendFastingEmail_(emailRow, 'uji@example.com') === false);
check('email: hari tanpa anjuran tidak mengirim', sandbox.mailLog.length === 0);

const saved1512 = sandbox.hijriMap['2026-12-15'];
sandbox.hijriMap['2026-12-15'] = { month: 9, day: 13 };
sandbox.today = '2026-12-15';
check('email: bulan Ramadhan dilewati', sandbox.sendFastingEmail_(emailRow, 'uji@example.com') === false);
sandbox.hijriMap['2026-12-15'] = { month: 12, day: 10 };
check('email: hari terlarang dilewati', sandbox.sendFastingEmail_(emailRow, 'uji@example.com') === false);
check('email: kasus dilewati tidak mengirim', sandbox.mailLog.length === 0);
sandbox.hijriMap['2026-12-15'] = saved1512;

// Routing channel di dailyCalendarJob_.
sandbox.today = '2026-12-14';
sandbox.plan = { total: 0, done: 0, remaining: 0, percent: 0 };

store.events.length = 0;
sandbox.mailLog.length = 0;
sandbox.tables = {
  Profiles: [{ user_id: 'ucal', nama: 'Kalender', notif_channel: 'calendar', hijri_adj: 0 }],
  Users: [{ user_id: 'ucal', email: 'cal@example.com' }],
};
sandbox.dailyCalendarJob_();
check('routing calendar: membuat event pengingat', fastingEvents().length === 3);
check('routing calendar: tidak mengirim email', sandbox.mailLog.length === 0);

store.events.length = 0;
sandbox.mailLog.length = 0;
sandbox.tables = {
  Profiles: [{ user_id: 'uemail', nama: 'Email', notif_channel: 'email', hijri_adj: 0 }],
  Users: [{ user_id: 'uemail', email: 'mail@example.com' }],
};
sandbox.dailyCalendarJob_();
check(
  'routing email: mengirim 1 email ke pemilik profil',
  sandbox.mailLog.length === 1 && sandbox.mailLog[0].to === 'mail@example.com'
);
check('routing email: tidak membuat event kalender', store.events.length === 0);

store.events.length = 0;
sandbox.mailLog.length = 0;
sandbox.tables = {
  Profiles: [{ user_id: 'unone', nama: 'Senyap', notif_channel: 'none', hijri_adj: 0 }],
  Users: [{ user_id: 'unone', email: 'none@example.com' }],
};
sandbox.dailyCalendarJob_();
check(
  'routing none: tanpa event & tanpa email',
  store.events.length === 0 && sandbox.mailLog.length === 0
);

store.events.length = 0;
sandbox.mailLog.length = 0;
sandbox.tables = {
  Profiles: [{ user_id: 'udef', nama: 'Bawaan', hijri_adj: 0 }],
  Users: [{ user_id: 'udef', email: 'def@example.com' }],
};
sandbox.dailyCalendarJob_();
check(
  'routing bawaan: channel kosong memakai kalender',
  fastingEvents().length === 3 && sandbox.mailLog.length === 0
);

store.events.length = 0;
sandbox.mailLog.length = 0;
sandbox.tables = {
  Profiles: [
    { user_id: 'uboom', nama: 'Gagal', notif_channel: 'calendar', city_id: 'boom', hijri_adj: 0 },
    { user_id: 'uemail', nama: 'Email', notif_channel: 'email', hijri_adj: 0 },
  ],
  Users: [
    { user_id: 'uboom', email: 'boom@example.com' },
    { user_id: 'uemail', email: 'mail@example.com' },
  ],
};
sandbox.dailyCalendarJob_();
check(
  'isolasi: pengguna gagal tidak menghentikan email pengguna lain',
  sandbox.mailLog.length === 1 && sandbox.mailLog[0].to === 'mail@example.com'
);

for (const [name, ok] of checks) console.log((ok ? '✓' : '✗') + ' ' + name);
const failed = checks.filter(([, ok]) => !ok);
if (failed.length) {
  console.error(`${failed.length}/${checks.length} cek pengingat puasa & email gagal`);
  process.exit(1);
}
console.log(`${checks.length}/${checks.length} cek pengingat puasa & email lolos`);
