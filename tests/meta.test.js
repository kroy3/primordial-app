// node --test tests/meta.test.js
const test = require('node:test'),
  assert = require('node:assert'),
  vm = require('node:vm'),
  fs = require('node:fs'),
  path = require('node:path');
const E = require('../Primordial/Web/js/engine.js'),
  J = require('../Primordial/Web/js/journal.js'),
  M = require('../Primordial/Web/js/meta.js'),
  { play, rate } = require('./bots.js');
const web = path.join(__dirname, '../Primordial/Web'),
  read = (f) => fs.readFileSync(path.join(web, f), 'utf8');
const { PAPERS, NOTES, LAB, CASE } = vm.runInNewContext(
    read('js/content.js') + ';({ PAPERS, NOTES, LAB, CASE })',
  ),
  notes = Object.keys(NOTES);
const save = (x = {}) => M.clean(E, J.clean({ best: {}, genes: [], lab: {}, ...x }));

test('old saves get credit once for what they already did, and damaged ones are repaired', () => {
  const D = save({
    best: { soup: { stars: 2 }, swap: { stars: 1 }, nitro: { stars: 0 } },
    lab: { ok: { soup: 1 } },
    labStreak: 'x',
    place: 99,
    lastDaily: 5,
  });
  assert.equal(D.credit, 2.5);
  assert.equal(D.labStreak, 0);
  assert.equal(D.place, M.LADDER.length - 1);
  assert.equal(D.lastDaily, '');
  D.best.land = { stars: 3 };
  assert.equal(M.clean(E, D).credit, 2.5, 'only once');
  assert.equal(save().credit, 0);
});

// ---------- the save as a file ----------
const KEY = 'primordial.v2',
  // a new game, as ui.js makes it
  blank = () => {
    const [, code] = read('js/ui.js').match(/const blank = \(\) => (\(\{[\s\S]*?\n {2}\}\));/);
    return JSON.parse(JSON.stringify(vm.runInNewContext(code, { LESS: { matches: false } })));
  },
  open = (file) => M.unpack(E, blank(), KEY, file);
// somebody who has done nearly everything
function career() {
  const D = blank(),
    marks = Object.fromEntries(E.CH.map((c) => [c.key, 1])),
    traits = Object.keys(E.TRAITS);
  E.CH.forEach((c, ch) => {
    D.best[c.key] = { stars: 3, score: 900 + ch };
    for (const trait of ['', ...traits]) {
      const run = {
          kind: 'win',
          ch,
          key: c.key,
          gene: c.need,
          trait,
          run: '1',
          date: '2027-01-01',
        },
        tree = [
          [-1, 0, -1, 0],
          [0, 2, 3, 1],
        ];
      J.publish(D, PAPERS, { ...run, gens: c.gens, stars: 2, n: 20, k: 9, tree });
    }
    for (const [trait, L] of [
      ['classic', LAB[c.key]],
      ['dilemma', CASE[c.key]],
    ]) {
      const bars = L.chart.bars.map(([n, v]) => [n, v]),
        from = { title: L.name, after: L.src, bold: 1, bars };
      J.publish(D, PAPERS, { kind: 'lab', ch, key: c.key, gene: c.need, trait, date: '', ...from });
    }
  });
  PAPERS.issues.forEach((q, ch) =>
    J.publish(D, PAPERS, { kind: 'issue', id: 'issue' + ch, ch, trait: q.key, ...q, date: '' }),
  );
  return JSON.parse(
    JSON.stringify({
      ...D,
      genes: Object.keys(E.GENES),
      ach: { story: 1 },
      reach: 7,
      run: {
        ch: 2,
        after: 1,
        traits: traits.slice(0, 2),
        ribbon: [0, 1],
        score: 1400,
        stars: [3, 2],
        diff: 'hard',
        lab: { ch: 1, ok: true, c: 1 },
        owe: { ok: true },
      },
      daily: { date: '2027-01-01', score: 700 },
      rank: 7,
      lab: { ...D.lab, found: marks, ok: marks, seen: marks, cs: { soup: { 0: 1, 1: 1 } } },
      talk: { opening: 1, moves: 2 },
      author: 'Dr. "Pip" O\'Cell',
      lastDaily: '2027-01-01',
      credit: 2.5,
      hands: { copy: 4 },
      news: { creds: 1 },
      set: { ...D.set, music: 0.35, diff: 'hard' },
    }),
  );
}

