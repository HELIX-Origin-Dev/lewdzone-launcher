# LewdZone Launcher Documentation

**LewdZone Launcher** is an open-source, cross-platform game storefront, multi-host download manager, and game library launcher built for [LewdZone.com](https://lewdzone.com/). It replaces ad-heavy transfer interstitials and fragmented cloud host workflows with a clean desktop and Android interface — requiring **no user account**.

> **Live Documentation**: [https://lewdzone-launcher.helix-origin.club/](https://lewdzone-launcher.helix-origin.club/)  
> **Source Repository**: [HELIX-Origin-Dev/lewdzone-launcher](https://github.com/HELIX-Origin-Dev/lewdzone-launcher)

---

## Interface Preview

![LewdZone Launcher — Discover Storefront (SFW Cover Blur Enabled)](./images/preview-discover-sfw.jpg)

<details>
<summary><strong>Show unblurred preview (NSFW 18+ game covers)</strong></summary>

![LewdZone Launcher — Discover Storefront (Full Artwork)](./images/preview-discover-full.jpg)

</details>

---

## High-Level Architecture

```mermaid
flowchart LR
    UI["React 19 + Modular SCSS UI"] -->|"window.lz API"| Bridge{"Runtime Platform"}
    Bridge -->|"Desktop (Win / macOS / Linux)"| Electron["Electron Main + Preload (Sandboxed)"]
    Bridge -->|"Mobile (Android 11-16+)"| Cap["Capacitor Bridge + LewdZoneNativePlugin"]
    Electron --> Shared["Shared Core (lewdzoneParser, transfer, hosts, tags)"]
    Cap --> Shared
    Electron --> AdShield["AdShield (EasyList + Custom Rules)"]
    Electron --> DL["Two-Tier Download Engine + 7za"]
    Cap --> MobDL["Native HTTPS Downloader + PackageInstaller"]
    Shared --> LZ["LewdZone.com Catalog & /go/api.php"]
    DL --> Hosts["External Cloud Hosts (Tier 1 & Tier 2)"]
    MobDL --> Hosts
```

---

## Supported Platforms

| Platform | Package Formats | Game Execution & Key Capabilities |
| --- | --- | --- |
| **Windows** | NSIS Installer (per-user), Portable `.exe` | Native `.exe` launch, HTML/Web games, CG Packs, ADB Android sideload, DPAPI Vault, System Tray |
| **macOS** | `.dmg`, `.zip` (Hardened Runtime) | Native `.app` & `.dmg` launch, HTML/Web games, CG Packs, Keychain Vault, `hiddenInset` chrome |
| **Linux** | `.AppImage`, `.deb` | Native ELF / `.sh` / `.AppImage` (`chmod +x`), HTML/Web games, CG Packs, XDG directories |
| **Android (11–16+)** | `.apk` (Capacitor Companion) | Responsive bottom-nav UI, native HTTPS downloads, `PackageInstaller.Session` APK install, AdShield WebView |

---

## Documentation Map

### User Guide (`docs/user/`)

- **[Getting Started & Installation](./user/getting-started.md)** — Installing on Windows, macOS, Linux, and Android; OS data directories.
- **[Storefront & Discovery](./user/storefront-and-discovery.md)** — Browsing 24,200+ titles, filters, include/exclude tags, screenshots, and Walkthroughs & Extras.
- **[Downloads, Mirrors & Cloud Hosts](./user/downloads-and-mirrors.md)** — Smart Install failover, Tier 1 vs Tier 2 hosts, split archives, pause/resume, bandwidth limits, and Credentials Vault.
- **[Game Library, Saves & Mods](./user/library-and-saves.md)** — Custom collections, playtime tracking, save backup/restore, in-place updates, and 1-click mod/walkthrough placement.
- **[Privacy, AdShield & Customization](./user/privacy-and-security.md)** — Built-in AdShield, SFW Cover Blur, Launch PIN Lock, Boss Key, System Tray, and live accent themes.
- **[Android Companion App](./user/android-companion.md)** — Native Android installation, Scoped Storage behavior, Safe Download View, and launching APKs.
- **[Troubleshooting & FAQ](./user/troubleshooting.md)** — Solutions for mirror limits, Turnstile prompts, RPG Maker RTP, and launch issues.

### Developer Guide (`docs/developer/`)

- **[System Architecture](./developer/architecture.md)** — Module boundaries, `shared/` core, `window.lz` IPC contract, and React context state.
- **[Local Setup & Modular Scripts](./developer/setup-and-scripts.md)** — Environment setup, `scripts/_common.mjs`, and `primary::secondary::trinary` commands.
- **[Scraping & Transfer Protocol](./developer/scraping-and-transfer-protocol.md)** — `lewdzoneParser.ts`, `/go/#t=v1` decoding, `/go/api.php` state machine, and XSS sanitization.
- **[Download Engine & Host Resolvers](./developer/download-engine-and-hosts.md)** — Extending Tier 1 & Tier 2 resolvers, throttling, queue scheduling, and `7za` extraction.
- **[UI Architecture & Modular SCSS](./developer/ui-and-modular-scss.md)** — SCSS partials, live CSS variable theming, shared UI primitives, and responsive breakpoints.
- **[Android Capacitor Bridge & Native Plugin](./developer/android-capacitor-bridge.md)** — Lazy bridge bootstrap, `LewdZoneNativePlugin`, `ApkInstallReceiver`, and Android 11–16+ security rules.
- **[Cross-OS Security, Signing & Release CI](./developer/security-and-ci-release.md)** — Electron sandboxing, macOS entitlements, Windows Authenticode signing, and GitHub Actions workflows.
