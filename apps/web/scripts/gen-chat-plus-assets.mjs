#!/usr/bin/env node
// Chat-Plus artwork on kie.ai: Nano Banana Pro draws the still, GPT Image 2.6 animates it as a GIF loop.
//
//   onboarding/<id>.webp   — animated illustration per feature page of the chat onboarding sheet
//   stickers/<id>.webp     — the free animated "Röbel-Freunde" sticker pack (transparent)
//   icons/<id>.png         — alternate app icons (still only; copied into apps/expo/assets/images/app-icons)
//
// Usage (from the repo root):
//   KIE_API_KEY=… NODE_PATH=node_modules/.pnpm/sharp@0.34.5/node_modules \
//     node apps/web/scripts/gen-chat-plus-assets.mjs [ids…] [--group onboarding|stickers|icons] [--still-only]
//
// Raw files land in $TMPDIR/chat-plus-raw so a bad take can be re-encoded without paying again.
// Encoded output goes to apps/web/public/chat-plus/<group>/.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const sharp = require('sharp');

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const OUT = path.join(ROOT, 'public', 'chat-plus');
const RAW = path.join(os.tmpdir(), 'chat-plus-raw');
const ICON_SRC = 'https://www.roebel.app/apple-touch-icon.png';

const ILLU_STYLE =
  'Flat vector illustration in a friendly sticker style: bold clean dark outlines, simple rounded shapes, a few small ' +
  'sparkles. Palette: navy blue #00498B, light sky blue, warm sunny yellow, coral pink and soft mint green. ' +
  'Perfectly flat solid background colour #E9EEF5, no gradient, no shadow on the background. One centred motif ' +
  'with generous empty margin around it. No text, no letters, no logos.';

const STICKER_STYLE =
  'Cute cartoon sticker, bold dark outlines, thick white die-cut border around the whole character, vivid flat ' +
  'colours, expressive face, centred, isolated on a plain pure white background. Original character design.';

const KEEP_ILLU =
  'Keep the drawing style, colours, composition and framing exactly as in the image. Keep the flat background colour ' +
  'exactly the same and fully flat. Static camera, motif stays centred and the same size. No text. The first and ' +
  'last frame match so the loop is seamless.';

const KEEP_STICKER =
  'Keep the character design, white die-cut border, colours and framing exactly as in the image, transparent ' +
  'background. Static camera, character stays centred and the same size. The first and last frame match so the ' +
  'loop is seamless.';

const ONBOARDING = {
  themes: {
    still: 'A large chat speech bubble being painted by a round paintbrush, next to a painter palette with six ' +
      'colourful paint blobs (navy, coral, yellow, mint, purple, sky blue).',
    anim: 'The brush sweeps across the bubble and its colour shifts smoothly from navy to coral to mint and back to navy.',
  },
  stickers: {
    still: 'A cheerful white seagull character waving one wing, surrounded by a few small sticker-like hearts and stars.',
    anim: 'The seagull waves its wing happily and bobs up and down, the hearts float up gently.',
  },
  icons: {
    still: 'A neat 3x3 grid of rounded-square app icons in different colours (navy, gold, coral, mint, night-black, ' +
      'pastel lilac), each with a tiny simple white windmill symbol.',
    anim: 'The app icons pop one after another with a small bounce, a sparkle twinkles over the middle icon.',
  },
  sounds: {
    still: 'A golden hand bell with small musical notes and curved sound waves around it.',
    anim: 'The bell swings left and right ringing, musical notes float up and fade, sound waves pulse outward.',
  },
  lists: {
    still: 'Three stacked rounded chat-list cards in coral pink with a small group avatar circle, and a mint green ' +
      'pipette dropping a mint drop onto the top card.',
    anim: 'The pipette squeezes and a drop falls, the cards change colour from coral to mint in a wave from top to bottom.',
  },
  pins: {
    still: 'Two overlapping chat bubbles in mint and cream, with a bright green push pin stuck on top.',
    anim: 'The push pin drops in from above, sticks with a small bounce and the bubbles wiggle once.',
  },
  reactions: {
    still: 'A rounded pill-shaped reaction bar holding five simple cartoon reaction icons: thumbs up, red heart, ' +
      'laughing face, surprised face, folded hands.',
    anim: 'Each reaction icon pops up with a small bounce one after another, the heart beats once.',
  },
  focus: {
    still: 'A mint calendar sheet with little squares next to a green notification bell.',
    anim: 'The bell rings, then a diagonal slash draws across it and the bell goes calm and quiet, then the slash fades ' +
      'and the loop restarts.',
  },
};

