// Room Zero · sound. Everything is synthesised (no recordings, nothing to license).
// room tone · rain on glass · a clock · a low electrical hum · a few far-away notes · footsteps on boards
export class Sound {
  constructor() { this.ctx = null; this.enabled = true; this.nodes = []; this.timers = []; }
  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return this.ctx; }
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return null;
    const c = this.ctx = new C();
    this.master = c.createGain(); this.master.gain.value = 0; this.master.connect(c.destination);
    this.out = c.createGain(); this.out.gain.value = this.enabled ? 1 : 0; this.out.connect(this.master);
    this.rev = c.createConvolver(); this.rev.buffer = this.impulse(3.2, 2.6);
    const rg = c.createGain(); rg.gain.value = 0.45; this.rev.connect(rg).connect(this.out);
    this.ui = c.createGain(); this.ui.gain.value = this.enabled ? 0.5 : 0; this.ui.connect(c.destination);
    return c;
  }
  setEnabled(on) {
    this.enabled = on; if (!this.ctx) return;
    const t = this.ctx.currentTime; this.out.gain.setTargetAtTime(on ? 1 : 0, t, 0.3); this.ui.gain.setTargetAtTime(on ? 0.5 : 0, t, 0.1);
  }
  impulse(sec, decay) {
    const c = this.ctx, n = Math.floor(c.sampleRate * sec), b = c.createBuffer(2, n, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, decay); }
    return b;
  }
  noise(kind = 'white', sec = 4) {
    const c = this.ctx, n = Math.floor(c.sampleRate * sec), b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0);
    let last = 0;
    for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; if (kind === 'brown') { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w; }
    const s = c.createBufferSource(); s.buffer = b; s.loop = true; return s;
  }
  chain(src, ...nodes) { let a = src; for (const n of nodes) { a.connect(n); a = n; } return a; }
  filt(type, f, q = 0.7) { const n = this.ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; return n; }
  gain(v) { const g = this.ctx.createGain(); g.gain.value = v; return g; }

  /* the room: mix = {lonely, warm, sad, oppress, calm, joyful}, opts = {rain, clock} */
  start(mix, opts = {}) {
    const c = this.ensure(); if (!c) return;
    this.stop(0); this.gen = (this.gen || 0) + 1;
    const t = c.currentTime, dry = this.gain(1); dry.connect(this.out); dry.connect(this.rev); this.dry = dry;
    // room tone
    const tone = this.noise('brown', 6); this.chain(tone, this.filt('lowpass', 260), this.gain(0.09 + 0.05 * mix.oppress), this.out); tone.start(); this.nodes.push(tone);
    const air = this.noise('white', 5); this.chain(air, this.filt('bandpass', 900, 0.4), this.gain(0.006 + 0.01 * mix.calm), this.out); air.start(); this.nodes.push(air);
    // rain
    const rain = opts.rain ? 1 : mix.sad * 0.25;
    if (rain > 0.05) {
      const rn = this.noise('white', 6); const g = this.gain(0.05 * rain);
      this.chain(rn, this.filt('highpass', 700), this.filt('lowpass', 5200), g, this.out); rn.start(); this.nodes.push(rn);
      const lfo = c.createOscillator(); lfo.frequency.value = 0.13; const lg = this.gain(0.015 * rain); lfo.connect(lg).connect(g.gain); lfo.start(); this.nodes.push(lfo);
      const drip = () => { this.blip(2200 + Math.random() * 2400, 0.012, 0.03 * rain, 'bandpass', 6); this.timers.push(setTimeout(drip, 60 + Math.random() * 260)); }; drip();
    }
    // electrical hum (a fridge two rooms away, a ballast)
    if (mix.oppress > 0.12) {
      for (const [f, a] of [[50, 1], [100, 0.5], [150, 0.25]]) { const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = f; this.chain(o, this.gain(0.012 * a * mix.oppress), this.out); o.start(); this.nodes.push(o); }
    }
    // a clock
    if (opts.clock || mix.lonely > 0.35) {
      let k = 0; const tick = () => { this.blip(k++ % 2 ? 2600 : 3100, 0.006, 0.05, 'bandpass', 12, true); this.timers.push(setTimeout(tick, 1000)); }; this.timers.push(setTimeout(tick, 700));
    }
    // a low drone for warmth
    if (mix.warm > 0.2) {
      for (const f of [110, 164.8]) { const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = f; const g = this.gain(0.0); this.chain(o, g, this.filt('lowpass', 600), dry); o.start(); g.gain.setTargetAtTime(0.012 * mix.warm, t + 1, 3); this.nodes.push(o); }
    }
    // far-away notes, sparse (calm, sad, lonely)
    const sparse = mix.calm + mix.sad * 0.8 + mix.lonely * 0.5;
    if (sparse > 0.25) {
      const scale = mix.warm + mix.calm > mix.sad + mix.lonely ? [261.6, 293.7, 329.6, 392, 440, 523.3] : [220, 261.6, 293.7, 329.6, 392, 440];
      const play = () => { this.note(scale[Math.floor(Math.random() * scale.length)] * (Math.random() < 0.3 ? 0.5 : 1), 0.035 * Math.min(1, sparse)); this.timers.push(setTimeout(play, 4500 + Math.random() * 7000)); };
      this.timers.push(setTimeout(play, 2500));
    }
    // v11 · joyful: brighter notes, closer together, now and then two at once
    const joy = mix.joyful || 0;
    if (joy > 0.2) {
      const up = [392, 440, 523.3, 587.3, 659.3, 784];
      const play = () => { this.note(up[Math.floor(Math.random() * up.length)], 0.03 * Math.min(1, joy * 1.4)); if (Math.random() < 0.35) this.timers.push(setTimeout(() => this.note(up[Math.floor(Math.random() * up.length)], 0.022 * joy), 180)); this.timers.push(setTimeout(play, 1600 + Math.random() * 2600)); };
      this.timers.push(setTimeout(play, 1200));
    }
    this.master.gain.cancelScheduledValues(t); this.master.gain.setValueAtTime(this.master.gain.value, t); this.master.gain.linearRampToValueAtTime(0.9, t + 4);
  }
  blip(freq, dur, amp, type = 'bandpass', q = 4, toDry = false) {
    const c = this.ctx; if (!c) return; const t = c.currentTime;
    const s = c.createBufferSource(); const n = Math.floor(c.sampleRate * dur * 4), b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (c.sampleRate * dur));
    s.buffer = b; const g = this.gain(amp); this.chain(s, this.filt(type, freq, q), g, toDry && this.dry ? this.dry : this.out); s.start(t);
  }
  note(f, amp) {
    const c = this.ctx; if (!c || !this.dry) return; const t = c.currentTime;
    for (const [mul, a] of [[1, 1], [2, 0.18], [3, 0.06]]) {
      const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = f * mul; const g = this.gain(0);
      o.connect(g).connect(this.dry); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(amp * a, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 4.5 / mul);
      o.start(t); o.stop(t + 5);
    }
  }
  step() {
    const c = this.ctx; if (!c || !this.dry) return; const t = c.currentTime;
    this.blip(180 + Math.random() * 60, 0.03, 0.16, 'lowpass', 0.7, true);
    if (Math.random() < 0.35) {  // a floorboard
      const o = c.createOscillator(); o.type = 'triangle'; const g = this.gain(0);
      o.frequency.setValueAtTime(320 + Math.random() * 80, t); o.frequency.exponentialRampToValueAtTime(210, t + 0.25);
      this.chain(o, this.filt('bandpass', 600, 3), g, this.dry); g.gain.linearRampToValueAtTime(0.012, t + 0.04); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3); o.start(t); o.stop(t + 0.35);
    }
  }
  key() { if (!this.ctx) this.ensure(); if (!this.ctx) return; const c = this.ctx, t = c.currentTime;
    const s = c.createBufferSource(), n = Math.floor(c.sampleRate * 0.02), b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (c.sampleRate * 0.003));
    s.buffer = b; this.chain(s, this.filt('bandpass', 1800 + Math.random() * 600, 2), this.gain(0.05), this.ui); s.start(t);
  }
  fade(sec) {
    const c = this.ctx; if (!c) return; const t = c.currentTime;
    this.master.gain.cancelScheduledValues(t); this.master.gain.setValueAtTime(this.master.gain.value, t); this.master.gain.linearRampToValueAtTime(0, t + sec);
    const g = this.gen; setTimeout(() => { if (this.gen === g) this.stop(); }, sec * 1000 + 100);
  }
  stop() {
    for (const n of this.nodes) { try { n.stop(); } catch {} } this.nodes = [];
    for (const id of this.timers) clearTimeout(id); this.timers = [];
  }
}
