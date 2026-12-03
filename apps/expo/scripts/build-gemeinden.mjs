#!/usr/bin/env node
/**
 * Builds assets/data/gemeinden-de.json — every German Gemeinde as a compact array
 *   [ags, name, stateCode, lat, lng, population]
 * from the Destatis "Gemeindeverzeichnis – Auszug" (GV-ISys, xlsx).
 *
 * Source: Statistisches Bundesamt (Destatis), Gemeindeverzeichnis-Informationssystem GV-ISys,
 * Datenlizenz Deutschland – Namensnennung – Version 2.0 (https://www.govdata.de/dl-de/by-2-0).
 *
 *   curl -L -o /tmp/gv.xlsx "https://www.destatis.de/DE/Themen/Laender-Regionen/Regionales/Gemeindeverzeichnis/Administrativ/Archiv/GVAuszugJ/31122024_Auszug_GV.xlsx?__blob=publicationFile"
 *   node scripts/build-gemeinden.mjs /tmp/gv.xlsx
 *
 * The raw download is NOT committed. Needs the `unzip` CLI (macOS/Linux default).
 */
import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const src = process.argv[2];
if (!src) {
  console.error('usage: node scripts/build-gemeinden.mjs <Auszug_GV.xlsx>');
  process.exit(1);
}

// Land key (first two AGS digits) → our state codes (lib/place-prefs.ts STATES).
const LAND_TO_CODE = {
  '01': 'sh', '02': 'hh', '03': 'ni', '04': 'hb', '05': 'nw', '06': 'he', '07': 'rp', '08': 'bw',
  '09': 'by', '10': 'sl', '11': 'be', '12': 'bb', '13': 'mv', '14': 'sn', '15': 'st', '16': 'th',
};

const unzip = (entry) => execFileSync('unzip', ['-p', src, entry], { maxBuffer: 1 << 30 }).toString('utf8');

const decode = (s) =>
  s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

// Shared strings
const shared = [];
for (const m of unzip('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)) {
  shared.push(decode([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join('')));
}

// The data sheet is the one with the most content (the other is the "Inhalt" cover).
const rels = unzip('xl/workbook.xml');
const sheetCount = (rels.match(/<sheet /g) || []).length;
let sheetXml = '';
for (let i = 1; i <= sheetCount; i++) {
  const xml = unzip(`xl/worksheets/sheet${i}.xml`);
  if (xml.length > sheetXml.length) sheetXml = xml;
}

const colIndex = (ref) => {
  const letters = ref.match(/^[A-Z]+/)[0];
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
};

const out = [];
for (const row of sheetXml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
  const cells = [];
  for (const c of row[1].matchAll(/<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
    const [, ref, attrs, inner = ''] = c;
    const v = inner.match(/<v>([\s\S]*?)<\/v>/)?.[1];
    const isShared = /t="s"/.test(attrs);
    const inline = inner.match(/<t[^>]*>([\s\S]*?)<\/t>/)?.[1];
    cells[colIndex(ref)] = isShared && v != null ? shared[Number(v)] : v != null ? decode(v) : inline != null ? decode(inline) : '';
  }
  // Column layout (Auszug GV): A Satzart, B Textkennzeichen, C Land, D RB, E Kreis, F VB, G Gem,
  // H Name, I Fläche, J Bevölkerung, K männl., L weibl., M je km², N PLZ, O Längengrad, P Breitengrad.
  if (cells[0] !== '60') continue; // 60 = Gemeinde
  const ags = `${cells[2]}${cells[3]}${cells[4]}${cells[6]}`;
  const state = LAND_TO_CODE[cells[2]];
  // Drop the official status suffix ("Röbel/Müritz, Stadt" → "Röbel/Müritz").
  const name = (cells[7] || '').replace(/\s+/g, ' ').trim().split(', ')[0];
  const pop = Number(String(cells[9] || '0').replace(/\s/g, '')) || 0;
  const lng = Number(String(cells[14] || '').replace(',', '.'));
  const lat = Number(String(cells[15] || '').replace(',', '.'));
  if (ags.length !== 8 || !state || !name || !Number.isFinite(lat) || !Number.isFinite(lng)) continue;
  out.push([ags, name, state, Math.round(lat * 1e4) / 1e4, Math.round(lng * 1e4) / 1e4, pop]);
}

out.sort((a, b) => b[5] - a[5]);
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'data');
mkdirSync(dir, { recursive: true });
writeFileSync(path.join(dir, 'gemeinden-de.json'), JSON.stringify(out));
const perState = {};
for (const g of out) perState[g[2]] = (perState[g[2]] || 0) + 1;
console.log(`wrote ${out.length} Gemeinden`, perState);
