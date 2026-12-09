# Android Companion App

LewdZone Launcher ships a **Native Android Companion App** built with Capacitor that reuses the same React + Modular SCSS storefront and library UI—adapted for touch screens and modern **Android 11–16+** security standards.

---

## Installing the Companion APK

1. Download `LewdZone-Launcher-android-*.apk` from [GitHub Releases](https://github.com/HELIX-Origin-Dev/lewdzone-launcher/releases) onto your Android device.
2. Tap the downloaded APK in your device's file manager.
3. If prompted, enable **Install unknown apps** for your browser or file manager and complete installation.

> **First Game Install Permission**: The first time you install a downloaded game APK from inside LewdZone Launcher, Android will guide you to **Settings → Install unknown apps → LewdZone Launcher**. Toggle it on, return to the app, and tap **Install** again.

---

## Mobile Navigation & Layout

On phones and compact tablets (`<= 768px`):
- The desktop sidebar automatically becomes a thumb-friendly **bottom tab bar** (`Discover`, `Catalog`, `Library`, `Downloads`, `Settings`) respecting Android edge-to-edge gesture insets.
- The **Catalog** and **Smart Install** automatically default to **Android** mirrors.
- The top bar keeps search, cover blur, lock, and AdShield status accessible while hiding desktop window controls.

---

## Downloading & Installing Android Games

1. Browse **Discover** or **Catalog** and open any title with an Android build.
2. Tap **Smart Install** (or choose a specific mirror in **Choose Mirror**):
   - **Tier 1 Hosts** (`Pixeldrain`, `Gofile`, `Catbox`): Resolved via native Android HTTPS (`CapacitorHttp`) and streamed directly into app-private storage with live progress updates.
   - **Tier 2 Hosts** (`Buzzheavier`, `MediaFire`, `Vikingfile`, `FileKnot`, `Transfaze`, `MEGA`, etc.): Open inside the native **AdShield Safe Download View** (`SafeDownloadActivity`), which blocks ad networks and pop-ups while letting you pass human verification cleanly.
3. Once the `.apk` finishes downloading, LewdZone Launcher inspects its Android package metadata (`packageName` and `versionName`) and launches Android's official **`PackageInstaller`** confirmation dialog.
4. After installing, tapping **Play** on the game card in your **Library** launches the installed Android game directly!

---

## Modern Android (11–16+) Privacy & Storage

- **Scoped Storage Compliant**: Requires **no** broad `READ_EXTERNAL_STORAGE` or `MANAGE_EXTERNAL_STORAGE` permission. Downloads stay inside the app's own external files directory (`Android/data/com.helixorigin.lewdzone.launcher/files/Download/LewdZone/`).
- **HTTPS-Only Network Policy**: Enforces TLS across catalog requests, downloads, and Safe Download View redirects.
- **No Cloud Backup Leakage**: Local settings, PIN hashes, and optional Vault credentials are explicitly excluded from Android Auto Backup and device-to-device data extraction.
- **Sandboxed Third-Party Saves**: Because Android isolates each installed app's private data directory, desktop-style cross-app save backups are not available on unrooted Android devices.
