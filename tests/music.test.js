// node --test tests/music.test.js
// These tests read the written music like a strict teacher. They can't tell you if it's beautiful. For that, use your ears.
const test = require('node:test'),
  assert = require('node:assert'),
  M = require('../Primordial/Web/js/music.js'),
  E = require('../Primordial/Web/js/engine.js');
const songs = Object.entries(M.SCORE);
// every part of a song: [player, tune, chord row]
const parts = (s) =>
  s.form.flatMap(([row, who]) => Object.entries(who).map(([player, tune]) => [player, tune, row]));

test('every chapter has a song, and every tune is four bars long', () => {
  for (const key of [...E.CH.map((c) => c.key), 'title', 'finale']) assert.ok(M.SCORE[key], key);
  for (const [key, s] of songs) {
    for (const [name, tune] of Object.entries(s.tunes)) {
      const bars = tune.split('|').map((bar) =>
        bar
          .trim()
          .split(/\s+/)
          .reduce((sum, note) => sum + +note.split(':')[1], 0),
      );
      assert.deepEqual(bars, [16, 16, 16, 16], `${key}, tune ${name}`);
      assert.ok(
        parts(s).some(([, t]) => t === name),
        `${key}: nobody plays tune ${name}`,
      );
    }
    for (const row of Object.values(s.chords)) assert.equal(row.length, 4, key);
    assert.equal(s.drone.length, 4, key);
  }
});

test('one tune runs through the whole game', () => {
  for (const [key, s] of songs)
    assert.ok(
      Object.values(s.tunes).some((t) => /^-1:\d+ 1:\d+ 2:\d+/.test(t.replace(/\s*\|\s*/g, ' '))),
      `${key} doesn't have the three notes that Chapter 1 begins with`,
    );
});

test('long notes never clash with their chord, and players stay in their range', () => {
  // the notes these instruments can really reach, as MIDI numbers
  const range = { sitar: [48, 84], kamancheh: [55, 88], ney: [62, 93], santur: [52, 89] };
  for (const [key, s] of songs)
    for (const [player, tune, row] of parts(s)) {
      assert.ok(range[player], `${key}: nobody here can play the ${player}`);
      for (const n of M.notes(s, row, tune)) {
        const midi = M.pitch(s.scale, n.step, s.seat[player]),
          chord = s.chords[row][Math.floor(n.at / 16)],
          where = `${key}, ${player}, tune ${tune}, sixteenth ${n.at}`;
        assert.ok(midi >= range[player][0] && midi <= range[player][1], `${where}: ${midi}`);
        if (n.len < 8) continue;
        // half a step above a note of the chord is the one place where a long note always hurts
        for (const d of [0, 2, 4]) {
          const gap = (midi - M.pitch(s.scale, chord + d, s.root)) % 12;
          assert.notEqual((gap + 12) % 12, 1, `${where} rubs against its chord`);
        }
      }
    }
});

test('a changed copy keeps its length and changes one note', () => {
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const [, s] of songs)
    for (const [, tune, row] of parts(s)) {
      const before = M.notes(s, row, tune),
        after = M.mutate(before, random),
        length = (list) => list.reduce((sum, n) => sum + n.len, 0);
      assert.equal(length(after), length(before));
      assert.ok(after.length === before.length || after.length === before.length + 2);
      after.forEach((n, i) => i && assert.ok(n.at >= after[i - 1].at + after[i - 1].len));
    }
});

test('plucked strings are in tune and never click', () => {
  for (const kind of Object.keys(M.STRINGS))
    for (const midi of [39, 51, 63, 75]) {
      const y = M.string(kind, midi),
        name = `${kind} ${midi}`;
      assert.ok(y.every(Number.isFinite), name);
      assert.ok(Math.abs(y[0]) < 0.01 && Math.abs(y[y.length - 1]) < 0.01, `${name} clicks`);
      const peak = y.reduce((a, b) => Math.max(a, Math.abs(b)), 0);
      assert.ok(peak > 0.5 && peak <= 0.91, `${name} has peak ${peak}`);
      // compare the sound with itself many waves later: the shift that fits best gives the pitch
      const hz = 440 * Math.pow(2, (midi - 69) / 12),
        waves = Math.round(hz / 50),
        fit = (shift) => {
          let sum = 0;
          for (let i = 6000; i < 12000; i++) sum += y[i] * y[i + shift];
          return sum;
        },
        guess = Math.round((waves * M.RATE) / hz);
      let best = guess;
      for (let d = -12; d <= 12; d++) if (fit(guess + d) > fit(best)) best = guess + d;
      const [a, b, c] = [-1, 0, 1].map((d) => fit(best + d)),
        shift = best + (a - c) / (2 * (a - 2 * b + c)),
        cents = 1200 * Math.log2((waves * M.RATE) / shift / hz);
      assert.ok(Math.abs(cents) < 4, `${name} is ${cents.toFixed(1)} cents off`);
    }
});
