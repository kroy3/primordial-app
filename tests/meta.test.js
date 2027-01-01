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
const { PAPERS, NOTES } = vm.runInNewContext(read('js/content.js') + ';({ PAPERS, NOTES })'),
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
