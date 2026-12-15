/**
 * Smoke test DOM tanpa browser:
 * - memuat Vue global build + dist/app.js di happy-dom
 * - membuka setiap route dan memastikan view ter-render tanpa error
 * Jalankan: npm run smoke (butuh `npm run build` lebih dulu)
 */
import { Window } from 'happy-dom';
import { readFileSync } from 'node:fs';

const win = new Window({ url: 'http://localhost:3000/' });
const doc = win.document;

const setGlobal = (key, value) => {
  try {
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  } catch (err) {
    try {
      globalThis[key] = value;
    } catch (err2) {
      /* global bawaan Node yang read-only: abaikan */
    }
  }
};

setGlobal('window', win);
setGlobal('document', doc);
setGlobal('navigator', win.navigator);
setGlobal('localStorage', win.localStorage);
setGlobal('location', win.location);
setGlobal('HTMLElement', win.HTMLElement);
setGlobal('Element', win.Element);
setGlobal('Node', win.Node);

/* Vue butuh constructor DOM lain saat membuat elemen/atribut. */
[
  'SVGElement',
  'SVGSVGElement',
  'Text',
  'Comment',
  'DocumentFragment',
  'Document',
  'HTMLDocument',
  'Window',
  'ShadowRoot',
  'HTMLInputElement',
  'HTMLSelectElement',
  'HTMLTextAreaElement',
  'HTMLTemplateElement',
  'HTMLButtonElement',
  'HTMLDivElement',
  'HTMLAnchorElement',
  'HTMLCanvasElement',
  'HTMLImageElement',
  'HTMLFormElement',
  'HTMLScriptElement',
  'HTMLStyleElement',
  'HTMLIFrameElement',
  'HTMLSlotElement',
  'Image',
  'Event',
  'CustomEvent',
  'MouseEvent',
  'KeyboardEvent',
  'FocusEvent',
  'InputEvent',
  'NodeList',
  'DOMTokenList',
  'CSSStyleDeclaration',
  'MutationObserver',
  'ResizeObserver',
  'DOMRect',
  'NamedNodeMap',
  'Attr',
  'Range'
].forEach((key) => {
  if (win[key]) setGlobal(key, win[key]);
});

setGlobal('matchMedia', win.matchMedia ? win.matchMedia.bind(win) : () => ({ matches: false, addEventListener() {} }));
setGlobal('getComputedStyle', win.getComputedStyle.bind(win));
setGlobal('requestAnimationFrame', (cb) => setTimeout(() => cb(Date.now()), 0));

/* stub library eksternal yang hanya butuh DOM asli */
const swalCalls = [];
let swalConfirm = false;
win.Swal = {
  fire: async (opts) => {
    swalCalls.push(opts || {});
    return { isConfirmed: swalConfirm };
  }
};
win.flatpickr = () => ({ destroy() {}, setDate() {} });
win.ApexCharts = class {
  constructor(el, options) {
    this.el = el;
    this.options = options;
    this.destroyed = false;
  }
  render() {
    this.el.innerHTML = '<svg data-chart="' + this.options.chart.type + '"></svg>';
    this.el.__chartOptions = this.options;
    return Promise.resolve();
  }
  destroy() {
    this.destroyed = true;
  }
};

const errors = [];
win.addEventListener('error', (e) => errors.push('window.error: ' + (e.message || e)));
process.on('unhandledRejection', (e) => errors.push('unhandledRejection: ' + ((e && e.message) || e)));

doc.body.innerHTML = '<div id="boot"></div><div id="app"></div>';

/* Data surat tiruan untuk mode demo (pembaca memanggil EQuran.id lewat fetch). */
win.fetch = async (url) => {
  const m = String(url).match(/surat\/(\d+)/);
  const nomor = m ? Number(m[1]) : 1;
  return {
    ok: true,
    json: async () => ({
      code: 200,
      data: {
        nomor,
        nama: 'الفاتحة',
        namaLatin: 'Al-Fatihah',
        jumlahAyat: 7,
        tempatTurun: 'Mekah',
        arti: 'Pembukaan',
        audioFull: { '05': 'https://cdn.equran.id/audio-full/demo/001.mp3' },
        ayat: [
          {
            nomorAyat: 1,
            teksArab: 'بِسْمِ اللّٰهِ الرَّحْمٰنِ الرَّحِيْمِ',
            teksIndonesia: 'Dengan nama Allah Yang Maha Pengasih lagi Maha Penyayang.',
            audio: { '05': 'https://cdn.equran.id/audio-partial/demo/001001.mp3' }
          }
        ]
      }
    })
  };
};

