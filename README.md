# 🐾 VetAssist v1.0.20 - Field Veterinary Assistant / Saha Veteriner Hekim Asistanı

<div align="center">

[![Android 16 Ready](https://img.shields.io/badge/Android%2016-Target%20SDK%2036-brightgreen.svg)](https://developer.android.com)
[![Google AdMob](https://img.shields.io/badge/AdMob-Integrated-blue.svg)](https://admob.google.com)
[![License: Proprietary](https://img.shields.io/badge/License-Proprietary-orange.svg)]()
[![Language: EN | TR](https://img.shields.io/badge/Language-EN%20%7C%20TR-blueviolet.svg)]()

[🇬🇧 English](#-english) &nbsp;|&nbsp; [🇹🇷 Türkçe](#-türkçe)

</div>

---

# 🇬🇧 English

**VetAssist** is a modern, high-performance Android and Web application designed specifically for field veterinarians and clinical practitioners. It empowers vets to perform real-time medication and treatment cost calculations, apply dynamic profit margins and mileage travel fees, track clinical inventory, seamlessly verify ITS / e-prescriptions, and generate professional, branded JPG receipts shared directly via WhatsApp.

### 🌟 Key Features
1. **Dynamic Pricing & Cost Engine:**
   * Two operational modes: **Treatment** (hidden internal cost breakdown, clean client total) and **Quote** (itemized breakdown).
   * Dynamic profit margin (%), mileage/distance travel fees, and clinic fixed overhead distribution.
2. **📸 Visual Receipt Generator (JPG Receipt Engine):**
   * Generates high-resolution, branded clinical JPG receipt slips with a single tap.
   * Direct 1-tap sharing via WhatsApp as an image slip or clean formatted text receipt.
3. **🔄 Google Sheets Stock Sync & 🎬 Rewarded Video Ads:**
   * Synchronizes medication and clinic supply inventory from a published Google Sheets CSV.
   * Cloud sync action is supported via Google AdMob Rewarded Video Ads.
4. **📢 Google AdMob Integration:**
   * Bottom adaptive sticky banner (Banner #1).
   * In-feed sponsored glassmorphism card in Stock inventory (Banner #2).
   * In-feed sponsored card in Logs / History timeline (Banner #3).
   * Rewarded Video Ads for cloud inventory sync and developer support.
5. **🛡️ Automated Code Obfuscation & Minification:**
   * Web assets, business logic, and scripts are automatically obfuscated, minified, and hardened during production APK/AAB compilation.
6. **🌐 Full Bilingual Support:**
   * Seamless English and Turkish localization with instantaneous dynamic language switching.
7. **⚡ 100% Offline Capability:**
   * Operates completely offline without internet connectivity in rural barns, stables, and remote areas.

---

### 📁 Directory Structure
```text
C:\Projeler\VetAssist-Projesi\VetAssist\
├── web\                      # Web Source Code & UI (HTML, JS, CSS, Assets)
│   ├── index.html            # Main UI, responsive tabs & Cupertino design system
│   ├── styles.css            # Glassmorphism, Sunlight & iOS themes
│   ├── app.js                # Core state controller & reactive calculation engine
│   ├── stock.js              # Inventory management & Google Sheets CSV sync
│   ├── parameters.js         # Cost, mileage and profit margin parameters
│   ├── receipt.js            # High-resolution JPG receipt generation engine
│   ├── logs.js               # Sales, treatments, and quotes audit logs
│   ├── i18n.js               # Bilingual localization engine (English / Turkish)
│   ├── manifest.json         # PWA configuration
│   └── assets                # Icons, logos, and graphics
│
├── android\                  # Android Native Wrapper & Compilation Layer
│   ├── AndroidManifest.xml   # Target SDK 36 (Android 16), Permissions & AdMob ID
│   ├── src\                  # MainActivity.java, AppFileProvider.java
│   ├── res\                  # XML resources, styles, strings.xml
│   ├── admob_libs\           # Google Play Services Ads SDK
│   ├── sahaveteriner_release.keystore # Production Release Signing Key
│   ├── minify_assets.js      # Asset minification & obfuscation script
│   └── build_all.ps1         # ⚡ 1-Click Release APK & Play Store AAB Build Pipeline
│
├── releases\                 # Versioned Production Bundles (AAB, APK & Assets)
│   └── VetAssist_PlayStore_GUNCEL_Surum32\
│
└── README.md                 # Project Documentation
```

---

### ⚡ 1-Click Build Pipeline
```powershell
powershell -ExecutionPolicy Bypass -File "C:\Projeler\VetAssist-Projesi\VetAssist\android\build_all.ps1"
```

### 🔑 Signing Keystore Info
* **Alias:** `sahaveteriner` | **Target SDK:** `36 (Android 16)`

---

# 🇹🇷 Türkçe

**VetAssist**, saha veteriner hekimlerinin reçete/maliyet hesaplamalarını anında yapmasını, dinamik kâr marjı ve kilometre ücreti uygulamasını, klinik stok takibi yapmasını, İTS ve e-reçete süreçlerini yönetmesini ve WhatsApp üzerinden profesyonel görsel adisyon (JPG makbuz) paylaşmasını sağlayan modern bir Android ve Web uygulamasıdır.

### 🌟 Temel Özellikler
1. **Dinamik Maliyet & Fiyat Motoru:**
   * Tedavi (maliyet gizli, net fiyatlı) ve Teklif (kalem kalem detaylı) modları.
   * Dinamik kâr marjı (%), KM başı yol ücreti ve sabit klinik gider giydirme.
2. **📸 Görsel Adisyon (JPG Makbuz) Motoru:**
   * Tek tıkla veteriner klinik başlıklı, şık ve yüksek çözünürlüklü JPG adisyon görseli üretir.
   * WhatsApp üzerinden yetiştiriciye/çiftçiye tek tuşla görsel veya metin olarak gönderilir.
3. **🔄 Google Sheets Stok Senkronizasyonu & 🎬 Ödüllü Video Reklam:**
   * Google Sheets CSV bağlantısıyla tek tıkla tüm klinik ilaç ve malzeme stoklarını eşitler.
   * Senkronizasyon işlemi Google AdMob Ödüllü Video Reklam (Rewarded Ad) izleme koşuluna bağlıdır.
4. **📢 Google AdMob Entegrasyonu:**
   * Sabit alt banner (Banner #1).
   * Stok listesi içi zarif sponsor alanı (Banner #2).
   * Geçmiş kayıtları sekmesi içi sponsor alanı (Banner #3).
   * Google Sheets senkronizasyonu ve gönüllü destek için Ödüllü Video Reklam (Rewarded Ad).
5. **🛡️ Otomatik Kod Karartma (Obfuscation & Minification):**
   * APK/AAB derlenirken tüm web varlıkları ve iş mantığı kodları otomatik karartılır ve sıkıştırılır.
6. **🌐 Çift Dil Desteği:**
   * Türkçe ve İngilizce tam dil desteği.
7. **⚡ Çevrimdışı (Offline) Çalışabilme:**
   * Köy ve ahır gibi internetin çekmediği sahalarda tüm hesaplama ve adisyon işlevleri kesintisiz çalışır.

---

### ⚡ Tek Tıkla Derleme (Build Pipeline)
```powershell
powershell -ExecutionPolicy Bypass -File "C:\Projeler\VetAssist-Projesi\VetAssist\android\build_all.ps1"
```

### 🔑 Dijital İmza (Keystore) Bilgileri
* **Alias:** `sahaveteriner` | **Hedef SDK:** `36 (Android 16)`
