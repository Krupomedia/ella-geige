// Lernen-Tab: Griffbrett & Tonleitern sowie Intonations-Trainer (mit Mikrofon).
import { KEYS, SCALES, STRING_NAMES, keySpots, scaleNotes, renderBoard, deName, fingerDigit, fingerText, spell } from './griffbrett.js';
import { renderNotation } from './notation.js';
import { playExample, stopExample, preloadExample } from './synth.js';
import { Tuner } from './tuner.js';
import { centsBetween, midiToFreq, noteFromFreq } from './pitch.js';

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const KEY = 'ellas-geige-lernen';
const state = Object.assign({ key: 'D', labels: 'name', tapes: false, scale: 'D1', into: 'leer', acc: 'mittel', best: {} }, JSON.parse(localStorage.getItem(KEY) || '{}'));
const save = () => localStorage.setItem(KEY, JSON.stringify(state));
const refA = () => JSON.parse(localStorage.getItem('ellas-geige') || '{}').refA || 440;
const scaleById = id => SCALES.find(s => s.id === id);
const scaleLabel = sc => sc.sub ? `${sc.name} <small>${sc.sub}</small>` : sc.name;
function fillSel() {
  $('#intoSel').innerHTML = SCALES.map(s => `<option value="${s.id}"${s.id === state.into ? ' selected' : ''}>${s.name}${s.sub ? ' – ' + s.sub : ''}${state.best[s.id] ? '  ' + '★'.repeat(state.best[s.id]) : ''}</option>`).join('');
}

let opts = {};
let pane = 'brett';

export function initLernen(o) {
  opts = o;
  $$('#lernSeg button').forEach(b => b.addEventListener('click', () => showPane(b.dataset.pane)));
  initBrett();
  initLeiter();
  initInto();
}

function showPane(id) {
  pane = id;
  $$('#lernSeg button').forEach(b => b.classList.toggle('on', b.dataset.pane === id));
  $$('.lpane').forEach(p => p.classList.toggle('active', p.id === 'lpane-' + id));
  stopExample();
  if (id !== 'into') stopInto();
}

export function leaveLernen() {
  stopExample();
  stopInto();
}

function chips(el, items, cur, onPick) {
  el.innerHTML = items.map(([id, html]) => `<button class="chip${id === cur ? ' on' : ''}" data-id="${id}">${html}</button>`).join('');
  el.onclick = e => {
    const b = e.target.closest('button[data-id]');
    if (!b) return;
    $$(`#${el.id} button`).forEach(x => x.classList.toggle('on', x === b));
    onPick(b.dataset.id);
  };
}

function playNote(sci, onEnd) {
  return playExample({ bpm: 60, notes: [{ p: sci, d: 'h' }] }, { onEnd });
}
function miniNotation(sci, s) {
  return renderNotation({ notes: [{ p: sci, d: 'w', f: fingerDigit(s) }] }, { small: true });
}

// ================= Griffbrett =================
let spots = [];
function initBrett() {
  chips($('#keyChips'), Object.entries(KEYS).map(([id, k]) => [id, k.name]), state.key, id => { state.key = id; save(); drawBrett(); });
  $$('#labelSeg button').forEach(b => {
    b.classList.toggle('on', b.dataset.v === state.labels);
    b.addEventListener('click', () => {
      state.labels = b.dataset.v; save();
      $$('#labelSeg button').forEach(x => x.classList.toggle('on', x === b));
      drawBrett();
    });
  });
  $('#tapeBtn').addEventListener('click', () => { state.tapes = !state.tapes; save(); drawBrett(); });
  $('#brettBoard').addEventListener('click', e => {
    const g = e.target.closest('.spot');
    if (g) pickSpot(g.dataset.id);
  });
  drawBrett();
}

function drawBrett(sel) {
  spots = keySpots(state.key);
  $('#keyTip').textContent = KEYS[state.key].tip;
  $('#brettBoard').innerHTML = renderBoard(spots.map(sp => ({
    ...sp,
    label: state.labels === 'name' ? deName(sp.sci) : fingerDigit(sp.s),
    cls: [sp.root ? 'root' : 'in', sp.dup ? 'dup' : '', sp.id === sel ? 'cur' : ''].join(' '),
  })), { tapes: state.tapes });
  $('#tapeBtn').classList.toggle('on', state.tapes);
  $('#tapeBtn').setAttribute('aria-pressed', state.tapes);
  $('#tapeLegend').hidden = !state.tapes;
  if (!sel) $('#noteInfo').innerHTML = '<p class="ni-empty">Tippe auf einen Punkt – du hörst den Ton und siehst, wie er gegriffen und geschrieben wird.</p>';
}