test('a save comes back from a file as it was, and nothing in it is forgotten', () => {
  const D = career(),
    back = open(M.pack(KEY, D));
  assert.ok(D.publications.length > 90);
  assert.deepEqual(back, D);
  // a field that is new in blank() and has no value yet needs a line in example() in meta.js
  assert.deepEqual(Object.keys(back).sort(), Object.keys(blank()).sort());
});

test('a file from an older version has all that is in it, and the start fills in the rest', () => {
  // what the game saved on December 22, 2026
  const old = {
      best: { soup: { stars: 2, score: 640 } },
      genes: ['tool'],
      ach: { spark: 1 },
      reach: 1,
      run: { ch: 1, traits: ['careful'], ribbon: [0], score: 640, stars: [2], diff: 'normal' },
      daily: null,
      looked: 3,
      coached: true,
      rank: 1,
      lab: { found: { soup: 1 }, ok: { soup: 1 }, notes: {}, seen: { soup: 1 } },
      set: { music: 0.7, sfx: 0.8, muted: false, calm: false, open: false, diff: 'normal' },
    },
    { daily, ...rest } = old;
  const back = open(M.pack(KEY, old));
  assert.deepEqual(back, rest);
  assert.equal(M.clean(E, J.clean(back)).credit, 1.5);
});

test('a wrong or damaged file is no save', () => {
  const good = M.pack(KEY, career());
  for (const file of [
    '',
    'null',
    '[]',
    '"text"',
    '{"name":"something else"}',
    '{"primordial.v2":null}',
    '{"primordial.v2":{}}',
    '{"primordial.v2":{"set":"loud"}}',
    '\u0089PNG\r\n',
    good.slice(0, -1),
    good.slice(20),
  ])
    assert.equal(open(file), null, file.slice(0, 40));
});

test('a file made by somebody else cannot put code on the page or stop the game', () => {
  const evil = '"><img src=x onerror=alert(1)>',
    paths = [],
    walk = (x, path) => {
      if (path.length) paths.push(path);
      if (x && typeof x === 'object') Object.keys(x).forEach((k) => walk(x[k], [...path, k]));
    },
    at = (x, path) => path.reduce((o, k) => (o == null ? undefined : o[k]), x),
    D = career(),
    kind = (x) => (Array.isArray(x) ? 'list' : typeof x);
  // one paper of each kind is enough here
  D.publications = ['win', 'lab', 'issue'].map((k) => D.publications.find((p) => p.kind === k));
  walk(D, []);
  assert.ok(paths.length > 150);
  for (const path of paths)
    for (const bad of [evil, [evil], { length: evil, any: evil }, null, 7, true]) {
      const x = structuredClone(D);
      at(x, path.slice(0, -1))[path.at(-1)] = bad;
      const got = open(M.pack(KEY, x));
      if (!got) continue;
      assert.ok(!/[<>]/.test(JSON.stringify(got)), path.join('.'));
      const v = at(got, path);
      // taken over only if it is of the same kind. In a list, the next one may have moved up.
      if (v !== undefined) assert.equal(kind(v), kind(at(D, path)), path.join('.'));
    }
  // names and numbers that would stop the game later on
  const or = (part) => open(M.pack(KEY, { ...D, ...part }));
  assert.equal(or({ run: { ...D.run, ch: 8 } }).run, undefined);
  assert.equal(or({ run: { ...D.run, diff: 'constructor' } }).run, undefined);
  assert.deepEqual(or({ genes: ['tool', 'constructor'] }).genes, ['tool']);
  assert.equal(or({ best: { soup: { stars: 4, score: 1 } } }).best.soup.stars, undefined);
  assert.equal(or({ set: { ...D.set, music: 1e300, diff: 'x' } }).set.music, undefined);
  assert.equal(
    open(M.pack(KEY, D).replace('"looked":0', '"looked":1e999')).looked,
    undefined,
    'JSON can hold a number that is too big',
  );
});

