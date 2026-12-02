// Spielt die Notenbeispiele des Wikis mit einem einfachen Geigenklang ab,
// passend zur Spielweise (Staccato, Pizzicato, Tremolo, Crescendo …).
import { getCtx, setSessionType } from './audio.js';
import { SAMPLES } from './samples.js';

// ---------- Echte Geigen-Aufnahmen (VSCO 2 CE, CC0) ----------
const bufCache = new Map();   // Dateiname → Promise<AudioBuffer>
function loadFile(file) {
  if (!bufCache.has(file)) {
    const ctx = getCtx();
    bufCache.set(file, fetch('samples/' + file)
      .then(r => { if (!r.ok) throw new Error(file); return r.arrayBuffer(); })
      .then(b => new Promise((res, rej) => ctx.decodeAudioData(b, res, rej)))
      .then(buf => { decoded.set(file, buf); return buf; })
      .catch(e => { bufCache.delete(file); throw e; }));
  }
  return bufCache.get(file);
}
const decoded = new Map();
function nearest(set, freq) {
  let best = null, bd = Infinity;
  for (const smp of SAMPLES[set] || []) {
    const d = Math.abs(Math.log2(freq / smp.hz));
    if (d < bd) { bd = d; best = smp; }
  }
  return best;
}
// Welche Aufnahme passt zur Spielweise?
function sampleSet(tone, a, level) {
  if (tone === 'harm' || a.includes('novib')) return null;          // gibt es nicht als Aufnahme → Synthese
  if (tone === 'pizz' || tone === 'bartok') return 'pizz_f';
  if (tone === 'legno') return 'spicc_f';
  if (a.includes('trem')) return 'trem_f';
  if (a.includes('spicc') || a.includes('ric') || a.includes('staccmo')) return 'spicc_f';
  return level >= 0.45 ? 'arco_f' : 'arco_p';
}
function notesOf(n) { return (Array.isArray(n.p) ? n.p : [n.p]).concat(n.grace ? [n.grace] : [], n.trill ? [n.trill] : []); }
// Lädt alle Aufnahmen, die ein Beispiel braucht
export function preloadExample(ex) {
  const files = new Set();
  for (const n of ex.notes) {
    const a = n.a || [], tone = n.tone || 'normal';
    for (const p of notesOf(n)) {
      const f = freqOf(p);
      for (const set of new Set([sampleSet(tone, a, 0.2), sampleSet(tone, a, 0.8)])) {
        if (set) files.add(nearest(set, f).file);
      }
    }
  }
  return Promise.all([...files].map(loadFile));
}

const LETTERS = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const BEATS = { w: 4, h: 2, q: 1, e: 0.5 };
const DYN = { pp: 0.16, p: 0.26, mp: 0.38, mf: 0.5, f: 0.68, ff: 0.88, sfz: 0.5, fp: 0.68 };

