// ===================== BETWEEN THE CHAPTERS =====================
// How everything a player does adds up: impact factor and academic rank, the daily streak, assay fragments,
// what to unlock next, and what a choice in a crisis would probably cost.
// Pure rules over the saved progress, no DOM, so the tests can run all of it. Boosts from genes are in engine.js (PERKS).
(function (root) {
  'use strict';
  const whole = (x) => (Number.isFinite(x) && x > 0 ? Math.floor(x) : 0);

  // Academic rank follows the impact factor. A rank, once earned, is never taken away.
  const LADDER = [
    { name: 'Lab Intern', at: 0 },
    { name: 'Field Researcher', at: 3 },
    { name: 'Principal Investigator', at: 12 },
    { name: 'Laureate', at: 30 },
  ];
  // Special issues open at these totals. Fragments are never spent.
  const ISSUES = [3, 8, 15, 24];
  const CITED = 10; // more citations than this don't raise the impact factor, so repeating one chapter doesn't pay

  // ---------- the save ----------
  function clean(ENG, D) {
    for (const k of ['labStreak', 'bestStreak', 'fragToday', 'assayFragments', 'slips'])
      D[k] = whole(D[k]);
    D.bestStreak = Math.max(D.bestStreak, D.labStreak);
    D.place = Math.min(LADDER.length - 1, whole(D.place));
    if (!/^\d{4}-\d\d-\d\d$/.test(D.lastDaily)) D.lastDaily = '';
    // Whoever played before the journal existed gets credit once for what they had already done.
    if (!Number.isFinite(D.credit)) {
      const best = D.best || {},
        ok = (D.lab && D.lab.ok) || {};
      D.credit = ENG.CH.reduce(
        (n, c) => n + (best[c.key] && best[c.key].stars > 0 ? 1 : 0) + (ok[c.key] ? 0.5 : 0),
        0,
      );
    }
    return D;
  }

  // ---------- the save as a file ----------
  // A file can come from anybody, and the page shows what is in it. So only what looks like the example gets through:
  // the same names, with the same kind of value. In the example, a function decides by itself, a list has one entry
  // for all, and an empty map stands for numbers under any name, such as { soup: 1 }.
  function like(example, x) {
    if (typeof example === 'function') return example(x) ? x : undefined;
    if (Array.isArray(example)) {
      if (!Array.isArray(x)) return undefined;
      if (example.length > 1) return example.map((e, i) => like(e, x[i]));
      const l = x.slice(0, 500); // far more than any real list
      return l.map((v) => like(example[0], v)).filter((v) => v !== undefined);
    }
    if (typeof example === 'object') {
      if (!x || typeof x !== 'object' || Array.isArray(x)) return undefined;
      const names = Object.keys(example),
        any = !names.length || names[0] === 'any',
        out = {};
      for (const k of any ? Object.keys(x) : names) {
        const v = like(any ? example.any || 0 : example[k], x[k]);
        if (v !== undefined) out[k] = v;
      }
      return out;
    }
    if (typeof x !== typeof example) return undefined;
    if (typeof x === 'number') return Number.isFinite(x) ? x : undefined; // JSON can say 1e999
    return typeof x === 'string' ? x.replace(/[\u0000-\u001f\u007f<>]/g, '') : x;
  }
  // A new game, and what it doesn't have yet.
  function example(ENG, fresh) {
    const upTo = (n) => (x) => Number.isInteger(x) && x >= 0 && x <= n,
      part = (x) => typeof x === 'number' && x >= 0 && x <= 1,
      one = (of) => (x) => Object.keys(of).includes(x),
      ch = upTo(ENG.CH.length - 1),
      diff = one(ENG.DIFF);
    return {
      ...fresh,
      best: { any: { stars: upTo(3), score: 0 } },
      genes: [one(ENG.GENES)],
      run: {
        ch,
        after: ch,
        traits: [one(ENG.TRAITS)],
        ribbon: [ch],
        score: 0,
        stars: [upTo(3)],
        diff,
        lab: { ch, ok: false, c: 0 },
        owe: { ok: false },
      },
      daily: { date: '', score: 0 },
      lab: { ...fresh.lab, cs: { any: {} } },
      publications: [
        {
          id: '',
          kind: '',
          ch,
          gene: one(ENG.GENES),
          trait: (x) => typeof x === 'string' && /^[a-z]*$/i.test(x),
          title: '',
          date: '',
          citations: 0,
          // what the cover shows
          n: 0,
          k: 0,
          gens: 0,
          stars: 0,
          tree: [[0]],
          bars: [['', 0]],
          after: '',
          note: '',
          bold: 0,
        },
      ],
      credit: 0,
      set: { ...fresh.set, music: part, sfx: part, diff },
    };
  }
  const pack = (name, D) => JSON.stringify({ [name]: D });
  // The save in a file, or null if the file is damaged or something else. What is missing in it, for example because
  // it is from an older version, is filled in by the same steps as at every start of the game.
  function unpack(ENG, fresh, name, file) {
    try {
      const s = like(example(ENG, fresh), JSON.parse(file)[name]);
      if (!s || !s.set) return null;
      if (s.run && !(ENG.CH[s.run.ch] && s.run.diff)) delete s.run;
      return s;
    } catch (e) {
      return null;
    }
  }

  // ---------- impact factor and rank ----------
  // How much of the field guide is filled: genes met, phage discoveries, field notes. 0 to 1.
  function guide(ENG, D, notes) {
    const lab = D.lab || {},
      genes = Object.keys(ENG.GENES),
      have =
        genes.filter((g) => (D.genes || []).includes(g)).length +
        ENG.CH.filter((c) => (lab.found || {})[c.key]).length +
        notes.filter((k) => (lab.notes || {})[k]).length;
    return have / (genes.length + ENG.CH.length + notes.length);
  }
  const worth = (p) => (p.kind === 'win' || p.bold ? 1 : 0.5);
  function impact(ENG, D, notes) {
    const l = D.publications || [],
      n =
        l.reduce((a, p) => a + worth(p) + Math.min(CITED, p.citations || 0) * 0.2, 0) +
        guide(ENG, D, notes) * 5 +
        Math.min(14, D.bestStreak || 0) * 0.2 +
        (D.credit || 0) -
        (D.slips || 0);
    return Math.max(0, Math.round(n * 10) / 10);
  }
  const place = (score, had = 0) =>
    LADDER.reduce((a, r, i) => (score >= r.at ? Math.max(a, i) : a), had);

  // The nearest thing to unlock: the next rank or the next special issue. null when both are done.
  function next(D, score) {
    const l = [],
      r = LADDER[(D.place || 0) + 1],
      i = ISSUES.findIndex((n) => n > (D.assayFragments || 0));
    if (r) l.push({ kind: 'rank', name: r.name, have: Math.min(score, r.at), need: r.at });
    if (i >= 0) l.push({ kind: 'issue', n: i, have: D.assayFragments || 0, need: ISSUES[i] });
    return l.sort((a, b) => b.have / b.need - a.have / a.need)[0] || null;
  }

  // ---------- the daily ----------
  function untilDaily(now) {
    const midnight = new Date(now);
    midnight.setHours(24, 0, 0, 0);
    const minutes = (midnight - now) / 60000;
    return minutes < 60 ? [Math.ceil(minutes), 'minute'] : [Math.round(minutes / 60), 'hour'];
  }

  // Played past midnight: the next challenge is already open.
  const newDaily = (played, today) => today > played;

  const dayBefore = (s) => {
    const [y, m, d] = s.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);
  };
  // The streak as of today: it is still alive if the last daily was today or yesterday.
  const streak = (D, today) =>
    D.lastDaily && D.lastDaily >= dayBefore(today) ? D.labStreak || 0 : 0;
  // A finished daily: one streak a day, and one fragment for each chapter survived. Trying again only adds what is new.
  function daily(D, date, survived) {
    if (date > (D.lastDaily || '')) {
      D.labStreak = D.lastDaily === dayBefore(date) ? D.labStreak + 1 : 1;
      D.bestStreak = Math.max(D.bestStreak || 0, D.labStreak);
      D.lastDaily = date;
      D.fragToday = 0;
    }
    const had = D.assayFragments || 0,
      gain = date === D.lastDaily ? Math.max(0, Math.min(3, survived) - D.fragToday) : 0;
    D.fragToday += gain;
    D.assayFragments = had + gain;
    return { gain, opened: ISSUES.flatMap((n, i) => (had < n && had + gain >= n ? [i] : [])) };
  }

  // ---------- what a choice in a crisis would probably do ----------
  // Plays the choice many times on copies with their own dice. The real run and its dice are never touched.
  function copy(ENG, S, seed) {
    return {
      ...S,
      rng: ENG.makeRng(seed),
      cells: S.cells.map((x) => ({ ...x, g: new Set(x.g), how: { ...x.how } })),
      hosts: S.hosts.map((h) => ({ ...h, g: new Set(h.g) })),
      hist: S.hist.map((h) => ({ ...h })),
      stats: { ...S.stats, acts: { ...S.stats.acts } },
      eventSeen: [...S.eventSeen],
    };
  }
  function forecast(ENG, S, choice, times = 60) {
    const n = S.cells.length || 1,
      bad = S.cells.filter((x) => x.bad).length,
      lost = [],
      sum = { more: 0, broken: 0, mended: 0, energy: 0, gene: 0, virus: 0 };
    let immune = false;
    for (let i = 0; i < times; i++) {
      const C = copy(ENG, S, 7919 * i + 13),
        r = ENG.resolveEvent(C, choice).rep,
        now = C.cells.filter((x) => x.bad).length,
        dead = r.deaths.length;
      lost.push(dead / n);
      sum.more += Math.max(0, C.cells.length + dead - n);
      sum.broken += Math.max(0, now - bad);
      sum.mended += dead ? 0 : Math.max(0, bad - now);
      sum.energy += C.energy - S.energy;
      sum.gene += r.gained.length ? 1 : 0;
      sum.virus += r.virus ? 1 : 0;
      immune = immune || (C.immune && !S.immune);
    }
    lost.sort((a, b) => a - b);
    return {
      // what happens in 8 of 10 cases, so one freak roll doesn't scare anybody
      least: lost[Math.floor(times * 0.1)],
      most: lost[Math.floor(times * 0.9)],
      more: sum.more / times,
      broken: sum.broken / times,
      mended: sum.mended / times,
      energy: Math.round(sum.energy / times),
      gene: sum.gene / times,
      virus: sum.virus / times,
      immune,
    };
  }

  const api = {
    LADDER,
    ISSUES,
    clean,
    pack,
    unpack,
    guide,
    impact,
    place,
    next,
    streak,
    daily,
    untilDaily,
    newDaily,
    dayBefore,
    forecast,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.META = api;
})(typeof window !== 'undefined' ? window : globalThis);
