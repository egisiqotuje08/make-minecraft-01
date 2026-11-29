/* ============================================================================
   SKYFLIP ISLE — tiny synthesised sound engine.
   Every sound is generated with oscillators and noise buffers, so the game
   ships no audio files and makes no network requests. One master gain feeds
   the speakers; the ambient wind is a filtered noise loop that starts on the
   first click or keypress (browsers require a gesture).
   ========================================================================== */
(function () {
  'use strict';

  const engine = {
    ctx: null,
    master: null,
    noise: null,
    ambientGain: null,
    ambientOn: false,
    muted: false,
    ready: false
  };

  function ensureContext() {
    if (engine.ctx) {
      if (engine.ctx.state === 'suspended') {
        try { engine.ctx.resume(); } catch (err) { /* ignore */ }
      }
      return engine.ctx;
    }
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return null;
    try {
      const ctx = new Ctor();
      const master = ctx.createGain();
      master.gain.value = engine.muted ? 0 : 0.42;
      master.connect(ctx.destination);

      // two seconds of white noise, reused by every percussive sound
      const len = Math.floor(ctx.sampleRate * 2);
      const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      let brown = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        brown = (brown + 0.02 * white) / 1.02;
        data[i] = white * 0.7 + brown * 2.2;
      }

      engine.ctx = ctx;
      engine.master = master;
      engine.noise = buffer;
      engine.ready = true;
      return ctx;
    } catch (err) {
      return null;
    }
  }

  function now(ctx) {
    return ctx.currentTime;
  }

  function tone(freq, dur, type, gain, when, glideTo) {
    const ctx = ensureContext();
    if (!ctx) return;
    const t0 = now(ctx) + (when || 0);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    if (glideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, glideTo), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + Math.min(0.03, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(engine.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  function noiseBurst(dur, gain, cutoff, when, highpass) {
    const ctx = ensureContext();
    if (!ctx || !engine.noise) return;
    const t0 = now(ctx) + (when || 0);
    const src = ctx.createBufferSource();
    src.buffer = engine.noise;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = highpass ? 'highpass' : 'lowpass';
    filter.frequency.setValueAtTime(cutoff, t0);
    filter.frequency.exponentialRampToValueAtTime(Math.max(80, cutoff * 0.35), t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(engine.master);
    src.start(t0);
    src.stop(t0 + dur + 0.03);
  }

  function startAmbient() {
    const ctx = ensureContext();
    if (!ctx || engine.ambientOn) return;
    engine.ambientOn = true;

    const src = ctx.createBufferSource();
    src.buffer = engine.noise;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    filter.Q.value = 0.7;
    const g = ctx.createGain();
    g.gain.value = 0.035;

    // slow swell so the wind breathes
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.value = 0.09;
    lfoGain.gain.value = 0.018;
    lfo.connect(lfoGain);
    lfoGain.connect(g.gain);

    src.connect(filter);
    filter.connect(g);
    g.connect(engine.master);
    src.start();
    lfo.start();
    engine.ambientGain = g;

    // a distant, barely-there pad
    tone(110, 8, 'sine', 0.018, 0);
    tone(164.8, 8, 'sine', 0.012, 0.4);
  }

  const sounds = {
    break: function () {
      // a small random detune per hit: a run of mining never sounds looped
      const p = 0.88 + Math.random() * 0.24;
      noiseBurst(0.18, 0.22, 1800 * p, 0);
      noiseBurst(0.09, 0.12, 700 * p, 0.01);
      tone(185 * p, 0.15, 'square', 0.075, 0, 82 * p);
      tone(92 * p, 0.2, 'sine', 0.09, 0, 58 * p);
    },
    place: function () {
      const p = 0.94 + Math.random() * 0.12;
      tone(250 * p, 0.09, 'triangle', 0.16, 0, 150 * p);
      tone(124 * p, 0.08, 'sine', 0.07, 0.01, 96 * p);
      noiseBurst(0.06, 0.1, 2600 * p, 0, true);
    },
    // ten seconds before the rim gives way: two short, dry pips
    tick: function () {
      tone(1180, 0.06, 'square', 0.045, 0);
      tone(590, 0.1, 'sine', 0.06, 0.02);
    },
    jump: function () {
      tone(380, 0.1, 'sine', 0.07, 0, 620);
    },
    flip: function () {
      tone(180, 0.55, 'sine', 0.16, 0, 900);
      tone(360, 0.5, 'triangle', 0.07, 0.03, 1400);
      noiseBurst(0.42, 0.14, 3200, 0.02, true);
    },
    shard: function () {
      tone(880, 0.5, 'sine', 0.15, 0);
      tone(1320, 0.45, 'sine', 0.09, 0.07);
      tone(1760, 0.55, 'sine', 0.06, 0.14);
      tone(2640, 0.4, 'sine', 0.03, 0.2);
    },
    collapse: function () {
      noiseBurst(1.1, 0.2, 220, 0);
      tone(72, 0.8, 'sine', 0.12, 0, 46);
    },
    win: function () {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach(function (f, i) {
        tone(f, 1.1, 'triangle', 0.13, i * 0.13);
        tone(f * 2, 0.8, 'sine', 0.04, i * 0.13);
      });
      tone(261.6, 1.6, 'sine', 0.07, 0.4);
      tone(392, 1.4, 'sine', 0.05, 0.5);
    },
    fail: function () {
      tone(300, 1.0, 'sawtooth', 0.11, 0, 70);
      tone(150, 1.0, 'sine', 0.1, 0, 50);
      noiseBurst(0.9, 0.12, 900, 0);
    },
    ui: function () {
      tone(660, 0.05, 'sine', 0.05, 0);
    }
  };

  function play(name) {
    if (engine.muted) return;
    const fn = sounds[name];
    if (fn) fn();
  }

  function setMuted(muted) {
    engine.muted = !!muted;
    if (engine.master) {
      engine.master.gain.setTargetAtTime(engine.muted ? 0 : 0.42, engine.ctx.currentTime, 0.05);
    }
  }

  window.SkyflipAudio = {
    init: function () {
      ensureContext();
      startAmbient();
    },
    play: play,
    setMuted: setMuted,
    toggleMute: function () {
      setMuted(!engine.muted);
      return engine.muted;
    },
    get muted() { return engine.muted; }
  };
})();
