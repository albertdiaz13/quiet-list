// The sound module against a small stand-in for the Web Audio engine: no browser, and nothing is heard.
// The stand-in is as strict as the real engine about what may be scheduled (finite values, exponential
// ramps that never reach zero, times that do not run backwards into the past), so a cue that would throw
// in a browser fails here too.
import test from 'node:test';
import assert from 'node:assert/strict';

const NOTE = name => 440 * 2 ** (name / 12);
const ORIGINAL_CUES = ['tick', 'add', 'done', 'undone', 'delete', 'undo', 'lift', 'drop', 'nav', 'open', 'back', 'pop', 'close', 'nope',
  'spread', 'move', 'step', 'focus', 'streak', 'due', 'pick', 'sweep', 'clear'];      // (trophy went with the trophies)
const NEW_CUES = ['sweep', 'cleansweep', 'unlock', 'arm', 'sheet', 'dismiss', 'toggle', 'theme'];

class Param {
  constructor(value) { this.value = value; this.plan = []; }
  setValueAtTime(value, time) { this.#add('set', value, time); }
  exponentialRampToValueAtTime(value, time) { assert.ok(value > 0, `an exponential ramp cannot end at ${value}`); this.#add('ramp', value, time); }
  // (as the real engine: what is planned from `time` on is dropped, and the value there is held)
  cancelAndHoldAtTime(time) { assert.ok(Number.isFinite(time) && time >= 0); this.plan = this.plan.filter(([, , at]) => at < time); this.plan.push(['hold', null, time]); }
  #add(kind, value, time) {
    assert.ok(Number.isFinite(value) && Number.isFinite(time) && time >= 0, `scheduled ${kind} ${value} at ${time}`);
    this.plan.push([kind, value, time]);
  }
}
class Node {
  constructor(context, kind) { this.context = context; this.kind = kind; this.to = new Set(); context.nodes.push(this); }
  connect(node) { assert.ok(node instanceof Node, 'connects to a node'); this.to.add(node); return node; }
  disconnect() { this.to.clear(); this.released = true; }
}
class Source extends Node {
  start(time = 0, offset = 0) { assert.ok(Number.isFinite(time) && Number.isFinite(offset) && offset >= 0); assert.equal(this.startedAt, undefined, 'started once'); this.startedAt = time; }
  stop(time) { assert.ok(Number.isFinite(time) && time >= this.startedAt, 'stops after it starts'); this.stoppedAt = time; }
}
class FakeAudioContext {
  static made = [];
  constructor() {
    this.nodes = []; this.currentTime = 2; this.sampleRate = 8000; this.state = 'running'; this.calls = [];
    this.destination = new Node(this, 'destination');
    FakeAudioContext.made.push(this);
  }
  addEventListener() {}
  resume() { this.calls.push('resume'); this.state = 'running'; return Promise.resolve(); }
  suspend() { this.calls.push('suspend'); this.state = 'suspended'; return Promise.resolve(); }
  close() { this.calls.push('close'); this.state = 'closed'; return Promise.resolve(); }
  createGain() { return Object.assign(new Node(this, 'gain'), { gain: new Param(1) }); }
  createOscillator() { return Object.assign(new Source(this, 'oscillator'), { type: 'sine', frequency: new Param(440), setPeriodicWave(wave) { assert.equal(wave.kind, 'wave'); this.type = 'custom'; } }); }
  createBufferSource() { return Object.assign(new Source(this, 'noise'), { buffer: null, loop: false, playbackRate: new Param(1) }); }
  createBiquadFilter() { return Object.assign(new Node(this, 'filter'), { type: 'lowpass', frequency: new Param(350), Q: new Param(1) }); }
  createDynamicsCompressor() { return Object.assign(new Node(this, 'limiter'), { threshold: new Param(-24), ratio: new Param(12) }); }
  createConvolver() { return Object.assign(new Node(this, 'reverb'), { buffer: null }); }
  createDelay() { return Object.assign(new Node(this, 'echo'), { delayTime: new Param(0) }); }
  createBuffer(channels, frames, rate) { const data = new Float32Array(frames); return { duration: frames / rate, getChannelData: () => data }; }
  createPeriodicWave(real, imag) { assert.equal(real.length, imag.length); return { kind: 'wave' }; }
  // what a cue made: its sources, and whatever is still wired up once they have all ended
  get sources() { return this.nodes.filter(n => n instanceof Source); }
  endAll() { for (const source of this.sources) source.onended?.(); }
}

// The few parts of a page the module touches.
const heard = [], listeners = {};
globalThis.window = { AudioContext: FakeAudioContext };
globalThis.document = { documentElement: { dataset: {} }, hidden: false, addEventListener: (type, fn) => { listeners[type] = fn; }, dispatchEvent: event => heard.push(event.detail) };
globalThis.addEventListener = (type, fn, options) => { (listeners[type] ??= []).push({ fn, once: !!options?.once }); };
const touch = () => { const all = listeners.pointerdown; listeners.pointerdown = all.filter(l => !l.once); for (const { fn } of all) fn(); };

const { createSound, SOUND_PACKS, SOUND_CUES } = await import('../dist/sound.js');
const engine = () => FakeAudioContext.made.at(-1);
const everyVoice = () => FakeAudioContext.made.flatMap(context => context.sources);      // across engines, in the order they were made
// A sound object that has been touched, and is switched off again when the test ends (so no timer outlives it).
function ready(t, options) {
  const sound = createSound(options);
  t.after(() => sound.setEnabled(false));
  touch();
  return sound;
}
const DETAILS = { done: [undefined, { step: 0 }, { step: 4 }, { step: 7 }, { step: 30 }], nav: [undefined, { index: 0, direction: -1 }, { index: 27, direction: 1 }],
  sweep: [undefined, { count: 1 }, { count: 3 }, { count: 6 }, { count: 40 }], toggle: [undefined, { on: false }] };

test('the pack table: five packs, Classic first, every cue named once', () => {
  assert.deepEqual(SOUND_PACKS.map(([id]) => id), ['classic', 'glass', 'wood', 'arcade', 'hush']);
  for (const pack of SOUND_PACKS) { assert.equal(pack.length, 2); assert.match(pack[0], /^[a-z]+$/); assert.ok(pack[1].trim()); }
  assert.equal(new Set(SOUND_CUES).size, SOUND_CUES.length);
  for (const name of [...ORIGINAL_CUES, ...NEW_CUES]) assert.ok(SOUND_CUES.includes(name), name);
});

test('silent until the first touch, and an unknown cue is only reported', t => {
  const before = FakeAudioContext.made.length;
  const sound = createSound();
  t.after(() => sound.setEnabled(false));
  assert.equal(sound.play('done'), false);
  assert.equal(sound.demo('glass'), false);
  assert.equal(FakeAudioContext.made.length, before, 'no engine before a touch');
  assert.equal(document.documentElement.dataset.audio, 'idle');
  touch();
  assert.equal(sound.play('done'), true);
  assert.equal(FakeAudioContext.made.length, before + 1);
  assert.equal(sound.play('no-such-cue'), false);
  assert.deepEqual(heard.at(-1), { name: 'no-such-cue', played: false, step: undefined, pack: 'classic' });
});

test('every cue exists in every pack and schedules only what a real engine accepts', t => {
  const sound = ready(t);
  for (const [pack] of SOUND_PACKS) {
    assert.equal(sound.setPack(pack), pack);
    for (const cue of SOUND_CUES) for (const detail of DETAILS[cue] ?? [undefined]) {
      const made = everyVoice().length;
      assert.equal(sound.play(cue, detail), true, `${pack}: ${cue} ${JSON.stringify(detail) ?? ''}`);
      assert.ok(everyVoice().length > made, `${pack}: ${cue} makes a sound`);
      assert.equal(heard.at(-1).pack, pack);
    }
    for (const source of engine().sources) {
      assert.ok(source.startedAt >= engine().currentTime && source.stoppedAt > source.startedAt, `${pack}: every voice starts now or later, and is told when to stop`);
      assert.ok(source.stoppedAt - source.startedAt < 4, `${pack}: no voice runs on (${(source.stoppedAt - source.startedAt).toFixed(2)}s)`);
    }
  }
});

test('nothing stays wired up after a cue: only the engine and each pack’s room remain', t => {
  const sound = ready(t);
  for (const [pack] of SOUND_PACKS) { sound.setPack(pack); for (const cue of SOUND_CUES) sound.play(cue); sound.demo(pack); }
  const context = engine();
  context.endAll();
  const wired = context.nodes.filter(node => node.to.size);
  assert.ok(context.sources.every(source => source.released), 'every voice let go of the graph');
  assert.ok(wired.every(node => !(node instanceof Source)));
  // master gain + limiter, then per pack: glass 3 (room, send, reverb), wood 3, arcade 4 (+ ceiling), hush 4
  assert.equal(wired.length, 2 + 3 + 3 + 4 + 4, wired.map(n => n.kind).join(' '));
  const again = context.nodes.length;
  for (const [pack] of SOUND_PACKS) { sound.setPack(pack); sound.play('tick'); }
  context.endAll();
  assert.equal(context.nodes.filter(node => node.to.size).length, wired.length, 'rooms are built once and reused');
  assert.ok(context.nodes.length > again);
});

test('Classic is the original voice: a triangle and a quiet sine an octave up, straight to the output', t => {
  const sound = ready(t);
  sound.play('add');                             // two notes: E5 then A5, 55ms apart
  const context = engine(), master = context.nodes.find(n => n.kind === 'gain');
  assert.equal(master.gain.value, 0.5);
  const voices = context.sources;
  assert.deepEqual(voices.map(v => v.type), ['triangle', 'sine', 'triangle', 'sine']);
  assert.deepEqual(voices.map(v => v.frequency.plan[0][1]), [NOTE(7), NOTE(19), NOTE(12), NOTE(24)]);
  assert.deepEqual(voices.map(v => +(v.startedAt - context.currentTime).toFixed(3)), [0, 0, 0.055, 0.055]);
  const envelopes = voices.map(v => [...v.to][0]);
  assert.deepEqual(envelopes.map(g => g.gain.plan[1][1]), [0.16, 0.16 * 0.25, 0.16, 0.16 * 0.25]);
  assert.ok(envelopes.every(g => [...g.to][0] === master), 'no room in between');
  assert.equal(context.nodes.some(n => ['reverb', 'echo', 'filter'].includes(n.kind)), false);
});

test('sweep: more tasks, a longer run; two or three is the original three notes', t => {
  const sound = ready(t);
  const notes = detail => { const from = everyVoice().length; sound.play('sweep', detail); return everyVoice().slice(from).filter(s => s.kind === 'oscillator').length / 2; };
  assert.equal(notes(), 3);
  assert.equal(notes({ count: 1 }), 2);
  assert.equal(notes({ count: 2 }), 3);
  assert.equal(notes({ count: 4 }), 5);
  assert.equal(notes({ count: 5 }), 6);
  assert.equal(notes({ count: 50 }), 6, 'the run stops growing; a sparkle of air is added instead');
  assert.equal(engine().sources.filter(s => s.kind === 'noise').length, 7);
});

test('cleansweep: the home chord is held, so the cue lasts about 1.6s in every pack', t => {
  const sound = ready(t);
  for (const [pack] of SOUND_PACKS) {
    sound.setPack(pack);
    const from = everyVoice().length, now = engine()?.currentTime ?? 2;
    sound.play('cleansweep');
    const envelopes = everyVoice().slice(from).filter(s => s.kind === 'oscillator').map(s => [...s.to][0].gain.plan);
    const quiet = Math.max(...envelopes.flatMap(plan => plan.map(([, level]) => level))) / 100;      // 40 dB under the loudest note
    // when each voice has died away to that level: somewhere along its last ramp, which is exponential
    const fades = envelopes.map(plan => {
      const [[, from, t0], [, to, t1]] = plan.slice(-2);
      return from <= quiet ? t0 : t0 + (t1 - t0) * Math.log(from / quiet) / Math.log(from / to);
    });
    const length = Math.max(...fades) - now;
    assert.ok(length >= 1.45 && length <= 2.6, `${pack}: still sounding ${length.toFixed(2)}s in`);
  }
});

test('demo plays a phrase in any pack and leaves the chosen pack alone', t => {
  const sound = ready(t, { pack: 'wood' });
  assert.equal(sound.pack, 'wood');
  for (const [pack] of SOUND_PACKS) {
    const made = everyVoice().length;
    assert.equal(sound.demo(pack), true);
    assert.deepEqual(heard.at(-1), { name: 'demo', played: true, pack });
    const notes = everyVoice().slice(made).filter(s => s.kind === 'oscillator').map(s => s.startedAt);
    assert.ok(new Set(notes).size >= 4 && new Set(notes).size <= 6, `${pack}: a phrase of four to six notes (${new Set(notes).size})`);
    assert.equal(sound.pack, 'wood');
  }
  assert.equal(sound.demo('kazoo'), false);
  assert.equal(sound.pack, 'wood');
  sound.play('tick');
  assert.equal(heard.at(-1).pack, 'wood');
});

test('choosing a pack: unknown names change nothing', t => {
  assert.equal(ready(t, { pack: 'kazoo' }).pack, 'classic');
  assert.equal(ready(t, { pack: 'constructor' }).pack, 'classic', 'a name every object has is not a pack');
  assert.equal(ready(t, {}).pack, 'classic');
  const sound = ready(t, { pack: 'hush' });
  assert.equal(sound.setPack('glass'), 'glass');
  assert.equal(sound.setPack('kazoo'), 'glass');
  assert.equal(sound.setPack('toString'), 'glass');
  assert.equal(sound.demo('hasOwnProperty'), false);
  assert.equal(sound.setPack(undefined), 'glass');
  assert.equal(sound.pack, 'glass');
});

test('off means off: the engine is closed and every cue is skipped; on again starts fresh', t => {
  const sound = ready(t, { pack: 'glass' });
  sound.play('done');
  const first = engine();
  sound.setEnabled(false);
  assert.deepEqual(first.calls, ['close']);
  assert.equal(document.documentElement.dataset.audio, 'off');
  assert.equal(sound.play('done'), false);
  assert.equal(sound.demo('glass'), false);
  assert.equal(engine(), first, 'no new engine while off');
  sound.setEnabled(true);
  assert.equal(sound.play('done'), true);
  assert.notEqual(engine(), first);
  assert.equal(sound.pack, 'glass', 'the pack is remembered');
  assert.ok(engine().nodes.some(n => n.kind === 'reverb'), 'and its room is rebuilt in the new engine');
});

test('the engine sleeps half a minute after the last cue and wakes for the next', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const sound = ready(t);
  sound.play('tick');
  const context = engine();
  t.mock.timers.tick(20_000);
  sound.play('tick');                            // still in use: the wait starts again
  t.mock.timers.tick(20_000);
  assert.deepEqual(context.calls, []);
  t.mock.timers.tick(10_000);
  assert.deepEqual(context.calls, ['suspend']);
  assert.equal(sound.play('tick'), true);
  assert.deepEqual(context.calls, ['suspend', 'resume']);
});

