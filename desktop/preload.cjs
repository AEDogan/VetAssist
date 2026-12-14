'use strict';
// VetAssist masaüstü köprüsü.
// web/ kodu Android'de window.AndroidBridge üzerinden yerel işlevlere ulaşır.
// Masaüstünde aynı adlarla aynı işlevler sunulur; böylece web/ kodu değişmeden çalışır.
const { contextBridge, ipcRenderer } = require('electron');

// Masaüstünde ilk açılış dili sistem dilinden (web/ varsayılanı her zaman 'en').
// localStorage sayfa ile ortaktır ve bu kod sayfa betiklerinden önce çalışır.
try {
  if (!localStorage.getItem('vetassist_lang')) {
    localStorage.setItem('vetassist_lang', String(navigator.language || '').toLowerCase().startsWith('tr') ? 'tr' : 'en');
  }
} catch { /* yok say */ }

contextBridge.exposeInMainWorld('AndroidBridge', {
  // Android'deki gibi eşzamanlı: yedek metnini döndürür (yoksa boş metin).
  loadSecureBackup: () => {
    try { return ipcRenderer.sendSync('vet:yedek-oku') || ''; } catch { return ''; }
  },
  saveSecureBackup: (json) => {
    if (typeof json === 'string' && json.length < 50 * 1024 * 1024) ipcRenderer.send('vet:yedek-yaz', json);
  },
  shareImageToWhatsApp: (dataUrl, caption) => {
    if (typeof dataUrl === 'string' && dataUrl.startsWith('data:image/')) {
      ipcRenderer.send('vet:whatsapp-paylas', dataUrl, typeof caption === 'string' ? caption : '');
    }
  }
});

// Masaüstüne özgü bilgiler (web/ kodu ileride modül bayrağı için kullanır).
contextBridge.exposeInMainWorld('vetDesktop', {
  platform: 'desktop',
  surum: () => ipcRenderer.sendSync('vet:surum'),
  // Otomatik güncelleme: durum → { asama: kapali|bos|denetleniyor|guncel|indiriliyor|hazir|cevrimdisi|hata, mevcut, yeni, yuzde, hata }
  guncelleme: {
    durum: () => ipcRenderer.invoke('vet:guncelleme-durum'),
    denetle: () => ipcRenderer.invoke('vet:guncelleme-denetle'),
    kur: () => ipcRenderer.invoke('vet:guncelleme-kur'),
    dinle: (cb) => {
      if (typeof cb !== 'function') return;
      ipcRenderer.on('vet:guncelleme', (_e, d) => cb(d));
    }
  }
});
