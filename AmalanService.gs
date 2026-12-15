/**
 * Amalan pendukung (Fase 2): sholat sunnah, qadha, hafalan/murojaah,
 * dan kalender hijriah (hari besar + anjuran puasa sunnah).
 */

var SUNNAH_TYPES = [
  { key: 'rawatib', label: 'Rawatib', target: 12, note: '12 rakaat mengiringi fardhu' },
  { key: 'dhuha', label: 'Dhuha', target: 2, note: '2–12 rakaat, waktu naik matahari' },
  { key: 'tahajud', label: 'Tahajud', target: 2, note: 'sepertiga malam terakhir' },
  { key: 'witir', label: 'Witir', target: 3, note: 'penutup sholat malam' }
];

var QADHA_KINDS = [
  { key: 'subuh', label: 'Subuh' },
  { key: 'dzuhur', label: 'Dzuhur' },
  { key: 'ashar', label: 'Ashar' },
  { key: 'maghrib', label: 'Maghrib' },
  { key: 'isya', label: 'Isya' },
  { key: 'puasa', label: 'Puasa' }
];

var FASTING_TYPES = [
  { key: 'ramadhan', label: 'Ramadhan' },
  { key: 'senin-kamis', label: 'Senin/Kamis' },
  { key: 'ayyamul-bidh', label: 'Ayyamul Bidh' },
  { key: 'arafah', label: 'Arafah' },
  { key: 'asyura', label: 'Asyura' },
  { key: 'qadha', label: 'Qadha' },
  { key: 'sunnah', label: 'Puasa sunnah lain' }
];

var FASTING_STATUSES = ['puasa', 'batal'];

var HAFALAN_INTERVALS = [1, 3, 7, 14, 30];

var HIJRI_EVENTS = {
  '1-1': 'Tahun Baru Hijriah',
  '1-10': 'Hari Asyura',
  '3-12': 'Maulid Nabi Muhammad',
  '7-27': 'Isra Mi\u2019raj',
  '8-15': 'Nisfu Sya\u2019ban',
  '9-1': 'Awal Ramadhan',
  '9-17': 'Nuzulul Qur\u2019an',
  '10-1': 'Idul Fitri',
  '12-9': 'Hari Arafah',
  '12-10': 'Idul Adha',
  '12-11': 'Hari Tasyrik',
  '12-12': 'Hari Tasyrik',
  '12-13': 'Hari Tasyrik'
};

var HARAM_FASTING_DAYS = { '10-1': 1, '12-10': 1, '12-11': 1, '12-12': 1, '12-13': 1 };

/* --------------------------------------------------------------- sunnah */

function sunnahCounts_(user, date) {
  var counts = {};
  SUNNAH_TYPES.forEach(function (type) {
    counts[type.key] = 0;
  });
  readTable_('SunnahLog').forEach(function (row) {
    if (String(row.user_id) !== user.id) return;
    if (String(row.date) !== String(date)) return;
    if (counts[row.type] === undefined) counts[row.type] = 0;
    counts[row.type] = Number(row.count) || 0;
  });
  return counts;
}

function markSunnah_(user, payload) {
  var date = String(payload.date || todayISO_());
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw userError_('BAD_DATE', 'Tanggal tidak valid.');
  if (date > todayISO_()) throw userError_('DATE_FUTURE', 'Tidak bisa mencatat tanggal yang belum terjadi.');
  if (date < addDaysISO_(todayISO_(), -365)) throw userError_('DATE_OLD', 'Tanggal terlalu lama (maksimal 1 tahun).');

  var type = String(payload.type || '');
  var known = false;
  for (var i = 0; i < SUNNAH_TYPES.length; i++) {
    if (SUNNAH_TYPES[i].key === type) known = true;
  }
  if (!known) throw userError_('BAD_TYPE', 'Jenis sholat sunnah tidak dikenali.');

  var count = clamp_(payload.count, 0, 50, 0);
  var logId = user.id + '|' + date + '|' + type;

  withLock_(function () {
    var exists = false;
    var rows = readTable_('SunnahLog');
    for (var k = 0; k < rows.length; k++) {
      if (String(rows[k].log_id) === logId) {
        exists = true;
        break;
      }
    }
    if (exists) {
      updateRow_('SunnahLog', 'log_id', logId, { count: count, updated_at: nowIso_() });
    } else {
      appendRow_('SunnahLog', {
        log_id: logId,
        user_id: user.id,
        date: date,
        type: type,
        count: count,
        updated_at: nowIso_()
      });
    }
  });

  return { date: date, counts: sunnahCounts_(user, date) };
}

/* ---------------------------------------------------------------- qadha */

