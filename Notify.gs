/**
 * Pengingat & laporan berkala.
 * Web app Apps Script tidak bisa push notification, jadi pengingat memakai
 * Google Calendar (notifikasi native di HP) dan email ringkasan mingguan.
 * Kuota trigger: 90 menit/hari (akun consumer) — jaga setiap job tetap ringan.
 */

function installTriggers_() {
  removeTriggers_();

  ScriptApp.newTrigger('dailyCalendarJob_').timeBased().atHour(4).nearMinute(10).create();
  ScriptApp.newTrigger('weeklyReportJob_')
    .timeBased()
    .onWeekDay(ScriptApp.WeekDay.MONDAY)
    .atHour(6)
    .create();
  ScriptApp.newTrigger('backupWeeklyJob_')
    .timeBased()
    .onWeekDay(ScriptApp.WeekDay.SUNDAY)
    .atHour(3)
    .nearMinute(30)
    .create();

  return 'Trigger dipasang: dailyCalendarJob_ (04:10, kalender & email puasa), weeklyReportJob_ (Senin 06:00) & backupWeeklyJob_ (Minggu 03:30).';
}

function removeTriggers_() {
  ScriptApp.getProjectTriggers().forEach(function (trigger) {
    var fn = trigger.getHandlerFunction();
    if (fn === 'dailyCalendarJob_' || fn === 'weeklyReportJob_' || fn === 'backupWeeklyJob_') ScriptApp.deleteTrigger(trigger);
  });
  return 'Trigger IbadahKu dihapus.';
}

function dailyCalendarJob_() {
  var started = Date.now();
  var profiles = readTable_('Profiles');
  var users = readTable_('Users');
  var emailById = {};
  users.forEach(function (user) {
    emailById[String(user.user_id)] = String(user.email || '');
  });

  for (var i = 0; i < profiles.length; i++) {
    if (Date.now() - started > 240000) break; // batas aman 4 menit
    var row = profiles[i];
    var channel = String(row.notif_channel || 'calendar');
    if (channel === 'none') continue;
    try {
      if (channel === 'calendar') syncCalendar_(row);
      else if (channel === 'email') sendFastingEmail_(row, emailById[String(row.user_id)] || '');
    } catch (err) {
      // satu pengguna gagal tidak boleh menghentikan yang lain
    }
  }
}

/**
 * Pengingat puasa untuk satu tanggal. Kosong bila tidak ada anjuran, hari
 * terlarang, bulan Ramadhan, atau kanal notifikasi nonaktif.
 * Jadwal qadha default: Senin & Kamis selama sisa qadha Ramadhan > 0.
 */
function fastingReminderFor_(user, profile, iso, plan) {
  var hijri = hijriFromISO_(iso, Number(profile.hijri_adj) || 0);
  if (hijri.month === 9) return null;
  if (HARAM_FASTING_DAYS[hijri.month + '-' + hijri.day]) return null;

  var weekday = parseISO_(iso).getDay();
  var special = (hijri.month === 12 && hijri.day === 9) || (hijri.month === 1 && hijri.day === 10);
  var labels = [];
  if (hijri.month === 12 && hijri.day === 9) labels.push('Arafah');
  if (hijri.month === 1 && hijri.day === 10) labels.push('Asyura');
  if (hijri.day >= 13 && hijri.day <= 15) labels.push('Ayyamul Bidh');
  if (!special && (weekday === 1 || weekday === 4)) labels.push('Senin/Kamis');

  var qadhaPlan = plan || ramadhanQadha_(user, profile);
  var qadhaActive = qadhaPlan.total > 0 && qadhaPlan.remaining > 0;
  var qadhaDay = qadhaActive && (weekday === 1 || weekday === 4);

  var title = '';
  if (special) title = 'Puasa ' + labels.join(' & ');
  else if (qadhaDay) title = 'Puasa qadha Ramadhan';
  else if (labels.length) title = 'Puasa ' + labels.join(' & ');
  else return null;

  var parts = [];
  if (qadhaActive) parts.push('Sisa qadha Ramadhan: ' + qadhaPlan.remaining + ' dari ' + qadhaPlan.total + ' hari.');
  if (qadhaDay) {
    parts.push('Jadwal qadha: Senin & Kamis.');
    if (labels.length && !special) parts.push('Bertepatan: Puasa ' + labels.join(' & ') + '.');
  }

  return { title: title, description: parts.join(' '), labels: labels, qadha: qadhaPlan };
}

/** Email pengingat puasa hari ini; hanya dikirim bila ada anjuran puasa. */
function sendFastingEmail_(profile, email) {
  if (!email) return false;
  var today = todayISO_();
  var reminder = fastingReminderFor_({ id: String(profile.user_id) }, profile, today);
  if (!reminder) return false;

  var lines = [
    'Assalamualaikum ' + (profile.nama || 'Sahabat') + ',',
    '',
    'Pengingat puasa hari ini (' + today + '):',
    '• ' + reminder.title
  ];
  if (reminder.description) lines.push('• ' + reminder.description);
  lines.push('', 'Catat puasa Anda di IbadahKu setelah berbuka.', '— IbadahKu');

  MailApp.sendEmail(email, 'Pengingat puasa hari ini — IbadahKu', lines.join('\n'));
  return true;
}

