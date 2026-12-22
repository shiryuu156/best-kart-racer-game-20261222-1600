// Sound, synthesised with WebAudio: no audio files, nothing fetched. An engine
// hum that follows the player's speed, and short blips for the countdown, a
// pickup, a boost, a spin and the finish. Created on the first user gesture;
// silent until then, and M toggles it.

export function createAudio() {
  let ctx = null;
  let engine = null;
  let engineGain = null;
  let muted = false;

  function ensure() {
    if (ctx) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      engine = ctx.createOscillator();
      engine.type = 'sawtooth';
      engine.frequency.value = 60;
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 420;
      engine.connect(filter);
      filter.connect(engineGain);
      engineGain.connect(ctx.destination);
      engine.start();
      return true;
    } catch {
      return false;
    }
  }

  function blip(freq, seconds, type, volume, slideTo) {
    if (!ctx || muted) return;
    try {
      const osc = ctx.createOscillator();
      osc.type = type || 'square';
      osc.frequency.setValueAtTime(freq, ctx.currentTime);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, ctx.currentTime + seconds);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(volume || 0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + seconds);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + seconds + 0.02);
    } catch {
      // Sound is garnish: never let it break the game.
    }
  }

  return {
    /** Call from a user gesture (start, key press) so the context may run. */
    unlock() {
      if (ensure() && ctx.state === 'suspended') ctx.resume().catch(() => {});
    },
    toggleMute() {
      muted = !muted;
      if (engineGain) engineGain.gain.value = 0;
      return muted;
    },
    /** The engine follows the player's speed; 0 silences it (title, pause). */
    engine(speed, top) {
      if (!ctx || muted || !engineGain) return;
      const ratio = Math.max(0, Math.min(1, speed / top));
      engine.frequency.setTargetAtTime(55 + ratio * 165, ctx.currentTime, 0.06);
      engineGain.gain.setTargetAtTime(0.015 + ratio * 0.03, ctx.currentTime, 0.08);
    },
    count(final) {
      blip(final ? 880 : 440, 0.12, 'square', 0.07);
    },
    go() {
      blip(660, 0.3, 'square', 0.09, 1320);
    },
    pickup() {
      blip(920, 0.09, 'sine', 0.09, 1400);
    },
    boost() {
      blip(300, 0.35, 'sawtooth', 0.06, 900);
    },
    spin() {
      blip(500, 0.4, 'sawtooth', 0.08, 120);
    },
    lap() {
      blip(700, 0.1, 'sine', 0.08);
      setTimeout(() => blip(1050, 0.14, 'sine', 0.08), 110);
    },
    finish() {
      [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => blip(f, 0.22, 'triangle', 0.09), i * 130));
    },
  };
}
