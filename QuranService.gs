/** Al-Qur'an (EQuran.id), catatan tilawah, dan posisi baca terakhir. */

var QURAN_API = 'https://equran.id/api/v2';
var QURAN_QARI_KEY = '05';

function pickQuranAudio_(map) {
  if (!map || typeof map !== 'object') return '';
  if (map[QURAN_QARI_KEY]) return String(map[QURAN_QARI_KEY]);
  var keys = Object.keys(map);
  return keys.length ? String(map[keys[0]] || '') : '';
}

function surahs_() {
  var cached = cacheGet_('surahs:v3');
  if (cached) return cached;

  var list = [];
  try {
    var res = UrlFetchApp.fetch(QURAN_API + '/surat', {
      muteHttpExceptions: true,
      headers: { Accept: 'application/json' }
    });
    var body = JSON.parse(res.getContentText());
    if (body && body.data) {
      list = body.data.map(function (s) {
        return {
          nomor: Number(s.nomor),
          nama: String(s.namaLatin || s.nama || ''),
          arti: String(s.arti || ''),
          jumlahAyat: Number(s.jumlahAyat) || 0,
          tempatTurun: String(s.tempatTurun || '')
        };
      });
    }
  } catch (err) {
    list = [];
  }

  if (list.length) cachePut_('surahs:v3', list, 21600);
  return list;
}

/* Cache satu surat dipecah beberapa kunci agar tiap nilai di bawah batas
 * CacheService (100 KB); surat panjang seperti Al-Baqarah tidak muat satu kunci. */
function surahCacheGet_(nomor) {
  try {
    var meta = cacheGet_('surah:v3:' + nomor + ':meta');
    if (!meta || !meta.parts) return null;
    var cache = CacheService.getScriptCache();
    var text = '';
    for (var i = 0; i < meta.parts; i++) {
      var part = cache.get('surah:v3:' + nomor + ':p' + i);
      if (!part) return null;
      text += part;
    }
    return JSON.parse(text);
  } catch (err) {
    return null;
  }
}

function surahCachePut_(nomor, data) {
  try {
    var json = JSON.stringify(data);
    var size = 25000;
    var parts = Math.ceil(json.length / size);
    if (parts > 30) return;
    var cache = CacheService.getScriptCache();
    for (var i = 0; i < parts; i++) {
      cache.put('surah:v3:' + nomor + ':p' + i, json.slice(i * size, (i + 1) * size), 21600);
    }
    cachePut_('surah:v3:' + nomor + ':meta', { parts: parts }, 21600);
  } catch (err) {
    // cache penuh/diblokir: surat tetap dikembalikan tanpa cache
  }
}

function surahDetail_(nomor) {
  var no = Number(nomor);
  if (!(no >= 1 && no <= 114) || Math.floor(no) !== no) {
    throw userError_('BAD_SURAH', 'Nomor surat tidak valid.');
  }

  var cached = surahCacheGet_(no);
  if (cached) return cached;

  var data = null;
  try {
    var res = UrlFetchApp.fetch(QURAN_API + '/surat/' + no, {
      muteHttpExceptions: true,
      headers: { Accept: 'application/json' }
    });
    var body = JSON.parse(res.getContentText());
    if (body && body.data) data = body.data;
  } catch (err) {
    data = null;
  }
  if (!data) throw userError_('QURAN_UNAVAILABLE', 'Data surat belum bisa dimuat. Coba lagi sebentar.');

  var out = {
    nomor: Number(data.nomor) || no,
    nama: String(data.namaLatin || ''),
    arti: String(data.arti || ''),
    jumlahAyat: Number(data.jumlahAyat) || 0,
    tempatTurun: String(data.tempatTurun || ''),
    ayat: []
  };
  var list = data.ayat || [];
  for (var i = 0; i < list.length; i++) {
    var a = list[i];
    out.ayat.push({
      nomor: Number(a.nomorAyat) || i + 1,
      arab: String(a.teksArab || ''),
      arti: String(a.teksIndonesia || ''),
      audio: pickQuranAudio_(a.audio)
    });
  }
  if (!out.jumlahAyat) out.jumlahAyat = out.ayat.length;
  surahCachePut_(no, out);
  return out;
}

function saveQuranRead_(user, payload) {
  var surah = Number(payload && payload.surah);
  if (!(surah >= 1 && surah <= 114) || Math.floor(surah) !== surah) {
    throw userError_('BAD_SURAH', 'Nomor surat tidak valid.');
  }
  var ayah = Math.round(clamp_(payload && payload.ayah, 1, 300, 1));
  getProfile_(user);
  withLock_(function () {
    updateRow_('Profiles', 'user_id', user.id, {
      last_surah: surah,
      last_ayah: ayah,
      last_read_at: nowIso_()
    });
  });
  return { lastRead: lastReadDto_(getProfile_(user)) };
}

