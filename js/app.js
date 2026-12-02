import { Tuner } from './tuner.js';
import { Metronome, tempoName } from './metronome.js';
import { playTone, stopTone, isTonePlaying, getCtx } from './audio.js';
import { initUeben, leaveUeben } from './ueben.js';
import { initBackup, backupReminderDue } from './backup.js';
import { initWiki, leaveWiki } from './wiki.js';
import { initLernen, leaveLernen } from './lernen.js';
import { noteFromFreq, centsBetween, nearestString, midiToFreq, STRINGS } from './pitch.js';

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];

// ---------- Einstellungen ----------
const KEY = 'ellas-geige';
const settings = Object.assign({ refA: 440, bpm: 80, beats: 4, sub: 1, sound: 'wood' }, JSON.parse(localStorage.getItem(KEY) || '{}'));
const save = () => localStorage.setItem(KEY, JSON.stringify(settings));

function toast(msg, ms = 2200) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast.h);
  toast.h = setTimeout(() => t.classList.remove('show'), ms);
}

// ---------- Wach halten, solange etwas läuft ----------
let wakeLock = null;
let recording = false;
let lernMic = false;
async function updateWakeLock() {
  const want = tuner.running || metro.running || recording || lernMic;
  try {
    if (want && !wakeLock && 'wakeLock' in navigator) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    } else if (!want && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch { /* nicht unterstützt */ }
}

// ---------- Tabs ----------
function showView(view) {
  $$('.tab').forEach(t => t.classList.toggle('active', t.dataset.view === view));
  $$('.view').forEach(v => v.classList.toggle('active', v.id === 'view-' + view));
  if (view !== 'tuner' && tuner.running) stopTuner();
  if (view !== 'wiki') leaveWiki();
  if (view !== 'ueben') leaveUeben();
  if (view !== 'lernen') leaveLernen();
}
$$('.tab').forEach(tab => tab.addEventListener('click', () => showView(tab.dataset.view)));

// ---------- Kammerton ----------
const refDialog = $('#refDialog');
function showRef() {
  $('#refVal').textContent = settings.refA;
  $$('#refSeg button').forEach(b => b.classList.toggle('on', +b.value === settings.refA));
  $$('.pill').forEach(p => {
    const s = STRINGS.find(x => x.id === p.dataset.string);
    p.querySelector('small').textContent = Math.round(midiToFreq(s.midi, settings.refA));
  });
}
$('#refBtn').addEventListener('click', () => refDialog.showModal());
$$('#refSeg button').forEach(b => b.addEventListener('click', () => {
  settings.refA = +b.value; save(); showRef(); clearTuned();
}));
showRef();

// =====================================================================
// STIMMGERÄT
// =====================================================================
const gaugeWrap = $('.gauge-wrap');
const needle = $('#needle');
const hint = $('#tuneHint');
let mode = 'auto';
let selected = null;        // Saite im manuellen Modus
let shown = null;           // aktuell angezeigte Saite
let smooth = 0;
let lastHeard = 0;
let inTuneSince = 0;
const tuned = new Set();

// Skalenstriche
(() => {
  const g = $('#ticks');
  for (let c = -50; c <= 50; c += 5) {
    const a = (c / 50) * Math.PI / 2;
    const major = c % 25 === 0;
    const r1 = major ? 108 : 114, r2 = 122;
    const l = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    l.setAttribute('x1', 160 + r1 * Math.sin(a)); l.setAttribute('y1', 170 - r1 * Math.cos(a));
    l.setAttribute('x2', 160 + r2 * Math.sin(a)); l.setAttribute('y2', 170 - r2 * Math.cos(a));
    l.setAttribute('stroke-width', major ? 2.5 : 1.2);
    if (major) l.classList.add('major');
    g.appendChild(l);
  }
})();

function setNeedle(c) {
  const clamped = Math.max(-50, Math.min(50, c));
  needle.style.transform = `rotate(${(clamped / 50) * 90}deg)`;
}

function highlight(id) {
  if (shown === id) return;
  shown = id;
  $$('#strings .string').forEach(s => s.classList.toggle('active', s.dataset.string === id));
  $$('.pill').forEach(p => p.classList.toggle('active', p.dataset.string === id));
}

function markTuned(id, on) {
  if (on) tuned.add(id); else tuned.delete(id);
  $$(`[data-string="${id}"]`).forEach(el => el.classList.toggle('tuned', on));
}
function clearTuned() { STRINGS.forEach(s => markTuned(s.id, false)); }

function setIdle() {
  gaugeWrap.classList.add('idle');
  gaugeWrap.classList.remove('in-tune');
  $$('#strings .string').forEach(s => s.classList.remove('vibrate'));
  setNeedle(0);
  smooth = 0;
  inTuneSince = 0;
  hint.className = 'hint';
  hint.textContent = tuner.running
    ? (mode === 'manual' ? `Spiele die ${selected}-Saite` : 'Spiele eine leere Saite …')
    : 'Tippe auf „Start“ und spiele eine Saite';
  $('#noteName').innerHTML = mode === 'manual' ? `${selected}` : '–';
  $('#freqVal').textContent = '— Hz';
  $('#centVal').textContent = '±0 Cent';
  if (mode === 'auto') highlight(null);
}

function onPitch(freq) {
  const now = performance.now();
  if (!freq || isTonePlaying()) {
    if (now - lastHeard > 700 && !gaugeWrap.classList.contains('idle')) setIdle();
    return;
  }
  lastHeard = now;
  gaugeWrap.classList.remove('idle');

  let target = null;
  if (mode === 'manual') target = STRINGS.find(s => s.id === selected);
  else {
    const s = nearestString(freq, settings.refA);
    if (Math.abs(centsBetween(freq, midiToFreq(s.midi, settings.refA))) < 250) target = s;
  }

  const note = noteFromFreq(freq, settings.refA);
  let cents = target ? centsBetween(freq, midiToFreq(target.midi, settings.refA)) : note.cents;
  if ((target?.id ?? null) !== shown) smooth = cents; // neue Saite: sofort springen
  smooth = smooth * 0.7 + cents * 0.3;
  highlight(target?.id ?? null);

  $$('#strings .string').forEach(s => s.classList.toggle('vibrate', s.dataset.string === target?.id));
  $('#noteName').innerHTML = `${note.name}<sub>${note.octave}</sub>`;
  $('#freqVal').textContent = `${freq.toFixed(1)} Hz`;
  const r = Math.round(smooth);
  $('#centVal').textContent = `${r > 0 ? '+' : r < 0 ? '−' : '±'}${Math.abs(r)} Cent`;
  setNeedle(smooth);

  const ok = Math.abs(smooth) <= 4;
  gaugeWrap.classList.toggle('in-tune', ok);
  if (!target) {
    hint.className = 'hint';
    hint.textContent = 'Das ist keine leere Saite';
    return;
  }
  if (ok) {
    hint.className = 'hint ok';
    hint.textContent = 'Perfekt gestimmt!';
    if (!inTuneSince) inTuneSince = now;
    if (now - inTuneSince > 700 && !tuned.has(target.id)) {
      markTuned(target.id, true);
      navigator.vibrate?.(40);
      const rest = STRINGS.filter(s => !tuned.has(s.id)).map(s => s.id);
      toast(rest.length ? `${target.id}-Saite ist gestimmt ✓` : 'Alle vier Saiten gestimmt – los geht’s! 🎻', 2600);
    }
  } else {
    inTuneSince = 0;
    const far = Math.abs(smooth) > 25;
    if (smooth < 0) { hint.className = 'hint low'; hint.textContent = far ? 'Viel zu tief ↑ höher stimmen' : 'Etwas zu tief ↑'; }
    else { hint.className = 'hint high'; hint.textContent = far ? 'Viel zu hoch ↓ tiefer stimmen' : 'Etwas zu hoch ↓'; }
    if (Math.abs(smooth) > 12 && tuned.has(target.id)) markTuned(target.id, false);
  }
}

const tuner = new Tuner(onPitch);
const micBtn = $('#micBtn');

async function startTuner() {
  if (!navigator.mediaDevices?.getUserMedia) {
    toast('Mikrofon nicht verfügbar – App bitte über https öffnen', 4000);
    return;
  }
  try {
    await tuner.start();
    micBtn.classList.add('on');
    micBtn.querySelector('span').textContent = 'Stopp';
    setIdle();
    updateWakeLock();
  } catch (e) {
    console.error(e);
    toast('Bitte erlaube den Zugriff aufs Mikrofon', 4000);
  }
}
function stopTuner() {
  tuner.stop();
  micBtn.classList.remove('on');
  micBtn.querySelector('span').textContent = 'Start';
  setIdle();
  updateWakeLock();
}
micBtn.addEventListener('click', () => tuner.running ? stopTuner() : startTuner());

// Moduswahl: automatisch oder feste Saite
const modeBtn = $('#modeBtn');
function setMode(m, id) {
  mode = m;
  selected = id ?? selected;
  modeBtn.setAttribute('aria-pressed', m === 'auto');
  modeBtn.lastChild.textContent = m === 'auto' ? 'Automatisch' : `Saite ${selected}`;
  shown = undefined;
  highlight(m === 'manual' ? selected : null);
  setIdle();
}
modeBtn.addEventListener('click', () => setMode(mode === 'auto' ? 'manual' : 'auto', selected ?? 'A'));

function pickString(id) {
  setMode('manual', id);
  if (!tuner.running) playTone(midiToFreq(STRINGS.find(s => s.id === id).midi, settings.refA));
}
$$('.pill').forEach(p => p.addEventListener('click', () => pickString(p.dataset.string)));
$$('#strings .string').forEach(s => s.addEventListener('click', () => pickString(s.dataset.string)));

// Referenzton
const toneBtn = $('#toneBtn');
toneBtn.addEventListener('click', () => {
  if (isTonePlaying()) { stopTone(); return; }
  const id = shown || selected || 'A';
  playTone(midiToFreq(STRINGS.find(s => s.id === id).midi, settings.refA));
  toast(`Referenzton ${id}`, 1400);
});

setIdle();

// =====================================================================
// METRONOM
// =====================================================================
const metro = new Metronome();
Object.assign(metro, { bpm: settings.bpm, beats: settings.beats, sub: settings.sub, sound: settings.sound });
const range = $('#bpmRange');
const arm = $('#arm');
const weight = $('#weight');
const SOUNDS = { wood: 'Holz', click: 'Klick', bell: 'Glocke' };

function setBpm(v) {
  v = Math.max(30, Math.min(220, Math.round(v)));
  metro.bpm = settings.bpm = v; save();
  $('#bpmVal').textContent = v;
  $('#tempoName').textContent = tempoName(v);
  range.value = v;
  range.style.setProperty('--p', ((v - 30) / 190) * 100 + '%');
  weight.setAttribute('y', 50 + ((v - 30) / 190) * 95); // Gewicht rutscht bei schnellem Tempo nach unten
}

function buildBeats() {
  const box = $('#beats');
  box.innerHTML = '';
  for (let i = 0; i < metro.beats; i++) {
    const d = document.createElement('div');
    d.className = 'beat' + (i === 0 ? ' accent' : '');
    box.appendChild(d);
  }
}

function segInit(sel, key, apply) {
  const btns = $$(sel + ' button');
  const mark = () => btns.forEach(b => b.classList.toggle('on', +b.dataset.v === settings[key]));
  btns.forEach(b => b.addEventListener('click', () => { settings[key] = +b.dataset.v; save(); apply(+b.dataset.v); mark(); }));
  mark();
}
segInit('#meterSeg', 'beats', v => { metro.beats = v; metro.beat = 0; metro.tick = 0; buildBeats(); });
segInit('#subSeg', 'sub', v => { metro.sub = v; metro.tick = 0; });

// +/- mit Gedrückthalten
function holdRepeat(btn, delta) {
  let t1, t2;
  const stop = () => { clearTimeout(t1); clearInterval(t2); };
  btn.addEventListener('pointerdown', e => {
    e.preventDefault();
    setBpm(metro.bpm + delta);
    t1 = setTimeout(() => { t2 = setInterval(() => setBpm(metro.bpm + delta), 70); }, 400);
  });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => btn.addEventListener(ev, stop));
}
holdRepeat($('#bpmDown'), -1);
holdRepeat($('#bpmUp'), 1);
range.addEventListener('input', () => setBpm(+range.value));

