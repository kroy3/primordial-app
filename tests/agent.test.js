// node --test tests/agent.test.js
const test = require('node:test'),
  assert = require('node:assert'),
  vm = require('node:vm'),
  fs = require('node:fs'),
  path = require('node:path');
const E = require('../Primordial/Web/js/engine.js'),
  A = require('../Primordial/Web/js/agent.js'),
  { BOTS } = require('./bots.js');
const web = path.join(__dirname, '../Primordial/Web'),
  read = (f) => fs.readFileSync(path.join(web, f), 'utf8');
const C = vm.runInNewContext(
  read('js/content.js') +
    ';({LAB,CASE,FIGS,IMG,OPT_ICON,PLAN,BOT,NOTES,RANK_TEXT,TROPHIES,STORY,SOURCES})',
);

// play whole games with several kinds of player and collect everything the agent says
function sessions(per) {
  const all = [];
  const known = Object.fromEntries(E.CH.map((c) => [c.key, 1]));
  for (let i = 0; i < E.CH.length; i++)
    for (const bot of ['smart', 'random', 'grow', 'mutate', 'share'])
      for (let s = 0; s < per; s++) {
        const S = E.startChapter(i, E.makeRng(s * 97 + i), {
            diff: ['easy', 'normal', 'hard'][s % 3],
          }),
          r = E.makeRng(s + 5),
          acts = [],
          said = [];
        let mem = A.fresh();
        const look = (rep, prevStrike) => {
          const v = A.view(E, S, { rep, prevStrike, acts, known, novice: i === 0 && s % 2 === 0 }),
            o = A.observe(v, mem);
          mem = o.mem;
          said.push({ gen: S.gen, id: o.id, notes: o.notes, v });
        };
        look(null, 0);
        while (!S.over) {
          if (S.eventKey) {
            const p = E.odds(S).strike,
              q = E.resolveEvent(S, r() < 0.5 ? 'a' : 'b');
            look(q.rep, p);
          }
          const p = E.odds(S).strike,
            a = BOTS[bot](S, r);
          const rep = E.stepGen(S, a);
          acts.push(a);
          look(rep, p);
        }
        all.push({ era: E.CH[i].key, said });
      }
  return all;
}
const ALL = sessions(30);

