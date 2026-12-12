# LZ Launcher — Brand Kit

Official branding assets for **LZ Launcher** (in-app **LEWDZONE**) by **HELIX Origin**.

![LZ Launcher Banner](banners/readme-banner-1280x320.png)

## Color Palette

| Role | Hex | Usage |
| --- | --- | --- |
| Deep Obsidian | `#0B0A12` | Primary dark backdrop |
| Wine Shadow | `#140C18` | Secondary gradient & surface depth |
| Rose Crimson | `#F43F5E` | Primary accent, highlights & borders |
| Helix Gradient | `#38BDF8` → `#818CF8` (52%) → `#F43F5E` | LZ monogram & frame border (custom-drawn, see below) |
| Mint Active | `#4ADE80` | AdShield / status badges |
| Light Ink | `#F8FAFC` | Primary headings & foreground text |

## Asset Inventory

### 1. Logos & Icons (`logo/`)

The master icon is custom-drawn in code (geometric LZ monogram on the org-standard frame) — regenerate the whole set, including the transparent mark and social avatars, with `npm run assets::icons` (Windows, .NET System.Drawing).

| File | Format / Sizes | Best Used For |
| --- | --- | --- |
| `logo/lewdzone-launcher-logo.svg` | Scalable vector SVG (custom-drawn LZ monogram, `1024x1024` viewBox) | Web headers, docs favicons, embeds |
| `logo/lewdzone-launcher-master.png` | Lossless PNG (`1024x1024`, dark card) | High-DPI press & showcase assets |
| `logo/lewdzone-launcher-mark-transparent.png` | Lossless PNG (`1024x1024`, transparent LZ mark only) | Overlays, compositing, watermarks |
| `logo/lewdzone-launcher.ico` & `logo/favicon.ico` | Multi-frame ICO (`16`–`256` px) | Windows shortcuts, browser favicons |
| `logo/png/lewdzone-launcher-{N}x{N}.png` | `16`, `24`, `32`, `48`, `64`, `128`, `180`, `192`, `256`, `512`, `1024` px | App icons, Apple touch icons, web manifests |

### 2. Platform Banners (`banners/`)

Banners are **brand-only** (LZ mark, `LZ Launcher` wordmark, and a timeless tagline) with no UI screenshots, no version numbers, and no account-related claims. Regenerate all five sizes with `npm run assets::banners` (Windows, .NET System.Drawing).

| File | Dimensions | Aspect | Platform |
| --- | --- | --- | --- |
| `banners/readme-banner-1280x320.png` | `1280 x 320` | `4:1` | GitHub README hero header |
| `banners/twitter-x-header-1500x500.png` | `1500 x 500` | `3:1` | X / Twitter header |
| `banners/linkedin-banner-1584x396.png` | `1584 x 396` | `4:1` | LinkedIn cover banner |
| `banners/discord-banner-960x540.png` | `960 x 540` | `16:9` | Discord community banner |
| `banners/youtube-banner-2560x1440.png` | `2560 x 1440` | `16:9` | YouTube channel / showcase art |

### 3. Social Previews & Avatars (`social/`)

Social cards are **brand-only**: logo, product name, platform pills, and a feature panel. They deliberately contain **no UI screenshots or version numbers**, so they never go stale as the interface evolves. Regenerate all three card sizes with `npm run assets::social` (Windows, .NET System.Drawing).

| File | Dimensions | Aspect | Platform |
| --- | --- | --- | --- |
| `social/github-social-preview-1280x640.png` | `1280 x 640` | `2:1` | GitHub repository social preview *(also at `.github/social-preview.png`)* |
| `social/og-card-1200x630.png` | `1200 x 630` | `1.91:1` | OpenGraph (`og:image`), Discord embeds, LinkedIn |
| `social/twitter-card-1200x675.png` | `1200 x 675` | `16:9` | X / Twitter `summary_large_image` share card |
| `social/avatar-512x512.png` & `social/avatar-1024x1024.png` | `512 x 512`, `1024 x 1024` | `1:1` | Circular-safe social & press avatars |
