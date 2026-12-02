// Gemeinsamer Audio-Kontext für Stimmgerät, Referenzton und Metronom.
let ctx = null;

export function getCtx() {
  if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
  if (ctx.state !== 'running') ctx.resume();
  return ctx;
}

// iOS 17+: bestimmt, ob Ton trotz Stummschalter spielt und ob das Mikrofon mitläuft.
export function setSessionType(type) {
  try { if (navigator.audioSession) navigator.audioSession.type = type; } catch { /* älteres iOS */ }
}

// Weicher, geigenähnlicher Referenzton (Sägezahn + Tiefpass + leichtes Vibrato).
let current = null;
export function playTone(freq, seconds = 2.5) {
  const c = getCtx();
  stopTone();
  const t = c.currentTime + 0.02;
  const out = c.createGain();
  out.gain.setValueAtTime(0, t);
  out.gain.linearRampToValueAtTime(0.22, t + 0.09);
  out.gain.setValueAtTime(0.22, t + seconds - 0.4);
  out.gain.linearRampToValueAtTime(0, t + seconds);

  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = Math.min(4200, freq * 6);
  lp.Q.value = 0.8;

  const body = c.createBiquadFilter(); // Korpusresonanz
  body.type = 'peaking'; body.frequency.value = 2800; body.gain.value = 4; body.Q.value = 1.2;

  const osc = c.createOscillator();
  osc.type = 'sawtooth';
  osc.frequency.value = freq;
  const sine = c.createOscillator();
  sine.frequency.value = freq;
  const sineGain = c.createGain(); sineGain.gain.value = 0.6;

  const lfo = c.createOscillator();
  lfo.frequency.value = 5.2;
  const lfoGain = c.createGain();
  lfoGain.gain.setValueAtTime(0, t);
  lfoGain.gain.linearRampToValueAtTime(freq * 0.0018, t + 0.6);
  lfo.connect(lfoGain); lfoGain.connect(osc.frequency); lfoGain.connect(sine.frequency);

  osc.connect(lp); sine.connect(sineGain); sineGain.connect(lp);
  lp.connect(body); body.connect(out); out.connect(c.destination);
  for (const o of [osc, sine, lfo]) { o.start(t); o.stop(t + seconds + 0.05); }
  current = { out, oscs: [osc, sine, lfo], c };
  osc.onended = () => { if (current && current.oscs[0] === osc) current = null; };
}

export function stopTone() {
  if (!current) return;
  const { out, oscs, c } = current;
  const t = c.currentTime;
  out.gain.cancelScheduledValues(t);
  out.gain.setValueAtTime(out.gain.value, t);
  out.gain.linearRampToValueAtTime(0, t + 0.05);
  for (const o of oscs) { try { o.stop(t + 0.06); } catch { /* schon beendet */ } }
  current = null;
}

export function isTonePlaying() { return !!current; }
