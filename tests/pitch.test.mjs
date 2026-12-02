// Prüft die Tonerkennung mit synthetischen, geigenähnlichen Tönen (Sägezahn = viele Obertöne).
// Start: node tests/pitch.test.mjs
import { detectPitch, noteFromFreq, nearestString, centsBetween } from '../js/pitch.js';

const SR = 48000, N = 4096;
let failed = 0;

function tone(freq, { weakFundamental = false, noise = 0 } = {}) {
  const buf = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    let v = 0;
    for (let h = 1; h <= 12; h++) {
      let amp = 1 / h;
      if (weakFundamental && h === 1) amp = 0.2;
      v += amp * Math.sin(2 * Math.PI * freq * h * i / SR + h);
    }
    buf[i] = 0.2 * v + noise * (Math.random() * 2 - 1);
  }
  return buf;
}

function check(label, freq, opts) {
  const r = detectPitch(tone(freq, opts), SR);
  const err = centsBetween(r.freq, freq);
  const ok = Math.abs(err) < 2;
  if (!ok) failed++;
  console.log(`${ok ? 'OK ' : 'FEHLER'} ${label.padEnd(28)} soll ${freq.toFixed(2)} Hz  ist ${r.freq.toFixed(2)} Hz  (${err.toFixed(2)} Cent)`);
}

for (const [n, f] of [['G', 196], ['D', 293.66], ['A', 440], ['E', 659.26]]) {
  check(`Saite ${n}`, f);
  check(`Saite ${n}, 15 Cent zu tief`, f * Math.pow(2, -15 / 1200));
  check(`Saite ${n}, schwacher Grundton`, f, { weakFundamental: true });
  check(`Saite ${n}, mit Rauschen`, f, { noise: 0.05 });
}
check('hohes H (E-Saite gegriffen)', 987.77);

const silent = detectPitch(new Float32Array(N), SR);
if (silent.freq !== 0) { failed++; console.log('FEHLER Stille ergibt Ton'); } else console.log('OK  Stille wird ignoriert');

const n = noteFromFreq(466.16);
if (n.name !== 'B' || n.octave !== 4) { failed++; console.log('FEHLER Notenname', n); } else console.log('OK  Notenname B4');
if (nearestString(300).id !== 'D') { failed++; console.log('FEHLER Saitenzuordnung'); } else console.log('OK  Saitenzuordnung');

console.log(failed ? `\n${failed} Fehler` : '\nAlle Tests bestanden');
process.exit(failed ? 1 : 0);
