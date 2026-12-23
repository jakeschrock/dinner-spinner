/* Soft spin sounds to choose from. All made in code with Web Audio: no sound files, nothing to download.
 *
 * Each sound has:
 *   start(c, out, t, dur)  optional: a sound that runs for the whole spin; returns a function (t) that fades it out
 *   tick(c, out, t, p, i)  one light passing. p = how far through the spin (0 to 1), i = which tick
 *   land(c, out, t)        the knob stops on a dinner
 * c is the audio context, out is where to connect, t is when to play.
 *
 * What keeps them soft: low volume, notes that fade in instead of snapping on, no high or buzzy
 * tones, and mostly far fewer sounds than one per light.
 */
const QUIET = 0.0001;

// One note. It can slide from f to f2. a = fade-in time, d = fade-out time.
function tone(c, out, t, { f, f2, type = 'sine', g = 0.05, a = 0.01, d = 0.1 }) {
  const o = c.createOscillator();
  const v = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + a + d * 0.5);
  v.gain.setValueAtTime(QUIET, t);
  v.gain.exponentialRampToValueAtTime(g, t + a);
  v.gain.exponentialRampToValueAtTime(QUIET, t + a + d);
  o.connect(v).connect(out);
  o.start(t);
  o.stop(t + a + d + 0.02);
}

// Two seconds of noise, made once per audio context.
const noiseCache = new WeakMap();
function noiseBuffer(c) {
  if (!noiseCache.has(c)) {
    const b = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const x = b.getChannelData(0);
    for (let k = 0; k < x.length; k++) x[k] = Math.random() * 2 - 1;
    noiseCache.set(c, b);
  }
  return noiseCache.get(c);
}

// A muffled tap: a very short bit of noise with the sharp part filtered off.
function tap(c, out, t, { f, g, d = 0.03 }) {
  const s = c.createBufferSource();
  const w = c.createBiquadFilter();
  const v = c.createGain();
  s.buffer = noiseBuffer(c);
  w.type = 'lowpass';
  w.frequency.value = f;
  v.gain.setValueAtTime(QUIET, t);
  v.gain.exponentialRampToValueAtTime(g, t + 0.004);
  v.gain.exponentialRampToValueAtTime(QUIET, t + 0.004 + d);
  s.connect(w).connect(v).connect(out);
  s.start(t, Math.random() * 1.8);
  s.stop(t + d + 0.02);
}

// Fades a running sound out gently, then stops it.
function fader(c, out, sources) {
  const v = c.createGain();
  v.connect(out);
  return [v, (t) => {
    v.gain.setTargetAtTime(0, t, 0.14);
    sources.forEach((s) => s.stop(t + 1));
  }];
}

const note = (n) => 440 * Math.pow(2, (n - 69) / 12); // piano key number to pitch

// The chime's one soft note, at the end of a spin.
function chime(c, out, t) {
  tone(c, out, t, { f: note(72), g: 0.07, a: 0.02, d: 1.3 });
  tone(c, out, t, { f: note(79), g: 0.02, a: 0.03, d: 0.9 });
}