/* Kunci jam smoke ke Selasa, 15 Desember 2026 pukul 10.00 waktu lokal.
 * Tanggal ini bukan hari yang dilarang berpuasa (Idul Fitri, Idul Adha, Tasyrik),
 * sehingga alur catat puasa tidak bergantung pada tanggal saat tes dijalankan.
 * Validasi aplikasi tetap memakai aturan sebenarnya. */
let fixedNow = new Date(2026, 11, 15, 10, 0, 0).getTime();
const RealDate = Date;
class FixedDate extends RealDate {
  constructor(...args) {
    if (args.length === 0) super(fixedNow);
    else super(...args);
  }
  static now() {
    return fixedNow;
  }
}
setGlobal('Date', FixedDate);
try {
  Object.defineProperty(win, 'Date', { value: FixedDate, configurable: true, writable: true });
} catch (err) {
  /* window.Date tidak dapat ditimpa: global Date sudah cukup */
}

/* dist/app.js sudah memuat Vue dan template terkompilasi sendiri (tanpa window.Vue). */
const appSource = readFileSync('dist/app.js', 'utf8');
new Function(appSource)();

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
await wait(900);

const app = doc.getElementById('app');
const text = () => (app.textContent || '').replace(/\s+/g, ' ').trim();

const checks = [];
checks.push(['mount', !!app && app.children.length > 0]);
checks.push(['greeting', /Assalamualaikum/i.test(text())]);
checks.push(['jadwal', /\d{2}:\d{2}/.test(text())]);
checks.push(['puasa-beranda', /puasa hari ini\s*(?:belum dicatat|berpuasa|batal puasa)/i.test(text())]);

const routes = [
  ['sholat', ['Jadwal sholat', 'Sholat sunnah', 'Qadha']],
  ['quran', ['Progres tilawah', 'Hafalan']],
  ['dzikir', ['Ketuk lingkaran']],
  ['laporan', ['Laporan amal', 'Laporan bulanan']],
  ['kalender', ['Kalender hijriah', 'Hari besar']],
  ['ramadhan', ['Imsakiyah', 'Ramadhan']],
  ['keluarga', ['Grup keluarga', 'Undang', 'Anggota']],
  ['target', ['Target bersama', 'Misi hafalan', 'Buat target']],
  ['pengaturan', ['Simpan pengaturan', 'Cadangan data', 'Unduh cadangan JSON', 'Impor cadangan JSON']]
];

for (const [route, needles] of routes) {
  win.location.hash = '#/' + route;
  win.dispatchEvent(new win.Event('hashchange'));
  await wait(650);
  const view = text().toLowerCase();
  checks.push([route, needles.every((n) => view.includes(n.toLowerCase()))]);
  if (route === 'laporan') {
    checks.push(['laporan-puasa', /puasa harian\s*\d+\s*hari/i.test(text())]);
    checks.push(['laporan-streak-puasa', /streak puasa\s*0 hari/i.test(text())]);
    checks.push(['charts', app.querySelectorAll('svg[data-chart]').length >= 3]);
    checks.push(['monthly-card', app.querySelectorAll('canvas').length > 0]);
    checks.push(['share-buttons', view.includes('unduh png') && view.includes('salin teks') && view.includes('cetak/pdf')]);
    checks.push(['card-style-controls', view.includes('palet') && view.includes('tampilkan nama') && view.includes('zamrud')]);
    checks.push(['print-block', app.querySelectorAll('.print-report').length === 1]);
  }
  if (route === 'kalender') {
    checks.push(['kalender-grid', app.querySelectorAll('main button').length >= 30]);
    checks.push(['tanggal-tetap', view.includes('selasa, 15 desember 2026')]);
  }
  if (route === 'target') {
    checks.push(['target-checklist', app.querySelectorAll('button[aria-pressed]').length >= 4]);
  }
  if (route === 'quran') {
    const sel = app.querySelector('#q-reader-surah');
    checks.push(['quran-reader', !!sel && sel.querySelectorAll('option:not([disabled])').length === 114 && view.includes('pembaca al-qur')]);
    if (sel) {
      sel.value = '1';
      sel.dispatchEvent(new win.Event('change', { bubbles: true }));
      await wait(800);
      const qt = text();
      checks.push(['quran-surah', qt.includes('Dengan nama Allah') && qt.includes('Putar') && qt.includes('Pembukaan')]);
      checks.push(['quran-lanjut', qt.includes('1. Al-Fatihah · ayat 1')]);
    }
  }
}

