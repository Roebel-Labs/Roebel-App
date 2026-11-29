#!/usr/bin/env node
// Synthesises the chat notification tones (assets/audio/chat/*.wav). No samples, no licences:
// every tone is additive synthesis with simple envelopes. Run: node apps/expo/scripts/gen-chat-sounds.mjs
import fs from 'node:fs';
import path from 'node:path';

const OUT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', 'assets', 'audio', 'chat');
const SR = 44100;

const midi = (n) => 440 * 2 ** ((n - 69) / 12);

/** A struck note: partials [ratio, gain], exponential decay. */
function note(buf, t0, freq, { dur = 0.8, gain = 0.5, decay = 4, partials = [[1, 1]], attack = 0.004, vibrato = 0 } = {}) {
  const s0 = Math.floor(t0 * SR);
  const n = Math.floor(dur * SR);
  for (let i = 0; i < n && s0 + i < buf.length; i++) {
    const t = i / SR;
    const env = Math.min(1, t / attack) * Math.exp(-decay * t);
    let v = 0;
    const f = freq * (1 + vibrato * Math.sin(2 * Math.PI * 5.5 * t));
    for (const [r, g] of partials) v += g * Math.sin(2 * Math.PI * f * r * t);
    buf[s0 + i] += v * env * gain;
  }
}

/** Pitch glide (for the drop / bubble). */
function glide(buf, t0, f0, f1, { dur = 0.25, gain = 0.5, decay = 10 } = {}) {
  const s0 = Math.floor(t0 * SR);
  const n = Math.floor(dur * SR);
  let phase = 0;
  for (let i = 0; i < n && s0 + i < buf.length; i++) {
    const t = i / SR;
    const f = f0 * (f1 / f0) ** (t / dur);
    phase += (2 * Math.PI * f) / SR;
    const env = Math.min(1, t / 0.003) * Math.exp(-decay * t);
    buf[s0 + i] += Math.sin(phase) * env * gain;
  }
}

function noiseBurst(buf, t0, { dur = 0.05, gain = 0.3, decay = 60, lp = 0.2 } = {}) {
  const s0 = Math.floor(t0 * SR);
  let y = 0;
  for (let i = 0; i < dur * SR && s0 + i < buf.length; i++) {
    y += lp * ((Math.random() * 2 - 1) - y);
    buf[s0 + i] += y * Math.exp(-decay * (i / SR)) * gain;
  }
}

const BELL = [[1, 1], [2.0, 0.5], [2.76, 0.35], [5.4, 0.2], [8.93, 0.08]];
const SOFT = [[1, 1], [2, 0.15], [3, 0.05]];

const TONES = {
  glocke: [1.6, (b) => { note(b, 0, midi(64), { dur: 1.6, decay: 2.2, partials: BELL, gain: 0.35 }); note(b, 0.32, midi(59), { dur: 1.3, decay: 2.4, partials: BELL, gain: 0.3 }); }],
  tropfen: [0.5, (b) => { glide(b, 0, 900, 1800, { dur: 0.12, gain: 0.6, decay: 25 }); glide(b, 0.16, 1100, 2000, { dur: 0.1, gain: 0.25, decay: 30 }); }],
  welle: [1.4, (b) => { [60, 64, 67, 72].forEach((m, i) => note(b, i * 0.11, midi(m), { dur: 1.1, decay: 3, partials: SOFT, gain: 0.22, attack: 0.03 })); }],
  windspiel: [1.6, (b) => { [84, 88, 91, 86, 93].forEach((m, i) => note(b, i * 0.09 + Math.random() * 0.03, midi(m), { dur: 1.2, decay: 3.5, partials: BELL, gain: 0.14 })); }],
  blubb: [0.45, (b) => { glide(b, 0, 300, 700, { dur: 0.09, gain: 0.6, decay: 20 }); glide(b, 0.12, 380, 900, { dur: 0.08, gain: 0.45, decay: 24 }); }],
  ping: [0.7, (b) => { note(b, 0, midi(88), { dur: 0.7, decay: 6, partials: [[1, 1], [2.01, 0.2]], gain: 0.4 }); }],
  harfe: [1.4, (b) => { [67, 71, 74, 79].forEach((m, i) => note(b, i * 0.07, midi(m), { dur: 1.2, decay: 3.2, partials: [[1, 1], [2, 0.4], [3, 0.2], [4, 0.1]], gain: 0.18 })); }],
  klopfen: [0.5, (b) => { [0, 0.14].forEach((t) => { noiseBurst(b, t, { gain: 0.5, lp: 0.08, decay: 50 }); note(b, t, 180, { dur: 0.12, decay: 35, gain: 0.5 }); }); }],
  fanfare: [1.0, (b) => { [[67, 0], [72, 0.12], [76, 0.24], [79, 0.36]].forEach(([m, t]) => note(b, t, midi(m), { dur: t > 0.3 ? 0.6 : 0.16, decay: t > 0.3 ? 3 : 8, partials: [[1, 1], [2, 0.5], [3, 0.35], [4, 0.2]], gain: 0.17, attack: 0.015, vibrato: t > 0.3 ? 0.004 : 0 })); }],
  leise: [0.8, (b) => { note(b, 0, midi(76), { dur: 0.8, decay: 4.5, partials: SOFT, gain: 0.16, attack: 0.04 }); }],
};

function writeWav(file, samples) {
  let peak = 0;
  for (const s of samples) peak = Math.max(peak, Math.abs(s));
  const norm = peak > 0.89 ? 0.89 / peak : 1;
  const data = Buffer.alloc(samples.length * 2);
  const fade = Math.floor(0.02 * SR);
  samples.forEach((s, i) => {
    const tail = i > samples.length - fade ? (samples.length - i) / fade : 1;
    data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, s * norm * tail)) * 32767), i * 2);
  });
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8);
  h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(SR, 24); h.writeUInt32LE(SR * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(data.length, 40);
  fs.writeFileSync(file, Buffer.concat([h, data]));
}

fs.mkdirSync(OUT, { recursive: true });
for (const [id, [dur, fn]] of Object.entries(TONES)) {
  const buf = new Float64Array(Math.floor(dur * SR));
  fn(buf);
  writeWav(path.join(OUT, `${id}.wav`), buf);
  console.log(`✓ ${id}.wav`);
}
