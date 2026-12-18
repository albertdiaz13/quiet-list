// Sound cues, synthesized in the browser. No audio files, nothing downloaded.
//
// Rules this module keeps:
//  - No audio engine exists until the person has touched or typed (browsers require that anyway),
//    so nothing can play on page load.
//  - A cue plays only when app code asks for it, and app code asks only from the person's own
//    actions, never for changes arriving from another device.
//  - Off means off: no engine is created or kept running.
//  - iPhone's silent switch and the device volume still apply; this cannot override them.
//
// Every cue is written once, as a small score of struck notes, plain tones and breaths of air. A sound
// pack is the instrument that plays the score, so choosing another pack changes the character of the
// whole app without changing when anything sounds. Classic is the original voice, note for note.

const NOTE = name => 440 * 2 ** (name / 12);          // semitones from A4
const PENTATONIC = [3, 5, 7, 10, 12, 15, 17, 19, 22, 24];   // C major pentatonic, from C5
const CLIMB = [0, 2, 4, 7, 9, 12, 14, 16];                  // how far each step of a completion run is raised
const SWEEP_RUN = [7, 12, 19, 24, 26, 31];                  // open fifths, then on up: sweeping more tasks plays more of it
const IDLE = 30_000;                                        // the engine sleeps this long after the last cue
const CUT = 0.09;                                           // seconds a cue cut short by the next on its line takes to fade

export const SOUND_PACKS = [['classic', 'Classic'], ['glass', 'Glass'], ['wood', 'Wood'], ['arcade', 'Arcade'], ['hush', 'Hush']];