/* Alur puasa interaktif di mode demo: catat, cek ringkasan, lalu tandai batal. */
async function goRoute(route, delay = 650) {
  win.location.hash = '#/' + route;
  win.dispatchEvent(new win.Event('hashchange'));
  await wait(delay);
}

function findButton(label) {
  return [...app.querySelectorAll('button')].find(
    (b) => (b.textContent || '').replace(/\s+/g, ' ').trim() === label
  );
}

function clickButton(label) {
  const btn = findButton(label);
  if (!btn) return false;
  btn.click();
  return true;
}

await goRoute('kalender');
const fastingType = app.querySelector('#fasting-type');
const sunnahOption = fastingType && [...fastingType.options].find((o) => o.textContent.trim() === 'Puasa sunnah lain');
if (fastingType && sunnahOption) {
  fastingType.value = sunnahOption.value;
  fastingType.dispatchEvent(new win.Event('change', { bubbles: true }));
}
const clickedPuasa = clickButton('Puasa');
await wait(600);
checks.push([
  'puasa-catat-demo',
  Boolean(sunnahOption) && clickedPuasa && /tersimpan:\s*puasa sunnah lain\s*·\s*berpuasa/i.test(text())
]);

await goRoute('beranda', 500);
const homeFastingButtons = [...app.querySelectorAll('button')]
  .map((b) => (b.textContent || '').replace(/\s+/g, ' ').trim())
  .filter((label) => label === 'Puasa' || label === 'Batal');
checks.push(['puasa-beranda-tombol', homeFastingButtons.includes('Puasa') && homeFastingButtons.includes('Batal')]);
checks.push(['puasa-beranda-berpuasa', /puasa hari ini\s*berpuasa\s*·\s*puasa sunnah lain/i.test(text())]);

await goRoute('laporan', 900);
checks.push([
  'puasa-laporan-1hari',
  /puasa harian\s*1 hari/i.test(text()) && /jenis puasa\s*puasa sunnah lain 1/i.test(text())
]);

await goRoute('beranda', 500);
const clickedHomeBatal = clickButton('Batal');
await wait(600);
checks.push([
  'puasa-beranda-batal',
  clickedHomeBatal && /puasa hari ini\s*batal puasa\s*·\s*puasa sunnah lain/i.test(text())
]);

await goRoute('laporan', 900);
checks.push(['puasa-laporan-batal', /puasa harian\s*0 hari\s*·\s*1 batal/i.test(text())]);
checks.push(['puasa-laporan-streak-batal', /streak puasa\s*0 hari/i.test(text())]);

await goRoute('beranda', 500);
const clickedHomePuasa = clickButton('Puasa');
await wait(600);
checks.push([
  'puasa-beranda-puasa',
  clickedHomePuasa && /puasa hari ini\s*berpuasa\s*·\s*puasa sunnah lain/i.test(text())
]);

await goRoute('laporan', 900);
checks.push([
  'puasa-laporan-pulih',
  /puasa harian\s*1 hari/i.test(text()) && /jenis puasa\s*puasa sunnah lain 1/i.test(text())
]);
checks.push([
  'puasa-laporan-streak-jenis',
  /streak puasa\s*1 hari/i.test(text()) &&
    /rincian per jenis puasa/i.test(text()) &&
    /puasa sunnah lain\s*1\s*hari/i.test(text())
]);

