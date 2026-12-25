// ===================== SOUND =====================
// Everything you hear is made live with Web Audio: no recordings, no downloads. The tunes and the maths of the
// strings are in music.js. Here are the players: sitar, santur and tanpura (plucked), kamancheh and ney (sustained),
// a synth for chords and bass, and hand drums. The music thickens as danger rises (setTension). Sound effects are
// tuned to the chapter's scale. Quiet background sounds (PLACE) say where you are: the sea, a hot vent, open land,
// or inside a sick person.
(function (root) {
  'use strict';
  const AC = root.AudioContext || root.webkitAudioContext;
  const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const { SCORE, STRINGS, RATE } = MUSIC;

  const LOUD = 1.9; // make-up gain after the compressor. The limiter then stops loud moments from distorting.
  const OPEN = 0.72; // browsers turn a limiter's output up by about 3 dB, so this turns it back down
  let ctx = null,
    master,
    musicVol,
    ducks,
    song,
    fx,
    air,
    verb,
    echo,
    noiseBuf,
    timer = null;
  let vol = { music: 0.7, sfx: 0.8 },
    muted = false,
    cur = 'title',
    cfg = SCORE.title,
    tension = 0,
    step = 0,
    bar = 0,
    nextT = 0,
    soon = [], // strings to work out before they are needed
    due = [], // written notes that wait for their moment: [time, play]
    warming = null,
    place = 'title',
    bed = [],
    nextSpot = {};

  function build() {
    ctx = new AC();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.ratio.value = 4;
    comp.attack.value = 0.004;
    comp.release.value = 0.22;
    const makeUp = ctx.createGain();
    makeUp.gain.value = LOUD;
    const limit = ctx.createDynamicsCompressor();
    limit.threshold.value = -5;
    limit.knee.value = 0;
    limit.ratio.value = 20;
    limit.attack.value = 0.001;
    limit.release.value = 0.1;
    master = ctx.createGain();
    master.gain.value = muted ? 0 : OPEN;
    comp.connect(makeUp);
    makeUp.connect(limit);
    limit.connect(master);
    master.connect(ctx.destination);
    // reverb: a decaying burst of filtered noise as the impulse response
    const len = Math.floor(ctx.sampleRate * 2.8),
      ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const k = i / len;
        lp += (Math.random() * 2 - 1 - lp) * (0.7 - 0.55 * k);
        d[i] = lp * Math.pow(1 - k, 2.6);
      }
    }
    verb = ctx.createConvolver();
    verb.buffer = ir;
    const vg = ctx.createGain();
    vg.gain.value = 0.9;
    verb.connect(vg);
    vg.connect(comp);
    // dotted echo
    echo = ctx.createDelay(1.5);
    echo.delayTime.value = 0.4;
    const fb = ctx.createGain();
    fb.gain.value = 0.34;
    const ef = ctx.createBiquadFilter();
    ef.type = 'lowpass';
    ef.frequency.value = 2200;
    echo.connect(ef);
    ef.connect(fb);
    fb.connect(echo);
    ef.connect(comp);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 6, ctx.sampleRate); // long enough that you can't hear it loop
    const nd = noiseBuf.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    // music: song (fades when the era changes) > ducks (dips under big effects) > volume
    const end = { dry: comp, wet: verb, ec: echo };
    musicVol = makeBus(end, vol.music * 0.55);
    ducks = makeBus(musicVol);
    song = makeBus(ducks);
    fx = makeBus(end, vol.sfx * 0.8);
    enterPlace();
  }

  // A bus has three lanes: dry, reverb and echo. Fading or ducking a bus moves all three together.
  const LANES = ['dry', 'wet', 'ec'];
  function makeBus(to, v = 1) {
    const b = {};
    for (const k of LANES) {
      b[k] = ctx.createGain();
      b[k].gain.value = v;
      b[k].connect(to[k]);
    }
    return b;
  }
  function send(from, amount, to) {
    const s = ctx.createGain();
    s.gain.value = amount;
    from.connect(s);
    s.connect(to);
  }

  // one enveloped, panned output with optional sends
  function out(bus, t, peak, a, d, { pan = 0, wet = 0, ec = 0, hold = 0 } = {}) {
    const g = ctx.createGain();
    if (bus === song) peak *= cfg.level;
    g.gain.value = 0.0001; // silent until t. Without this, a note can click at full volume just before it fades in.
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(Math.max(0.0002, peak), t + a);
    if (hold) g.gain.setValueAtTime(Math.max(0.0002, peak), t + a + hold);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + hold + d);
    let o = g;
    if (ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan));
      g.connect(p);
      o = p;
    }
    o.connect(bus.dry);
    if (wet) send(o, wet, bus.wet);
    if (ec) send(o, ec, bus.ec);
    return g;
  }
  function osc(type, f, t, dur, dest, det = 0) {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    o.detune.value = det;
    o.connect(dest);
    o.start(t);
    o.stop(t + dur);
    return o;
  }
  function filt(type, f, q, dest) {
    const b = ctx.createBiquadFilter();
    b.type = type;
    b.frequency.value = f;
    b.Q.value = q;
    b.connect(dest);
    return b;
  }
  function noise(t, dur, dest) {
    const s = ctx.createBufferSource();
    s.buffer = noiseBuf;
    s.loop = true;
    s.connect(dest);
    s.start(t, Math.random() * 1.5);
    s.stop(t + dur);
    return s;
  }
  function fm(t, f, ratio, index, dur, dest) {
    const m = ctx.createOscillator(),
      mg = ctx.createGain(),
      c = ctx.createOscillator();
    m.frequency.value = f * ratio;
    mg.gain.value = 0;
    mg.gain.setValueAtTime(f * index, t);
    mg.gain.exponentialRampToValueAtTime(1, t + dur * 0.6);
    m.connect(mg);
    mg.connect(c.frequency);
    c.frequency.setValueAtTime(f, t);
    c.connect(dest);
    m.start(t);
    c.start(t);
    m.stop(t + dur);
    c.stop(t + dur);
    return c;
  }

  const note = (deg, oct = 0) => MUSIC.pitch(cfg.scale, deg, cfg.root) + 12 * oct;

  const PAD = {
    glass(t, f, d, v) {
      const g = out(song, t, v * 0.27, d * 0.4, d * 0.7, {
        wet: 0.8,
        pan: Math.random() * 0.8 - 0.4,
      });
      osc('sine', f, t, d * 1.2, g, -4);
      osc('sine', f * 2.001, t, d * 1.2, filt('lowpass', 1800, 0.3, g), 5);
    },
    warm(t, f, d, v) {
      const g = out(song, t, v * 0.42, d * 0.3, d * 0.75, {
        wet: 0.55,
        pan: Math.random() * 0.6 - 0.3,
      });
      const lp = filt('lowpass', 500 + tension * 900, 0.6, g);
      osc('triangle', f, t, d * 1.15, lp, -7);
      osc('sawtooth', f, t, d * 1.15, lp, 7);
    },
    soft(t, f, d, v) {
      const g = out(song, t, v * 0.36, d * 0.4, d * 0.7, {
        wet: 0.6,
        pan: Math.random() * 0.8 - 0.4,
      });
      const lp = filt('lowpass', 420, 0.5, g);
      lp.frequency.setValueAtTime(420, t);
      lp.frequency.linearRampToValueAtTime(800 + tension * 700, t + d * 0.6);
      osc('sawtooth', f, t, d * 1.15, lp, -8);
      osc('sawtooth', f, t, d * 1.15, lp, 8);
    },
    hollow(t, f, d, v) {
      const g = out(song, t, v * 0.34, d * 0.3, d * 0.75, {
        wet: 0.7,
        pan: Math.random() * 0.8 - 0.4,
      });
      const lp = filt('lowpass', 650 + tension * 700, 1, g);
      osc('square', f, t, d * 1.15, lp, -5);
      osc('triangle', f * 1.5, t, d * 1.15, lp, 4);
    },
  };
  // small synth notes that fill in as danger rises
  const GLINT = {
    bell(t, f, v, p) {
      fm(t, f, 3.01, 1.1, 1.6, out(song, t, v * 0.3, 0.004, 1.5, { pan: p, wet: 0.6, ec: 0.35 }));
    },
    drop(t, f, v, p) {
      const g = out(song, t, v * 0.42, 0.004, 0.42, { pan: p, wet: 0.6, ec: 0.5 });
      const o = osc('sine', f * 0.82, t, 0.5, g);
      o.frequency.exponentialRampToValueAtTime(f * 1.02, t + 0.07);
    },
    pulse(t, f, v, p) {
      const g = out(song, t, v * 0.26, 0.005, 0.24, { pan: p, wet: 0.35, ec: 0.4 });
      osc('triangle', f, t, 0.3, filt('lowpass', 1400 + tension * 1400, 1, g));
    },
    santur(t, f, v, p) {
      pluck('santur', t, 69 + 12 * Math.log2(f / 440), v * 0.5, { len: 0.7, pan: p, wet: 0.45 });
    },
  };

  // ---------- plucked strings ----------
  const ready = {}; // finished strings, kept for the whole visit
  function stringFor(kind, midi) {
    const at = MUSIC.nearest(midi),
      id = kind + at;
    if (!ready[id]) {
      ready[id] = { at, data: MUSIC.string(kind, at) };
    }
    return ready[id];
  }
  // len: seconds until the string is stopped. from: slide up or down from this note first (meend).
  function pluck(kind, t, midi, v, { len = STRINGS[kind].secs, pan = 0, wet = 0.4, from } = {}) {
    const it = stringFor(kind, midi),
      at = it.at,
      speed = (m) => Math.pow(2, (m - at) / 12),
      s = ctx.createBufferSource();
    len = Math.min(len, STRINGS[kind].secs / speed(midi) - 0.4);
    if (!it.buffer) {
      it.buffer = ctx.createBuffer(1, it.data.length, RATE);
      it.buffer.getChannelData(0).set(it.data);
      it.data = null;
    }
    s.buffer = it.buffer;
    s.playbackRate.value = speed(midi);
    if (from !== undefined) {
      s.playbackRate.setValueAtTime(speed(from), t);
      s.playbackRate.setValueAtTime(speed(from), t + 0.07);
      s.playbackRate.exponentialRampToValueAtTime(speed(midi), t + 0.24);
    }
    s.connect(out(song, t, v, 0.002, 0.35, { hold: len, pan, wet, ec: 0.12 }));
    s.start(t);
    s.stop(t + len + 0.4);
  }

  // ---------- bowed and blown ----------
  // The kamancheh is a small, round, bowed fiddle with a skin top, and the ney is a reed flute. A bow or a breath
  // carries several notes, so one voice slides through them until the next rest.
  const SING = {
    // tone: [wave, times the pitch, loudness]. air: bow or breath noise [Hz, Q, loudness]. rise: seconds to full tone.
    // shake: vibrato in cents and per second. body: where the instrument itself rings [Hz, gain in dB, Q].
    kamancheh: {
      tone: [['sawtooth', 1, 0.2]],
      air: [2600, 0.7, 0.012],
      rise: 0.22,
      shake: [15, 5.4],
      body: [
        [430, 7, 1.6],
        [1050, 5, 2.2],
        [2500, 3, 2],
      ],
      top: 3800,
      grace: 0.6,
      pan: 0.22,
    },
    ney: {
      tone: [
        ['sine', 1, 0.3],
        ['triangle', 1, 0.12],
        ['sine', 2, 0.05],
      ],
      air: [1500, 0.8, 0.05],
      rise: 0.16,
      shake: [11, 4.6],
      body: [[900, 3, 1]],
      top: 5000,
      pan: -0.15,
    },
  };
  function sing(who, t, list, v) {
    const k = SING[who],
      last = list[list.length - 1],
      end = last.t + last.len,
      dur = end - t,
      g = out(song, t, v, k.rise, 0.45, {
        hold: Math.max(0.05, dur - k.rise - 0.1),
        pan: k.pan,
        wet: 0.55,
        ec: 0.1,
      });
    const open = filt('lowpass', k.top, 0.4, g); // soft at first, then the tone opens
    open.frequency.setValueAtTime(k.top * 0.35, t);
    open.frequency.linearRampToValueAtTime(k.top, t + k.rise * 2);
    let to = open;
    for (const [f, gain, q] of k.body) {
      to = filt('peaking', f, q, to);
      to.gain.value = gain;
    }
    const bow = ctx.createGain();
    bow.gain.value = 0.9;
    bow.connect(to);
    const wave = ctx.createOscillator(),
      depth = ctx.createGain();
    wave.frequency.value = k.shake[1] * (0.94 + Math.random() * 0.12);
    depth.gain.value = 0;
    wave.connect(depth);
    const tones = k.tone.map(([type, times, loud]) => {
      const lane = ctx.createGain();
      lane.gain.value = loud;
      lane.connect(bow);
      const o = osc(type, mtof(list[0].midi) * times, t, dur + 0.6, lane);
      depth.connect(o.detune);
      return [o.frequency, times];
    });
    const glide = (f, at, over) => {
      for (const [p, times] of tones) {
        p.setValueAtTime(f[0] * times, at);
        p.exponentialRampToValueAtTime(f[1] * times, at + over);
      }
    };
    list.forEach((n, i) => {
      const f = mtof(n.midi),
        before = i && mtof(list[i - 1].midi);
      if (!i)
        glide([f * 0.975, f], t, 0.12); // the finger finds its place
      else {
        glide([before, f], n.t - 0.04, Math.abs(n.midi - list[i - 1].midi) > 4 ? 0.05 : 0.09); // big jumps are quicker
        // a quick touch of the note above on the way down, as Persian players do
        if (k.grace && n.midi < list[i - 1].midi && n.len > 0.7 && Math.random() < k.grace) {
          glide([f, mtof(n.up)], n.t + 0.09, 0.03);
          glide([mtof(n.up), f], n.t + 0.17, 0.04);
        }
      }
      // every note swells and sinks a little, and the next one leans in again
      bow.gain.setValueAtTime(i ? 0.72 : 0.9, n.t);
      bow.gain.linearRampToValueAtTime(1.08, n.t + n.len * 0.45);
      bow.gain.linearRampToValueAtTime(0.72, n.t + n.len - 0.01);
      // long notes start plain, then begin to sway
      depth.gain.setValueAtTime(0, n.t);
      if (n.len > 0.7) {
        depth.gain.setValueAtTime(0, n.t + 0.3);
        depth.gain.linearRampToValueAtTime(k.shake[0], n.t + Math.min(1.1, n.len));
      }
    });
    wave.start(t);
    wave.stop(end + 0.6);
    const [hz, q, loud] = k.air,
      hiss = ctx.createGain();
    hiss.gain.value = loud;
    hiss.connect(bow);
    noise(t, dur + 0.6, filt('bandpass', hz, q, hiss));
  }

  const BASS = {
    sine(t, f, d, v) {
      osc('sine', f, t, d + 0.1, out(song, t, v * 0.7, 0.03, d));
    },
    pluck(t, f, d, v) {
      const g = out(song, t, v * 0.7, 0.008, Math.min(d, 0.7));
      osc('triangle', f, t, 0.9, filt('lowpass', 600, 0.7, g));
    },
  };
  function kick(t, v, f = 52) {
    const g = out(song, t, v, 0.003, 0.26);
    const o = osc('sine', f * 2.4, t, 0.32, g);
    o.frequency.exponentialRampToValueAtTime(f, t + 0.07);
    // a short knock on top, because phone speakers can't play the low part
    osc('triangle', f * 6, t, 0.08, out(song, t, v * 0.4, 0.001, 0.06));
  }
  function hat(t, v, f = 7500, d = 0.05) {
    noise(
      t,
      d + 0.02,
      filt('highpass', f, 0.7, out(song, t, v, 0.002, d, { pan: Math.random() * 0.6 - 0.3 })),
    );
  }
  // the ringing right hand of a tabla, tuned to the home note
  function tak(t, v, bright = 1) {
    const f = mtof(near(cfg.root, 60)),
      g = out(song, t, v, 0.002, 0.28, { pan: 0.12, wet: 0.3 });
    osc('sine', f, t, 0.32, g);
    osc('sine', f * 2.01, t, 0.32, out(song, t, v * 0.35 * bright, 0.001, 0.13, { wet: 0.3 }));
    noise(t, 0.04, filt('bandpass', 2400, 1, out(song, t, v * 0.3 * bright, 0.001, 0.025)));
  }
  // the deep left hand: the heel of the palm bends the tone up
  function dhum(t, v) {
    const o = osc('sine', 92, t, 0.5, out(song, t, v, 0.004, 0.42, { pan: -0.12 }));
    o.frequency.linearRampToValueAtTime(74, t + 0.08);
    o.frequency.linearRampToValueAtTime(98, t + 0.34);
    osc('triangle', 210, t, 0.1, out(song, t, v * 0.3, 0.002, 0.07)); // for phone speakers
  }
  const DRUM = {
    // silent until there's danger
    heart(s, t) {
      if (tension > 0.3) {
        if (s === 0) kick(t, 0.42 * tension + 0.08);
        if (s === 3) kick(t, 0.26 * tension + 0.05);
        if (tension > 0.65 && s === 8) kick(t, 0.3);
        if (tension > 0.65 && s === 11) kick(t, 0.18);
      }
    },
    // a frame drum with small rings inside its rim
    daf(s, t) {
      const ring = (v) => hat(t, v, 5200, 0.12);
      if (s === 0) (kick(t, 0.2 + 0.2 * tension, 62), ring(0.02));
      if (s === 6 || s === 12) (kick(t, 0.07 + 0.1 * tension, 118), ring(0.02));
      if (tension > 0.5 && (s === 8 || s === 14)) (kick(t, 0.2, 84), ring(0.03));
      if (tension > 0.6 && s % 4 === 2) ring(0.03);
    },
    // keherwa, the eight-beat cycle: dha ge na ti, na ka dhin na
    tabla(s, t) {
      const v = 0.75 + 0.5 * tension;
      if (s === 0) (dhum(t, 0.26 * v), tak(t, 0.13 * v));
      if (s === 2) dhum(t, 0.13 * v);
      if (s === 4 || s === 8 || s === 14) tak(t, 0.11 * v);
      if (s === 6 || s === 10) tak(t, 0.045 * v, 1.6);
      if (s === 12) (dhum(t, 0.18 * v), tak(t, 0.09 * v));
      if (tension > 0.5 && s % 2 === 1) tak(t, 0.03, 1.6);
    },
    shaker(s, t) {
      if (s % 4 === 0) hat(t, s === 8 ? 0.03 : 0.016, 5200, 0.09);
      if (tension > 0.4 && s % 4 === 2) hat(t, 0.03, 5200, 0.07);
      if (s === 0) dhum(t, 0.12 + 0.2 * tension);
      if (s === 10) dhum(t, 0.06 + 0.16 * tension);
    },
    // a hospital at night: the monitor, and more machines when it gets serious
    ward(s, t) {
      if (s === 0)
        osc(
          'sine',
          mtof(near(cfg.root, 78)),
          t,
          0.14,
          out(song, t, 0.03, 0.004, 0.11, { ec: 0.2 }),
        );
      if (tension > 0.3 && s % 8 === 0) kick(t, 0.12 + 0.2 * tension, 50);
      if (tension > 0.55 && s % 4 === 2) hat(t, 0.04);
    },
  };

  // Chords stay inside one octave from middle C, so they move smoothly and phone speakers can play them.
  const near = (m, low) => low + ((((m - low) % 12) + 12) % 12); // the same note in the octave above `low`
  const chord = (deg) => [0, 2, 4].map((k) => near(note(deg + k), 60));
  const LOUDNESS = { sitar: 0.42, santur: 0.14, kamancheh: 0.64, ney: 0.36 };
  const SEAT = { sitar: -0.28, santur: 0.36 };
  // Gives each player its four bars. From the second time round, each part is a copy with one small mistake.
  function playPart(row, who, t, sp, copied) {
    for (const [name, tune] of Object.entries(who)) {
      const written = MUSIC.notes(cfg, row, tune),
        list = (copied && tune !== '*' ? MUSIC.mutate(written, Math.random) : written).map((n) => ({
          t: t + n.at * sp,
          len: n.len * sp,
          midi: MUSIC.pitch(cfg.scale, n.step, cfg.seat[name]),
          up: MUSIC.pitch(cfg.scale, n.step + 1, cfg.seat[name]),
        })),
        v = LOUDNESS[name];
      if (SING[name]) {
        for (let i = 0; i < list.length;) {
          let j = i + 1;
          while (j < list.length && list[j].t - list[j - 1].t - list[j - 1].len < 0.01) j++;
          const slur = list.slice(i, j);
          due.push([slur[0].t, () => sing(name, slur[0].t, slur, v)]);
          i = j;
        }
      } else
        list.forEach((n, i) => {
          const soft = v * (tune === '*' ? 0.6 : 1) * (0.88 + Math.random() * 0.2),
            slow = n.len > sp * 6,
            close = i && Math.abs(n.midi - list[i - 1].midi) < 5,
            pan = SEAT[name];
          // a plucked string rings on a little under the next note, and a slow one gets to ring out
          const how = {
            len: slow ? undefined : n.len + 0.15,
            pan,
            wet: 0.45,
            from:
              name === 'sitar' && slow && close && Math.random() < 0.6
                ? list[i - 1].midi
                : undefined,
          };
          due.push([n.t, () => pluck(name, n.t, n.midi, soft, how)]);
          // the sitar's two high side strings (chikari) keep a slow note company
          if (name === 'sitar' && slow)
            for (const q of [4, 6]) {
              const at = n.t + q * sp;
              due.push([
                at,
                () => pluck('sitar', at, near(cfg.root, 69), v * 0.2, { len: 1, pan, wet: 0.6 }),
              ]);
            }
        });
    }
    due.sort((a, b) => a[0] - b[0]);
  }
  function tick16(s, t, sp) {
    const turn = Math.floor(bar / 4),
      [row, who] = cfg.form[turn % cfg.form.length],
      deg = cfg.chords[row][bar % 4],
      barLen = sp * 16,
      low = note(deg, -1) < 28 ? note(deg, 0) : note(deg, -1);
    if (s === 0) {
      if (bar % 4 === 0) playPart(row, who, t, sp, turn >= cfg.form.length);
      chord(deg).forEach((m, i) => PAD[cfg.pad](t + i * 0.04, mtof(m), barLen, 0.24));
      if (tension > 0.55) PAD.soft(t, mtof(cfg.root) * 1.02, barLen, 0.12 * tension); // a slightly sour low note when things get bad
      BASS[cfg.bass](t, mtof(low), barLen * 0.5, 0.34);
    }
    // the tanpura: four open strings, over and over
    if (s % 4 === 0)
      pluck(
        'tanpura',
        t,
        near(MUSIC.pitch(cfg.scale, cfg.drone[s / 4], cfg.root), s === 12 ? 38 : 48),
        0.06,
        {
          pan: (s / 4 - 1.5) * 0.12,
          wet: 0.5,
        },
      );
    if (tension > 0.35 && (s === 8 || s === 11)) BASS[cfg.bass](t, mtof(low), sp * 3, 0.26);
    // broken chords fill in as danger rises
    if (
      tension > 0.25 &&
      s % (tension > 0.6 ? 2 : 4) === (tension > 0.6 ? 0 : 2) &&
      Math.random() < 0.45 + tension * 0.4
    )
      GLINT[cfg.glint](
        t,
        mtof(near(note(deg + [0, 2, 4, 2][(s >> 1) % 4]), 67)),
        0.2 + 0.14 * tension,
        (((s >> 1) % 4) - 1.5) * 0.4,
      );
    if (cfg.drum) DRUM[cfg.drum](s, t);
  }
  // Working out a string takes a moment. So it happens ahead of time, in the order they are needed, one string at a
  // time with a pause in between. The first ones are done while the title screen waits for a tap.
  function warm() {
    warming = null;
    if (muted || !vol.music) return; // nobody is listening
    const [, kind, midi] = soon.shift() || [];
    if (!kind) return;
    stringFor(kind, midi);
    while (soon.length && ready[soon[0][1] + MUSIC.nearest(soon[0][2])]) soon.shift();
    warming = setTimeout(warm, 40);
  }
  function prepare() {
    due = [];
    const want = cfg.drone.map((d, i) => [
      i * 4,
      'tanpura',
      near(MUSIC.pitch(cfg.scale, d, cfg.root), i === 3 ? 38 : 48),
    ]);
    cfg.form.forEach(([row, who], part) => {
      for (const [name, tune] of Object.entries(who))
        if (STRINGS[name])
          for (const n of MUSIC.notes(cfg, row, tune))
            want.push([part * 64 + n.at, name, MUSIC.pitch(cfg.scale, n.step, cfg.seat[name])]);
    });
    soon = want
      .sort((a, b) => a[0] - b[0])
      .filter(([, kind, m]) => !ready[kind + MUSIC.nearest(m)]);
    if (!warming) warming = setTimeout(warm, ctx ? 0 : 500);
  }
  function pump() {
    if (!ctx || ctx.state !== 'running') return;
    const sp = 60 / cfg.bpm / 4;
    if (nextT < ctx.currentTime - 0.2) nextT = ctx.currentTime + 0.05; // tab was asleep: skip ahead, do not machine-gun
    while (nextT < ctx.currentTime + 0.16) {
      if (vol.music > 0) {
        tick16(step, nextT + (step % 2 ? sp * 0.06 : 0), sp);
        if (PLACE[place].heart) heart(step, nextT);
      }
      nextT += sp;
      if (++step === 16) {
        step = 0;
        bar++;
      }
    }
    while (due.length && due[0][0] < ctx.currentTime + 0.16) {
      const [at, play] = due.shift();
      if (at > ctx.currentTime - 0.1 && vol.music > 0) play();
    }
    if (vol.music > 0) playSpots();
  }
  // ---------- background sounds ----------
  // bed: layers of filtered noise that never stop. Each is [filter, Hz, Q, loudness, seconds per swell,
  // how much louder it gets at full danger, pan].
  // spots: small one-off sounds, with the usual number of seconds between them. Danger makes them come faster.
  const AIR = 2.6; // how loud the background is: about 12 dB under the music
  const SEA = [
    ['lowpass', 520, 0.4, 0.07, 9, 0, -0.3],
    ['bandpass', 950, 0.6, 0.03, 13, 0, 0.4],
  ];
  const PLACE = {
    title: { bed: SEA, spots: { bubbles: 6 } },
    lab: { bed: [['bandpass', 420, 0.8, 0.08, 17, 0, 0]], spots: { glass: 9, bubbles: 11 } },
    soup: { bed: SEA, spots: { bubbles: 4 } },
    // hot vents: a rumble, and a hiss that grows as the water comes to a boil
    swap: {
      bed: [
        ['lowpass', 420, 1.5, 0.09, 7, 0.6, 0],
        ['bandpass', 1700, 0.7, 0.012, 5, 3, 0.3],
      ],
      spots: { gloop: 3, crackle: 4 },
    },
    // lightning is one of nature's few other ways to make nitrogen usable
    nitro: { bed: SEA, spots: { bubbles: 5, thunder: 26 } },
    // the bubbles are the oxygen
    oxygen: { bed: SEA, spots: { fizz: 3, bubbles: 9 } },
    merger: { bed: [['lowpass', 520, 0.6, 0.1, 12, 0, 0]], spots: { gloop: 4, bubbles: 10 } },
    together: { bed: SEA, spots: { bubbles: 6, swish: 9 } },
    // wind and a trickle of water, and no birds or insects: there weren't any yet
    land: {
      bed: [
        ['bandpass', 480, 1.1, 0.11, 8, 0.3, -0.4],
        ['bandpass', 820, 1.6, 0.05, 5, 0.6, 0.5],
      ],
      spots: { trickle: 4 },
    },
    // inside a sick person: blood flow, and a heartbeat that keeps time with the music
    today: { bed: [['lowpass', 480, 0.8, 0.08, 6, 0.4, 0]], spots: {}, heart: true },
    finale: {
      bed: [
        ['lowpass', 700, 0.4, 0.09, 8, 0, -0.3],
        ['bandpass', 1300, 0.5, 0.03, 8, 0, 0.3],
      ],
      spots: { bubbles: 9 },
    },
  };
  function drip(t, from, to, dur, v, o) {
    const w = osc('sine', from, t, dur + 0.05, out(air, t, v, 0.004, dur, o));
    w.frequency.exponentialRampToValueAtTime(to, t + dur * 0.8);
  }
  const rand = (a, b) => a + Math.random() * (b - a);
  const SPOT = {
    bubbles(t) {
      const pan = rand(-0.8, 0.8);
      for (let i = 0, n = 2 + Math.floor(rand(0, 4)); i < n; i++) {
        const f = rand(380, 900);
        drip(t + i * rand(0.07, 0.13), f, f * 1.7, 0.09, rand(0.05, 0.1), { pan, wet: 0.4 });
      }
    },
    gloop(t) {
      const f = rand(190, 280);
      drip(t, f, f * 2, 0.2, 0.13, { pan: rand(-0.7, 0.7), wet: 0.5 });
    },
    fizz(t) {
      const pan = rand(-0.7, 0.7);
      for (let i = 0; i < 14; i++) {
        const f = rand(1300, 2900);
        drip(t + rand(0, 1.3), f, f * 1.3, 0.04, rand(0.015, 0.04), { pan, wet: 0.3 });
      }
    },
    trickle(t) {
      const pan = rand(0.1, 0.7);
      for (let i = 0; i < 9; i++) {
        const f = rand(600, 1500);
        drip(t + i * 0.11 + rand(0, 0.08), f, f * 1.25, 0.05, rand(0.02, 0.05), { pan, wet: 0.35 });
      }
    },
    crackle(t) {
      const pan = rand(-0.7, 0.7);
      for (let i = 0; i < 6; i++) {
        const q = t + rand(0, 0.5);
        noise(
          q,
          0.05,
          filt('bandpass', rand(1400, 3200), 2, out(air, q, 0.16, 0.002, 0.03, { pan })),
        );
      }
    },
    thunder(t) {
      const lp = filt(
        'lowpass',
        600,
        0.6,
        out(air, t, 0.2, 0.5, 4, { pan: rand(-0.6, 0.6), wet: 0.6 }),
      );
      lp.frequency.setValueAtTime(600, t);
      lp.frequency.exponentialRampToValueAtTime(180, t + 4);
      noise(t, 4.6, lp);
    },
    // something big swims past
    swish(t) {
      const bp = filt(
        'bandpass',
        300,
        1.2,
        out(air, t, 0.24, 0.8, 1.1, { pan: rand(-0.7, 0.7), wet: 0.4 }),
      );
      bp.frequency.setValueAtTime(300, t);
      bp.frequency.linearRampToValueAtTime(800, t + 0.8);
      bp.frequency.linearRampToValueAtTime(280, t + 1.8);
      noise(t, 2, bp);
    },
    glass(t) {
      const f = mtof(note(pick([0, 2, 4, 7]), 3));
      fm(t, f, 2.76, 0.6, 0.9, out(air, t, 0.035, 0.002, 0.8, { pan: rand(-0.6, 0.6), wet: 0.7 }));
    },
  };
  // lub-dub, plus a push of blood. Twice a bar when it's calm, four times when it isn't.
  function heart(s, t) {
    if (s % (tension > 0.55 ? 4 : 8)) return;
    for (const [d, f, v] of [
      [0, 170, 0.15],
      [0.17, 215, 0.1],
    ]) {
      const w = osc(
        'triangle',
        f * 1.6,
        t + d,
        0.16,
        out(air, t + d, v, 0.006, 0.12, { wet: 0.2 }),
      );
      w.frequency.exponentialRampToValueAtTime(f, t + d + 0.06);
    }
    noise(t, 0.5, filt('bandpass', 520, 0.8, out(air, t + 0.02, 0.06, 0.09, 0.32)));
  }
  function enterPlace() {
    const t = ctx.currentTime,
      old = air,
      oldBed = bed;
    if (old) {
      for (const k of LANES) old[k].gain.setTargetAtTime(0, t, 0.5);
      for (const l of oldBed) l.nodes.forEach((n) => n.stop(t + 3));
      setTimeout(() => LANES.forEach((k) => old[k].disconnect()), 3500);
    }
    air = makeBus(ducks, 0);
    for (const k of LANES) air[k].gain.setTargetAtTime(AIR, t, 0.9);
    bed = PLACE[place].bed.map(([type, f, q, v, every, hot, pan]) => {
      const level = ctx.createGain(),
        swell = ctx.createGain(),
        src = ctx.createBufferSource(),
        lfo = ctx.createOscillator(),
        depth = ctx.createGain();
      let o = swell;
      if (ctx.createStereoPanner) {
        o = ctx.createStereoPanner();
        o.pan.value = pan;
        swell.connect(o);
      }
      o.connect(air.dry);
      src.buffer = noiseBuf;
      src.loop = true;
      src.connect(filt(type, f, q, level));
      level.gain.value = v * (1 + hot * tension);
      level.connect(swell);
      swell.gain.value = 0.7; // swells between 0.4 and 1
      depth.gain.value = 0.3;
      lfo.frequency.value = 1 / every;
      lfo.connect(depth);
      depth.connect(swell.gain);
      src.start(t, rand(0, 5));
      lfo.start(t);
      return { nodes: [src, lfo], level, v, hot };
    });
    nextSpot = {};
    for (const [k, every] of Object.entries(PLACE[place].spots))
      nextSpot[k] = t + rand(0.3, 1) * every;
  }
  function playSpots() {
    const t = ctx.currentTime;
    for (const [k, every] of Object.entries(PLACE[place].spots)) {
      if (t < nextSpot[k]) continue;
      SPOT[k](t + 0.02);
      nextSpot[k] = t + (every * rand(0.5, 1.5)) / (1 + tension);
    }
  }

  // dip the music under a big effect: hold it down, then bring it back by `time`
  function duck(amount = 0.45, time = 0.9, hold = 0.04) {
    const t = ctx.currentTime;
    for (const k of LANES) {
      const g = ducks[k].gain;
      g.cancelScheduledValues(t);
      g.setValueAtTime(g.value, t);
      g.linearRampToValueAtTime(amount, t + 0.04);
      if (hold > 0.04) g.setValueAtTime(amount, t + hold);
      g.linearRampToValueAtTime(1, t + time);
    }
  }

  // ---------- sound effects ----------
  const S = (t, peak, a, d, o) => out(fx, t, peak, a, d, o);
  // the era's notes, moved up an octave in the deepest eras so that phone speakers can play them
  const tone = (deg, oct) => note(deg, oct) + near(cfg.root, 46) - cfg.root;
  const SFX = {
    tap(t) {
      const o = osc('sine', 620, t, 0.08, S(t, 0.22, 0.002, 0.06));
      o.frequency.exponentialRampToValueAtTime(880, t + 0.05);
    },
    back(t) {
      const o = osc('sine', 620, t, 0.1, S(t, 0.2, 0.002, 0.07));
      o.frequency.exponentialRampToValueAtTime(400, t + 0.06);
    },
    nope(t) {
      osc('square', 233, t, 0.2, filt('lowpass', 1500, 1, S(t, 0.26, 0.004, 0.14)));
      osc('square', 208, t + 0.09, 0.2, filt('lowpass', 1500, 1, S(t + 0.09, 0.26, 0.004, 0.14)));
    },
    grow(t, n = 6) {
      n = Math.min(12, Math.max(3, n));
      for (let i = 0; i < n; i++) {
        const q = t + i * 0.042 + Math.random() * 0.02,
          f = mtof(tone((i % 5) * 2, 1)) * (1 + Math.random() * 0.01);
        const o = osc(
          'sine',
          f * 0.6,
          q,
          0.16,
          S(q, 0.26, 0.004, 0.13, { pan: Math.random() * 1.4 - 0.7, wet: 0.25 }),
        );
        o.frequency.exponentialRampToValueAtTime(f * 1.6, q + 0.1);
      }
    },
    share(t) {
      for (let i = 0; i < 6; i++) {
        const q = t + i * 0.06;
        fm(
          q,
          mtof(tone(i % 2 ? 6 - i : i + 3, 2)),
          2,
          2.4,
          0.22,
          S(q, 0.14, 0.003, 0.18, { pan: i % 2 ? 0.7 : -0.7, wet: 0.35, ec: 0.25 }),
        );
      }
      const g = S(t, 0.09, 0.15, 0.4, { wet: 0.3 });
      const b = filt('bandpass', 500, 3, g);
      b.frequency.linearRampToValueAtTime(3000, t + 0.45);
      noise(t, 0.6, b);
    },
    mutate(t) {
      for (let i = 0; i < 9; i++) {
        const q = t + i * 0.045;
        osc(
          pick(['square', 'sawtooth']),
          mtof(tone(Math.floor(Math.random() * 12), 1)) * (Math.random() < 0.3 ? 1.06 : 1),
          q,
          0.07,
          filt(
            'bandpass',
            900 + Math.random() * 1800,
            2,
            S(q, 0.6, 0.002, 0.07, { pan: Math.random() * 2 - 1, wet: 0.25 }),
          ),
        );
      }
      const g = S(t, 0.16, 0.02, 0.5, { wet: 0.3 });
      const o = osc('sawtooth', 70, t, 0.55, filt('lowpass', 1400, 6, g));
      o.frequency.linearRampToValueAtTime(210, t + 0.45);
    },
    shelter(t) {
      [0, 2, 4].forEach((d, i) => {
        const g = S(t + i * 0.05, 0.16, 0.1, 0.7, { wet: 0.5 });
        const lp = filt('lowpass', 1300, 1, g);
        osc('triangle', mtof(tone(d, 0)), t + i * 0.05, 0.95, lp);
        osc('triangle', mtof(tone(d, 1)), t + i * 0.05, 0.95, lp);
      });
      const g = S(t, 0.12, 0.02, 0.45);
      const b = filt('lowpass', 1500, 1, g);
      b.frequency.exponentialRampToValueAtTime(120, t + 0.4);
      noise(t, 0.5, b);
    },
    gene(t) {
      [0, 2, 4, 7, 9].forEach((d, i) => {
        const q = t + 0.25 + i * 0.085;
        fm(
          q,
          mtof(tone(d, 2)),
          2.005,
          1.4,
          0.9,
          S(q, 0.2, 0.003, 0.8, { pan: (i - 2) * 0.25, wet: 0.6, ec: 0.3 }),
        );
      });
      duck(0.5, 1.4);
    },
    death(t, n = 3) {
      n = Math.min(7, n);
      for (let i = 0; i < n; i++) {
        const q = t + 0.35 + i * 0.07;
        const o = osc(
          'sine',
          560 - i * 30,
          q,
          0.26,
          S(q, 0.24, 0.004, 0.2, { pan: Math.random() * 1.4 - 0.7, wet: 0.3 }),
        );
        o.frequency.exponentialRampToValueAtTime(110, q + 0.2);
        noise(q, 0.08, filt('bandpass', 1100, 1, S(q, 0.3, 0.002, 0.06)));
      }
    },
    virus(t) {
      const q = t + 0.2,
        b = filt('bandpass', 1000, 1.2, S(q, 0.55, 0.03, 0.8, { wet: 0.4 }));
      const l = ctx.createOscillator(),
        lg = ctx.createGain();
      l.frequency.value = 19;
      lg.gain.value = 26;
      l.connect(lg);
      // two buzzes a tritone apart, shaking together
      for (const f of [220, 311]) lg.connect(osc('sawtooth', f, q, 0.9, b).frequency);
      l.start(q);
      l.stop(q + 0.9);
      duck(0.45, 1.3, 0.8);
    },
    dose(t) {
      const g = S(t, 0.5, 0.01, 1.1, { wet: 0.6 });
      const o = osc('sine', 110, t, 1.2, g);
      o.frequency.exponentialRampToValueAtTime(34, t + 0.8);
      for (let i = 0; i < 3; i++)
        osc(
          'square',
          740,
          t + i * 0.16,
          0.1,
          filt('lowpass', 2600, 1, S(t + i * 0.16, 0.32, 0.003, 0.1)),
        );
      noise(t, 0.7, filt('lowpass', 500, 1, S(t, 0.22, 0.01, 0.6, { wet: 0.4 })));
      duck(0.35, 1.6);
    },
    event(t) {
      [0, 1, 0, 4].forEach((d, i) => {
        const q = t + i * 0.12;
        osc('triangle', mtof(tone(d, 1)), q, 0.5, S(q, 0.22, 0.005, 0.4, { wet: 0.5, ec: 0.3 }));
      });
      const g = S(t, 0.3, 0.02, 1, { wet: 0.5 });
      const o = osc('sine', 60, t, 1.1, g);
      o.frequency.linearRampToValueAtTime(48, t + 1);
      duck(0.45, 1.5);
    },
    warn(t) {
      [0, 0.18].forEach((q) =>
        osc('triangle', mtof(tone(1, 2)), t + q, 0.2, S(t + q, 0.36, 0.004, 0.16, { wet: 0.25 })),
      );
    },
    win(t) {
      // In semitones, not scale steps, so every era ends on a bright major chord, even the minor ones.
      const home = near(cfg.root, 57);
      [
        [0, 7, 12],
        [8, 12, 15],
        [10, 14, 17],
        [12, 16, 19],
      ].forEach((c, i) =>
        c.forEach((d, k) => {
          const q = t + i * 0.24 + k * 0.012,
            L = i === 3 ? 2 : 0.4;
          const g = S(q, 0.13, 0.01, L, { wet: 0.55, pan: (k - 1) * 0.4 });
          const lp = filt('lowpass', 2600, 0.8, g);
          osc('sawtooth', mtof(home + d), q, L + 0.1, lp, -6);
          osc('triangle', mtof(home + d), q, L + 0.1, lp, 6);
        }),
      );
      [12, 16, 19, 24, 28, 31, 36, 40].forEach((d, i) => {
        const q = t + 0.95 + i * 0.07;
        fm(
          q,
          mtof(home + d),
          2.01,
          1,
          0.8,
          S(q, 0.1, 0.003, 0.7, { pan: Math.random() * 1.6 - 0.8, wet: 0.6, ec: 0.3 }),
        );
      });
      duck(0.05, 3.8, 2.4); // the era's own chords would clash with this one
    },
    lose(t) {
      [4, 3, 1, 0].forEach((d, i) => {
        const q = t + i * 0.36,
          L = i === 3 ? 1.9 : 0.5;
        const g = S(q, 0.24, 0.03, L, { wet: 0.65 });
        const lp = filt('lowpass', 1500, 1, g);
        const o = osc('triangle', mtof(tone(d, 1)), q, L + 0.1, lp);
        if (i === 3) o.frequency.linearRampToValueAtTime(mtof(tone(0, 1)) * 0.97, q + L);
        osc('sine', mtof(tone(d, 0)), q, L + 0.1, g);
      });
      duck(0.1, 3.8, 2.2);
    },
    star(t, i = 0) {
      const m = near(cfg.root, 69) + [7, 12, 16][i];
      fm(t, mtof(m), 3, 1.6, 0.9, S(t, 0.22, 0.003, 0.8, { wet: 0.5, ec: 0.2 }));
    },
    rank(t) {
      [
        [0, 4, 7],
        [5, 9, 12],
        [7, 11, 14],
        [12, 16, 19],
      ].forEach((c, i) =>
        c.forEach((d, k) => {
          const q = t + i * 0.19,
            L = i === 3 ? 1.9 : 0.3,
            g = S(q, 0.13, 0.01, L, { wet: 0.5, pan: (k - 1) * 0.4 });
          const lp = filt('lowpass', 3000, 0.8, g);
          osc('sawtooth', mtof(tone(0, 1) + d), q, L + 0.1, lp, -5);
          osc('triangle', mtof(tone(0, 1) + d), q, L + 0.1, lp, 5);
        }),
      );
      for (let i = 0; i < 6; i++) LEADs(t + 0.8 + i * 0.07, tone(i * 2, 2));
      duck(0.25, 2.6);
    },
    data(t) {
      for (let i = 0; i < 4; i++)
        fm(
          t + i * 0.09,
          mtof(tone(i * 2, 2)),
          2,
          1.2,
          0.18,
          S(t + i * 0.09, 0.1, 0.003, 0.14, { wet: 0.25 }),
        );
    },
    badge(t) {
      [0, 4, 7, 11].forEach((d, i) => LEADs(t + i * 0.07, tone(d, 2)));
    },
  };
  function LEADs(t, m) {
    fm(t, mtof(m), 4, 1.2, 0.6, S(t, 0.15, 0.003, 0.5, { wet: 0.5 }));
  }

  const api = {
    ok: !!AC,
    SCORE,
    SFX,
    PLACE,
    SPOT,
    // must first run inside a tap or key press, because browsers block sound until then
    unlock() {
      if (!AC) return;
      try {
        if (!ctx) {
          build();
          nextT = ctx.currentTime + 0.1;
          timer = setInterval(pump, 40);
        }
        if (ctx.state !== 'running') ctx.resume();
      } catch (e) {
        ctx = null;
      }
    },
    sfx(name, arg) {
      if (!ctx || ctx.state !== 'running' || muted || !vol.sfx) return;
      try {
        SFX[name](ctx.currentTime + 0.005, arg);
      } catch (e) {}
    },
    // starts a chapter's song and background. The lab plays the title song with its own background.
    era(key, where = key) {
      if (!SCORE[key]) return;
      if (PLACE[where] && place !== where) {
        place = where;
        if (ctx) enterPlace();
      }
      if (cur === key) return;
      cur = key;
      cfg = SCORE[key];
      step = 0;
      bar = 0;
      prepare();
      if (ctx) {
        // fade the old song out, so its last chord doesn't clash with the new key
        const old = song;
        song = makeBus(ducks);
        for (const k of LANES) old[k].gain.setTargetAtTime(0, ctx.currentTime, 0.25);
        setTimeout(() => LANES.forEach((k) => old[k].disconnect()), 2500);
        echo.delayTime.setTargetAtTime(Math.min(1.4, (60 / cfg.bpm) * 0.75), ctx.currentTime, 0.05);
        nextT = Math.max(nextT, ctx.currentTime + 0.5);
      }
    },
    setTension(x) {
      tension = Math.max(0, Math.min(1, x));
      if (ctx)
        for (const l of bed)
          l.level.gain.setTargetAtTime(l.v * (1 + l.hot * tension), ctx.currentTime, 0.8);
    },
    setVol(k, v) {
      vol[k] = v;
      if (ctx) {
        const t = ctx.currentTime;
        for (const b of LANES) {
          musicVol[b].gain.setTargetAtTime(vol.music * 0.55, t, 0.05);
          fx[b].gain.setTargetAtTime(vol.sfx * 0.8, t, 0.05);
        }
      }
    },
    setMuted(m) {
      muted = m;
      if (ctx) master.gain.setTargetAtTime(m ? 0 : OPEN, ctx.currentTime, 0.03);
    },
    sleep(on) {
      if (!ctx) return;
      if (on) ctx.suspend();
      else ctx.resume();
    },
    _probe() {
      return { ctx, master };
    },
  };
  if (AC) prepare();
  root.SND = api;
})(window);
