/* ==========================================================================
   VetAssist — Ortak veri kaynağı (VET-011)
   Telefon ve masaüstü aynı kaynağa bağlanınca stok, satış geçmişi ve arşiv
   iki cihazda da aynı olur. Kaynak kullanıcının kendi hesabıdır; geliştiriciye
   veri gitmez. Şimdilik bağdaştırıcı: Firebase (Cloud Firestore).

   İlkeler
   - Yerel depo (localStorage) önbellek olarak kalır; uygulama internetsiz açılır.
   - Stok sayısı bulutta tutulur. Cihaz mutlak sayı yazmaz, fark (+/- adet) gönderir
     (Firestore increment) → iki cihaz aynı anda değiştirse de sayı kaybolmaz.
   - İnternet yokken yazmalar Firestore'un cihaz içi kuyruğunda bekler.
   - Firestore yolu: isletmeler/{uid}/{urunler|satislar|arsiv}/{kimlik}
   ========================================================================== */

const VET_FIREBASE_AYAR = 'vetassist_firebase_config_v1';
const VET_FIREBASE_BAGLI_UID = 'vetassist_firebase_bagli_uid_v1';
const VET_FIREBASE_ONCESI_YEDEK = 'vetassist_firebase_oncesi_yedek_v1';
// Yalnız testler için: "firestoreHost:port,authHost:port" (Firebase yerel test ortamı)
const VET_FIREBASE_TEST_ORTAMI = 'vetassist_firebase_emulator_v1';

const VET_FIREBASE_KURALLARI = `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /isletmeler/{uid}/{document=**} {
      allow read, write: if request.auth != null && request.auth.uid == uid;
    }
  }
}`;

const URUN_ALANLARI = ['name', 'unitCost', 'minStock', 'category', 'expiryDate', 'sku', 'syncraId', 'sira'];

class VeriKaynagi {
  constructor() {
    this.sdk = null;
    this.app = null;
    this.auth = null;
    this.db = null;
    this.kullanici = null;
    this.abonelikler = [];
    this.taban = { urunler: new Map(), satislar: new Map(), arsiv: new Map() };
    this.hazir = { urunler: false, satislar: false, arsiv: false };
    this.bekleyenYazma = { urunler: false, satislar: false, arsiv: false };
    this.buluttan = { urunler: true, satislar: true, arsiv: true };
    this.uyguluyor = false;
    this.sonHata = '';
    this.baslatiliyor = null;
  }

  // ---------- Ayar ----------
  static ayarKodunuCoz(metin) {
    const s = String(metin || '');
    const al = (anahtar) => {
      const m = s.match(new RegExp('["\']?' + anahtar + '["\']?\\s*:\\s*["\']([^"\']+)["\']'));
      return m ? m[1].trim() : '';
    };
    const ayar = {
      apiKey: al('apiKey'),
      authDomain: al('authDomain'),
      projectId: al('projectId'),
      storageBucket: al('storageBucket'),
      messagingSenderId: al('messagingSenderId'),
      appId: al('appId')
    };
    if (!ayar.apiKey || !ayar.projectId) return null;
    if (!ayar.authDomain) ayar.authDomain = ayar.projectId + '.firebaseapp.com';
    Object.keys(ayar).forEach(k => { if (!ayar[k]) delete ayar[k]; });
    return ayar;
  }

  ayar() {
    try { return JSON.parse(localStorage.getItem(VET_FIREBASE_AYAR) || 'null'); } catch (e) { return null; }
  }

  etkinMi() {
    return localStorage.getItem('vetassist_sync_mode_v2') === 'firebase' && !!this.ayar();
  }

  // ---------- Firebase'i başlat ----------
  sdkYukle() {
    if (window.VetFirebase) return Promise.resolve(window.VetFirebase);
    return new Promise((coz, reddet) => {
      const s = document.createElement('script');
      s.src = 'vendor/firebase-vet.min.js';
      s.onload = () => window.VetFirebase ? coz(window.VetFirebase) : reddet(new Error('Firebase kütüphanesi yüklenemedi'));
      s.onerror = () => reddet(new Error('Firebase kütüphanesi bulunamadı'));
      document.head.appendChild(s);
    });
  }

