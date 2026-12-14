'use strict';
// VetAssist masaüstü (Electron) ana süreci.
// web/ klasörü app://vetassist/ adresinden sunulur; veriler kullanıcı profilinde kalır.
const { app, BrowserWindow, protocol, net, ipcMain, shell, clipboard, ClipboardItem, nativeImage, session, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');

const SEMA = 'app';
const KOK_ADRES = `${SEMA}://vetassist/index.html`;

// Ayrı profil (test için): VETASSIST_PROFIL verilirse veriler oraya yazılır.
if (process.env.VETASSIST_PROFIL) {
  app.setPath('userData', path.resolve(process.env.VETASSIST_PROFIL));
} else {
  app.setPath('userData', path.join(app.getPath('appData'), 'VetAssist'));
}

// Test: VETASSIST_WEB_KLASORU ile karartılmış Android varlıkları masaüstünde denenebilir.
const WEB_KLASORU = process.env.VETASSIST_WEB_KLASORU ? path.resolve(process.env.VETASSIST_WEB_KLASORU) : app.isPackaged
  ? path.join(process.resourcesPath, 'web')
  : path.join(__dirname, '..', 'web');
const YEDEK_KLASORU = path.join(app.getPath('userData'), 'yedek');
const GUVENLI_YEDEK = path.join(YEDEK_KLASORU, 'guvenli-yedek.json');
const GUNLUK_YEDEK_SAYISI = 7;

function gunluge(...p) {
  try {
    fs.mkdirSync(app.getPath('userData'), { recursive: true });
    fs.appendFileSync(path.join(app.getPath('userData'), 'vetassist.log'), `[${new Date().toISOString()}] ${p.join(' ')}\n`);
  } catch { /* yok say */ }
}
// Beklenmeyen hata kullanıcıya hata penceresi açmasın, günlüğe yazılsın.
process.on('uncaughtException', (e) => gunluge('uncaughtException', e && e.stack || e));
process.on('unhandledRejection', (e) => gunluge('unhandledRejection', e && e.stack || e));

protocol.registerSchemesAsPrivileged([
  { scheme: SEMA, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }
]);

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const w = BrowserWindow.getAllWindows()[0];
    if (w) { if (w.isMinimized()) w.restore(); w.focus(); }
  });
}

// ---------- Yedek ----------
function guvenliYaz(dosya, icerik) {
  fs.mkdirSync(path.dirname(dosya), { recursive: true });
  const gecici = dosya + '.tmp';
  fs.writeFileSync(gecici, icerik, 'utf8');
  fs.renameSync(gecici, dosya);
}

function gunlukYedekAl(icerik) {
  const gun = new Date().toISOString().slice(0, 10);
  guvenliYaz(path.join(YEDEK_KLASORU, `yedek-${gun}.json`), icerik);
  const eskiler = fs.readdirSync(YEDEK_KLASORU)
    .filter((a) => /^yedek-\d{4}-\d{2}-\d{2}\.json$/.test(a))
    .sort()
    .reverse()
    .slice(GUNLUK_YEDEK_SAYISI);
  for (const a of eskiler) fs.rmSync(path.join(YEDEK_KLASORU, a), { force: true });
}

ipcMain.on('vet:yedek-oku', (e) => {
  try {
    e.returnValue = fs.existsSync(GUVENLI_YEDEK) ? fs.readFileSync(GUVENLI_YEDEK, 'utf8') : '';
  } catch (err) {
    gunluge('yedek-oku', err.message);
    e.returnValue = '';
  }
});

// Asıl veri anahtarları: bunlardan hiçbiri olmayan yedek "boş" sayılır.
const VERI_ANAHTARLARI = ['vetassist_inventory_v2', 'vetassist_sales_logs_v2', 'vetassist_parameters_v2', 'vetassist_archived_logs_v2'];
const veriVar = (nesne) => VERI_ANAHTARLARI.some((k) => typeof nesne[k] === 'string' && nesne[k].length > 2);

ipcMain.on('vet:yedek-yaz', (_e, json) => {
  try {
    const yeni = JSON.parse(json); // bozuk veri yazılmaz
    if (!yeni || typeof yeni !== 'object' || Array.isArray(yeni)) return;
    // Boş profil (ör. veriler silinmiş, geri yükleme yapılamamış) iyi yedeğin üzerine yazmasın.
    if (!veriVar(yeni) && fs.existsSync(GUVENLI_YEDEK)) {
      try {
        if (veriVar(JSON.parse(fs.readFileSync(GUVENLI_YEDEK, 'utf8')))) { gunluge('yedek-yaz', 'veri içermeyen yedek, mevcut dolu yedeğin üzerine yazılmadı'); return; }
      } catch { /* mevcut bozuksa yenisi yazılır */ }
    }
    guvenliYaz(GUVENLI_YEDEK, json);
    gunlukYedekAl(json);
  } catch (err) {
    gunluge('yedek-yaz', err.message);
  }
});

ipcMain.on('vet:surum', (e) => { e.returnValue = app.getVersion(); });

// ---------- WhatsApp paylaşımı ----------
// Görsel "Belgeler\VetAssist\Makbuzlar" klasörüne kaydedilir ve panoya kopyalanır;
// WhatsApp (masaüstü uygulaması varsa o, yoksa WhatsApp Web) açıklama metniyle açılır.
function toast(wc, mesaj) {
  wc.executeJavaScript(`window.app && window.app.showToast && window.app.showToast(${JSON.stringify(mesaj)}, 6000)`).catch(() => {});
}