test('the rank follows the impact factor and is never lost', () => {
  assert.equal(M.impact(E, save(), notes), 0);
  assert.equal(M.place(0), 0);
  assert.equal(M.place(12), 2);
  assert.equal(M.place(0, 3), 3);
  const D = save({ slips: 5 });
  assert.equal(M.impact(E, D, notes), 0, 'never below zero');
});

test('one full story makes a Principal Investigator, and becoming a Laureate takes more than one', () => {
  const D = save(),
    traits = Object.keys(E.TRAITS),
    story = (branch) => {
      const mine = [];
      E.CH.forEach((c, ch) => {
        if (ch) mine.push(branch[ch - 1]);
        const x = {
          kind: 'win',
          ch,
          key: c.key,
          gene: c.need,
          trait: mine[mine.length - 1] || '',
          traits: mine,
          run: '1',
          date: '2026-12-26',
        };
        J.cite(D, x, J.publish(D, PAPERS, x));
        if (!D.genes.includes(c.need)) D.genes.push(c.need);
      });
      return M.impact(E, D, notes);
    };
  const one = story(traits.slice(0, 7));
  assert.ok(M.place(one) === 2, `impact factor ${one} after one story`);
  let last = one;
  for (let i = 0; i < 40; i++) last = story(traits.slice(0, 7));
  assert.ok(M.place(last) < 3, `repeating the same story forever stays below the top: ${last}`);
  assert.ok(story([...traits.slice(3), 'careful']) > last);
});

test('time until the next daily follows local midnight, including the last day of a month', () => {
  const left = (hour, minute, second = 0) =>
    M.untilDaily(new Date(2026, 0, 31, hour, minute, second));
  assert.deepEqual(left(12, 0), [12, 'hour']);
  assert.deepEqual(left(23, 0), [1, 'hour']);
  assert.deepEqual(left(23, 30), [30, 'minute']);
  assert.deepEqual(left(23, 59), [1, 'minute']);
  assert.deepEqual(left(23, 59, 59), [1, 'minute']);
  assert.deepEqual(M.untilDaily(new Date(2026, 1, 1, 0, 0)), [24, 'hour']);
});

test('a daily finished after midnight finds the next one open', () => {
  assert.equal(M.newDaily('2026-06-14', '2026-06-14'), false, 'the same day');
  assert.equal(M.newDaily('2026-06-14', '2026-06-15'), true, 'the next day');
  assert.equal(M.newDaily('2026-12-31', '2026-12-31'), false, "New Year's Eve");
  assert.equal(M.newDaily('2026-12-31', '2027-01-01'), true, "after New Year's Eve");
});

test('the daily: one streak a day, up to three fragments, and issues open at their totals', () => {
  const D = save();
  assert.equal(M.dayBefore('2027-01-01'), '2026-12-31');
  assert.equal(M.dayBefore('2028-03-01'), '2028-02-29');
  assert.deepEqual(M.daily(D, '2026-12-30', 1), { gain: 1, opened: [] });
  assert.deepEqual(
    M.daily(D, '2026-12-30', 1),
    { gain: 0, opened: [] },
    'the same again adds nothing',
  );
  assert.deepEqual(M.daily(D, '2026-12-30', 3), { gain: 2, opened: [0] });
  assert.equal(D.labStreak, 1);
  M.daily(D, '2026-12-31', 0);
  M.daily(D, '2027-01-01', 3);
  assert.equal(D.labStreak, 3);
  assert.equal(M.streak(D, '2027-01-02'), 3, 'still alive the day after');
  assert.equal(M.streak(D, '2027-01-03'), 0);
  M.daily(D, '2027-01-09', 3);
  assert.equal(D.labStreak, 1);
  assert.equal(D.bestStreak, 3, 'a missed day never costs impact');
  M.daily(D, '2027-01-02', 3);
  assert.equal(D.lastDaily, '2027-01-09', 'a clock set back changes nothing');
  assert.equal(D.assayFragments, 9);
});

