// ===================== MUSIC =====================
// The tunes of the game and the maths of its plucked strings. No sound comes out of this file: audio.js plays it.
//
// One tune evolves through the whole game. In Chapter 1 it is three notes. Then it is copied and changed,
// chapter by chapter, until the finale plays all of it. Its first notes are a well-known opening phrase of the
// evening raga Yaman, and because it is written in steps of a scale, it works in every chapter's scale.
const MUSIC = (function () {
  'use strict';

  // scale: semitones above the root.
  // chords: four bars each, as scale steps. The parts of `form` say which row (A or B) they stand on.
  // seat: the home note of each player, as a MIDI number.
  // tunes: four bars of `step:length`. 0 is the home note, _ is a rest, and 16 is a whole bar.
  // form: who plays what, four bars at a time. '*' is a slowly broken chord. An empty part is a rest for the ear.
  // drone: the four strings of the tanpura, as scale steps.
  // level: evens out the loudness between chapters. pad, bass, glint and drum: see the voices in audio.js.
  const SCORE = {
    title: {
      root: 50,
      bpm: 56,
      scale: [0, 2, 4, 6, 7, 9, 11],
      chords: { A: [0, 1, 5, 0], B: [5, 2, 0, 4] },
      drone: [4, 7, 7, 0],
      seat: { sitar: 62, kamancheh: 62 },
      tunes: {
        a: '-1:4 1:4 2:8 | 3:4 2:4 1:8 | -1:4 1:4 0:8 | _:16',
        b: '2:4 4:4 5:8 | 4:6 3:2 2:8 | 1:4 -1:4 0:8 | _:16',
      },
      form: [
        ['A', { sitar: 'a' }],
        ['B', { kamancheh: 'b' }],
        ['A', {}],
        ['A', { kamancheh: 'a' }],
        ['B', { sitar: 'b' }],
        ['A', {}],
      ],
      level: 1.08,
      pad: 'glass',
      bass: 'sine',
      glint: 'bell',
      drum: null,
    },
    // Three notes and an answer: the smallest tune there is.
    soup: {
      root: 50,
      bpm: 60,
      scale: [0, 2, 4, 6, 7, 9, 11],
      chords: { A: [0, 0, 5, 0], B: [0, 1, 4, 0] },
      drone: [4, 7, 7, 0],
      seat: { sitar: 62, kamancheh: 62 },
      tunes: {
        a: '-1:4 1:4 2:8 | _:16 | -1:4 1:4 0:8 | _:16',
        b: '2:8 3:4 2:4 | 1:16 | -1:8 1:8 | 0:16',
      },
      form: [
        ['A', { sitar: 'a' }],
        ['B', { kamancheh: 'b' }],
        ['A', { sitar: 'a' }],
        ['A', {}],
      ],
      level: 1.18,
      pad: 'glass',
      bass: 'sine',
      glint: 'drop',
      drum: 'heart',
    },
    // One player hands its phrase to the other, like a gene that jumps from cell to cell.
    swap: {
      root: 40,
      bpm: 64,
      scale: [0, 1, 3, 5, 7, 8, 10],
      chords: { A: [0, 5, 1, 0], B: [2, 0, 1, 0] },
      drone: [3, 7, 7, 0],
      seat: { sitar: 52, kamancheh: 64, santur: 64 },
      tunes: {
        a: '-1:4 1:4 2:8 | _:16 | 3:4 2:4 1:8 | _:16',
        A: '_:16 | -1:4 1:4 2:8 | _:16 | 1:4 -1:4 0:8',
        b: '4:4 3:4 2:8 | _:16 | 3:4 2:4 1:8 | _:16',
        B: '_:16 | 4:4 3:4 2:8 | _:16 | 1:4 2:4 0:8',
      },
      form: [
        ['A', { sitar: 'a', kamancheh: 'A' }],
        ['B', { sitar: 'b', kamancheh: 'B' }],
        ['A', {}],
        ['A', { sitar: 'a', kamancheh: 'A' }],
        ['A', { santur: '*' }],
      ],
      level: 1.2,
      pad: 'warm',
      bass: 'sine',
      glint: 'santur',
      drum: 'daf',
    },
    // The tune grows an ending that it never had.
    nitro: {
      root: 45,
      bpm: 63,
      scale: [0, 2, 3, 5, 7, 9, 10],
      chords: { A: [0, 6, 3, 4], B: [2, 6, 4, 0] },
      drone: [4, 7, 7, 0],
      seat: { ney: 69, santur: 57, sitar: 57 },
      tunes: {
        a: '-1:4 1:4 2:8 | 3:4 2:4 1:8 | -1:4 1:4 0:8 | 4:4 3:4 4:8',
        b: '6:4 5:4 4:8 | 5:4 4:4 3:8 | 4:4 2:4 1:8 | 0:16',
      },
      form: [
        ['A', { santur: '*' }],
        ['A', { ney: 'a', santur: '*' }],
        ['B', { ney: 'b' }],
        ['A', { sitar: 'a' }],
        ['B', { sitar: 'b', ney: 'b' }],
        ['A', {}],
      ],
      level: 0.95,
      pad: 'hollow',
      bass: 'sine',
      glint: 'bell',
      drum: 'heart',
    },
    // The scale of the natural overtones, for a sky that nobody had seen before.
    oxygen: {
      root: 43,
      bpm: 60,
      scale: [0, 2, 4, 6, 7, 9, 10],
      chords: { A: [0, 1, 4, 0], B: [5, 4, 1, 0] },
      drone: [4, 7, 7, 0],
      seat: { kamancheh: 67, santur: 67, sitar: 55 },
      tunes: {
        a: '-1:4 1:4 2:8 | 5:4 4:4 3:8 | 4:4 2:4 1:8 | 0:16',
        b: '7:6 6:2 5:8 | 4:4 5:4 6:8 | 5:4 4:4 3:8 | 2:8 1:8',
      },
      form: [
        ['A', { santur: '*' }],
        ['A', { kamancheh: 'a', santur: '*' }],
        ['B', { kamancheh: 'b' }],
        ['A', { sitar: 'a' }],
        ['B', { santur: '*' }],
      ],
      level: 1.05,
      pad: 'hollow',
      bass: 'sine',
      glint: 'drop',
      drum: 'heart',
    },
    // One tune inside the other: the kamancheh plays it at half speed, and the sitar lives in its long notes.
    merger: {
      root: 41,
      bpm: 60,
      scale: [0, 2, 4, 5, 7, 9, 11],
      chords: { A: [4, 0, 3, 4], B: [2, 5, 0, 0] },
      drone: [4, 7, 7, 0],
      seat: { kamancheh: 65, sitar: 65 },
      tunes: {
        a: '-1:8 1:8 | 2:16 | 3:8 2:8 | 1:16',
        A: '-1:4 1:4 2:8 | 3:4 2:4 1:8 | -1:4 1:4 0:8 | 4:4 5:4 4:8',
        b: '-1:8 1:8 | 0:16 | 4:8 5:8 | 4:16',
        B: '2:4 4:4 4:8 | 5:4 4:4 2:8 | 1:4 2:4 4:8 | 2:4 1:4 0:8',
      },
      form: [
        ['A', { kamancheh: 'a' }],
        ['B', { kamancheh: 'b' }],
        ['A', { kamancheh: 'a', sitar: 'A' }],
        ['B', { kamancheh: 'b', sitar: 'B' }],
        ['A', { sitar: 'A' }],
        ['B', {}],
      ],
      level: 0.87,
      pad: 'warm',
      bass: 'sine',
      glint: 'bell',
      drum: 'heart',
    },
    // Players join one by one and hold on to each other, over an eight-beat tabla cycle (keherwa).
    together: {
      root: 48,
      bpm: 80,
      scale: [0, 2, 3, 5, 7, 9, 10],
      chords: { A: [0, 6, 2, 0], B: [3, 2, 3, 4] },
      drone: [4, 7, 7, 0],
      seat: { santur: 72, sitar: 60, kamancheh: 60 },
      tunes: {
        a: '-1:2 1:2 2:4 -1:2 1:2 2:4 | 3:2 2:2 1:4 3:2 2:2 1:4 | -1:2 1:2 2:4 3:2 2:2 1:4 | 0:8 _:8',
        A: '4:8 4:4 5:4 | 4:4 3:4 3:8 | 4:8 2:8 | 4:8 2:8',
        c: '4:16 | 3:16 | 4:8 6:8 | 7:16',
        b: '7:8 6:4 5:4 | 6:8 4:8 | 5:8 4:4 3:4 | 4:16',
      },
      form: [
        ['A', { santur: 'a' }],
        ['A', { santur: 'a', sitar: 'A' }],
        ['A', { santur: 'a', sitar: 'A', kamancheh: 'c' }],
        ['B', { kamancheh: 'b', santur: '*' }],
        ['B', { sitar: 'b' }],
      ],
      level: 0.9,
      pad: 'warm',
      bass: 'pluck',
      glint: 'santur',
      drum: 'tabla',
    },
    // Five notes and open air, as in the raga Bhupali.
    land: {
      root: 50,
      bpm: 66,
      scale: [0, 2, 4, 7, 9],
      chords: { A: [0, 1, 3, 0], B: [3, 0, 1, 0] },
      drone: [3, 5, 5, 0],
      seat: { ney: 74, sitar: 62, santur: 62 },
      tunes: {
        a: '-1:4 1:4 2:8 | 3:4 2:4 1:8 | -1:4 1:4 0:8 | _:16',
        b: '3:4 4:4 5:8 | 4:4 3:4 2:8 | 3:4 2:4 1:8 | 0:16',
      },
      form: [
        ['A', { ney: 'a' }],
        ['B', { sitar: 'b' }],
        ['A', { ney: 'a', santur: '*' }],
        ['B', { ney: 'b', santur: '*' }],
        ['A', {}],
      ],
      level: 0.85,
      pad: 'warm',
      bass: 'pluck',
      glint: 'santur',
      drum: 'shaker',
    },
    // The old tune, sad now, over the machines of a hospital.
    today: {
      root: 47,
      bpm: 72,
      scale: [0, 2, 3, 5, 7, 8, 10],
      chords: { A: [0, 4, 5, 0], B: [2, 3, 6, 0] },
      drone: [4, 7, 7, 0],
      seat: { kamancheh: 59, sitar: 59, santur: 71 },
      tunes: {
        a: '-1:4 1:4 2:8 | 3:4 2:4 1:8 | -1:4 1:4 0:8 | _:16',
        b: '4:8 5:4 4:4 | 3:8 2:8 | 3:4 2:4 1:8 | 0:16',
      },
      form: [
        ['A', {}],
        ['A', { kamancheh: 'a' }],
        ['B', { kamancheh: 'b' }],
        ['A', { sitar: 'a' }],
        ['B', { kamancheh: 'b', santur: '*' }],
      ],
      level: 1.25,
      pad: 'soft',
      bass: 'sine',
      glint: 'pulse',
      drum: 'ward',
    },
    finale: {
      root: 50,
      bpm: 63,
      scale: [0, 2, 4, 5, 7, 9, 11],
      chords: { A: [0, 4, 5, 0], B: [3, 0, 4, 0] },
      drone: [4, 7, 7, 0],
      seat: { sitar: 62, kamancheh: 62, ney: 74, santur: 62 },
      tunes: {
        a: '-1:4 1:4 2:8 | 3:4 2:4 1:8 | -1:4 1:4 0:8 | 4:4 5:4 4:8',
        b: '7:4 6:4 5:8 | 4:4 3:4 2:8 | 3:4 4:4 1:8 | 0:16',
      },
      form: [
        ['A', { sitar: 'a', santur: '*' }],
        ['B', { kamancheh: 'b', santur: '*' }],
        ['A', { ney: 'a', sitar: 'a' }],
        ['B', { ney: 'b', kamancheh: 'b', santur: '*' }],
        ['A', {}],
      ],
      level: 0.82,
      pad: 'warm',
      bass: 'sine',
      glint: 'bell',
      drum: 'heart',
    },
  };

  // a scale step as a MIDI number, counted from the home note `from`
  function pitch(scale, step, from) {
    const n = scale.length;
    return from + scale[((step % n) + n) % n] + 12 * Math.floor(step / n);
  }

  // Turns one player's four bars into notes: { at, len, step }, counted in sixteenths of a bar.
  function notes(song, row, name) {
    if (name === '*')
      return song.chords[row].flatMap((c, bar) =>
        [0, 2, 4, 2].map((d, i) => ({ at: bar * 16 + i * 4, len: 4, step: c + d })),
      );
    let at = 0;
    const out = [];
    for (const w of song.tunes[name].split(/[\s|]+/)) {
      const [step, len] = w.split(':');
      if (step !== '_') out.push({ at, len: +len, step: +step });
      at += +len;
    }
    return out;
  }

  // Copies are never perfect here either: one long note gets a quick visit to its neighbor and comes back.
  function mutate(list, random) {
    const long = list.filter((n) => n.len >= 8);
    if (!long.length) return list;
    const hit = long[Math.floor(random() * long.length)],
      q = hit.len / 4,
      side = random() < 0.5 ? 1 : -1;
    return list.flatMap((n) =>
      n !== hit
        ? [n]
        : [
            { at: n.at, len: q * 2, step: n.step },
            { at: n.at + q * 2, len: q, step: n.step + side },
            { at: n.at + q * 3, len: q, step: n.step },
          ],
    );
  }

  // ---------- plucked strings ----------
  // A plucked string is a stack of overtones that fade, the high ones first. What makes a sitar or a tanpura shimmer
  // is its flat, slightly curved bridge (jawari): the string grazes it, and that lights up a band of overtones
  // which slides down as the note rings.
  const RATE = 22050;
  const STRINGS = {
    // secs: how long a note rings. fade: seconds until the lowest overtone is down to a third. dull: how much faster
    // the high ones go. pick: where along the string it is plucked. buzz: how strong the sliding band is.
    // courses: strings per note, in cents, because a santur has several and they are never quite in tune.
    sitar: { secs: 3, fade: 1.4, dull: 0.09, pick: 0.11, tilt: 1.12, buzz: 0.62, courses: [0] },
    tanpura: { secs: 4.5, fade: 2.6, dull: 0.07, pick: 0.45, tilt: 1.5, buzz: 0.5, courses: [0] },
    santur: { secs: 2.6, fade: 0.9, dull: 0.16, pick: 0.17, tilt: 1.35, buzz: 0, courses: [-3, 3] },
  };
  function string(kind, midi) {
    const k = STRINGS[kind],
      f = 440 * Math.pow(2, (midi - 69) / 12),
      out = new Float32Array(Math.round(k.secs * RATE)),
      BLOCK = 256,
      top = Math.min(32, Math.floor(6500 / f));
    for (const cents of k.courses)
      for (let n = 1; n <= top; n++) {
        const hz = f * n * Math.pow(2, cents / 1200),
          w = (2 * Math.PI * hz) / RATE,
          turn = 2 * Math.cos(w),
          base = (Math.abs(Math.sin(n * Math.PI * k.pick)) + 0.05) / Math.pow(n, k.tilt),
          tau = k.fade / (1 + k.dull * (n - 1));
        // a sine wave without calling sin for every sample
        let a = -Math.sin(w),
          b = 0,
          was = base;
        for (let i = 0; i < out.length; i += BLOCK) {
          const t = (i + BLOCK) / RATE;
          let now = base * Math.exp(-t / tau);
          if (k.buzz) {
            const band = 3400 * Math.pow(0.25, Math.min(1, t / (k.secs * 0.6))),
              off = Math.log2(hz / band) / 0.6;
            now +=
              (k.buzz / Math.sqrt(top)) *
              Math.exp(-off * off - t / k.fade) *
              (1 - Math.exp(-t / 0.03));
          }
          if (i && now < 1.5e-4 && was < 1.5e-4) break; // too quiet to hear
          const rise = (now - was) / BLOCK;
          for (let j = i, end = Math.min(out.length, i + BLOCK); j < end; j++) {
            const y = turn * b - a;
            a = b;
            b = y;
            was += rise;
            out[j] += y * was;
          }
          was = now;
        }
      }
    // no clicks: a very short rise at the start, a soft end, and the same peak for every note
    let peak = 0;
    for (const y of out) peak = Math.max(peak, Math.abs(y));
    const up = RATE * 0.002,
      down = RATE * 0.25;
    for (let i = 0; i < out.length; i++)
      out[i] *= (0.9 / peak) * Math.min(1, i / up, (out.length - 1 - i) / down);
    return out;
  }
  // One recording-sized note serves its two neighbors as well: a bit faster is higher, a bit slower is lower.
  const nearest = (midi) => Math.round(midi / 3) * 3;

  return { SCORE, STRINGS, RATE, pitch, notes, mutate, string, nearest };
})();
if (typeof module !== 'undefined') module.exports = MUSIC;
