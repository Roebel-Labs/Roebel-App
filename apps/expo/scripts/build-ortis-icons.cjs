#!/usr/bin/env node
/**
 * Generates every Ortis app icon from the vector mark (assets/images/ortis-mark.svg):
 * app icon, adaptive foreground, splash marks (light + dark), notification silhouette,
 * favicon and the alternate icons (assets/images/app-icons/<id>.png + <id>-fg.png).
 *
 *   node scripts/build-ortis-icons.cjs            (sharp resolved from node_modules)
 *   SHARP_PATH=/abs/path/to/sharp node scripts/build-ortis-icons.cjs
 *
 * Keep ALT_ICONS in sync with APP_ICONS (lib/chat-plus/catalog.ts) and
 * APP_ICON_BACKGROUNDS (app.config.ts).
 */
const fs = require('fs');
const path = require('path');

let sharp;
try {
  sharp = require(process.env.SHARP_PATH || 'sharp');
} catch {
  console.error('sharp not found — set SHARP_PATH to the sharp package directory.');
  process.exit(1);
}

const ROOT = path.resolve(__dirname, '..');
const IMG = path.join(ROOT, 'assets/images');
const MARK = fs.readFileSync(path.join(IMG, 'ortis-mark.svg'), 'utf8');

/** Alternate icons: id → [background, mark colour]. 'default' is icon.png itself. */
const ALT_ICONS = {
  nacht: ['#000000', '#FFFFFF'],
  stein: ['#E7E5E4', '#000000'],
  sand: ['#EDE4D3', '#000000'],
  wald: ['#2F4A3A', '#FFFFFF'],
  see: ['#1F3B57', '#FFFFFF'],
  abend: ['#7A3E2B', '#FFFFFF'],
};

function markSvg(color) {
  return Buffer.from(MARK.replace(/fill="#[0-9A-Fa-f]{6}"/g, `fill="${color}"`));
}

/** Mark at `ratio` of a square `size` canvas, centred, on `bg` (null = transparent). */
async function render(file, { size = 1024, ratio, color, bg = null }) {
  const markSize = Math.round(size * ratio);
  const mark = await sharp(markSvg(color), { density: 600 }).resize(markSize, markSize).png().toBuffer();
  const off = Math.round((size - markSize) / 2);
  await sharp({
    create: { width: size, height: size, channels: 4, background: bg ?? { r: 0, g: 0, b: 0, alpha: 0 } },
  })
    .composite([{ input: mark, left: off, top: off }])
    .flatten(bg ? { background: bg } : false)
    .png()
    .toFile(path.join(IMG, file));
  console.log('wrote', file);
}

(async () => {
  // iOS / store icon: opaque white, mark ~62 % wide.
  await render('icon.png', { ratio: 0.62, color: '#000000', bg: '#FFFFFF' });
  // Android adaptive foreground: transparent, mark inside the 66 % safe zone.
  await render('adaptive-icon.png', { ratio: 0.5, color: '#000000' });
  // Native splash marks (expo-splash-screen image, light + dark).
  await render('splash-icon.png', { ratio: 0.9, color: '#000000' });
  await render('splash-icon-dark.png', { ratio: 0.9, color: '#FFFFFF' });
  // Android notification: white silhouette on transparent.
  await render('notification-icon.png', { size: 256, ratio: 0.8, color: '#FFFFFF' });
  // Web favicon.
  await render('favicon.png', { size: 48, ratio: 0.9, color: '#000000', bg: '#FFFFFF' });
  // PWA icons (public/icons, Expo web build).
  for (const size of [192, 512]) {
    await render(`../../public/icons/icon-${size}.png`, { size, ratio: 0.7, color: '#000000', bg: '#FFFFFF' });
    await render(`../../public/icons/maskable-${size}.png`, { size, ratio: 0.5, color: '#000000', bg: '#FFFFFF' });
  }
  await render('../../public/icons/apple-touch-icon.png', { size: 180, ratio: 0.62, color: '#000000', bg: '#FFFFFF' });
  for (const [id, [bg, color]] of Object.entries(ALT_ICONS)) {
    await render(`app-icons/${id}.png`, { ratio: 0.62, color, bg });
    await render(`app-icons/${id}-fg.png`, { ratio: 0.5, color });
  }
})();