function qadhaList_(user, profile) {
  var p = profile || getProfile_(user);
  var plan = ramadhanQadha_(user, p);
  var rows = readTable_('Qadha');
  var map = {};
  rows.forEach(function (row) {
    if (String(row.user_id) !== user.id) return;
    map[String(row.kind)] = Number(row.remaining) || 0;
  });
  return QADHA_KINDS.map(function (kind) {
    var managed = kind.key === 'puasa' && plan.total > 0;
    return {
      kind: kind.key,
      label: kind.label,
      remaining: managed ? plan.remaining : map[kind.key] || 0,
      plan: managed
    };
  });
}

function qadhaTotal_(list) {
  return list.reduce(function (sum, item) {
    return sum + (Number(item.remaining) || 0);
  }, 0);
}

function adjustQadha_(user, payload) {
  var kind = String(payload.kind || '');
  var known = false;
  for (var i = 0; i < QADHA_KINDS.length; i++) {
    if (QADHA_KINDS[i].key === kind) known = true;
  }
  if (!known) throw userError_('BAD_KIND', 'Jenis qadha tidak dikenali.');
  var profile = getProfile_(user);
  if (kind === 'puasa' && (Number(profile.ramadhan_qadha_total) || 0) > 0) {
    throw userError_('QADHA_PLAN_ACTIVE', 'Qadha puasa diatur lewat rencana qadha Ramadhan.');
  }

  var delta = clamp_(payload.delta, -999, 999, 0);
  var logId = user.id + '|' + kind;

  withLock_(function () {
    var rows = readTable_('Qadha');
    var current = 0;
    var exists = false;
    for (var k = 0; k < rows.length; k++) {
      if (String(rows[k].log_id) === logId) {
        exists = true;
        current = Number(rows[k].remaining) || 0;
        break;
      }
    }
    var next = Math.max(0, Math.min(999, current + delta));
    if (exists) {
      updateRow_('Qadha', 'log_id', logId, { remaining: next, updated_at: nowIso_() });
    } else {
      appendRow_('Qadha', {
        log_id: logId,
        user_id: user.id,
        kind: kind,
        remaining: next,
        updated_at: nowIso_()
      });
    }
  });

  var list = qadhaList_(user, profile);
  return { qadha: list, total: qadhaTotal_(list) };
}

/* -------------------------------------------------------------- hafalan */

function hafalanList_(user) {
  var today = todayISO_();
  var items = [];

  readTable_('Hafalan').forEach(function (row) {
    if (String(row.user_id) !== user.id) return;
    var nextReview = String(row.next_review || today);
    items.push({
      id: String(row.log_id),
      surah: String(row.surah || ''),
      ayahFrom: Number(row.ayah_from) || 0,
      ayahTo: Number(row.ayah_to) || 0,
      score: Number(row.score) || 0,
      status: String(row.status || 'baru'),
      intervalIndex: Number(row.interval_index) || 0,
      nextReview: nextReview,
      due: nextReview <= today
    });
  });

  items.sort(function (a, b) {
    return a.nextReview < b.nextReview ? -1 : a.nextReview > b.nextReview ? 1 : 0;
  });

  return {
    items: items,
    dueCount: items.filter(function (item) {
      return item.due;
    }).length,
    total: items.length
  };
}

function saveHafalan_(user, payload) {
  var surah = clean_(payload.surah || '', 60);
  if (!surah) throw userError_('BAD_SURAH', 'Surat wajib dipilih.');

  var from = clamp_(payload.ayahFrom, 1, 300, 1);
  var to = Math.max(from, clamp_(payload.ayahTo, 1, 300, from));
  var score = clamp_(payload.score, 1, 5, 3);
  var nextReview = addDaysISO_(todayISO_(), HAFALAN_INTERVALS[0]);

  withLock_(function () {
    appendRow_('Hafalan', {
      log_id: user.id + '|' + Utilities.getUuid(),
      user_id: user.id,
      surah: surah,
      ayah_from: from,
      ayah_to: to,
      juz: 0,
      status: score >= 4 ? 'lancar' : 'murojaah',
      score: score,
      interval_index: 0,
      next_review: nextReview,
      created_at: nowIso_(),
      updated_at: nowIso_()
    });
  });

  return hafalanList_(user);
}

