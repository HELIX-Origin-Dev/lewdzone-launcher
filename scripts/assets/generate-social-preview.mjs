import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { isDirectRun, IS_WIN, log, ROOT_DIR, runScript } from '../_common.mjs';

const ICON_PNG = path.join(ROOT_DIR, '.github', 'branding', 'logo', 'lewdzone-launcher-master.png');
const PREVIEW_JPG = path.join(ROOT_DIR, 'docs', 'images', 'preview-discover-sfw.jpg');
const OUT_PNG = path.join(ROOT_DIR, '.github', 'social-preview.png');
const BRAND_SOCIAL_PNG = path.join(ROOT_DIR, '.github', 'branding', 'social', 'github-social-preview-1280x640.png');

export function generateSocialPreview() {
  if (!IS_WIN) {
    throw new Error('Social preview generator requires Windows (.NET System.Drawing).');
  }
  if (!fs.existsSync(ICON_PNG)) {
    throw new Error(`Missing icon at ${ICON_PNG}`);
  }
  if (!fs.existsSync(PREVIEW_JPG)) {
    throw new Error(`Missing preview screenshot at ${PREVIEW_JPG}`);
  }

  fs.mkdirSync(path.dirname(OUT_PNG), { recursive: true });

  const psScript = `
Add-Type -AssemblyName System.Drawing
$ErrorActionPreference = 'Stop'

function New-RoundedRectPath([float]$x, [float]$y, [float]$w, [float]$h, [float]$r) {
  $p = New-Object System.Drawing.Drawing2D.GraphicsPath
  $d = $r * 2
  $p.AddArc($x, $y, $d, $d, 180, 90)
  $p.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
  $p.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90)
  $p.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
  $p.CloseFigure()
  return $p
}

$W = 1280
$H = 640
$bmp = New-Object System.Drawing.Bitmap($W, $H, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
$g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit

$icon = [System.Drawing.Image]::FromFile('${ICON_PNG.replace(/'/g, "''")}')
$shot = [System.Drawing.Image]::FromFile('${PREVIEW_JPG.replace(/'/g, "''")}')

try {
  # Deep dark storefront gradient backdrop
  $bgBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
    (New-Object System.Drawing.Rectangle(0, 0, $W, $H)),
    [System.Drawing.Color]::FromArgb(10, 11, 18),
    [System.Drawing.Color]::FromArgb(20, 13, 24),
    25
  )
  $g.FillRectangle($bgBrush, 0, 0, $W, $H)
  $bgBrush.Dispose()

  # Subtle radial ambient glows (crimson left, cyan top-right)
  $glowPath1 = New-Object System.Drawing.Drawing2D.GraphicsPath
  $glowPath1.AddEllipse(-120, -100, 680, 680)
  $pgb1 = New-Object System.Drawing.Drawing2D.PathGradientBrush($glowPath1)
  $pgb1.CenterColor = [System.Drawing.Color]::FromArgb(52, 244, 63, 94)
  $pgb1.SurroundColors = @([System.Drawing.Color]::FromArgb(0, 244, 63, 94))
  $g.FillPath($pgb1, $glowPath1)
  $pgb1.Dispose(); $glowPath1.Dispose()

  $glowPath2 = New-Object System.Drawing.Drawing2D.GraphicsPath
  $glowPath2.AddEllipse(720, -140, 680, 620)
  $pgb2 = New-Object System.Drawing.Drawing2D.PathGradientBrush($glowPath2)
  $pgb2.CenterColor = [System.Drawing.Color]::FromArgb(30, 56, 189, 248)
  $pgb2.SurroundColors = @([System.Drawing.Color]::FromArgb(0, 56, 189, 248))
  $g.FillPath($pgb2, $glowPath2)
  $pgb2.Dispose(); $glowPath2.Dispose()

  # Subtle dot grid texture
  $dotBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(18, 255, 255, 255))
  for ($gx = 36; $gx -lt $W; $gx += 32) {
    for ($gy = 36; $gy -lt $H; $gy += 32) {
      $g.FillRectangle($dotBrush, $gx, $gy, 1.5, 1.5)
    }
  }
  $dotBrush.Dispose()

  # Top crimson accent hairline
  $topLine = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
    (New-Object System.Drawing.Rectangle(0, 0, $W, 5)),
    [System.Drawing.Color]::FromArgb(244, 63, 94),
    [System.Drawing.Color]::FromArgb(251, 113, 133),
    0
  )
  $g.FillRectangle($topLine, 0, 0, $W, 5)
  $topLine.Dispose()

  # Left column content (safe margin x=68)
  # Brand header: emblem + HELIX ORIGIN pill
  $g.DrawImage($icon, 68, 72, 64, 64)

  $orgPillPath = New-RoundedRectPath 148 86 154 34 17
  $orgPillFill = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(34, 244, 63, 94))
  $orgPillPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(120, 244, 63, 94), 1.2)
  $g.FillPath($orgPillFill, $orgPillPath)
  $g.DrawPath($orgPillPen, $orgPillPath)
  $orgPillFill.Dispose(); $orgPillPen.Dispose(); $orgPillPath.Dispose()

  $orgFont = New-Object System.Drawing.Font('Segoe UI', 11, [System.Drawing.FontStyle]::Bold)
  $roseBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(253, 164, 175))
  $sfCenter = New-Object System.Drawing.StringFormat
  $sfCenter.Alignment = [System.Drawing.StringAlignment]::Center
  $sfCenter.LineAlignment = [System.Drawing.StringAlignment]::Center
  $g.DrawString('HELIX ORIGIN', $orgFont, $roseBrush, (New-Object System.Drawing.RectangleF(148, 86, 154, 34)), $sfCenter)

  # Main Title
  $titleFont = New-Object System.Drawing.Font('Segoe UI', 42, [System.Drawing.FontStyle]::Bold)
  $whiteBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(248, 250, 252))
  $accentBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(244, 63, 94))
  $g.DrawString('LewdZone', $titleFont, $whiteBrush, 64, 162)
  $g.DrawString('Launcher', $titleFont, $accentBrush, 64, 224)

  # Subtitle
  $subFont = New-Object System.Drawing.Font('Segoe UI', 15.5, [System.Drawing.FontStyle]::Regular)
  $mutedBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(182, 190, 206))
  $nl = [Environment]::NewLine
  $subText = "Clean account-free game storefront," + $nl + "two-tier multi-host downloader," + $nl + "built-in AdShield & game library."
  $g.DrawString($subText, $subFont, $mutedBrush, (New-Object System.Drawing.RectangleF(68, 306, 470, 110)))

  # Platform pills row
  $platforms = @('Windows', 'macOS', 'Linux', 'Android')
  $pillFont = New-Object System.Drawing.Font('Segoe UI', 10.5, [System.Drawing.FontStyle]::Bold)
  $pillBg = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 22, 25, 38))
  $pillBorder = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(80, 148, 163, 184), 1.1)
  $pillText = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(226, 232, 240))

  $px = 68
  foreach ($label in $platforms) {
    $pw = if ($label.Length -ge 7) { 102 } else { 86 }
    $pp = New-RoundedRectPath $px 440 $pw 34 10
    $g.FillPath($pillBg, $pp)
    $g.DrawPath($pillBorder, $pp)
    $g.DrawString($label, $pillFont, $pillText, (New-Object System.Drawing.RectangleF($px, 440, $pw, 34)), $sfCenter)
    $pp.Dispose()
    $px += ($pw + 12)
  }

  # Bottom domain footer
  $footFont = New-Object System.Drawing.Font('Segoe UI', 11.5, [System.Drawing.FontStyle]::Bold)
  $footBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(148, 163, 184))
  $g.DrawString('lewdzone-launcher.helix-origin.club', $footFont, $footBrush, 68, 534)

  # Right column: Framed SFW app screenshot card matching exact aspect ratio (zero cropping)
  $cardW = 656
  $cardH = [int][Math]::Round($cardW * ([double]$shot.Height / [double]$shot.Width))
  $cardX = 564
  $cardY = [int][Math]::Round((500 - $cardH) / 2.0) + 38

  # Shadow layers
  for ($s = 3; $s -ge 1; $s--) {
    $sp = New-RoundedRectPath ($cardX - $s * 3) ($cardY + $s * 6) ($cardW + $s * 6) ($cardH + $s * 4) 18
    $sb = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb((26 * (4 - $s)), 0, 0, 0))
    $g.FillPath($sb, $sp)
    $sb.Dispose(); $sp.Dispose()
  }

  # Clip screenshot inside rounded frame (full uncropped fit)
  $cardClip = New-RoundedRectPath $cardX $cardY $cardW $cardH 16
  $state = $g.Save()
  $g.SetClip($cardClip)
  $g.DrawImage($shot, $cardX, $cardY, $cardW, $cardH)
  $g.Restore($state)

  # Glass border around screenshot frame
  $framePen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(140, 244, 63, 94), 2.0)
  $g.DrawPath($framePen, $cardClip)
  $framePen.Dispose(); $cardClip.Dispose()

  # Feature strip under the screenshot card
  $featFont = New-Object System.Drawing.Font('Segoe UI', 10.5, [System.Drawing.FontStyle]::Bold)
  $greenBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(134, 239, 172))
  $g.DrawString('AdShield Active   •   Auto /go/ Resolver   •   Save Backups   •   Open Source', $featFont, $greenBrush, (New-Object System.Drawing.RectangleF($cardX, ($cardY + $cardH + 26), $cardW, 30)), $sfCenter)

  $bmp.Save('${OUT_PNG.replace(/'/g, "''")}', [System.Drawing.Imaging.ImageFormat]::Png)

  $orgFont.Dispose(); $titleFont.Dispose(); $subFont.Dispose(); $pillFont.Dispose(); $footFont.Dispose(); $featFont.Dispose()
  $roseBrush.Dispose(); $whiteBrush.Dispose(); $accentBrush.Dispose(); $mutedBrush.Dispose()
  $pillBg.Dispose(); $pillBorder.Dispose(); $pillText.Dispose(); $footBrush.Dispose(); $greenBrush.Dispose(); $sfCenter.Dispose()
} finally {
  $icon.Dispose()
  $shot.Dispose()
  $g.Dispose()
  $bmp.Dispose()
}
`;

  execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', psScript], {
    stdio: 'inherit',
  });

  fs.mkdirSync(path.dirname(BRAND_SOCIAL_PNG), { recursive: true });
  fs.copyFileSync(OUT_PNG, BRAND_SOCIAL_PNG);

  log.ok(`Generated .github/social-preview.png (1280x640, ${fs.statSync(OUT_PNG).size} bytes)`);
}

if (isDirectRun(import.meta.url)) {
  runScript('Assets :: Generate GitHub Social Preview (1280x640)', generateSocialPreview);
}