  async hazirla() {
    if (this.db) return;
    if (this.baslatiliyor) return this.baslatiliyor;
    this.baslatiliyor = (async () => {
      const ayar = this.ayar();
      if (!ayar) throw new Error('Firebase ayar kodu girilmedi');
      const F = this.sdk = await this.sdkYukle();
      this.app = F.initializeApp(ayar, 'vetassist');
      try {
        this.auth = F.initializeAuth(this.app, { persistence: [F.indexedDBLocalPersistence, F.browserLocalPersistence] });
      } catch (e) {
        this.auth = F.getAuth(this.app);
      }
      try {
        this.db = F.initializeFirestore(this.app, { localCache: F.persistentLocalCache(), ignoreUndefinedProperties: true });
      } catch (e) {
        console.warn('Firestore kalıcı önbellek açılamadı, bellek önbelleği kullanılıyor:', e);
        this.db = F.initializeFirestore(this.app, { localCache: F.memoryLocalCache(), ignoreUndefinedProperties: true });
      }
      const test = localStorage.getItem(VET_FIREBASE_TEST_ORTAMI);
      if (test) {
        const [fs, au] = test.split(',');
        const [fh, fp] = fs.split(':');
        F.connectFirestoreEmulator(this.db, fh, parseInt(fp, 10));
        if (au) F.connectAuthEmulator(this.auth, 'http://' + au, { disableWarnings: true });
      }
      F.onAuthStateChanged(this.auth, (k) => this.oturumDegisti(k));
    })();
    try { await this.baslatiliyor; } finally { this.baslatiliyor = null; }
  }

  /** Uygulama açılışında: Firebase seçiliyse oturumu ve canlı eşitlemeyi başlatır. */
  async baslat() {
    if (!this.etkinMi()) { this.durumuGoster(); return; }
    try {
      await this.hazirla();
    } catch (e) {
      this.sonHata = this.hataMetni(e);
      this.durumuGoster();
    }
  }

  async oturumDegisti(k) {
    this.kullanici = k || null;
    this.oturumBilindi = true;
    if (!k) { this.dinlemeyiDurdur(); this.durumuGoster(); return; }
    // İlk bağlanmada (giris) eşitleme tamamlandıktan sonra dinleme başlar
    if (localStorage.getItem(VET_FIREBASE_BAGLI_UID) === k.uid && this.etkinMi()) this.dinlemeyeBasla();
    this.durumuGoster();
  }

  // ---------- Giriş / bağlantı ----------
  /** yeniHesap=true: hesap oluşturur. İlk bağlanmada bulut boşsa bu cihazın verisi yüklenir, doluysa buluttaki alınır. */
  async baglan({ ayarMetni, eposta, sifre, yeniHesap }) {
    const ayar = VeriKaynagi.ayarKodunuCoz(ayarMetni);
    if (!ayar) throw new Error('Ayar kodu okunamadı. Firebase\'deki "firebaseConfig = { ... }" bloğunun tamamını yapıştırın (apiKey ve projectId gerekli).');
    if (!eposta || !sifre) throw new Error('E-posta ve şifre girin.');
    const onceki = this.ayar();
    if (onceki && (onceki.projectId !== ayar.projectId || onceki.apiKey !== ayar.apiKey)) await this.kapat();
    localStorage.setItem(VET_FIREBASE_AYAR, JSON.stringify(ayar));
    await this.hazirla();
    const F = this.sdk;
    try {
      const sonuc = yeniHesap
        ? await F.createUserWithEmailAndPassword(this.auth, eposta.trim(), sifre)
        : await F.signInWithEmailAndPassword(this.auth, eposta.trim(), sifre);
      this.kullanici = sonuc.user;
    } catch (e) {
      throw new Error(this.hataMetni(e));
    }
    let yon;
    try {
      yon = await this.ilkEsitleme(this.kullanici.uid);
    } catch (e) {
      throw new Error(this.hataMetni(e));
    }
    localStorage.setItem(VET_FIREBASE_BAGLI_UID, this.kullanici.uid);
    localStorage.setItem('vetassist_sync_mode_v2', 'firebase');
    this.sonHata = '';
    this.dinlemeyeBasla();
    if (window.app && typeof window.app.renderSyncModeUI === 'function') window.app.renderSyncModeUI();
    this.durumuGoster();
    return yon;
  }