// The score. `v` is the pack's voice: v.chime strikes a run of notes (semitones from A4), v.tone is one
// plain voice that may glide, v.air is a breath of filtered noise. A chime may ask for its notes to be
// held (`hold`, in seconds) before they die away; each pack holds a note in its own way.
const score = v => ({
  tick: () => v.tone({ from: 1500, to: 1100, length: 0.03, level: 0.07 }),
  add: () => v.chime([7, 12], { gap: 0.055, length: 0.14 }),
  // Finishing tasks in quick succession climbs a scale: each step starts a note higher and a touch
  // softer, so a long run stays gentle. At the top it holds and adds a small sparkle instead of climbing on.
  done: ({ step = 0 } = {}) => {
    const rung = Math.min(step, CLIMB.length - 1), lift = CLIMB[rung];
    v.chime([3, 7, 10, 15].map(n => n + lift), { gap: 0.05, length: 0.24, level: 0.16 * (1 - rung * 0.045) });
    if (step >= CLIMB.length - 1) v.air({ at: 0.12, length: 0.3, from: 4000, to: 8000, level: 0.018 });
  },
  undone: () => v.chime([10, 5], { gap: 0.07, length: 0.16, level: 0.12 }),
  delete: () => { v.tone({ from: 440, to: 130, length: 0.2, level: 0.18, shape: 'triangle' }); v.air({ length: 0.16, from: 1800, to: 500, level: 0.04 }); },
  undo: () => { v.tone({ from: 180, to: 520, length: 0.18, level: 0.16, shape: 'triangle' }); v.tone({ at: 0.12, from: NOTE(12), length: 0.16, level: 0.1 }); },
  // lift, drop and nope are low, lower than a phone's small speaker carries well. Each has a quiet partial two
  // octaves up on the same envelope, so its shape is still heard where its body is not.
  lift: () => { v.tone({ from: 260, to: 390, length: 0.07, level: 0.14, shape: 'triangle' }); v.tone({ from: 1040, to: 1560, length: 0.07, level: 0.035 }); },
  drop: () => { v.tone({ from: 300, to: 170, length: 0.09, level: 0.2, shape: 'triangle' }); v.tone({ from: 1200, to: 680, length: 0.09, level: 0.05 }); v.tone({ at: 0.01, from: 900, to: 600, length: 0.04, level: 0.05 }); },
  // Each list has its own note, so moving between lists plays a little scale.
  nav: ({ index = 0, direction = 1 } = {}) => {
    // (paging is travel, so it sits a rung under adding a task)
    v.air({ length: 0.16, from: direction > 0 ? 700 : 2400, to: direction > 0 ? 2400 : 700, level: 0.035 });
    v.chime([PENTATONIC[index % PENTATONIC.length]], { at: 0.05, length: 0.26, level: 0.085 });
  },
  open: () => v.chime([5, 12], { gap: 0.04, length: 0.12, level: 0.1 }),
  back: () => v.chime([12, 5], { gap: 0.04, length: 0.12, level: 0.1 }),
  pop: () => v.tone({ from: 520, to: 780, length: 0.06, level: 0.12 }),
  close: () => v.tone({ from: 700, to: 460, length: 0.06, level: 0.1 }),
  nope: () => {
    v.tone({ from: 150, length: 0.07, level: 0.2, shape: 'triangle' }); v.tone({ at: 0.1, from: 130, length: 0.09, level: 0.2, shape: 'triangle' });
    v.tone({ from: 600, length: 0.07, level: 0.05 }); v.tone({ at: 0.1, from: 520, length: 0.09, level: 0.05 });
  },
  spread: () => { v.tone({ from: 300, to: 520, length: 0.09, level: 0.1, shape: 'triangle' }); v.air({ length: 0.1, from: 600, to: 1800, level: 0.03 }); },
  move: () => { v.air({ length: 0.18, from: 500, to: 2600, level: 0.05 }); v.chime([10, 15], { at: 0.06, gap: 0.05, length: 0.16, level: 0.11 }); },
  // A step is smaller than a task, so its note is too: one soft, short blip.
  step: () => v.chime([15], { length: 0.1, level: 0.09 }),
  // Three for three: three even, unhurried notes (one per task), then a held open fifth. Deliberately not the list-clear run.
  focus: () => { v.chime([0, 7, 12], { gap: 0.2, length: 0.42, level: 0.15 }); v.chime([19, 24], { at: 0.66, gap: 0.001, length: 1.1, level: 0.11 }); v.air({ at: 0.6, length: 0.9, from: 1800, to: 6000, level: 0.022 }); },
  // A streak milestone: a warm rising fanfare, smaller than a clean sweep.
  streak: () => { v.chime([0, 4, 7, 12], { gap: 0.08, length: 0.3, level: 0.15 }); v.chime([16, 19], { at: 0.36, gap: 0.08, length: 0.5, level: 0.12 }); },
  // A due date is set: a soft two-note bell.
  due: () => { v.chime([12, 19], { gap: 0.09, length: 0.3, level: 0.12 }); },
  // A star: one bright note with a glint of air, its own voice (it used to borrow the due bell).
  star: () => { v.chime([19], { length: 0.2, level: 0.1 }); v.air({ at: 0.02, length: 0.16, from: 3500, to: 7500, level: 0.014 }); },
  pick: () => v.chime([15, 10, 12, 19], { gap: 0.06, length: 0.14, level: 0.11 }),
  // A brush of air across the strings, then a bright little lift: done tasks swept away. The more tasks
  // go at once, the longer the brush and the further up the run reaches (two or three: the original).
  sweep: ({ count = 2 } = {}) => {
    const many = Math.max(1, Math.min(count, 5)), more = Math.max(0, many - 2);
    v.air({ length: 0.34 + more * 0.05, from: 600, to: 5200 + more * 700, level: 0.06 });
    v.chime(SWEEP_RUN.slice(0, many + 1), { at: 0.16, gap: 0.05, length: 0.22, level: 0.12 });
    if (count > 5) v.air({ at: 0.34, length: 0.3, from: 4000, to: 8000, level: 0.018 });
  },
  // The last done task swept from a list with nothing left open: the grand one. A flourish rises on the
  // fourth, then settles a half step down into the home chord, which is held: about 1.6s in all.
  cleansweep: () => {
    v.air({ length: 0.5, from: 500, to: 6000, level: 0.05 });
    v.chime([-4, 3, 8, 12, 15, 20], { gap: 0.055, length: 0.26, level: 0.13 });
    v.chime([3, 10, 19], { at: 0.44, gap: 0.03, length: 1.15, level: 0.1, hold: 0.45 });
    v.chime([27], { at: 0.62, length: 0.9, level: 0.05 });
    v.air({ at: 0.4, length: 0.9, from: 2600, to: 7000, level: 0.02 });
  },
  // A reward is earned: a key turns (two small clicks), then light comes through the door.
  unlock: () => {
    v.tone({ from: 880, to: 1320, length: 0.035, level: 0.08 });
    v.tone({ at: 0.07, from: 1100, to: 1650, length: 0.035, level: 0.08 });
    v.chime([10, 15, 19, 22], { at: 0.16, gap: 0.06, length: 0.34, level: 0.14 });
    v.chime([27], { at: 0.42, length: 0.7, level: 0.11 });
    v.air({ at: 0.36, length: 0.6, from: 3000, to: 8000, level: 0.025 });
  },
  // A gesture reaches the point where letting go will act: the smallest tick there is, but one that can be heard.
  // On an iPhone, which cannot vibrate, it is the only sign besides the picture that a gesture is armed.
  arm: () => v.tone({ from: 2000, to: 1600, length: 0.028, level: 0.1 }),
  // A sheet rises or leaves: softer than open and back, which belong to whole screens.
  sheet: () => { v.air({ length: 0.12, from: 500, to: 1500, level: 0.03 }); v.chime([5], { at: 0.02, length: 0.12, level: 0.06 }); },
  dismiss: () => { v.air({ length: 0.12, from: 1500, to: 500, level: 0.03 }); v.chime([0], { at: 0.02, length: 0.1, level: 0.05 }); },
  // A switch flips: two tiny steps, up for on and down for off.
  toggle: ({ on = true } = {}) => { v.tone({ from: on ? 700 : 1050, length: 0.025, level: 0.07 }); v.tone({ at: 0.045, from: on ? 1050 : 700, length: 0.04, level: 0.08 }); },
  // The look changes: a short shimmer, like light crossing a room.
  theme: () => { v.air({ length: 0.36, from: 2200, to: 7000, level: 0.03 }); v.chime([12, 19, 24, 31], { gap: 0.04, length: 0.3, level: 0.07 }); },
  clear: () => { v.chime([3, 7, 10, 15, 19, 22], { gap: 0.065, length: 0.3 }); v.chime([27], { at: 0.42, length: 0.6, level: 0.12 }); v.air({ at: 0.36, length: 0.5, from: 3000, to: 7000, level: 0.03 }); },
});
export const SOUND_CUES = Object.keys(score({}));