/* Hari terlarang: Idul Fitri 18 Mar 2026, Idul Adha 25 Mei 2026, Tasyrik 26–28 Mei 2026. */
async function shiftCalendar(selector, times) {
  for (let i = 0; i < times; i++) {
    const btn = app.querySelector(selector);
    if (!btn) return false;
    btn.click();
    await wait(260);
  }
  return true;
}

function clickCalendarDay(day) {
  const btn = [...app.querySelectorAll('button')].find((b) => {
    const spans = b.querySelectorAll('span');
    return (
      spans.length >= 3 &&
      spans[0].classList.contains('text-xs') &&
      spans[0].textContent.trim() === String(day)
    );
  });
  if (!btn) return false;
  btn.click();
  return true;
}

async function disabledOnProhibited(dateISO, day, reason) {
  const selected = clickCalendarDay(day);
  await wait(80);
  const noteShown = new RegExp(`dilarang berpuasa pada tanggal ini:\\s*${reason}`, 'i').test(text());
  const puasaBtn = findButton('Puasa');
  const batalBtn = findButton('Batal');
  const puasaDisabled = Boolean(puasaBtn && puasaBtn.disabled);
  const batalEnabled = Boolean(batalBtn && !batalBtn.disabled);
  const beforeCalls = swalCalls.length;
  if (puasaBtn) puasaBtn.click();
  await wait(350);
  const noDialog = swalCalls.length === beforeCalls;
  const db = JSON.parse(win.localStorage.getItem('ibadahku:demo:v1') || '{}');
  const stored = Boolean(db.fastings && Object.prototype.hasOwnProperty.call(db.fastings, dateISO));
  return Boolean(selected && noteShown && puasaDisabled && batalEnabled && noDialog && !stored);
}

/* Puasa qadha: tawarkan pengurangan otomatis sisa qadha puasa. */
const offerCalls = () =>
  swalCalls.filter((call) => /kurangi sisa qadha puasa/i.test(String((call && call.title) || '')));
const demoDb = () => JSON.parse(win.localStorage.getItem('ibadahku:demo:v1') || '{}');
const qadhaPuasa = () => {
  const db = demoDb();
  return Number(db.qadha && db.qadha.puasa) || 0;
};
const qadhaTotal = () =>
  Object.values(demoDb().qadha || {}).reduce((sum, value) => sum + (Number(value) || 0), 0);

async function setFastingType(value) {
  const sel = app.querySelector('#fasting-type');
  const opt = sel && [...sel.options].find((o) => o.value === value);
  if (!sel || !opt) return false;
  sel.value = opt.value;
  sel.dispatchEvent(new win.Event('change', { bubbles: true }));
  await wait(60);
  return true;
}

await goRoute('kalender');
const qadhaStart = qadhaPuasa();
const qadhaTotalStart = qadhaTotal();

/* Kalender: puasa qadha 14 Des dikonfirmasi → sisa qadha puasa berkurang 1. */
clickCalendarDay(14);
await wait(80);
const pickedQadha = await setFastingType('qadha');
const offersBefore = offerCalls().length;
swalConfirm = true;
const clickedQadha = clickButton('Puasa');
await wait(900);
swalConfirm = false;
checks.push([
  'puasa-qadha-tawaran',
  Boolean(pickedQadha && clickedQadha && offerCalls().length === offersBefore + 1) &&
    /tersimpan:\s*qadha\s*·\s*berpuasa/i.test(text())
]);
checks.push([
  'puasa-qadha-kurangi-otomatis',
  qadhaStart > 0 && qadhaPuasa() === qadhaStart - 1
]);

/* Simpan ulang entri qadha yang sama tidak menawarkan pengurangan lagi. */
clickButton('Puasa');
await wait(500);
checks.push([
  'puasa-qadha-tidak-ganda',
  offerCalls().length === offersBefore + 1 && qadhaPuasa() === qadhaStart - 1
]);

/* Kalender: puasa qadha 13 Des → tawaran ditolak → sisa tetap. */
clickCalendarDay(13);
await wait(80);
const pickedQadhaDecline = await setFastingType('qadha');
const offersBeforeDecline = offerCalls().length;
swalConfirm = false;
clickButton('Puasa');
await wait(700);
checks.push([
  'puasa-qadha-tolak',
  pickedQadhaDecline &&
    offerCalls().length === offersBeforeDecline + 1 &&
    qadhaPuasa() === qadhaStart - 1
]);

