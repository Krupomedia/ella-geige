// Griffbrett der Geige in der 1. Lage: Tonarten, Fingersätze, Tonleitern.
// Zeichnet das Griffbrett als SVG (Sattel oben, Saiten G D A E von links nach rechts).

export const OPEN = [55, 62, 69, 76];          // MIDI der leeren Saiten G3 D4 A4 E5
export const STRING_NAMES = ['G', 'D', 'A', 'E'];
const LETTER_PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

// Halbtöne über der leeren Saite → Finger in der 1. Lage
const FINGER = ['0', '1', '1', '2', '2', '3', '3', '4'];
const FINGER_TXT = ['leere Saite', '1. Finger tief', '1. Finger', '2. Finger tief', '2. Finger hoch', '3. Finger', '3. Finger hoch', '4. Finger'];

export const KEYS = {
  D: { name: 'D-Dur', root: 2, pcs: ['D', 'E', 'F#', 'G', 'A', 'B', 'C#'],
    tip: 'Auf allen Saiten: Finger 2 hoch – eng am 3. Finger. Zwischen 1 und 2 ist eine Lücke.' },
  A: { name: 'A-Dur', root: 9, pcs: ['A', 'B', 'C#', 'D', 'E', 'F#', 'G#'],
    tip: 'Wie D-Dur, nur auf G- und D-Saite rutscht der 3. Finger hoch (Cis, Gis).' },
  G: { name: 'G-Dur', root: 7, pcs: ['G', 'A', 'B', 'C', 'D', 'E', 'F#'],
    tip: 'G- und D-Saite: Finger 2 hoch. A- und E-Saite: Finger 2 tief – eng am 1. Finger (C, G).' },
  C: { name: 'C-Dur', root: 0, pcs: ['C', 'D', 'E', 'F', 'G', 'A', 'B'],
    tip: 'Finger 2 tief auf D-, A- und E-Saite (F, C, G). Auf der E-Saite auch Finger 1 tief (F).' },
  all: { name: 'Alle Töne', root: null, pcs: ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'G#', 'A', 'Bb', 'B'],
    tip: 'Alle Töne der 1. Lage. Kreuz (♯) = einen Halbton höher, B (♭) = einen Halbton tiefer.' },
};