function pickSpot(id) {
  const sp = spots.find(x => x.id === id);
  drawBrett(id);
  const dupTxt = sp.dup ? `<p class="ni-dup">Klingt genau wie die leere ${STRING_NAMES[sp.str + 1]}-Saite.</p>` : '';
  $('#noteInfo').innerHTML = `<div class="ni-name">${deName(sp.sci)}</div>
    <div class="ni-where">${STRING_NAMES[sp.str]}-Saite<br>${fingerText(sp.s)}</div>
    <div class="ni-staff">${miniNotation(sp.sci, sp.s)}</div>${dupTxt}`;
  playNote(sp.sci);
}

// ================= Tonleitern =================
function initLeiter() {
  chips($('#scaleChips'), SCALES.filter(s => s.key).map(s => [s.id, scaleLabel(s)]), state.scale, id => { state.scale = id; save(); stopExample(); drawLeiter(); });
  $('#scalePlay').addEventListener('click', () => playScale(false));
  $('#scaleSlow').addEventListener('click', () => playScale(true));
  $('#scaleMic').addEventListener('click', () => {
    state.into = state.scale; save();
    showPane('into');
    fillSel();
    resetInto();
    startInto();
  });
  drawLeiter();
}

function drawLeiter(cur = -1) {
  const sc = scaleById(state.scale);
  const notes = scaleNotes(sc);
  const d = notes.length > 8 ? 'e' : 'q';
  if (cur < 0) {
    $('#scaleNotation').innerHTML = renderNotation({ notes: notes.map(n => ({ p: n.sci, d, f: fingerDigit(n.s) })) });
    $('#scaleTip').innerHTML = `<b>${KEYS[sc.key].name}:</b> ${KEYS[sc.key].tip} Grundton ist <b>${deName(sc.from)}</b>.`;
    $('#scaleList').innerHTML = notes.map((n, i) => `<span data-i="${i}">${deName(n.sci)}<small>${STRING_NAMES[n.str]} ${fingerDigit(n.s)}</small></span>`).join('');
  }
  $('#scaleBoard').innerHTML = renderBoard(notes.map((n, i) => ({
    id: i, str: n.str, s: n.s, label: deName(n.sci),
    cls: [n.midi % 12 === KEYS[sc.key].root ? 'root' : 'in', i === cur ? 'cur' : ''].join(' '),
  })).filter((sp, i, all) => all.findIndex(x => x.str === sp.str && x.s === sp.s) === i || i === cur), { compact: true });
  $$('#scaleNotation .note').forEach(n => n.classList.toggle('playing', +n.dataset.i === cur));
  $$('#scaleList span').forEach(n => n.classList.toggle('on', +n.dataset.i === cur));
}

function playScale(slow) {
  const btn = slow ? $('#scaleSlow') : $('#scalePlay');
  if (btn.classList.contains('on')) { stopExample(); return; }
  const notes = scaleNotes(scaleById(state.scale));
  const seq = [...notes, ...notes.slice(0, -1).reverse()];
  const idx = i => (i < notes.length ? i : 2 * notes.length - 2 - i);
  btn.classList.add('on');
  btn.querySelector('span').textContent = 'Stopp';
  playExample({ bpm: slow ? 66 : 96, notes: seq.map((n, i) => ({ p: n.sci, d: i === seq.length - 1 ? 'h' : 'q' })) }, {
    onNote: i => drawLeiter(idx(i)),
    onEnd: () => {
      btn.classList.remove('on');
      btn.querySelector('span').textContent = slow ? 'Langsam' : 'Anhören';
      drawLeiter(-2);
    },
  });
}

// ================= Intonations-Trainer =================
const ACC = { leicht: 20, mittel: 12, genau: 7 };
const HOLD = 1.0;      // so lange (s) muss der Ton sauber klingen
let tuner = null;
const tr = { notes: [], i: 0, hold: 0, readings: [], results: [], lastT: 0, mute: 0, done: false, pause: 0 };