/* Kalender: puasa sunnah 12 Des tidak menawarkan pengurangan. */
clickCalendarDay(12);
await wait(80);
const pickedSunnah = await setFastingType('sunnah');
const offersBeforeSunnah = offerCalls().length;
clickButton('Puasa');
await wait(700);
checks.push([
  'puasa-sunnah-tanpa-tawaran',
  pickedSunnah &&
    offerCalls().length === offersBeforeSunnah &&
    qadhaPuasa() === qadhaStart - 1 &&
    /tersimpan:\s*puasa sunnah lain\s*·\s*berpuasa/i.test(text())
]);

/* Beranda: tandai qadha hari ini batal di Kalender, lalu Puasa di Beranda → tawaran muncul. */
clickCalendarDay(15);
await wait(80);
await setFastingType('qadha');
const offersBeforeBatal = offerCalls().length;
const clickedQadhaBatal = clickButton('Batal');
await wait(500);
await goRoute('beranda', 500);
const offersBeforeHome = offerCalls().length;
swalConfirm = true;
const clickedHomeQadha = clickButton('Puasa');
await wait(900);
swalConfirm = false;
checks.push([
  'puasa-qadha-beranda',
  Boolean(clickedQadhaBatal && clickedHomeQadha && offersBeforeHome === offersBeforeBatal) &&
    offerCalls().length === offersBeforeHome + 1 &&
    qadhaPuasa() === qadhaStart - 2 &&
    /puasa hari ini\s*berpuasa\s*·\s*qadha/i.test(text())
]);

/* Hari yang sudah dikurangi otomatis tidak ditawari lagi saat Batal → Puasa. */
await goRoute('kalender');
clickCalendarDay(15);
await wait(80);
const offersBeforeToggle = offerCalls().length;
clickButton('Batal');
await wait(500);
clickButton('Puasa');
await wait(700);
checks.push([
  'puasa-qadha-tidak-ditawari-ulang',
  offerCalls().length === offersBeforeToggle && qadhaPuasa() === qadhaStart - 2
]);

/* Halaman Sholat menampilkan sisa qadha puasa yang sudah dikurangi. */
await goRoute('sholat', 650);
checks.push([
  'puasa-qadha-sholat',
  new RegExp(`puasa\\s*${qadhaStart - 2}\\s*−`, 'i').test(text()) &&
    new RegExp(`${qadhaTotalStart - 2} sisa`, 'i').test(text())
]);

/* Laporan bulanan: streak puasa 4 hari (12–15 Des) dan rincian per jenis. */
await goRoute('laporan', 900);
checks.push([
  'puasa-laporan-streak-rincian',
  /puasa harian\s*4 hari/i.test(text()) &&
    /streak puasa\s*4 hari/i.test(text()) &&
    /rincian per jenis puasa/i.test(text()) &&
    /qadha\s*3\s*hari/i.test(text()) &&
    /puasa sunnah lain\s*1\s*hari/i.test(text())
]);

/* Target puasa mingguan: atur di Beranda, progres minggu ini, dan capaian di Laporan. */
await goRoute('beranda', 500);
const targetSelect = app.querySelector('#fasting-target');
const targetAwal = targetSelect ? targetSelect.value : '';
const profilAwal = Number((demoDb().profile || {}).fastingTarget) || 0;
checks.push([
  'target-puasa-beranda-awal',
  Boolean(targetSelect) && targetAwal === '0' && profilAwal === 0 &&
    /target puasa mingguan/i.test(text()) &&
    /pilih target/i.test(text())
]);
if (targetSelect) {
  targetSelect.value = '2';
  targetSelect.dispatchEvent(new win.Event('change', { bubbles: true }));
}
await wait(700);
checks.push([
  'target-puasa-beranda-progres',
  Number((demoDb().profile || {}).fastingTarget) === 2 &&
    /2\s*\/\s*2\s*hari/i.test(text()) &&
    /target tercapai/i.test(text()) &&
    /14 des\s*[–-]\s*20 des/i.test(text())
]);
clickButton('Batal');
await wait(500);
checks.push([
  'target-puasa-progres-batal',
  /1\s*\/\s*2\s*hari/i.test(text()) && /kurang 1 hari/i.test(text())
]);
clickButton('Puasa');
await wait(700);
checks.push([
  'target-puasa-progres-pulih',
  /2\s*\/\s*2\s*hari/i.test(text()) && /target tercapai/i.test(text())
]);