const STICKERS = {
  moin: { still: 'A white seagull with an orange beak waving hello, a speech bubble that says "Moin!"', anim: 'waves the wing hello and bobs its head' },
  muehle: { still: 'A cute windmill character with a smiling face, holding a big red heart', anim: 'the windmill sails turn slowly while it hugs the heart, which beats' },
  lachen: { still: 'A silver lake fish character laughing so hard it cries happy tears', anim: 'shakes with laughter, tears of joy fly off' },
  storch: { still: 'A white stork with red legs giving a thumbs up with its wing', anim: 'nods confidently and pumps the thumbs-up' },
  gutenacht: { still: 'A sleepy little sailboat character wearing a nightcap, a speech bubble that says "Gute Nacht"', anim: 'rocks gently on tiny waves and yawns, a small Z floats up' },
  ente: { still: 'A yellow duck with a totally shocked face, eyes wide open', anim: 'jumps a little in shock, feathers ruffle' },
  regen: { still: 'A small sad grey rain cloud crying big blue drops', anim: 'sobs, raindrops fall and the cloud trembles' },
  sonne: { still: 'A cool sun character wearing black sunglasses, grinning', anim: 'grooves to a beat, sun rays pulse, sunglasses glint' },
  kaffee: { still: 'A cute coffee cup character with steam, a speech bubble that says "Kaffee?"', anim: 'steam swirls up, the cup tilts its head invitingly' },
  fischbroetchen: { still: 'A fish sandwich (Fischbrötchen) character dancing happily', anim: 'dances from side to side with little hops' },
  danke: { still: 'A hedgehog character holding up a sign that says "Danke!"', anim: 'bows happily and lifts the sign, small hearts appear' },
  party: { still: 'A brick church tower character wearing a party hat, colourful confetti around', anim: 'confetti bursts and falls, the tower bounces happily' },
};

const ICONS = {
  nacht: 'Same icon redesigned for night: deep black-navy background, the circle and windmill skyline in soft glowing moonlight white with a faint starry sky.',
  gold: 'Same icon in luxurious gold: rich dark navy background with the circle and windmill skyline in shiny polished gold.',
  pastell: 'Same icon in soft pastel: pale lilac background with the circle and windmill skyline in white and a pastel blue inner area.',
  sonnenuntergang: 'Same icon at sunset: warm orange-to-pink sunset gradient inside the circle, windmill skyline as a dark navy silhouette, coral background.',
  minze: 'Same icon in fresh mint: mint green background, white circle, windmill skyline in deep teal.',
  winter: 'Same icon in winter: navy background with soft falling snowflakes, the circle and skyline covered with a little snow on top.',
};

function readKey() {
  if (process.env.KIE_API_KEY) return process.env.KIE_API_KEY.trim();
  try {
    const env = fs.readFileSync(path.join(ROOT, '.env.local'), 'utf8');
    const m = /^KIE_API_KEY=(.+)$/m.exec(env);
    if (m) return m[1].trim();
  } catch {}
  throw new Error('KIE_API_KEY missing (env or apps/web/.env.local)');
}

const KEY = readKey();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function kie(pathname, init) {
  const res = await fetch(`https://api.kie.ai/api/v1${pathname}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${KEY}`, ...(init?.headers ?? {}) },
  });
  const body = await res.json();
  if (body.code !== 200) throw new Error(`kie ${pathname}: ${body.code} ${body.msg}`);
  return body.data;
}

async function runTask(label, model, input) {
  const { taskId } = await kie('/jobs/createTask', { method: 'POST', body: JSON.stringify({ model, input }) });
  for (let i = 0; i < 120; i++) {
    await sleep(6000);
    const d = await kie(`/jobs/recordInfo?taskId=${taskId}`);
    if (d.state === 'success') return JSON.parse(d.resultJson).resultUrls[0];
    if (d.state === 'fail') throw new Error(`${label} failed: ${d.failMsg}`);
  }
  throw new Error(`${label} timed out (${taskId})`);
}

const still = (label, prompt, imageInput = []) =>
  runTask(`${label}/still`, 'nano-banana-pro', {
    prompt,
    image_input: imageInput,
    aspect_ratio: '1:1',
    resolution: '1K',
    output_format: 'png',
  });

const animate = (label, prompt, url, transparent) =>
  runTask(`${label}/anim`, 'gpt-image-2-6/sunburst-image-to-image', {
    prompt,
    input_urls: [url],
    aspect_ratio: '1:1',
    resolution: '1K',
    quality: 'medium',
    background: transparent ? 'transparent' : 'auto',
    output_format: 'gif',
    frame_count: '16',
    frame_duration_ms: 110,
  });

async function download(url, file) {
  fs.writeFileSync(file, Buffer.from(await (await fetch(url)).arrayBuffer()));
  return file;
}

const WALLPAPER =
  'A seamless repeating doodle wallpaper pattern for a chat background, thin uniform black line drawings on a pure ' +
  'white background, evenly spread small icons with no overlaps: windmills, sailboats, fish, seagulls, storks, ' +
  'church towers, ducks, reeds, waves, sun, coffee cups, bicycles, hearts, little stars. Simple outline icons only, ' +
  'no fill, no shading, no text, no colour.';

