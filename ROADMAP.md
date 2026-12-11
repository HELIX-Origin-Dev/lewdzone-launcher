# Roadmap

This document tracks the planned milestones and feature evolution for **LZ Launcher** (formerly *LewdZone Launcher*). Semantic version tags are assigned strictly at release time rather than pre-allocated here.

---

## Milestone 1 — Core Storefront, Multi-Host Downloader & Library *(Completed)*

- [x] Deep site research & host census (`lewdzone.com` catalog, `/go/api.php`, 21 external cloud hosts)
- [x] Modular Electron + React + TypeScript + Vite + Modular SCSS architecture
- [x] Storefront views: **Discover** (Featured, Popular, Recently Updated, New Releases), **Browse Catalog** (24,200+ games, full GET filters & include/exclude tags), **Game Detail** (screenshots lightbox, ratings, changelogs, related games, walkthroughs/extras)
- [x] Automated `/go/#t=v1...` token decoding & `/go/api.php` transfer link resolution with URL sanitization (`\r` & MEGA `/aff/` fix)
- [x] Two-Tier Download Engine:
  - Tier 1 Native Resolvers: Pixeldrain (SHA-256), Gofile (MD5), MEGA (`megajs`), Anonzip (SHA-256), Catbox, FileKnot, Transfaze
  - Tier 2 Ad-Blocked Safe Download View for Turnstile/human-verified hosts (Buzzheavier, MediaFire, Vikingfile, AkiraBox, DataNodes, Workupload, UploadHaven, UploadNow, Mixdrop)
- [x] Smart Install automatic mirror ranking & failover + Multi-Part Split Archive group installs
- [x] Built-in **AdShield** (`@ghostery/adblocker-electron` EasyList/EasyPrivacy + custom LewdZone/file-host rules + pop-under kill + navigation domain guard)
- [x] Bundled `7za` extraction (`.zip`, `.7z`, `.rar`, split archives) with anti Zip-Slip validation
- [x] Cross-platform support across all LewdZone platforms: **Windows** (`.exe`), **macOS** (`.app`/`.dmg`/`hiddenInset` chrome), **Linux** (`.AppImage`/`.sh`/ELF + `chmod +x`), **Android** (`.apk` preservation + 1-click ADB sideloading), **CG Packs**, and **Web/HTML** games
- [x] Cross-platform packaging targets (`build::package::win`, `build::package::mac`, `build::package::linux`, `build::package::all`) and modular `scripts/` (`.mjs` + `_common.mjs`)

---

## Milestone 2 — Library Power Features & Save Management *(Completed)*

