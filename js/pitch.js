// Tonhöhenerkennung nach der McLeod-Pitch-Methode (MPM, "normalized square difference").
// Robust auch bei der G-Saite, deren Grundton oft schwächer ist als die Obertöne.
// Reines Modul ohne Browser-Abhängigkeiten – wird auch von den Tests in Node genutzt.

export function detectPitch(buf, sampleRate, opts = {}) {
  const minFreq = opts.minFreq ?? 150;
  const maxFreq = opts.maxFreq ?? 1600;
  const minRms = opts.minRms ?? 0.008;
  const k = opts.k ?? 0.9;

  const n = buf.length;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += buf[i] * buf[i];
  const rms = Math.sqrt(sum / n);
  if (rms < minRms) return { freq: 0, clarity: 0, rms };

  const minTau = Math.max(2, Math.floor(sampleRate / maxFreq));
  const maxTau = Math.min(n - 1, Math.ceil(sampleRate / minFreq));
  const nsdf = new Float32Array(maxTau + 2);

  for (let tau = 0; tau <= maxTau + 1; tau++) {
    let acf = 0, m = 0;
    const len = n - tau;
    for (let i = 0; i < len; i++) {
      const a = buf[i], b = buf[i + tau];
      acf += a * b;
      m += a * a + b * b;
    }
    nsdf[tau] = m > 0 ? (2 * acf) / m : 0;
  }

  // Schlüssel-Maxima: höchster Wert je positivem Bereich nach einem Nulldurchgang
  const peaks = [];
  let tau = 1;
  while (tau < maxTau && nsdf[tau] > 0) tau++; // ersten positiven Bereich (um tau=0) überspringen
  let best = -1, bestTau = -1;
  for (; tau <= maxTau; tau++) {
    if (nsdf[tau] > 0) {
      if (nsdf[tau] > best && tau >= minTau) { best = nsdf[tau]; bestTau = tau; }
    } else if (bestTau !== -1) {
      peaks.push(bestTau);
      best = -1; bestTau = -1;
    }
  }
  if (bestTau !== -1) peaks.push(bestTau);
  if (!peaks.length) return { freq: 0, clarity: 0, rms };

  let highest = 0;
  for (const p of peaks) highest = Math.max(highest, nsdf[p]);
  const chosen = peaks.find(p => nsdf[p] >= k * highest);

  // Parabel-Interpolation für Genauigkeit unter einem Sample
  const y0 = nsdf[chosen - 1], y1 = nsdf[chosen], y2 = nsdf[chosen + 1];
  const denom = y0 - 2 * y1 + y2;
  const shift = denom !== 0 ? (0.5 * (y0 - y2)) / denom : 0;
  const period = chosen + shift;

  return { freq: sampleRate / period, clarity: y1, rms };
}

// Deutsche Notennamen (H statt B, B = Bes)
const NAMES = ['C', 'Cis', 'D', 'Dis', 'E', 'F', 'Fis', 'G', 'Gis', 'A', 'B', 'H'];

export function noteFromFreq(freq, refA = 440) {
  const midiFloat = 69 + 12 * Math.log2(freq / refA);
  const midi = Math.round(midiFloat);
  return {
    midi,
    name: NAMES[((midi % 12) + 12) % 12],
    octave: Math.floor(midi / 12) - 1,
    cents: (midiFloat - midi) * 100,
  };
}

export function centsBetween(freq, target) {
  return 1200 * Math.log2(freq / target);
}

// Leere Saiten der Geige (MIDI-Nummern), von tief nach hoch
export const STRINGS = [
  { id: 'G', midi: 55, label: 'G' },
  { id: 'D', midi: 62, label: 'D' },
  { id: 'A', midi: 69, label: 'A' },
  { id: 'E', midi: 76, label: 'E' },
];

export function midiToFreq(midi, refA = 440) {
  return refA * Math.pow(2, (midi - 69) / 12);
}

export function nearestString(freq, refA = 440) {
  let best = STRINGS[0], bestDist = Infinity;
  for (const s of STRINGS) {
    const d = Math.abs(centsBetween(freq, midiToFreq(s.midi, refA)));
    if (d < bestDist) { bestDist = d; best = s; }
  }
  return best;
}