function jobsFor(group, ids) {
  if (group === 'wallpaper') return [{ group, id: 'pattern', wallpaper: true, stillPrompt: WALLPAPER }];
  const pick = (table) => Object.keys(table).filter((id) => !ids.length || ids.includes(id));
  if (group === 'onboarding')
    return pick(ONBOARDING).map((id) => ({
      group, id,
      stillPrompt: `${ONBOARDING[id].still} ${ILLU_STYLE}`,
      animPrompt: `Animate this exact illustration as a seamless looping animation: ${ONBOARDING[id].anim} ${KEEP_ILLU}`,
      size: 480,
    }));
  if (group === 'stickers')
    return pick(STICKERS).map((id) => ({
      group, id, transparent: true,
      stillPrompt: `${STICKERS[id].still}. ${STICKER_STYLE}`,
      animPrompt: `Animate this exact sticker as a seamless looping animation: the character ${STICKERS[id].anim}. ${KEEP_STICKER}`,
      size: 320,
    }));
  return pick(ICONS).map((id) => ({
    group, id, iconOnly: true,
    stillPrompt: `This is an app icon. ${ICONS[id]} Keep the exact same composition, shapes and proportions: a ring ` +
      'with two church spires and a windmill skyline in the middle. Flat square full-bleed icon, no rounded corners, no text.',
  }));
}

async function runJob(job, stillOnly) {
  const label = `${job.group}/${job.id}`;
  const dir = path.join(OUT, job.group);
  fs.mkdirSync(dir, { recursive: true });
  const stillUrl = job.wallpaper
    ? await runTask(`${label}/still`, 'nano-banana-pro', { prompt: job.stillPrompt, image_input: [], aspect_ratio: '9:16', resolution: '2K', output_format: 'png' })
    : await still(label, job.stillPrompt, job.iconOnly ? [ICON_SRC] : []);
  const stillFile = await download(stillUrl, path.join(RAW, `${job.group}-${job.id}.png`));
  if (job.wallpaper) {
    // Template image: line darkness → alpha on white, so the app can tint it per theme (expo-image tintColor).
    const { data, info } = await sharp(stillFile).resize(900).greyscale().raw().toBuffer({ resolveWithObject: true });
    const rgba = Buffer.alloc(info.width * info.height * 4);
    for (let i = 0; i < info.width * info.height; i++) {
      rgba[i * 4] = rgba[i * 4 + 1] = rgba[i * 4 + 2] = 255;
      rgba[i * 4 + 3] = Math.max(0, Math.min(255, (235 - data[i]) * 1.4));
    }
    const out = path.resolve(ROOT, '..', 'expo', 'assets', 'images', 'chat-wallpaper.png');
    await sharp(rgba, { raw: { width: info.width, height: info.height, channels: 4 } }).png({ compressionLevel: 9, palette: true }).toFile(out);
    console.log(`✓ wallpaper ${Math.round(fs.statSync(out).size / 1024)} KB`);
    return;
  }
  if (job.iconOnly) {
    const out = path.join(dir, `${job.id}.png`);
    await sharp(stillFile).resize(1024, 1024, { fit: 'cover' }).png().toFile(out);
    console.log(`✓ ${label}.png`);
    return;
  }
  // The still doubles as a static poster (Reduce Motion / first paint).
  await sharp(stillFile).resize(job.size, job.size).webp({ quality: 80 }).toFile(path.join(dir, `${job.id}-still.webp`));
  if (stillOnly) return console.log(`✓ ${label} (still)`);
  const gifUrl = await animate(label, job.animPrompt, stillUrl, job.transparent);
  const gif = await download(gifUrl, path.join(RAW, `${job.group}-${job.id}.gif`));
  const out = path.join(dir, `${job.id}.webp`);
  await sharp(gif, { animated: true })
    .resize(job.size, job.size, { fit: 'cover' })
    .webp({ quality: 72, effort: 6, loop: 0 })
    .toFile(out);
  console.log(`✓ ${label}.webp ${Math.round(fs.statSync(out).size / 1024)} KB`);
}

async function main() {
  const args = process.argv.slice(2);
  const gIdx = args.indexOf('--group');
  const groups = gIdx >= 0 ? [args.splice(gIdx, 2)[1]] : ['onboarding', 'stickers', 'icons'];
  const soIdx = args.indexOf('--still-only');
  const stillOnly = soIdx >= 0 && !!args.splice(soIdx, 1);
  fs.mkdirSync(RAW, { recursive: true });
  const jobs = groups.flatMap((g) => jobsFor(g, args));
  const results = await Promise.allSettled(
    jobs.map(async (job, i) => {
      await sleep(i * 900); // stay under the createTask rate limit
      await runJob(job, stillOnly);
    }),
  );
  const failed = results.filter((r) => r.status === 'rejected');
  failed.forEach((r) => console.error('✗', r.reason?.message ?? r.reason));
  process.exitCode = failed.length ? 1 : 0;
}

main();