function initInto() {
  fillSel();
  $('#intoSel').addEventListener('change', e => pickInto(e.target.value));
  $$('#accSeg button').forEach(b => {
    b.classList.toggle('on', b.dataset.v === state.acc);
    b.addEventListener('click', () => {
      state.acc = b.dataset.v; save();
      $$('#accSeg button').forEach(x => x.classList.toggle('on', x === b));
      drawMeterZone();
    });
  });
  $('#intoStart').addEventListener('click', () => (tuner?.running ? stopInto() : startInto()));
  $('#intoListen').addEventListener('click', listenTarget);
  $('#intoSkip').addEventListener('click', () => nextNote(null));
  $('#intoAgain').addEventListener('click', () => { resetInto(); startInto(); });
  resetInto();
  drawMeterZone();
}

function pickInto(id) { state.into = id; save(); stopInto(); resetInto(); }

function resetInto() {
  const sc = scaleById(state.into);
  const up = scaleNotes(sc);
  tr.notes = sc.notes ? up : [...up, ...up.slice(0, -1).reverse()];
  tr.i = 0; tr.hold = 0; tr.readings = []; tr.results = []; tr.done = false; tr.pause = 0;
  $('#intoResult').hidden = true;
  $('#intoMain').hidden = false;
  preloadExample({ notes: tr.notes.map(n => ({ p: n.sci, d: 'h' })) }).catch(() => {});
  drawTarget();
  setNeedle(null);
  hint(tuner?.running ? 'Spiele den Ton' : 'Drücke „Start“ und spiele den Ton', '');
}

function drawMeterZone() {
  const w = ACC[state.acc] / 50 * 50; // Prozent der halben Breite
  $('#intoZone').style.left = `${50 - w}%`;
  $('#intoZone').style.width = `${2 * w}%`;
}

function drawTarget() {
  const n = tr.notes[tr.i];
  $('#intoProg').innerHTML = tr.notes.map((x, k) => {
    const r = tr.results[k];
    const cls = k === tr.i && !tr.done ? 'cur' : r === undefined ? '' : r === null ? 'skip' : r <= 8 ? 'g' : r <= 15 ? 'm' : 'b';
    return `<span class="${cls}" title="${deName(x.sci)}"></span>`;
  }).join('');
  if (!n) return;
  $('#intoName').textContent = deName(n.sci);
  $('#intoSub').innerHTML = `${STRING_NAMES[n.str]}-Saite · ${fingerText(n.s)}`;
  $('#intoStaff').innerHTML = miniNotation(n.sci, n.s);
  $('#intoBoard').innerHTML = renderBoard([{ id: 'x', str: n.str, s: n.s, label: fingerDigit(n.s), cls: 'cur' }], { compact: true });
  $('#intoHold').style.width = '0%';
}

async function startInto() {
  if (tuner?.running) return;
  if (tr.done) resetInto();
  opts.beforeMic?.();
  tuner = new Tuner(onPitch);
  try {
    await tuner.start();
  } catch (e) {
    console.warn(e);
    tuner = null;
    opts.toast('Kein Zugriff aufs Mikrofon – bitte in den Einstellungen erlauben', 4000);
    return;
  }
  tr.lastT = performance.now();
  $('#intoStart').classList.add('on');
  $('#intoStart span').textContent = 'Stopp';
  hint('Spiele den Ton', '');
  opts.onMicChange?.(true);
}

function stopInto() {
  if (!tuner) return;
  tuner.stop();
  tuner = null;
  $('#intoStart').classList.remove('on');
  $('#intoStart span').textContent = 'Start';
  setNeedle(null);
  if (!tr.done) hint('Pause – drücke „Start“ zum Weitermachen', '');
  opts.onMicChange?.(false);
}

function listenTarget() {
  const n = tr.notes[tr.i];
  if (!n) return;
  tr.mute = performance.now() + 2600;   // eigenes Vorspielen nicht als Spielen werten
  playNote(n.sci);
}

function hint(txt, cls) {
  const h = $('#intoHint');
  h.textContent = txt;
  h.className = 'ihint ' + cls;
}

function setNeedle(cents) {
  const nd = $('#intoNeedle');
  if (cents === null) { nd.classList.add('off'); return; }
  nd.classList.remove('off');
  const c = Math.max(-50, Math.min(50, cents));
  nd.style.left = `${50 + c}%`;
}

