// node --test tests/first.test.js: the opening story and the guided first game
const test = require('node:test'),
  assert = require('node:assert'),
  vm = require('node:vm'),
  fs = require('node:fs'),
  path = require('node:path');
const E = require('../Primordial/Web/js/engine.js'),
  FIRST = require('../Primordial/Web/js/first.js');
const read = (f) => fs.readFileSync(path.join(__dirname, '../Primordial/Web', f), 'utf8'),
  words = (s) => s.replace(/<[^>]*>/g, '').split(/\s+/).length;

// One first game, the way the page plays it. pick gets the guide's advice and may ignore it.
function firstGame(seed, pick, seen = {}) {
  const S = E.startChapter(0, E.makeRng(seed), { diff: 'first', noEvents: true }),
    c = E.CH[0],
    told = {},
    r = E.makeRng(seed ^ 0x55aa);
  let rep = {};
  while (!S.over) {
    const tip = FIRST.guide(
      {
        gen: S.gen,
        gens: c.gens,
        have: E.carriers(S),
        win: c.win,
        canMutate: E.canAct(S, 'mutate'),
        died: rep.died,
        broke: rep.broke,
      },
      told,
    );
    told[tip.id] = seen[tip.id] = 1;
    assert.ok(FIRST.moves(S.gen).includes(tip.act), `${tip.id}: ${tip.act} is not on screen yet`);
    assert.ok(E.canAct(S, tip.act), `${tip.id}: not enough energy for ${tip.act}`);
    rep = E.stepGen(S, pick(tip, S, r));
  }
  return S;
}
const wins = (pick, n = 1500, seen) => {
  let w = 0,
    m = 0,
    starved = 0;
  for (let s = 0; s < n; s++) {
    const S = firstGame(s * 7919 + 13, pick, seen);
    if (S.over === 'win') w++;
    if (S.stats.acts.mutate) m++;
    starved += S.stats.died;
  }
  return { win: w / n, mutate: m / n, starved: starved / n };
};

test('the first game: following the guide nearly always wins, and careless play mostly does too', () => {
  const seen = {},
    guided = wins((tip) => tip.act, 1500, seen),
    grow = wins(() => 'grow', 600, seen),
    any = wins(
      (tip, S, r) => {
        const l = FIRST.moves(S.gen).filter((a) => E.canAct(S, a));
        return l[Math.floor(r() * l.length)];
      },
      1500,
      seen,
    );
  assert.ok(guided.win >= 0.95, `guided ${guided.win}`);
  assert.ok(any.win >= 0.9, `any button ${any.win}`);
  // but it is a game: about half the players need Mutate, and only Grow is a gamble
  assert.ok(guided.mutate > 0.4 && guided.mutate < 0.75, `Mutate in ${guided.mutate}`);
  assert.ok(grow.win < guided.win - 0.1, `only Grow ${grow.win}`);
  // and it shows what the chapter is about: cells without the gene die
  assert.ok(guided.starved > 15, `only ${guided.starved} cells starve`);
  assert.deepEqual(
    Object.keys(FIRST.GUIDE).filter((k) => !seen[k]),
    [],
    'remarks nobody ever reads',
  );
});

test('the first game is a real one: its level goes through the same odds, and only the first game uses it', () => {
  const at = (diff) => E.odds(E.startChapter(0, E.makeRng(1), { diff, noEvents: true }));
  assert.ok(at('first').luckyMut > at('easy').luckyMut);
  assert.ok(at('first').broken < at('easy').broken);
  assert.equal(E.dailyPlan('2026-01-01').diff, 'normal');
  const [, levels] = read('js/ui.js').match(/const LEVELS = \[([^\]]*)\]/);
  assert.ok(!levels.includes('first'), 'nobody can choose the level of the first game');
});

test('the guide: short remarks, one idea each, and advice even when things go wrong', () => {
  for (const [k, t] of Object.entries(FIRST.GUIDE)) assert.ok(words(t) <= 25, `${k}: ${words(t)}`);
  const v = { gen: 5, gens: 8, have: 0, win: 5, canMutate: true };
  assert.equal(FIRST.guide(v, { gene: 1 }).id, 'lost');
  assert.equal(FIRST.guide({ ...v, canMutate: false }).act, 'grow');
  assert.equal(FIRST.guide({ ...v, gen: 0, have: 0 }).id, 'start');
  assert.deepEqual(FIRST.moves(0), ['grow']);
});

test('the opening story: at most ten taps, one new word at a time, and the colony does what the text says', () => {
  const O = FIRST.OPENING,
    all = O.map((q) => q.text).join(' ');
  assert.ok(O.length <= 10);
  for (const q of O) {
    assert.ok(words(q.text) <= 25, `"${q.text}" has ${words(q.text)} words`);
    assert.ok(q.go && words(q.go) <= 4, q.go);
    assert.ok((q.text.match(/<b>/g) || []).length <= 2, `too many new words: ${q.text}`);
  }
  for (const w of ['DNA', 'gene', 'mutation', 'natural selection', 'evolution'])
    assert.ok(all.includes(`<b>${w}</b>`), `${w} is never explained`);
  const S = FIRST.colony(),
    has = (x) => x.g.has('tool'),
    seen = {};
  for (const q of O.filter((x) => x.act && x.act !== 'meet')) {
    const before = S.cells.length,
      rep = FIRST.act(S, q.act);
    assert.equal(S.cells.length, before + rep.born - rep.died, q.act);
    assert.equal(rep.births.length, rep.born);
    assert.equal(new Set(S.cells.map((x) => x.id)).size, S.cells.length);
    seen[q.act] = { n: S.cells.length, lucky: S.cells.filter(has).length, rep };
  }
  assert.equal(seen.new.lucky, 1, 'the new gene starts in one single cell');
  assert.equal(seen.new.rep.gained.length, 1);
  assert.ok(seen.starve.rep.died > 5 && seen.starve.n === seen.starve.lucky);
  assert.ok(seen.spread.n > seen.starve.n && S.cells.every(has));
});

test('a moving picture is drawn once, even if the page reports it twice', () => {
  let report;
  const made = [],
    el = () => ({ setAttribute() {}, remove() {}, isConnected: true }),
    box = {
      window: {},
      navigator: {},
      performance: { now: () => 0 },
      requestAnimationFrame: () => 1,
      MOTION: { ch1_open: 'sway' },
      Image: class {
        decode() {
          return new Promise(() => {});
        }
      },
      MutationObserver: class {
        constructor(f) {
          report = f;
        }
        observe() {}
      },
      document: { documentElement: {}, createElement: () => (made.push(1), el()) },
    };
  vm.runInNewContext(read('js/motion.js') + ';MOVE.calm(false)', box);
  const img = {
      nodeType: 1,
      dataset: { pic: 'ch1_open' },
      closest: () => null,
      querySelectorAll: () => [],
      after() {},
    },
    figure = { nodeType: 1, dataset: {}, querySelectorAll: () => [img] };
  report([{ addedNodes: [figure] }, { addedNodes: [img] }]);
  assert.equal(made.length, 1);
});