function reviewHafalan_(user, payload) {
  var id = String(payload.id || '');
  var score = clamp_(payload.score, 1, 5, 3);
  var rows = readTable_('Hafalan');
  var target = null;

  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].log_id) === id && String(rows[i].user_id) === user.id) {
      target = rows[i];
      break;
    }
  }
  if (!target) throw userError_('NOT_FOUND', 'Hafalan tidak ditemukan.');

  var index = Number(target.interval_index) || 0;
  index = score >= 4 ? Math.min(HAFALAN_INTERVALS.length - 1, index + 1) : 0;
  var nextReview = addDaysISO_(todayISO_(), HAFALAN_INTERVALS[index]);

  withLock_(function () {
    updateRow_('Hafalan', 'log_id', id, {
      score: score,
      interval_index: index,
      next_review: nextReview,
      status: score >= 4 ? 'lancar' : 'murojaah',
      updated_at: nowIso_()
    });
  });

  return hafalanList_(user);
}

/* ------------------------------------------------------------- kalender */

function fastingForHijri_(hijri, weekdayIndex) {
  var key = hijri.month + '-' + hijri.day;
  if (HARAM_FASTING_DAYS[key]) return null;
  if (hijri.month === 12 && hijri.day === 9) return { type: 'arafah', label: 'Puasa Arafah' };
  if (hijri.month === 1 && hijri.day === 10) return { type: 'asyura', label: 'Puasa Asyura' };
  if (hijri.day === 13 || hijri.day === 14 || hijri.day === 15) {
    return { type: 'ayyamul-bidh', label: 'Ayyamul Bidh' };
  }
  if (weekdayIndex === 1 || weekdayIndex === 4) return { type: 'senin-kamis', label: 'Puasa Senin/Kamis' };
  return null;
}

function fastingTypeKnown_(type) {
  for (var i = 0; i < FASTING_TYPES.length; i++) {
    if (FASTING_TYPES[i].key === type) return true;
  }
  return false;
}

function suggestedFastingType_(date, profile) {
  var hijri = hijriFromISO_(date, profile.hijri_adj);
  if (hijri.month === 9) return 'ramadhan';
  var rec = fastingForHijri_(hijri, parseISO_(date).getDay());
  return rec ? rec.type : 'sunnah';
}

function fastingMonth_(user, year, month) {
  var prefix = year + '-' + pad2_(month);
  var map = {};
  readTable_('FastingLog').forEach(function (row) {
    if (String(row.user_id) !== user.id) return;
    var date = String(row.date);
    if (date.indexOf(prefix) !== 0) return;
    var status = String(row.status || '');
    if (FASTING_STATUSES.indexOf(status) < 0) return;
    map[date] = {
      date: date,
      type: String(row.type || 'sunnah'),
      status: status
    };
  });
  return map;
}

function fastingEntry_(user, date) {
  var rows = readTable_('FastingLog');
  for (var i = 0; i < rows.length; i++) {
    var row = rows[i];
    if (String(row.user_id) !== user.id || String(row.date) !== date) continue;
    var status = String(row.status || '');
    if (FASTING_STATUSES.indexOf(status) < 0) continue;
    var type = String(row.type || 'sunnah');
    if (!fastingTypeKnown_(type)) type = 'sunnah';
    return { date: date, type: type, status: status };
  }
  return null;
}

function qadhaPuasaCount_(user) {
  var count = 0;
  readTable_('FastingLog').forEach(function (row) {
    if (String(row.user_id) !== user.id) return;
    if (String(row.status || '') !== 'puasa') return;
    if (String(row.type || '') !== 'qadha') return;
    count++;
  });
  return count;
}

function ramadhanQadha_(user, profile) {
  var total = Math.max(0, Math.min(999, Math.round(Number(profile && profile.ramadhan_qadha_total) || 0)));
  if (total <= 0) return { total: 0, done: 0, remaining: 0, percent: 0 };
  var done = Math.min(total, qadhaPuasaCount_(user));
  var remaining = Math.max(0, total - done);
  return {
    total: total,
    done: done,
    remaining: remaining,
    percent: Math.min(100, Math.round((done / total) * 100))
  };
}

function fastingWeekStart_(iso) {
  var weekday = parseISO_(iso).getDay();
  var offset = (weekday + 6) % 7;
  return addDaysISO_(iso, -offset);
}

function fastingWeek_(user, date) {
  var from = fastingWeekStart_(date || todayISO_());
  var to = addDaysISO_(from, 6);
  var days = 0;
  readTable_('FastingLog').forEach(function (row) {
    if (String(row.user_id) !== user.id) return;
    var d = String(row.date);
    if (d < from || d > to) return;
    if (String(row.status || '') !== 'puasa') return;
    days++;
  });
  return { from: from, to: to, days: days };
}