function syncCalendar_(row) {
  var calendar = getOrCreateCalendar_('IbadahKu');
  var today = todayISO_();

  for (var d = 0; d < 7; d++) {
    var iso = addDaysISO_(today, d);
    var schedule = daySchedule_(row.city_id, row.city_name, iso, row.offset_menit);
    if (!schedule) continue;

    for (var k = 0; k < PRAYER_KEYS.length; k++) {
      var key = PRAYER_KEYS[k];
      var time = schedule[key];
      if (!time) continue;

      var parts = String(time).split(':');
      var start = parseISO_(iso);
      start.setHours(Number(parts[0]), Number(parts[1]), 0, 0);
      var end = new Date(start.getTime() + 20 * 60000);
      var title = 'Sholat ' + key.charAt(0).toUpperCase() + key.slice(1);

      var existing = calendar.getEvents(start, end, { search: title });
      if (existing.length) continue;

      calendar.createEvent(title, start, end, {
        description: 'IbadahKu · ' + (row.city_name || '') + ' · jadwal bersifat perkiraan',
        reminders: [CalendarApp.newReminder().setMethod('popup').setMinutesBefore(10)]
      });
    }
  }

  // Pengingat puasa dibuat pada malam sebelumnya pukul 20:00 agar notifikasi
  // muncul sebelum sahur. Hari ini tidak dibuat karena jadwalnya sudah lewat.
  var user = { id: String(row.user_id) };
  var qadhaPlan = ramadhanQadha_(user, row);
  for (var f = 1; f <= 7; f++) {
    var fastingDate = addDaysISO_(today, f);
    var reminder = fastingReminderFor_(user, row, fastingDate, qadhaPlan);
    if (!reminder) continue;

    var evening = addDaysISO_(fastingDate, -1);
    var start = parseISO_(evening);
    start.setHours(20, 0, 0, 0);
    if (start.getTime() <= Date.now()) continue;
    var end = new Date(start.getTime() + 15 * 60000);
    var title = 'Besok: ' + reminder.title;
    var description = 'IbadahKu · pengingat puasa.';
    if (reminder.description) description += ' ' + reminder.description;
    description += ' · ' + fastingDate;

    // Cari berdasarkan slot waktu, bukan judul, agar perubahan judul saat qadha
    // diaktifkan/dinonaktifkan tidak meninggalkan event lama.
    var slotEvents = calendar.getEvents(start, end);
    var existingFasting = [];
    for (var e = 0; e < slotEvents.length; e++) {
      var oldDesc = '';
      try {
        oldDesc = String(slotEvents[e].getDescription() || '');
      } catch (err) {
        // abaikan event yang deskripsinya tidak bisa dibaca
      }
      if (oldDesc.indexOf('IbadahKu · pengingat puasa.') === 0) existingFasting.push(slotEvents[e]);
    }

    if (existingFasting.length) {
      var keep = existingFasting[0];
      var titleUpdated = false;
      try {
        keep.setTitle(title);
        titleUpdated = true;
      } catch (err) {
        // coba hapus dan buat ulang bila judul tidak bisa diperbarui
      }
      try {
        keep.setDescription(description);
      } catch (err) {
        // deskripsi lama dipertahankan bila tidak bisa diperbarui
      }
      for (var x = 1; x < existingFasting.length; x++) {
        try {
          existingFasting[x].deleteEvent();
        } catch (err) {
          // duplikat yang tidak bisa dihapus dicoba lagi pada job berikutnya
        }
      }
      if (titleUpdated) continue;
      try {
        keep.deleteEvent();
      } catch (err) {
        continue;
      }
    }

    calendar.createEvent(title, start, end, {
      description: description,
      reminders: [CalendarApp.newReminder().setMethod('popup').setMinutesBefore(10)]
    });
  }
}

function getOrCreateCalendar_(name) {
  var found = CalendarApp.getCalendarsByName(name);
  if (found.length) return found[0];
  return CalendarApp.createCalendar(name, { summary: 'Jadwal sholat dari IbadahKu' });
}

function weeklyReportJob_() {
  var started = Date.now();
  var users = readTable_('Users');
  var profiles = readTable_('Profiles');

  for (var i = 0; i < users.length; i++) {
    if (Date.now() - started > 240000) break;
    var email = String(users[i].email || '');
    if (!email) continue;

    var profile = null;
    for (var j = 0; j < profiles.length; j++) {
      if (String(profiles[j].user_id) === String(users[i].user_id)) {
        profile = profiles[j];
        break;
      }
    }
    if (!profile || String(profile.notif_channel) !== 'email') continue;

    try {
      var stats = statsSummary_({ id: users[i].user_id, email: email }, profile, 7, todayISO_());
      var quran = quranSummary_({ id: users[i].user_id }, profile);
      var body =
        'Assalamualaikum ' + (profile.nama || 'Sahabat') + ',\n\n' +
        'Ringkasan ibadah 7 hari terakhir (' + stats.from + ' s.d. ' + stats.to + '):\n' +
        '• Kepatuhan sholat: ' + stats.percent + '% (' + stats.donePrayers + '/' + stats.totalPrayers + ')\n' +
        '• Streak: ' + stats.streak + ' hari\n' +
        '• Status: jamaah ' + stats.composition.jamaah + ', tepat ' + stats.composition.tepat + ', qadha ' + stats.composition.qadha + '\n' +
        '• Tilawah total: ' + quran.totalPages + ' halaman (' + quran.khatamPct + '% khatam)\n\n' +
        'Jangan menyerah pada amal kecil yang konsisten.\n— IbadahKu';

      MailApp.sendEmail(email, 'Ringkasan ibadah mingguan — IbadahKu', body);
    } catch (err) {
      // kuota email habis atau alamat tidak valid: lanjut ke pengguna berikutnya
    }
  }
}