// Tempo eintippen
let taps = [];
$('#tapBtn').addEventListener('click', () => {
  const now = performance.now();
  if (taps.length && now - taps[taps.length - 1] > 2000) taps = [];
  taps.push(now);
  if (taps.length > 5) taps.shift();
  if (taps.length >= 2) {
    const avg = (taps[taps.length - 1] - taps[0]) / (taps.length - 1);
    setBpm(60000 / avg);
  }
});

const soundBtn = $('#soundBtn');
soundBtn.textContent = SOUNDS[metro.sound];
soundBtn.addEventListener('click', () => {
  const keys = Object.keys(SOUNDS);
  metro.sound = settings.sound = keys[(keys.indexOf(metro.sound) + 1) % keys.length]; save();
  soundBtn.textContent = SOUNDS[metro.sound];
});

const playBtn = $('#playBtn');
function renderPlay() {
  playBtn.classList.toggle('on', metro.running);
  $('#playLabel').textContent = metro.running ? 'Stopp' : 'Start';
  $('#playIcon').innerHTML = metro.running ? '<path d="M7 5h4v14H7zm6 0h4v14h-4z"/>' : '<path d="M8 5v14l11-7z"/>';
}
playBtn.addEventListener('click', () => {
  if (metro.running) metro.stop(); else { metro.start(); animate(); }
  renderPlay();
  updateWakeLock();
  if (!metro.running) { arm.style.transform = ''; $$('.beat').forEach(b => b.classList.remove('flash')); }
});

