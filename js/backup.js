// Datensicherung: Einstellungen, Übetagebuch, Hausaufgaben und Aufnahmen in eine Datei
// speichern und wieder laden (z. B. auf ein neues Handy). Nichts verlässt das Gerät,
// außer man teilt die Datei selbst.
import { listRecordings, saveRecording } from './store.js';

const KEYS = ['ellas-geige', 'ellas-geige-ueben', 'ellas-geige-lernen'];
const META = 'ellas-geige-backup';
const FORMAT = 'ellas-geige-sicherung';

const $ = s => document.querySelector(s);
const meta = () => JSON.parse(localStorage.getItem(META) || '{}');

function toB64(buf) {
  const bytes = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function fromB64(b64) {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out.buffer;
}

export async function createBackup() {
  const recs = await listRecordings();
  const data = {
    format: FORMAT, version: 1, created: new Date().toISOString(),
    storage: Object.fromEntries(KEYS.map(k => [k, JSON.parse(localStorage.getItem(k) || 'null')])),
    recordings: recs.map(({ blob, buf, ...r }) => ({ ...r, data: toB64(buf) })),
  };
  const d = new Date();
  const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return { file: new File([JSON.stringify(data)], `Ellas-Geige-Sicherung-${stamp}.json`, { type: 'application/json' }), recs: recs.length };
}

// Führt eine Sicherung mit den vorhandenen Daten zusammen (nichts geht verloren)
export async function restoreBackup(text) {
  let data;
  try { data = JSON.parse(text); } catch { throw new Error('Die Datei ist keine Sicherung von „Ellas Geige“.'); }
  if (data?.format !== FORMAT) throw new Error('Die Datei ist keine Sicherung von „Ellas Geige“.');

  const curSet = JSON.parse(localStorage.getItem('ellas-geige') || '{}');
  localStorage.setItem('ellas-geige', JSON.stringify({ ...(data.storage['ellas-geige'] || {}), ...curSet }));

  const cur = JSON.parse(localStorage.getItem('ellas-geige-ueben') || '{}');
  const inc = data.storage['ellas-geige-ueben'] || {};
  const byId = (a = [], b = []) => { const m = new Map(); [...a, ...b].forEach(x => m.set(x.id, { ...m.get(x.id), ...x })); return [...m.values()]; };
  const merged = {
    goal: cur.goal ?? inc.goal ?? 15,
    sessions: byId(inc.sessions, cur.sessions),
    tasks: byId(inc.tasks, cur.tasks),
    badges: [...new Set([...(inc.badges || []), ...(cur.badges || [])])],
    timer: cur.timer ?? null,
    recCount: Math.max(cur.recCount || 0, inc.recCount || 0),
  };
  localStorage.setItem('ellas-geige-ueben', JSON.stringify(merged));

  // Lernen: Rekorde (Sterne) – jeweils das Bessere behalten
  const curL = JSON.parse(localStorage.getItem('ellas-geige-lernen') || '{}');
  const incL = data.storage['ellas-geige-lernen'] || {};
  const best = { ...(incL.best || {}) };
  for (const [k, v] of Object.entries(curL.best || {})) best[k] = Math.max(v, best[k] || 0);
  localStorage.setItem('ellas-geige-lernen', JSON.stringify({ ...incL, ...curL, best }));

  const have = new Set((await listRecordings()).map(r => r.id));
  let added = 0;
  for (const r of data.recordings || []) {
    if (have.has(r.id)) continue;
    const { data: b64, ...rest } = r;
    await saveRecording({ ...rest, buf: fromB64(b64) });
    added++;
  }
  return { sessions: merged.sessions.length - (cur.sessions || []).length, tasks: merged.tasks.length - (cur.tasks || []).length, recordings: added };
}

// ---------- Oberfläche ----------
export function initBackup({ toast }) {
  renderInfo();
  // Browser bitten, die Daten nicht automatisch zu löschen
  navigator.storage?.persist?.().then(ok => { localStorage.setItem(META, JSON.stringify({ ...meta(), persisted: ok })); renderInfo(); }).catch(() => {});

  $('#backupSave').addEventListener('click', async () => {
    const btn = $('#backupSave');
    btn.disabled = true;
    try {
      const { file, recs } = await createBackup();
      let shared = false;
      if (navigator.canShare?.({ files: [file] })) {
        try { await navigator.share({ files: [file], title: 'Sicherung – Ellas Geige' }); shared = true; }
        catch (e) { if (e.name === 'AbortError') { btn.disabled = false; return; } }
      }
      if (!shared) {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(file); a.download = file.name;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      }
      localStorage.setItem(META, JSON.stringify({ ...meta(), last: new Date().toISOString() }));
      renderInfo();
      toast(`Sicherung erstellt (${(file.size / 1e6).toFixed(1)} MB, ${recs} Aufnahmen)`, 3500);
    } catch (e) {
      console.error(e); toast('Sicherung fehlgeschlagen', 3500);
    }
    btn.disabled = false;
  });

  $('#backupLoad').addEventListener('click', () => $('#backupFile').click());
  $('#backupFile').addEventListener('change', async e => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    if (!confirm(`Sicherung „${f.name}“ laden?\n\nDie Einträge werden zu den vorhandenen hinzugefügt – es wird nichts gelöscht.`)) return;
    try {
      const r = await restoreBackup(await f.text());
      alert(`Sicherung geladen ✓\n\nNeu dazugekommen: ${r.sessions} Tagebuch-Einträge, ${r.tasks} Hausaufgaben, ${r.recordings} Aufnahmen.\n\nDie App startet jetzt neu.`);
      location.reload();
    } catch (err) {
      toast(err.message || 'Sicherung konnte nicht geladen werden', 4000);
    }
  });
}

function renderInfo() {
  const m = meta();
  const el = $('#backupInfo');
  if (!el) return;
  let txt;
  if (!m.last) txt = 'Noch keine Sicherung erstellt.';
  else {
    const days = Math.floor((Date.now() - new Date(m.last)) / 864e5);
    txt = `Letzte Sicherung: ${days === 0 ? 'heute' : days === 1 ? 'gestern' : `vor ${days} Tagen`}.`;
  }
  el.textContent = txt;
  const hasData = (JSON.parse(localStorage.getItem('ellas-geige-ueben') || '{}').sessions || []).length > 0;
  const due = hasData && (!m.last || Date.now() - new Date(m.last) > 14 * 864e5);
  $('#backupCard').classList.toggle('due', due);
}

export function backupReminderDue() {
  const m = meta();
  const hasData = (JSON.parse(localStorage.getItem('ellas-geige-ueben') || '{}').sessions || []).length >= 3;
  return hasData && (!m.last || Date.now() - new Date(m.last) > 14 * 864e5);
}
