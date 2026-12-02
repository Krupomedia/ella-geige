import { getCtx, setSessionType } from './audio.js';
import { detectPitch } from './pitch.js';

// Liest das Mikrofon und meldet laufend die erkannte Frequenz (oder 0 bei Stille).
export class Tuner {
  constructor(onPitch) {
    this.onPitch = onPitch;
    this.running = false;
    this.history = [];
  }

  async start() {
    const ctx = getCtx();
    setSessionType('play-and-record');
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    this.source = ctx.createMediaStreamSource(this.stream);
    const hp = ctx.createBiquadFilter(); // Brummen und Trittschall wegfiltern
    hp.type = 'highpass'; hp.frequency.value = 120;
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 4096;
    this.source.connect(hp); hp.connect(this.analyser);
    this.buf = new Float32Array(this.analyser.fftSize);
    this.running = true;
    this.loop();
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this.raf);
    if (this.stream) this.stream.getTracks().forEach(t => t.stop());
    if (this.source) this.source.disconnect();
    this.stream = this.source = null;
    this.history = [];
    setSessionType('playback');
  }

  loop = () => {
    if (!this.running) return;
    this.analyser.getFloatTimeDomainData(this.buf);
    const r = detectPitch(this.buf, this.analyser.context.sampleRate, { minRms: 0.006 });
    let freq = 0;
    if (r.freq && r.clarity > 0.86) {
      this.history.push(r.freq);
      if (this.history.length > 5) this.history.shift();
      const sorted = [...this.history].sort((a, b) => a - b);
      freq = sorted[sorted.length >> 1]; // Median gegen Ausreißer
    } else {
      this.history = [];
    }
    this.onPitch(freq, r);
    this.raf = requestAnimationFrame(this.loop);
  };
}
