# Android Capacitor Bridge & Native Plugin

The Native Android Companion App wraps the exact `dist/` Vite output in **Capacitor** (`capacitor.config.ts` + `android/`) while keeping desktop Electron zero-overhead through lazy dynamic loading.

---

## Runtime Bootstrap Flow

```mermaid
flowchart LR
    Boot["src/main.tsx bootstrap()"] --> Check{"window.lz exists?"}
    Check -->|"Yes (Electron preload.ts)"| Mount["Mount React App (0 mobile bytes loaded)"]
    Check -->|"No (Capacitor WebView)"| Lazy["await import('./platform/capacitorBridge')"]
    Lazy --> Install["installCapacitorBridge() -> sets window.lz"]
    Install --> Mount
```

---

## JavaScript Layer (`src/platform/`)

- **`nativePlugin.ts`**: Registers the native Android plugin via `registerPlugin<LewdZoneNativePlugin>('LewdZoneNative')` with typed methods and event listeners (`downloadProgress`, `adBlocked`).
- **`mobileResolvers.ts`**: Uses `@capacitor/core`'s built-in `CapacitorHttp` (native Android `HttpURLConnection`, zero CORS issues) to resolve `/go/api.php` transfer tokens and Tier 1 hosts (`Pixeldrain`, `Gofile`, `Catbox`), delegating Tier 2 / interactive web hosts to `SafeDownloadActivity`.
- **`capacitorBridge.ts`**: Implements the full `LewdZoneAPI` contract:
  - Uses shared `shared/lewdzoneParser.ts` for Home, Catalog, Game Detail, and 118+ dynamic tags.
  - Persists library, collections, settings, salted Web Crypto SHA-256 PIN, and optional vault tokens in app-private storage.
  - Defaults `hostOS` to `'android'` (`PlatformFilter = 'Android'`, `MirrorPlatform = 'android'`).
  - Streams downloads via `LewdZoneNative.downloadFile()`, inspects APK package metadata via `getApkInfo()`, triggers Android's `PackageInstaller` via `installApk()`, and launches installed packages via `launchPackage()`.

---

## Native Java Layer (`android/app/src/main/java/com/helixorigin/lewdzone/launcher/`)

| Class | Responsibility |
| --- | --- |
| `MainActivity.java` | Registers `LewdZoneNativePlugin.class` before `super.onCreate()` and enables Android `EdgeToEdge` |
| `LewdZoneNativePlugin.java` | Native `@CapacitorPlugin("LewdZoneNative")` providing multi-threaded HTTPS Range downloads, `PackageInstaller.Session` APK installation, `PackageManager` queries/launches, and `SafeDownloadActivity` orchestration |
| `ApkInstallReceiver.java` | Explicit, non-exported `BroadcastReceiver` handling `PackageInstaller.STATUS_PENDING_USER_ACTION` confirmation intents |
| `SafeDownloadActivity.java` | Hardened Edge-to-Edge Android `WebView` with `shouldInterceptRequest` domain ad-blocking, popup prevention, and `DownloadListener` stream handoff |

---

## Modern Android (11–16+) Security Requirements Implemented

1. **Scoped Storage Only (`file_paths.xml`, `AndroidManifest.xml`)**:
   - No `READ_EXTERNAL_STORAGE`, `WRITE_EXTERNAL_STORAGE`, or `MANAGE_EXTERNAL_STORAGE` permissions.
   - Downloads are confined strictly to `getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS)/LewdZone` with canonical path validation (`isWithinOwnedDir`).
2. **Android 12–16 `PackageInstaller.Session` & `PendingIntent` Rules**:
   - Sets `SessionParams.USER_ACTION_REQUIRED` on API 31+.
   - Uses an **explicit** `Intent(context, ApkInstallReceiver.class)` with `FLAG_UPDATE_CURRENT | FLAG_MUTABLE` (satisfying Android 14+ API 34+ restrictions against implicit mutable PendingIntents).
   - Uses API 33+ `PackageManager.PackageInfoFlags.of(0L)` and `getParcelableExtra(Intent.EXTRA_INTENT, Intent.class)`.
   - Uses `<queries>` for `MAIN`/`LAUNCHER` intents instead of requesting restricted `QUERY_ALL_PACKAGES`.
3. **Network, Backup & WebView Security**:
   - `network_security_config.xml` enforces `cleartextTrafficPermitted="false"` with system CA trust anchors.
   - `allowBackup="false"` + `data_extraction_rules.xml` + `backup_rules.xml` prevent sensitive local data from leaking into cloud backups or device transfers.
   - `SafeDownloadActivity` disables file/content access, blocks mixed content, enables Safe Browsing, and applies `WindowInsetsCompat.Type.systemBars()` padding for Android 15+ edge-to-edge compliance.
4. **R8 / ProGuard Preservation (`proguard-rules.pro`)**:
   - Explicitly keeps `LewdZoneNativePlugin`, `SafeDownloadActivity`, `ApkInstallReceiver`, `@PluginMethod`, and `@ActivityCallback` so minified release builds never strip plugin entrypoints.

---

## Local Sync & Build Commands

```bash
# Build Vite dist/, copy 15 LewdZone mipmap icons, and run `capacitor sync android`
npm run build::android::sync

# Full sync + Gradle APK assembly (requires JDK 21 + Android SDK)
npm run build::package::android
```
