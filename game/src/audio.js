// Pure Web Audio API procedural sound engine for thrust, harmonic radar, echoes, and discoveries.
// Never loads external files and fails silently if Web Audio is unavailable or muted.

export function createSpaceAudioEngine() {
  let ctx = null;
  let muted = false;
  let thrustGain = null;
  let thrustOsc = null;

  function ensureContext() {
    if (muted || typeof window === 'undefined') return null;
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return null;
    if (!ctx) {
      try {
        ctx = new AudioCtor();
      } catch {
        return null;
      }
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function playTone(freqStart, freqEnd, duration, type = 'sine', peakGain = 0.08, delay = 0) {
    const audio = ensureContext();
    if (!audio) return;
    try {
      const now = audio.currentTime + delay;
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freqStart, now);
      if (freqEnd !== freqStart) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(24, freqEnd), now + duration);
      }
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(peakGain, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain);
      gain.connect(audio.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    } catch {
      // Ignore audio errors in restricted contexts.
    }
  }

  function updateThrustAudio(isThrusting, isBoosting) {
    if (muted || !ctx || ctx.state !== 'running') {
      if (thrustGain && ctx) {
        thrustGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.05);
      }
      return;
    }
    try {
      if (!thrustOsc) {
        thrustOsc = ctx.createOscillator();
        const filter = ctx.createBiquadFilter();
        thrustGain = ctx.createGain();
        thrustOsc.type = 'sawtooth';
        thrustOsc.frequency.value = 54;
        filter.type = 'lowpass';
        filter.frequency.value = 180;
        thrustGain.gain.value = 0.0001;
        thrustOsc.connect(filter);
        filter.connect(thrustGain);
        thrustGain.connect(ctx.destination);
        thrustOsc.start();
      }
      const targetGain = isThrusting ? (isBoosting ? 0.045 : 0.026) : 0.0001;
      const targetFreq = isBoosting ? 74 : 52;
      thrustOsc.frequency.setTargetAtTime(targetFreq, ctx.currentTime, 0.06);
      thrustGain.gain.setTargetAtTime(targetGain, ctx.currentTime, 0.05);
    } catch {
      // Ignore audio errors.
    }
  }

  return {
    unlock() {
      ensureContext();
    },
    isMuted() {
      return muted;
    },
    toggleMute() {
      muted = !muted;
      if (muted && thrustGain && ctx) {
        thrustGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.02);
      }
      return muted;
    },
    setThrust(active, boost) {
      updateThrustAudio(active, boost);
    },
    playScanPulse() {
      playTone(220, 760, 0.34, 'triangle', 0.09, 0);
      playTone(440, 290, 0.25, 'sine', 0.04, 0.08);
    },
    playEchoPing(ringBand = 1) {
      const base = ringBand === 1 ? 620 : ringBand === 2 ? 780 : 940;
      playTone(base, base * 1.12, 0.24, 'sine', 0.06, 0);
    },
    playDiscoveryChord() {
      playTone(392, 392, 0.32, 'triangle', 0.07, 0);
      playTone(493.88, 493.88, 0.36, 'triangle', 0.065, 0.07);
      playTone(587.33, 587.33, 0.42, 'sine', 0.065, 0.14);
      playTone(783.99, 783.99, 0.55, 'sine', 0.07, 0.22);
    },
    playStationChime() {
      playTone(329.63, 329.63, 0.25, 'sine', 0.06, 0);
      playTone(440, 440, 0.32, 'sine', 0.06, 0.09);
    },
    playUpgradePing() {
      playTone(523.25, 659.25, 0.22, 'triangle', 0.065, 0);
      playTone(783.99, 1046.5, 0.28, 'sine', 0.06, 0.08);
    },
  };
}