test('a touch wakes a sleeping engine before any cue is asked for, and it sleeps again if none comes', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const sound = ready(t);
  sound.play('tick');
  const context = engine();
  touch();
  assert.deepEqual(context.calls, [], 'a touch does nothing to an engine that is awake');
  t.mock.timers.tick(30_000);
  assert.deepEqual(context.calls, ['suspend']);
  touch();
  assert.deepEqual(context.calls, ['suspend', 'resume'], 'awake as the finger lands');
  assert.equal(sound.play('tick'), true);
  assert.deepEqual(context.calls, ['suspend', 'resume'], 'so the cue itself waits for nothing');
  t.mock.timers.tick(30_000);
  touch();
  t.mock.timers.tick(30_000);
  assert.deepEqual(context.calls, ['suspend', 'resume', 'suspend', 'resume', 'suspend']);
  sound.setEnabled(false);
  touch();
  assert.equal(context.calls.filter(call => call === 'resume').length, 2, 'off means off: a touch wakes nothing');
});

// How loud a cue is, read from what it schedules: the voices' envelopes summed, as the loudest 50ms of it (RMS of
// the summed levels), in dB. A breath of band-passed noise counts for less than a tone at the same gain. It ignores
// the shape of each wave and the rooms, so it is a ruler for comparing cues within a pack, not a meter.
const levelAt = (plan, t) => {
  let value = 0, time = 0;
  for (const [kind, v, at] of plan) {
    if (kind === 'set') { if (t < at) return value; value = v; time = at; continue; }
    if (t <= at) return t < time ? value : value * (v / value) ** ((t - time) / (at - time || 1e-9));
    value = v; time = at;
  }
  return value;
};
function loudness(sound, cue, detail) {
  const context = engine(), from = context.nodes.length, t0 = context.currentTime;
  sound.play(cue, detail);
  const voices = context.nodes.slice(from).filter(n => n instanceof Source).map(source => {
    let node = [...source.to][0];
    while (node && node.kind !== 'gain') node = [...node.to][0];
    return { plan: node.gain.plan, end: source.stoppedAt, weight: source.kind === 'noise' ? 0.3 : 1 };
  });
  let loudest = 0;
  for (let w = 0; w < 1.2; w += 0.01) {
    let sum = 0, n = 0;
    for (let t = w; t < w + 0.05; t += 0.002, n++) {
      let a = 0;
      for (const v of voices) if (t0 + t <= v.end) a += v.weight * levelAt(v.plan, t0 + t);
      sum += a * a;
    }
    loudest = Math.max(loudest, Math.sqrt(sum / n));
  }
  return 20 * Math.log10(loudest);
}

