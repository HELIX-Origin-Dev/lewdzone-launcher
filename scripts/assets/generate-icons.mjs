import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { IS_WIN, log, ROOT_DIR, runScript } from '../_common.mjs';

const SOURCE_PNG = path.join(ROOT_DIR, 'build', 'icons', 'source-512.png');
const PNG_OUT_DIR = path.join(ROOT_DIR, 'build', 'icons', 'png');
const PUBLIC_ICONS_DIR = path.join(ROOT_DIR, 'public', 'icons');
const BUILD_ICONS_DIR = path.join(ROOT_DIR, 'build', 'icons');

const ALL_SIZES = [16, 24, 32, 48, 64, 128, 180, 192, 256, 512, 1024];
const ICO_SIZES = [16, 24, 32, 48, 64, 128, 256];

/**
 * Resizes source PNG into target sizes using native OS high-quality imaging:
 * - Windows: .NET System.Drawing HighQualityBicubic
 * - macOS: sips
 * - Linux: ImageMagick (magick / convert)
 */
function resizePngBatch(srcPath, outDir, sizes) {
  fs.mkdirSync(outDir, { recursive: true });

  if (IS_WIN) {
    const sizeList = sizes.join(',');
    const psScript = `
Add-Type -AssemblyName System.Drawing
$src = [System.Drawing.Image]::FromFile('${srcPath.replace(/'/g, "''")}')
try {
  foreach ($s in @(${sizeList})) {
    $bmp = New-Object System.Drawing.Bitmap($s, $s, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.Clear([System.Drawing.Color]::Transparent)
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
    $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $g.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
    $g.DrawImage($src, 0, 0, $s, $s)
    $outFile = Join-Path '${outDir.replace(/'/g, "''")}' ("{0}x{0}.png" -f $s)
    $bmp.Save($outFile, [System.Drawing.Imaging.ImageFormat]::Png)
    $g.Dispose()
    $bmp.Dispose()
  }
} finally {
  $src.Dispose()
}
`;
    execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', psScript], {
      stdio: 'inherit',
    });
    return;
  }

  for (const s of sizes) {
    const outFile = path.join(outDir, `${s}x${s}.png`);
    if (process.platform === 'darwin') {
      execFileSync('sips', ['-z', String(s), String(s), srcPath, '--out', outFile], {
        stdio: 'ignore',
      });
    } else {
      execFileSync('convert', [srcPath, '-resize', `${s}x${s}`, outFile], { stdio: 'ignore' });
    }
  }
}

/**
 * Packs PNG frames into a standard multi-resolution Windows `.ico` container.
 */
function buildIcoBuffer(pngEntries) {
  const count = pngEntries.length;
  const headerSize = 6;
  const dirEntrySize = 16;
  let offset = headerSize + count * dirEntrySize;

  const header = Buffer.alloc(headerSize);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type = ICO
  header.writeUInt16LE(count, 4);

  const dirBuffers = [];
  const dataBuffers = [];

  for (const { size, data } of pngEntries) {
    const entry = Buffer.alloc(dirEntrySize);
    entry.writeUInt8(size >= 256 ? 0 : size, 0); // width (0 = 256)
    entry.writeUInt8(size >= 256 ? 0 : size, 1); // height (0 = 256)
    entry.writeUInt8(0, 2); // color palette
    entry.writeUInt8(0, 3); // reserved
    entry.writeUInt16LE(1, 4); // color planes
    entry.writeUInt16LE(32, 6); // bits per pixel
    entry.writeUInt32LE(data.length, 8); // PNG byte length
    entry.writeUInt32LE(offset, 12); // image data offset
    offset += data.length;
    dirBuffers.push(entry);
    dataBuffers.push(data);
  }

  return Buffer.concat([header, ...dirBuffers, ...dataBuffers]);
}

runScript('Assets :: Generate Branding Icons', async () => {
  if (!fs.existsSync(SOURCE_PNG)) {
    throw new Error(`Master icon not found at ${SOURCE_PNG}`);
  }

  log.step(`Resizing ${path.basename(SOURCE_PNG)} to ${ALL_SIZES.length} PNG dimensions...`);
  resizePngBatch(SOURCE_PNG, PNG_OUT_DIR, ALL_SIZES);
  log.ok(`Generated PNG set in build/icons/png/ (${ALL_SIZES.join(', ')} px)`);

  // Primary 512x512 icon.png for Linux/macOS & Electron runtime
  fs.copyFileSync(path.join(PNG_OUT_DIR, '512x512.png'), path.join(BUILD_ICONS_DIR, 'icon.png'));
  log.ok('Wrote build/icons/icon.png (512x512)');

  // Multi-frame Windows .ico
  log.step(`Packing multi-resolution Windows icon.ico (${ICO_SIZES.join(', ')} px)...`);
  const frames = ICO_SIZES.map((size) => ({
    size,
    data: fs.readFileSync(path.join(PNG_OUT_DIR, `${size}x${size}.png`)),
  }));
  const icoBuf = buildIcoBuffer(frames);
  fs.writeFileSync(path.join(BUILD_ICONS_DIR, 'icon.ico'), icoBuf);
  log.ok(`Wrote build/icons/icon.ico (${(icoBuf.length / 1024).toFixed(1)} KB)`);

  // Public renderer icons (served by Vite into dist/icons/)
  fs.mkdirSync(PUBLIC_ICONS_DIR, { recursive: true });
  fs.copyFileSync(path.join(PNG_OUT_DIR, '16x16.png'), path.join(PUBLIC_ICONS_DIR, 'favicon-16x16.png'));
  fs.copyFileSync(path.join(PNG_OUT_DIR, '32x32.png'), path.join(PUBLIC_ICONS_DIR, 'favicon-32x32.png'));
  fs.copyFileSync(path.join(PNG_OUT_DIR, '64x64.png'), path.join(PUBLIC_ICONS_DIR, 'icon-64x64.png'));
  fs.copyFileSync(path.join(PNG_OUT_DIR, '180x180.png'), path.join(PUBLIC_ICONS_DIR, 'apple-touch-icon.png'));
  fs.copyFileSync(path.join(PNG_OUT_DIR, '192x192.png'), path.join(PUBLIC_ICONS_DIR, 'icon-192x192.png'));
  fs.copyFileSync(path.join(BUILD_ICONS_DIR, 'icon.ico'), path.join(PUBLIC_ICONS_DIR, 'favicon.ico'));
  log.ok('Copied web & UI icons to public/icons/');
});