// The packs. Each is given the studio (the few ways there are to make a sound: s.osc, s.hiss, a room
// to play in) and answers with its voice: how a plain tone, a breath of air and a struck note sound,
// and a short phrase that shows it off. (No prototype, so only these five names are ever found here.)
const VOICES = {
  __proto__: null,
  // Classic: a triangle with a quiet sine an octave above it, dry, straight to the output.
  classic: s => ({
    tone: note => s.osc(s.out, note),
    air: breath => s.hiss(s.out, breath),
    strike: (step, { at, length, level, hold }) => {
      s.osc(s.out, { at, from: NOTE(step), length, level, shape: 'triangle', hold });
      s.osc(s.out, { at, from: NOTE(step + 12), length: length * 0.7, level: level * 0.25, hold });
    },
    demo: v => { v.chime([3, 7, 10, 15], { gap: 0.09, length: 0.26 }); v.chime([19], { at: 0.4, length: 0.5, level: 0.13 }); },
  }),
  // Glass: struck crystal. Pure partials at a bell's uneven ratios, the upper ones dying first, in a
  // long bright room so every note leaves a shimmer behind it.
  glass: s => {
    const room = s.room({ level: 0.75, tail: 2.2, wet: 0.5, bright: true });
    // each partial: [how far above the note, how loud, how long it rings]; ones too high to matter are left out
    const ring = (note, partials) => {
      for (const [ratio, gain, hold] of partials) if (note.from * ratio < 12000) s.osc(room, { ...note, from: note.from * ratio, to: (note.to ?? note.from) * ratio, length: note.length * hold, level: note.level * gain });
    };
    return {
      tone: ({ length = 0.12, level = 0.2, shape, ...note }) => ring({ ...note, length: length * 1.5, level: level * 0.8, attack: 0.003 }, [[1, 1, 1], [2, 0.35, 0.8], [3.01, 0.14, 0.5]]),
      air: ({ from = 900, to = 2400, level = 0.08, ...breath }) => s.hiss(room, { ...breath, from: from * 1.5, to: Math.min(to * 1.5, 11000), level: level * 0.7, q: 2.4 }),
      strike: (step, { at, length, level }) => ring({ at, from: NOTE(step), length: length + 0.05, level, attack: 0.002 }, [[1, 0.72, 2.4], [2.003, 0.3, 1.7], [2.76, 0.24, 1.1], [5.4, 0.12, 0.4]]),
      demo: v => v.chime([15, 19, 22, 27, 24], { gap: 0.15, length: 0.4, level: 0.13 }),
    };
  },
  // Wood: a mallet on a wooden bar. Round, short and an octave down, with a small knock as it lands.
  wood: s => {
    const room = s.room({ tail: 0.3, wet: 0.2 });
    const knock = (at, hz, level) => s.hiss(room, { at, length: 0.014, from: Math.min(hz * 6, 9000), to: Math.min(hz * 2.5, 4000), level, q: 1, swell: 0.1 });
    return {
      tone: ({ at = 0, length = 0.12, level = 0.2, ...note }) => { s.osc(room, { ...note, at, length: length * 0.9, level, attack: 0.002 }); knock(at, note.from, level * 0.2); },
      air: ({ from = 900, to = 2400, ...breath }) => s.hiss(room, { ...breath, from: from * 0.7, to: to * 0.7, q: 0.9 }),
      // a wooden bar cannot be held, so a held note is one left to ring
      strike: (step, { at, length, level, hold = 0 }) => {
        const hz = NOTE(step - 12);
        s.osc(room, { at, from: hz, length: Math.max(0.16, length * 0.85) + hold * 1.5, level: level * 1.1, attack: 0.002 });
        s.osc(room, { at, from: hz * 2, length: Math.max(0.1, length * 0.5), level: level * 0.3, attack: 0.002 });      // carries the note on a small speaker
        s.osc(room, { at, from: hz * 3.93, length: 0.07, level: level * 0.22, attack: 0.001 });
        knock(at, hz, level * 0.3);
      },
      demo: v => v.chime([3, 10, 7, 12, 15], { gap: 0.11, length: 0.22 }),
    };
  },
  // Arcade: an old console's sound chip. A thin pulse wave in quick blips, slides that move in steps,
  // crunchy noise. Kept gentle: short notes, the top rolled off, one faint echo.
  arcade: s => {
    const room = s.room({ ceiling: 4600, echo: 0.11, wet: 0.2 }), pulse = s.pulse(0.25);
    const blip = (at, hz, length, level) => s.osc(room, { at, from: hz, length, level, shape: pulse, attack: 0.002 });
    return {
      // (a note under 40ms is over before this voice has spoken, so the shortest ones are lifted to be heard at all)
      tone: ({ shape, level = 0.2, ...note }) => s.osc(room, { ...note, shape: shape === 'triangle' ? shape : pulse, level: level * (shape === 'triangle' ? 1.3 : 0.9) * ((note.length ?? 0.12) < 0.04 ? 1.6 : 1), attack: 0.002, steps: 5 }),
      air: ({ level = 0.08, ...breath }) => s.hiss(room, { ...breath, level: level * 0.9, q: 0.8, rate: 0.22 }),
      // a run's last note jumps an octave, the way a coin does; a held note is a quieter pulse left on
      strike: (step, { at, length, level, last, hold = 0 }) => {
        const hz = NOTE(step), short = Math.max(0.07, length * 0.45);
        if (hold) s.osc(room, { at, from: hz, length: length * 0.9, level: level * 0.6, shape: pulse, attack: 0.002, hold });
        else blip(at, hz, short, level * 0.77);
        if (last) blip(at + Math.min(0.06, short * 0.5), hz * 2, short, level * 0.55);
      },
      demo: v => v.chime([3, 7, 10, 15, 19], { gap: 0.07, length: 0.18 }),
    };
  },
  // Hush: felt and breath. Notes swell in instead of striking, each with a little air around it,
  // lower, softer and further away than any other pack.
  hush: s => {
    const room = s.room({ level: 0.45, ceiling: 2600, tail: 1.1, wet: 0.3 });
    return {
      // (the shortest notes are lifted a little: swelled in this softly they would otherwise be gone before they are heard)
      tone: ({ length = 0.12, level = 0.2, ...note }) => s.osc(room, { ...note, length: length * 1.25, level: level * 0.9 * (length < 0.04 ? 1.6 : 1), attack: Math.min(0.014, length * 0.4) }),
      air: ({ from = 900, to = 2400, level = 0.08, ...breath }) => s.hiss(room, { ...breath, from: from * 0.6, to: to * 0.6, level: level * 0.8, q: 0.8, swell: 0.45 }),
      strike: (step, { at, length, level }) => {
        const hz = NOTE(step - 5);
        s.osc(room, { at, from: hz, length: length * 1.3 + 0.1, level: level * 0.8, attack: 0.022 });
        s.osc(room, { at, from: hz * 2, length: length * 0.6 + 0.04, level: level * 0.09, attack: 0.03 });
        s.hiss(room, { at, length: length * 0.7 + 0.05, from: hz * 2, to: hz * 2.2, level: level * 0.16, q: 5 });
      },
      demo: v => v.chime([10, 7, 3, 7], { gap: 0.22, length: 0.4, level: 0.15 }),
    };
  },
};