test('the loudness ladder: one rung per kind of moment, so no cue drifts louder than its place', t => {
  const sound = ready(t);
  sound.play('tick');                                            // (the engine is built by the first cue)
  const dB = {};
  for (const cue of SOUND_CUES) dB[cue] = loudness(sound, cue);
  const quietest = names => Math.min(...names.map(n => dB[n])), loudest = names => Math.max(...names.map(n => dB[n]));
  const REWARDS = ['clear', 'streak', 'cleansweep', 'unlock', 'focus'];          // (trophy went with the trophies)
  const RESULTS = ['add', 'undo', 'move', 'due', 'pick'];
  const SCREENS = ['open', 'back', 'star', 'nav'];
  const SMALL = ['sheet', 'dismiss', 'pop', 'close', 'spread', 'step'];
  // Classic, the voice the ladder was measured in
  assert.ok(quietest(REWARDS) >= dB.done - 0.5, 'a reward is never smaller than a finished task');
  const everyday = SOUND_CUES.filter(c => !REWARDS.includes(c) && c !== 'done' && c !== 'sweep');
  assert.ok(dB.done > loudest(everyday), `finishing a task is the loudest thing that happens every day (${everyday.find(c => dB[c] >= dB.done)})`);
  assert.ok(dB.add > dB.nav, 'paging between lists sits under adding a task');
  assert.ok(Math.min(dB.open, dB.back) > Math.max(dB.sheet, dB.dismiss), 'a sheet is quieter than a whole screen changing');
  assert.ok(quietest([...RESULTS, ...SCREENS]) > loudest(SMALL), 'the small cues of sheets and steps stay under every result and screen');
  assert.ok(Math.max(dB.tick, dB.arm) < quietest(SMALL), 'tick and arm are the smallest cues of all');
  // every pack: the arming tick can be heard (it used to sit far under the tick) and both stay well under done
  for (const [pack] of SOUND_PACKS) {
    sound.setPack(pack);
    const tick = loudness(sound, 'tick'), arm = loudness(sound, 'arm'), done = loudness(sound, 'done');
    assert.ok(arm >= tick - 1.5, `${pack}: arm (${arm.toFixed(1)}) is as easy to hear as tick (${tick.toFixed(1)})`);
    assert.ok(Math.max(tick, arm) <= done - 3, `${pack}: tick and arm stay under done`);
    assert.ok(loudness(sound, 'star') < done && loudness(sound, 'nav') < done, `${pack}: a star and a page sit under done`);
  }
});