export function freqOf(p) {
  const m = /^([A-G])(#|b)?(\d)$/.exec(p);
  const midi = 12 * (Number(m[3]) + 1) + LETTERS[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
  return 440 * Math.pow(2, (midi - 69) / 12);
}

let active = null;
let pending = null;

export function stopExample() {
  pending = null;
  if (!active) return;
  active.timers.forEach(clearTimeout);
  const c = active.ctx, t = c.currentTime;
  active.master.gain.cancelScheduledValues(t);
  active.master.gain.setValueAtTime(active.master.gain.value, t);
  active.master.gain.linearRampToValueAtTime(0, t + 0.06);
  const m = active.master;
  setTimeout(() => m.disconnect(), 150);
  active.onEnd?.();
  active = null;
}

export function isExamplePlaying() { return !!active; }

export async function playExample(ex, { onNote, onEnd, onLoading, slow = false } = {}) {
  stopExample();
  const ctx = getCtx();
  const token = {};
  pending = token;
  const needsLoad = ex.notes.some(n => notesOf(n).some(p => { const set = sampleSet(n.tone || 'normal', n.a || [], 0.8); return set && !decoded.has(nearest(set, freqOf(p)).file); }));
  if (needsLoad) onLoading?.(true);
  try { await preloadExample(ex); } catch (e) { console.warn('Aufnahme fehlt, nutze Ersatzklang', e); }
  if (needsLoad) onLoading?.(false);
  if (pending !== token) return 0; // inzwischen gestoppt oder anderes Beispiel
  setSessionType('playback');
  const master = ctx.createGain();
  master.gain.value = 0.9;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14; comp.ratio.value = 4;
  master.connect(comp); comp.connect(ctx.destination);
  const run = { ctx, master, timers: [], onEnd };
  active = run;

  const notes = ex.notes;
  const n = notes.length;
  const slurOf = i => (ex.slurs || []).find(([a, b]) => i >= a && i <= b);

  // Zeiten berechnen (inkl. ritardando/accelerando über "ramp")
  let t = ctx.currentTime + 0.08;
  const start = t;
  let level = 0.5;
  const plan = notes.map((note, i) => {
    const ramp = ex.ramp ? 1 + (ex.ramp - 1) * (i / Math.max(1, n - 1)) : 1;
    const bpm = (ex.bpm || 80) * ramp * (slow ? 0.7 : 1);
    let dur = (BEATS[note.d] * 60) / bpm;
    if (note.ferm) dur *= 2.2;
    if (note.dyn) {
      const d = note.dyn.replace('sub. ', '');
      level = DYN[d] ?? level;
    }
    const item = { note, i, t, dur, level };
    t += dur;
    return item;
  });
  // Gabeln: Lautstärke zwischen Anfang und Ende verlaufen lassen
  for (const h of ex.hairpins || []) {
    const a = plan[h.from], b = plan[h.to];
    const from = a.level, to = b.note.dyn ? b.level : (h.type === 'cresc' ? Math.min(0.9, from * 2.4) : from * 0.4);
    for (let k = h.from; k <= h.to; k++) {
      const p = (k - h.from) / Math.max(1, h.to - h.from);
      plan[k].level = from + (to - from) * p;
      plan[k].levelEnd = from + (to - from) * Math.min(1, (k + 1 - h.from) / Math.max(1, h.to - h.from));
    }
  }

  for (const it of plan) {
    const { note, i } = it;
    const s = slurOf(i);
    const inSlur = s && s[2] !== 'tie' && s[2] !== 'portato';
    const portato = s && s[2] === 'portato';
    const tiedFromPrev = i > 0 && notes[i - 1].tie;
    const next = plan[i + 1];
    const freqs = (Array.isArray(note.p) ? note.p : [note.p]).map(freqOf);
    const tone = note.tone || 'normal';
    const a = note.a || [];

    if (!tiedFromPrev) {
      // Dauer eines Tons inkl. Haltebogen
      let dur = it.dur;
      if (note.tie && next) dur += next.dur;
      const o = articulation(a, { inSlur, portato, first: s ? i === s[0] : true, last: s ? i === s[1] : true, dur });
      if (note.dyn === 'sfz') o.accent = 2.4;
      if (note.dyn === 'fp') o.fp = true;
      if (note.gliss && next) o.glissTo = freqOf(Array.isArray(next.note.p) ? next.note.p[0] : next.note.p);
      if (note.trill) o.trillTo = freqOf(note.trill);
      if (note.grace) playVoice(ctx, master, { t: it.t - 0.07, len: 0.08, freq: freqOf(note.grace), level: it.level * 0.8, tone, a, o: { attack: 0.008, release: 0.02, vib: 0 } });
      for (const f of freqs) {
        playVoice(ctx, master, { t: it.t, len: o.len, freq: f, level: it.level / Math.sqrt(freqs.length), levelEnd: it.levelEnd != null ? it.levelEnd / Math.sqrt(freqs.length) : undefined, tone, a, o });
      }
    }
    run.timers.push(setTimeout(() => onNote?.(i), Math.max(0, (it.t - ctx.currentTime) * 1000)));
  }
  run.timers.push(setTimeout(() => { if (active === run) { active = null; setTimeout(() => master.disconnect(), 400); onEnd?.(); } },
    (t - ctx.currentTime + 0.35) * 1000));
  return t - start;
}

// Übersetzt Artikulationszeichen in Länge und Hüllkurve
function articulation(a, { inSlur, portato, first, dur }) {
  const o = { len: dur * 0.92, attack: 0.035, release: 0.05, vib: 0.0035, accent: 0, noise: 0.012 };
  if (inSlur) { o.len = dur * 1.04; o.attack = first ? 0.04 : 0.02; o.release = 0.03; o.legato = !first; }
  if (portato) { o.len = dur * 0.84; o.attack = 0.06; o.release = 0.08; o.swell = true; }
  if (a.includes('detache')) { o.len = dur * 0.9; o.attack = 0.02; }
  if (a.includes('stacc')) { o.len = Math.min(dur * 0.45, 0.28); o.attack = 0.012; o.release = 0.03; o.vib = 0.002; }
  if (a.includes('staccmo')) { o.len = Math.min(dur * 0.25, 0.14); o.attack = 0.006; o.release = 0.02; o.accent = 1.3; o.vib = 0; }
  if (a.includes('spicc') || a.includes('ric')) { o.len = Math.min(dur * 0.38, 0.12); o.attack = 0.004; o.release = 0.06; o.bounce = true; o.vib = 0; o.noise = 0.03; }
  if (a.includes('ric')) o.ric = true;
  if (a.includes('ten')) { o.len = dur * (portato ? 0.84 : 0.99); o.accent = 0.3; }
  if (a.includes('acc')) o.accent = 1.6;
  if (a.includes('marc')) { o.accent = 2.1; o.len = dur * 0.7; }
  if (a.includes('martele')) { o.accent = 2.4; o.len = dur * 0.55; o.attack = 0.004; o.release = 0.03; o.martele = true; o.noise = 0.03; }
  if (a.includes('trem')) { o.trem = true; o.len = dur; o.vib = 0.002; }
  if (a.includes('vib')) o.vib = 0.008;
  if (a.includes('novib')) o.vib = 0;
  return o;
}

function playVoice(ctx, dest, v) {
  const set = sampleSet(v.tone, v.a || [], v.level);
  const smp = set && nearest(set, v.freq);
  if (smp && decoded.has(smp.file)) return sampleVoice(ctx, dest, v, smp, set);
  return synthVoice(ctx, dest, v);
}

function sampleVoice(ctx, dest, { t, len, freq, level, levelEnd, tone, o }, smp, set) {
  const buf = decoded.get(smp.file);
  const plucked = set === 'pizz_f';
  const legno = tone === 'legno';
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const rate = freq / smp.hz;
  src.playbackRate.setValueAtTime(rate, t);
  if (o.glissTo) { src.playbackRate.setValueAtTime(rate, t + len * 0.25); src.playbackRate.exponentialRampToValueAtTime(o.glissTo / smp.hz, t + len); }
  if (o.trillTo) for (let k = 0, tt = t + 0.1; tt < t + len - 0.06; k++, tt += 1 / 12) src.playbackRate.setValueAtTime(k % 2 ? rate : o.trillTo / smp.hz, tt);

  // Lautstärke angleichen: Ziel-Lautheit je Dynamik
  const kind = set === 'pizz_f' || set === 'spicc_f' ? 0.65 : 1; // gezupfte/gesprungene Töne wirken lauter
  const norm = l => Math.min(24, (l * 0.2 * kind) / Math.max(0.002, smp.rms));
  const L = norm(level), LEnd = norm(levelEnd ?? level);
  const g = ctx.createGain();
  src.connect(g);
  let out = g;
  const add = node => { out.connect(node); out = node; };
  if (tone === 'tasto') { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1500; f.Q.value = 0.5; add(f); }
  if (tone === 'sord') {
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2300; add(f);
    const pk = ctx.createBiquadFilter(); pk.type = 'peaking'; pk.frequency.value = 1100; pk.gain.value = 6; pk.Q.value = 1.2; add(pk);
  }
  if (tone === 'pont') {
    const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = Math.max(700, freq * 2.2); add(f);
    const pk = ctx.createBiquadFilter(); pk.type = 'peaking'; pk.frequency.value = 4800; pk.gain.value = 10; pk.Q.value = 0.9; add(pk);
  }
  if (legno) { const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 1400; add(f); }
  out.connect(dest);

  const gn = g.gain;
  const offset = o.legato && !plucked ? 0.16 : 0;      // gebundene Töne ohne neuen Bogenansatz
  let end;
  if (plucked) {
    end = t + Math.min(buf.duration / rate, Math.max(len, 0.25) + 0.9);
    gn.setValueAtTime(L * (tone === 'bartok' ? 1.6 : 1), t);
    gn.setValueAtTime(L * (tone === 'bartok' ? 1.6 : 1), end - 0.25);
    gn.linearRampToValueAtTime(0, end);
    if (tone === 'bartok') clickNoise(ctx, dest, t, 0.012, 0.5);
  } else if (legno) {
    end = t + 0.09;
    gn.setValueAtTime(L * 2.2, t); gn.exponentialRampToValueAtTime(0.0001, end);
    clickNoise(ctx, dest, t, 0.006, 0.35);
  } else {
    end = t + len;
    const att = o.legato ? 0.045 : 0.005;
    gn.setValueAtTime(0, t);
    if (o.fp) {
      gn.linearRampToValueAtTime(L * 1.3, t + att);
      gn.linearRampToValueAtTime(norm(0.24), t + 0.3);
      gn.setValueAtTime(norm(0.24), Math.max(t + 0.31, end - 0.15));
    } else if (o.accent) {
      gn.linearRampToValueAtTime(L * (1 + o.accent * 0.45), t + att);
      gn.linearRampToValueAtTime(o.martele ? L * 0.6 : L, t + att + Math.min(0.16, len * 0.45));
      gn.linearRampToValueAtTime(o.martele ? L * 0.5 : LEnd, Math.max(t + att + 0.17, end - 0.06));
    } else if (o.swell) {
      gn.linearRampToValueAtTime(L * 0.8, t + 0.05);
      gn.linearRampToValueAtTime(L * 1.05, t + len * 0.45);
      gn.linearRampToValueAtTime(L * 0.6, Math.max(t + len * 0.5, end - 0.06));
    } else {
      gn.linearRampToValueAtTime(L, t + att);
      gn.linearRampToValueAtTime(LEnd, Math.max(t + att + 0.01, end - Math.min(0.08, len * 0.3)));
    }
    const rel = set === 'spicc_f' ? 0.03 : Math.min(0.08, Math.max(0.03, len * 0.2));
    gn.linearRampToValueAtTime(0, end + rel);
    end += rel;
  }
  src.start(t, offset);
  src.stop(end + 0.05);
}

function clickNoise(ctx, dest, t, dur, vol) {
  const b = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  const s = ctx.createBufferSource(); s.buffer = b;
  const g = ctx.createGain(); g.gain.value = vol;
  s.connect(g); g.connect(dest); s.start(t);
}

// Ersatz-Klang (für Flageolett und „ohne Vibrato“, die es nicht als Aufnahme gibt)
function synthVoice(ctx, dest, { t, len, freq, level, levelEnd, tone, o }) {
  if (tone === 'pizz' || tone === 'bartok' || tone === 'legno') return pluck(ctx, dest, t, freq, level, tone);
  const end = t + len;
  const out = ctx.createGain();
  out.gain.value = 0;

  // Klangquelle: Sägezahn (Obertöne) + Sinus (Grundton)
  const saw = ctx.createOscillator(); saw.type = 'sawtooth';
  const sine = ctx.createOscillator();
  const sineG = ctx.createGain(); sineG.gain.value = tone === 'harm' ? 1 : 0.5;
  const sawG = ctx.createGain(); sawG.gain.value = tone === 'harm' ? 0.04 : tone === 'tasto' ? 0.45 : 1;
  for (const osc of [saw, sine]) osc.frequency.setValueAtTime(freq, t);

  // Glissando / Triller
  if (o.glissTo) for (const osc of [saw, sine]) { osc.frequency.setValueAtTime(freq, t + len * 0.25); osc.frequency.exponentialRampToValueAtTime(o.glissTo, end); }
  if (o.trillTo) {
    const step = 1 / 13;
    for (let k = 0, tt = t + 0.08; tt < end - 0.05; k++, tt += step) for (const osc of [saw, sine]) osc.frequency.setValueAtTime(k % 2 ? freq : o.trillTo, tt);
  }
  // Vibrato
  if (o.vib && !o.trillTo) {
    const lfo = ctx.createOscillator(); lfo.frequency.value = 5.6;
    const lg = ctx.createGain();
    lg.gain.setValueAtTime(0, t);
    lg.gain.linearRampToValueAtTime(freq * o.vib, t + Math.min(0.35, len * 0.5));
    lfo.connect(lg); lg.connect(saw.frequency); lg.connect(sine.frequency);
    lfo.start(t); lfo.stop(end + 0.1);
  }

  // Klangfarbe
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass';
  lp.frequency.value = { tasto: Math.min(1800, freq * 3), sord: 2000, pont: 12000, harm: 4000 }[tone] ?? Math.min(6500, freq * 9);
  const body = ctx.createBiquadFilter(); body.type = 'peaking';
  body.frequency.value = tone === 'sord' ? 1400 : 2900; body.gain.value = tone === 'sord' ? 8 : 4; body.Q.value = 1.1;
  let chain = body;
  if (tone === 'pont') {
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = freq * 2.5;
    body.connect(hp); chain = hp;
  }
  saw.connect(sawG); sine.connect(sineG); sawG.connect(lp); sineG.connect(lp);
  lp.connect(body); chain.connect(out); out.connect(dest);

  // Bogengeräusch
  if (o.noise && tone !== 'harm') {
    const nb = noiseBuffer(ctx);
    const ns = ctx.createBufferSource(); ns.buffer = nb; ns.loop = true;
    const nf = ctx.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = tone === 'pont' ? 6000 : 3500; nf.Q.value = 0.8;
    const ng = ctx.createGain(); ng.gain.value = o.noise * (tone === 'pont' ? 5 : 1) * 4;
    ns.connect(nf); nf.connect(ng); ng.connect(out);
    ns.start(t); ns.stop(end + 0.1);
  }

  // Lautstärkeverlauf
  const g = out.gain;
  const L = level * 0.5;
  const LEnd = (levelEnd ?? level) * 0.5;
  if (tone === 'pont') { /* sul ponticello wird leiser, aber glasiger */ }
  if (o.trem) {
    const rate = 15;
    for (let tt = t; tt < end - 0.02; tt += 1 / rate) {
      const p = (tt - t) / len, lv = L + (LEnd - L) * p;
      g.setValueAtTime(lv * 0.25, tt);
      g.linearRampToValueAtTime(lv, tt + 0.012);
      g.linearRampToValueAtTime(lv * 0.35, tt + 1 / rate - 0.005);
    }
    g.linearRampToValueAtTime(0, end + 0.02);
  } else if (o.fp) {
    g.setValueAtTime(0, t);
    g.linearRampToValueAtTime(L * 1.3, t + 0.02);
    g.linearRampToValueAtTime(0.26 * 0.5, t + 0.25);
    g.setValueAtTime(0.26 * 0.5, end - o.release);
    g.linearRampToValueAtTime(0, end);
  } else {
    g.setValueAtTime(0, t);
    const peak = o.accent ? L * (1 + o.accent * 0.5) : L;
    g.linearRampToValueAtTime(peak, t + o.attack);
    if (o.accent) g.linearRampToValueAtTime(o.martele ? L * 0.55 : L, t + o.attack + Math.min(0.14, len * 0.4));
    if (o.bounce) g.exponentialRampToValueAtTime(Math.max(0.001, L * 0.15), end);
    else if (o.swell) { g.linearRampToValueAtTime(L * 1.05, t + len * 0.45); g.linearRampToValueAtTime(L * 0.7, end - o.release); }
    else g.linearRampToValueAtTime(LEnd, Math.max(t + o.attack + 0.01, end - o.release));
    g.linearRampToValueAtTime(0, end);
  }
  for (const osc of [saw, sine]) { osc.start(t); osc.stop(end + 0.08); }
}

// Gezupfter Ton (Karplus-Strong): Pizzicato, Bartók-Pizzicato, Col legno
const pluckCache = new Map();
function pluck(ctx, dest, t, freq, level, tone) {
  const key = `${tone}-${freq.toFixed(1)}-${ctx.sampleRate}`;
  let buf = pluckCache.get(key);
  if (!buf) {
    const sr = ctx.sampleRate;
    const secs = tone === 'legno' ? 0.25 : 1.3;
    const len = Math.floor(sr * secs);
    buf = ctx.createBuffer(1, len, sr);
    const d = buf.getChannelData(0);
    const N = Math.max(2, Math.round(sr / freq));
    const ring = new Float32Array(N);
    for (let i = 0; i < N; i++) ring[i] = Math.random() * 2 - 1;
    const damp = tone === 'legno' ? 0.93 : tone === 'bartok' ? 0.996 : 0.994;
    let idx = 0;
    for (let i = 0; i < len; i++) {
      const a = ring[idx], b = ring[(idx + 1) % N];
      const v = damp * 0.5 * (a + b);
      ring[idx] = v;
      d[i] = a;
      idx = (idx + 1) % N;
    }
    // Anschlag-Geräusch
    const clickLen = Math.floor(sr * (tone === 'bartok' ? 0.012 : 0.004));
    for (let i = 0; i < clickLen; i++) d[i] += (Math.random() * 2 - 1) * (tone === 'bartok' ? 1.6 : tone === 'legno' ? 1.2 : 0.3) * (1 - i / clickLen);
    pluckCache.set(key, buf);
  }
  const src = ctx.createBufferSource(); src.buffer = buf;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = tone === 'legno' ? 5000 : 3200;
  const g = ctx.createGain(); g.gain.value = level * (tone === 'bartok' ? 1.4 : 0.9);
  src.connect(lp); lp.connect(g); g.connect(dest);
  src.start(t);
}

let noise = null;
function noiseBuffer(ctx) {
  if (noise && noise.sampleRate === ctx.sampleRate) return noise;
  noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return noise;
}
