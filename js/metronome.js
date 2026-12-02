import { getCtx, setSessionType } from './audio.js';

// Präzises Metronom: Klicks werden im Voraus auf der Audio-Uhr geplant (kein Timer-Ruckeln).
export class Metronome {
  constructor() {
    this.bpm = 80;
    this.beats = 4;      // Schläge pro Takt
    this.sub = 1;        // Unterteilung: 1 = Viertel, 2 = Achtel, 3 = Triolen
    this.sound = 'wood';
    this.running = false;
    this.queue = [];     // geplante Schläge für die Anzeige
  }

  start() {
    const ctx = getCtx();
    setSessionType('playback');
    this.running = true;
    this.beat = 0;
    this.tick = 0;
    this.count = 0;
    this.lastBeat = null;
    this.nextTime = ctx.currentTime + 0.08;
    this.startTime = this.nextTime;
    this.queue = [];
    this.timer = setInterval(() => this.schedule(), 25);
    this.schedule();
  }

  stop() {
    this.running = false;
    clearInterval(this.timer);
    this.queue = [];
  }

  get beatDur() { return 60 / this.bpm; }

  schedule() {
    const ctx = getCtx();
    while (this.nextTime < ctx.currentTime + 0.12) {
      const isBeat = this.tick === 0;
      const level = !isBeat ? 'sub' : this.beat === 0 ? 'accent' : (this.beats === 6 && this.beat === 3) ? 'mid' : 'beat';
      this.click(this.nextTime, level);
      if (isBeat) this.queue.push({ time: this.nextTime, beat: this.beat, n: this.count++, dur: this.beatDur });
      this.nextTime += this.beatDur / this.sub;
      this.tick++;
      if (this.tick >= this.sub) {
        this.tick = 0;
        this.beat = (this.beat + 1) % this.beats;
      }
    }
  }

  click(time, level) {
    const ctx = getCtx();
    const vol = { accent: 1, mid: 0.8, beat: 0.65, sub: 0.32 }[level];
    const g = ctx.createGain();
    g.connect(ctx.destination);

    if (this.sound === 'click') {
      const len = Math.floor(ctx.sampleRate * 0.03);
      const b = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = b.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 6);
      const src = ctx.createBufferSource(); src.buffer = b;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass';
      bp.frequency.value = level === 'accent' ? 4200 : level === 'sub' ? 2400 : 3000; bp.Q.value = 1.5;
      g.gain.value = vol * 2.2;
      src.connect(bp); bp.connect(g); src.start(time);
      return;
    }

    const bell = this.sound === 'bell';
    const f = bell
      ? { accent: 1760, mid: 1320, beat: 1320, sub: 990 }[level]
      : { accent: 1250, mid: 1000, beat: 880, sub: 700 }[level];
    const decay = bell ? 0.35 : 0.06;
    const o = ctx.createOscillator();
    o.type = bell ? 'sine' : 'triangle';
    o.frequency.setValueAtTime(f * (bell ? 1 : 1.5), time);
    o.frequency.exponentialRampToValueAtTime(f, time + 0.012);
    g.gain.setValueAtTime(0, time);
    g.gain.linearRampToValueAtTime(vol * 0.6, time + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, time + decay);
    o.connect(g); o.start(time); o.stop(time + decay + 0.02);
    if (bell) { // Oberton für Glockenklang
      const o2 = ctx.createOscillator(); o2.frequency.value = f * 2.76;
      const g2 = ctx.createGain(); g2.gain.setValueAtTime(vol * 0.12, time); g2.gain.exponentialRampToValueAtTime(0.0001, time + 0.15);
      o2.connect(g2); g2.connect(ctx.destination); o2.start(time); o2.stop(time + 0.2);
    }
  }

  // Liefert Schläge, deren Zeit erreicht ist (für Lichtpunkte) und den Pendelwinkel.
  poll() {
    const now = getCtx().currentTime;
    const due = [];
    while (this.queue.length && this.queue[0].time <= now) due.push(this.queue.shift());
    if (due.length) this.lastBeat = due[due.length - 1];
    let swing = 0;
    if (this.lastBeat) {
      const p = Math.min(1, (now - this.lastBeat.time) / this.lastBeat.dur);
      const dir = this.lastBeat.n % 2 === 0 ? 1 : -1;
      swing = dir * Math.cos(Math.PI * p); // Umkehrpunkt genau auf dem Schlag
    }
    return { due, swing };
  }
}

export function tempoName(bpm) {
  if (bpm < 40) return 'Grave';
  if (bpm < 60) return 'Largo';
  if (bpm < 66) return 'Larghetto';
  if (bpm < 76) return 'Adagio';
  if (bpm < 108) return 'Andante';
  if (bpm < 120) return 'Moderato';
  if (bpm < 156) return 'Allegro';
  if (bpm < 176) return 'Vivace';
  if (bpm <= 200) return 'Presto';
  return 'Prestissimo';
}