// Schreibweise (z. B. "F#4") eines MIDI-Tons in einer Tonart; null = nicht in der Tonart
export function spell(midi, keyId) {
  const pc = ((midi % 12) + 12) % 12;
  const name = KEYS[keyId].pcs.find(p => (LETTER_PC[p[0]] + (p[1] === '#' ? 1 : p[1] === 'b' ? -1 : 0) + 12) % 12 === pc);
  if (!name) return null;
  return name + (Math.floor(midi / 12) - 1);
}
// Deutscher Name: F# → Fis, Bb → B, B → H, Eb → Es
export function deName(sci) {
  const l = sci[0], acc = sci[1] === '#' || sci[1] === 'b' ? sci[1] : '';
  if (acc === '#') return (l === 'B' ? 'H' : l) + 'is';
  if (acc === 'b') return l === 'B' ? 'B' : l === 'E' ? 'Es' : l === 'A' ? 'As' : l + 'es';
  return l === 'B' ? 'H' : l;
}
export const midiOf = sci => {
  const m = /^([A-G])(#|b)?(\d)$/.exec(sci);
  return 12 * (Number(m[3]) + 1) + LETTER_PC[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
};
// Wo spielt man den Ton in der 1. Lage? (leere Saite bevorzugt, kein 4. Finger)
export function place(midi) {
  for (let i = 3; i >= 0; i--) if (midi >= OPEN[i] && midi - OPEN[i] <= 7) return { str: i, s: midi - OPEN[i] };
  return null;
}
export const fingerDigit = s => FINGER[s];
export const fingerText = s => FINGER_TXT[s];

// Übungen für Tonleitern und Intonations-Trainer
export const SCALES = [
  { id: 'leer', name: 'Leere Saiten', notes: ['G3', 'D4', 'A4', 'E5'] },
  { id: 'D1', name: 'D-Dur', sub: '1 Oktave', key: 'D', from: 'D4', oct: 1 },
  { id: 'A1', name: 'A-Dur', sub: '1 Oktave', key: 'A', from: 'A4', oct: 1 },
  { id: 'G1', name: 'G-Dur', sub: '1 Oktave', key: 'G', from: 'G3', oct: 1 },
  { id: 'C1', name: 'C-Dur', sub: '1 Oktave', key: 'C', from: 'C4', oct: 1 },
  { id: 'G2', name: 'G-Dur', sub: '2 Oktaven', key: 'G', from: 'G3', oct: 2 },
  { id: 'A2', name: 'A-Dur', sub: '2 Oktaven', key: 'A', from: 'A3', oct: 2 },
];
const STEPS = [2, 2, 1, 2, 2, 2, 1];
// Töne der Tonleiter aufwärts als [{sci, midi, str, s}]
export function scaleNotes(sc) {
  let list;
  if (sc.notes) list = sc.notes;
  else {
    list = [sc.from];
    let m = midiOf(sc.from);
    for (let o = 0; o < sc.oct; o++) for (const st of STEPS) { m += st; list.push(spell(m, sc.key)); }
  }
  return list.map(sci => ({ sci, midi: midiOf(sci), ...place(midiOf(sci)) }));
}

// Alle Griffpunkte einer Tonart auf dem Griffbrett
export function keySpots(keyId) {
  const spots = [];
  for (let str = 0; str < 4; str++) for (let s = 0; s <= 7; s++) {
    const midi = OPEN[str] + s;
    const sci = spell(midi, keyId);
    if (!sci) continue;
    const root = KEYS[keyId].root !== null && midi % 12 === KEYS[keyId].root;
    spots.push({ id: `${str}-${s}`, str, s, sci, midi, root, dup: s === 7 && str < 3 });
  }
  return spots;
}

// ---------- Zeichnen ----------
const NUT = 46, LEN = 1080;
const yOf = s => (s === 0 ? 22 : NUT + LEN * (1 - Math.pow(2, -s / 12)) - 7);
const xOf = (str, y) => 120 + (str - 1.5) * (30 + 9 * Math.max(0, y - NUT) / 400);

// spots: [{id, str, s, label, cls}]
let uid = 0;
export function renderBoard(spots, { compact = false, tapes = false } = {}) {
  const u = 'gb' + (++uid);
  const H = 432;
  const tl = xOf(-0.62, NUT), tr = xOf(3.62, NUT), bl = xOf(-0.62, H), br = xOf(3.62, H);
  let svg = `<svg viewBox="32 ${compact ? 6 : 4} 176 ${compact ? H - 6 : H - 4}" class="board${compact ? ' compact' : ''}" role="img" aria-label="Griffbrett">`;
  svg += `<defs><linearGradient id="${u}e" x1="0" x2="1"><stop offset="0" stop-color="#0d0907"/><stop offset=".5" stop-color="#241a14"/><stop offset="1" stop-color="#0d0907"/></linearGradient>
<linearGradient id="${u}f" x1="0" y1="0" x2="0" y2="1"><stop offset=".82" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
<mask id="${u}m"><rect x="0" y="0" width="240" height="${H}" fill="url(#${u}f)"/></mask></defs>`;
  svg += `<g mask="url(#${u}m)"><path d="M${tl} ${NUT}L${tr} ${NUT}L${br} ${H}L${bl} ${H}Z" fill="url(#${u}e)" stroke="rgba(255,228,190,.12)"/>`;
  // Klebestreifen (nur auf Wunsch): breite, halb durchsichtige Streifen wie echtes Klebeband
  if (tapes) for (const s of [2, 4, 5]) {
    const y = yOf(s) + 7;
    const x1 = xOf(-0.6, y), x2 = xOf(3.6, y);
    svg += `<rect class="tape" x="${x1.toFixed(1)}" y="${(y - 3.5).toFixed(1)}" width="${(x2 - x1).toFixed(1)}" height="7" rx="1"/>`;
  }
  svg += `<rect x="${tl - 4}" y="${NUT - 5}" width="${tr - tl + 8}" height="6" rx="2" fill="#e8dcc4"/>`;
  [2.6, 2.1, 1.7, 1.2].forEach((w, i) => {
    svg += `<line class="bstr" x1="${xOf(i, NUT)}" y1="${NUT - 4}" x2="${xOf(i, H)}" y2="${H}" stroke-width="${w}"/>`;
  });
  svg += '</g>';
  for (const sp of spots) {
    const y = yOf(sp.s), x = xOf(sp.str, y);
    svg += `<g class="spot ${sp.cls || ''}" data-id="${sp.id}" transform="translate(${x.toFixed(1)} ${y.toFixed(1)})">`
      + `<circle r="${sp.s === 0 ? 12 : 13}"/><text y="4.2" text-anchor="middle">${sp.label ?? ''}</text></g>`;
  }
  svg += '</svg>';
  return svg;
}