export function createSound({ enabled = true, pack = 'classic' } = {}) {
  let on = enabled;
  let current = VOICES[pack] ? pack : 'classic';
  let context = null, out = null, noise = null, unlocked = false, idle = 0;
  const kits = new Map();          // pack id -> its cues, built the first time it is heard
  const lines = new Map();         // line name -> the voices of the cue last played on it (see play)
  let taking = null;               // while a cue on a line is being made: where its voices are noted

  const report = () => { document.documentElement.dataset.audio = !on ? 'off' : context ? context.state : 'idle'; };

  function engine() {
    if (context || !on || !unlocked) return context;
    const Engine = window.AudioContext || window.webkitAudioContext;
    if (!Engine) return null;
    try {
      context = new Engine({ latencyHint: 'interactive' });
      const limiter = context.createDynamicsCompressor();
      limiter.threshold.value = -18; limiter.ratio.value = 6;
      out = context.createGain();
      out.gain.value = 0.5;
      out.connect(limiter).connect(context.destination);
      context.addEventListener('statechange', report);
      whenIdle(warm);
    } catch { context = null; }
    return context;
  }
  // What a pack's first cues would otherwise build on the tap that asks for them (its room and reverb, and the
  // stretch of noise every breath reads from) is built once the engine is up and nothing else is going on: built
  // inside a cue, it held a sheet's first frame back by a tenth of a second on a slow phone. Without idle callbacks
  // (Safari) each step only waits for the task before it: the click of the touch that started the engine comes
  // 80 to 150 ms later, and has to find them built.
  const whenIdle = run => (window.requestIdleCallback ? requestIdleCallback(run, { timeout: 1000 }) : setTimeout(run, 0));
  function warm() {
    if (!context || !on) return;
    try { kit(current); } catch { return; }      // (the first cue builds what is missing instead)
    whenIdle(() => { if (context && on) try { noiseBuffer(); } catch { /* as above */ } });    // a second, short pause
  }
  // Every voice unhooks itself when it has finished, so nothing is left connected between cues.
  const once = (source, ...chain) => { source.onended = () => { source.disconnect(); for (const node of chain) node.disconnect(); }; };

  // One soft voice: an oscillator through its own envelope. `steps` makes a glide move in a staircase.
  // `hold` keeps the note up for that long first (easing to half its level), then it dies away over `length`.
  function osc(into, { at = 0, from, to = from, length = 0.12, level = 0.2, shape = 'sine', attack = 0.006, steps = 0, hold = 0 }) {
    const start = context.currentTime + at;
    const source = context.createOscillator(), gain = context.createGain();
    if (typeof shape === 'string') source.type = shape; else source.setPeriodicWave(shape);
    source.frequency.setValueAtTime(from, start);
    if (to !== from && steps) for (let i = 1; i <= steps; i++) source.frequency.setValueAtTime(from * (to / from) ** (i / steps), start + length * i / (steps + 1));
    else if (to !== from) source.frequency.exponentialRampToValueAtTime(to, start + length);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(level, start + attack);
    if (hold) gain.gain.exponentialRampToValueAtTime(level * 0.5, start + attack + hold);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + hold + length);
    source.connect(gain).connect(into);
    source.start(start); source.stop(start + hold + length + 0.02);
    once(source, gain);
    taking?.push({ source, gain, start });
  }
  function noiseBuffer() {
    if (!noise) {
      noise = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    return noise;
  }
  // A breath of filtered noise, for movement. All breaths read from one shared stretch of white noise.
  function hiss(into, { at = 0, length = 0.14, from = 900, to = 2400, level = 0.08, q = 1.4, swell = 0.3, rate = 1 }) {
    const start = context.currentTime + at, buffer = noiseBuffer();
    const source = context.createBufferSource(), filter = context.createBiquadFilter(), gain = context.createGain();
    source.buffer = buffer; source.loop = true; source.playbackRate.value = rate;
    filter.type = 'bandpass'; filter.Q.value = q;
    filter.frequency.setValueAtTime(from, start);
    filter.frequency.exponentialRampToValueAtTime(to, start + length);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(level, start + length * swell);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
    source.connect(filter).connect(gain).connect(into);
    source.start(start, Math.random() * buffer.duration); source.stop(start + length);
    once(source, filter, gain);
    taking?.push({ source, gain, start });
  }
  // A pack's room: its own level, an optional ceiling on the highs, and a little space around it (a
  // generated reverb tail, or one slap-back echo). Built once per pack; with nothing playing it is silent.
  function room({ level = 1, ceiling = 0, tail = 0, echo = 0, wet = 0, bright = false }) {
    const input = context.createGain();
    input.gain.value = level;
    let dry = input;
    if (ceiling) { dry = context.createBiquadFilter(); dry.type = 'lowpass'; dry.frequency.value = ceiling; dry.Q.value = 0.5; input.connect(dry); }
    dry.connect(out);
    if (tail || echo) {
      const send = context.createGain(), space = tail ? context.createConvolver() : context.createDelay(1);
      send.gain.value = wet;
      if (tail) space.buffer = impulse(tail, bright); else space.delayTime.value = echo;
      dry.connect(send).connect(space).connect(out);
    }
    return input;
  }
  // What a reverb is made from: noise dying away. Bright keeps only the shimmer; otherwise the highs
  // are rolled off, like a small soft room.
  function impulse(seconds, bright) {
    const frames = Math.ceil(context.sampleRate * seconds), buffer = context.createBuffer(1, frames, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0, low = 0; i < frames; i++) {
      const white = Math.random() * 2 - 1;
      low += (white - low) * (bright ? 0.5 : 0.18);
      data[i] = (bright ? white - low : low) * (1 - i / frames) ** 3;
    }
    return buffer;
  }
  // A pulse wave of the given duty: thinner than a square, the lead voice of old sound chips.
  function pulse(duty) {
    const real = new Float32Array(24), imag = new Float32Array(24);
    for (let n = 1; n < real.length; n++) real[n] = Math.sin(Math.PI * n * duty) * 2 / (Math.PI * n);
    return context.createPeriodicWave(real, imag);
  }

  function kit(id) {
    if (!kits.has(id)) {
      const voice = VOICES[id]({ osc, hiss, room, pulse, out });
      voice.chime = (steps, { gap = 0.07, length = 0.22, level = 0.16, at = 0, hold = 0 } = {}) => steps.forEach((step, i) =>
        voice.strike(step, { at: at + i * gap, length, level, hold, last: i > 0 && i === steps.length - 1 }));
      kits.set(id, { cues: score(voice), demo: () => voice.demo(voice) });
    }
    return kits.get(id);
  }
  // Half a minute after the last cue the engine is put to sleep, so an idle app holds no audio hardware
  // (long enough that a run of actions never pays for waking it). The next touch or cue wakes it.
  const rest = () => { if (context?.state === 'running') context.suspend().catch(() => {}); };
  const stayUp = () => { clearTimeout(idle); idle = setTimeout(rest, IDLE); };
  // Makes one sound, if sound is allowed at this moment. Says whether it did.
  function sounding(make) {
    if (!on || !unlocked) return false;
    const ctx = engine();
    if (!ctx || ctx.state === 'closed') return false;
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
    try { make(); } catch { return false; }      // a cue must never break the app
    stayUp();
    return true;
  }
  // Lets tests (and nothing else) observe which cues were asked for.
  const tell = detail => document.dispatchEvent(new CustomEvent('quiet:cue', { detail }));

  let lastAt = -Infinity;          // when a cue was last asked for: lets a smaller cue give way to one that has just sounded
  // `line`: a cue played on a line cuts short the one still sounding on it, with a quick fade (never a click), and
  // drops the notes it had still to play. Previews tapped one after another start afresh instead of piling up chords.
  function play(name, detail, { line } = {}) {
    lastAt = performance.now();
    if (line) hush(line);
    const voices = [];
    taking = line ? voices : null;
    const played = SOUND_CUES.includes(name) && sounding(() => kit(current).cues[name](detail));
    taking = null;
    if (line && played) lines.set(line, voices);
    tell({ name, played, step: detail?.step, pack: current, ...(line ? { line } : {}) });
    return played;
  }
  function hush(line) {
    const voices = lines.get(line);
    lines.delete(line);
    if (!voices || !context || context.state === 'closed') return;
    const now = context.currentTime, gone = now + CUT;
    for (const { source, gain, start } of voices) {
      try {
        // A note still to come never starts. (Its envelope is left alone: cut before it begins, a gain sits at 1,
        // and a note due within the fade would burst in at full level with no attack.)
        if (start >= now) { source.stop(start); continue; }
        const level = gain.gain;
        if (level.cancelAndHoldAtTime) level.cancelAndHoldAtTime(now);
        else { level.cancelScheduledValues(now); level.setValueAtTime(Math.max(level.value, 0.0001), now); }
        level.exponentialRampToValueAtTime(0.0001, gone);
        source.stop(gone);
      } catch { /* that voice had already ended */ }
    }
  }
  // A short phrase in any pack, so one that is not chosen (or not yet earned) can be heard. The pack in use stays as it is.
  function demo(id, { line } = {}) {
    if (line) hush(line);
    const voices = [];
    taking = line ? voices : null;
    const played = !!VOICES[id] && sounding(() => kit(id).demo());
    taking = null;
    if (line && played) lines.set(line, voices);
    tell({ name: 'demo', played, pack: id, ...(line ? { line } : {}) });
    return played;
  }

  // The first real touch or key press allows audio. Until then every cue is silently skipped.
  // The engine is also built then, a moment after the touch, so the first cue of a session only has to play:
  // building it inside that cue cost the first completing tap a visible frame or two on a slow phone.
  const unlock = () => { unlocked = true; report(); setTimeout(engine, 0); };
  for (const type of ['pointerdown', 'keydown']) addEventListener(type, unlock, { capture: true, once: true, passive: true });
  // A sleeping engine takes a moment to wake (longest on phones). A cue follows a finger going down, so the
  // engine is woken as the finger lands and is running by the time the cue is asked for.
  const wake = () => { if (on && context?.state === 'suspended' && !document.hidden) { context.resume().catch(() => {}); stayUp(); } };
  for (const type of ['pointerdown', 'keydown']) addEventListener(type, wake, { capture: true, passive: true });
  // Stop the engine while the app is in the background; it resumes on the next cue.
  document.addEventListener('visibilitychange', () => { if (document.hidden) rest(); });
  report();

  return {
    play,
    demo,
    get lastAt() { return lastAt; },
    get enabled() { return on; },
    setEnabled(value) {
      on = !!value;
      if (!on) clearTimeout(idle);
      if (!on && context) { context.close().catch(() => {}); context = null; out = null; noise = null; kits.clear(); lines.clear(); }
      report();
    },
    get pack() { return current; },
    // Chooses the pack every cue is played in from now on. An unknown name changes nothing. Returns the pack in use.
    setPack(id) { if (VOICES[id] && id !== current) { current = id; if (context) whenIdle(warm); } return current; },
  };
}