- [x] **Custom Collections & Shelves**: User-defined library folders/tags (starter *Playing*, *Backlog*, *Completed* + create/delete custom shelves & filter pills)
- [x] **Automated Save-Game Backup & Restore**: Engine-aware save directory detection (Ren'Py `options.rpy` / AppData / local `game/saves`, RPG Maker `www/save`, Unity `LocalLow`, Wolf RPG, or custom folder) with versioned snapshots & 1-click restore
- [x] **In-Place Game Updates**: Automatically snapshots saves and stashes/restores local in-folder save directories when installing a newer build over an existing library title
- [ ] **Version-Based Update Notices & Scheduling**: Launch-time version checks and notifications are implemented (optional via Settings) and never install silently. Still required: an in-app update-now / user-selected schedule flow on top of the existing save-preserving Smart Install path.
- [x] **Download Pause & Resume**: HTTP `Range` & MEGA byte-offset pause/resume with `.part` preservation and persistent resumable queue across restarts
- [x] **Dynamic Full Tag Sync**: Auto-syncs all 128+ live catalog tags from `/game-genres/` into local cache with 24-hour TTL and manual resync button

---

## Milestone 3 — Download Engine & Host Ecosystem *(Completed)*

- [x] **Concurrent Download Queue Scheduler**: Enforces `maxConcurrentDownloads` (1–4) with queue priority reordering (Up/Down controls in Downloads UI) and automatic slot dispatch
- [x] **Bandwidth Speed Limiter**: Dynamic token-bucket `BandwidthThrottleStream` (KB/s & MB/s presets in Settings) applying live to HTTP and MEGA streams
- [x] **Walkthrough & Mod Auto-Installer**: 1-click download & smart placement for Ren'Py `.rpa`/`.rpy` mods (`game/`), walkthrough docs (`Walkthroughs/`), and archive extras, plus RPG Maker `Game.ini` RTP detection in Game Properties
- [x] **Live Mirror Health Indicators**: Session-scoped health tracker (`ok`, `quota`, `dead`, `failed`) accelerating Smart Install failover and rendering live health badges in the Mirror Picker
- [x] **Optional Local Host Credentials Vault**: OS-encrypted (`safeStorage` DPAPI / Keychain) local-only vault for user-supplied Pixeldrain API keys, Gofile tokens, and FileKnot/Transfaze session cookies

---

## Milestone 4 — Polish, Cross-Platform & Distribution *(Completed)*

- [x] **Automated Release CI**: GitHub Actions workflows (`.github/workflows/ci.yml` + `release.yml`) for multi-OS TypeScript/Vite verification, Windows Authenticode-signed NSIS/Portable, macOS DMG/ZIP, Linux AppImage/DEB, and Android APK draft releases
- [x] **System Tray & Background Downloads**: Tray icon with live menu, minimize-to-tray while downloads run, and native desktop notifications on install completion
- [x] **Theme Accent Presets & Compact/List View Modes**: 5 live CSS-variable accent presets (`Crimson`, `LZ Cyan`, `Violet`, `Emerald`, `Amber`) plus Grid & Compact List toggle in Catalog and Library
- [x] **Launch Privacy Lock & Boss Key**: Salted SHA-256 PIN lock screen on launch / on demand + global `Ctrl+Shift+B` Boss Key (instant cover blur & hide)
- [x] **Native Android Companion App**: Capacitor Android wrapper (`android/`, `capacitor.config.ts`, `src/platform/`) reusing `src/` React + Modular SCSS UI and shared `shared/lewdzoneParser.ts` / `shared/transfer.ts`, with native `LewdZoneNativePlugin` streaming downloader, `FileProvider` APK install intent, installed package launcher, and ad-blocked `SafeDownloadActivity` WebView

---

## Milestone 5 — Next.js Site Recovery, App Rename & Per-User Profiles *(In Progress)*

- [x] **Re-research LewdZone Next.js Migration (`2026-12-10`)**: Updated `research/` specifications for `lewdzone.com`'s Next.js App Router DOM (`article.gc` cards, `self.__next_f` RSC payloads, `/api/lz/more-hosts`, Auth.js `/api/auth/*`, `/api/search`, `/game-genres/`)
- [x] **Rename App to LZ Launcher**: Updated external product identity, Electron `productName` / `appId` / `artifactName`, NSIS/DMG titles, and Android `app_name` (with automatic fallback migration from legacy `LewdZone Launcher` storage). The in-app titlebar and window title remain **LEWDZONE / LewdZone Launcher**.
- [x] **Storefront & Mirror Parser Recovery**: Updated `shared/lewdzoneParser.ts` and `lewdzoneClient.ts` / `capacitorBridge.ts` to extract `slides`, homepage rails, `article.gc` catalog cards, `Trending` sort, multi-platform RSC `platforms` download trees, and historical version selection (`?ver=`)
- [x] **Per-User Profile Authentication & Community Mirror Unlock**: Added `electron/services/authService.ts` with username/password login, persisted LewdZone session state, `/api/lz/more-hosts` unlocking for community mirrors (Pixeldrain, Gofile, MEGA, Buzzheavier, AkiraBox, DataNodes), and remote favorites toggle (`/api/favorites/toggle`, `/api/user/game-state`). Social OAuth sign-in is not supported in the launcher.
- [x] **Update Center & Scheduled Installs**: My Library update review modal with per-game Update Now (save-preserving Smart Install) and `datetime-local` scheduling persisted in `AppSettings.scheduledUpdates`. Due entries only notify — including a warning when the game is running — and installation always requires an explicit click; running games are never modified. Dashboard update stat deep-links into the same modal.
- [x] **Shared Game Card & Cover Logic**: `shared/gameSummary.ts` normalizes every `GameSummary` (slug-safe display titles, trimmed covers, deduped previews) across catalog, home, related, and profile parsers; `src/components/GameCover.tsx` provides one artwork block (aspect ratio, SFW blur, overlay badges, fallback) shared by `GameCard` and My Library, with installed metadata backfilling sparse profile cards
- [x] **Optional Browser Session-Token Sign-In**: `importSessionToken` imports `__Secure-authjs.session-token` into the encrypted `persist:lz` partition and verifies it against `/api/auth/session` before accepting it. Shared `SessionTokenSignIn` UI on Profile and Settings opens the session JSON in the default browser, provides a masked paste field, and explains that the nested `user.id` is an account ID rather than a credential. Desktop only; the Capacitor bridge returns an explicit unsupported error.
- [x] **Remote Profile Views & Shelf Sync UI**: Dedicated Profile view with separate synced **Favorites** (`/profile/favorites`), **Remote Library** (`/profile/library`), **Lists** (`/profile/lists`), **Play History** (`/profile/history`), and **Notifications** (`/api/notifications`, Mark All Read). Account sections stay in Profile only: My Library lists installed titles with collection filters and does not duplicate Favorites or render uninstalled remote cards. Profile collection parsing falls back to anchor/aria/image-alt/heading labels before humanizing slugs, so image-only favorite cards show real titles
- [x] **Fast JSON Search Autocomplete**: Wired `GET /api/search?q=...` into the TitleBar search input for instant live typeahead results
- [x] **Regenerate Branded Installer & Social Assets**: Refreshed `LZ Launcher` artwork (`sidebar.bmp`, `dmg-background.png`, `.github/social-preview.png`, `docs/index.md`)

---

## Milestone 6 — LewdZone Community & Ecosystem Features *(In Progress)*

Based on the expanded Next.js feature set discovered on `lewdzone.com`:

- [x] **Per-Game Forums & Discussions**: Game Detail keeps compact links to `/forum/game/{slug}/discussions/` and `/forum/game/{slug}/help/`; embedded forum cards and thread following are out of scope. Links confirmed in-app by the user.
- [x] **Community Comments, Ratings & Reviews**: Display game comments and submit authenticated comments (`/api/comments`); load and submit account ratings and optional written reviews (`/api/games/{id}/reviews`) from Game Detail, with held comments and username-required errors handled explicitly
- [x] **Version Changelog Viewer**: Fetches patch notes via `/api/lz/version-notes?slug={slug}&id={versionId}` for the selected game version. Game Detail defaults to the latest version and exposes a themed historical version selector for older builds.
- [x] **Live Download & Popularity Stats**: Surfaces 30-day download counts via `/api/lz/game-stats?slug={slug}`
- [x] **In-App Broken Link Reporting & Game Requests**: Submit `/api/link-reports` from Game Detail and browse status/sort-filtered requests from `/requests/`; authenticated votes use `/api/requests/{id}/vote` with per-account vote state from `/api/requests/me`
- [x] **Focused Game Detail Presentation**: Themed dark historical version selector defaulting to the latest release, curated tags, compact comments, and a polished **Rate & Review** panel (average-score card with fractional star fill, hover/keyboard-preview rating stars with labels, saved-rating pill, optional review editor with approval guidance and character counter). Confirmed in-app by the user.
- [x] **Community Discovery Feeds**: In-app **Community** view (sidebar + Dashboard community links) with tabs for **Developers** (`/developers/`, covers/game counts/plays), **Member Lists** (`/lists/`), **Blog** (`/blog/`, dates/excerpts), **A–Z Index** (`/a-z-games/`, 999 entries with client-side filtering and in-app game navigation), and **Leaderboard / Points** (`/leaderboard/`, ranked members with tiers plus the points rules table). Backed by `parseDevelopersHtml`, `parseBlogHtml`, `parseAzGamesHtml`, `parseLeaderboardHtml`, and cached `store:get*` IPC handlers
- [x] **Cloud Saves Scope Correction**: Removed the planned cloud-saves feature. `/profile/saves` redirects authenticated users to `/profile/` (and guests to login); LewdZone offers no cloud-save service, so the roadmap entry was based on a fabricated endpoint. Save backups remain local via engine-aware snapshots in Game Properties