  async ilkEsitleme(uid) {
    const F = this.sdk;
    const kok = (ad) => F.collection(this.db, 'isletmeler', uid, ad);
    const [u, s, a] = await Promise.all(['urunler', 'satislar', 'arsiv'].map(ad => F.getDocsFromServer(kok(ad))));
    if (u.empty && s.empty && a.empty) {
      await this.hepsiniYukle(uid);
      return 'yuklendi';
    }
    // Bulutta veri var: bu cihazdaki veri buluttakiyle değişecek → önce cihaz içi yedek
    try {
      localStorage.setItem(VET_FIREBASE_ONCESI_YEDEK, JSON.stringify({
        alindi: Date.now(),
        inventory: window.stockManager ? window.stockManager.getAll() : [],
        logs: window.logManager ? window.logManager.getAll() : [],
        archived: window.logManager ? window.logManager.getArchived() : []
      }));
    } catch (e) { console.warn('Bağlantı öncesi yedek yazılamadı:', e); }
    return 'buluttan';
  }

  async hepsiniYukle(uid) {
    const F = this.sdk;
    const islemler = [];
    const urunler = window.stockManager ? window.stockManager.getAll() : [];
    urunler.forEach((item, i) => {
      if (item.sira === undefined) item.sira = i;
      islemler.push(['urunler', item.id, { ...this.urunVerisi(item), currentStock: this.sayi(item.currentStock) }]);
    });
    (window.logManager ? window.logManager.getAll() : []).forEach(l => islemler.push(['satislar', l.id, this.temiz(l)]));
    (window.logManager ? window.logManager.getArchived() : []).forEach(b => islemler.push(['arsiv', b.batchId, this.temiz(b)]));
    for (let i = 0; i < islemler.length; i += 400) {
      const batch = F.writeBatch(this.db);
      islemler.slice(i, i + 400).forEach(([ad, id, veri]) => batch.set(F.doc(this.db, 'isletmeler', uid, ad, String(id)), veri));
      await batch.commit();
    }
    if (window.stockManager) localStorage.setItem(window.stockManager.storageKey, JSON.stringify(urunler));
  }

  async kapat() {
    this.dinlemeyiDurdur();
    if (this.auth && this.sdk) { try { await this.sdk.signOut(this.auth); } catch (e) { /* önemsiz */ } }
    if (this.db && this.sdk) { try { await this.sdk.terminate(this.db); } catch (e) { /* önemsiz */ } }
    if (this.app && this.sdk) { try { await this.sdk.deleteApp(this.app); } catch (e) { /* önemsiz */ } }
    this.app = this.auth = this.db = null;
    this.kullanici = null;
  }

  /** Bağlantıyı keser: bu cihazdaki veri yerinde kalır, yalnız yerel çalışmaya döner. */
  async baglantiyiKes() {
    await this.kapat();
    localStorage.removeItem(VET_FIREBASE_BAGLI_UID);
    localStorage.setItem('vetassist_sync_mode_v2', 'sheets');
    if (window.app && typeof window.app.renderSyncModeUI === 'function') window.app.renderSyncModeUI();
    this.durumuGoster();
  }

  // ---------- Canlı dinleme (bulut → cihaz) ----------
  dinlemeyeBasla() {
    if (!this.kullanici || !this.db || this.abonelikler.length) return;
    const F = this.sdk;
    const uid = this.kullanici.uid;
    ['urunler', 'satislar', 'arsiv'].forEach(ad => {
      const ref = F.collection(this.db, 'isletmeler', uid, ad);
      const kapat = F.onSnapshot(ref, { includeMetadataChanges: true }, (snap) => {
        this.bekleyenYazma[ad] = snap.metadata.hasPendingWrites;
        this.buluttan[ad] = !snap.metadata.fromCache;
        if (snap.docChanges().length || !this.hazir[ad]) this.uygula(ad, snap);
        this.hazir[ad] = true;
        this.durumuGoster();
      }, (hata) => {
        this.sonHata = this.hataMetni(hata);
        this.durumuGoster();
      });
      this.abonelikler.push(kapat);
    });
  }

  dinlemeyiDurdur() {
    this.abonelikler.forEach(k => { try { k(); } catch (e) { /* önemsiz */ } });
    this.abonelikler = [];
    this.hazir = { urunler: false, satislar: false, arsiv: false };
    this.taban = { urunler: new Map(), satislar: new Map(), arsiv: new Map() };
  }