test('a cue on a line cuts short the one still sounding there: previews in a row never pile up their chords', t => {
  const sound = ready(t);
  sound.play('tick');
  const context = engine();
  const before = context.sources.length;
  sound.play('cleansweep', undefined, { line: 'preview' });
  const first = context.sources.slice(before);
  assert.ok(first.length > 6, 'the fanfare is many voices');
  context.currentTime += 0.2;                                          // a fifth of a second later, the next preview
  const cutAt = context.currentTime;
  sound.play('cleansweep', undefined, { line: 'preview' });
  const second = context.sources.slice(before + first.length);
  assert.equal(second.length, first.length, 'the next one plays whole');
  const sounding = first.filter(source => source.startedAt < cutAt), coming = first.filter(source => source.startedAt >= cutAt);
  assert.ok(sounding.length && coming.length, 'the cut falls inside the fanfare');
  for (const source of sounding) assert.ok(source.stoppedAt <= cutAt + 0.1 + 1e-9, `what is sounding stops within a tenth of a second (${source.stoppedAt})`);
  // a note still to come is stopped where it would start, so it never sounds: its gain, never faded, would let it
  // burst in at full level (a click) if it began inside the fade
  for (const source of coming) assert.equal(source.stoppedAt, source.startedAt, 'a note still to come never starts');
  // each voice that is sounding fades from where it is rather than stopping dead (no click)
  const gains = context.nodes.filter(n => n.kind === 'gain' && n.gain.plan.some(([kind]) => kind === 'hold'));
  assert.equal(gains.length, sounding.length, 'every voice still sounding is faded, and only those');
  for (const gain of gains) {
    const [hold, ramp] = gain.gain.plan.slice(-2);
    assert.deepEqual([hold[0], hold[2], ramp[0], ramp[1]], ['hold', cutAt, 'ramp', 0.0001]);
    assert.ok(ramp[2] > cutAt && ramp[2] <= cutAt + 0.1);
  }
  // a cue played with no line, or on another line, cuts nothing
  const cut = context.nodes.filter(n => n.kind === 'gain' && n.gain.plan.some(([kind]) => kind === 'hold')).length;
  sound.play('done'); sound.demo('glass', { line: 'other' });
  assert.equal(context.nodes.filter(n => n.kind === 'gain' && n.gain.plan.some(([kind]) => kind === 'hold')).length, cut);
  assert.ok(heard.some(d => d.name === 'cleansweep' && d.line === 'preview' && d.played));
});