function onPitch(freq) {
  const now = performance.now();
  const dt = Math.min(0.1, (now - tr.lastT) / 1000);
  tr.lastT = now;
  if (tr.done || now < tr.mute || now < tr.pause) return;
  const n = tr.notes[tr.i];
  if (!freq) { setNeedle(null); return; }
  const target = midiToFreq(n.midi, refA());
  const cents = centsBetween(freq, target);
  const tol = ACC[state.acc];
  if (Math.abs(cents) > 60) {
    setNeedle(null);
    const heard = noteFromFreq(freq, refA());
    const sci = spell(heard.midi, 'all');
    hint(`Du spielst ${sci ? deName(sci) : heard.name} – gesucht ist ${deName(n.sci)}`, 'wrong');
    tr.hold = Math.max(0, tr.hold - dt);
  } else {
    setNeedle(cents);
    tr.readings.push(cents);
    if (Math.abs(cents) <= tol) {
      tr.hold += dt;
      hint('Super – halten!', 'ok');
    } else {
      tr.hold = Math.max(0, tr.hold - dt * 0.6);
      hint(cents < 0 ? 'Etwas zu tief – Finger ein bisschen höher (Richtung Steg)' : 'Etwas zu hoch – Finger ein bisschen tiefer (Richtung Schnecke)', 'off');
    }
  }
  $('#intoHold').style.width = `${Math.min(100, tr.hold / HOLD * 100)}%`;
  if (tr.hold >= HOLD) {
    const r = tr.readings.slice(-40).map(Math.abs).sort((a, b) => a - b);
    nextNote(r[r.length >> 1] ?? 0);
  }
}

function nextNote(result) {
  if (tr.done) return;
  tr.results[tr.i] = result;
  if (result !== null) {
    $('#intoCard').classList.add('hit');
    setTimeout(() => $('#intoCard').classList.remove('hit'), 500);
    hint(result <= 8 ? 'Sehr sauber! ✓' : result <= 15 ? 'Gut! ✓' : 'Geschafft ✓', 'ok');
  }
  tr.i++; tr.hold = 0; tr.readings = [];
  tr.pause = performance.now() + 700;
  if (tr.i >= tr.notes.length) return finish();
  const go = () => { if (!tr.done) { drawTarget(); setNeedle(null); if (tuner?.running) hint('Spiele den Ton', ''); } };
  if (result === null) go(); else setTimeout(go, 650);
}

function finish() {
  tr.done = true;
  stopInto();
  drawTarget();
  const played = tr.results.filter(r => r !== null && r !== undefined);
  const avg = played.length ? played.reduce((a, b) => a + b, 0) / played.length : 99;
  const skipped = tr.results.filter(r => r === null).length;
  const stars = !played.length ? 0 : avg <= 8 && !skipped ? 3 : avg <= 15 && skipped <= 1 ? 2 : 1;
  const sc = scaleById(state.into);
  const best = Math.max(stars, state.best[sc.id] || 0);
  state.best[sc.id] = best; save();
  $('#intoMain').hidden = true;
  $('#intoResult').hidden = false;
  $('#intoStars').innerHTML = [1, 2, 3].map(k => `<span class="${k <= stars ? 'on' : ''}">★</span>`).join('');
  $('#intoResTitle').textContent = stars === 3 ? 'Wunderbar sauber!' : stars === 2 ? 'Schön gespielt!' : stars === 1 ? 'Geschafft – weiter üben!' : 'Nochmal probieren?';
  $('#intoResText').innerHTML = `${sc.name}${sc.sub ? ' (' + sc.sub + ')' : ''}: ${played.length} von ${tr.notes.length} Tönen` +
    (played.length ? `, im Schnitt ${Math.round(avg)} Cent daneben.` : '.') + (best > stars ? ` Dein Rekord: ${'★'.repeat(best)}` : '');
  $('#intoResList').innerHTML = tr.notes.map((n, k) => {
    const r = tr.results[k];
    const cls = r === null || r === undefined ? 'skip' : r <= 8 ? 'g' : r <= 15 ? 'm' : 'b';
    return `<span class="${cls}">${deName(n.sci)}<small>${r === null || r === undefined ? '–' : Math.round(r) + ' ct'}</small></span>`;
  }).join('');
  fillSel();
}