  uygula(ad, snap) {
    const kayitlar = snap.docs.map(d => ({ id: d.id, veri: d.data() }));
    this.uyguluyor = true;
    try {
      if (ad === 'urunler' && window.stockManager) {
        const items = kayitlar.map(({ id, veri }) => ({
          id,
          syncraId: veri.syncraId || null,
          sku: veri.sku || null,
          name: veri.name || '',
          unitCost: this.sayi(veri.unitCost),
          currentStock: this.sayi(veri.currentStock),
          minStock: this.sayi(veri.minStock),
          category: veri.category || 'Genel',
          expiryDate: typeof parseExpiryDate === 'function' ? parseExpiryDate(veri.expiryDate) : (veri.expiryDate || null),
          sira: veri.sira !== undefined ? veri.sira : 0
        })).sort((a, b) => (a.sira - b.sira) || a.name.localeCompare(b.name, 'tr'));
        this.taban.urunler = new Map(items.map(i => [i.id, { ...this.urunVerisi(i), currentStock: i.currentStock }]));
        window.stockManager.inventory = items;
        window.stockManager.saveInventory();
        window.stockManager.renderUI();
      } else if (ad === 'satislar' && window.logManager) {
        const logs = kayitlar.map(k => k.veri).sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
        this.taban.satislar = new Map(logs.map(l => [l.id, JSON.stringify(this.temiz(l))]));
        window.logManager.logs = logs;
        window.logManager.saveLogs();
        window.logManager.renderUI();
      } else if (ad === 'arsiv' && window.logManager) {
        const arsiv = kayitlar.map(k => k.veri).sort((a, b) => (b.archivedAt || 0) - (a.archivedAt || 0));
        this.taban.arsiv = new Map(arsiv.map(b => [b.batchId, JSON.stringify(this.temiz(b))]));
        window.logManager.archivedLogs = arsiv;
        window.logManager.saveArchivedLogs();
      }
    } finally {
      this.uyguluyor = false;
    }
  }

  // ---------- Yerel değişiklik (cihaz → bulut) ----------
  /** stockManager.saveInventory / logManager.saveLogs / saveArchivedLogs sonunda çağrılır. */
  yerelDegisti(ad) {
    if (this.uyguluyor || !this.kullanici || !this.db || !this.hazir[ad] || !this.etkinMi()) return;
    try {
      if (ad === 'urunler') this.urunleriGonder();
      else if (ad === 'satislar') this.listeyiGonder('satislar', window.logManager.getAll(), 'id');
      else if (ad === 'arsiv') this.listeyiGonder('arsiv', window.logManager.getArchived(), 'batchId');
    } catch (e) {
      console.error('Buluta gönderim hazırlanamadı:', e);
    }
  }

  urunleriGonder() {
    const F = this.sdk;
    const uid = this.kullanici.uid;
    const taban = this.taban.urunler;
    const yerel = window.stockManager.getAll();
    const batch = F.writeBatch(this.db);
    let n = 0;
    const gorulen = new Set();
    yerel.forEach(item => {
      if (item.sira === undefined) item.sira = Date.now() + n;
      const id = String(item.id);
      gorulen.add(id);
      const ref = F.doc(this.db, 'isletmeler', uid, 'urunler', id);
      const veri = this.urunVerisi(item);
      const stok = this.sayi(item.currentStock);
      const t = taban.get(id);
      if (!t) {
        batch.set(ref, { ...veri, currentStock: stok });
        n++;
      } else {
        const degisen = {};
        URUN_ALANLARI.forEach(k => { if (veri[k] !== t[k]) degisen[k] = veri[k]; });
        const fark = Math.round((stok - t.currentStock) * 1000) / 1000;
        if (fark !== 0) degisen.currentStock = F.increment(fark);
        if (Object.keys(degisen).length) { batch.update(ref, degisen); n++; }
      }
      taban.set(id, { ...veri, currentStock: stok });
    });
    Array.from(taban.keys()).forEach(id => {
      if (!gorulen.has(id)) {
        batch.delete(F.doc(this.db, 'isletmeler', uid, 'urunler', id));
        taban.delete(id);
        n++;
      }
    });
    if (n) this.gonder(batch);
  }

  listeyiGonder(ad, liste, anahtar) {
    const F = this.sdk;
    const uid = this.kullanici.uid;
    const taban = this.taban[ad];
    const batch = F.writeBatch(this.db);
    let n = 0;
    const gorulen = new Set();
    liste.forEach(kayit => {
      const id = String(kayit[anahtar]);
      gorulen.add(id);
      const veri = this.temiz(kayit);
      const metin = JSON.stringify(veri);
      if (taban.get(id) !== metin) {
        batch.set(F.doc(this.db, 'isletmeler', uid, ad, id), veri);
        taban.set(id, metin);
        n++;
      }
    });
    Array.from(taban.keys()).forEach(id => {
      if (!gorulen.has(id)) {
        batch.delete(F.doc(this.db, 'isletmeler', uid, ad, id));
        taban.delete(id);
        n++;
      }
    });
    if (n) this.gonder(batch);
  }

