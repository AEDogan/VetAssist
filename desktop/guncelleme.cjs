'use strict';
// VetAssist masaüstü otomatik güncelleme (electron-updater, GitHub Releases: AEDogan/VetAssist).
// Akış: açılıştan 15 sn sonra ve her 6 saatte bir denetler → yeni sürüm varsa arka planda indirir
// (SHA-512 doğrulanır) → hazır olunca arayüzde "Yeniden başlat" sorulur. Kullanıcı ertelerse
// güncelleme uygulama kapanırken sessizce kurulur. İnternet yoksa sessizce bir sonraki denemeyi bekler.
//
// Test ortam değişkenleri:
//   VETASSIST_GUNCELLEME_ADRESI  — GitHub yerine bu adresteki latest.yml kullanılır (yerel sunucu)
//   VETASSIST_GUNCELLEME_RAPOR   — durum değişimleri bu JSON dosyasına yazılır; sonuç aşamasında (hazir/guncel/hata/cevrimdisi)
//                                  ekran görüntüsü alınıp kurmadan çıkılır
const { autoUpdater } = require('electron-updater');

const ILK_DENETIM_MS = 15 * 1000;
const DENETIM_ARALIGI_MS = 6 * 60 * 60 * 1000;

module.exports = function guncellemeyiKur({ app, ipcMain, gunluge, pencereAl }) {
  const durum = { asama: 'bos', mevcut: app.getVersion(), yeni: null, yuzde: 0, hata: null, sonDenetim: null };
  const rapor = process.env.VETASSIST_GUNCELLEME_RAPOR;
  const gecmis = [];

  const yayinla = () => {
    const w = pencereAl();
    if (w && !w.isDestroyed()) w.webContents.send('vet:guncelleme', { ...durum });
    if (rapor) {
      gecmis.push({ zaman: Date.now(), ...durum });
      try { require('fs').writeFileSync(rapor, JSON.stringify(gecmis, null, 2)); } catch { /* yok say */ }
    }
  };
  const ayarla = (degisen) => { Object.assign(durum, degisen); yayinla(); if (rapor) testBitir(); };
  // Test: sonuç aşamasında arayüzün görüntüsünü al ve kurmadan çık
  let bitiyor = false;
  function testBitir() {
    if (bitiyor || !['hazir', 'guncel', 'hata', 'cevrimdisi'].includes(durum.asama)) return;
    bitiyor = true;
    setTimeout(async () => {
      try {
        const w = pencereAl();
        if (w && !w.isDestroyed()) require('fs').writeFileSync(rapor + '.png', (await w.webContents.capturePage()).toPNG());
      } catch { /* yok say */ }
      app.exit(0);
    }, 1500);
  }

  ipcMain.handle('vet:guncelleme-durum', () => ({ ...durum }));

  // Geliştirme sırasında (paketlenmemiş) ve paket görüntü testinde güncelleme denetlenmez.
  const etkin = (app.isPackaged || !!process.env.VETASSIST_GUNCELLEME_ADRESI) && !process.env.VETASSIST_EKRAN_GORUNTUSU;
  if (!etkin) {
    durum.asama = 'kapali';
    ipcMain.handle('vet:guncelleme-denetle', () => ({ ...durum }));
    ipcMain.handle('vet:guncelleme-kur', () => false);
    return;
  }

  autoUpdater.autoDownload = true;
  // Test raporu modunda kapanırken kurma kapalı (test çıkışı kurulumu başlatmasın)
  autoUpdater.autoInstallOnAppQuit = !rapor;
  autoUpdater.allowDowngrade = false;
  autoUpdater.logger = {
    info: (m) => gunluge('guncelleme', String(m)),
    warn: (m) => gunluge('guncelleme uyarı', String(m)),
    error: (m) => gunluge('guncelleme hata', String(m)),
    debug: () => {}
  };
  if (process.env.VETASSIST_GUNCELLEME_ADRESI) {
    autoUpdater.forceDevUpdateConfig = true;
    autoUpdater.setFeedURL({ provider: 'generic', url: process.env.VETASSIST_GUNCELLEME_ADRESI });
  }

  autoUpdater.on('checking-for-update', () => ayarla({ asama: 'denetleniyor', hata: null }));
  autoUpdater.on('update-available', (bilgi) => ayarla({ asama: 'indiriliyor', yeni: bilgi.version, yuzde: 0 }));
  autoUpdater.on('update-not-available', () => ayarla({ asama: 'guncel', sonDenetim: Date.now() }));
  autoUpdater.on('download-progress', (p) => {
    const yuzde = Math.floor(p.percent || 0);
    if (yuzde !== durum.yuzde) ayarla({ yuzde });
  });
  autoUpdater.on('update-downloaded', (bilgi) => {
    ayarla({ asama: 'hazir', yeni: bilgi.version, yuzde: 100, sonDenetim: Date.now() });
  });
  autoUpdater.on('error', (e) => {
    const mesaj = (e && e.message) || String(e);
    const agYok = /ERR_INTERNET_DISCONNECTED|ERR_NAME_NOT_RESOLVED|ENOTFOUND|ECONNREFUSED|ETIMEDOUT|ERR_NETWORK|net::/i.test(mesaj);
    ayarla({ asama: agYok ? 'cevrimdisi' : 'hata', hata: agYok ? null : mesaj.split('\n')[0].slice(0, 200), sonDenetim: Date.now() });
  });

  let denetleniyor = false;
  const denetle = async () => {
    if (denetleniyor || durum.asama === 'indiriliyor' || durum.asama === 'hazir') return;
    denetleniyor = true;
    try { await autoUpdater.checkForUpdates(); } catch { /* 'error' olayı durumu yazar */ } finally { denetleniyor = false; }
  };

  ipcMain.handle('vet:guncelleme-denetle', () => { denetle(); return { ...durum }; });
  ipcMain.handle('vet:guncelleme-kur', () => {
    if (durum.asama !== 'hazir') return false;
    // Sessiz kurulum, ardından uygulama yeniden açılır. before-quit verileri diske yazar.
    setImmediate(() => autoUpdater.quitAndInstall(true, true));
    return true;
  });

  setTimeout(denetle, process.env.VETASSIST_GUNCELLEME_ADRESI ? 1500 : ILK_DENETIM_MS);
  setInterval(denetle, DENETIM_ARALIGI_MS);
};
