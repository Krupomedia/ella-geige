// Üben-Bereich: Übe-Timer mit Tagesziel, Übetagebuch (Serie, Woche, Kalender, Abzeichen),
// Hausaufgaben-Liste und Aufnahmen. Alles bleibt nur auf diesem Gerät gespeichert.
import { listRecordings, saveRecording, deleteRecording, renameRecording } from './store.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const KEY = 'ellas-geige-ueben';
const data = Object.assign({ goal: 15, sessions: [], tasks: [], timer: null, badges: [] }, JSON.parse(localStorage.getItem(KEY) || '{}'));
const save = () => localStorage.setItem(KEY, JSON.stringify(data));

const TAGS = ['Leere Saiten', 'Tonleiter', 'Stück', 'Etüde', 'Rhythmus', 'Hausaufgabe', 'Bogen', 'Vom Blatt'];
const GOALS = [5, 10, 15, 20, 30, 45, 60];
const WD = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
const MONTHS = ['Jänner', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];

const BADGES = [
  { id: 'first', icon: '🎻', name: 'Erste Übung', test: s => s.count >= 1 },
  { id: 'goal', icon: '⭐', name: 'Tagesziel geschafft', test: s => s.goalDays >= 1 },
  { id: 'streak3', icon: '🔥', name: '3 Tage in Folge', test: s => s.bestStreak >= 3 },
  { id: 'streak7', icon: '🏅', name: '7 Tage in Folge', test: s => s.bestStreak >= 7 },
  { id: 'streak30', icon: '🏆', name: '30 Tage in Folge', test: s => s.bestStreak >= 30 },
  { id: 'hour1', icon: '⏱️', name: '1 Stunde geübt', test: s => s.total >= 3600 },
  { id: 'hour10', icon: '💎', name: '10 Stunden geübt', test: s => s.total >= 36000 },
  { id: 'rec', icon: '🎙️', name: 'Erste Aufnahme', test: s => s.recs >= 1 },
  { id: 'task', icon: '✅', name: 'Hausaufgabe erledigt', test: s => s.tasksDone >= 1 },
];

let hooks = {};
let toast = () => {};