  gonder(batch) {
    // İnternet yoksa söz tamamlanmaz; yazma cihazdaki Firestore kuyruğunda bekler ve bağlantı gelince gider.
    batch.commit().catch(e => {
      this.sonHata = this.hataMetni(e);
      this.durumuGoster();
      console.error('Firebase yazma hatası:', e);
    });
  }

  // ---------- Yardımcılar ----------
  urunVerisi(item) {
    return {
      name: item.name || '',
      unitCost: this.sayi(item.unitCost),
      minStock: this.sayi(item.minStock),
      category: item.category || 'Genel',
      expiryDate: item.expiryDate || null,
      sku: item.sku || null,
      syncraId: item.syncraId || null,
      sira: item.sira !== undefined ? item.sira : 0
    };
  }

  sayi(v) {
    const n = parseFloat(v);
    return isNaN(n) ? 0 : n;
  }

  /** Firestore undefined/işlev kabul etmez: düz JSON kopyası. */
  temiz(nesne) {
    return JSON.parse(JSON.stringify(nesne));
  }

  hataMetni(e) {
    const kod = (e && e.code) || '';
    const mesaj = (e && e.message) || String(e);
    const tablo = {
      'auth/invalid-credential': 'E-posta veya şifre hatalı.',
      'auth/wrong-password': 'Şifre hatalı.',
      'auth/user-not-found': 'Bu e-postayla hesap yok. İlk cihazda "Hesap oluştur ve bağlan" kullanın.',
      'auth/email-already-in-use': 'Bu e-postayla hesap zaten var. "Giriş yap ve bağlan" kullanın.',
      'auth/weak-password': 'Şifre en az 6 karakter olmalı.',
      'auth/invalid-email': 'E-posta adresi geçersiz.',
      'auth/operation-not-allowed': 'Firebase\'de E-posta/Şifre girişi açık değil (rehberde 4. adım).',
      'auth/configuration-not-found': 'Firebase\'de Authentication başlatılmamış (rehberde 4. adım).',
      'auth/network-request-failed': 'İnternet bağlantısı yok veya Firebase\'e ulaşılamıyor.',
      'auth/too-many-requests': 'Çok fazla deneme. Biraz bekleyip tekrar deneyin.',
      'auth/api-key-not-valid.-please-pass-a-valid-api-key.': 'Ayar kodundaki apiKey geçersiz.',
      'permission-denied': 'Firestore kuralları erişime izin vermiyor (rehberde 3. adım: kuralları yapıştırıp yayınlayın).',
      'unavailable': 'Firebase\'e şu an ulaşılamıyor; değişiklikler internet gelince gönderilecek.',
      'failed-precondition': 'Firestore veritabanı oluşturulmamış olabilir (rehberde 2. adım).',
      'not-found': 'Firestore veritabanı bulunamadı (rehberde 2. adım: veritabanını oluşturun).'
    };
    if (tablo[kod]) return tablo[kod];
    if (/database \(default\) does not exist|NOT_FOUND/i.test(mesaj)) return tablo['not-found'];
    if (/api-key-not-valid|API key not valid/i.test(mesaj)) return 'Ayar kodundaki apiKey geçersiz.';
    return mesaj;
  }

  durum() {
    const ayar = this.ayar();
    const bagli = !!(this.kullanici && localStorage.getItem(VET_FIREBASE_BAGLI_UID) === this.kullanici.uid);
    const bekleyen = Object.values(this.bekleyenYazma).some(Boolean);
    const cevrimici = Object.values(this.buluttan).every(Boolean);
    return {
      secili: localStorage.getItem('vetassist_sync_mode_v2') === 'firebase',
      ayarVar: !!ayar,
      projectId: ayar ? ayar.projectId : '',
      eposta: this.kullanici ? this.kullanici.email : '',
      bagli,
      hazir: Object.values(this.hazir).every(Boolean),
      bekleyen,
      cevrimici,
      hata: this.sonHata
    };
  }

