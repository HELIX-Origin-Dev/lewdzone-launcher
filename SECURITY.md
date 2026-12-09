# Security Policy

## Scope & Built-In Protections

Because desktop game launchers interact with third-party cloud file hosts and compressed archives, **LewdZone Launcher** enforces defense-in-depth safeguards:

1. **AdShield & Popup Neutralization**: Blocks known ad/tracker domains, Clickadu rotating pop-unders, and denies `window.open` / off-host redirects in embedded Safe Download Views.
2. **Download Artifact Validation**: Refuses unexpected standalone high-risk file extensions (`.msi`, `.scr`, `.vbs`, `.bat`, `.ps1`, `.iso`, `.lnk`) and flags suspiciously small `.exe` files when a large archive is expected.
3. **Cryptographic Integrity Verification**: Verifies `SHA-256` (Pixeldrain, Anonzip) and `MD5` (Gofile) checksums automatically when provided by the host.
4. **Anti Zip-Slip Archive Extraction**: Validates every extracted file path stays strictly inside the game's isolated install directory and strips symlinks inside archives.
5. **No Automatic Execution**: Downloaded games are never auto-executed after extraction; launching always requires explicit user action.
6. **Electron Process Sandboxing & Permission Lockdown**: All Electron windows run with `sandbox: true`, `contextIsolation: true`, `nodeIntegration: false`, `webSecurity: true`, and `webviewTag: false`. All Chromium sessions deny sensitive permissions (`camera`, `microphone`, `geolocation`, `usb`, `hid`, `serial`, `notifications`, `clipboard`), `<webview>` attachment is blocked globally, main window navigation is locked to local origins, and `openFolder` validates directories only.
7. **Platform-Specific OS Compliance**:
   - **Windows**: Least-privilege `asInvoker` execution level, per-user NSIS installation, SHA-256 + RFC3161 Authenticode signing in CI, and OS DPAPI (`safeStorage`) credential vault encryption.
   - **macOS**: Hardened Runtime (`hardenedRuntime: true`) with minimal `build/entitlements.mac.plist`, HTTPS-only App Transport Security (`NSAllowsArbitraryLoads: false`), macOS Keychain (`safeStorage`), and `0600` owner-only vault permissions.
   - **Linux**: Chromium sandbox preserved, `0700`/`0600` POSIX permissions on local config/vault files, and clean `.desktop` metadata.
   - **Android (11–16+)**: Scoped Storage app-private paths only (`file_paths.xml`, no legacy storage permissions), modern `PackageInstaller.Session` API with explicit non-exported `ApkInstallReceiver` (Android 14+ PendingIntent rules), HTTPS-only `network_security_config.xml`, cloud/device backup exclusion (`data_extraction_rules.xml`), hardened Edge-to-Edge `SafeDownloadActivity` WebView, and R8 ProGuard keep rules.

## Reporting a Vulnerability

If you discover a security vulnerability (e.g., Zip-Slip bypass, contextBridge exposure, CSP flaw, or malicious redirect bypass in Safe Download View):

- **Please do not open a public issue with exploit details.**
- Use GitHub's **Private Vulnerability Reporting** ([Security Advisories](https://github.com/HELIX-Origin-Dev/lewdzone-launcher/security/advisories/new)) once the repository is published, or contact the `HELIX-Origin-Dev` maintainers privately with reproduction steps and affected build.
- We aim to acknowledge reports within 72 hours and ship a patched release promptly.
