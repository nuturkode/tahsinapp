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
    return '2026-12-14';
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
  daySchedule_() {
    return null;
  },
  MailApp: {
    sendEmail() {},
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

for (const [name, ok] of checks) console.log((ok ? '✓' : '✗') + ' ' + name);
const failed = checks.filter(([, ok]) => !ok);
if (failed.length) {
  console.error(`${failed.length}/${checks.length} cek pengingat puasa gagal`);
  process.exit(1);
}
console.log(`${checks.length}/${checks.length} cek pengingat puasa lolos`);
