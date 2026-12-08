const STORAGE_KEY = 'jokers-gambit-sound';

export class Sound {
  constructor() {
    this.enabled = true;
    this.forceMuted = false;
    this.ctx = null;
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored === 'off') this.enabled = false;
    } catch {
      /* localStorage can be unavailable; sound still works. */
    }
  }

  setForceMuted(value) {
    this.forceMuted = Boolean(value);
    if (this.forceMuted) {
      this.enabled = false;
      if (this.ctx?.state === 'running') this.ctx.suspend?.();
    }
  }

  setEnabled(value) {
    if (this.forceMuted) {
      this.enabled = false;
      return;
    }
    this.enabled = Boolean(value);
    try {
      localStorage.setItem(STORAGE_KEY, this.enabled ? 'on' : 'off');
    } catch {
      /* ignore */
    }
    if (this.enabled) {
      this.ensure();
      this.click();
    }
  }

  ensure() {
    if (!this.enabled || this.forceMuted) return null;
    try {
      if (!this.ctx) {
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        if (!AudioContext) return null;
        this.ctx = new AudioContext();
      }
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return this.ctx;
    } catch {
      return null;
    }
  }

  tone(freq, duration = 0.08, { type = 'sine', volume = 0.045, slideTo = null, delay = 0 } = {}) {
    const ctx = this.ensure();
    if (!ctx) return;
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), start + duration);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(gain).connect(ctx.destination);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  }

  noise(duration = 0.1, volume = 0.02) {
    const ctx = this.ensure();
    if (!ctx) return;
    const length = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.value = volume;
    source.connect(gain).connect(ctx.destination);
    source.start();
  }

  chord(freqs, duration = 0.2, volume = 0.03) {
    freqs.forEach((freq, index) => {
      this.tone(freq, duration, { type: 'triangle', volume, delay: index * 0.02 });
    });
  }

  click() {
    this.tone(430, 0.045, { type: 'triangle', volume: 0.028 });
  }

  select() {
    this.tone(660, 0.05, { type: 'squareStage', volume: 0.025 });
    this.tone(880, 0.05, { type: 'squareStage', volume: 0.018, delay: 0.025 });
  }

  deselect() {
    this.tone(340, 0.05, { type: 'sine', volume: 0.022 });
  }

  play() {
    this.noise(0.14, 0.025);
    this.chord([220, 330, 440], 0.18, 0.025);
  }

  tick(index = 0) {
    this.tone(760 + (index % 5) * 45, 0.035, { type: 'sine', volume: 0.018 });
  }

  mult() {
    this.tone(520, 0.12, { type: 'triangle', volume: 0.035, slideTo: 920 });
  }

  money() {
    this.tone(880, 0.07, { type: 'squareStage', volume: 0.024 });
    this.tone(1320, 0.11, { type: 'squareStage', volume: 0.02, delay: 0.06 });
  }

  buy() {
    this.tone(660, 0.07, { type: 'triangle', volume: 0.03 });
    this.tone(990, 0.07, { type: 'triangle', volume: 0.026, delay: 0.06 });
    this.tone(1320, 0.1, { type: 'triangle', volume: 0.022, delay: 0.12 });
  }

  error() {
    this.tone(150, 0.16, { type: 'sawtooth', volume: 0.035, slideTo: 90 });
  }

  shuffle() {
    this.noise(0.16, 0.03);
    this.tone(300, 0.06, { type: 'triangle', volume: 0.02 });
  }

  win() {
    this.chord([523, 659, 784, 1046], 0.45, 0.035);
    this.tone(1568, 0.5, { type: 'triangle', volume: 0.025, delay: 0.26 });
  }

  lose() {
    [330, 277, 220, 165].forEach((freq, index) => {
      this.tone(freq, 0.3, { type: 'sawtooth', volume: 0.025, delay: index * 0.16 });
    });
  }

  shop() {
    this.chord([392, 523, 659], 0.3, 0.028);
  }
}