function fastingSummary_(user, from, to, target) {
  var weeklyTarget = Math.max(0, Math.min(7, Math.round(Number(target) || 0)));
  var summary = { puasa: 0, batal: 0, total: 0, types: {}, streak: 0, target: weeklyTarget, weeks: 0, weeksAchieved: 0 };
  var byDate = {};
  readTable_('FastingLog').forEach(function (row) {
    if (String(row.user_id) !== user.id) return;
    var date = String(row.date);
    var status = String(row.status || '');
    if (FASTING_STATUSES.indexOf(status) < 0) return;
    var type = String(row.type || 'sunnah');
    if (!fastingTypeKnown_(type)) type = 'sunnah';
    byDate[date] = { type: type, status: status };
    if (date < from || date > to) return;
    summary.total++;
    if (status === 'puasa') {
      summary.puasa++;
      summary.types[type] = (summary.types[type] || 0) + 1;
    } else {
      summary.batal++;
    }
  });

  var cursor = todayISO_();
  if (!byDate[cursor] || byDate[cursor].status !== 'puasa') cursor = addDaysISO_(cursor, -1);
  while (byDate[cursor] && byDate[cursor].status === 'puasa') {
    summary.streak++;
    cursor = addDaysISO_(cursor, -1);
    if (summary.streak > 3650) break;
  }

  if (weeklyTarget > 0) {
    var buckets = {};
    for (var day = from; day <= to; day = addDaysISO_(day, 1)) {
      var weekKey = fastingWeekStart_(day);
      if (buckets[weekKey] === undefined) buckets[weekKey] = 0;
      if (byDate[day] && byDate[day].status === 'puasa') buckets[weekKey]++;
    }
    Object.keys(buckets).forEach(function (key) {
      summary.weeks++;
      if (buckets[key] >= weeklyTarget) summary.weeksAchieved++;
    });
  }
  return summary;
}

function saveFasting_(user, profile, payload) {
  var date = payload.date ? String(payload.date) : todayISO_();
  if (!isValidISODate_(date)) throw userError_('BAD_DATE', 'Tanggal tidak valid.');
  if (date > todayISO_()) {
    throw userError_('DATE_FUTURE', 'Tidak bisa mencatat puasa untuk tanggal yang belum terjadi.');
  }
  if (date < addDaysISO_(todayISO_(), -365)) {
    throw userError_('DATE_OLD', 'Tanggal terlalu lama (maksimal 1 tahun).');
  }

  var status = String(payload.status || '');
  if (FASTING_STATUSES.indexOf(status) < 0) throw userError_('BAD_STATUS', 'Status puasa tidak valid.');

  var type = payload.type ? String(payload.type) : suggestedFastingType_(date, profile);
  if (!fastingTypeKnown_(type)) throw userError_('BAD_TYPE', 'Jenis puasa tidak dikenali.');

  var hijri = hijriFromISO_(date, profile.hijri_adj);
  if (status === 'puasa' && HARAM_FASTING_DAYS[hijri.month + '-' + hijri.day]) {
    throw userError_('FASTING_PROHIBITED', 'Hari ini dilarang berpuasa.');
  }

  var logId = user.id + '|' + date;
  var updatedAt = nowIso_();
  withLock_(function () {
    var exists = false;
    var rows = readTable_('FastingLog');
    for (var i = 0; i < rows.length; i++) {
      if (String(rows[i].log_id) === logId) {
        exists = true;
        break;
      }
    }
    if (exists) {
      updateRow_('FastingLog', 'log_id', logId, {
        type: type,
        status: status,
        updated_at: updatedAt
      });
    } else {
      appendRow_('FastingLog', {
        log_id: logId,
        user_id: user.id,
        date: date,
        type: type,
        status: status,
        updated_at: updatedAt
      });
    }
  });

  return {
    date: date,
    entry: { date: date, type: type, status: status },
    week: fastingWeek_(user, todayISO_()),
    ramadhanQadha: ramadhanQadha_(user, profile),
    qadha: qadhaList_(user, profile)
  };
}

function hijriMonth_(year, month) {
  var total = new Date(year, month, 0).getDate();
  var days = [];
  var events = [];

  for (var d = 1; d <= total; d++) {
    var iso = year + '-' + pad2_(month) + '-' + pad2_(d);
    var hijri = hijriFromISO_(iso, 0);
    var weekday = parseISO_(iso).getDay();
    var eventName = HIJRI_EVENTS[hijri.month + '-' + hijri.day] || '';
    var prohibited = HARAM_FASTING_DAYS[hijri.month + '-' + hijri.day];

    days.push({
      date: iso,
      hijri: hijri,
      weekday: weekday,
      event: eventName,
      fasting: fastingForHijri_(hijri, weekday),
      note: prohibited ? 'Dilarang berpuasa pada hari ini.' : ''
    });

    if (eventName) events.push({ date: iso, name: eventName });
  }

  return { year: year, month: month, days: days, events: events };
}