await goRoute('laporan', 900);
checks.push([
  'target-puasa-laporan',
  /target puasa\s*2 hari\/minggu/i.test(text()) &&
    /capaian target\s*2\/3 minggu/i.test(text()) &&
    /target puasa mingguan\s*2 hari\/minggu/i.test(text())
]);

/* Rencana qadha Ramadhan: catat utang, setiap puasa qadha mengurangi sisa otomatis. */
await goRoute('beranda', 500);
const qadhaInput = app.querySelector('#ramadhan-qadha-input');
const qadhaSave = app.querySelector('#ramadhan-qadha-save');
const qadhaAwal = qadhaInput ? qadhaInput.value : '';
checks.push([
  'rencana-qadha-beranda-awal',
  Boolean(qadhaInput && qadhaSave) &&
    qadhaAwal === '0' &&
    /rencana qadha ramadhan/i.test(text()) &&
    /catat utang puasa ramadhan/i.test(text())
]);
if (qadhaInput) {
  qadhaInput.value = '7';
  qadhaInput.dispatchEvent(new win.Event('input', { bubbles: true }));
}
if (qadhaSave) qadhaSave.click();
await wait(800);
const planQadha = () => Number(((demoDb().profile || {}).ramadhanQadhaTotal) || 0);
checks.push([
  'rencana-qadha-simpan',
  planQadha() === 7 &&
    /3\s*\/\s*7\s*hari/i.test(text()) &&
    /sisa 4 hari/i.test(text())
]);

/* Ubah puasa sunnah 12 Des menjadi qadha: sisa rencana berkurang otomatis, tawaran lama dilewati. */
await goRoute('kalender', 650);
clickCalendarDay(12);
await wait(80);
const pickedPlanQadha = await setFastingType('qadha');
const offersBeforePlan = offerCalls().length;
const clickedPlanQadha = clickButton('Puasa');
await wait(800);
checks.push([
  'rencana-qadha-otomatis',
  Boolean(pickedPlanQadha && clickedPlanQadha) &&
    offerCalls().length === offersBeforePlan &&
    qadhaPuasa() === qadhaStart - 2 &&
    String((demoDb().fastings['2026-12-12'] || {}).type) === 'qadha'
]);

await goRoute('beranda', 500);
checks.push([
  'rencana-qadha-progres',
  /4\s*\/\s*7\s*hari/i.test(text()) && /sisa 3 hari/i.test(text())
]);

await goRoute('sholat', 650);
checks.push([
  'rencana-qadha-sholat',
  /puasa\s*3\s*otomatis/i.test(text()) && /24 sisa/i.test(text())
]);

await goRoute('laporan', 900);
checks.push([
  'rencana-qadha-laporan',
  /progres qadha ramadhan/i.test(text()) &&
    /4\/7 hari\s*\(57%\)/i.test(text()) &&
    /qadha ramadhan\s*4\/7 hari\s*·\s*sisa 3 hari/i.test(text())
]);

