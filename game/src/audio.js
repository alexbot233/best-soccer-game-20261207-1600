// Tiny WebAudio synth for Sepak Tangkis League.
// No external assets: whistles, kicks, crowd noise, and goal jingle are synthesized.

export function createAudio() {
  let ctx = null;
  let master = null;
  let crowdGain = null;
  let crowdSource = null;
  let enabled = true;
  let unlocked = false;
  let crowdLevel = 0.18;

  // Browsers only allow audio after a gesture. Everything stays silent (and no
  // AudioContext is created) until unlock() is called from the first click/key.
  function unlock() {
    unlocked = true;
    ensure();
    resume();
  }

  function ensure() {
    if (!unlocked) return null;
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.7;
    master.connect(ctx.destination);
    crowdGain = ctx.createGain();
    crowdGain.gain.value = 0.0;
    crowdGain.connect(master);
    startCrowd();
    return ctx;
  }

  function resume() {
    if (!unlocked) return;
    const c = ensure();
    if (c && c.state === 'suspended') c.resume().catch(() => {});
  }

  function now() {
    return ctx ? ctx.currentTime : 0;
  }

  function startCrowd() {
    if (!ctx) return;
    // Brownish noise via filtered random buffer loop
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + (0.02 * white)) / 1.02;
      data[i] = last * 3.5;
    }
    crowdSource = ctx.createBufferSource();
    crowdSource.buffer = buf;
    crowdSource.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    const filter2 = ctx.createBiquadFilter();
    filter2.type = 'highpass';
    filter2.frequency.value = 120;
    crowdSource.connect(filter);
    filter.connect(filter2);
    filter2.connect(crowdGain);
    crowdSource.start();
  }

  function setCrowd(level, roarNow = false) {
    crowdLevel = level;
    if (!ctx || !crowdGain) return;
    const t = now();
    const target = roarNow ? Math.min(1.0, level * 3.5) : level;
    crowdGain.gain.cancelScheduledValues(t);
    crowdGain.gain.setTargetAtTime(target, t, roarNow ? 0.08 : 0.4);
  }

  // A full-throated kampung roar that swells instantly and settles over ~2s.
  function roar() {
    if (!ctx || !crowdGain) return;
    const t = now();
    crowdGain.gain.cancelScheduledValues(t);
    crowdGain.gain.setTargetAtTime(1.0, t, 0.06);
    crowdGain.gain.setTargetAtTime(Math.max(0.16, crowdLevel), t + 2.0, 0.45);
  }

  function beep({ freq = 440, freq2 = null, dur = 0.1, type = 'sine', vol = 0.2, attack = 0.01, release = 0.05, sweep = 0 }) {
    if (!ctx || !master) return;
    const t = now();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (freq2) osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq2), t + dur);
    if (sweep) osc.frequency.linearRampToValueAtTime(Math.max(40, freq + sweep), t + dur);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(vol, t + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain);
    gain.connect(master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  function noiseBurst({ dur = 0.12, vol = 0.15, high = 2000, low = 200 }) {
    if (!ctx || !master) return;
    const t = now();
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = low;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = high;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(hp); hp.connect(lp); lp.connect(gain); gain.connect(master);
    src.start(t);
    src.stop(t + dur + 0.01);
  }

  function whistle(times = 1) {
    ensure(); resume();
    if (!ctx) return;
    const t = now();
    for (let i = 0; i < times; i++) {
      const offset = i * 0.22;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(2800, t + offset);
      osc.frequency.linearRampToValueAtTime(3200, t + offset + 0.08);
      osc.frequency.linearRampToValueAtTime(2600, t + offset + 0.15);
      gain.gain.setValueAtTime(0.0001, t + offset);
      gain.gain.exponentialRampToValueAtTime(0.18, t + offset + 0.01);
      gain.gain.setValueAtTime(0.18, t + offset + 0.12);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + offset + 0.18);
      osc.connect(gain); gain.connect(master);
      osc.start(t + offset);
      osc.stop(t + offset + 0.2);
    }
  }

  function kick(power = 0.5) {
    ensure(); resume();
    noiseBurst({ dur: 0.08, vol: 0.12 + power * 0.15, high: 1800, low: 120 });
    beep({ freq: 120, freq2: 60, dur: 0.09, type: 'sine', vol: 0.18 + power * 0.2 });
  }

  function goal() {
    ensure(); resume();
    whistle(2);
    roar();
    // simple jingle
    if (!ctx) return;
    const notes = [523, 659, 784, 1047];
    notes.forEach((f, i) => {
      setTimeout(() => beep({ freq: f, dur: 0.18, type: 'square', vol: 0.08, attack: 0.01 }), 120 + i * 120);
    });
  }

  function bounce() {
    ensure(); resume();
    beep({ freq: 220, freq2: 140, dur: 0.05, type: 'sine', vol: 0.06 });
  }

  function post() {
    ensure(); resume();
    beep({ freq: 900, freq2: 300, dur: 0.18, type: 'square', vol: 0.08 });
    noiseBurst({ dur: 0.1, vol: 0.1, high: 3000, low: 400 });
  }

  function tick() {
    ensure(); resume();
    beep({ freq: 1200, dur: 0.03, type: 'square', vol: 0.03 });
  }

  return {
    ensure,
    resume,
    unlock,
    whistle,
    kick,
    goal,
    bounce,
    post,
    tick,
    setCrowd,
    roar,
    getCtx: () => ctx,
  };
}