// ---------- Hilfsfunktionen ----------
const pad = n => String(n).padStart(2, '0');
export const dayKey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => dayKey(new Date());
const fmtClock = s => `${Math.floor(s / 60)}:${pad(Math.floor(s % 60))}`;
const fmtMin = s => { const m = Math.round(s / 60); return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`; };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

function minutesByDay() {
  const map = {};
  for (const s of data.sessions) map[s.day] = (map[s.day] || 0) + s.sec;
  return map;
}
function streak(map) {
  let n = 0;
  const d = new Date();
  if (!map[dayKey(d)]) d.setDate(d.getDate() - 1); // heute noch nicht geübt: Serie zählt bis gestern
  while (map[dayKey(d)]) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
function bestStreak(map) {
  const days = Object.keys(map).sort();
  let best = 0, cur = 0, prev = null;
  for (const k of days) {
    const d = new Date(k + 'T12:00');
    if (prev && (d - prev) / 864e5 < 1.5) cur++; else cur = 1;
    best = Math.max(best, cur); prev = d;
  }
  return best;
}
function stats(extra = {}) {
  const map = minutesByDay();
  return {
    count: data.sessions.length,
    total: data.sessions.reduce((a, s) => a + s.sec, 0),
    goalDays: Object.values(map).filter(v => v >= data.goal * 60).length,
    bestStreak: bestStreak(map),
    tasksDone: data.tasks.filter(t => t.done).length,
    recs: extra.recs ?? data.recCount ?? 0,
  };
}
function checkBadges(extra) {
  const s = stats(extra);
  for (const b of BADGES) {
    if (!data.badges.includes(b.id) && b.test(s)) {
      data.badges.push(b.id); save();
      setTimeout(() => { toast(`Neues Abzeichen: ${b.icon} ${b.name}`, 3200); confetti(); }, 400);
    }
  }
}

// =====================================================================
// INIT
// =====================================================================
export function initUeben(opts) {
  hooks = opts;
  toast = opts.toast || toast;
  $$('#uebenSeg button').forEach(b => b.addEventListener('click', () => showPane(b.dataset.pane)));
  initTimer();
  initTasks();
  initRecorder();
  renderAll();
}
function showPane(id) {
  $$('#uebenSeg button').forEach(b => b.classList.toggle('on', b.dataset.pane === id));
  $$('.upane').forEach(p => p.classList.toggle('active', p.id === 'pane-' + id));
  if (id === 'aufnahmen') renderRecordings();
  $('#view-ueben').scrollTop = 0;
}
export function leaveUeben() { if (rec.state === 'recording') stopRecording(); stopPlayback(); }
function renderAll() { renderTimer(); renderDiary(); renderTasks(); }

// =====================================================================
// TIMER
// =====================================================================
let tick = null;
const elapsed = () => {
  const t = data.timer;
  if (!t) return 0;
  return t.acc + (t.running ? (Date.now() - t.startedAt) / 1000 : 0);
};

function initTimer() {
  $('#timerBtn').addEventListener('click', () => {
    if (data.timer?.running) { data.timer.acc = elapsed(); data.timer.running = false; }
    else { data.timer = { acc: elapsed(), running: true, startedAt: Date.now() }; }
    save(); renderTimer();
  });
  $('#timerDone').addEventListener('click', () => {
    if (elapsed() < 5) { toast('Starte zuerst den Timer'); return; }
    if (data.timer.running) { data.timer.acc = elapsed(); data.timer.running = false; save(); }
    openFinish();
  });
  $('#goalBtn').addEventListener('click', () => {
    data.goal = GOALS[(GOALS.indexOf(data.goal) + 1) % GOALS.length] || 15;
    save(); renderTimer(); renderDiary();
  });
  // Abschluss-Dialog
  const tagBox = $('#finTags');
  tagBox.innerHTML = TAGS.map(t => `<button type="button" class="tagchip" data-tag="${esc(t)}">${esc(t)}</button>`).join('');
  tagBox.addEventListener('click', e => { const b = e.target.closest('.tagchip'); if (b) b.classList.toggle('on'); });
  $('#finStars').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const v = +b.dataset.v;
    $$('#finStars button').forEach(x => x.classList.toggle('on', +x.dataset.v <= v));
    $('#finStars').dataset.v = v;
  });
  $('#finSave').addEventListener('click', finishSave);
  $('#finDiscard').addEventListener('click', () => {
    if (!confirm('Diese Übezeit wirklich verwerfen?')) return;
    data.timer = null; save(); $('#finishDialog').close(); renderTimer();
  });
  $('#finResume').addEventListener('click', () => $('#finishDialog').close());
  tick = setInterval(() => { if (data.timer?.running && !document.hidden && $('#view-ueben').classList.contains('active')) renderTimer(); }, 500);
}

function renderTimer() {
  const sec = elapsed();
  const map = minutesByDay();
  const todaySec = (map[today()] || 0) + sec;
  const goal = data.goal * 60;
  const p = Math.min(1, todaySec / goal);
  const C = 2 * Math.PI * 92;
  const ring = $('#ringProg');
  ring.style.strokeDasharray = `${C}`;
  ring.style.strokeDashoffset = `${C * (1 - p)}`;
  $('#ringWrap').classList.toggle('goal', p >= 1);
  $('#timerClock').textContent = fmtClock(sec);
  $('#timerToday').textContent = `heute ${Math.floor(todaySec / 60)} von ${data.goal} min`;
  $('#goalBtn').textContent = `Ziel ${data.goal} min`;
  const running = !!data.timer?.running;
  const btn = $('#timerBtn');
  btn.classList.toggle('on', running);
  btn.querySelector('span').textContent = running ? 'Pause' : (sec > 0 ? 'Weiter' : 'Üben starten');
  btn.querySelector('svg').innerHTML = running ? '<path d="M7 5h4v14H7zm6 0h4v14h-4z"/>' : '<path d="M8 5v14l11-7z"/>';
  $('#timerDone').disabled = sec < 1;
  hooks.onTimerChange?.(running);
}

function openFinish() {
  const sec = elapsed();
  $('#finTime').textContent = fmtClock(sec);
  $$('#finTags .tagchip').forEach(b => b.classList.remove('on'));
  $$('#finStars button').forEach(b => b.classList.remove('on'));
  $('#finStars').dataset.v = 0;
  $('#finNote').value = '';
  const open = data.tasks.filter(t => !t.done);
  $('#finTasks').innerHTML = open.length
    ? `<p class="fin-label">Welche Hausaufgaben hast du geübt?</p>` + open.map(t => `<label class="fin-task"><input type="checkbox" value="${t.id}"> ${esc(t.title)}</label>`).join('')
    : '';
  $('#finishDialog').showModal();
}

function finishSave() {
  const sec = Math.round(elapsed());
  const before = (minutesByDay()[today()] || 0);
  const tags = $$('#finTags .tagchip.on').map(b => b.dataset.tag);
  const doneTasks = $$('#finTasks input:checked').map(i => i.value);
  const now = new Date();
  data.sessions.push({ id: uid(), day: today(), at: now.toISOString(), sec, tags, stars: +$('#finStars').dataset.v || 0, note: $('#finNote').value.trim(), tasks: doneTasks });
  for (const id of doneTasks) {
    const t = data.tasks.find(x => x.id === id);
    if (t) { t.log = t.log || {}; t.log[today()] = (t.log[today()] || 0) + 1; }
  }
  data.timer = null;
  save();
  $('#finishDialog').close();
  const goal = data.goal * 60;
  if (before < goal && before + sec >= goal) { confetti(); toast('Tagesziel geschafft! ⭐', 3000); }
  else toast(`${fmtMin(sec)} ins Übetagebuch eingetragen`);
  renderAll();
  checkBadges();
}

// =====================================================================
// TAGEBUCH: Serie, Woche, Kalender, Abzeichen, Einträge
// =====================================================================
let calMonth = new Date(); calMonth.setDate(1);

function renderDiary() {
  const map = minutesByDay();
  const st = streak(map);
  $('#streakVal').textContent = st;
  $('#streakTxt').textContent = st === 1 ? 'Tag in Folge' : 'Tage in Folge';
  const s = stats();
  $('#totalVal').textContent = fmtMin(s.total);

  // Woche (Mo–So)
  const d = new Date(); const wd = (d.getDay() + 6) % 7; d.setDate(d.getDate() - wd);
  const goal = data.goal * 60;
  let weekSec = 0;
  const cells = [];
  for (let i = 0; i < 7; i++) {
    const k = dayKey(d); const v = map[k] || 0; weekSec += v;
    const cls = v >= goal ? 'star' : v > 0 ? 'some' : '';
    cells.push(`<div class="wday ${cls}${k === today() ? ' today' : ''}"><small>${WD[i]}</small><span>${v >= goal ? '★' : v > 0 ? Math.round(v / 60) : d.getDate()}</span></div>`);
    d.setDate(d.getDate() + 1);
  }
  $('#weekStrip').innerHTML = cells.join('');
  $('#weekVal').textContent = fmtMin(weekSec);

  // Abzeichen
  $('#badgeRow').innerHTML = BADGES.map(b => `<div class="badge${data.badges.includes(b.id) ? ' got' : ''}" title="${esc(b.name)}"><span>${b.icon}</span><small>${esc(b.name)}</small></div>`).join('');

  renderCalendar(map);

  // Einträge
  const list = [...data.sessions].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 30);
  $('#diaryList').innerHTML = list.length ? list.map(x => {
    const dt = new Date(x.at);
    const taskNames = (x.tasks || []).map(id => data.tasks.find(t => t.id === id)?.title).filter(Boolean);
    return `<div class="dentry">
      <div class="dhead"><b>${WD[(dt.getDay() + 6) % 7]}, ${dt.getDate()}. ${MONTHS[dt.getMonth()].slice(0, 3)}. · ${pad(dt.getHours())}:${pad(dt.getMinutes())}</b>
        <span class="dmin">${fmtMin(x.sec)}</span>${x.stars ? `<span class="dstars">${'★'.repeat(x.stars)}</span>` : ''}
        <button class="ddel" data-id="${x.id}" aria-label="Eintrag löschen">×</button></div>
      ${x.tags.length || taskNames.length ? `<div class="dtags">${[...x.tags, ...taskNames].map(t => `<span>${esc(t)}</span>`).join('')}</div>` : ''}
      ${x.note ? `<p class="dnote">${esc(x.note)}</p>` : ''}
    </div>`;
  }).join('') : `<p class="empty-hint">Noch keine Einträge. Starte den Timer und übe los! 🎻</p>`;
}

function renderCalendar(map) {
  const y = calMonth.getFullYear(), m = calMonth.getMonth();
  $('#calTitle').textContent = `${MONTHS[m]} ${y}`;
  const first = new Date(y, m, 1);
  const offset = (first.getDay() + 6) % 7;
  const days = new Date(y, m + 1, 0).getDate();
  const goal = data.goal * 60;
  const cells = WD.map(w => `<div class="cwd">${w}</div>`);
  for (let i = 0; i < offset; i++) cells.push('<div></div>');
  for (let dd = 1; dd <= days; dd++) {
    const k = `${y}-${pad(m + 1)}-${pad(dd)}`;
    const v = map[k] || 0;
    cells.push(`<div class="cday${v >= goal ? ' star' : v > 0 ? ' some' : ''}${k === today() ? ' today' : ''}" title="${v ? fmtMin(v) : ''}">${dd}</div>`);
  }
  $('#calGrid').innerHTML = cells.join('');
}

document.addEventListener('click', e => {
  if (e.target.id === 'calPrev') { calMonth.setMonth(calMonth.getMonth() - 1); renderCalendar(minutesByDay()); }
  if (e.target.id === 'calNext') { calMonth.setMonth(calMonth.getMonth() + 1); renderCalendar(minutesByDay()); }
  const del = e.target.closest('.ddel');
  if (del && confirm('Diesen Eintrag aus dem Übetagebuch löschen?')) {
    data.sessions = data.sessions.filter(s => s.id !== del.dataset.id); save(); renderAll();
  }
});

// =====================================================================
// HAUSAUFGABEN
// =====================================================================
let editId = null;
function initTasks() {
  $('#taskAdd').addEventListener('click', () => openTask(null));
  $('#taskList').addEventListener('click', e => {
    const card = e.target.closest('.task'); if (!card) return;
    const t = data.tasks.find(x => x.id === card.dataset.id); if (!t) return;
    if (e.target.closest('.tcheck')) {
      t.done = !t.done; t.doneAt = t.done ? today() : null; save(); renderTasks();
      if (t.done) { toast('Super, erledigt! ✅'); checkBadges(); }
      return;
    }
    if (e.target.closest('.tpractice')) {
      t.log = t.log || {}; t.log[today()] = (t.log[today()] || 0) + 1; save(); renderTasks();
      toast('Heute geübt – notiert ✓'); return;
    }
    if (e.target.closest('.tmetro')) { hooks.goToMetronome?.(t.bpm); return; }
    openTask(t.id);
  });
  $('#taskSave').addEventListener('click', e => {
    e.preventDefault();
    const title = $('#tTitle').value.trim();
    if (!title) { $('#tTitle').focus(); return; }
    const bpm = parseInt($('#tBpm').value, 10);
    const vals = { title, detail: $('#tDetail').value.trim(), bpm: bpm >= 30 && bpm <= 220 ? bpm : null, due: $('#tDue').value || null };
    if (editId) Object.assign(data.tasks.find(x => x.id === editId), vals);
    else data.tasks.unshift({ id: uid(), created: today(), done: false, log: {}, ...vals });
    save(); $('#taskDialog').close(); renderTasks();
  });
  $('#taskDelete').addEventListener('click', () => {
    if (!editId || !confirm('Diese Hausaufgabe löschen?')) return;
    data.tasks = data.tasks.filter(x => x.id !== editId); save(); $('#taskDialog').close(); renderTasks();
  });
  $('#taskCancel').addEventListener('click', () => $('#taskDialog').close());
  $('#doneToggle').addEventListener('click', () => $('#doneList').classList.toggle('open'));
}

function openTask(id) {
  editId = id;
  const t = id ? data.tasks.find(x => x.id === id) : {};
  $('#taskDlgTitle').textContent = id ? 'Hausaufgabe bearbeiten' : 'Neue Hausaufgabe';
  $('#tTitle').value = t.title || '';
  $('#tDetail').value = t.detail || '';
  $('#tBpm').value = t.bpm || '';
  $('#tDue').value = t.due || '';
  $('#taskDelete').hidden = !id;
  $('#taskDialog').showModal();
}

function taskCard(t) {
  const days = Object.keys(t.log || {}).length;
  const todayDone = !!t.log?.[today()];
  const due = t.due ? new Date(t.due + 'T12:00') : null;
  return `<div class="task${t.done ? ' done' : ''}" data-id="${t.id}">
    <button class="tcheck" aria-label="${t.done ? 'Wieder offen' : 'Erledigt'}">${t.done ? '✓' : ''}</button>
    <div class="tbody">
      <b>${esc(t.title)}</b>
      ${t.detail ? `<p>${esc(t.detail)}</p>` : ''}
      <div class="tmeta">
        ${days ? `<span>${days}× geübt</span>` : ''}
        ${due ? `<span>bis ${WD[(due.getDay() + 6) % 7]}, ${due.getDate()}. ${MONTHS[due.getMonth()].slice(0, 3)}.</span>` : ''}
      </div>
      ${t.done ? '' : `<div class="tactions">
        <button class="tpractice${todayDone ? ' on' : ''}">${todayDone ? `Heute geübt ✓${t.log[today()] > 1 ? ' ×' + t.log[today()] : ''}` : 'Heute geübt'}</button>
        ${t.bpm ? `<button class="tmetro">♩ = ${t.bpm} · Metronom</button>` : ''}
      </div>`}
    </div>
  </div>`;
}

function renderTasks() {
  const open = data.tasks.filter(t => !t.done);
  const done = data.tasks.filter(t => t.done);
  $('#taskList').innerHTML = open.length ? open.map(taskCard).join('')
    : `<p class="empty-hint">Trag hier ein, was du in der Geigenstunde aufbekommen hast – zum Beispiel ein Stück, eine Tonleiter oder bestimmte Takte.</p>`;
  $('#doneToggle').hidden = !done.length;
  $('#doneToggle').textContent = `Erledigt (${done.length})`;
  $('#doneList').innerHTML = done.map(taskCard).join('');
}
// Klicks in der Erledigt-Liste wie in der offenen Liste behandeln
document.addEventListener('click', e => {
  if (!e.target.closest('#doneList')) return;
  const card = e.target.closest('.task'); if (!card) return;
  const t = data.tasks.find(x => x.id === card.dataset.id); if (!t) return;
  if (e.target.closest('.tcheck')) { t.done = false; save(); renderTasks(); }
  else openTask(t.id);
});

// =====================================================================
// AUFNAHMEN
// =====================================================================
const rec = { state: 'idle' };
let player = null, playingId = null;

function initRecorder() {
  $('#recBtn').addEventListener('click', () => rec.state === 'recording' ? stopRecording() : startRecording());
  $('#recList').addEventListener('click', onRecListClick);
}

function pickMime() {
  const types = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'];
  return types.find(t => window.MediaRecorder?.isTypeSupported?.(t)) || '';
}

async function startRecording() {
  if (!window.MediaRecorder || !navigator.mediaDevices?.getUserMedia) { toast('Aufnehmen wird auf diesem Gerät nicht unterstützt', 3500); return; }
  hooks.beforeMic?.();
  stopPlayback();
  try {
    rec.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
  } catch { toast('Bitte erlaube den Zugriff aufs Mikrofon', 3500); return; }
  const mime = pickMime();
  rec.mr = new MediaRecorder(rec.stream, mime ? { mimeType: mime, audioBitsPerSecond: 128000 } : undefined);
  rec.chunks = [];
  rec.mr.ondataavailable = e => { if (e.data.size) rec.chunks.push(e.data); };
  rec.mr.onstop = onRecStop;
  rec.mr.start(500);
  rec.state = 'recording';
  rec.t0 = Date.now();
  // Pegelanzeige
  const ctx = hooks.getCtx();
  rec.src = ctx.createMediaStreamSource(rec.stream);
  rec.an = ctx.createAnalyser(); rec.an.fftSize = 1024;
  rec.src.connect(rec.an);
  const buf = new Float32Array(rec.an.fftSize);
  const loop = () => {
    if (rec.state !== 'recording') return;
    rec.an.getFloatTimeDomainData(buf);
    let pk = 0; for (const v of buf) pk = Math.max(pk, Math.abs(v));
    $('#recLevel').style.transform = `scaleX(${Math.min(1, pk * 1.3)})`;
    const s = (Date.now() - rec.t0) / 1000;
    $('#recTime').textContent = fmtClock(s);
    if (s > 600) { stopRecording(); toast('Aufnahme nach 10 Minuten beendet'); return; }
    rec.raf = requestAnimationFrame(loop);
  };
  loop();
  hooks.onRecordChange?.(true);
  renderRecUI();
}

function stopRecording() {
  if (rec.state !== 'recording') return;
  rec.state = 'saving';
  rec.dur = (Date.now() - rec.t0) / 1000;
  cancelAnimationFrame(rec.raf);
  try { rec.mr.stop(); } catch { onRecStop(); }
  rec.stream.getTracks().forEach(t => t.stop());
  rec.src?.disconnect();
  hooks.onRecordChange?.(false);
  renderRecUI();
}

async function onRecStop() {
  const blob = new Blob(rec.chunks, { type: rec.mr?.mimeType || 'audio/mp4' });
  rec.state = 'idle';
  renderRecUI();
  if (rec.dur < 1 || !blob.size) { toast('Aufnahme zu kurz'); return; }
  const now = new Date();
  const name = `${WD[(now.getDay() + 6) % 7]}, ${now.getDate()}. ${MONTHS[now.getMonth()].slice(0, 3)}. · ${pad(now.getHours())}:${pad(now.getMinutes())}`;
  try {
    await saveRecording({ id: uid(), at: now.toISOString(), dur: rec.dur, name, type: blob.type, blob });
    data.recCount = (data.recCount || 0) + 1; save();
    toast('Aufnahme gespeichert 🎙️');
    checkBadges();
  } catch (e) { console.error(e); toast('Aufnahme konnte nicht gespeichert werden', 3500); }
  renderRecordings();
}

function renderRecUI() {
  const on = rec.state === 'recording';
  $('#recBtn').classList.toggle('on', on);
  $('#recBtn').setAttribute('aria-label', on ? 'Aufnahme beenden' : 'Aufnahme starten');
  $('#recState').textContent = on ? 'Aufnahme läuft …' : rec.state === 'saving' ? 'Speichern …' : 'Tippe zum Aufnehmen';
  $('#recMeter').classList.toggle('on', on);
  if (!on) { $('#recTime').textContent = '0:00'; $('#recLevel').style.transform = 'scaleX(0)'; }
}

async function renderRecordings() {
  let list = [];
  try { list = await listRecordings(); } catch (e) { console.error(e); }
  list.sort((a, b) => b.at.localeCompare(a.at));
  $('#recList').innerHTML = list.length ? list.map(r => `
    <div class="recitem${playingId === r.id ? ' playing' : ''}" data-id="${r.id}">
      <button class="recplay" aria-label="Abspielen"><svg viewBox="0 0 24 24"><path d="${playingId === r.id ? 'M7 5h4v14H7zm6 0h4v14h-4z' : 'M8 5v14l11-7z'}"/></svg></button>
      <div class="recinfo"><b>${esc(r.name)}</b><small>${fmtClock(r.dur)}</small><div class="recprog"><i></i></div></div>
      <button class="recmore" aria-label="Optionen">⋯</button>
    </div>`).join('')
    : `<p class="empty-hint">Nimm dich beim Spielen auf und hör genau hin: Klingen die Töne sauber? Ist der Rhythmus gleichmäßig? So hörst du, wie du immer besser wirst.</p>`;
}

async function onRecListClick(e) {
  const item = e.target.closest('.recitem'); if (!item) return;
  const id = item.dataset.id;
  const list = await listRecordings();
  const r = list.find(x => x.id === id); if (!r) return;
  if (e.target.closest('.recplay')) {
    if (playingId === id) { stopPlayback(); return; }
    stopPlayback();
    player = new Audio(URL.createObjectURL(r.blob));
    playingId = id;
    player.ontimeupdate = () => {
      const bar = $(`.recitem[data-id="${id}"] .recprog i`);
      if (bar && r.dur) bar.style.width = Math.min(100, (player.currentTime / r.dur) * 100) + '%';
    };
    player.onended = () => stopPlayback();
    player.play().catch(() => { toast('Abspielen nicht möglich'); stopPlayback(); });
    renderRecordings();
    return;
  }
  if (e.target.closest('.recmore')) {
    const dlg = $('#recDialog');
    $('#recDlgName').textContent = r.name;
    dlg.onclick = async ev => {
      const act = ev.target.closest('[data-act]')?.dataset.act; if (!act) return;
      dlg.close();
      if (act === 'rename') {
        const n = prompt('Neuer Name:', r.name);
        if (n && n.trim()) { await renameRecording(id, n.trim()); renderRecordings(); }
      } else if (act === 'share') {
        const ext = r.type.includes('webm') ? 'webm' : r.type.includes('ogg') ? 'ogg' : 'm4a';
        const file = new File([r.blob], `Geige ${r.name.replace(/[^\wäöüÄÖÜß .-]/g, '')}.${ext}`, { type: r.type });
        if (navigator.canShare?.({ files: [file] })) navigator.share({ files: [file], title: 'Geigen-Aufnahme' }).catch(() => {});
        else { const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click(); }
      } else if (act === 'delete') {
        if (confirm(`Aufnahme „${r.name}“ endgültig löschen? Das kann nicht rückgängig gemacht werden.`)) {
          if (playingId === id) stopPlayback();
          await deleteRecording(id); renderRecordings();
        }
      }
    };
    dlg.showModal();
  }
}

function stopPlayback() {
  if (player) { player.pause(); URL.revokeObjectURL(player.src); }
  player = null;
  const was = playingId; playingId = null;
  if (was) renderRecordings();
}

// =====================================================================
// Konfetti
// =====================================================================
function confetti() {
  const box = document.createElement('div');
  box.className = 'confetti';
  const colors = ['#f7d590', '#e9b65c', '#7fd18b', '#e0714f', '#aebcff', '#fff0cc'];
  for (let i = 0; i < 70; i++) {
    const p = document.createElement('i');
    p.style.left = Math.random() * 100 + '%';
    p.style.background = colors[i % colors.length];
    p.style.animationDelay = Math.random() * 0.4 + 's';
    p.style.animationDuration = 1.6 + Math.random() * 1.4 + 's';
    p.style.transform = `rotate(${Math.random() * 360}deg)`;
    box.appendChild(p);
  }
  document.body.appendChild(box);
  setTimeout(() => box.remove(), 3600);
}
