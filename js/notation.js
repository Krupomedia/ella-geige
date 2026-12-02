// Zeichnet kurze Notenbeispiele als SVG: Notenzeile, Noten, Artikulationszeichen,
// Bögen, Gabeln, Lautstärke, Spielanweisungen. Bewusst ohne Notenschlüssel (Ausschnitt).

const LETTERS = 'CDEFGAB';
const GAP = 10;                 // Abstand der Notenlinien
const BOTTOM = 80;              // y der untersten Linie (E4)
const TOP = BOTTOM - 4 * GAP;   // y der obersten Linie (F5)
const WIDTH = { w: 64, h: 50, q: 38, e: 28 };

export function parseNote(p) {
  const m = /^([A-G])(#|b)?(\d)$/.exec(p);
  const step = Number(m[3]) * 7 + LETTERS.indexOf(m[1]) - (4 * 7 + 2); // 0 = E4 (unterste Linie)
  return { step, acc: m[2] || '' };
}
const yOf = step => BOTTOM - step * (GAP / 2);
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

export function renderNotation(ex, { small = false } = {}) {
  const notes = ex.notes.map(n => {
    const ps = (Array.isArray(n.p) ? n.p : [n.p]).map(parseNote).sort((a, b) => a.step - b.step);
    return { ...n, ps };
  });

  // horizontale Positionen
  let x = 26;
  for (const n of notes) {
    if (n.grace) x += 12;
    if (n.ps.some(p => p.acc)) x += 10;
    n.x = x;
    x += WIDTH[n.d] + (n.ferm ? 6 : 0);
    if (ex.bars?.includes(notes.indexOf(n))) { n.barX = x - WIDTH[n.d] / 2 + 6; x += 8; }
  }
  const width = x + 10;

  // Halsrichtung
  for (const n of notes) {
    const mid = (n.ps[0].step + n.ps[n.ps.length - 1].step) / 2;
    n.up = mid < 4;
  }
  // Achtel zu Balkengruppen (max. 4) zusammenfassen
  const groups = [];
  let cur = [];
  notes.forEach((n, i) => {
    if (n.d === 'e') { cur.push(i); if (cur.length === 4) { groups.push(cur); cur = []; } }
    else if (cur.length) { groups.push(cur); cur = []; }
  });
  if (cur.length) groups.push(cur);
  for (const g of groups) {
    if (g.length < 2) continue;
    const avg = g.reduce((s, i) => s + (notes[i].ps[0].step + notes[i].ps.at(-1).step) / 2, 0) / g.length;
    g.forEach(i => { notes[i].up = avg < 4; notes[i].group = g; });
  }

  const lowest = Math.max(...notes.map(n => yOf(n.ps[0].step)));
  const highest = Math.min(...notes.map(n => yOf(n.ps.at(-1).step)));
  const belowY = Math.max(BOTTOM + 26, lowest + (notes.some(n => !n.up) ? 40 : 22));
  const aboveY = Math.min(TOP - 16, highest - (notes.some(n => n.up && n.d !== 'w') ? 42 : 18));

  let minY = TOP, maxY = BOTTOM;
  const track = (lo, hi) => { minY = Math.min(minY, lo); maxY = Math.max(maxY, hi); };
  const out = [];
  // Notenlinien
  for (let i = 0; i < 5; i++) out.push(`<line class="staff" x1="6" x2="${width - 4}" y1="${TOP + i * GAP}" y2="${TOP + i * GAP}"/>`);
  out.push(`<line class="bar" x1="${width - 9}" x2="${width - 9}" y1="${TOP}" y2="${BOTTOM}"/><line class="bar thick" x1="${width - 5}" x2="${width - 5}" y1="${TOP}" y2="${BOTTOM}"/>`);

  notes.forEach((n, i) => {
    const g = [];
    const lo = n.ps[0], hi = n.ps.at(-1);
    const yLo = yOf(lo.step), yHi = yOf(hi.step);
    const filled = n.d === 'q' || n.d === 'e';

    // Hilfslinien
    for (const p of [lo, hi]) {
      for (let s = -2; s >= p.step; s -= 2) g.push(`<line class="ledger" x1="${n.x - 9}" x2="${n.x + 9}" y1="${yOf(s)}" y2="${yOf(s)}"/>`);
      for (let s = 10; s <= p.step; s += 2) g.push(`<line class="ledger" x1="${n.x - 9}" x2="${n.x + 9}" y1="${yOf(s)}" y2="${yOf(s)}"/>`);
    }
    // Notenköpfe + Vorzeichen
    for (const p of n.ps) {
      const y = yOf(p.step);
      g.push(`<ellipse class="head${filled ? '' : ' open'}" cx="${n.x}" cy="${y}" rx="5.8" ry="4.1" transform="rotate(-22 ${n.x} ${y})"/>`);
      if (p.acc === '#') g.push(sharp(n.x - 15, y));
    }
    // Hals
    let stemEnd = null;
    if (n.d !== 'w') {
      const len = 32;
      if (n.up) { stemEnd = yHi - len; g.push(`<line class="stem" x1="${n.x + 5.3}" x2="${n.x + 5.3}" y1="${yLo - 1}" y2="${stemEnd}"/>`); }
      else { stemEnd = yLo + len; g.push(`<line class="stem" x1="${n.x - 5.3}" x2="${n.x - 5.3}" y1="${yHi + 1}" y2="${stemEnd}"/>`); }
      if (n.d === 'e' && !n.group) g.push(flag(n.up ? n.x + 5.3 : n.x - 5.3, stemEnd, n.up));
      if (n.a?.includes('trem')) {
        const sx = n.up ? n.x + 5.3 : n.x - 5.3;
        const base = n.up ? yHi - 14 : yLo + 12;
        for (let k = 0; k < 3; k++) {
          const yy = base + (n.up ? -k * 6 : k * 6);
          g.push(`<line class="trem" x1="${sx - 6}" x2="${sx + 6}" y1="${yy + 3}" y2="${yy - 3}"/>`);
        }
      }
    }
    n.stemEnd = stemEnd;
    track(yHi - 6, yLo + 6);
    if (stemEnd != null) track(stemEnd - 2, stemEnd + 2);
    if (n.grace) track(yOf(parseNote(n.grace).step) - 22, yOf(parseNote(n.grace).step) + 4);

    // Vorschlag
    if (n.grace) {
      const gp = parseNote(n.grace), gy = yOf(gp.step), gx = n.x - 16;
      g.push(`<g class="grace"><ellipse class="head" cx="${gx}" cy="${gy}" rx="3.8" ry="2.8" transform="rotate(-22 ${gx} ${gy})"/><line class="stem" x1="${gx + 3.5}" x2="${gx + 3.5}" y1="${gy}" y2="${gy - 20}"/><path class="stem" d="M${gx + 3.5} ${gy - 20} q6 5 5 12"/><line class="stem" x1="${gx - 2}" x2="${gx + 9}" y1="${gy - 6}" y2="${gy - 16}"/></g>`);
    }

    // Artikulation (Seite gegenüber vom Hals)
    const sideUp = n.d === 'w' || !n.up; // Zeichen über der Note
    let ay = sideUp ? yHi - 10 : yLo + 10;
    const onLine = yy => yy >= TOP && yy <= BOTTOM && Math.abs((BOTTOM - yy) % GAP) < 0.1;
    if (onLine(ay)) ay += sideUp ? -3 : 3;
    const dir = sideUp ? -1 : 1;
    for (const a of n.a || []) {
      track(ay - 5, ay + 5);
      if (a === 'stacc' || a === 'spicc' || a === 'ric') g.push(`<circle class="ink" cx="${n.x}" cy="${ay}" r="1.9"/>`);
      else if (a === 'ten') g.push(`<line class="art" x1="${n.x - 5.5}" x2="${n.x + 5.5}" y1="${ay}" y2="${ay}"/>`);
      else if (a === 'acc') g.push(`<path class="art" d="M${n.x - 5.5} ${ay - 3.5} L${n.x + 5.5} ${ay} L${n.x - 5.5} ${ay + 3.5}"/>`);
      else if (a === 'staccmo' || a === 'martele') g.push(sideUp
        ? `<path class="ink" d="M${n.x - 2.4} ${ay - 3.5} L${n.x + 2.4} ${ay - 3.5} L${n.x} ${ay + 3.5} Z"/>`
        : `<path class="ink" d="M${n.x - 2.4} ${ay + 3.5} L${n.x + 2.4} ${ay + 3.5} L${n.x} ${ay - 3.5} Z"/>`);
      else continue;
      ay += dir * 8;
    }

    // Zeichen über der Notenzeile
    let ty = Math.min(aboveY + 12, (n.up ? (stemEnd ?? yHi) : yHi) - 12, TOP - 10);
    const above = [];
    if (n.a?.includes('marc')) above.push(`<path class="art" d="M${n.x - 4.5} 0 L${n.x} -8 L${n.x + 4.5} 0"/>`);
    if (n.a?.includes('harm')) above.push(`<circle class="art" cx="${n.x}" cy="-3" r="3.4"/>`);
    if (n.a?.includes('lhpizz')) above.push(`<path class="art" d="M${n.x - 4.5} -3 H${n.x + 4.5} M${n.x} -7.5 V1.5"/>`);
    if (n.a?.includes('snap')) above.push(`<circle class="art" cx="${n.x}" cy="-2" r="4"/><line class="art" x1="${n.x}" x2="${n.x}" y1="-2" y2="-10"/>`);
    if (n.ferm) above.push(`<path class="art" d="M${n.x - 8} 0 a8 8 0 0 1 16 0"/><circle class="ink" cx="${n.x}" cy="-2" r="1.6"/>`);
    if (n.bow === 'down') above.push(`<path class="ink" d="M${n.x - 5} 0 V-8 H${n.x + 5} V0 H${n.x + 3.6} V-5.6 H${n.x - 3.6} V0 Z"/>`);
    if (n.bow === 'up') above.push(`<path class="art" d="M${n.x - 4} -9 L${n.x} 0 L${n.x + 4} -9"/>`);
    if (n.f) above.push(`<text class="finger" x="${n.x}" y="0" text-anchor="middle">${esc(n.f)}</text>`);
    for (const a of above) { g.push(`<g transform="translate(0 ${ty})">${a}</g>`); track(ty - 12, ty); ty -= 13; }
    if (n.trill) {
      const tyy = Math.min(ty, aboveY + 4);
      g.push(`<text class="dyn" x="${n.x - 6}" y="${tyy}">tr</text>`); track(tyy - 14, tyy);
      g.push(`<path class="wavy" d="${wavy(n.x + 10, tyy - 4, n.x + WIDTH[n.d] - 8)}"/>`);
      ty = tyy - 14;
    }
    if (n.a?.includes('vib')) {
      const vy = Math.min(ty, aboveY + 8) + 2;
      g.push(`<path class="wavy" d="${wavy(n.x - 4, vy, n.x + WIDTH[n.d] - 12)}"/>`); track(vy - 5, vy);
    }
    if (n.text) { const yy = Math.min(aboveY, ty - 2); g.push(`<text class="direction" x="${n.x - 6}" y="${yy}">${esc(n.text)}</text>`); track(yy - 12, yy); }

    // Lautstärke unten
    if (n.dyn) {
      const sub = n.dyn.startsWith('sub.');
      const d = sub ? n.dyn.slice(5) : n.dyn;
      track(belowY - 8, belowY + 10);
      g.push(`<text class="dyn" x="${n.x - 6 - (sub ? 22 : 0)}" y="${belowY + 6}">${sub ? '<tspan class="dyn-word">sub. </tspan>' : ''}${esc(d)}</text>`);
    }
    if (n.barX) out.push(`<line class="bar" x1="${n.barX}" x2="${n.barX}" y1="${TOP}" y2="${BOTTOM}"/>`);
    out.push(`<g class="note" data-i="${i}">${g.join('')}</g>`);
  });

  // Balken
  for (const g of groups) {
    if (g.length < 2) continue;
    const first = notes[g[0]], last = notes[g.at(-1)];
    const up = first.up;
    const ends = g.map(i => notes[i].stemEnd);
    const by = up ? Math.min(...ends) : Math.max(...ends);
    const x1 = up ? first.x + 5.3 : first.x - 5.3, x2 = up ? last.x + 5.3 : last.x - 5.3;
    for (const i of g) {
      const n = notes[i], sx = up ? n.x + 5.3 : n.x - 5.3;
      out.push(`<line class="stem" x1="${sx}" x2="${sx}" y1="${n.stemEnd}" y2="${by}"/>`);
    }
    track(by - 6, by + 6);
    out.push(`<path class="ink" d="M${x1 - 0.6} ${by} L${x2 + 0.6} ${by} L${x2 + 0.6} ${by + (up ? 4.5 : -4.5)} L${x1 - 0.6} ${by + (up ? 4.5 : -4.5)} Z"/>`);
  }

  // Bindebögen / Haltebögen
  for (const [a, b, kind] of ex.slurs || []) {
    const na = notes[a], nb = notes[b];
    const span = notes.slice(a, b + 1);
    const over = kind === 'tie' ? (!na.up || na.d === 'w') : span.some(n => !n.up || n.d === 'w');
    const ya = over ? yOf(na.ps.at(-1).step) : yOf(na.ps[0].step);
    const yb = over ? yOf(nb.ps.at(-1).step) : yOf(nb.ps[0].step);
    let y1, y2, bend;
    if (kind === 'tie') { y1 = ya + (over ? -6 : 6); y2 = yb + (over ? -6 : 6); bend = over ? -8 : 8; }
    else if (over) {
      const tops = notes.slice(a, b + 1).map(n => Math.min(yOf(n.ps.at(-1).step), n.up && n.stemEnd != null ? n.stemEnd : 999));
      y1 = ya - 9; y2 = yb - 9; bend = Math.min(...tops) - 10 - (y1 + y2) / 2;
    } else {
      const bots = notes.slice(a, b + 1).map(n => Math.max(yOf(n.ps[0].step), !n.up && n.stemEnd != null ? n.stemEnd : -999));
      y1 = ya + 9; y2 = yb + 9; bend = Math.max(...bots) + 10 - (y1 + y2) / 2;
    }
    const x1 = na.x + (kind === 'tie' ? 6 : 0), x2 = nb.x - (kind === 'tie' ? 6 : 0);
    const mx = (x1 + x2) / 2, my = (y1 + y2) / 2 + bend;
    track(Math.min(y1, y2, my - 2), Math.max(y1, y2, my + 2));
    out.push(`<path class="slur" d="M${x1} ${y1} Q${mx} ${my + (over ? -4 : 4)} ${x2} ${y2} Q${mx} ${my} ${x1} ${y1} Z"/>`);
  }

  // Gabeln
  for (const h of ex.hairpins || []) {
    const x1 = notes[h.from].x + 14, x2 = notes[h.to].x - 12, y = belowY + 1;
    track(y - 6, y + 6);
    out.push(h.type === 'cresc'
      ? `<path class="art" d="M${x2} ${y - 5} L${x1} ${y} L${x2} ${y + 5}"/>`
      : `<path class="art" d="M${x1} ${y - 5} L${x2} ${y} L${x1} ${y + 5}"/>`);
  }

  // Glissando-Linien
  notes.forEach((n, i) => {
    if (!n.gliss || !notes[i + 1]) return;
    const m = notes[i + 1];
    const y1 = yOf(n.ps[0].step), y2 = yOf(m.ps[0].step);
    out.push(`<line class="art" x1="${n.x + 9}" y1="${y1}" x2="${m.x - 9}" y2="${y2}"/>`);
    out.push(`<text class="direction small" x="${(n.x + m.x) / 2 - 10}" y="${(y1 + y2) / 2 + 12}" transform="rotate(${Math.atan2(y2 - y1, m.x - n.x) * 57.3} ${(n.x + m.x) / 2} ${(y1 + y2) / 2})">gliss.</text>`);
  });

  const top = minY - 8;
  const bottom = maxY + 8;
  return `<svg class="notation${small ? ' small' : ''}" viewBox="0 ${top} ${width} ${bottom - top}" role="img">${out.join('')}</svg>`;
}

function sharp(x, y) {
  return `<g class="acc"><line x1="${x - 1.8}" x2="${x - 1.8}" y1="${y - 9}" y2="${y + 8}"/><line x1="${x + 1.8}" x2="${x + 1.8}" y1="${y - 8}" y2="${y + 9}"/><line class="thick" x1="${x - 4.5}" x2="${x + 4.5}" y1="${y - 2}" y2="${y - 4.5}"/><line class="thick" x1="${x - 4.5}" x2="${x + 4.5}" y1="${y + 4.5}" y2="${y + 2}"/></g>`;
}
function flag(x, y, up) {
  return up
    ? `<path class="ink" d="M${x} ${y} c1 6 9 9 7 18 c3 -9 -4 -13 -7 -13 Z"/>`
    : `<path class="ink" d="M${x} ${y} c1 -6 9 -9 7 -18 c3 9 -4 13 -7 13 Z"/>`;
}
function wavy(x1, y, x2) {
  let d = `M${x1} ${y}`;
  for (let x = x1; x < x2 - 6; x += 6) d += ` q1.5 -3 3 0 q1.5 3 3 0`;
  return d;
}