/* Tren puasa 6–12 bulan: puasa, batal, dan streak per bulan (Des: 12–15 puasa = 4 hari, streak 4). */
const trendEl = app.querySelector('#fasting-trend-chart');
const trendOpts = trendEl && trendEl.__chartOptions;
const trendSeries = (trendOpts && trendOpts.series) || [];
const trendPuasa = (trendSeries.find((s) => s.name === 'Puasa') || {}).data || [];
const trendBatal = (trendSeries.find((s) => s.name === 'Batal') || {}).data || [];
const trendStreak = (trendSeries.find((s) => s.name === 'Streak') || {}).data || [];
const trendCats = (trendOpts && trendOpts.xaxis && trendOpts.xaxis.categories) || [];
checks.push([
  'tren-puasa-6-bulan',
  Boolean(trendEl && trendEl.querySelector('svg[data-chart]')) &&
    trendSeries.length === 3 &&
    trendCats.length === 6 &&
    trendCats[0] === 'Jul' &&
    trendCats[5] === 'Des' &&
    Number(trendPuasa[5]) === 4 &&
    Number(trendBatal[5]) === 0 &&
    Number(trendStreak[5]) === 4 &&
    /tren puasa bulanan/i.test(text()) &&
    /jul\s*[–-]\s*des 2026/i.test(text())
]);
const trendBtn12 = findButton('12 bulan');
if (trendBtn12) trendBtn12.click();
await wait(800);
const trendEl12 = app.querySelector('#fasting-trend-chart');
const trendOpts12 = trendEl12 && trendEl12.__chartOptions;
const series12 = (trendOpts12 && trendOpts12.series) || [];
const cats12 = (trendOpts12 && trendOpts12.xaxis && trendOpts12.xaxis.categories) || [];
const puasa12 = (series12.find((s) => s.name === 'Puasa') || {}).data || [];
const streak12 = (series12.find((s) => s.name === 'Streak') || {}).data || [];
checks.push([
  'tren-puasa-12-bulan',
  Boolean(trendBtn12) &&
    cats12.length === 12 &&
    cats12[0] === 'Jan' &&
    cats12[11] === 'Des' &&
    Number(puasa12[11]) === 4 &&
    Number(streak12[11]) === 4 &&
    /jan\s*[–-]\s*des 2026/i.test(text())
]);

await goRoute('kalender');
await shiftCalendar('button[aria-label="Bulan sebelumnya"]', 9);
checks.push(['puasa-terlarang-idul-fitri', await disabledOnProhibited('2026-03-18', 18, 'Idul Fitri')]);

await shiftCalendar('button[aria-label="Bulan berikutnya"]', 2);
checks.push(['puasa-terlarang-idul-adha', await disabledOnProhibited('2026-05-25', 25, 'Idul Adha')]);
let tasyrikDisabled = true;
for (const [day, iso] of [
  [26, '2026-05-26'],
  [27, '2026-05-27'],
  [28, '2026-05-28']
]) {
  tasyrikDisabled = (await disabledOnProhibited(iso, day, 'Hari Tasyrik')) && tasyrikDisabled;
}
checks.push(['puasa-terlarang-tasyrik', tasyrikDisabled]);

/* Beranda pada hari terlarang: Idul Fitri, Rabu 18 Maret 2026 (1 Syawal 1447 H). */
fixedNow = new Date(2026, 2, 18, 10, 0, 0).getTime();
doc.body.innerHTML = '<div id="boot"></div><div id="app"></div>';
win.location.hash = '#/beranda';
new Function(appSource)();
await wait(900);

const homeApp = doc.getElementById('app');
const homeText = () => (homeApp.textContent || '').replace(/\s+/g, ' ').trim();
const homeFind = (label) =>
  [...homeApp.querySelectorAll('button')].find(
    (b) => (b.textContent || '').replace(/\s+/g, ' ').trim() === label
  );
const homePuasaBtn = homeFind('Puasa');
const homeBatalBtn = homeFind('Batal');
checks.push([
  'puasa-beranda-terlarang-idul-fitri',
  Boolean(homePuasaBtn && homePuasaBtn.disabled && homeBatalBtn && !homeBatalBtn.disabled) &&
    /puasa hari ini\s*belum dicatat/i.test(homeText()) &&
    /dilarang berpuasa hari ini:\s*idul fitri/i.test(homeText())
]);

let failed = 0;
for (const [name, ok] of checks) {
  console.log(`${ok ? '✓' : '✗'} ${name}`);
  if (!ok) failed++;
}

if (errors.length) {
  console.error('\nError runtime:');
  errors.forEach((e) => console.error(' - ' + e));
}

console.log(`\n${checks.length - failed}/${checks.length} cek lolos · ${errors.length} error runtime`);
process.exit(failed === 0 && errors.length === 0 ? 0 : 1);