test('every rule fires in real games, and every field note can be earned', () => {
  const ids = new Set(ALL.flatMap((g) => g.said.map((x) => x.id))),
    notes = new Set(ALL.flatMap((g) => g.said.flatMap((x) => x.notes)));
  for (const r of A.RULES) assert.ok(ids.has(r.id), `${r.id} never fires`);
  assert.deepEqual([...notes].sort(), Object.keys(C.NOTES).sort());
});
test('The agent never repeats a remark before its cooldown is over', () => {
  const cool = Object.fromEntries(A.RULES.map((r) => [r.id, r.cool]));
  for (const g of ALL) {
    const last = {};
    for (const x of g.said) {
      if (!x.id) continue;
      if (x.id in last)
        assert.ok(x.gen - last[x.id] >= cool[x.id], `${x.id} again after ${x.gen - last[x.id]}`);
      last[x.id] = x.gen;
    }
  }
});
test('The agent is pure: same input, same answer, and nothing is modified', () => {
  const S = E.startChapter(0, E.makeRng(3));
  E.stepGen(S, 'grow');
  const v = A.view(E, S, { acts: ['grow'] }),
    mem = A.fresh(),
    a = JSON.stringify([v, mem]);
  assert.deepEqual(A.observe(v, mem), A.observe(v, mem));
  assert.equal(JSON.stringify([v, mem]), a);
});
test('The agent has words for every rule and era, asks questions, and names the best button only on Explorer', () => {
  const buttons = /\b(Grow|Share|Shelter)\b/;
  for (const r of A.RULES) {
    const l = C.BOT[r.id];
    assert.ok(l, r.id);
    const lines = l.by
      ? E.CH.map((c) => {
          assert.ok(l.by[c.key], r.id + c.key);
          return l.by[c.key];
        }).concat(
          E.CH.map((c) => {
            assert.ok(C.CASE[c.key][r.id], r.id + c.key);
            return C.CASE[c.key][r.id];
          }),
        )
      : [l.t];
    for (const t of lines)
      if (!/^teach|^empty/.test(r.id))
        assert.ok(!buttons.test(t), `${r.id} gives the answer away: ${t}`);
    if (r.id !== 'teachTap') for (const t of lines) assert.match(t, /\?/, r.id);
    if (l.by && l.easy) for (const c of E.CH) assert.ok(l.easy[c.key]);
  }
});
test('ranks: one per milestone, never lost, and not reachable by opening every era', () => {
  const prog = (n, ok = 0, three = 0) =>
    A.progress(E, {
      best: Object.fromEntries(
        E.CH.slice(0, n).map((c, i) => [c.key, { stars: i < three ? 3 : 1 }]),
      ),
      lab: {
        found: Object.fromEntries(E.CH.slice(0, n).map((c) => [c.key, 1])),
        ok: Object.fromEntries(E.CH.slice(0, ok).map((c) => [c.key, 1])),
      },
    });
  assert.deepEqual(
    [0, 1, 2, 3, 4, 5, 6, 7, 8].map((n) => A.rank(prog(n))),
    [0, 1, 2, 3, 4, 4, 5, 6, 6],
  );
  assert.equal(A.rank(prog(8, 6, 0)), 6);
  assert.equal(A.rank(prog(8, 5, 1)), 6);
  assert.equal(A.rank(prog(8, 6, 1)), 7);
  assert.equal(A.rank(prog(0), 5), 5);
  assert.equal(A.rank(A.progress(E, { best: {}, set: { open: true }, reach: 7 })), 0);
  assert.equal(
    A.rank(A.progress(E, { best: { soup: { stars: 3 } } })),
    0,
    'an old save without a notebook still loads',
  );
  assert.deepEqual(
    A.RANKS.map((r) => r.id),
    Object.keys(C.RANK_TEXT),
  );
  assert.equal(A.RANKS.length, 7);
});
test('every classic experiment has one supported answer and an explanation for each other one', () => {
  assert.deepEqual(
    Object.keys(C.LAB),
    E.CH.map((c) => c.key),
  );
  const one = (o) => {
    assert.equal(o.filter((x) => x[1]).length, 1);
    o.filter((x) => !x[1]).forEach((x) => assert.ok(x[2] && x[2].length > 20, x[0]));
  };
  for (const [k, L] of Object.entries(C.LAB)) {
    assert.ok(L.v.length >= 2, k);
    L.v.forEach((v) => {
      assert.equal(v.opts.length, 3);
      one(v.opts);
      assert.match(v.q, /\?$/);
    });
    const [q, ...a] = L.read;
    assert.match(q, /\?$/);
    assert.equal(a.filter((x) => x[1]).length, 1);
    assert.ok(C.FIGS[L.fig], k);
    assert.ok(L.src && L.found && L.edge && L.link && L.name);
    assert.ok(E.EDGES[k], k);
  }
  one(C.PLAN.opts);
});
test('random wobble in the example numbers never changes what the bars say', () => {
  for (const [k, L] of [...Object.entries(C.LAB), ...Object.entries(C.CASE)])
    for (const a of L.chart.bars)
      for (const b of L.chart.bars)
        if (a[1] > b[1] * 1.25 + 3)
          assert.ok(a[1] * (1 - a[2]) > b[1] * (1 + b[2]), `${k}: ${a[0]} and ${b[0]}`);
});
test('every phage era has a figure and a dilemma, and both strategies are right under some conditions', () => {
  assert.deepEqual(
    Object.keys(C.CASE),
    E.CH.map((c) => c.key),
  );
  for (const [k, L] of Object.entries(C.CASE)) {
    assert.ok(C.FIGS[L.fig] && (!L.res || C.FIGS[L.res]), k);
    for (const f of ['era', 'title', 'name', 'concept', 'found', 'link', 'src'])
      assert.ok(L[f], k + f);
    assert.equal(L.v.length, 2);
    for (const v of L.v) {
      assert.equal(v.opts.length, 2);
      assert.equal(v.opts.filter((o) => o[1]).length, 1);
      assert.match(v.q, /\?$/);
      for (const o of v.opts) {
        assert.ok(o[3], o[0]);
        assert.ok(C.OPT_ICON[o[0]], o[0]);
        if (!o[1]) assert.ok(o[2].length > 20, o[0]);
      }
    }
    if (k !== 'today') {
      const right = L.v.map((v) => v.opts.find((o) => o[1])[0]);
      assert.notEqual(right[0], right[1], k + ': the conditions should change the answer');
    }
    const [q, ...a] = L.read;
    assert.match(q, /\?$/);
    assert.equal(a.filter((x) => x[1]).length, 1);
  }
});
test('figures: every file exists, is cached offline, has labels inside the picture and says what it gets wrong', () => {
  const sw = read('sw.js');
  const cached = vm.runInNewContext(sw + ';FILES', { self: { addEventListener() {} } });
  for (const f of cached)
    if (f !== './')
      assert.ok(
        fs.existsSync(path.join(web, f)),
        f + ' is in sw.js but missing, which would break offline play',
      );
  for (const f of fs.readdirSync(path.join(web, C.IMG)))
    assert.ok(cached.includes(C.IMG + f), f + ' is not cached');
  for (const [k, F] of Object.entries(C.FIGS)) {
    assert.ok(cached.includes(C.IMG + F.file), k);
    assert.ok(F.alt && F.name && F.off.length > 40, k);
    assert.ok(F.spots.length >= 5);
    for (const [x, y, t, d] of F.spots)
      assert.ok(x > 2 && x < 98 && y > 2 && y < 98 && t && d, k + t);
  }
  for (let i = 1; i <= A.RANKS.length; i++) assert.ok(cached.includes(`${C.IMG}badge_${i}.png`));
});
test('one failed download does not stop the game from being saved for offline play', async () => {
  const load = (down) => {
    const on = {},
      saved = new Set(),
      cache = {
        match: async (f) => (saved.has(f) ? {} : undefined),
        add: async (f) => {
          if (down[f]-- > 0) throw new Error('no connection');
          saved.add(f);
        },
      };
    const lists = vm.runInNewContext(read('sw.js') + ';({CORE,EXTRA,FILES,BASICS})', {
      self: { addEventListener: (k, f) => (on[k] = f), skipWaiting() {} },
      caches: { open: async () => cache },
      setTimeout: (f) => setImmediate(f),
    });
    const send = (k, data) => new Promise((ok) => on[k]({ data, waitUntil: ok }));
    return { ...lists, saved, down, send };
  };
  const pic = C.IMG + 'badge_4.png';
  // a picture that never arrives: the game is saved, and the next visit fetches the picture
  const a = load({ [pic]: 99 });
  await a.send('install');
  for (const f of a.CORE) assert.ok(a.saved.has(f), f);
  await a.send('message', 'basics');
  assert.equal(a.saved.size, a.BASICS.length - 1);
  a.down[pic] = 0;
  await a.send('message', 'basics');
  assert.ok(a.saved.has(pic));
  // the first visit takes everything but the music and the moving pictures (tests/offline.test.js has the rest)
  assert.deepEqual([...a.saved].sort(), [...a.BASICS].sort());
  // a script that fails once is tried again; one that never arrives stops the install
  const b = load({ 'js/ui.js': 1 });
  await b.send('install');
  assert.ok(b.saved.has('js/ui.js'));
  await assert.rejects(load({ 'js/ui.js': 99 }).send('install'));
  // everything the page needs to start is on the must-have list
  for (const [, f] of read('index.html').matchAll(/<script src="([^"]+)"/g))
    assert.ok(a.CORE.includes(f), f + ' must be in CORE');
});
test('nothing in the game calls out to the network, and every script is cached for offline play', () => {
  const html = read('index.html'),
    sw = read('sw.js');
  for (const [, f] of html.matchAll(/<script src="([^"]+)"/g))
    assert.ok(sw.includes(`'${f}'`), f + ' missing from sw.js');
  for (const f of fs.readdirSync(path.join(web, 'js'))) {
    const code = read('js/' + f).replace(/^\s*\/\/.*$/gm, '');
    assert.ok(!/\bfetch\(|XMLHttpRequest|WebSocket|sendBeacon|import\(/.test(code), f);
    if (f === 'agent.js' || f === 'engine.js')
      assert.ok(!/Math\.random|Date\.now|document\./.test(code), f + ' must stay pure');
  }
});

test('every journal article in the source list has a DOI, listed once', () => {
  const papers = C.SOURCES.filter((s) => /\(\d{4}\)/.test(s) && !/University Press/.test(s)),
    dois = papers.map((s) => (s.match(/ doi:(10\.\d{4,}\/\S+)$/) || [])[1]);
  assert.ok(papers.length >= 34);
  papers.forEach((s, i) => assert.ok(dois[i], `no DOI: ${s}`));
  assert.strictEqual(new Set(dois).size, dois.length);
});

test('the game never links to another website, as the privacy page promises', () => {
  const code = ['index.html', ...fs.readdirSync(path.join(web, 'js')).map((f) => 'js/' + f)]
    .map(read)
    .join('\n');
  assert.ok(!/<a\b|window\.open|location\.(href|assign|replace)/.test(code));
});

test('the page tells search engines what it is, and it matches the link preview', () => {
  const html = read('index.html'),
    og = (k) => html.match(new RegExp(`<meta property="og:${k}" content="([^"]+)">`))[1],
    blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  assert.strictEqual(blocks.length, 1);
  const d = JSON.parse(blocks[0][1]);
  assert.deepStrictEqual(d['@type'], ['VideoGame', 'WebApplication']);
  assert.strictEqual(d.name, og('title'));
  assert.strictEqual(d.url, og('url'));
  assert.strictEqual(d.image, og('image'));
  assert.strictEqual(d.offers.price, 0);
  for (const k of ['description', 'inLanguage', 'genre']) assert.ok(d[k] && d[k].length, k);
  assert.ok(!d.aggregateRating && !d.review, 'no invented ratings');
  assert.strictEqual(html.match(/<link rel="canonical" href="([^"]+)">/)[1], og('url'));
});

test('every [icon] in the story text exists', () => {
  const { GCOL, ICONS } = vm.runInNewContext(read('js/icons.js') + ';({GCOL,ICONS})'),
    text = read('js/content.js').replace(/^\s*\/\/.*$/gm, ''),
    names = [...text.matchAll(/\[(\w+)\]/g)].map((m) => m[1]),
    wrong = names.filter((n) => !Object.hasOwn(GCOL, n) && !Object.hasOwn(ICONS, n));
  assert.ok(names.length > 0);
  assert.deepStrictEqual([...new Set(wrong)], [], 'unknown icon names');
});

test('every icon is referenced outside icons.js', () => {
  const icons = vm.runInNewContext(read('js/icons.js') + ';ICONS'),
    scripts = fs
      .readdirSync(path.join(web, 'js'))
      .filter((f) => f.endsWith('.js') && f !== 'icons.js'),
    text = [read('index.html'), ...scripts.map((f) => read('js/' + f))].join('\n');
  // Look for quoted names and [story] markers. The audio code also has a variable named home.
  for (const name of Object.keys(icons)) {
    const forms = ["'" + name + "'", '"' + name + '"', '`' + name + '`', '[' + name + ']'];
    assert.ok(
      forms.some((form) => text.includes(form)),
      'unused icon: ' + name,
    );
  }
});

test('app icons exist and match the sizes in the manifest', () => {
  const { icons } = JSON.parse(read('manifest.webmanifest'));
  assert.ok(icons.length > 0);
  for (const { src, sizes } of icons) {
    const file = path.join(web, src);
    assert.ok(fs.existsSync(file), src + ' is missing');
    const png = fs.readFileSync(file);
    const actual = `${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`;
    assert.equal(actual, sizes, `${src} is ${actual}, but the manifest says ${sizes}`);
  }
});

test('the pictures for the install window match the manifest and are not saved for offline play', () => {
  const { screenshots } = JSON.parse(read('manifest.webmanifest')),
    cached = vm.runInNewContext(read('sw.js') + ';FILES', { self: { addEventListener() {} } }),
    sizesOf = (shape) => screenshots.filter((s) => s.form_factor === shape).map((s) => s.sizes);
  let bytes = 0;
  for (const { src, sizes, type, form_factor, label } of screenshots) {
    const file = path.join(web, src);
    assert.ok(fs.existsSync(file), src + ' is missing');
    const jpg = fs.readFileSync(file);
    bytes += jpg.length;
    assert.equal(type, 'image/jpeg', src);
    assert.equal(jpg.readUInt16BE(0), 0xffd8, src + ' is not a JPEG');
    // skip the blocks before the frame header (C0 to C2), which has the height and the width
    let at = 2;
    while (jpg[at + 1] < 0xc0 || jpg[at + 1] > 0xc2) at += 2 + jpg.readUInt16BE(at + 2);
    const high = jpg.readUInt16BE(at + 5),
      wide = jpg.readUInt16BE(at + 7),
      actual = `${wide}x${high}`;
    assert.equal(actual, sizes, `${src} is ${actual}, but the manifest says ${sizes}`);
    assert.equal(form_factor, wide > high ? 'wide' : 'narrow', src);
    // Chrome leaves out pictures that are too small, too big or too long
    const [short, long] = [wide, high].sort((a, b) => a - b);
    assert.ok(short >= 320 && long <= 3840 && long <= 2.3 * short, `Chrome won't show ${src}`);
    assert.match(label, /^[A-Z][^.]+\.$/, src + ' needs one sentence as its label');
    assert.ok(!cached.includes(src), src + ' is not needed offline');
  }
  const phone = sizesOf('narrow');
  assert.ok(phone.length === 2 || phone.length === 3, 'two or three pictures for phones');
  assert.equal(new Set(phone).size, 1, 'Chrome wants them in the same shape');
  assert.equal(sizesOf('wide').length, 1, 'one picture for computers');
  assert.ok(bytes < 1e6, `together they are ${bytes} bytes, and 1 MB is the limit`);
});

test('every game file is saved for offline play', () => {
  const cached = vm.runInNewContext(read('sw.js') + ';FILES', { self: { addEventListener() {} } }),
    notNeeded = [
      'sw.js',
      'icons/share.jpg',
      'LICENSE-three.txt',
      'fonts/OFL-Baloo2.txt',
      'fonts/OFL-Nunito.txt',
      // only the install window shows them
      ...JSON.parse(read('manifest.webmanifest')).screenshots.map((s) => s.src),
    ],
    files = fs
      .readdirSync(web, { recursive: true, withFileTypes: true })
      .filter((d) => d.isFile() && d.name !== '.DS_Store')
      .map((d) => path.relative(web, path.join(d.parentPath, d.name)).replaceAll(path.sep, '/'));
  for (const f of files)
    assert.ok(cached.includes(f) || notNeeded.includes(f), f + ' is missing from FILES in sw.js');
});

test('relative documentation links exist', () => {
  const root = path.join(__dirname, '..');
  const docs = ['README.md', 'CONTRIBUTING.md', 'CREDITS.md', 'docs/make-your-own.md'];
  for (const doc of docs) {
    const content = fs.readFileSync(path.join(root, doc), 'utf8');
    const markdown = /\]\(\s*(?:<([^>]+)>|([^)\s]+))(?:\s+[^)]*)?\)/g;
    const html = /\b(?:src|href)\s*=\s*["']([^"']+)["']/g;
    const links = [
      ...Array.from(content.matchAll(markdown), (m) => m[1] || m[2]),
      ...Array.from(content.matchAll(html), (m) => m[1]),
    ];
    for (const link of links) {
      if (/^(?:[a-z][a-z\d+.-]*:|\/\/|#)/i.test(link)) continue;
      const target = decodeURIComponent(link.split(/[?#]/)[0]);
      if (!target) continue;
      const file = target.startsWith('/')
        ? path.join(root, target.slice(1))
        : path.resolve(root, path.dirname(doc), target);
      assert.ok(fs.existsSync(file), `${doc} links to a file that does not exist: ${link}`);
    }
  }
});

test('each help page has one main landmark containing its only top-level heading', () => {
  const docs = path.join(__dirname, '../docs');
  for (const page of fs.readdirSync(docs).filter((name) => name.endsWith('.html'))) {
    const html = fs.readFileSync(path.join(docs, page), 'utf8');
    assert.equal(html.match(/<main\b/gi)?.length, 1, page);
    assert.equal(html.match(/<h1\b/gi)?.length, 1, page);
    assert.match(html, /<main\b[^>]*>[\s\S]*<h1\b[\s\S]*<\/main>/i, page);
  }
});

test('local links on published help pages exist', () => {
  const docs = path.join(__dirname, '../docs');
  const site = new URL('https://kroy3.github.io/primordial-app/');
  const pages = ['support.html', 'privacy.html', '404.html'];
  for (const page of pages) {
    const html = fs.readFileSync(path.join(docs, page), 'utf8');
    for (const [, link] of html.matchAll(/\b(?:href|src)\s*=\s*["']([^"']*)["']/gi)) {
      const url = new URL(link, new URL(page, site));
      if (url.origin !== site.origin) continue;
      const message = page + ' links to a missing file: ' + link;
      assert.ok(url.pathname.startsWith(site.pathname), message);
      const file = decodeURIComponent(url.pathname.slice(site.pathname.length)) || 'index.html';
      assert.ok(
        fs
          .statSync(path.join(pages.includes(file) ? docs : web, file), { throwIfNoEntry: false })
          ?.isFile(),
        message,
      );
    }
  }
});