test('a pack is readied while nothing is going on, so its first cue builds no room and no noise', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const idle = [];
  window.requestIdleCallback = globalThis.requestIdleCallback = run => idle.push(run);     // (in a page, window is the global)
  t.after(() => { delete window.requestIdleCallback; delete globalThis.requestIdleCallback; });
  const sound = ready(t, { pack: 'glass' });
  t.mock.timers.tick(0);                                   // the engine comes up just after the first touch
  const context = engine(), buffers = [];
  const build = context.createBuffer.bind(context);
  context.createBuffer = (...args) => { buffers.push(args[1]); return build(...args); };
  const rooms = () => context.nodes.filter(n => n.kind === 'reverb').length;
  assert.equal(rooms(), 0, 'nothing more is built as the engine comes up');
  idle.shift()();
  assert.equal(rooms(), 1, "the pack's room is built in the first pause");
  assert.equal(buffers.length, 1, '(its reverb tail)');
  idle.shift()();
  assert.deepEqual(buffers.slice(1), [context.sampleRate * 2], 'the shared stretch of noise in a second one');
  for (const cue of ['sheet', 'dismiss', 'open', 'back']) assert.equal(sound.play(cue), true, cue);
  assert.equal(rooms(), 1, 'so a first cue builds no room');
  assert.equal(buffers.length, 2, 'and no noise');
  const before = context.nodes.length;
  sound.setPack('wood');
  assert.equal(context.nodes.length, before, 'a newly chosen pack is not built on the tap that picks it');
  idle.shift()();
  assert.ok(context.nodes.length > before, 'but in the next pause');
});

test('without idle callbacks (Safari), a first touch that opens a sheet finds the room and the noise built by its click', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  assert.equal(window.requestIdleCallback, undefined);
  const sound = ready(t, { pack: 'glass' });
  t.mock.timers.tick(100);                                 // the tap's click, about a tenth of a second after the finger lands
  const context = engine(), buffers = [];
  context.createBuffer = (...args) => { buffers.push(args[1]); return FakeAudioContext.prototype.createBuffer.apply(context, args); };
  const rooms = context.nodes.filter(n => n.kind === 'reverb').length;
  assert.equal(rooms, 1, "the pack's room is already built");
  assert.equal(sound.play('sheet'), true);
  assert.deepEqual(buffers, [], 'and the cue builds no noise and no reverb tail');
  assert.equal(context.nodes.filter(n => n.kind === 'reverb').length, rooms);
});