const SOUNDS = [
  {
    id: 'classic', name: 'Beep', now: true, about: 'What the app does today',
    tick(c, out, t) { tone(c, out, t, { f: 1400, type: 'triangle', g: 0.08, a: 0.0005, d: 0.035 }); },
    land(c, out, t) {
      [880, 1320].forEach((f, k) => tone(c, out, t + k * 0.09, { f, g: 0.15, a: 0.01, d: 0.49 }));
    },
  },
  {
    id: 'chime', name: 'Just a chime', about: 'Silent spin, one soft note at the end',
    tick() {},
    land: chime,
  },
  {
    id: 'felt', name: 'Felt', about: 'Muffled little taps, then a low, warm note',
    tick(c, out, t) { tap(c, out, t, { f: 650, g: 0.11 }); },
    land(c, out, t) {
      tone(c, out, t, { f: note(64), g: 0.075, a: 0.025, d: 0.9 });
      tone(c, out, t, { f: note(71), g: 0.025, a: 0.035, d: 0.7 });
    },
  },
  {
    id: 'breeze', name: 'Breeze', about: 'A hush of air that slows down, then a soft note',
    start(c, out, t, dur) {
      const s = c.createBufferSource();
      const w = c.createBiquadFilter();
      const shape = c.createGain();
      const [end, stop] = fader(c, out, [s]);
      s.buffer = noiseBuffer(c);
      s.loop = true;
      w.type = 'lowpass';
      w.frequency.setValueAtTime(500, t);
      w.frequency.linearRampToValueAtTime(1100, t + 0.5);
      w.frequency.linearRampToValueAtTime(380, t + dur);
      shape.gain.setValueAtTime(0, t);
      shape.gain.linearRampToValueAtTime(0.09, t + 0.5);
      shape.gain.linearRampToValueAtTime(0.05, t + dur);
      s.connect(w).connect(shape).connect(end);
      s.start(t);
      return stop;
    },
    tick() {},
    land(c, out, t) { tone(c, out, t + 0.05, { f: note(69), g: 0.06, a: 0.05, d: 1.1 }); },
  },
  {
    id: 'drops', name: 'Water drops', about: 'A few quiet drops, then one last one',
    tick(c, out, t, p, i) {
      if (i % 5 !== 1 || p > 0.92) return;
      const f = [430, 520, 390, 480][Math.floor(i / 5) % 4];
      tone(c, out, t, { f, f2: f * 1.45, g: 0.045, a: 0.008, d: 0.09 });
    },
    land(c, out, t) {
      tone(c, out, t, { f: 400, f2: 640, g: 0.065, a: 0.01, d: 0.15 });
      tone(c, out, t + 0.13, { f: 640, g: 0.02, a: 0.02, d: 0.6 });
    },
  },
  {
    id: 'lullaby', name: 'Lullaby', about: 'A slow, sleepy handful of notes',
    tick(c, out, t, p, i) {
      if (i % 6 !== 1 || p > 0.92) return;
      const n = [67, 72, 71, 67, 69, 67, 64, 62][Math.floor(i / 6) % 8];
      tone(c, out, t, { f: note(n), g: 0.045, a: 0.015, d: 0.5 });
    },
    land(c, out, t) {
      tone(c, out, t, { f: note(60), g: 0.05, a: 0.03, d: 1.2 });
      tone(c, out, t + 0.12, { f: note(67), g: 0.045, a: 0.03, d: 1.2 });
    },
  },
  {
    id: 'glow', name: 'Glow', about: 'A warm hum that settles into a chord',
    start(c, out, t, dur) {
      const notes = [57, 64].map((n) => {
        const o = c.createOscillator();
        o.frequency.value = note(n);
        return o;
      });
      const shape = c.createGain();
      const [end, stop] = fader(c, out, notes);
      shape.gain.setValueAtTime(0, t);
      shape.gain.linearRampToValueAtTime(0.028, t + 0.9);
      shape.connect(end);
      notes.forEach((o) => { o.connect(shape); o.start(t); });
      return stop;
    },
    tick() {},
    land(c, out, t) {
      [60, 64, 67].forEach((n) => tone(c, out, t, { f: note(n), g: 0.035, a: 0.12, d: 1.3 }));
    },
  },
  {
    id: 'chimelong', name: 'Chime, one long note', about: 'Rings once and slowly fades as it spins, then chimes',
    start(c, out, t, dur) {
      const o = c.createOscillator();
      const shape = c.createGain();
      const [end, stop] = fader(c, out, [o]);
      o.frequency.value = note(72);
      shape.gain.setValueAtTime(QUIET, t);
      shape.gain.exponentialRampToValueAtTime(0.05, t + 0.04);
      shape.gain.exponentialRampToValueAtTime(0.012, t + dur);
      o.connect(shape).connect(end);
      o.start(t);
      return stop;
    },
    tick() {},
    land: chime,
  },
  {
    id: 'chimerepeat', name: 'Chime, one note repeating', about: 'The same quiet note as it turns, then chimes at the end',
    tick(c, out, t, p, i) {
      if (i % 6 !== 1 || p > 0.92) return;
      tone(c, out, t, { f: note(72), g: 0.035, a: 0.015, d: 0.45 });
    },
    land: chime,
  },
];
