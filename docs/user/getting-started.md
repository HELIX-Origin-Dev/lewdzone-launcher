# Getting Started & Installation

LewdZone Launcher works out of the box with **no account or sign-in required**. All storefront data is fetched directly from [LewdZone.com](https://lewdzone.com/), while your library, collections, settings, and save backups stay strictly on your own device.

---

## System Requirements

| Platform | Minimum OS Version | Notes |
| --- | --- | --- |
| **Windows** | Windows 10 (64-bit) or Windows 11 | Per-user installer (no Administrator UAC required) |
| **macOS** | macOS 12 Monterey or newer | Apple Silicon & Intel compatible |
| **Linux** | Modern 64-bit distro (Ubuntu 22.04+, Fedora, Arch) | AppImage or `.deb` package |
| **Android** | Android 8.0+ (optimized for Android 11–16+) | Companion `.apk` with Scoped Storage support |

---

## Installing the App

Download the latest release package for your platform from the [GitHub Releases](https://github.com/HELIX-Origin-Dev/lewdzone-launcher/releases) page.

### Windows
- **NSIS Installer (Recommended)**: Run `LewdZone Launcher Setup.exe`. The installer installs cleanly into your per-user local directory without requiring Administrator elevation and creates Start Menu and optional Desktop shortcuts.
- **Portable**: Run the portable `.exe` directly from any writable folder.

### macOS
- Open the `.dmg` disk image (or extract the `.zip`) and drag **LewdZone Launcher.app** into your `Applications` folder.

### Linux
- **AppImage**: Mark executable (`chmod +x LewdZone-Launcher-*.AppImage`) and run directly.
- **Debian / Ubuntu (`.deb`)**: Install with `sudo apt install ./lewdzone-launcher_*.deb`.

### Android
- See the dedicated [Android Companion App](./android-companion.md) guide for enabling *Install unknown apps* and installing the companion APK.

---

## Where Your Files Are Stored

LewdZone Launcher strictly follows each operating system's standard application data layout and **never clutters your `Documents` folder**.

| Operating System | Roaming Config & Metadata | Games, Downloads, Cache & Save Backups |
| --- | --- | --- |
| **Windows** | `%APPDATA%\LewdZone Launcher\` | `%LOCALAPPDATA%\LewdZone Launcher\{Games,Downloads,Cache,Backups}` |
| **macOS** | `~/Library/Application Support/LewdZone Launcher/` | `~/Library/Application Support/LewdZone Launcher/Games` & `~/Library/Caches/LewdZone Launcher/` |
| **Linux (XDG)** | `$XDG_CONFIG_HOME/lewdzone-launcher/` | `$XDG_DATA_HOME/lewdzone-launcher/` & `$XDG_CACHE_HOME/lewdzone-launcher/` |
| **Android** | App-private scoped storage | `Android/data/com.helixorigin.lewdzone.launcher/files/Download/LewdZone/` |

> **Tip**: You can customize both the **Library Directory** and **Downloads Directory** at any time from **Settings → Storage & Paths** on desktop.

---

## First Launch Checklist

1. **Default Platform**: The launcher automatically detects your OS (`Windows`, `Mac`, `Linux`, or `Android`) and prioritizes matching mirrors for **Smart Install**. You can change your preferred platform filter anytime in **Settings**.
2. **AdShield Verification**: Notice the green **AdShield** pill in the top bar—it is active immediately to filter ad trackers, pop-unders, and off-host redirects.
3. **Optional Privacy Controls**: If you share your device or stream, open **Settings → Privacy & Security** to enable **SFW Cover Blur** or set a **Launch Privacy PIN**.