function quranLogs_(user) {
  var logs = [];
  readTable_('QuranLog').forEach(function (row) {
    if (String(row.user_id) !== user.id) return;
    logs.push({
      date: String(row.date),
      surah: String(row.surah),
      ayahFrom: Number(row.ayah_from) || 0,
      ayahTo: Number(row.ayah_to) || 0,
      pages: Number(row.pages) || 0,
      mode: String(row.mode || 'tilawah')
    });
  });
  logs.sort(function (a, b) {
    return a.date < b.date ? 1 : -1;
  });
  return logs.slice(0, 12);
}

function quranTotalPages_(userId) {
  var total = 0;
  readTable_('QuranLog').forEach(function (row) {
    if (String(row.user_id) !== userId) return;
    total += Number(row.pages) || 0;
  });
  return total;
}

function khatamPlan_(profile, totalPages) {
  var target = String((profile && profile.khatam_target) || '');
  if (!isValidISODate_(target)) return null;
  var today = todayISO_();
  var start = String((profile && profile.khatam_start) || '') || today;
  if (!isValidISODate_(start)) start = today;
  var base = Math.max(0, Math.min(604, Math.round(Number(profile && profile.khatam_base_pages) || 0)));
  var read = Math.max(0, Number(totalPages) || 0);
  var diff = function (from, to) {
    return Math.round((parseISO_(to).getTime() - parseISO_(from).getTime()) / 86400000);
  };
  var totalDays = Math.max(1, diff(start, target) + 1);
  var elapsed = Math.max(0, Math.min(totalDays, diff(start, today) + 1));
  var expected = Math.min(604, base + Math.ceil(((604 - base) * elapsed) / totalDays));
  var remaining = Math.max(0, 604 - read);
  var rawLeft = diff(today, target) + 1;
  var daysLeft = Math.max(0, rawLeft);
  var dailyPages = remaining === 0 ? 0 : daysLeft > 0 ? Math.ceil(remaining / daysLeft) : remaining;
  var behind = Math.max(0, expected - read);
  var ahead = Math.max(0, read - expected);
  var status = 'sesuai';
  if (remaining === 0) status = 'selesai';
  else if (rawLeft <= 0) status = 'terlambat';
  else if (behind > 0) status = 'tertinggal';
  else if (ahead > 0) status = 'didepan';
  return {
    targetDate: target,
    daysLeft: daysLeft,
    remaining: remaining,
    dailyPages: dailyPages,
    behind: behind,
    ahead: ahead,
    status: status
  };
}

function quranWeekStart_(iso) {
  var weekday = parseISO_(iso).getDay();
  return addDaysISO_(iso, -((weekday + 6) % 7));
}

function quranWeek_(user, date) {
  var from = quranWeekStart_(date || todayISO_());
  var to = addDaysISO_(from, 6);
  var pages = 0;
  readTable_('QuranLog').forEach(function (row) {
    if (String(row.user_id) !== user.id) return;
    var d = String(row.date);
    if (d < from || d > to) return;
    pages += Number(row.pages) || 0;
  });
  return { from: from, to: to, pages: pages };
}

function quranWeeklySummary_(user, from, to, target) {
  var weeklyTarget = Math.max(0, Math.min(420, Math.round(Number(target) || 0)));
  var summary = { target: weeklyTarget, weeks: 0, weeksAchieved: 0 };
  if (!weeklyTarget) return summary;
  var pagesByDate = {};
  readTable_('QuranLog').forEach(function (row) {
    if (String(row.user_id) !== user.id) return;
    var d = String(row.date);
    pagesByDate[d] = (pagesByDate[d] || 0) + (Number(row.pages) || 0);
  });
  var buckets = {};
  for (var day = from; day <= to; day = addDaysISO_(day, 1)) {
    var key = quranWeekStart_(day);
    if (buckets[key] === undefined) buckets[key] = 0;
    if (pagesByDate[day]) buckets[key] += pagesByDate[day];
  }
  Object.keys(buckets).forEach(function (key) {
    summary.weeks++;
    if (buckets[key] >= weeklyTarget) summary.weeksAchieved++;
  });
  return summary;
}

function quranSummary_(user, profile) {
  var today = todayISO_();
  var todayPages = 0;
  var totalPages = 0;
  var last = null;

  readTable_('QuranLog').forEach(function (row) {
    if (String(row.user_id) !== user.id) return;
    var pages = Number(row.pages) || 0;
    totalPages += pages;
    if (String(row.date) === today) todayPages += pages;
    last = { date: String(row.date), surah: String(row.surah), pages: pages };
  });

  return {
    todayPages: todayPages,
    target: Number(profile.target_tilawah) || 4,
    totalPages: totalPages,
    khatamPct: Math.min(100, Math.round((totalPages / 604) * 100)),
    khatam: khatamPlan_(profile, totalPages),
    week: quranWeek_(user, today),
    lastLog: last
  };
}

function dhikrSummary_(user, profile) {
  var today = todayISO_();
  var count = 0;
  readTable_('DhikrLog').forEach(function (row) {
    if (String(row.user_id) !== user.id) return;
    if (String(row.date) !== today) return;
    count += Number(row.count) || 0;
  });
  return { todayCount: count, target: Number(profile.target_dzikir) || 33 };
}
