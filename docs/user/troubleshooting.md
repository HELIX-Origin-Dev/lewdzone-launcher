# Troubleshooting & FAQ

---

## Downloads & Mirrors

### A mirror fails with "Quota exceeded" or "Rate limited"
Cloud hosts like Pixeldrain (free daily transfer cap) and MEGA enforce IP-based download quotas.
- **Automatic Fix**: Use **Smart Install**—the launcher marks the mirror as `quota` for the current session and automatically fails over to the next healthy mirror.
- **Manual Fix**: Open **Choose Mirror** and pick an alternative host (e.g., **Gofile**, **FileKnot**, **Transfaze**, or **Buzzheavier**).
- **Optional Vault**: If you have a Pixeldrain API key, Gofile token, or FileKnot/Transfaze session cookie, add it in **Settings → Host Credentials Vault**.

### Safe Download View opens for Buzzheavier / MediaFire / Vikingfile
This is expected behavior. These hosts enforce Cloudflare Turnstile or interactive human verification, which LewdZone Launcher respects rather than attempting to bypass. Complete the check and click the host's download button inside the ad-blocked window—the launcher will intercept the stream automatically.

### A split-part game failed partway through
Open **Choose Mirror**, locate the split archive group (e.g., `Part 1`–`Part 4`), and click **Install All Parts**. If one host fails on a specific part, try another host offering the same split set.

---

## Launching & Library

### Clicking Play launches the wrong executable (or says "No launchable file found")
Some archives bundle helper tools or nested folders. Open **Library → Properties → Set Executable** and select the game's primary binary (`.exe`, `.app`, `.sh`, `.AppImage`, or `index.html`).

### RPG Maker game warns about missing RTP runtime
Check **Game Properties → RPG Maker RTP Check** to see which RTP package (`RPGVXAce`, `RPGVX`, `RPGXP`, etc.) the game's `Game.ini` requires, then install the official Enterbrain/Degica RTP runtime once on your system.

### Game cover images or catalog pages look stale
Open **Settings → Storage & Cache** and click **Clear Storefront Cache** (or **Resync Catalog Tags** to refresh all 118+ tags from LewdZone).

---

## Android Companion

### Android blocks APK installation after download
Android 8+ requires per-app permission to install APKs. When prompted, allow **Install unknown apps** for **LewdZone Launcher**, then tap **Play / Install APK** again in your Library.

### Desktop ADB sideloading says "No ADB device found"
1. Enable **Developer Options → USB Debugging** on your Android device.
2. Connect via USB and accept the RSA debugging prompt on the phone.
3. Ensure `adb` (`Android Platform Tools`) is available on your desktop system `PATH`.

---

## Reporting Issues

- **Broken Game Links on LewdZone**: Use the **Report Broken Link** link on the Game Detail page to notify LewdZone's forum maintainers.
- **Launcher Bugs or Feature Requests**: Open an issue on [GitHub Issues](https://github.com/HELIX-Origin-Dev/lewdzone-launcher/issues/new/choose).
- **Security Vulnerabilities**: Follow [SECURITY.md](https://github.com/HELIX-Origin-Dev/lewdzone-launcher/blob/main/SECURITY.md) and use GitHub Private Vulnerability Reporting.
