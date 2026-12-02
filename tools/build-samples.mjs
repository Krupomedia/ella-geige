// Baut die Geigen-Samples der App aus VSCO 2 Community Edition (CC0, Solo Violin).
// Quelle: https://github.com/sgossner/VSCO-2-CE  → Ordner "Strings/Solo Violin"
// Aufruf: node tools/build-samples.mjs <Ordner mit den WAV-Dateien>
// Ergebnis: samples/*.m4a (mono, AAC) + js/samples.js (Tonhöhe je Datei, gemessen)
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, statSync } from 'node:fs';
import { detectPitch } from '../js/pitch.js';

const SRC = process.argv[2];
if (!SRC) { console.error('Ordner mit den VSCO-WAV-Dateien angeben'); process.exit(1); }
const OUT = new URL('../samples/', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });

// Tremolo und Spiccato sind in VSCO eine Oktave zu tief benannt (gemessen) → Oktave +1
const up = (n) => n.replace(/(\d)$/, d => String(Number(d) + 1));
const down = (n) => n.replace(/(\d)$/, d => String(Number(d) - 1));
const NOTES = ['G3', 'A3', 'C4', 'E4', 'G4', 'A4', 'C5', 'E5', 'G5', 'A5', 'C6', 'E6'];

const JOBS = [];
for (const n of NOTES) {
  for (const dyn of ['p', 'f']) JOBS.push({ art: 'arco', dyn, note: n, file: `LLVln_ArcoVib_${n}_${dyn}.wav`, len: 4.6, fade: 0.35 });
  JOBS.push({ art: 'pizz', dyn: 'f', note: n, file: `LLVln_Pizz_${n}_f_RR1.wav`, len: 1.8, fade: 0.4 });
  JOBS.push({ art: 'spicc', dyn: 'f', note: n, file: `LLVln_spic_${down(n)}_v2_rr1.wav`, len: 0.7, fade: 0.15 });
  JOBS.push({ art: 'trem', dyn: 'f', note: n, file: `LLVln_trem_${down(n)}_v2_rr1.wav`, len: 4.0, fade: 0.35 });
}

const manifest = {};
let bytes = 0;
for (const j of JOBS) {
  const src = `${SRC}/${j.file}`;
  try { statSync(src); } catch { console.log('fehlt (übersprungen):', j.file); continue; }
  const name = `${j.art}_${j.dyn}_${j.note}`;
  const dst = `${OUT}${name}.m4a`;
  // Stille am Anfang entfernen, kürzen, ausblenden, mono, AAC
  const af = `silenceremove=start_periods=1:start_threshold=-48dB:start_silence=0.005,atrim=0:${j.len},afade=t=out:st=${(j.len - j.fade).toFixed(2)}:d=${j.fade}`;
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', src, '-af', af, '-ac', '1', '-ar', '44100', '-c:a', 'aac', '-b:a', '80k', dst]);
  bytes += statSync(dst).size;

  // Tonhöhe messen (Median über mehrere Fenster)
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', dst, '-ac', '1', '-ar', '44100', '-f', 'f32le', '-']);
  const buf = new Float32Array(raw.buffer, raw.byteOffset, Math.floor(raw.byteLength / 4));
  const fs = [];
  for (let t = 0.08; t < Math.min(j.len - 0.2, 2.0); t += 0.1) {
    const i = Math.floor(t * 44100);
    if (i + 4096 > buf.length) break;
    const r = detectPitch(buf.subarray(i, i + 4096), 44100, { minFreq: 150, maxFreq: 2600, minRms: 0.002 });
    if (r.freq && r.clarity > 0.8) fs.push(r.freq);
  }
  fs.sort((a, b) => a - b);
  // Lautheit (RMS der ersten Sekunde nach dem Einschwingen) zum Angleichen in der App
  let sq = 0, cnt = 0;
  for (let i = Math.floor(0.03 * 44100); i < Math.min(buf.length, 44100 * 1.0); i++) { sq += buf[i] * buf[i]; cnt++; }
  const rms = Math.sqrt(sq / Math.max(1, cnt));
  const nominal = 440 * Math.pow(2, (midi(j.note) - 69) / 12);
  let hz = fs.length ? fs[fs.length >> 1] : nominal;
  if (Math.abs(1200 * Math.log2(hz / nominal)) > 60) { console.log('Tonhöhe unsicher, nehme Sollwert:', name, hz.toFixed(1)); hz = nominal; }
  (manifest[`${j.art}_${j.dyn}`] ??= []).push({ note: j.note, hz: Math.round(hz * 100) / 100, rms: Math.round(rms * 10000) / 10000, file: `${name}.m4a` });
  console.log(name.padEnd(16), hz.toFixed(1), 'Hz', (1200 * Math.log2(hz / nominal)).toFixed(0), 'Cent');
}

writeFileSync(new URL('../js/samples.js', import.meta.url),
  `// Automatisch erzeugt von tools/build-samples.mjs – nicht von Hand ändern.\n` +
  `// Geigen-Aufnahmen: VSCO 2 Community Edition, Solo Violin (CC0, Versilian Studios / Sam Gossner)\n` +
  `export const SAMPLES = ${JSON.stringify(manifest, null, 1)};\n`);
writeFileSync(OUT + 'index.json', JSON.stringify(Object.values(manifest).flat().map(x => x.file)));
console.log(`\n${JOBS.length} Aufträge, ${(bytes / 1e6).toFixed(2)} MB`);

function midi(n) {
  const m = /^([A-G])(\d)$/.exec(n);
  return 12 * (Number(m[2]) + 1) + { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1]];
}
