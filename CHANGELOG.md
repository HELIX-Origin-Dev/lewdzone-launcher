# Changelog

All notable changes to **LewdZone Launcher** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- Initial modular Electron + React + TypeScript + Modular SCSS desktop storefront & game launcher.
- Live LewdZone storefront parser (`Discover`, `Browse Catalog`, `Game Detail`) with TTL caching.
- Automated `/go/#t=v1` transfer token decoder and `/go/api.php` resolver with `\r` and MEGA `/aff/` sanitization.
- Two-Tier Download Engine supporting Tier 1 native API/direct resolvers (`Pixeldrain`, `Gofile`, `MEGA`, `Anonzip`, `Catbox`, `FileKnot`, `Transfaze`) and Tier 2 ad-blocked Safe Download View (`Buzzheavier`, `MediaFire`, `Vikingfile`, `AkiraBox`, `DataNodes`, `Workupload`, `UploadHaven`, `UploadNow`, `Mixdrop`).
- Multi-layer **AdShield** combining EasyList/EasyPrivacy, custom LewdZone/file-host rules, popup killer, and top-level navigation guards.
- Automated `7za` archive extraction (`.zip`, `.7z`, `.rar`, multi-part split archives) with anti Zip-Slip checks.
- Game Library with engine-aware executable discovery, native & in-app HTML/Web launching, playtime tracking, favorites, local imports, update checks, and SFW cover blur toggle.
- Custom Library Collections & Shelves (filterable collection pills + create/delete custom shelves + per-game assignment).
- Engine-aware Save-Game Backup & Restore (`electron/services/saveManager.ts`) supporting Ren'Py, RPG Maker, Unity, Wolf RPG, and custom save paths, with automatic pre-update snapshots and in-place local save preservation.
- HTTP `Range` & MEGA byte-offset Download Pause/Resume with `.part` retention and persistent queue recovery across app restarts.
- Dynamic Live Tag Sync fetching all 118+ catalog tags from LewdZone into local cache.
- OS-standard AppData/LocalAppData/XDG directories (no `Documents` clutter) and full multi-size app branding icons generated from LewdZone's 512×512 favicon.
- Modular `scripts/` (`.mjs` + `_common.mjs`) with `primary::secondary::trinary` npm commands and Windows/macOS/Linux/Android/ADB cross-platform support.
- Concurrent download queue scheduler (`maxConcurrentDownloads` 1–4) with queue priority reordering.
- Dynamic token-bucket bandwidth speed limiter (`electron/services/throttle.ts`) applying live to HTTP & MEGA streams.
- 1-click Walkthrough & Mod auto-installer (`electron/services/modInstaller.ts`) with Ren'Py `game/` placement and RPG Maker `Game.ini` RTP diagnostics.
- Session-scoped live Mirror Health cache (`electron/services/mirrorHealth.ts`) speeding up Smart Install failover and surfacing health badges in Mirror Picker.
- OS-encrypted local Host Credentials Vault (`electron/services/credentialsVault.ts` via Electron `safeStorage`) for optional Pixeldrain, Gofile, FileKnot, and Transfaze tokens.
- System Tray with minimize-to-tray background downloads and native OS completion notifications.
- Live Theme Accent Presets (`Crimson`, `LZ Cyan`, `Violet`, `Emerald`, `Amber`) and Grid / Compact List view modes in Catalog and Library.
- Optional Launch Privacy PIN Lock (salted SHA-256) and global `Ctrl+Shift+B` Boss Key (instant blur & hide).
- Multi-OS GitHub Actions CI (`.github/workflows/ci.yml`) and Release Packaging (`.github/workflows/release.yml`) workflows with `PAT_TOKEN` authentication, automated Windows Authenticode signing (`WINDOWS_CERTIFICATE`, `WINDOWS_CERTIFICATE_PASSWORD`, `WINDOWS_CODESIGN_CERT_THUMBPRINT`), and Android APK packaging.
- Modular mdBook documentation site (`book.toml`, `docs/SUMMARY.md`, `docs/index.md`, `docs/user/*`, `docs/developer/*`, `docs/CNAME`, canonical `docs/css/custom.css` layout/Mermaid fixes) deployed via `.github/workflows/pages.yml` with `PAT_TOKEN` to `https://lewdzone-launcher.helix-origin.club/`.
- Cross-platform OS security hardening (`electron/services/security.ts`, `build/entitlements.mac.plist`, `SECURITY.md`): full Electron renderer `sandbox: true`, global `<webview>` block, session permission & device-permission denial, main-window navigation lock, directory-only `openFolder`, Windows `asInvoker` least-privilege NSIS + Authenticode SHA-256 signing, macOS Hardened Runtime + ATS HTTPS-only entitlements, Linux `0700`/`0600` vault file permissions, and Android 11–16+ Scoped Storage / `PackageInstaller.Session` / HTTPS-only `network_security_config.xml` / backup exclusion rules.
- Native Android Companion App (`capacitor.config.ts`, `android/`, `src/platform/`): reuses `src/` React + Modular SCSS UI with responsive mobile bottom navigation bar and safe-area insets, shared `shared/lewdzoneParser.ts` & `shared/transfer.ts` logic, `CapacitorHttp` native fetching, and custom Android `LewdZoneNativePlugin` + `SafeDownloadActivity` (native streaming downloads, `FileProvider` APK install intent, package launch, and mobile AdShield WebView).
- GitHub repository health files (`README.md`, `ROADMAP.md`, `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SECURITY.md`, issue/PR templates).

### Fixed
- Walkthroughs & Extras now extract and display actual decoded filenames / content labels (e.g. `Camp Buddy guide v2.2.1.pdf`, `Season 1+2 v20I.zip`) with item-first category classification (`Walkthrough`, `Mod`, `Save`, `Extra`) and lowercase host sub-labels instead of raw host names or misclassified parent-heading labels; filtered out non-downloadable `lzmods.com` adblock-whitelist prompts.
- Strict XSS sanitization for scraped `changelogHtml` (strips `<style>`, `<object>`, `<embed>`, `<form>`, `<input>`, `<meta>`, `<link>`, inline `on*` handlers, `style`/`srcdoc` attributes, and `javascript:`/`vbscript:`/`data:` URLs).
- Broadened renderer CSP `img-src` to `'self' https: data: blob:` so game artwork hosted on external HTTPS CDNs renders reliably.
- Propagated optional Credentials Vault session cookies into multi-step FileKnot and Transfaze resolution requests.
- Cleaned up stale IDs in `downloadManager` `queueOrder` on task removal/clear and restricted priority reordering strictly to active/queued tasks.
- Unified all UI accent colors across Modular SCSS and TSX components onto live CSS custom properties (`--lz-accent*`) so all 5 theme presets update consistently, and synced `TitleBar`/`FilterBar` search state and `MirrorPickerModal` platform selection with prop updates.
