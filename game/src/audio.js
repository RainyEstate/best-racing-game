// Ember Circuit — synthesised sound.
// No audio files: every sound is built with WebAudio oscillators and filtered
// noise, so the game loads nothing over the network. The context is created
// on the first user gesture; every call is safe before that.

export function createAudio() {
  let ctx = null;
  let master = null;
  let engineOsc = null;
  let engineOsc2 = null;
  let engineGain = null;
  let skidSrc = null;
  let skidGain = null;
  let muted = false;

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      return true;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.5;
      master.connect(ctx.destination);
      // Engine: two detuned saws through a low-pass filter.
      engineOsc = ctx.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc.frequency.value = 52;
      engineOsc2 = ctx.createOscillator();
      engineOsc2.type = 'square';
      engineOsc2.frequency.value = 104;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 620;
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      engineOsc.connect(filter);
      engineOsc2.connect(filter);
      filter.connect(engineGain);
      engineGain.connect(master);
      engineOsc.start();
      engineOsc2.start();
      // Skid: looped noise through a band-pass.
      const len = ctx.sampleRate;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      skidSrc = ctx.createBufferSource();
      skidSrc.buffer = buf;
      skidSrc.loop = true;
      const band = ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = 900;
      band.Q.value = 1.2;
      skidGain = ctx.createGain();
      skidGain.gain.value = 0;
      skidSrc.connect(band);
      band.connect(skidGain);
      skidGain.connect(master);
      skidSrc.start();
      return true;
    } catch (e) {
      ctx = null;
      return false;
    }
  }

  function tone(freq, dur, type = 'sine', vol = 0.2, when = 0) {
    if (!ctx || !master) return;
    const t0 = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(g);
    g.connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  return {
    /** Create (or resume) the context. Call from a user gesture. */
    unlock() {
      ensure();
    },
    /** Engine hum follows speed; `norm` is 0..1, `drifting` adds a rasp. */
    setEngine(norm, drifting) {
      if (!ctx || !engineOsc) return;
      const t = ctx.currentTime;
      engineOsc.frequency.setTargetAtTime(52 + norm * 165, t, 0.06);
      engineOsc2.frequency.setTargetAtTime(104 + norm * 330, t, 0.06);
      engineGain.gain.setTargetAtTime(drifting ? 0.075 : 0.045 + norm * 0.035, t, 0.08);
    },
    /** Skid noise on or off. */
    setSkid(on) {
      if (!ctx || !skidGain) return;
      skidGain.gain.setTargetAtTime(on ? 0.06 : 0, ctx.currentTime, 0.05);
    },
    /** Short countdown / UI beep. */
    beep(freq = 660, dur = 0.12) {
      if (!ensure()) return;
      tone(freq, dur, 'sine', 0.22);
    },
    /** The GO beep: higher and longer. */
    goBeep() {
      if (!ensure()) return;
      tone(990, 0.28, 'sine', 0.26);
    },
    /** A low thud for wall scrapes and bumps. */
    thud() {
      if (!ensure()) return;
      tone(82, 0.16, 'sine', 0.3);
      tone(55, 0.2, 'triangle', 0.2, 0.01);
    },
    /** Two-note chime when the player completes a lap. */
    lapBeep() {
      if (!ensure()) return;
      tone(880, 0.1, 'triangle', 0.2);
      tone(1174.66, 0.16, 'triangle', 0.2, 0.09);
    },
    /** Finish fanfare: a rising four-note arpeggio. */
    fanfare() {
      if (!ensure()) return;
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((f, i) => tone(f, 0.22, 'triangle', 0.22, i * 0.11));
    },
    /** Silence everything, keeping the context alive. */
    setMuted(m) {
      muted = m;
      if (master && ctx) master.gain.setTargetAtTime(m ? 0 : 0.5, ctx.currentTime, 0.02);
    },
    isMuted() {
      return muted;
    },
    toggleMute() {
      this.setMuted(!muted);
      return muted;
    },
  };
}