  durumMetni() {
    const d = this.durum();
    if (!d.secili || !d.ayarVar) return { sinif: 'kapali', metin: 'Bağlı değil. Bu cihaz yalnız kendi verisiyle çalışıyor.' };
    if (d.hata && !d.bagli) return { sinif: 'hata', metin: '⚠️ ' + d.hata };
    if (!d.eposta) return this.oturumBilindi
      ? { sinif: 'hata', metin: `Proje: ${d.projectId} • Oturum kapalı: e-posta ve şifreyle "Giriş yap ve bağlan".` }
      : { sinif: 'bekliyor', metin: `Proje: ${d.projectId} • Oturum açılıyor…` };
    let metin = `✅ Bağlı: ${d.eposta} • Proje: ${d.projectId}`;
    if (!d.hazir) metin += ' • veriler alınıyor…';
    else if (d.bekleyen) metin += ' • ⏳ gönderilmeyi bekleyen değişiklik var (internet gelince gider)';
    else if (!d.cevrimici) metin += ' • çevrimdışı (son alınan veriler gösteriliyor)';
    else metin += ' • eşit';
    if (d.hata) metin += ' • ⚠️ ' + d.hata;
    return { sinif: d.hata ? 'hata' : 'bagli', metin };
  }

  durumuGoster() {
    const el = document.getElementById('firebaseStatus');
    if (el) {
      const { sinif, metin } = this.durumMetni();
      el.textContent = metin;
      el.className = 'fb-status fb-status-' + sinif;
    }
    const kes = document.getElementById('btnFirebaseDisconnect');
    if (kes) kes.style.display = this.durum().secili && this.durum().ayarVar ? '' : 'none';
  }

  // ---------- Ayarlar ekranı ----------
  arayuzuBagla() {
    const kurallar = document.getElementById('firebaseRulesText');
    if (kurallar) kurallar.textContent = VET_FIREBASE_KURALLARI;
    const ayarGirdi = document.getElementById('firebaseConfigInput');
    const ayar = this.ayar();
    if (ayarGirdi && ayar && !ayarGirdi.value) ayarGirdi.value = JSON.stringify(ayar, null, 2);
    const toast = (m) => window.app && window.app.showToast ? window.app.showToast(m) : console.log(m);

    const kopyala = document.getElementById('btnFirebaseCopyRules');
    if (kopyala) kopyala.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(VET_FIREBASE_KURALLARI);
        toast('📋 Kurallar panoya kopyalandı. Firebase\'de Kurallar sekmesine yapıştırıp "Yayınla"ya basın.');
      } catch (e) {
        const r = document.createRange();
        if (kurallar) { r.selectNodeContents(kurallar); const s = window.getSelection(); s.removeAllRanges(); s.addRange(r); }
        toast('Metni seçtim; Ctrl+C ile kopyalayın.');
      }
    });

    const calistir = (yeniHesap) => async () => {
      const dugmeler = ['btnFirebaseCreate', 'btnFirebaseLogin'].map(id => document.getElementById(id)).filter(Boolean);
      dugmeler.forEach(b => { b.disabled = true; });
      const el = document.getElementById('firebaseStatus');
      if (el) { el.textContent = 'Bağlanılıyor…'; el.className = 'fb-status fb-status-bekliyor'; }
      try {
        const yon = await this.baglan({
          ayarMetni: ayarGirdi ? ayarGirdi.value : '',
          eposta: (document.getElementById('firebaseEmail') || {}).value || '',
          sifre: (document.getElementById('firebasePassword') || {}).value || '',
          yeniHesap
        });
        const sifreEl = document.getElementById('firebasePassword');
        if (sifreEl) sifreEl.value = '';
        toast(yon === 'yuklendi'
          ? '🔥 Firebase bağlandı. Bu cihazdaki stok ve geçmiş buluta yüklendi.'
          : '🔥 Firebase bağlandı. Buluttaki stok ve geçmiş bu cihaza alındı (önceki veri cihazda yedeklendi).');
      } catch (e) {
        this.sonHata = e.message || String(e);
        this.durumuGoster();
        toast('⚠️ ' + this.sonHata);
      } finally {
        dugmeler.forEach(b => { b.disabled = false; });
      }
    };
    const olustur = document.getElementById('btnFirebaseCreate');
    if (olustur) olustur.addEventListener('click', calistir(true));
    const giris = document.getElementById('btnFirebaseLogin');
    if (giris) giris.addEventListener('click', calistir(false));
    const kes = document.getElementById('btnFirebaseDisconnect');
    if (kes) kes.addEventListener('click', async () => {
      await this.baglantiyiKes();
      toast('Firebase bağlantısı kesildi. Bu cihazdaki veri yerinde kaldı; yalnız yerel çalışıyor.');
    });
    window.addEventListener('online', () => this.durumuGoster());
    window.addEventListener('offline', () => this.durumuGoster());
    this.durumuGoster();
  }
}

window.vetKaynak = new VeriKaynagi();
