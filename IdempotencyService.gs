/**
 * Kunci idempotensi untuk aksi simpan yang tidak aman diulang.
 *
 * Klien mengirim `requestId` unik per aksi. Server menyimpan hasil sukses
 * pertama di sheet `Idempotency`; permintaan ulang dengan kunci yang sama
 * mengembalikan hasil tersimpan tanpa menjalankan aksi lagi. Jadi aksi yang
 * menambah baris atau mengubah angka relatif tetap aman masuk antrean offline.
 */

var IDEMPOTENT_ACTIONS = [
  'quran.log',
  'qadha.adjust',
  'hafalan.save',
  'hafalan.review',
  'family.invite',
  'family.respond',
  'family.remove',
  'target.create',
  'target.mission.toggle',
  'target.mission.add',
  'target.remove'
];

/** Batas baris cache kunci; baris terlama dibuang agar sheet tidak membengkak. */
var IDEMPOTENCY_MAX_ROWS = 5000;
var IDEMPOTENCY_KEEP_ROWS = 3000;

function needsIdempotencyKey_(action) {
  return IDEMPOTENT_ACTIONS.indexOf(String(action || '')) >= 0;
}

/**
 * Kunci unik per pengguna + aksi + requestId. Kosong bila aksi tidak
 * membutuhkan kunci atau klien lama belum mengirim requestId.
 */
function idempotencyKey_(user, action, payload) {
  if (!needsIdempotencyKey_(action)) return '';
  if (!payload || typeof payload !== 'object') return '';
  var raw = payload.requestId;
  if (raw === undefined || raw === null || raw === '') return '';
  var rid = String(raw).trim();
  if (!/^[A-Za-z0-9_.:-]{8,80}$/.test(rid)) {
    throw userError_('BAD_REQUEST_ID', 'Kunci permintaan tidak valid.');
  }
  return String(user.id) + '|' + String(action) + '|' + rid;
}

/** Hasil sukses yang sudah tersimpan untuk kunci ini, atau null. */
function idempotencyGet_(key) {
  if (!key) return null;
  var rows = readTable_('Idempotency');
  for (var i = rows.length - 1; i >= 0; i--) {
    if (String(rows[i].key) !== String(key)) continue;
    try {
      var parsed = JSON.parse(String(rows[i].result_json || '{}'));
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch (err) {
      return null;
    }
  }
  return null;
}

/** Simpan hasil sukses beserta kuncinya; kunci yang sama tidak dijalankan lagi. */
function idempotencyRemember_(key, user, action, result) {
  if (!key) return;
  var json = JSON.stringify(result || {});
  if (json.length > 45000) return; // batas sel aman; hasil aksi normal jauh lebih kecil
  withLock_(function () {
    appendRow_('Idempotency', {
      key: key,
      user_id: user.id,
      action: action,
      result_json: json,
      created_at: nowIso_()
    });
    var sheet = sheet_('Idempotency');
    var last = sheet.getLastRow();
    if (last > IDEMPOTENCY_MAX_ROWS) {
      sheet.deleteRows(2, last - IDEMPOTENCY_KEEP_ROWS);
      delete TABLE_CACHE_['Idempotency'];
    }
  });
}
