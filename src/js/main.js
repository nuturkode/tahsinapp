import { createApp } from 'vue';
import { state, busy, api, applyBootstrap, applyTheme, initRouter, cachedTheme, readSnapshot, initOffline, flushQueue } from './core.js';
import { tplRoot } from './templates.js';
import { TopBar, BottomNav, SideNav } from './components.js';
import {
  DashboardView,
  SholatView,
  QuranView,
  DzikirView,
  LaporanView,
  KalenderView,
  RamadhanView,
  KeluargaView,
  TargetView,
  PengaturanView
} from './views.js';

function mount() {
  const app = createApp({
    render: tplRoot,
    setup() {
      return { state, busy, flushQueued: flushQueue };
    }
  });

  app.component('top-bar', TopBar);
  app.component('bottom-nav', BottomNav);
  app.component('side-nav', SideNav);
  app.component('dashboard-view', DashboardView);
  app.component('sholat-view', SholatView);
  app.component('quran-view', QuranView);
  app.component('dzikir-view', DzikirView);
  app.component('laporan-view', LaporanView);
  app.component('kalender-view', KalenderView);
  app.component('ramadhan-view', RamadhanView);
  app.component('keluarga-view', KeluargaView);
  app.component('target-view', TargetView);
  app.component('pengaturan-view', PengaturanView);

  app.mount('#app');
  const boot = document.getElementById('boot');
  if (boot) boot.remove();
}

(async function main() {
  initRouter();
  initOffline();

  // Tema diterapkan sebelum render pertama supaya tidak berkedip terang.
  const theme = cachedTheme();
  if (theme) applyTheme(theme);

  // Salinan data terakhir (hari yang sama) dilukis seketika, lalu disegarkan
  // dari server di belakang layar.
  const cached = readSnapshot();
  if (cached) applyBootstrap(cached);

  // Render kerangka + skeleton lebih dulu; permintaan bootstrap berjalan
  // paralel sehingga layar tidak kosong menunggu Apps Script.
  mount();

  try {
    const data = await api('bootstrap');
    applyBootstrap(data, true);
    applyTheme((data.profile && data.profile.theme) || 'light');
    flushQueue();
  } catch (err) {
    state.error = (err && err.message) || 'Gagal memuat data awal. Coba muat ulang halaman.';
    applyTheme('light');
  }

})();
