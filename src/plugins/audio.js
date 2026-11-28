// src/plugins/audio.js — a tiny synth for the feel of the place. WebAudio
// oscillators, no assets. Respects a volume setting; wakes on first gesture.

let ac = null; // module-scope so teardown can close it (CR N1; the ui.js lesson)

export const audioPlugin = {
  id: 'audio',
  version: '1.0.0',
  requires: ['settings'],
  setup(ctx) {
    const S = ctx.deps.settings;
    ctx.addSetting({ id: 'audio.volume', label: 'Volume', type: 'range', min: 0, max: 1, step: 0.05, default: 0.4, tab: 'sound' });

    let unlocked = false;
    ctx.listen(globalThis, 'pointerdown', () => { unlocked = true; }, { once: true, capture: true });
    const ensure = () => {
      if (!unlocked) return null; // autoplay policies: wait for a gesture
      if (!ac || ac.state === 'closed') { try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch { return null; } }
      if (ac.state === 'suspended') ac.resume();
      return ac;
    };

    const tone = (freq, dur, { type = 'sine', gain = 0.1, slide = 0 } = {}) => {
      const vol = S.get('audio.volume') ?? 0.4;
      if (!vol || !ensure()) return;
      const t = ac.currentTime;
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = type;
      o.frequency.setValueAtTime(freq, t);
      if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
      g.gain.setValueAtTime(gain * vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(ac.destination);
      o.start(t); o.stop(t + dur + 0.02);
    };

    // Rate limiting (perf r5): at population the birth/death/attack events fire
    // per-tick — dozens of oscillator+gain pairs per frame is main-thread churn
    // AND audio-thread scheduling, felt as fps dips exactly when the world is
    // loudest. Global token bucket + per-event cooldowns; the feel survives.
    const lastOf = {};
    let lastAny = 0;
    const gated = (key, minMs) => {
      const now = performance.now();
      if (now - lastAny < 40) return false; // ≤25 tones/s global
      if (now - (lastOf[key] ?? -1e9) < minMs) return false;
      lastAny = now; lastOf[key] = now;
      return true;
    };

    let lastEat = 0;
    ctx.on('fa:born', () => { if (gated('born', 180)) tone(660, 0.12, { type: 'triangle', gain: 0.06, slide: 220 }); });
    // r128 the death sounds retired entirely (the user's verdict, twice):
    // no thud, no panic-scream — the deaths are silent; the cataclysm's own
    // cinema (the booms, the hums, the sirens) carries the drama
    ctx.on('fa:attack', () => { if (gated('attack', 90)) tone(320, 0.05, { type: 'square', gain: 0.03 }); });
    ctx.on('flora:bites', () => {
      if (!gated('eat', 120)) return;
      tone(880, 0.04, { type: 'sine', gain: 0.02 });
    });
    ctx.on('eco:species', () => { if (!gated('eco', 1000)) return; tone(520, 0.1, { type: 'triangle', gain: 0.05 }); setTimeout(() => tone(780, 0.16, { type: 'triangle', gain: 0.05 }), 90); });

    // -- r56 the cataclysm soundboard: filtered-noise cinema, not just tones --
    let noiseBuf = null;
    const noise = () => {
      if (!ensure()) return null;
      if (!noiseBuf) {
        noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
        const d = noiseBuf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      return noiseBuf;
    };
    /** Filtered-noise burst with a frequency sweep — the boom/whoosh workhorse. */
    const sweep = (dur, { f0 = 800, f1 = 100, q = 0.8, gain = 0.3, type = 'lowpass', delay = 0 } = {}) => {
      const buf = noise();
      if (!buf) return;
      const vol = S.get('audio.volume') ?? 0.4;
      const t = ac.currentTime + delay;
      const src = ac.createBufferSource(); src.buffer = buf; src.loop = true;
      const fl = ac.createBiquadFilter(); fl.type = type; fl.Q.value = q;
      fl.frequency.setValueAtTime(f0, t);
      fl.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
      const gn = ac.createGain();
      gn.gain.setValueAtTime(0.0001, t);
      gn.gain.exponentialRampToValueAtTime(gain * vol, t + Math.min(0.12, dur * 0.2));
      gn.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(fl).connect(gn).connect(ac.destination);
      src.start(t); src.stop(t + dur + 0.05);
    };
    const boom = (delay = 0) => { // the sub + the body — a detonation needs BOTH
      tone(58, 1.6, { type: 'sine', gain: 0.22, slide: -26 });
      sweep(2.4, { f0: 900, f1: 90, gain: 0.4, delay });
      sweep(0.35, { f0: 2600, f1: 500, gain: 0.12, type: 'bandpass', q: 1.2, delay }); // the crack
    };
    ctx.on('sfx:nuke-arm', () => { // the 10s fuse: a rising whine, quiet, patient
      if (!ensure()) return;
      const vol = S.get('audio.volume') ?? 0.4;
      const t = ac.currentTime, dur = 9.4;
      const o = ac.createOscillator(), gn = ac.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(140, t);
      o.frequency.exponentialRampToValueAtTime(640, t + dur);
      const trem = ac.createOscillator(), tg = ac.createGain();
      trem.frequency.value = 7; tg.gain.value = 0.012;
      trem.connect(tg).connect(gn.gain);
      gn.gain.setValueAtTime(0.0001, t);
      gn.gain.linearRampToValueAtTime(0.05 * vol, t + 1.2);
      gn.gain.linearRampToValueAtTime(0.075 * vol, t + dur);
      o.connect(gn).connect(ac.destination);
      o.start(t); o.stop(t + dur + 0.1); trem.start(t); trem.stop(t + dur + 0.1);
    });
    ctx.on('sfx:nuke-arm-hot', () => sweep(1.4, { f0: 1800, f1: 5200, gain: 0.06, type: 'highpass' })); // the last-1.5s hiss
    ctx.on('sfx:meteor-fall', () => { // r60: the descent — a falling siren
      sweep(1.6, { f0: 1400, f1: 320, gain: 0.1, type: 'bandpass', q: 2.2 });
      tone(340, 1.4, { type: 'sawtooth', gain: 0.04, slide: -180 });
    });
    ctx.on('sfx:nuke-boom', () => boom());
    ctx.on('sfx:nuke-after', () => sweep(3.2, { f0: 240, f1: 60, gain: 0.16 })); // the rumble tail
    ctx.on('sfx:hole-wake', () => { tone(52, 2.2, { type: 'triangle', gain: 0.12, slide: 12 }); sweep(1.6, { f0: 300, f1: 1100, gain: 0.05, type: 'bandpass', q: 3 }); });
    ctx.on('sfx:hole-hum', ({ intensity = 0.5 } = {}) => { // the feeding pulse — deeper as it grows
      if (!gated('holeHum', 700)) return;
      tone(66, 0.5, { type: 'triangle', gain: 0.05 + 0.07 * intensity, slide: -14 });
      tone(1320, 0.07, { type: 'sine', gain: 0.015 + 0.02 * intensity }); // the shimmer partial
    });
    ctx.on('sfx:hole-collapse', () => { // the inverse siren, then the pop
      sweep(0.8, { f0: 180, f1: 950, gain: 0.12, type: 'bandpass', q: 2 });
      boom(0.8);
    });

    // -- r128 the panic scream retired with the rest of the death-sounds
    // (the user's verdict: the weeee stays unheard) — the cataclysm's cinema
    // is the booms, the sirens and the hums; the creatures die in silence.

    ctx.log('info', 'audio ready', 'audio');
  },
  teardown() { try { ac?.close?.(); } catch { /* already gone */ } }, // CR N1
};