function animate() {
  if (!metro.running) return;
  const { due, swing } = metro.poll();
  for (const b of due) {
    const dots = $$('.beat');
    dots.forEach((d, i) => d.classList.toggle('flash', i === b.beat));
    setTimeout(() => dots[b.beat]?.classList.remove('flash'), Math.min(140, b.dur * 500));
  }
  arm.style.transform = `rotate(${swing * 26}deg)`;
  requestAnimationFrame(animate);
}

initWiki();
initBackup({ toast });
initLernen({
  toast,
  beforeMic: () => { if (tuner.running) stopTuner(); },
  onMicChange: on => { lernMic = on; updateWakeLock(); },
});
// Sanfte Erinnerung, höchstens einmal am Tag
if (backupReminderDue() && localStorage.getItem('ellas-geige-reminded') !== new Date().toDateString()) {
  localStorage.setItem('ellas-geige-reminded', new Date().toDateString());
  setTimeout(() => toast('Tipp: Sichere dein Übetagebuch – unter „Üben“ ganz unten', 4500), 1500);
}
initUeben({
  toast,
  getCtx,
  beforeMic: () => { if (tuner.running) stopTuner(); },
  onRecordChange: on => { recording = on; updateWakeLock(); },
  goToMetronome: bpm => {
    if (bpm) setBpm(bpm);
    showView('metro');
    toast(bpm ? `Metronom auf ${bpm} bpm gestellt` : 'Metronom');
  },
});
setBpm(settings.bpm);
buildBeats();
renderPlay();

// Beim Wechsel in den Hintergrund Mikrofon freigeben
document.addEventListener('visibilitychange', () => {
  if (document.hidden && tuner.running) stopTuner();
  if (!document.hidden) updateWakeLock();
});

// Offline-Fähigkeit
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