test('every special issue has a text, a source and a drawing', () => {
  assert.equal(PAPERS.issues.length, M.ISSUES.length);
  PAPERS.issues.forEach((q, i) => {
    const p = J.publish(save(), PAPERS, {
      ...q,
      kind: 'issue',
      id: 'issue' + (i + 1),
      ch: i,
      trait: q.key,
      date: '2026-12-26',
    });
    const svg = J.cover(p, '', q.color);
    assert.ok(q.text.length > 150 && q.src.length > 20, q.key);
    assert.ok(J.wrap(q.title, 34, 514).length <= 4);
    assert.ok(!/undefined|NaN/.test(svg) && svg.includes(`Number ${i + 1}`));
    const plain = J.cover({ ...p, trait: '' }, '', q.color);
    assert.ok(svg.length > plain.length + 300, q.key + ' has a drawing');
  });
});

test('the bar at the end shows what is nearest, and disappears when everything is done', () => {
  const D = save({ assayFragments: 7 });
  assert.deepEqual(M.next(D, 1), { kind: 'issue', n: 1, have: 7, need: 8 });
  assert.equal(M.next(D, 2.9).name, 'Field Researcher');
  D.place = 3;
  D.assayFragments = 99;
  assert.equal(M.next(D, 99), null);
});

test('boosts are small: without them nothing changes, with all of them a plan still matters', () => {
  const run = (opt) => JSON.stringify(play(3, 'smart', 77, opt).hist);
  assert.equal(run({}), run({ perks: [] }));
  for (const [k, p] of Object.entries(E.PERKS)) assert.ok(E.GENES[k] && p.text, k);
  const perks = Object.keys(E.PERKS);
  for (let ch = 0; ch < E.CH.length; ch++) {
    const without = rate(ch, 'smart', 400).win,
      all = rate(ch, 'smart', 400, { perks }).win,
      blind = rate(ch, 'grow', 400).win,
      blindAll = rate(ch, 'grow', 400, { perks }).win;
    assert.ok(all - without < 0.15, `${E.CH[ch].key}: ${without} to ${all}`);
    assert.ok(blindAll - blind < 0.15, `${E.CH[ch].key}, only growing: ${blind} to ${blindAll}`);
    assert.ok(blindAll < all, `${E.CH[ch].key}: a plan beats only growing`);
  }
});

test('a forecast never touches the run it looks at', () => {
  const S = E.startChapter(3, E.makeRng(4), {});
  for (let i = 0; i < 3; i++) E.stepGen(S, 'grow');
  for (const key of Object.keys(E.EVENTS || {})) {
    S.eventKey = key;
    const before = JSON.stringify([
      S.cells.map((c) => [c.id, c.bad, [...c.g]]),
      S.energy,
      S.stats,
      S.hist,
    ]);
    for (const c of ['a', 'b']) {
      const f = M.forecast(E, S, c);
      for (const v of Object.values(f)) assert.ok(Number.isFinite(+v), key + c);
      assert.ok(f.least >= 0 && f.least <= f.most && f.most <= 1);
    }
    assert.equal(S.eventKey, key);
    assert.equal(
      JSON.stringify([S.cells.map((c) => [c.id, c.bad, [...c.g]]), S.energy, S.stats, S.hist]),
      before,
    );
  }
});

test('forecasts say what the choices say', () => {
  const S = E.startChapter(3, E.makeRng(4), {});
  for (let i = 0; i < 2; i++) E.stepGen(S, 'grow');
  const look = (key, c) => ((S.eventKey = key), M.forecast(E, S, c, 200));
  const sure = look('slide', 'a'),
    coin = look('slide', 'b');
  assert.ok(sure.most - sure.least < 0.1, 'splitting up costs the same every time');
  assert.ok(coin.least === 0 && coin.most > 0.5, 'staying together is a coin flip');
  assert.ok(look('phage', 'b').immune && !look('phage', 'a').immune);
  assert.ok(look('meteor', 'a').energy > 0 && look('meteor', 'b').most === 0);
  assert.ok(look('bloom', 'a').more > 5);
});

test('no rank shares its name with a difficulty', () => {
  const levels = Object.values(require('../Primordial/Web/js/engine.js').DIFF).map((d) => d.name);
  for (const r of M.LADDER) assert.ok(!levels.includes(r.name), r.name);
});