ipcMain.on('vet:whatsapp-paylas', async (e, dataUrl, aciklama) => {
  try {
    const resim = nativeImage.createFromDataURL(dataUrl);
    if (resim.isEmpty()) throw new Error('görsel boş');
    const klasor = path.join(app.getPath('documents'), 'VetAssist', 'Makbuzlar');
    fs.mkdirSync(klasor, { recursive: true });
    const dosya = path.join(klasor, `VetAssist_Makbuz_${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}.jpg`);
    fs.writeFileSync(dosya, resim.toJPEG(92));
    await clipboard.write([new ClipboardItem({ 'image/png': new Blob([resim.toPNG()], { type: 'image/png' }) })]);

    const metin = encodeURIComponent(aciklama || '');
    const masaustuWA = app.getApplicationNameForProtocol('whatsapp://');
    if (process.env.VETASSIST_DIS_ACMA !== '1') {
      if (masaustuWA) await shell.openExternal(`whatsapp://send?text=${metin}`);
      else await shell.openExternal(`https://web.whatsapp.com/send?text=${metin}`);
    }
    toast(e.sender, '📋 Makbuz görseli panoya kopyalandı. WhatsApp\'ta sohbeti seçip Ctrl+V ile yapıştırın. Dosya: Belgeler\\VetAssist\\Makbuzlar');
  } catch (err) {
    gunluge('whatsapp-paylas', err.message);
    toast(e.sender, '⚠️ Makbuz paylaşılamadı: ' + err.message);
  }
});

// ---------- Pencere ----------
function dosyaYolu(istek) {
  const adres = new URL(istek.url);
  let yol = decodeURIComponent(adres.pathname);
  if (!yol || yol === '/') yol = '/index.html';
  const tam = path.normalize(path.join(WEB_KLASORU, yol));
  if (!tam.startsWith(WEB_KLASORU + path.sep)) return null; // klasör dışına çıkma yok
  return tam;
}

function pencereAc() {
  const gizli = process.env.VETASSIST_PENCERE_GIZLI === '1';
  const pencere = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 420,
    minHeight: 600,
    show: false,
    title: 'VetAssist',
    icon: path.join(WEB_KLASORU, 'icon-512.png'),
    backgroundColor: '#0f172a',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false
    }
  });

  // Dış bağlantılar (WhatsApp, Bakanlık siteleri vb.) varsayılan tarayıcıda açılır.
  pencere.webContents.setWindowOpenHandler(({ url }) => {
    if (/^(https?:|mailto:|tel:|whatsapp:)/i.test(url) && process.env.VETASSIST_DIS_ACMA !== '1') shell.openExternal(url);
    return { action: 'deny' };
  });
  pencere.webContents.on('will-navigate', (ev, url) => {
    if (!url.startsWith(`${SEMA}://vetassist/`)) {
      ev.preventDefault();
      if (/^https?:/i.test(url) && process.env.VETASSIST_DIS_ACMA !== '1') shell.openExternal(url);
    }
  });

  pencere.once('ready-to-show', () => { if (!gizli) pencere.show(); });
  // Paket doğrulaması: VETASSIST_EKRAN_GORUNTUSU=<png yolu> verilirse yüklemeden sonra görüntü alınır ve çıkılır.
  if (process.env.VETASSIST_EKRAN_GORUNTUSU) {
    pencere.webContents.once('did-finish-load', () => setTimeout(async () => {
      try {
        const img = await pencere.webContents.capturePage();
        fs.writeFileSync(process.env.VETASSIST_EKRAN_GORUNTUSU, img.toPNG());
        const durum = await pencere.webContents.executeJavaScript("JSON.stringify({ app: !!window.app, stok: window.stockManager ? window.stockManager.getAll().length : -1, dil: window.i18n && window.i18n.getLanguage(), surum: window.vetDesktop && window.vetDesktop.surum() })");
        fs.writeFileSync(process.env.VETASSIST_EKRAN_GORUNTUSU + '.json', durum);
      } catch (err) { gunluge('ekran-goruntusu', err.message); }
      app.quit();
    }, 2500));
  }
  pencere.loadURL(KOK_ADRES);
  return pencere;
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);

  protocol.handle(SEMA, (istek) => {
    const tam = dosyaYolu(istek);
    if (!tam || !fs.existsSync(tam)) return new Response('Bulunamadı', { status: 404 });
    return net.fetch(pathToFileURL(tam).toString());
  });

  const ses = session.defaultSession;
  // Kamera (karekod okuma) ve pano izni yalnız uygulamanın kendi sayfasına.
  ses.setPermissionRequestHandler((wc, izin, cb) => {
    const kendi = wc.getURL().startsWith(`${SEMA}://vetassist/`);
    cb(kendi && ['media', 'clipboard-sanitized-write', 'clipboard-read', 'notifications'].includes(izin));
  });
  // Google Sheets CSV'si doğrudan okunabilsin (aracı CORS servisine veri gitmesin).
  ses.webRequest.onHeadersReceived(
    { urls: ['https://docs.google.com/*', 'https://*.googleusercontent.com/*'] },
    (ayr, cb) => {
      const basliklar = {};
      for (const [k, v] of Object.entries(ayr.responseHeaders || {})) {
        if (k.toLowerCase() !== 'access-control-allow-origin') basliklar[k] = v;
      }
      basliklar['Access-Control-Allow-Origin'] = ['*'];
      cb({ responseHeaders: basliklar });
    }
  );

  const anaPencere = pencereAc();
  // Otomatik güncelleme (yalnız paketlenmiş sürümde; ayrıntı guncelleme.cjs)
  require('./guncelleme.cjs')({ app, ipcMain, gunluge, pencereAl: () => anaPencere });
});

app.on('before-quit', () => {
  try { session.defaultSession.flushStorageData(); } catch { /* yok say */ }
});

app.on('window-all-closed', () => app.quit());
