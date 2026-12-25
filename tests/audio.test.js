// node --test tests/audio.test.js
// The game hides sound errors from players, so these tests play every song and effect on a pretend audio
// system that complains about bad numbers. They can't tell you if it sounds good. For that, use your ears.
const test = require('node:test'),
  assert = require('node:assert'),
  vm = require('node:vm'),
  fs = require('node:fs'),
  path = require('node:path');
const js = (f) => fs.readFileSync(path.join(__dirname, '../Primordial/Web/js', f), 'utf8');
const E = require('../Primordial/Web/js/engine.js'),
  M = require('../Primordial/Web/js/music.js');
// Working out a string takes a few milliseconds, so all the pretend players share the finished ones.
const strings = {},
  MUSIC = { ...M, string: (k, m) => (strings[k + m] ??= M.string(k, m)) };

function player() {
  const oscs = [],
    noises = [];
  let now = 0,
    pump;
  const num = (v, what) => assert.ok(Number.isFinite(v), `${what} got ${v}`);
  const param = (value = 0, loud = false) => ({
    _v: value,
    loud, // a volume that nobody has set yet
    sets: [],
    get value() {
      return this._v;
    },
    set value(v) {
      num(v, 'value');
      this.loud = false;
      this._v = v;
    },
    setValueAtTime(v, t) {
      assert.ok(!this.loud || t <= now, 'a note is at full volume until it starts, which clicks');
      (num(v, 'setValueAtTime'), num(t, 'time'));
      this.sets.push([v, t]);
      this._v = v;
    },
    linearRampToValueAtTime(v, t) {
      (num(v, 'linear ramp'), num(t, 'time'));
    },
    exponentialRampToValueAtTime(v, t) {
      (num(v, 'exponential ramp'), num(t, 'time'));
      assert.ok(v > 0, 'an exponential ramp must end above 0');
    },
    setTargetAtTime(v, t, k) {
      (num(v, 'target'), num(t, 'time'), num(k, 'time constant'));
    },
    cancelScheduledValues() {},
  });
  const node = (extra) => ({
    connect(to) {
      assert.ok(to, 'connected to nothing');
      return to;
    },
    disconnect() {},
    start(t) {
      num(t, 'start');
      this.t0 = t;
    },
    stop(t) {
      num(t, 'stop');
      this.t1 = t;
      assert.ok(t > this.t0, 'a note stops before it starts');
    },
    ...extra,
  });
  class AudioContext {
    sampleRate = 8000;
    state = 'running';
    destination = node();
    get currentTime() {
      return now;
    }
    createGain = () => node({ gain: param(1, true) });
    createStereoPanner = () => node({ pan: param() });
    createBiquadFilter = () => node({ frequency: param(350), Q: param(1), gain: param() });
    createDelay = () => node({ delayTime: param() });
    createConvolver = () => node();
    createBufferSource = () => {
      const s = node({ playbackRate: param(1) });
      noises.push(s);
      return s;
    };
    createBuffer = (n, len) => ({ getChannelData: () => new Float32Array(len) });
    createDynamicsCompressor = () =>
      node({
        threshold: param(),
        knee: param(),
        ratio: param(),
        attack: param(),
        release: param(),
      });
    createOscillator = () => {
      const o = node({ frequency: param(440), detune: param() });
      oscs.push(o);
      return o;
    };
    resume() {}
    suspend() {}
  }
  const window = { AudioContext };
  vm.runInNewContext(js('audio.js'), {
    window,
    MUSIC,
    setInterval: (f) => (pump = f),
    setTimeout: (f) => f(),
  });
  window.SND.unlock();
  return {
    SND: window.SND,
    oscs,
    noises,
    run(seconds) {
      for (const end = now + seconds; now < end; now += 0.1) pump();
    },
    at: () => now,
  };
}
const eras = [...E.CH.map((c) => c.key), 'title', 'finale'];

test('every era plays its whole song, calm and tense, without an error', () => {
  for (const key of eras) {
    const p = player();
    assert.ok(p.SND.SCORE[key], `${key} has no score`);
    p.SND.era(key);
    const length = (64 * 60) / p.SND.SCORE[key].bpm;
    for (const tension of [0, 0.5, 1]) {
      p.SND.setTension(tension);
      const before = p.oscs.length,
        plucks = () => p.noises.filter((n) => !n.loop).length,
        plucked = plucks();
      p.run(length);
      assert.ok(p.oscs.length - before > 100, `${key} is almost silent at tension ${tension}`);
      assert.ok(plucks() - plucked >= 60, `${key}: the strings are missing at tension ${tension}`);
    }
  }
});

test('every sound the game asks for exists and plays in every era', () => {
  const names = new Set(['grow', 'share', 'mutate', 'shelter']);
  for (const [, name] of js('ui.js').matchAll(/SND\.sfx\('(\w+)'/g)) names.add(name);
  assert.ok(names.size > 15, 'found too few sounds in ui.js');
  for (const key of eras) {
    const p = player();
    p.SND.era(key);
    for (const name of names) {
      assert.ok(p.SND.SFX[name], `ui.js plays "${name}", which doesn't exist`);
      p.SND.SFX[name](1);
    }
    for (const i of [0, 1, 2]) p.SND.SFX.star(1, i);
  }
});

test('every place has its own background, and leaving a place stops it', () => {
  for (const key of [...eras, 'lab']) {
    const p = player(),
      place = p.SND.PLACE[key];
    assert.ok(place, `${key} has no background sound`);
    for (const name of Object.keys(place.spots))
      assert.ok(p.SND.SPOT[name], `${key} uses "${name}", which doesn't exist`);
    if (key === 'lab') p.SND.era('title', 'lab');
    else p.SND.era(key);
    for (const tension of [0, 1]) {
      p.SND.setTension(tension);
      p.run(90);
    }
    const running = p.noises.filter((n) => n.loop && n.t1 === undefined).length;
    assert.equal(running, place.bed.length, `${key}: an old background is still running`);
  }
  const p = player();
  for (const name of Object.keys(p.SND.SPOT)) p.SND.SPOT[name](1);
});

test('winning ends on a major chord in every era', () => {
  for (const key of eras) {
    const p = player();
    p.SND.era(key);
    const before = p.oscs.length;
    p.SND.SFX.win(1);
    // the last chord is held for 2 seconds; the sparkles on top are shorter
    const last = p.oscs.slice(before).filter((o) => o.t0 > 1.7 && o.t0 < 1.76);
    const home = p.SND.SCORE[key].root;
    const notes = last.map((o) => {
      const midi = 69 + 12 * Math.log2(o.frequency.sets[0][0] / 440);
      return (((Math.round(midi) - home) % 12) + 12) % 12;
    });
    assert.deepEqual([...new Set(notes)].sort(), [0, 4, 7], key);
  }
});
