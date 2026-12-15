/**
 * Menggambar kartu laporan 1080×1350 ke <canvas>.
 * Dipisah dari view agar bisa dipakai ulang dan mudah diuji.
 */
import { CARD_PALETTES, fastingTypeLabel } from './core.js';

function roundRect(ctx, x, y, w, h, radius) {
  if (typeof ctx.roundRect === 'function') {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius);
    return;
  }
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export function drawReportCard(canvas, report, profile = {}) {
  try {
    if (!canvas || typeof canvas.getContext !== 'function' || !report) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const palette = CARD_PALETTES.find((p) => p.key === profile.cardPalette) || CARD_PALETTES[0];
    const dark = (profile.cardTheme || 'dark') !== 'light';
    const stops = dark ? palette.dark : palette.light;
    const accent = dark ? palette.accentDark : palette.accentLight;
    const textColor = dark ? '#ffffff' : '#14201c';
    const muted = dark ? 'rgba(255,255,255,0.62)' : 'rgba(20,32,28,0.55)';
    const track = dark ? 'rgba(255,255,255,0.16)' : 'rgba(20,32,28,0.12)';
    const showName = profile.cardShowName !== false;
    const font = '"Plus Jakarta Sans", sans-serif';

    const W = canvas.width;
    const H = canvas.height;
    const pad = 72;

    const gradient = ctx.createLinearGradient(0, 0, W, H);
    gradient.addColorStop(0, stops[0]);
    gradient.addColorStop(0.55, stops[1]);
    gradient.addColorStop(1, stops[2]);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, W, H);

    ctx.globalAlpha = dark ? 0.08 : 0.07;
    ctx.fillStyle = dark ? '#ffffff' : accent;
    ctx.beginPath();
    ctx.arc(W - 90, 110, 230, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(60, H - 60, 180, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    ctx.textAlign = 'left';
    ctx.fillStyle = accent;
    ctx.font = `600 26px ${font}`;
    ctx.fillText('LAPORAN IBADAH', pad, 120);

    ctx.fillStyle = textColor;
    ctx.font = `bold 62px ${font}`;
    ctx.fillText(report.monthLabel, pad, 196);

    ctx.fillStyle = muted;
    ctx.font = `400 26px ${font}`;
    ctx.fillText(report.hijriLabel || '', pad, 238);

    if (showName && report.nama) {
      ctx.fillStyle = textColor;
      ctx.globalAlpha = 0.92;
      ctx.font = `500 28px ${font}`;
      ctx.fillText(report.nama, pad, 292);
      ctx.globalAlpha = 1;
    }

    const cx = W / 2;
    const cy = 530;
    const radius = 150;
    ctx.lineWidth = 26;
    ctx.strokeStyle = track;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = accent;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(cx, cy, radius, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (report.prayers.percent / 100));
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = textColor;
    ctx.font = `bold 82px ${font}`;
    ctx.fillText(`${report.prayers.percent}%`, cx, cy + 22);
    ctx.fillStyle = muted;
    ctx.font = `500 24px ${font}`;
    ctx.fillText('kepatuhan sholat', cx, cy + 68);
    ctx.textAlign = 'left';

    const fasting = report.fasting || {
      puasa: 0,
      batal: 0,
      streak: 0,
      types: {},
      target: 0,
      weeks: 0,
      weeksAchieved: 0,
      qadhaRamadhan: { total: 0, done: 0, remaining: 0, percent: 0 }
    };
    const stats = [
      ['Sholat tercatat', `${report.prayers.done}/${report.prayers.total}`],
      ['Jamaah', String(report.prayers.jamaah)],
      ['Tepat waktu', String(report.prayers.tepat)],
      ['Qadha', String(report.prayers.qadha)],
      ['Tilawah', `${report.quran.pages} hlm`],
      ['Dzikir', `${report.dhikr.total}×`],
      ['Puasa', `${fasting.puasa} hari${fasting.batal ? ` · ${fasting.batal} batal` : ''}`],
      ['Streak sholat', `${report.streak} hari`],
      ['Streak puasa', `${fasting.streak || 0} hari`],
      ['Surat dihafal', String(report.hafalan.total)]
    ];
    if (fasting.target > 0) {
      stats.push(['Target puasa', `${fasting.target} hari/mgg`]);
      stats.push(['Capaian target', `${fasting.weeksAchieved || 0}/${fasting.weeks || 0} mgg`]);
    }
    const colWidth = (W - pad * 2) / 3;
    stats.forEach((item, i) => {
      const x = pad + (i % 3) * colWidth;
      const y = 770 + Math.floor(i / 3) * 92;
      ctx.fillStyle = muted;
      ctx.font = `400 21px ${font}`;
      ctx.fillText(item[0], x, y);
      ctx.fillStyle = textColor;
      ctx.font = `600 30px ${font}`;
      ctx.fillText(item[1], x, y + 36);
    });

    const fastingTypes = fasting.types || {};
    const fastingTypeKeys = Object.keys(fastingTypes)
      .filter((key) => Number(fastingTypes[key]) > 0)
      .sort(
        (a, b) =>
          Number(fastingTypes[b]) - Number(fastingTypes[a]) ||
          fastingTypeLabel(a).localeCompare(fastingTypeLabel(b))
      );
    const qadhaPlan = fasting.qadhaRamadhan || { total: 0, done: 0, remaining: 0, percent: 0 };
    const fastingLineParts = [];
    if (report.quran && report.quran.target > 0) {
      fastingLineParts.push(`Tilawah ${report.quran.target} hlm/mgg · capaian ${report.quran.weeksAchieved || 0}/${report.quran.weeks || 0} mgg`);
    }
    if (Number(qadhaPlan.total) > 0) {
      fastingLineParts.push(`Qadha Ramadhan ${qadhaPlan.done}/${qadhaPlan.total} hari`);
    }
    if (fastingTypeKeys.length) {
      fastingLineParts.push(
        `Puasa per jenis: ${fastingTypeKeys
          .map((key) => `${fastingTypeLabel(key)} ${fastingTypes[key]} hari`)
          .join(' · ')}`
      );
    }
    if (fastingLineParts.length) {
      let typeLine = fastingLineParts.join(' · ');
      ctx.fillStyle = muted;
      ctx.font = `400 20px ${font}`;
      const maxWidth = W - pad * 2;
      let truncated = false;
      if (typeof ctx.measureText === 'function') {
        while (typeLine.length > 4 && ctx.measureText(`${typeLine}…`).width > maxWidth) {
          typeLine = typeLine.slice(0, -1);
          truncated = true;
        }
        if (truncated) typeLine += '…';
      }
      ctx.fillText(typeLine, pad, 1122);
    }

    const barY = 1180;
    ctx.fillStyle = muted;
    ctx.font = `400 22px ${font}`;
    ctx.fillText('Sholat per waktu', pad, barY - 24);

    const gap = 18;
    const barW = (W - pad * 2 - gap * 4) / 5;
    const barH = 70;
    (report.perPrayer || []).forEach((p, i) => {
      const x = pad + i * (barW + gap);
      ctx.fillStyle = track;
      roundRect(ctx, x, barY, barW, barH, 10);
      ctx.fill();

      const fillH = Math.max(4, (p.percent / 100) * barH);
      ctx.fillStyle = accent;
      roundRect(ctx, x, barY + (barH - fillH), barW, fillH, 10);
      ctx.fill();

      ctx.textAlign = 'center';
      ctx.fillStyle = muted;
      ctx.font = `500 18px ${font}`;
      ctx.fillText(p.label, x + barW / 2, barY + barH + 26);
      ctx.fillStyle = textColor;
      ctx.font = `600 20px ${font}`;
      ctx.fillText(`${p.percent}%`, x + barW / 2, barY + barH + 52);
      ctx.textAlign = 'left';
    });

    ctx.fillStyle = muted;
    ctx.font = `400 20px ${font}`;
    ctx.fillText('IbadahKu · laporan dibuat otomatis, bukan penilaian ibadah', pad, H - 56);
  } catch (err) {
    /* canvas tidak tersedia (mis. saat uji DOM) */
  }
}
