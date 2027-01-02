// ===================== GAME FLOW & SCREENS =====================
(function () {
  'use strict';
  const { CH, GENES, TRAITS, DIFF, COST, EVENTS } = ENG;
  const startTitle = document.title;
  const LEVELS = ['easy', 'normal', 'hard']; // to choose from. DIFF.first is only for the first game
  const inApp = !!(
    window.webkit &&
    window.webkit.messageHandlers &&
    window.webkit.messageHandlers.haptic
  );
  const LESS = matchMedia('(prefers-reduced-motion:reduce)');
  const T = (s) =>
    s.replace(/\[(\w+)\]/g, (m, k) => (GCOL[k] ? geneBadge(k, 21) : ICONS[k] ? iconSVG(k, 18) : m));
  const pct = (x) =>
    x <= 0 ? '0%' : x < 0.01 ? 'under 1%' : x >= 0.995 ? '100%' : Math.round(x * 100) + '%';
  const chap = (s) => s.replace(/\bera(s?)\b/g, 'chapter$1'); // the engine still says era
  const plural = (n, w, p = `${w}s`) => `${n} ${n === 1 ? w : p}`;

  // ---------- saving (on this device only) ----------
  const KEY = 'primordial.v2';
  const blank = () => ({
    best: {},
    genes: [],
    ach: {},
    reach: 0,
    run: null,
    daily: null,
    looked: 0,
    coached: false,
    rank: 0,
    lab: { found: {}, ok: {}, notes: {}, seen: {}, cs: {}, last: {}, figs: {} },
    talk: {}, // gossip already heard, and gene pictures already shown
    publications: [], // papers in Primordial Science, see journal.js
    author: '', // the name on them, typed by the player and never sent anywhere
    // how it all adds up, see meta.js
    labStreak: 0,
    bestStreak: 0,
    lastDaily: '',
    fragToday: 0,
    assayFragments: 0,
    slips: 0,
    credit: null,
    place: 0,
    hands: {}, // puzzles solved, by kind
    news: {}, // sections with something the player hasn't opened yet: a dot on the title screen
    set: {
      music: 0.7,
      sfx: 0.8,
      muted: false,
      buzz: true, // vibration, where the device can
      calm: LESS.matches,
      open: false,
      agent: true,
      hands: true, // do some moves by hand, see hands.js
      diff: 'easy', // new players start gently. Settings and the title screen offer more
    },
  });
  // Every save goes through this, from this browser or from a file: what older versions didn't have is filled in, and
  // what is damaged is repaired.
  function revive(s) {
    const d = blank();
    if (s && s.set)
      Object.assign(d, s, {
        set: Object.assign(d.set, s.set),
        lab: Object.assign(d.lab, s.lab),
      });
    JOURNAL.clean(d);
    META.clean(ENG, d);
    if (d.rank && !AGENT.RANKS[d.rank - 1]) d.rank = 0;
    // a rank earned before this version, or before the journal, is simply there
    d.place = META.place(META.impact(ENG, d, Object.keys(NOTES)), d.place);
    return d;
  }
  let stored = null;
  try {
    stored = JSON.parse(localStorage.getItem(KEY));
  } catch (e) {}
  let D = revive(stored);
  let warnedAboutSaving = false;
  const save = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(D));
    } catch (e) {
      if (warnedAboutSaving) return;
      warnedAboutSaving = true;
      toast(
        iconSVG('lock', 24, '#ffcf5a'),
        "Can't save",
        "You'll lose your new progress when you close this page.",
      );
    }
  };

  let S = null,
    ci = 0,
    busy = false,
    mode = { type: 'title' },
    losses = 0,
    low = 99,
    popGene = -1,
    kin = new Map(), // every cell of this run: its parent, when it was born, when it got the gene
    runSeed = 0,
    closer = null,
    rookie = false, // Chapters 1 and 2 until they are won once: guided, one new button at a time
    tip = null, // what the guide says this turn, and which button it means
    told = {}, // which of its remarks the player has read
    timers = 0;
  // Calm is a setting, but a device that asks for less motion always gets it.
  const still = () => D.set.calm || LESS.matches;
  function settle() {
    W.calm(still());
    MOVE.calm(still());
    document.body.classList.toggle('calm', still());
  }
  // the sound and the movement, as the settings say
  function tune() {
    SND.setVol('music', D.set.music);
    SND.setVol('sfx', D.set.sfx);
    SND.setMuted(D.set.muted);
    drawMute();
    settle();
  }
  function haptic(k) {
    if (!D.set.buzz) return;
    try {
      if (inApp) window.webkit.messageHandlers.haptic.postMessage(k);
      else if (navigator.vibrate && !D.set.muted)
        navigator.vibrate(
          k === 'rank' ? [40, 70, 90] : k === 'heavy' ? 40 : k === 'warning' ? 25 : 12,
        );
    } catch (e) {}
  }
  const later = (f, ms) => {
    const t = timers;
    setTimeout(() => {
      if (t === timers) f();
    }, ms);
  }; // dropped if the player leaves the era

  function award(k) {
    if (D.ach[k]) return;
    D.ach[k] = 1;
    save();
    const [n, d] = TROPHIES[k];
    toast(iconSVG('trophy', 26, '#ffcf5a'), n, d);
    SND.sfx('badge');
  }
  // one at a time, so a promotion never hides a trophy
  const toasts = [];
  let toastOn = false;
  function toast(icon, a, b, cl = '') {
    if (toasts.length < 6) toasts.push([icon, a, b, cl]);
    if (!toastOn) nextToast();
  }
  function nextToast() {
    const q = toasts.shift();
    if (!q) {
      toastOn = false;
      return;
    }
    toastOn = true;
    const el = $('toast');
    el.innerHTML = `${q[0]}<span><b>${q[1]}</b><small>${q[2]}</small></span>`;
    el.className = 'on ' + q[3];
    setTimeout(
      () => {
        el.classList.remove('on');
        setTimeout(nextToast, 480);
      },
      toasts.length ? 2200 : 3600,
    );
  }

  // ---------- career ranks and the notebook ----------
  function checkRank() {
    const had = D.rank,
      now = AGENT.rank(AGENT.progress(ENG, D), had);
    if (now <= had) return null;
    D.rank = now;
    news('creds');
    const n = RANK_TEXT[AGENT.RANKS[now - 1].id];
    toast(emblem(now - 1, 46), 'New badge: ' + n, 'You find it in your credentials.', 'rankup');
    SND.sfx('rank');
    haptic('rank');
    return now;
  }
  // ---------- impact factor, academic rank and what comes next ----------
  const impact = () => META.impact(ENG, D, Object.keys(NOTES));
  function climb() {
    const now = META.place(impact(), D.place);
    if (now <= D.place) return;
    D.place = now;
    news('creds');
    toast(
      iconSVG('trophy', 26, '#ffcf5a'),
      'You are now: ' + META.LADDER[now].name,
      `Impact factor ${impact().toFixed(1)}`,
      'rankup',
    );
    SND.sfx('rank');
    haptic('rank');
  }
  // the nearest thing to unlock, at the end of every run
  function nextUp() {
    const n = META.next(D, impact());
    if (!n) return '';
    const part = n.have / n.need,
      say =
        n.kind === 'rank'
          ? `Impact factor ${n.have.toFixed(1)} of ${n.need}`
          : `${n.have} of ${n.need} assay fragments`;
    return `<div class="nextup"><b>${part >= 0.8 ? 'Almost there: ' : 'Next: '}${n.kind === 'rank' ? n.name : `special issue ${n.n + 1}`}</b><i role="img" aria-label="${say}"><u style="width:${Math.round(part * 100)}%"></u></i><small aria-hidden="true">${say}</small></div>`;
  }
  const perks = () => D.genes.filter((g) => ENG.PERKS[g]);
  const progress = {
    hands: () => [Object.values(D.hands).reduce((a, n) => a + n, 0), TROPHY_GOALS.hands],
    curious: () => [D.looked, TROPHY_GOALS.curious],
    observer: () => [Object.keys(D.lab.figs).length, TROPHY_GOALS.observer],
    notes: () => [
      CH.filter((c) => D.lab.found[c.key]).length +
        Object.keys(NOTES).filter((k) => D.lab.notes[k]).length,
      CH.length + Object.keys(NOTES).length,
    ],
    allstars: () => [CH.filter((c) => D.best[c.key]?.stars === 3).length, CH.length],
  };
  function checkAward(k) {
    const [have, need] = progress[k]();
    if (have >= need) award(k);
  }
  function logFound(k, n) {
    D.lab.cs[k] = { ...D.lab.cs[k], [n]: 1 };
    const first = !D.lab.found[k];
    D.lab.found[k] = 1;
    save();
    if (first) {
      news('guide');
      checkAward('notes');
      checkRank();
    }
  }
  // 0 is the phage-era dilemma, 1 the classic experiment. A save from before the phage eras only knows the classics.
  const caseOf = (k, n) => (n ? LAB[k] : CASE[k]),
    logged = (k) =>
      D.lab.found[k] ? [0, 1].filter((n) => (D.lab.cs[k] ? D.lab.cs[k][n] : n)) : [];
  const theCase = (k) =>
    caseOf(
      k,
      mode.lab && mode.lab.ch === ci && mode.lab.c != null ? mode.lab.c : logged(k)[0] || 0,
    );
  const news = (k) => {
    D.news[k] = 1;
    save();
  };
  function logNote(k) {
    if (D.lab.notes[k]) return;
    D.lab.notes[k] = 1;
    news('creds');
    toast(iconSVG('book', 24, '#ffcf5a'), 'Field note logged', NOTES[k][0]);
    checkAward('notes');
  }

  // ---------- cards ----------
  let lastFocus = null;
  function show(html, o = {}) {
    const p = $('pop'),
      open = !$('ov').classList.contains('hidden');
    if (!open) lastFocus = document.activeElement;
    closer = o.close || null;
    p.className =
      'card' +
      (o.wide ? ' wide' : '') +
      (o.lab ? ' labcard' : '') +
      (o.tall ? ' tall' : '') +
      (o.post ? ' postbox' : '') +
      (open ? ' stay' : '');
    $('ov').classList.toggle('labview', !!o.lab);
    $('ov').dataset.stay = o.lab ? '1' : '';
    if (!document.body.classList.contains('docked')) closeDrawer();
    p.innerHTML =
      (closer
        ? `<button class="x" data-x aria-label="Close">${iconSVG('close', 20, '#12304a')}</button>`
        : '') + html;
    // long cards scroll, but the way on stays in view
    const ok = p.querySelector(':scope > .ok');
    if (ok) {
      const way = document.createElement('div');
      way.className = 'way';
      ok.replaceWith(way);
      way.append(ok);
    }
    const h = p.querySelector('h2');
    if (h) {
      h.id = 'popH';
      p.setAttribute('aria-labelledby', 'popH');
    }
    p.style.animation = 'none';
    void p.offsetWidth;
    p.style.animation = '';
    $('ov').classList.remove('hidden');
    document.body.classList.add('sheet');
    p.scrollTop = 0;
    hideInspect();
    p.focus({ preventScroll: true });
    hush();
    morph(p);
    countUp(p);
    const x = p.querySelector('[data-x]');
    if (x) x.onclick = closeCard;
  }
  // Numbers count up to their value. A screen reader only gets the value.
  const counted = (v, d = 0) =>
    `<span class="sr">${v.toFixed(d)}</span><span aria-hidden="true" data-count="${v}" data-dec="${d}">${v.toFixed(d)}</span>`;
  function countUp(root) {
    const l = [...root.querySelectorAll('[data-count]')];
    if (still() || !l.length) return;
    const t0 = performance.now() + 220,
      step = (t) => {
        if (!l[0].isConnected) return;
        const k = Math.max(0, Math.min(1, (t - t0) / 850)),
          e = 1 - (1 - k) ** 3;
        l.forEach((x) => (x.textContent = (x.dataset.count * e).toFixed(x.dataset.dec)));
        if (k < 1) requestAnimationFrame(step);
      };
    step(t0);
  }
  // The card is gone at once for the game. What sinks away is only a picture of it.
  function sink() {
    const p = $('pop');
    if (still() || $('ov').classList.contains('hidden')) return;
    const r = p.getBoundingClientRect(),
      g = p.cloneNode(true),
      top = p.scrollTop;
    [g, ...g.querySelectorAll('[id]')].forEach((x) => x.removeAttribute('id'));
    g.querySelectorAll('[data-pic]').forEach((x) => x.removeAttribute('data-pic')); // nothing in it starts to play
    g.className = p.className + ' ghost';
    g.setAttribute('aria-hidden', 'true');
    g.inert = true;
    g.style.cssText = `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px`;
    document.body.append(g);
    g.scrollTop = top;
    setTimeout(() => g.remove(), 260);
  }
  function hide() {
    sink();
    $('ov').classList.add('hidden');
    document.body.classList.remove('sheet');
    W.cover(0, 0);
    closer = null;
    if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
  }
  // A card is a sheet at the bottom, or a rail on the right of wide screens. The camera frames the cells in the rest.
  const wideView = () => innerWidth > innerHeight;
  function makeRoom() {
    if ($('ov').classList.contains('hidden')) return;
    // where the card ends up, not where it is while it slides in
    const { offsetLeft: x, offsetTop: y } = $('pop');
    if (wideView()) {
      W.cover(innerWidth - x, 0);
      document.body.style.setProperty('--rail', innerWidth - x + 'px');
    } else W.cover(0, innerHeight - y);
  }
  if (window.ResizeObserver) new ResizeObserver(makeRoom).observe($('pop'));
  // One or two lines, and the rest for whoever taps.
  function beat(html, more = '', label = 'Read more') {
    const cut = html.match(/^.{25,}?[.!?](?:<\/b>)?(?= )/),
      rest = (cut ? `<p>${html.slice(cut[0].length)}</p>` : '') + more;
    return `<p class="beat">${cut ? cut[0] : html}</p>${rest ? lore(label, rest) : ''}`;
  }
  const lore = (label, html) =>
    `<details class="lore"><summary>${label}</summary><div>${html}</div></details>`;
  function closeCard() {
    if (closer) {
      const c = closer;
      SND.sfx('back');
      hide();
      c();
    }
  }
  $('ov').addEventListener('click', (e) => {
    if (e.target === $('ov') && !$('ov').dataset.stay) closeCard();
  });
  const on = (id, f) => {
    const b = $(id);
    if (b)
      b.onclick = () => {
        SND.sfx('tap');
        f();
      };
  };
  const starRow = (n, s = 34, anim) =>
    `<div class="stars" role="img" aria-label="${n} of 3 stars">${[0, 1, 2]
      .map(
        (i) =>
          `<span style="display:flex">${iconSVG('star', s, i < n ? '#e9a820' : '#d8d2c1')
            .replace('<svg', '<svg style="animation-delay:' + (anim ? 0.35 + i * 0.3 : 0) + 's"')
            .replace(' style="vertical-align:-0.18em"', '')}</span>`,
      )
      .join('')}</div>`;

  // ---------- pictures ----------
  // PICS lists what exists. A picture that is missing or fails to load is left out, and the 3D world takes its place.
  const noPic = new Set(),
    PIC = (window.PIC = (n) => (PICS[n] && !noPic.has(n) ? `${IMG}${n}.webp` : '')),
    img = (n, w = 1280, h = 720) =>
      `<img src="${PIC(n)}" alt="${PICS[n]}" data-pic="${n}" width="${w}" height="${h}" draggable="false">`;
  document.addEventListener(
    'error',
    (e) => {
      const n = e.target.dataset && e.target.dataset.pic;
      if (!n) return;
      noPic.add(n);
      const who = Object.values(CAST).find((c) => c.face === n);
      if (who && who.model && !e.target.dataset.drawn) {
        e.target.dataset.drawn = 1;
        e.target.src = W.portrait(who.model);
      } else {
        const f = e.target.closest('figure');
        e.target.remove();
        if (f && !f.querySelector('img')) f.remove();
      }
    },
    true,
  );
  // One picture, or a morph from one to the next: the second opens as a soft circle from the point where things change.
  function banner(from, to, at = '50% 48%') {
    const a = PIC(from) && from !== to ? from : '',
      b = PIC(to) ? to : '';
    if (!a && !b) return '';
    if (!a || !b) return `<figure class="pic">${img(a || b)}</figure>`;
    return `<figure class="pic morph" style="--at:${at}">${img(a).replace(/alt="[^"]*"/, 'alt=""')}${img(b)}</figure>`;
  }
  function morph(root) {
    const f = root.querySelector('.morph:not(.go)');
    if (!f) return;
    if (still()) return void f.classList.add('go', 'still');
    Promise.all([...f.querySelectorAll('img')].map((x) => x.decode().catch(() => {}))).then(() =>
      requestAnimationFrame(() => f.classList.add('go')),
    );
  }
  const face = (k, cl = '') => {
    const c = CAST[k],
      src = PIC(c.face) || (c.model ? W.portrait(c.model) : '');
    return `<img class="face ${cl}" src="${src}" alt="" ${PIC(c.face) ? `data-pic="${c.face}"` : ''} width="256" height="256" draggable="false" style="--who:${c.color}">`;
  };
  const says = (k, line, cl = '') =>
    `<div class="say ${cl}">${face(k)}<p><b style="--who:${CAST[k].color}">${CAST[k].name}<span class="sr">:</span></b> ${line}</p></div>`;

  // ---------- the story between the simulations ----------
  // A full screen with one chapter's world. Steps: { h, sub, line: [who, text], html, pic, go }.
  let scene = null;
  function playScene(steps, done, ch, cast, world) {
    timers++;
    closeHand();
    busy = false;
    closeDrawer(true);
    hide();
    hush();
    $('title').classList.add('hidden');
    document.body.classList.remove('at-title');
    document.body.classList.add('in-lab', 'in-story');
    $('vig').classList.remove('risk');
    world ? world() : W.stage(ch, cast);
    MOVE.soon(steps.flatMap((q) => [q.line && CAST[q.line[0]].face, q.pic]).filter(Boolean));
    const el = $('scene');
    scene = { steps, i: -1, done };
    el.innerHTML = `<div class="shot" aria-hidden="true"></div><header><span id="scH"></span><button class="quiet" data-skip>Skip</button></header><div class="talk" role="log" aria-live="polite" aria-relevant="additions"></div><footer><span class="dots" aria-hidden="true">${steps.map(() => '<i></i>').join('')}</span><button class="ok" data-next>Next</button></footer>`;
    el.classList.remove('hidden');
    el.querySelector('[data-skip]').onclick = (e) => {
      e.stopPropagation();
      SND.sfx('back');
      endScene();
    };
    el.onclick = () => stepScene();
    stepScene(true);
    el.querySelector('[data-next]').focus({ preventScroll: true });
  }
  function stepScene(first) {
    if (!scene) return;
    if (++scene.i >= scene.steps.length) {
      SND.sfx('tap');
      return endScene();
    }
    const el = $('scene'),
      q = scene.steps[scene.i],
      talk = el.querySelector('.talk'),
      shot = el.querySelector('.shot');
    if (!first) SND.sfx('tap');
    if (q.head != null) el.querySelector('#scH').innerHTML = q.head;
    if (q.run) q.run();
    if (q.pic === '') {
      shot.innerHTML = '';
      delete shot.dataset.now;
      W.rest(false);
    }
    if (q.pic && PIC(q.pic) && shot.dataset.now !== q.pic) {
      shot.innerHTML = banner(shot.dataset.now, q.pic);
      shot.dataset.now = q.pic;
      shot.style.setProperty('--now', `url(${PIC(q.pic)})`);
      morph(shot);
      // the picture covers the whole screen, so the 3D scene behind it can rest
      const seen = scene;
      Promise.all([...shot.querySelectorAll('img')].map((x) => x.decode())).then(
        () => scene && scene === seen && shot.dataset.now === q.pic && W.rest(true),
        () => {},
      );
    }
    if (q.clear) talk.innerHTML = '';
    talk.querySelectorAll(':scope > *').forEach((x) => x.classList.add('old'));
    talk.insertAdjacentHTML('beforeend', q.line ? says(...q.line) : q.html);
    // on wide screens the bubbles sit on top of the cast, so only the newest line stays
    while (talk.children.length > (innerWidth > innerHeight ? 1 : 3))
      talk.firstElementChild.remove();
    W.speak(q.line ? CAST[q.line[0]].model : null);
    el.querySelectorAll('.dots i').forEach((d, i) => d.classList.toggle('on', i <= scene.i));
    el.querySelector('[data-next]').textContent = q.go || 'Next';
  }
  function endScene() {
    if (!scene) return;
    const d = scene.done;
    scene = null;
    $('scene').classList.add('hidden');
    $('scene').innerHTML = '';
    document.body.classList.remove('in-story');
    W.rest(false);
    d();
  }
  const chapterHead = (i) => `Chapter ${i + 1}: ${CH[i].title}`;
  function gossip(i, done) {
    const q = CHAPTERS[i],
      c = CH[i],
      n = `ch${i + 1}_`;
    SND.era(c.key);
    SND.setTension(0.1);
    playScene(
      [
        {
          head: '',
          pic: n + 'open',
          html: `<div class="opening"><small>Chapter ${i + 1} of ${CH.length}, ${c.era.charAt(0).toLowerCase() + c.era.slice(1)}</small><h2 class="logo" data-word="${c.title}">${c.title}</h2><p>${q.sub}</p></div>`,
          go: 'Listen in',
        },
        ...q.lines.map((line, k) => ({
          line,
          clear: !k,
          head: k ? null : chapterHead(i),
          pic: n + 'gossip',
        })),
        {
          clear: true,
          html: `<div class="rumor"><small>So the rumor is:</small><q>${q.rumor}</q><p>${beginner(i) ? 'Is it true? Your turn. Watch where the new gene comes from.' : "Is it true? You can't ask cells. But you can test it."}</p></div>`,
          go: beginner(i) ? 'Start' : 'Test it in the lab',
        },
      ],
      () => {
        D.talk[c.key] = 1;
        save();
        done();
      },
      i,
      q.cast,
    );
  }
  // After a win: one look at what is coming.
  function cliffhanger(i, done) {
    const q = CHAPTERS[i],
      who = q.next[0],
      to = Math.min(i + 1, CH.length - 1);
    playScene(
      [
        {
          head: i + 1 < CH.length ? 'Meanwhile...' : 'One more voice',
          pic: `ch${i + 1}_next`,
          line: q.next,
          go: i + 1 < CH.length ? 'What happens next?' : 'Treat the patient',
        },
      ],
      done,
      to,
      [CAST[who].model],
    );
  }
  const verdict = (i) =>
    mode.type === 'daily'
      ? ''
      : `<div class="rumor"><small>The rumor was:</small><q>${CHAPTERS[i].rumor}</q><p><b>${CHAPTERS[i].verdict}</b> ${CHAPTERS[i].truth}</p></div>`;

  // What the chapter was about: the verdict on the rumor in one line, the science behind a tap.
  // The advice about antibiotics is never hidden.
  function science(i) {
    const k = CH[i].key,
      fact = `<div class="fact"><h3>In real life</h3>${STORY[k].fact}</div>`,
      open = k === 'today';
    return (
      (mode.type === 'daily'
        ? ''
        : `<p class="beat">“${CHAPTERS[i].rumor}” <b>${CHAPTERS[i].verdict}</b></p>`) +
      (open ? fact : '') +
      lore('The science behind it', verdict(i) + (open ? '' : fact))
    );
  }

  // ---------- gossip during the simulation ----------
  // Now and then one cell comments on what just happened. Never two at once, never two turns in a row, never over the panels.
  // It has its own seeded dice, so listening in never changes what the simulation does.
  let chat = null;
  const sayEl = $('say');
  function hush() {
    sayEl.classList.add('hidden');
    if (chat) {
      clearTimeout(chat.t);
      cancelAnimationFrame(chat.f);
    }
  }
  function overhear(rep) {
    if (!chat || S.gen - chat.last < 2) return;
    const me = S.cells.filter((x) => !x.bad),
      any = (l) => l[Math.floor(chat.R() * l.length)],
      star = W.star(),
      of = (l) => {
        const ids = l.map((x) => x.id).filter((id) => S.cells.some((x) => x.id === id));
        return ids.length ? any(ids) : null;
      };
    let kind = 'calm',
      id = null;
    if (rep.event) kind = 'event';
    else if (rep.virus) kind = 'virus';
    else if (rep.died + (rep.hostsDied || 0) > 1 || S.cells.length < 4) kind = 'close';
    else if (rep.got.length || rep.fixed || rep.hostGot) {
      kind = 'got';
      id = of(rep.got);
    } else if (rep.gained.length) {
      kind = 'gene';
      id = of(rep.gained);
    } else if (rep.act === 'shelter') kind = 'shelter';
    else if (rep.broke && chat.R() < 0.6) {
      kind = 'broke';
      id = of(S.cells.filter((x) => x.bad));
    }
    if (chat.R() > (kind === 'calm' ? 0.45 : 0.9)) return;
    if (id == null)
      id = chat.R() < 0.5 && me.some((x) => x.id === star) ? star : me.length ? any(me).id : null;
    const left = CHAPTERS[ci].chat[kind].filter((l) => !chat.used.has(l));
    if (id == null || !left.length) return;
    const line = any(left);
    chat.used.add(line);
    chat.last = S.gen;
    chat.t = setTimeout(() => bubble(id, line), still() ? 300 : 1000);
  }
  function bubble(id, line) {
    if (
      !S ||
      S.over ||
      S.eventKey ||
      mode.type === 'title' ||
      !$('ov').classList.contains('hidden')
    )
      return;
    const place = () => {
      const p = W.screenOf(id),
        side = $('bottom').offsetTop <= 0, // sideways phones have the controls on the right
        top = $('top').getBoundingClientRect().bottom + 6,
        bottom = side ? innerHeight - 8 : $('bottom').offsetTop - 6,
        right = side
          ? $('bottom').getBoundingClientRect().left
          : docked()
            ? $('drawer').getBoundingClientRect().left
            : innerWidth,
        w = sayEl.offsetWidth,
        h = sayEl.offsetHeight;
      if (!p || bottom - top < h + 20) return false;
      const x = Math.max(8, Math.min(right - w - 8, p.x - w / 2)),
        under = p.y - p.r - h - 12 < top,
        y = under ? p.y + p.r + 12 : p.y - p.r - h - 12;
      sayEl.style.transform = `translate(${Math.round(x)}px,${Math.round(Math.max(top, Math.min(bottom - h, y)))}px)`;
      sayEl.style.setProperty('--tip', Math.max(16, Math.min(w - 16, p.x - x)).toFixed(0) + 'px');
      sayEl.classList.toggle('under', under);
      return true;
    };
    const name = id === W.star() ? W.starName() : '';
    sayEl.innerHTML = `${name ? `<b>${name}<span class="sr">:</span></b> ` : '<span class="sr">A cell: </span>'}${line}`;
    sayEl.classList.remove('hidden');
    if (!place()) return hush();
    const follow = () => {
      if (!place()) return hush();
      chat.f = requestAnimationFrame(follow);
    };
    if (!still()) chat.f = requestAnimationFrame(follow);
    chat.t = setTimeout(hush, 4200);
  }

  // ---------- a new gene, up close ----------
  // The first time a chapter's gene turns up: into the lucky cell, before and after. A tap skips it.
  function geneZoom(rep) {
    const g = [...rep.gained, ...rep.got].find(
        (x) => PIC(`gene_${x.gene}_a`) && PIC(`gene_${x.gene}_b`) && !D.talk['gene_' + x.gene],
      ),
      el = $('zoom');
    if (!g || S.over || S.eventKey) return false;
    D.talk['gene_' + g.gene] = 1;
    save();
    const p = W.screenOf(g.id) || { x: innerWidth / 2, y: innerHeight / 2 };
    el.style.setProperty('--x', p.x + 'px');
    el.style.setProperty('--y', p.y + 'px');
    el.style.setProperty('--pic', `url(${new URL(PIC(`gene_${g.gene}_a`), location)})`);
    el.style.setProperty('--cut', ({ nif: 41, oxy: 62, res: 66 }[g.gene] || 50) + '%'); // tall screens: which part to keep
    el.innerHTML = `${banner(`gene_${g.gene}_a`, `gene_${g.gene}_b`)}<p>${T(`[${g.gene}]`)} <b>${GENES[g.gene].name}</b>, seen from inside the cell</p>`;
    el.classList.remove('hidden');
    const t = setTimeout(() => morph(el), still() ? 0 : 1100),
      end = setTimeout(shut, still() ? 2500 : 3900);
    function shut() {
      clearTimeout(t);
      clearTimeout(end);
      el.classList.add('hidden');
      el.onclick = null;
    }
    el.onclick = shut;
    return true;
  }

  // ---------- panels ----------
  $('muteBtn').onclick = () => {
    D.set.muted = !D.set.muted;
    SND.setMuted(D.set.muted);
    drawMute();
    save();
  };
  function drawMute() {
    $('muteBtn').innerHTML = iconSVG(D.set.muted ? 'mute' : 'sound', 22, '#fff');
    $('muteBtn').setAttribute('aria-label', D.set.muted ? 'Turn sound on' : 'Turn sound off');
  }
  $('menuBtn').innerHTML = iconSVG('menu', 22, '#fff');
  $('menuBtn').onclick = () => {
    SND.sfx('tap');
    pauseMenu();
  };
  const keyHint = (n) => `<span class="keyhint" aria-hidden="true">${n}</span>`;
  const ACTS = [
    ['grow', 'Grow'],
    ['share', 'Share'],
    ['mutate', 'Mutate'],
    ['shelter', 'Shelter'],
  ];
  $('acts').innerHTML = ACTS.map(
    ([k, n], i) =>
      `<button class="act ${k}" data-a="${k}" aria-keyshortcuts="${i + 1}">${keyHint(i + 1)}<span class="cost">${COST[k] < 0 ? '+1' : COST[k]}${iconSVG('atp', 11, '#ffcf5a')}</span>${iconSVG(k, 28, '#fff')}<b>${n}</b><small></small></button>`,
  ).join('');
  document.querySelectorAll('[data-a]').forEach((b) => (b.onclick = () => play(b.dataset.a)));
  $('strip').onclick = () => {
    SND.sfx('tap');
    report();
  };

  function ribbon() {
    return mode.ribbon || [];
  }
  function renderTL() {
    const list = mode.type === 'daily' ? mode.plan.eras : CH.map((_, i) => i),
      at = list.indexOf(ci);
    $('tl').innerHTML =
      `<div class="fill" style="width:calc((100% - 36px)*${list.length > 1 ? at / (list.length - 1) : 0})"></div>` +
      list
        .map((i) => {
          const c = CH[i],
            g = ribbon().includes(i) ? c.need : null,
            now = i === ci && !g;
          return `<div class="node ${g ? 'done' : ''} ${now ? 'now' : ''} ${i === popGene ? 'pop' : ''}"><div class="dot" style="${g ? 'background:' + GCOL[g] : ''}">${iconSVG(g || ERA_ICON[c.key], 17, g ? '#fff' : now ? '#ffe7a6' : '#7fa5b5')}</div><small>${ERA_SHORT[c.key]}</small></div>`;
        })
        .join('');
    popGene = -1;
  }
  function haveCount() {
    return CH[S.ch].hosts ? ENG.hostsWon(S) : ENG.carriers(S);
  }
  function renderHUD() {
    const c = CH[S.ch],
      o = ENG.odds(S),
      m = ENG.mods(S),
      lvl = ENG.meterLevel(S),
      k = haveCount(),
      done = !!S.over;
    $('chTitle').textContent = c.title;
    $('chEra').textContent = c.era;
    $('turn').textContent = `${S.gen} of ${c.gens}`;
    $('goal').innerHTML =
      `<span>${T(rookie ? `Get ${c.win} ${FIRST.LESSONS[S.ch].goal}` : STORY[c.key].goal)}</span><span class="count ${k >= c.win ? 'met' : ''}" title="You need ${c.win} at the end. Broken cells don't count.">${k} of ${c.win}</span>`;
    const left = c.meter.invert ? 1 - lvl : lvl,
      r = o.strike,
      rc = r > 0.6 ? '#ff6b5e' : r > 0.25 ? '#ffb648' : '#59d99a',
      marks = c.doses || c.pulses;
    $('meters').innerHTML =
      `<div class="panel"><div class="lab"><span>${c.meter.label}</span><b>${marks ? `${marks.filter((d) => d <= S.gen).length} of ${marks.length}` : pct(left)}</b></div><div class="bar"><i style="width:${left * 100}%;background:${c.meter.col}"></i></div></div>
   <div class="panel" title="Chance that each ${c.hosts ? (c.hostKind === 'plant' ? 'plant' : 'giant cell') : 'cell'} without the gene dies next turn"><div class="lab"><span>${rookie ? 'No ' + geneBadge(c.need, 17) : `Next turn${c.hosts ? '' : ', no ' + geneBadge(c.need, 17)}`}</span><b style="color:${rc}">${done ? '–' : r <= 0 ? 'safe' : pct(r) + ' ' + (rookie ? FIRST.LESSONS[S.ch].fate : 'risk')}</b></div><div class="bar"><i style="width:${done ? 0 : r * 100}%;background:${rc}"></i></div></div>`;
    $('vig').classList.toggle('risk', !done && r > 0.6);
    const bad = S.cells.filter((x) => x.bad).length;
    $('strip').innerHTML =
      `<span><b>${S.cells.length}</b> cell${S.cells.length === 1 ? '' : 's'}</span><span>${geneBadge(c.carrier || c.need, 19)} <b>${pct(S.cells.length ? S.cells.filter((x) => x.g.has(c.carrier || c.need) && !x.bad).length / S.cells.length : 0)}</b></span>${bad ? `<span style="color:#ffb3b3"><b>${bad}</b> broken</span>` : ''}${spark()}${iconSVG('chart', 19, '#a7c7d4')}`;
    $('energy').innerHTML =
      iconSVG('atp', 15, '#ffcf5a') +
      `<span>Energy ${S.energy}</span>` +
      Array.from({ length: m.maxE }, (_, i) => `<i class="${i < S.energy ? 'on' : ''}"></i>`).join(
        '',
      ) +
      `<button class="botbtn" data-bot aria-label="Open the research agent">${iconSVG('phage', 17, '#d8c9ff')}Phage-Bot</button>`;
    const sub = {
      grow: c.key === 'land' ? 'more helpers' : `${pct(o.lucky)} lucky per copy`,
      share: c.hosts
        ? `${pct(o.share)} per ${c.hostKind === 'plant' ? 'plant' : 'giant'}`
        : c.shareGene
          ? `${pct(o.share)} per cell`
          : 'no gene here, mends broken',
      mutate: `${pct(o.luckyMut)} lucky per copy`,
      shelter: r > 0 ? `risk drops to ${pct(o.strikeSheltered)}` : 'no danger yet',
    };
    if (rookie) {
      sub.grow = 'every cell copies itself';
      sub.mutate = 'more mistakes, more luck';
      sub.share = `${pct(o.share)} chance per cell`;
      sub.shelter = 'fewer cells die';
    }
    document.body.classList.toggle('rookie', rookie);
    document.body.classList.toggle('firstgame', rookie && !S.ch);
    document.body.classList.toggle('calmsea', r <= 0);
    document.body.classList.toggle('onemove', !has('mutate') && !has('share'));
    document.querySelectorAll('[data-a]').forEach((b) => {
      const a = b.dataset.a;
      b.querySelector('small').textContent = sub[a];
      b.disabled = !ENG.canAct(S, a) || !!S.eventKey;
      b.hidden = !has(a);
      b.classList.toggle(
        'pulse',
        rookie
          ? !done && !!tip && a === tip.act
          : !D.coached && mode.type === 'story' && S.gen === 0 && S.ch === 0 && a === 'grow',
      );
    });
    SND.setTension(done ? 0 : Math.max(lvl * 0.75, r) * 0.95 + 0.05);
  }
  const has = (a) => !rookie || FIRST.moves(S.gen, S.ch).includes(a);
  // The guide stays until Chapters 1 and 2 are each won once. Whoever picks Extinction doesn't want one.
  const beginner = (i) =>
    i < FIRST.LESSONS.length &&
    mode.type !== 'daily' &&
    !D.best[CH[i].key] &&
    (mode.diff || D.set.diff) !== 'hard';
  function guideMe(rep = {}) {
    const c = CH[S.ch];
    tip = FIRST.LESSONS[S.ch].guide(
      {
        gen: S.gen,
        gens: c.gens,
        have: haveCount(),
        win: c.win,
        canMutate: ENG.canAct(S, 'mutate'),
        canShare: ENG.canAct(S, 'share'),
        died: rep.died,
        broke: rep.broke,
        virus: rep.virus,
      },
      told,
    );
    told[tip.id] = 1;
  }
  const guideText = () =>
    `<div class="guide">${iconSVG('bulb', 20, '#ffcf5a')}<p>${T(tip.text.replace(/<b>\w+<\/b>[.,:]/g, '<span class="nb">$&</span>'))}</p></div>`;
  function spark() {
    const h = S.hist,
      H = Math.max(10, ...h.map((p) => p.n)),
      G = CH[S.ch].gens,
      x = (i) => (i / G) * 100,
      y = (v) => 24 - (v / H) * 22;
    const L = (k) =>
      h.map((p, i) => `${i ? 'L' : 'M'}${x(p.gen).toFixed(1)} ${y(p[k]).toFixed(1)}`).join('');
    return `<svg class="spark" viewBox="0 0 100 26" preserveAspectRatio="none" aria-hidden="true"><path d="${L('n')}" fill="none" stroke="#86a9b8" stroke-width="2" vector-effect="non-scaling-stroke"/><path d="${L('k')}" fill="none" stroke="#5db4ff" stroke-width="2.5" vector-effect="non-scaling-stroke"/></svg>`;
  }

  const P = (ic, col, html, cl = '') =>
    `<p class="${cl}">${ic ? iconSVG(ic, 18, col) : ''}<span>${T(html)}</span></p>`;
  function whyText(rep) {
    const c = CH[S.ch],
      L = [],
      who = c.hostKind === 'plant' ? 'plant' : 'giant';
    if (rep.act === 'grow' || rep.act === 'mutate') {
      let s = rep.born ? `${plural(rep.born, 'new copy', 'new copies')}.` : 'No room to copy.';
      if (rep.broke) s += ` ${rep.broke} came out broken.`;
      if (rep.gained.length)
        s += ` <b>${plural(rep.gained.length, 'lucky mistake')}</b> made ${[...new Set(rep.gained.map((g) => '[' + g.gene + ']'))].join(' ')}`;
      else if (rep.born) s += ' No lucky mistakes.';
      if (rep.crowded) s += ' The water is full.';
      L.push(P(rep.act, rep.act === 'grow' ? '#59d99a' : '#b79bff', s));
    }
    if (rep.act === 'share') {
      let s = c.hosts
        ? rep.hostGot
          ? `<b>${plural(rep.hostGot, who)}</b> took in [${c.need}]!`
          : ENG.hostPower(S)
            ? `No ${who} took the gene this time.`
            : `None of your cells has [${c.carrier}] to offer yet.`
        : rep.got.length
          ? `<b>${plural(rep.got.length, 'cell')}</b> took [${rep.got[0].gene}] from neighbors!`
          : c.shareGene
            ? 'Your cells reached out but got nothing useful.'
            : 'Nobody nearby has the gene you need.';
      if (rep.fixed)
        s += ` ${rep.fixed} broken ${rep.fixed === 1 ? 'cell was' : 'cells were'} mended.`;
      L.push(P('share', '#ff8ec0', s));
      if (rep.virus)
        L.push(
          P(
            'virus',
            '#d08bff',
            `A virus came along and killed <b>${plural(rep.virus, 'cell')}</b>.`,
          ),
        );
    }
    if (rep.act === 'shelter') L.push(P('shelter', '#7fd0ff', 'Your cells huddled up and waited.'));
    const dead = c.hosts ? rep.hostsDied : rep.died,
      lab = rep.dose ? '<b>Antibiotic dose!</b> ' : rep.pulse ? '<b>Oxygen wave!</b> ' : '';
    if (dead)
      L.push(
        P(
          'dead',
          '#ff7b7b',
          `${lab}<b>${plural(dead, c.hosts ? who : 'cell')}</b> ${(dead === 1 && STORY[c.key].death1) || STORY[c.key].death}.`,
        ),
      );
    else if (rep.kp > 0) L.push(P('calm', '#7fd8ff', lab + 'Everyone made it through this turn.'));
    else L.push(P('calm', '#7fd8ff', 'Nature is calm. For now.'));
    if (rep.faded) L.push(P('dead', '#c3a0a0', `${plural(rep.faded, 'broken cell')} faded away.`));
    return L.join('');
  }

  // With the guide: what the move did and who died. Nothing else.
  const ACT_COL = { grow: '#59d99a', mutate: '#b79bff', share: '#ff8ec0', shelter: '#7fd0ff' };
  function shortWhy(rep) {
    const g = `[${CH[S.ch].need}]`;
    let s = `${plural(rep.born, 'new copy', 'new copies')}`;
    if (rep.broke) s += `, ${rep.broke} broken`;
    if (rep.gained.length) s += `, <b>${rep.gained.length} with a new gene ${g}</b>`;
    if (rep.act === 'share')
      s = rep.got.length
        ? `<b>${plural(rep.got.length, 'cell')} got ${g}</b> from a neighbor`
        : `Your cells reached out, but none got ${g}`;
    if (rep.act === 'shelter') s = 'Your cells huddled up. Nobody copied';
    if (rep.fixed) s += `. ${plural(rep.fixed, 'broken cell')} mended`;
    return (
      P(rep.act, ACT_COL[rep.act], s + '.') +
      (rep.virus
        ? P('virus', '#d08bff', `A virus killed <b>${plural(rep.virus, 'cell')}</b>.`)
        : '') +
      (rep.died
        ? P('dead', '#ff7b7b', `<b>${plural(rep.died, 'cell')}</b> ${FIRST.LESSONS[S.ch].died}.`)
        : '')
    );
  }
  // Phage-Bot goes first. The next step fills in when it is silent, on top, so small screens never hide it.
  const withNext = (why, said) => (said ? why + said : nextStep() + why);
  // On the easiest level, until this chapter is won once: where the gene stands and what moves it on.
  function nextStep() {
    const c = CH[S.ch];
    if (S.diff !== 'easy' || mode.type === 'daily' || D.best[c.key] || S.over || S.eventKey)
      return '';
    const holds = (g) => S.cells.filter((x) => !x.bad && x.g.has(g)).length,
      k = haveCount(),
      id = FIRST.next({
        have: k,
        win: c.win,
        half: c.key === 'nitro' && holds('half'),
        hosts: !!c.hosts,
        crew: c.carrier && holds(c.carrier),
        neighbors: !!c.shareGene,
        canShare: ENG.canAct(S, 'share'),
        canMutate: ENG.canAct(S, 'mutate'),
      }),
      word = {
        g: `[${c.need}]`,
        c: `[${c.carrier}]`,
        k,
        n: c.win,
        who: c.hostKind === 'plant' ? 'plants' : 'giants',
      };
    return P(
      'bulb',
      '#ffcf5a',
      FIRST.NEXT[id].replace(/\{(\w+)\}/g, (_, w) => word[w]),
      'next',
    );
  }

  // ---------- Dr. Phage-Bot, the research agent ----------
  // AGENT decides what is worth saying, this part shows it and keeps the notebook.
  let bot = { mem: AGENT.fresh(), log: [], acts: [] };
  function botText(id) {
    const c = CH[S.ch],
      k = c.key,
      e = S.diff === 'easy',
      l = BOT[id];
    if (id === 'brief' && !D.lab.found[k]) return STORY[k].hint;
    if ((id === 'brief' || id === 'recall') && !(e && l.easy)) return theCase(k)[id] || l.by[k];
    return (l.by ? (e && l.easy ? l.easy : l.by)[k] : (e && l.easy) || l.t).replace(
      /\{g\}/g,
      `[${c.need}]`,
    );
  }
  function botSay(rep, prevStrike = 0) {
    const novice = !D.coached && mode.type === 'story' && S.ch === 0;
    const r = AGENT.observe(
      AGENT.view(ENG, S, { rep, prevStrike, acts: bot.acts, known: D.lab.found, novice }),
      bot.mem,
    );
    bot.mem = r.mem;
    r.notes.forEach(logNote);
    if (!r.id) return '';
    const t = T(botText(r.id));
    bot.log.unshift({ gen: S.gen, t });
    const pb = document.querySelector('.botbtn');
    if (pb && !docked()) pb.classList.add('new');
    return `<button class="bot" data-bot>${iconSVG('phage', 20, '#d8c9ff')}<span><b>Phage-Bot:</b> ${t}</span></button>`;
  }
  // The four moves again, with their true odds and what each would be for a phage.
  // On wide screens the agent sits beside the game and stays open. Everywhere else it opens over the controls, never over the cells.
  const roomy = () => innerWidth >= 1100 && innerHeight >= 640,
    docked = () => document.body.classList.contains('docked');
  const MOVES = {
    grow: ['Grow the population', 'like a burst'],
    share: ['Share genes', 'like transduction'],
    mutate: ['Mutate genomes', 'like new tail fibers'],
    shelter: ['Shelter the population', 'like lysogenic latency'],
  };
  function drawBot() {
    const c = CH[S.ch],
      k = c.key,
      o = ENG.odds(S),
      bad = S.cells.filter((x) => x.bad).length,
      el = $('drawer'),
      [now, ...old] = bot.log,
      who = c.hosts ? (c.hostKind === 'plant' ? 'plants' : 'giants') : 'healthy cells',
      L = mode.type !== 'daily' && D.lab.found[k] ? theCase(k) : null;
    el.innerHTML = `<header><span class="who">${iconSVG('phage', 26, '#d8c9ff')}<span><b>Dr. Phage-Bot</b><small>Research agent</small></span></span><button class="icon" data-shut aria-label="Close the research agent">${iconSVG('close', 18, '#fff')}</button></header>
   ${now ? `<p class="now">${now.t}</p>` : '<p class="now">Nothing to report yet. Make a move and I\'ll watch.</p>'}
   <div class="moves">${ACTS.map(([a]) => `<button class="${a}" data-m="${a}" ${ENG.canAct(S, a) && !S.eventKey && !S.over ? '' : 'disabled'}>${iconSVG(a, 20, '#fff')}<span><b>${MOVES[a][0]}</b><small>${COST[a] < 0 ? '+1' : COST[a]}${iconSVG('atp', 11, '#ffcf5a')} ${document.querySelector(`[data-a=${a}] small`).textContent}, ${MOVES[a][1]}</small></span></button>`).join('')}</div>
   <ul class="watch"><li><b>${haveCount()} of ${c.win}</b> ${who} needed</li><li><b>${o.strike > 0 ? pct(o.strike) : 'No'}</b> risk next turn without the gene</li><li><b>${bad}</b> of ${S.cells.length} cells broken</li></ul>
   ${L ? `<div class="lablink">${figure(L.fig, 'mini')}<p><b>${L.era || L.title}.</b> ${T(L.found)}</p></div>` : `<p class="old">${T(STORY[k].hint)}</p>`}${old
     .slice(0, 4)
     .map((q) => `<p class="old"><b>Turn ${q.gen}:</b> ${q.t}</p>`)
     .join('')}
   <button class="link" data-book>Open my notebook</button>`;
    el.querySelector('[data-shut]').onclick = () => {
      SND.sfx('back');
      if (docked()) {
        D.set.agent = false;
        save();
      }
      closeDrawer(true);
    };
    el.querySelector('[data-book]').onclick = () => {
      SND.sfx('tap');
      profile('book');
    };
    el.querySelectorAll('[data-m]').forEach((b) => (b.onclick = () => play(b.dataset.m)));
  }
  function openDrawer() {
    if (!S || rookie || mode.type === 'title' || !$('ov').classList.contains('hidden')) return;
    hideInspect();
    if (roomy()) {
      D.set.agent = true;
      save();
      dock();
      return;
    }
    drawBot();
    const el = $('drawer'),
      b = $('bottom'),
      side = b.offsetTop <= 0;
    el.style.height = side ? '' : Math.max(210, b.offsetHeight - 14) + 'px';
    el.classList.toggle('side', side);
    el.classList.remove('hidden');
    bot.open = true;
    el.scrollTop = 0;
    el.focus({ preventScroll: true });
  }
  function dock() {
    const want =
      roomy() &&
      D.set.agent &&
      S &&
      !rookie &&
      mode.type !== 'title' &&
      !document.body.classList.contains('in-lab');
    if (!want) {
      if (docked()) closeDrawer(true);
      return;
    }
    const el = $('drawer'),
      was = docked();
    drawBot();
    el.style.height = '';
    el.classList.remove('hidden', 'side');
    el.classList.add('dock');
    document.body.classList.add('docked');
    if (!was) W.resize();
    const pb = document.querySelector('.botbtn');
    if (pb) pb.classList.remove('new');
  }
  function closeDrawer(all) {
    if (docked()) {
      if (!all) return;
      document.body.classList.remove('docked');
      $('drawer').classList.remove('dock');
      W.resize();
    }
    $('drawer').classList.add('hidden');
    const pb = document.querySelector('.botbtn');
    if (pb && bot.open) pb.classList.remove('new');
    bot.open = false;
  }
  $('bottom').addEventListener('click', (e) => {
    if (e.target.closest('[data-bot]') && !docked()) {
      SND.sfx('tap');
      openDrawer();
    }
  });
  addEventListener('resize', () => {
    if (S && (docked() || $('drawer').classList.contains('hidden'))) dock();
  });

  // ---------- field observation: a figure up close, with labels ----------
  const figure = (k, cl = '') =>
    `<button class="fig ${cl}" data-fig="${k}" aria-label="Look closer: ${FIGS[k].name}"><img src="${IMG + FIGS[k].file}" alt="${FIGS[k].alt}" width="1600" height="900" draggable="false"><span>${iconSVG('target', 15, '#fff')} Look closer</span></button>`;
  let scope = null;
  function openScope(k) {
    const F = FIGS[k],
      n = F.spots.length;
    scope = { k, i: 0, seen: new Set(), back: document.activeElement };
    SND.sfx('data');
    hideInspect();
    $('scope').innerHTML =
      `<header><span><small>Microscopic field observation</small><b id="scT">${F.name}</b></span><button class="icon" data-sx aria-label="Close">${iconSVG('close', 20, '#fff')}</button></header>
   <div class="pan"><div class="plate"><img src="${IMG + F.file}" alt="${F.alt}" width="1600" height="900" draggable="false">${F.spots.map(([x, y, t], i) => `<button class="spot" data-s="${i}" style="left:${x}%;top:${y}%" aria-label="${i + 1}: ${t}">${i + 1}</button>`).join('')}</div></div>
   <footer><div class="legendary" aria-live="polite"></div><nav><button data-sp aria-label="Previous label">Back</button><span></span><button data-sn>Next</button></nav></footer>`;
    $('scope').classList.remove('hidden');
    $('scope').querySelector('[data-sx]').onclick = () => {
      SND.sfx('back');
      closeScope();
    };
    $('scope')
      .querySelectorAll('[data-s]')
      .forEach((b) => (b.onclick = () => look(+b.dataset.s)));
    $('scope').querySelector('[data-sp]').onclick = () => look(scope.i - 1);
    $('scope').querySelector('[data-sn]').onclick = () =>
      scope.i === n ? closeScope() : look(scope.i + 1);
    look(0, true);
    $('scope').querySelector('[data-sn]').focus({ preventScroll: true });
  }
  function look(i, first) {
    const F = FIGS[scope.k],
      n = F.spots.length,
      q = $('scope');
    if (i < 0 || i > n) return;
    scope.i = i;
    scope.seen.add(i);
    if (!first) SND.sfx('tap');
    const p = F.spots[i];
    q.querySelectorAll('.spot').forEach((b, j) => {
      b.classList.toggle('sel', j === i);
      b.classList.toggle('seen', scope.seen.has(j));
    });
    q.querySelector('.legendary').innerHTML = p
      ? `<b>${p[2]}</b><p>${p[3]}</p>`
      : `<b class="off">${iconSVG('bulb', 19, '#ffcf5a')} What this picture gets wrong</b><p>${F.off}${inApp ? '' : ` Found another mistake? Tell us at <b class="addr">${REPO}</b>`}</p>`;
    q.querySelector('nav span').textContent = `${i + 1} of ${n + 1}`;
    q.querySelector('[data-sp]').disabled = i === 0;
    q.querySelector('[data-sn]').textContent = i === n ? 'Done' : 'Next';
    if (p) {
      const pan = q.querySelector('.pan'),
        pl = q.querySelector('.plate');
      pan.scrollTo({
        left: (pl.offsetWidth * p[0]) / 100 - pan.clientWidth / 2,
        behavior: first || still() ? 'auto' : 'smooth',
      });
    }
    if (scope.seen.size === n + 1 && !D.lab.figs[scope.k]) {
      D.lab.figs[scope.k] = 1;
      save();
      checkAward('observer');
    }
  }
  function closeScope() {
    if (!scope) return;
    $('scope').classList.add('hidden');
    const b = scope.back;
    scope = null;
    if (b && b.isConnected && b.focus) b.focus({ preventScroll: true });
  }
  document.addEventListener('click', (e) => {
    const f = e.target.closest('[data-fig]'),
      b = e.target.closest('[data-ba]');
    if (f) openScope(f.dataset.fig);
    if (e.target.closest('[data-opening]')) opening(title);
    const dive = e.target.closest('.dive');
    if (dive) dive.classList.add('still'); // a tap ends the long zoom
    // a gene from the Field guide: the cell before it had the gene, morphing into the cell that has it
    if (b) {
      const k = `gene_${b.dataset.ba}_`,
        old = b.parentElement.querySelector('.pic');
      if (old) return old.remove();
      b.insertAdjacentHTML('afterend', banner(k + 'a', k + 'b'));
      setTimeout(() => morph(b.parentElement), still() ? 0 : 700);
    }
  });

  // ---------- a turn ----------
  function play(a) {
    if (
      busy ||
      hand ||
      !S ||
      S.over ||
      S.eventKey ||
      !has(a) ||
      !$('ov').classList.contains('hidden')
    )
      return;
    SND.unlock();
    if (!ENG.canAct(S, a)) {
      SND.sfx('nope');
      toast(iconSVG('atp', 24, '#ffcf5a'), 'Not enough energy', 'Grow to earn 1 energy.');
      return;
    }
    hideInspect();
    closeDrawer();
    const kind = handPlan('before', a);
    if (kind) {
      SND.sfx('tap');
      openHand(kind, () => move(a));
    } else move(a);
  }
  function move(a) {
    busy = true;
    const risk = ENG.odds(S).strike,
      had = { energy: S.energy, k: haveCount() },
      rep = ENG.stepGen(S, a);
    remember();
    bot.acts.push(a);
    low = Math.min(low, S.cells.length);
    const kind = handPlan('after', a, rep);
    later(() => (busy = false), kind ? 800 : 420);
    if (kind === 'lucky') W.conceal(newborn(rep));
    W.sync(rep);
    showOff(rep, had);
    if (a === 'mutate') D.talk.mutate = 1;
    if (rookie && has('shelter')) D.talk.moves = D.talk.moves || 2; // the guide showed Share and Shelter
    if (rookie) guideMe(rep);
    renderHUD();
    $('why').innerHTML = rookie
      ? (S.over ? '' : guideText()) + shortWhy(rep)
      : withNext(whyText(rep), botSay(rep, risk));
    $('why').scrollTop = 0;
    W.resize();
    dock();
    if (S.ch === 0 && S.gen >= 4 && !D.coached) {
      D.coached = true;
      save();
    }
    SND.sfx(a, rep.born);
    if (rep.dose) SND.sfx('dose');
    else if (rep.pulse) SND.sfx('warn');
    if (rep.gained.length || rep.got.length) SND.sfx('gene');
    if (rep.died || rep.hostsDied || rep.faded)
      SND.sfx('death', rep.died + rep.hostsDied * 2 + rep.faded);
    if (rep.virus) SND.sfx('virus');
    haptic(
      rep.gained.length || rep.got.length
        ? 'success'
        : rep.dose
          ? 'heavy'
          : rep.died || rep.hostsDied || rep.virus
            ? 'warning'
            : 'light',
    );
    if (rep.gained.length) award('first');
    hush();
    if (S.over) later(S.over === 'win' ? eraWin : eraLose, 1700);
    else if (S.eventKey) later(eventCard, 1000);
    else if (kind) later(() => openHand(kind, () => later(() => geneZoom(rep), 500), rep), 780);
    else {
      overhear(rep);
      later(() => geneZoom(rep), 900);
    }
  }

  // ---------- hands-on puzzles ----------
  // Some moves the player does by hand, see hands.js. Skipping is free, and there is no clock.
  let hand = null, // the puzzle on screen
    bout = { at: -9, count: 0, skips: 0, last: null, R: Math.random }; // this chapter's puzzles
  const mainGene = () => CH[S.ch].carrier || CH[S.ch].need;
  // cells in which the chapter's gene has just appeared for the very first time
  function newborn(rep) {
    const g = CH[S.ch].need,
      all = S.cells.filter((x) => x.g.has(g)),
      l = all.filter((x) => rep.gained.some((q) => q.id === x.id && q.gene === g));
    return l.length === all.length ? l.map((x) => x.id) : [];
  }
  function handPlan(when, act, rep) {
    if (!D.set.hands || mode.type === 'daily' || S.over || S.eventKey) return null;
    const c = CH[S.ch],
      has = S.cells.filter((x) => x.g.has(mainGene())).length;
    return HANDS.pick(
      {
        when,
        act,
        key: c.key,
        ch: S.ch,
        gen: S.gen,
        gens: c.gens,
        gapped: S.gen + (rep ? 0 : 1) - bout.at,
        count: bout.count,
        skips: bout.skips,
        last: bout.last,
        seen: D.hands,
        shares: !!HANDS.DANGER[c.key],
        broken: S.cells.some((x) => x.bad),
        has: c.hosts ? 0 : has, // with hosts, the danger is about the hosts
        lacks: S.cells.length - has,
        strike: ENG.odds(S).strike,
        virus: rep && rep.virus,
        lucky: rep && newborn(rep).length > 0,
      },
      bout.R,
    );
  }
  const handSay = (k, more = {}) => {
    const g = mainGene(),
      m = { gene: `[${g}]`, n: 3, danger: (HANDS.DANGER[CH[S.ch].key] || {}).text, ...more };
    return T(HANDS.WORDS[hand.q.kind][k].replace(/\{(\w+)\}/g, (_, q) => m[q]));
  };
  function handTell(html, cl = '') {
    const p = $('hq');
    p.innerHTML = html;
    $('hands').classList.remove('slip', 'won');
    void p.offsetWidth; // so the shake starts again
    if (cl) $('hands').classList.add(cl);
  }
  const tile = (q) => `style="background:${HANDS.COLOR[q]}"`;
  function handBody(q) {
    if (q.kind === 'copy' || q.kind === 'mend')
      return `<div class="helix" aria-hidden="true">${q.strand.map((b, i) => `<div>${HANDS.piece(b)}<i data-slot="${i}">${q.gaps.includes(i) ? '' : HANDS.piece(HANDS.PAIR[b], true)}</i></div>`).join('')}</div>
      <div class="keys">${HANDS.BASES.map((b) => `<button data-h="${b}" aria-label="Piece ${b}">${HANDS.piece(b, true)}</button>`).join('')}</div>`;
    if (q.kind === 'spot')
      return `<div class="letters" style="--n:${q.a.length}"><small>Original</small><div>${q.a.map((b) => `<b ${tile(b)}>${b}</b>`).join('')}</div><small>Copy</small><div>${q.b.map((b, i) => `<button data-h="${i}" ${tile(b)} aria-label="Letter ${i + 1}: ${b}. The original has ${q.a[i]}.">${b}</button>`).join('')}</div></div>`;
    if (q.kind === 'kin')
      return `<div class="kin">${q.list.map((s, i) => `<button data-h="${i}" aria-pressed="false" aria-label="Cell ${i + 1}: ${s.join(' ')}">${s.map((b) => `<b ${tile(b)}>${b}</b>`).join('')}</button>`).join('')}</div>`;
    if (q.kind === 'job')
      return `<div class="jobs">${q.list.map((g, i) => `<button data-h="g${g}" aria-pressed="false" aria-label="${HANDS.GENE[g][0]}">${geneBadge(g, 34)}</button><button data-h="j${q.jobs[i]}" aria-pressed="false">${HANDS.GENE[q.jobs[i]][1]}</button>`).join('')}</div>`;
    if (q.kind === 'ring')
      return `<div class="rings">${q.list.map((g) => `<button data-h="${g}"><i style="border-color:${GCOL[g]}">${iconSVG(g, 26, '#fff')}</i>${HANDS.GENE[g][0]}</button>`).join('')}</div>`;
    if (q.kind === 'key')
      return `<div class="locks">${HANDS.phage(q.foot)}<span class="sr">The foot of the phage is ${HANDS.SHAPE[q.foot]}.</span><div>${q.list.map((s) => `<button data-h="${s}" aria-label="Cell with a ${HANDS.SHAPE[s]} opening">${HANDS.lock(s)}</button>`).join('')}</div></div>`;
    return '';
  }
  function openHand(kind, then, rep) {
    if (!S || S.over || S.eventKey || mode.type === 'title') return;
    const c = CH[S.ch],
      q = HANDS.make(kind, { seen: D.hands, key: c.key, ch: S.ch, need: c.need }, bout.R);
    hand = {
      q,
      then,
      slips: 0,
      step: 0,
      won: false,
      found: new Set(),
      back: document.activeElement,
    };
    bout.at = S.gen + (rep ? 0 : 1);
    if (kind !== 'lucky') bout.count++;
    bout.last = kind;
    hush();
    hideInspect();
    $('hands').innerHTML =
      `<header>${iconSVG('bulb', 20, '#ffcf5a')}<p id="hq" role="status">${handSay('ask')}</p><button id="hskip">Skip</button></header>${handBody(q)}`;
    $('hands')
      .querySelectorAll('[data-h]')
      .forEach((b, i) => {
        const key = String(i + 1);
        b.setAttribute('aria-keyshortcuts', q.gaps ? `${key} ${b.dataset.h}` : key);
        if (!q.gaps) b.insertAdjacentHTML('beforeend', keyHint(key));
      });
    $('hands').className = 'h-' + kind;
    document.body.classList.add('handson');
    $('hskip').onclick = skipHand;
    if (HANDS.INSCENE[kind]) sceneHand(kind);
    else nextSlot();
    W.resize(true);
    $('hands').focus({ preventScroll: true });
  }
  // DNA: which gap is next
  function nextSlot() {
    if (!hand.q.gaps) return;
    const i = hand.q.gaps[hand.step];
    document
      .querySelectorAll('#hands [data-slot]')
      .forEach((e) => e.classList.toggle('now', +e.dataset.slot === i));
    if (i == null) return;
    const s = document.createElement('span');
    s.className = 'sr';
    s.textContent = ` Piece ${hand.step + 1} of ${hand.q.gaps.length}: the partner of ${hand.q.strand[i]}.`;
    $('hq').append(s);
  }
  $('hands').addEventListener('click', (e) => {
    if (!hand) return;
    if (hand.won) return endHand(); // whoever has read it can go on
    const b = e.target.closest('[data-h]');
    if (b) tryHand(b);
  });
  function tryHand(b) {
    const { q } = hand,
      x = b.dataset.h;
    if (q.gaps) {
      const i = q.gaps[hand.step];
      if (HANDS.PAIR[q.strand[i]] !== x) return slipHand('', b);
      document.querySelector(`#hands [data-slot="${i}"]`).innerHTML = HANDS.piece(x, true);
      SND.sfx('pair', hand.step++);
      haptic('light');
      if (hand.step === q.gaps.length) return winHand('', q.kind === 'copy');
      handTell(handSay('ask'));
      return nextSlot();
    }
    // two taps make a pair
    if (q.kind === 'kin' || q.kind === 'job') {
      const one = document.querySelector('#hands .on'),
        side = (e) => q.kind === 'job' && e.dataset.h[0],
        press = (e, v) => {
          e.classList.toggle('on', v);
          e.setAttribute('aria-pressed', v);
        };
      if (b.classList.contains('yes')) return;
      if (one) press(one, false);
      if (one === b) return;
      if (!one || (q.kind === 'job' && side(one) === side(b))) {
        SND.sfx('tap');
        return press(b, true);
      }
      const [u, v] = [one, b].map((e) => e.dataset.h);
      if (q.kind === 'kin') {
        if (q.list[u].join() !== q.list[v].join()) return slipHand('', b);
        one.classList.add('yes');
        return winHand('', b);
      }
      if (u.slice(1) !== v.slice(1))
        return slipHand({ job: HANDS.GENE[(u[0] === 'g' ? u : v).slice(1)][1] }, b);
      for (const e of [one, b]) {
        e.classList.add('yes');
        if (e.dataset.h[0] === 'j') e.innerHTML = geneBadge(e.dataset.h.slice(1), 24) + e.innerHTML;
      }
      SND.sfx('pair', hand.step++);
      haptic('light');
      if (hand.step === q.list.length) return winHand('', b);
      return handTell(handSay('ask'));
    }
    if (q.kind === 'spot')
      return +x === q.at ? winHand({ a: q.a[q.at], b: q.b[q.at] }, b) : slipHand('', b);
    if (q.kind === 'ring')
      return x === q.need
        ? winHand('', b, CH[S.ch].hosts ? 'host' : 'done')
        : slipHand({ job: HANDS.GENE[x][1] }, b);
    if (q.kind === 'key') {
      // the phage goes there and tries
      const v = document.querySelector('#hands .virus'),
        r = b.getBoundingClientRect(),
        o = v.parentNode.getBoundingClientRect();
      v.style.setProperty('--dx', r.left + r.width / 2 - o.left - o.width / 2 + 'px');
      return x === q.foot ? winHand('', b) : slipHand('', b);
    }
  }
  function slipHand(more, b) {
    hand.slips++;
    SND.sfx('nope');
    haptic('warning');
    handTell(handSay('slip', more || {}), 'slip');
    if (b) {
      b.classList.remove('no');
      void b.offsetWidth;
      b.classList.add('no');
    }
    if (hand.slips > 1) hintHand();
  }
  function winHand(more, b, words = 'done') {
    const { q } = hand;
    hand.won = true;
    if (b && b.classList) b.classList.add('yes');
    D.hands[q.kind] = (D.hands[q.kind] || 0) + 1;
    bout.skips = 0;
    const r = HANDS.reward(ENG, S, q.kind, bout.R),
      // the very first turns don't show energy yet
      chip = r.cell
        ? ['copy', '+1 cell']
        : r.healed
          ? ['copy', '1 cell healed']
          : r.energy && !document.body.classList.contains('onemove') && ['atp', '+1 energy'];
    if (r.cell) {
      remember();
      W.sync();
      if (HANDS.WORDS[q.kind].cell) words = 'cell';
    }
    if (r.cell || r.healed) W.mark(r.cell || r.healed, '#7df0b4');
    handTell(
      handSay(words, more || {}) +
        (chip ? ` <em>${iconSVG(chip[0], 15, '#12304a')}${chip[1]}</em>` : ''),
      'won',
    );
    $('hskip').textContent = 'Go on';
    checkAward('hands');
    save();
    SND.sfx('chime');
    haptic('success');
    renderHUD();
    const h = hand;
    later(() => hand === h && endHand(), 2100);
  }
  function skipHand() {
    if (!hand) return;
    if (!hand.won) {
      bout.skips++;
      SND.sfx('tap');
    }
    endHand();
  }
  function endHand() {
    const f = hand && hand.then;
    closeHand();
    if (f) f();
  }
  function closeHand() {
    if (!hand) return;
    cancelAnimationFrame(hand.f);
    clearTimeout(hand.t);
    W.reveal();
    const { back } = hand;
    hand = null;
    $('hands').className = 'hidden';
    $('hands').innerHTML = $('spots').innerHTML = '';
    $('spots').classList.add('hidden');
    document.body.classList.remove('handson');
    W.resize(true);
    if (back && back.isConnected) back.focus({ preventScroll: true });
  }
  // Played with the real cells. Every cell that matters also has a button that follows it, for keyboards and
  // screen readers. Fingers and mice tap the picture itself.
  function sceneHand(kind) {
    const g = mainGene(),
      want =
        kind === 'lucky' ? S.cells.filter((x) => x.g.has(g)) : S.cells.filter((x) => !x.g.has(g)),
      rest = S.cells.filter((x) => !want.includes(x)).slice(0, 4),
      name = GENES[g].name;
    hand.want = new Set(want.map((x) => x.id));
    $('spots').innerHTML = [...want.slice(0, 5), ...rest]
      .sort((a, b) => a.id - b.id)
      .map(
        (x, i) =>
          `<button aria-keyshortcuts="${i + 1}" data-id="${x.id}" aria-label="Cell ${x.id}, ${kind === 'lucky' ? (hand.want.has(x.id) ? 'glowing' : 'ordinary') : hand.want.has(x.id) ? `without the ${name}` : `has the ${name}`}">${keyHint(i + 1)}</button>`,
      )
      .join('');
    $('spots').classList.remove('hidden');
    const follow = () => {
      if (!hand) return;
      for (const e of $('spots').children) {
        const p = W.screenOf(+e.dataset.id);
        e.hidden = !p;
        if (!p) continue;
        const d = Math.max(44, p.r * 2.5);
        e.style.width = e.style.height = d + 'px';
        e.style.transform = `translate(${(p.x - d / 2).toFixed(1)}px,${(p.y - d / 2).toFixed(1)}px)`;
      }
      hand.f = requestAnimationFrame(follow);
    };
    follow();
    hand.t = setTimeout(hintHand, 7000);
  }
  function spotFor(id) {
    let e = $('spots').querySelector(`[data-id="${id}"]`);
    if (!e) {
      e = document.createElement('button');
      e.dataset.id = id;
      e.tabIndex = -1;
      $('spots').append(e);
    }
    return e;
  }
  function hintHand() {
    if (!hand || hand.won || !hand.want) return;
    [...hand.want]
      .filter((id) => !hand.found.has(id))
      .slice(0, hand.q.n - hand.found.size)
      .forEach((id) => spotFor(id).classList.add('hint'));
  }
  $('spots').addEventListener('click', (e) => {
    const b = e.target.closest('[data-id]');
    if (b) tapCell(+b.dataset.id);
  });
  function tapCell(id, x, y) {
    if (!hand || !hand.want) return;
    if (hand.won) return endHand();
    // cells overlap: near enough to a right one counts
    if (x != null && !hand.want.has(id)) {
      const near = [...hand.want].find((q) => {
        const p = !hand.found.has(q) && W.screenOf(q);
        return p && Math.hypot(p.x - x, p.y - y) < Math.max(24, p.r * 1.3);
      });
      if (near) id = near;
    }
    if (id == null || hand.found.has(id)) return;
    if (!hand.want.has(id)) return slipHand();
    hand.found.add(id);
    const e = spotFor(id);
    e.classList.remove('hint');
    e.classList.add('got');
    if (hand.found.size >= hand.q.n) {
      if (hand.q.kind === 'lucky') {
        W.reveal();
        SND.sfx('gene');
      }
      return winHand();
    }
    SND.sfx('pair', hand.found.size);
    haptic('light');
    handTell(`${handSay('ask')} <b>${hand.found.size} of ${hand.q.n}</b>`);
  }

  // Show, don't tell: words that rise from the cells, a wave of light, or water that boils up.
  const STRESS = {
    soup: 'Starving',
    swap: 'Too hot',
    nitro: 'No nitrogen',
    oxygen: 'O\u2082 stress',
    merger: 'O\u2082 stress',
    together: 'Hunted',
    land: 'Sunburn',
    today: 'Antibiotic!',
  };
  function showOff(rep, had) {
    const c = CH[S.ch],
      k = haveCount(),
      l = [],
      say = (text, color, who) => l.push({ text, color, who }),
      goal = had.k < c.win && k >= c.win;
    if (goal) say('Goal reached!', '#7df0b4', 'gene');
    if (rep.died) say(`\u2212${plural(rep.died, 'cell')}`, '#ff9a8a', 'dying');
    if (rep.got.length && !c.hosts)
      say(`${plural(rep.got.length, 'gene')} shared`, '#ffa8d2', 'gene');
    if (rep.virus) say('Virus!', '#dcaaff', 'any');
    if (rep.act === 'shelter') say('Sheltered', '#a5e2ff', 'any');
    if (rep.fixed) say(`${rep.fixed} mended`, '#a8f0c8', 'any');
    if (S.energy > had.energy) say(`+${S.energy - had.energy} energy`, '#ffdf6e', 'any');
    if (
      !S.over &&
      !rep.died &&
      !c.hosts &&
      ENG.odds(S).strike >= 0.35 &&
      S.cells.some((x) => !x.g.has(c.need))
    )
      say(STRESS[c.key], '#ffc08a', 'danger');
    W.cues(l);
    const loss = rep.died / Math.max(1, S.cells.length + rep.died);
    if (loss >= 0.15 || rep.pulse || rep.dose) {
      W.react(false, Math.max(0.45, Math.min(1, loss * 2)));
      mood('bad');
    } else if (goal || rep.gained.length) {
      W.react(true);
      if (goal) mood('good');
    }
  }
  // the light of the whole scene shifts for a moment
  function mood(k) {
    const m = $('mood');
    m.className = '';
    void m.offsetWidth;
    m.className = k;
  }
  function remember() {
    const c = CH[S.ch],
      gene = c.carrier || c.need;
    for (const x of S.cells) {
      const k = kin.get(x.id) || [x.parent, x.turn, -1];
      if (k[2] < 0 && x.g.has(gene) && !x.bad) k[2] = S.gen;
      kin.set(x.id, k);
    }
  }
  // What a choice in a crisis risks and brings, measured by playing it 60 times on a copy.
  function stakes(f, note) {
    const p = (x) => Math.round(x * 100),
      n = S.cells.length || 1,
      many = (x) => plural(Math.max(1, Math.round(x)), 'cell'),
      risk = [],
      gain = [];
    if (f.most > 0.02)
      risk.push(
        f.most - f.least > 0.3
          ? `${p(f.least)}% to ${p(f.most)}% of your cells`
          : `about ${p((f.least + f.most) / 2)}% of your cells`,
      );
    if (f.broken >= 0.5) risk.push(`${many(f.broken)} broken`);
    if (f.virus > 0.05) risk.push(`${p(f.virus)}% chance of a virus`);
    if (f.energy < 0) risk.push(`${-f.energy} energy`);
    if (f.energy > 0) gain.push(`${f.energy} energy`);
    else if (/\+\d energy/.test(note)) gain.push('no energy, your store is full');
    if (f.more >= 0.5) gain.push(`${many(f.more)} more`);
    if (f.mended >= 0.5) gain.push(`${many(f.mended)} mended`);
    if (f.gene > 0.02) gain.push(`${p(f.gene)}% chance of a new gene`);
    if (f.immune) gain.push('safe from viruses');
    const bad = Math.min(
        1,
        Math.max(f.most, (f.broken / n) * 0.7, f.virus * 0.6, f.energy < 0 ? 0.12 : 0),
      ),
      sure = Math.min(bad, Math.max(f.least, bad > f.most ? bad : 0)),
      good = Math.min(
        1,
        Math.max(f.energy / 4, f.more / n, (f.mended / n) * 1.5, f.gene, f.immune ? 0.8 : 0),
      );
    const bar = (cl, name, list, a, b) =>
      `<div class="stake ${cl}"><em>${name}</em><i aria-hidden="true"><s style="transform:scaleX(${b.toFixed(2)})"></s><u style="transform:scaleX(${a.toFixed(2)})"></u></i><span>${list.join(', ') || 'nothing'}</span></div>`;
    return bar('risk', 'You risk', risk, sure, bad) + bar('gain', 'You gain', gain, good, good);
  }
  // Tap a card to weigh it, then lock it in. Returns nothing, calls f with the choice.
  function commit(sel, name, f) {
    const all = [...document.querySelectorAll(sel)],
      go = $('lock');
    let at = null;
    all.forEach((b) => {
      b.setAttribute('aria-pressed', 'false');
      b.onclick = () => {
        SND.sfx('tap');
        haptic('light');
        at = b;
        all.forEach((q) => {
          q.classList.toggle('sel', q === b);
          q.setAttribute('aria-pressed', q === b);
        });
        go.disabled = false;
        go.textContent = name;
      };
    });
    go.onclick = () => {
      if (!at) return;
      SND.sfx('chime');
      haptic('success');
      f(at);
    };
  }
  function eventCard() {
    const e = EVENTS[S.eventKey],
      key = S.eventKey;
    if (!e) return;
    SND.sfx('event');
    haptic('heavy');
    show(
      `${banner('', 'event_' + key) || `<div class="hero" style="background:#c2582c">${iconSVG(e.icon, 46, '#fff')}</div>`}<h2>${e.title}</h2><p>${e.text}</p><div class="choices">${['a', 'b'].map((k) => `<button class="choice" data-c="${k}"><b>${e[k].label}</b><span class="sr">${chap(e[k].note)}</span>${stakes(META.forecast(ENG, S, k), e[k].note)}</button>`).join('')}</div>${TWISTS[key] ? says('murmur', TWISTS[key], 'inset') : ''}${lore('In real life', `<p>${e.learn}</p>`)}<button class="ok" id="lock" disabled>Choose one</button>`,
      { tall: true },
    );
    commit('[data-c]', 'Do it', (b) => {
      const had = { energy: S.energy, k: haveCount() },
        r = ENG.resolveEvent(S, b.dataset.c);
      remember();
      low = Math.min(low, S.cells.length);
      if (S.immune) award('memory');
      hide();
      W.sync(r.rep);
      showOff({ ...r.rep, died: r.rep.deaths.length }, had);
      renderHUD();
      $('why').innerHTML = withNext(
        P(e.icon, '#ffb27a', `<b>${e[b.dataset.c].label}.</b> ${r.text}`),
        botSay(r.rep, ENG.odds(S).strike),
      );
      W.resize();
      dock();
      if (r.rep.gained.length) SND.sfx('gene');
      if (r.rep.deaths.length) {
        SND.sfx('death', r.rep.deaths.length);
        haptic('warning');
      }
      overhear({ event: 1, got: [], gained: [] });
    });
  }

  // ---------- eras ----------
  function startEra(i) {
    timers++;
    busy = false;
    ci = i;
    low = 99;
    const daily = mode.type === 'daily';
    document.title = `${CH[i].title} | ${daily ? 'Daily challenge | ' : ''}Primordial`;
    const seed = daily ? mode.plan.seed + i * 1013 : (Math.random() * 4294967296) >>> 0;
    const lab =
      !daily && mode.lab && mode.lab.ch === i && mode.lab.ok != null ? { ok: mode.lab.ok } : null;
    bot = { mem: AGENT.fresh(), log: [], acts: [] };
    runSeed = seed;
    kin = new Map();
    hush();
    chat = { R: ENG.makeRng((seed ^ 0x5bd1e995) >>> 0), last: -1, used: new Set() };
    rookie = beginner(i);
    told = {};
    S = ENG.startChapter(i, ENG.makeRng(seed), {
      traits: mode.traits || [],
      diff: rookie ? 'first' : mode.diff || D.set.diff,
      noEvents: rookie,
      lab,
      perks: daily || rookie ? [] : perks(),
    });
    remember();
    closeHand();
    bout = { at: -9, count: 0, skips: 0, last: null, R: ENG.makeRng((seed ^ 0x3c6ef372) >>> 0) };
    if (rookie) {
      D.talk.guided = 1;
      guideMe();
    }
    if (mode.type === 'story') saveRun(i);
    else save();
    $('title').classList.add('hidden');
    document.body.classList.remove('at-title', 'in-lab');
    renderTL();
    renderHUD();
    $('why').innerHTML = rookie ? guideText() : botSay(null);
    W.buildEra(S);
    W.resize();
    dock();
    SND.era(CH[i].key);
  }
  const needRow = (c) =>
    `<div class="need">${[c.win, ...c.stars].map((n, i) => `<span>${'<b style="color:#8a5d00">' + (i + 1) + '</b>'}${iconSVG('star', 15, '#e9a820')} ${n} ${c.hosts ? (c.hostKind === 'plant' ? 'plants' : 'giants') : 'cells'}</span>`).join('')}</div>`;
  // The guide shows most moves while you play. Any it didn't get to are introduced once, on a card.
  function newMoves(i) {
    const known = D.talk.moves;
    if (!i || rookie || !D.talk.guided || known === 1) return '';
    D.talk.moves = 1;
    save();
    const list = [
      !D.talk.mutate && [
        'mutate',
        '#7a4fd0',
        'Mutate',
        'Half your cells copy in a hurry. More break, but new genes are more likely.',
      ],
      !known && [
        'share',
        '#c93f84',
        'Share',
        'Take genes from your neighbors. Viruses can sneak in, too.',
      ],
      !known && [
        'shelter',
        '#2a7fae',
        'Shelter',
        'Nobody copies, and far fewer cells die this turn.',
      ],
    ].filter(Boolean);
    if (!list.length) return '';
    return `<h3 class="ask">New move${list.length > 1 ? 's' : ''}</h3><div class="newmoves">${list.map((m) => entry(...m)).join('')}</div>`;
  }
  // ---------- the lab ----------
  // Each era opens with a phage experiment. The player commits to a hypothesis, sees the result, and the outcome
  // carries into the simulation: a supported idea earns the era's edge, an unsupported one costs 1 energy once.
  // Either way the discovery is logged only after the player has read the result correctly.
  function toLab() {
    timers++;
    closeHand();
    busy = false;
    closeDrawer(true);
    hideInspect();
    $('title').classList.add('hidden');
    document.body.classList.remove('at-title');
    document.body.classList.add('in-lab');
    $('vig').classList.remove('risk');
    W.lab();
    SND.era('title', 'lab');
    SND.setTension(0.25);
  }
  // A chapter: opening, gossip and rumor, the lab, the simulation, the outcome, the cliffhanger.
  function begin(i) {
    if (mode.type === 'daily' || (mode.lab && mode.lab.ch === i)) return eraIntro(i);
    const k = CH[i].key,
      // guided chapters come before their experiment: it makes more sense once you have seen it happen
      go = () => {
        if (!beginner(i)) return experiment(i);
        if (i) return eraIntro(i);
        startEra(i);
        hide();
      },
      talk = () => (D.talk[k] ? go() : gossip(i, go));
    if (i === 0 && !D.best[k] && !D.talk.opening) opening(talk);
    else talk();
  }
  // How genes evolve, for people who have never heard of them.
  function opening(done) {
    let sea;
    SND.era(CH[0].key);
    SND.setTension(0.1);
    const sound = { copy: 'grow', change: 'mutate', new: 'gene', starve: 'death', spread: 'grow' };
    playScene(
      FIRST.OPENING.map((q, n) => ({
        clear: true,
        head: n ? 'How genes evolve' : '',
        pic: q.pic || '',
        go: q.go,
        html: q.title
          ? `<div class="opening"><small>${q.small}</small><h2 class="logo" data-word="${q.title}">${q.title}</h2><p>${q.text}</p></div>`
          : `<div class="tell">${q.genes ? dna(q.genes) : ''}<p>${q.text}</p></div>`,
        run() {
          if (!q.act || q.act === 'meet') return;
          const rep = FIRST.act(sea, q.act);
          W.zoom(q.view);
          W.sync(rep);
          SND.sfx(sound[q.act], rep.born || rep.died);
          SND.setTension(q.act === 'starve' ? 0.6 : 0.1);
        },
      })),
      () => {
        D.talk.opening = 1;
        save();
        done();
      },
      0,
      [],
      () => {
        sea = FIRST.colony();
        W.buildEra(sea, { story: true, view: FIRST.OPENING[1].view });
      },
    );
  }
  // A few genes on one thread of DNA. A spare differs in single letters, a new gene glows.
  function dna(genes) {
    const N = 9,
      L = 100,
      y = (x, s) => 24 + s * 15 * Math.sin((x / L) * Math.PI * 2),
      line = (s) =>
        Array.from(
          { length: 26 },
          (_, i) => `${i ? 'L' : 'M'}${i * 4} ${y(i * 4, s).toFixed(1)}`,
        ).join('');
    return `<div class="strand" role="img" aria-label="Pip's DNA. Genes: ${genes.map((g) => g[1]).join(', ')}.">${genes
      .map(([kind, label, state = '']) => {
        const rungs = Array.from({ length: N }, (_, i) => {
          const x = ((i + 0.5) * L) / N,
            odd = state === 'changed' && [1, 4, 6].includes(i);
          return `<path class="${odd ? 'odd' : i % 3 ? 'a' : 'b'}" d="M${x.toFixed(1)} ${y(x, 1).toFixed(1)}V${y(x, -1).toFixed(1)}"/>`;
        }).join('');
        return `<span class="${kind} ${state}"><svg viewBox="0 0 100 48" aria-hidden="true">${rungs}<path class="s" d="${line(-1)}"/><path class="s" d="${line(1)}"/></svg><b>${kind === 'tool' ? geneBadge('tool', 19) + ' ' : ''}${label}</b></span>`;
      })
      .join('')}</div>`;
  }
  // Guided chapters come before their experiment. Then the lab leads on to the next chapter, everywhere else to the simulation.
  const won = (i) => mode.type === 'story' && ribbon().includes(i);
  const fromLab = (i) => (won(i) ? cliffhanger(i, split) : eraIntro(i));
  const leaveLab = (i) => (won(i) ? cliffhanger(i, split) : title());
  const pickCard = (list, f) =>
    document
      .querySelectorAll('[data-o]')
      .forEach((b) => (b.onclick = () => f(list[+b.dataset.o], b)));
  const optList = (l) =>
    `<div class="choices ${l[0][3] ? 'moves2' : ''}">${l.map((o, i) => `<button class="choice" data-o="${i}">${o[3] ? `<i class="ic">${iconSVG(OPT_ICON[o[0]] || 'phage', 24, '#fff')}</i>` : ''}<b>${o[0]}</b>${o[3] ? `<span>${o[3]}</span>` : ''}</button>`).join('')}</div>`;
  // Being very sure pays double and costs as much when wrong, so it is only worth it above two in three.
  const betRow = () =>
    `<h3 class="ask">How sure are you?</h3><div class="bets" role="group" aria-label="How sure are you?">${[
      ['Fairly sure', 0.5, 0],
      ['Very sure', 1, 1],
    ]
      .map(
        ([n, up, down], k) =>
          `<button data-bet="${k}" class="${k ? '' : 'sel'}" aria-pressed="${!k}"><b>${n}</b><span class="gain"><i aria-hidden="true"><u style="transform:scaleX(${up})"></u></i>Right: +${up} impact</span><span class="risk"><i aria-hidden="true"><u style="transform:scaleX(${down})"></u></i>Wrong: ${down ? '\u2212' + down + ' impact' : 'nothing lost'}</span></button>`,
      )
      .join('')}</div>`;
  // The first visit is the classic experiment that settles the chapter's rumor. Coming back brings the phage-era dilemma,
  // and after that they take turns with other conditions, so the answer can't simply be remembered.
  function experiment(i) {
    const k = CH[i].key,
      n = D.lab.seen[k] || 0,
      had = logged(k),
      c = !had.includes(1) ? 1 : !had.includes(0) ? 0 : n % 2 ? 0 : 1,
      L = caseOf(k, c),
      R = ENG.makeRng((Math.random() * 4294967296) >>> 0),
      w = c
        ? had.includes(1)
          ? (n >> 1) % 2
          : 0
        : D.lab.last[k] == null
          ? +(R() < 0.5)
          : 1 - D.lab.last[k],
      v = L.v[w],
      opts = ENG.shuffle([...v.opts], R),
      sub = `<div class="sub">${iconSVG('flask', 17, '#7a4fd0')} Chapter ${i + 1} of ${CH.length}, the lab</div>`,
      q = CHAPTERS[i];
    // a paper is only at stake the first time a hypothesis holds up
    const stake = !D.publications.some(
      (p) => p.kind === 'lab' && p.ch === i && p.trait === (c ? 'classic' : 'dilemma'),
    );
    toLab();
    const back = () => leaveLab(i);
    const skip = D.lab.found[k]
      ? '<button class="quiet" id="skip">Skip the lab this time</button>'
      : '';
    const decide = () => {
      D.lab.seen[k] = n + 1;
      if (!c) D.lab.last[k] = w;
      save();
      show(
        `${sub}<h2>${L.title}</h2>${figure(L.fig, 'slim')}<p>${v.setup}</p><h3 class="ask">${v.q}</h3>${optList(opts)}${stake ? betRow() : ''}<button class="ok" id="lock" disabled>Choose a hypothesis</button>`,
        { lab: true, close: back },
      );
      let bold = false;
      document.querySelectorAll('[data-bet]').forEach(
        (b) =>
          (b.onclick = () => {
            SND.sfx('tap');
            bold = b.dataset.bet === '1';
            document.querySelectorAll('[data-bet]').forEach((q) => {
              q.classList.toggle('sel', q === b);
              q.setAttribute('aria-pressed', q === b);
            });
          }),
      );
      commit('[data-o]', 'Run the experiment', (b) => {
        SND.sfx('data');
        labResult(i, c, opts[+b.dataset.o], R, stake && bold);
      });
    };
    if (won(i)) return D.talk.lab ? decide() : firstLab(i, decide);
    if (!D.talk.lab && !Object.keys(D.lab.found).length) return firstLab(i, () => experiment(i));
    show(
      `${sub}<h2>${had.length ? CASE[k].era : 'Is the rumor true?'}</h2><div class="rumor"><small>${had.length ? 'You already checked this rumor:' : 'The cells say:'}</small><q>${q.rumor}</q>${had.length ? `<p><b>${q.verdict}</b> ${q.truth}</p>` : ''}</div>${figure(L.fig, 'slim')}<p>${had.length ? (c ? `This time, repeat a famous experiment: <b>${L.title}</b>` : L.concept) : q.link}</p><button class="ok" id="go">${c ? 'Set up the experiment' : 'What should we test?'}</button>${skip}<button class="quiet" id="gs">Hear the gossip again</button>`,
      { lab: true, close: title },
    );
    on('gs', () => gossip(i, () => experiment(i)));
    on('go', decide);
    on('skip', () => {
      mode.lab = { ch: i, ok: null };
      eraIntro(i);
    });
  }
  function barList(ch, R) {
    const b = ch.bars.map(([n, v, w]) => [
        n,
        Math.max(0, Math.min(ch.max || 100, Math.round(v * (1 + (R() - 0.5) * 2 * w)))),
      ]),
      m = Math.max(...b.map((x) => x[1]), 1);
    return `<figure class="bars"><figcaption>${ch.t}</figcaption>${b.map(([n, v]) => `<div><span>${n}</span><i><u style="width:${(v / m) * 100}%"></u></i><b>${v}</b></div>`).join('')}<small>${ch.note || 'Example numbers that show the published pattern'}</small></figure>`;
  }
  function labResult(i, c, o, R, bold) {
    const k = CH[i].key,
      L = caseOf(k, c),
      ok = !!o[1];
    mode.lab = { ch: i, ok, c };
    if (ok) D.lab.ok[k] = 1;
    const slip = bold && !ok && impact() > 0;
    if (slip) D.slips++;
    save();
    setTimeout(() => W.labPulse(ok), 60);
    if (ok) SND.sfx('gene');
    const bars = barList(L.chart, R),
      head = `<div class="sub">${iconSVG('flask', 17, '#7a4fd0')} The result</div><h2>${ok ? 'Your hypothesis holds up' : 'The result disagrees'}</h2><p class="sub">You said: ${o[0]}</p>${L.res ? figure(L.res, 'slim') : ''}`;
    const gain = won(i)
      ? ok
        ? `<div class="goalbox">${iconSVG('bulb', 24, '#8a5d00')}<span>You called it. That earns you an extra branch to choose from${waits(i) ? ' later' : ''}.</span></div>`
        : `<div class="goalbox">${iconSVG('bulb', 24, '#8a5d00')}<span>A wrong guess is fine. That is how most experiments end, and it still taught you something.</span></div>`
      : ok
        ? `<div class="goalbox">${iconSVG('bulb', 24, '#8a5d00')}<span>${T(LAB[k].edge)} You also get an extra branch to choose from if you win.</span></div>`
        : `<div class="goalbox">${iconSVG('atp', 24, '#8a5d00')}<span>Your first try at this chapter starts with 1 less energy. Being wrong is how most experiments end, and it still taught you something.</span></div>`;
    const bet = slip
      ? '<p class="sub">You were very sure, so this costs 1 point of impact. Being sure and being right are two things.</p>'
      : '';
    const done = `<div class="logged">${iconSVG('check', 18, '#13694f')} Logged in your notebook</div><div class="fact"><h3>${L.name}</h3>${T(L.found)}<small class="src">${L.src}</small></div>${gain}${bet}<button class="ok" id="go">${won(i) ? 'Back to the cells' : 'On to the simulation'}</button>`;
    if (ok) {
      show(head + bars + done, { lab: true, close: () => leaveLab(i) });
      logFound(k, c);
      const paper = publishLab(i, c, L, bold);
      on('go', () => (paper ? review(paper, () => fromLab(i), true) : fromLab(i)));
      return;
    }
    const [q, ...a] = L.read,
      opts = ENG.shuffle([...a], R); // a wrong guess still earns the discovery, once the data makes sense
    show(`${head}<p><b>${o[2]}</b></p>${bars}<h3 class="ask">${q}</h3>${optList(opts)}`, {
      lab: true,
      close: () => leaveLab(i),
    });
    pickCard(opts, (p, b) => {
      if (!p[1]) {
        SND.sfx('nope');
        b.disabled = true;
        b.insertAdjacentHTML('beforeend', '<span class="down">Look at the bars again.</span>');
        return;
      }
      SND.sfx('gene');
      W.labPulse(true);
      show(
        `<div class="sub">${iconSVG('check', 17, '#13694f')} That's it</div><h2>Now it makes sense</h2>${bars}${done}`,
        { lab: true, close: () => leaveLab(i) },
      );
      logFound(k, c);
      on('go', () => fromLab(i));
    });
  }
  // The first time in the lab: what a phage is, and who Dr. Phage-Bot is.
  function firstLab(i, go) {
    const seen = won(i);
    D.talk.lab = 1;
    save();
    show(
      `<div class="sub">Your first day in the lab</div><h2>${seen ? 'How do we know it was luck?' : 'How does evolution work?'}</h2>${banner('', 'first_day') || figure('tree', 'slim')}<p>${seen ? 'You just saw a new gene turn up by accident. Or did it come <b>because</b> your cells were hungry?' : "You can't watch cells evolve for 4 billion years."} The best way to find out is to watch <b>phages</b>: tiny viruses that attack bacteria. They evolve in days, by the same rules.</p><p>From now on, each chapter has <b>a rumor</b>. You <b>test it</b> here, and <b>use what you learned</b> to help your cells.</p><div class="fact"><h3>${face('bot', 'big')} Meet Dr. Phage-Bot, your research agent</h3>It explains what is going on and keeps your notebook. The decisions are yours.</div><button class="ok" id="go">Show me the experiment</button>`,
      { lab: true, close: () => leaveLab(i) },
    );
    on('go', go);
  }
  // After The Antibiotic: use the last discovery to treat the patient.
  function plan() {
    toLab();
    const opts = ENG.shuffle([...PLAN.opts], Math.random);
    show(
      `<div class="sub">${iconSVG('flask', 17, '#7a4fd0')} One last decision</div><h2>Your treatment plan</h2><p>${PLAN.setup}</p><h3 class="ask">${PLAN.q}</h3>${optList(opts)}`,
      { lab: true },
    );
    pickCard(opts, (o, b) => {
      if (!o[1]) {
        SND.sfx('nope');
        haptic('warning');
        b.disabled = true;
        b.insertAdjacentHTML('beforeend', `<span class="down">${o[2]}</span>`);
        return;
      }
      SND.sfx('win');
      haptic('success');
      W.labPulse(true);
      award('plan');
      show(
        `<div class="sub">Your treatment plan</div><h2>Evolution is on your side now</h2><p>${o[2]}</p><div class="fact"><h3>In real life</h3>${PLAN.real}</div><button class="ok" id="go">See how your research ended</button>`,
        { lab: true },
      );
      on('go', finale);
    });
  }

  function eraIntro(i) {
    startEra(i);
    const c = CH[i],
      n =
        mode.type === 'daily'
          ? `Chapter ${mode.plan.eras.indexOf(i) + 1} of 3`
          : `Chapter ${i + 1} of ${CH.length}`,
      moves = newMoves(i), // with these or the guide, the card needs the room, and the picture was just on screen
      lb =
        mode.type !== 'daily' && !moves && D.lab.found[c.key]
          ? `<p class="fromlab">${iconSVG('flask', 18, '#7a4fd0')}<span>${theCase(c.key).link}</span></p>`
          : '';
    show(
      `${moves || rookie ? '' : banner(`ch${i + 1}_open`, `ch${i + 1}_danger`) || `<div class="hero" style="background:${GCOL[c.need]}">${iconSVG(ERA_ICON[c.key], 48, '#fff')}</div>`}<div class="sub">${n}, ${c.era.charAt(0).toLowerCase() + c.era.slice(1)}</div><h2>${c.title}</h2>${T(beat(STORY[c.key].intro, lb))}<div class="goalbox">${iconSVG('target', 24, '#8a5d00')}<span>${T(STORY[c.key].goal)}. End with at least <b>${c.win} ${c.hosts ? (c.hostKind === 'plant' ? 'plants' : 'giants') : 'cells'}</b> that have it.${c.hosts ? '' : " Broken cells don't count."}</span></div>${moves || (rookie ? '' : needRow(c))}<button class="ok" id="go">Start</button>`,
    );
    on('go', hide);
  }
  function record() {
    const c = CH[ci],
      r = ENG.result(S),
      b = D.best[c.key] || { stars: 0, score: 0 };
    r.isBest = r.score > b.score;
    D.best[c.key] = { stars: Math.max(b.stars, r.stars), score: Math.max(b.score, r.score) };
    const had = D.genes.length;
    if (!D.genes.includes(c.need)) D.genes.push(c.need);
    S.cells.forEach((x) =>
      x.g.forEach((g) => {
        if (!D.genes.includes(g)) D.genes.push(g);
      }),
    );
    r.fresh = D.genes.slice(had);
    if (r.fresh.length) news('guide');
    save();
    return r;
  }
  // a gene that just joined the field guide, and the boost it brings
  const found = (g) =>
    ENG.PERKS[g]
      ? `<div class="found">${geneBadge(g, 38)}<span><b>New in your field guide: ${GENES[g].name}</b><small>From now on: ${ENG.PERKS[g].text.toLowerCase()}</small></span></div>`
      : '';
  // The last colony that won, and which run it belongs to. Only in memory: a save full of pictures would grow too big
  let snap = null;
  // Everything on a postcard. One chapter, or the whole run.
  function cardData(run) {
    const at = run ? ribbon()[ribbon().length - 1] : ci, // a lost chapter is not on the card
      c = CH[at],
      trait = (mode.traits || []).slice(-1)[0] || '',
      p = D.publications.find((q) => q.kind === 'win' && q.ch === at && q.trait === trait) || {},
      [has, all, what] = c.hosts
        ? [ENG.hostsWon(S), S.hosts.length, c.hostKind === 'plant' ? 'plants' : 'giant cells']
        : [S.cells.filter((q) => q.g.has(c.need) && !q.bad).length, S.cells.length, 'cells'],
      who = PAPERS.who[trait] || PAPERS.who.none,
      n = ribbon().length,
      genes = Object.keys(GENES);
    return {
      title: !run
        ? p.title || JOURNAL.title(PAPERS, { key: c.key, trait })
        : mode.type === 'daily'
          ? `How ${who} survived ${['', 'a crisis', 'two crises', 'three crises'][n]} in one day`
          : `Four billion years, one family: how ${who} made it to today`,
      chapter: run
        ? mode.type === 'daily'
          ? 'DAILY ' + mode.date
          : 'ALL 8 CHAPTERS'
        : `CHAPTER ${at + 1}`,
      code: run
        ? 'doi:10.primordial/' + JOURNAL.runId(0, 'run', runSeed, mode.score).replace('ch1', 'run')
        : JOURNAL.doi(p.id ? p : { id: JOURNAL.runId(at, runSeed) }),
      note:
        S.over === 'win' && S.ch === at
          ? `Fig. 1. The last generation: ${has} of ${all} ${what} carry the gene.`
          : 'Fig. 1. The last generation that made it.',
      stats: [
        [POSTCARD.span(POSTCARD.years(CH, ribbon())), 'Years survived'],
        [META.LADDER[D.place].name, 'Lineage rank'],
        [impact().toFixed(1), 'Impact factor'],
        [
          `${genes.filter((g) => D.genes.includes(g)).length} of ${genes.length}`,
          'Mutations unlocked',
        ],
      ],
      by: JOURNAL.name(D.author) || JOURNAL.NOBODY,
      address: inApp ? '' : HOME,
      color: GCOL[c.need],
      art: snap && snap.of === mode && snap.ch === at ? snap.art : null,
      brag: 'I did not pick a single mutation. Luck made them, nature chose.',
    };
  }
  const HOME = 'kroy3.github.io/primordial-app';
  // The last screen of a chapter or a run: a page to send to somebody.
  function postcard(d, done) {
    let kind = 'story',
      file = null; // ready before anybody taps, because phones only open the share sheet right after a tap
    show(
      `<h2 class="sr">Your postcard</h2><canvas class="post" role="img"></canvas><div class="seg" role="group" aria-label="Shape of the picture"><button data-k="story" aria-pressed="true" class="sel">Story</button><button data-k="feed" aria-pressed="false">Post</button></div>${
        inApp
          ? '<p class="sub">Take a screenshot to keep it.</p>'
          : `<div class="sending"><button data-share hidden>${iconSVG('send', 19)} Share</button><button data-save>${iconSVG('save', 19)} Download PNG</button><button data-cap>${iconSVG('copy', 19)} Copy caption</button></div>`
      }${signRow('Your nickname on it', 'Everyone who gets the picture can read it, so better not your full name.')}<button class="ok" id="go">Carry on</button>`,
      { post: true },
    );
    const root = $('pop'),
      cv = root.querySelector('.post'),
      fail = () =>
        toast(iconSVG('close', 24, '#ff8a8a'), 'Could not make the picture', 'Try a screenshot.');
    const draw = () => {
      const { w, h } = POSTCARD.SIZES[kind];
      cv.width = w;
      cv.height = h;
      cv.dataset.kind = kind;
      POSTCARD.draw(cv.getContext('2d'), kind, d);
      cv.setAttribute('aria-label', POSTCARD.say(d));
      const name = `primordial-${d.code.split('/')[1].replace('.', '-')}-${kind}.png`;
      file = new Promise((ok, no) =>
        cv.toBlob(
          (b) => (b ? ok(new File([b], name, { type: 'image/png' })) : no(new Error('no picture'))),
          'image/png',
        ),
      );
      file.then(
        (f) => (file.now = f),
        () => {},
      );
    };
    draw();
    root.querySelectorAll('[data-k]').forEach(
      (b) =>
        (b.onclick = () => {
          SND.sfx('tap');
          kind = b.dataset.k;
          root.querySelectorAll('[data-k]').forEach((q) => {
            q.classList.toggle('sel', q === b);
            q.setAttribute('aria-pressed', q === b);
          });
          draw();
        }),
    );
    const flush = wireName(() => {
      d.by = D.author;
      draw();
    });
    on('go', done);
    if (inApp) return;
    root.querySelector('[data-save]').onclick = () => {
      SND.sfx('tap');
      flush();
      file.then(download, fail);
    };
    root.querySelector('[data-cap]').onclick = () => {
      SND.sfx('tap');
      copy(POSTCARD.caption(d, '\nhttps://' + HOME + '/'));
    };
    const send = root.querySelector('[data-share]');
    if (!canSend()) return;
    send.hidden = false;
    send.onclick = () => {
      SND.sfx('tap');
      flush();
      const go = (f) =>
        navigator.share({ files: [f], text: POSTCARD.caption(d, '\nhttps://' + HOME + '/') });
      (file.now ? go(file.now) : file.then(go)).catch((e) => e.name === 'AbortError' || fail());
    };
  }
  function eraWin() {
    snap = { of: mode, ch: ci, art: W.shot(920, 760) };
    const c = CH[ci],
      r = record(),
      st = STORY[c.key];
    losses = 0;
    SND.sfx('win');
    W.pull(1.1);
    W.party([GCOL[c.need], '#ffcf5a', '#59d99a']);
    mode.ribbon = [...ribbon(), ci];
    mode.score = (mode.score || 0) + r.score;
    mode.stars = [...(mode.stars || []), r.stars];
    if (mode.type === 'story') saveRun(Math.min(ci + 1, CH.length - 1), ci); // the win counts even if the player leaves now
    popGene = ci;
    renderTL();
    if (c.key === 'swap') award('luca');
    if (r.stars === 3) award('stars3');
    checkAward('allstars');
    if (S.diff === 'hard') award('hard');
    if (low <= 2) award('brink');
    if (c.shareGene && !S.stats.acts.share) award('noshare');
    if (!c.hosts && r.k >= 20 && r.k === S.cells.length) award('fixed');
    const up = checkRank(),
      promo = up
        ? `<div class="promo">${emblem(up - 1, 64)}<span><small>New badge</small><b>${RANK_TEXT[AGENT.RANKS[up - 1].id]}</b></span></div>`
        : '';
    const paper = publishWin(r),
      ask = !paper || rookie; // the first two wins go straight on, and the postcard waits behind a button
    const last =
      mode.type === 'story'
        ? ci === CH.length - 1
        : mode.type === 'daily'
          ? mode.ribbon.length === 3
          : true;
    show(
      `${banner(`ch${ci + 1}_danger`, `ch${ci + 1}_win`) || `<div class="hero" style="background:${GCOL[c.need]}">${iconSVG(c.need, 48, '#fff')}</div>`}<h2>${st.win}</h2>${starRow(r.stars, 38, true)}<p><b>${counted(r.score)} points</b>${r.isBest ? ', your best for this chapter' : ''}</p>${nextUp()}${promo}${r.fresh.map(found).join('')}${science(ci)}<button class="ok" id="nx">${last ? (mode.type === 'story' ? 'Go on' : mode.type === 'daily' ? 'See your result' : 'Done') : 'Go on'}</button>${ask ? '<button class="quiet" id="pc">Make a postcard</button>' : ''}<button class="quiet" id="rp">How your gene spread</button>`,
    );
    for (let i = 0; i < r.stars; i++) setTimeout(() => SND.sfx('star', i), 1500 + i * 300);
    on('rp', () => report(() => eraWinAgain()));
    const next = () => {
      if (paper)
        return review(paper, () =>
          ask || (last && mode.type !== 'practice') ? onward() : postcard(cardData(), onward),
        );
      onward();
    };
    const onward = () => {
      if (mode.type === 'story') afterWin();
      else if (mode.type === 'daily') last ? dailyEnd() : begin(mode.plan.eras[mode.ribbon.length]);
      else {
        title();
        eraSelect();
      }
    };
    on('nx', next);
    const mail = () => postcard(cardData(), eraWinAgain);
    if (ask) on('pc', mail);
    const html = $('pop').innerHTML;
    function eraWinAgain() {
      show(html);
      on('rp', () => report(eraWinAgain));
      if (ask) on('pc', mail);
      on('nx', next);
    }
  }
  // Where Continue leads: to chapter ch, or first to what is still open after winning chapter `after`.
  function saveRun(ch, after) {
    D.run = {
      ch,
      after,
      traits: mode.traits,
      ribbon: mode.ribbon,
      score: mode.score,
      stars: mode.stars,
      diff: mode.diff,
      lab: mode.lab,
      owe: mode.owe,
    };
    D.reach = Math.max(D.reach, ch);
    save();
  }
  // After the win card: the experiment if a guided chapter went ahead of it, the cliffhanger, then the branch.
  function afterWin() {
    const early = !D.lab.found[CH[ci].key] && !(mode.lab && mode.lab.ch === ci);
    if (ci < FIRST.LESSONS.length && early) experiment(ci);
    else cliffhanger(ci, ci === CH.length - 1 ? plan : split);
  }
  // Most branches are about Share, viruses or Shelter. A new player meets those in Chapter 2, so the first branch
  // waits: it comes after Chapter 3, together with that chapter's own.
  const waits = (i) => i === 0 && beginner(1);
  function split() {
    if (!waits(ci)) return branch();
    mode.owe = { ok: !!(mode.lab && mode.lab.ch === ci && mode.lab.ok) };
    saveRun(ci + 1);
    begin(ci + 1);
  }
  // Between chapters the family splits, and you follow one branch. Tapping one shows it on the living cells.
  const BRANCH_ICON = {
    careful: 'check',
    risky: 'mutate',
    battery: 'atp',
    grabber: 'share',
    memory: 'virus',
    coat: 'shelter',
    twins: 'grow',
    hardy: 'shield',
    crowd: 'glue',
  };
  const BRANCH_LOOK = {
    careful: 'A steady, clear light around the DNA',
    risky: 'A restless pink light inside',
    battery: 'Gold grains full of energy',
    grabber: 'Long hairs that catch loose DNA',
    memory: 'A violet row of saved virus pieces',
    coat: 'A thick second skin',
    twins: 'Two tails, faster, with a wake',
    hardy: 'A tough green skin',
    crowd: 'Slime that holds the family together',
  };
  // the colony that just won, or a stand-in when the player comes back later
  function family() {
    if (S && S.over === 'win' && S.ch === ci && S.cells.length) return S;
    const q = ENG.startChapter(ci, ENG.makeRng(7), { noEvents: true, traits: mode.traits });
    ENG.stepGen(q, 'grow');
    ENG.stepGen(q, 'grow');
    q.cells.forEach((x) => {
      x.bad = false;
      x.g.add(CH[ci].need);
    });
    q.gen = 0;
    return q;
  }
  function branch(again) {
    toLab();
    S = family();
    S.traits = mode.traits;
    W.buildEra(S);
    const next = ci + 1,
      owed = ci > 1 && mode.owe,
      bonus = owed ? owed.ok : !!(mode.lab && mode.lab.ch === ci && mode.lab.ok),
      offer = ENG.traitOffer(mode.traits, Math.random, bonus ? 4 : 3);
    show(
      `<h2>${again === 2 ? 'And it splits again' : 'Your family splits up'}</h2><p class="beat">Different branches became good at different things. <b>Which one do you follow${again === 2 ? ' this time' : ''}?</b></p>${bonus ? '<p class="sub">Your supported hypothesis earned you a fourth choice.</p>' : ''}<div class="draft n${offer.length}">${offer
        .map(
          (k) =>
            `<button data-t="${k}"><i>${iconSVG(BRANCH_ICON[k], 30, '#fff')}</i><b>${TRAITS[k].name}</b></button>`,
        )
        .join(
          '',
        )}</div><div class="about" role="status"><p class="sub">Tap one to see it on your cells.</p></div><button class="ok" id="lock" disabled>Choose a branch</button>`,
      { tall: true },
    );
    commit('[data-t]', 'Follow this branch', (b) => {
      mode.traits = [...mode.traits, b.dataset.t];
      if (owed) {
        mode.owe = null;
        saveRun(next, ci); // whoever leaves now still gets this chapter's own branch
        return branch(2);
      }
      saveRun(next);
      begin(next);
    });
    document.querySelectorAll('[data-t]').forEach((b) => {
      const pick = b.onclick,
        t = TRAITS[b.dataset.t];
      b.onclick = () => {
        pick();
        W.dress([...mode.traits, b.dataset.t]);
        $('pop').querySelector('.about').innerHTML =
          `<p class="look">${BRANCH_LOOK[b.dataset.t]}</p><p class="up">+ ${chap(t.up)}</p><p class="down">\u2212 ${chap(t.down)}</p><small>${t.real}</small>`;
      };
    });
  }
  function eraLose() {
    const c = CH[ci],
      st = STORY[c.key];
    losses++;
    SND.sfx('lose');
    haptic('heavy');
    W.pull(1.1);
    if (mode.type === 'daily') return dailyEnd();
    if (mode.lab && !mode.lab.ok) mode.lab.ok = null; // the lab setback only applies to the first try
    const k = haveCount(),
      easier = losses >= 2 && S.diff !== 'easy' && S.diff !== 'first';
    show(
      `${banner(`ch${ci + 1}_danger`, `ch${ci + 1}_loss`) || `<div class="hero" style="background:#7a8791">${iconSVG('dead', 46, '#fff')}</div>`}<h2>Your lineage died out</h2><p>${T(st.lose)}${k ? ` You had ${k} and needed ${c.win}.` : ''}</p><div class="goalbox">${iconSVG('bulb', 24, '#8a5d00')}<span>${T(st.tip)}</span></div>${lore('In real life', `<p>Almost every species that ever lived has died out. Everything alive today comes from the few that made it.</p>${verdict(ci)}`)}${nextUp()}<button class="ok red" id="rt">Try this chapter again</button>${easier ? '<button class="quiet" id="ez">Try again on Explorer (easier)</button>' : ''}<button class="quiet" id="rp">What happened?</button>`,
    );
    const html = $('pop').innerHTML,
      wire = () => {
        on('rt', () => {
          startEra(ci);
          hide();
        });
        on('ez', () => {
          mode.diff = 'easy';
          losses = 0;
          startEra(ci);
          hide();
        });
        on('rp', () =>
          report(() => {
            show(html);
            wire();
          }),
        );
      };
    wire();
  }
  // what is still missing for the next rank, in words
  function needs(p) {
    const r = AGENT.RANKS[D.rank];
    if (!r) return '';
    const L = [];
    if (p.done < r.done) L.push(`solve ${plural(r.done - p.done, 'more chapter')}`);
    if (p.supported < (r.supported || 0))
      L.push(
        `get ${plural(r.supported - p.supported, 'more supported hypothesis').replace('hypothesiss', 'hypotheses')}`,
      );
    if (p.three < (r.three || 0)) L.push('earn 3 stars in any chapter');
    return `${RANK_TEXT[r.id]}. ${cap(L.join(', '))}.`;
  }
  function finale() {
    D.run = null;
    award('story');
    SND.era('finale');
    const total = mode.stars.reduce((a, b) => a + b, 0);
    save();
    const p = AGENT.progress(ENG, D),
      nx = needs(p);
    show(`<div class="sub">8 puzzles, 4 billion years</div><h2>Your research is complete</h2>${ending()}<div class="promo">${D.rank ? emblem(D.rank - 1, 64) : ''}<span><small>Impact factor ${impact().toFixed(1)}</small><b>${META.LADDER[D.place].name}</b></span></div><div class="dna">${CH.map((c) => geneBadge(c.need, 38)).join('')}</div>${starRow(Math.round(total / CH.length), 34, true)}<p><b>${counted(mode.score)} points</b> and ${total} of ${CH.length * 3} stars on ${DIFF[mode.diff].name}. ${p.supported} of ${CH.length} hypotheses supported.</p>
  <p>You never picked a single gene. Each one came from a <b>random mistake</b> or from <b>sharing</b>, and nature decided which cells lived.</p><div class="fact"><h3>That is evolution</h3>Phages, first cells, plants and hospital germs all follow the same rule. You learned it from the smallest of them, and used it to help a patient.</div>${nextUp()}${nx ? `<p class="sub">Next badge: ${nx}</p>` : ''}
  ${mode.traits.length ? `<p class="sub">Your branch: ${mode.traits.map((t) => TRAITS[t].name).join(', ')}</p>` : ''}<button class="ok" id="pc">See your postcard</button><button class="quiet" id="hm">Back to the start</button><button class="quiet" id="pf">Open my credentials</button><button class="quiet" id="sh">Copy my result</button>${inApp ? '' : '<button class="quiet" id="jn">Help build this game</button>'}`);
    on('pc', () => postcard(cardData(true), title));
    on('jn', () => {
      title();
      joinIn();
    });
    on('pf', () => {
      title();
      profile();
    });
    on('hm', title);
    on('sh', () =>
      copy(
        `Primordial: I solved 4 billion years of evolution with phages and became ${/^[AEIOU]/.test(META.LADDER[D.place].name) ? 'an' : 'a'} ${META.LADDER[D.place].name}. ${mode.score} points, ${total}/${CH.length * 3} stars on ${DIFF[mode.diff].name}.` +
          link(),
      ),
    );
  }
  // From your hand to the guest that stayed: one long zoom, if the four pictures are there. Then Pip has the last word.
  function ending() {
    const l = still() ? ['you_4'] : ['you_1', 'you_2', 'you_3', 'you_4'],
      all = l.every(PIC);
    return `${all ? `<figure class="pic dive ${still() ? 'still' : ''}">${l.map((n, i) => img(n).replace('<img', `<img style="--i:${i}"`)).join('')}</figure>` : ''}${says('pip', `${STILL_HERE.line} <small>${STILL_HERE.text}</small>`, 'inset')}`;
  }
  const link = (query = '') =>
    inApp || !/^https?:/.test(location.protocol) || !/github\.io$/.test(location.hostname)
      ? ''
      : '\n' + location.origin + location.pathname + query;
  function copy(t) {
    const okT = () => toast(iconSVG('check', 24, '#59d99a'), 'Copied', 'Paste it anywhere.');
    const old = () => {
      const a = document.createElement('textarea');
      a.value = t;
      document.body.appendChild(a);
      a.select();
      let k = false;
      try {
        k = document.execCommand('copy');
      } catch (e) {}
      a.remove();
      k
        ? okT()
        : toast(iconSVG('close', 24, '#ff8a8a'), 'Could not copy', 'Your browser blocked it.');
    };
    if (navigator.clipboard) navigator.clipboard.writeText(t).then(okT, old);
    else old();
  }

  // ---------- daily challenge ----------
  const today = () => {
    const d = new Date();
    return (
      d.getFullYear() +
      '-' +
      String(d.getMonth() + 1).padStart(2, '0') +
      '-' +
      String(d.getDate()).padStart(2, '0')
    );
  };
  function dailyIntro() {
    const date = today(),
      plan = ENG.dailyPlan(date),
      b = D.daily && D.daily.date === date ? D.daily : null;
    show(
      `${banner('', 'daily') || `<div class="hero" style="background:#24597d">${iconSVG('cal', 46, '#fff')}</div>`}<h2>Daily challenge</h2><p>Three chapters, one life. Everyone who plays today gets the same chapters, traits and luck.</p><div class="dna">${plan.eras.map((i) => `<span class="sub">${geneBadge(CH[i].need, 34)}<br>${CH[i].title}</span>`).join('')}</div><div class="fact"><h3>Today's branch</h3>${plan.traits.map((t) => `<b>${TRAITS[t].name}:</b> ${chap(TRAITS[t].up.toLowerCase())}, but ${chap(TRAITS[t].down.toLowerCase())}.`).join('<br>')}</div>${b ? `<p>Your best today: <b>${b.score} points</b></p>` : ''}<p class="sub">Every chapter you survive earns an assay fragment, up to 3 a day. Fragments open special issues of <i>Primordial Science</i>.${META.streak(D, date) ? ` Your streak: ${plural(META.streak(D, date), 'day')}.` : ''}</p><button class="ok" id="go">${b ? 'Play again' : 'Play'}</button>`,
      { close() {} },
    );
    on('go', () => {
      mode = {
        type: 'daily',
        plan,
        date,
        traits: plan.traits,
        diff: plan.diff,
        ribbon: [],
        score: 0,
        stars: [],
      };
      eraIntro(plan.eras[0]);
    });
  }
  function dailyEnd() {
    const won = mode.ribbon.length === 3,
      old = D.daily && D.daily.date === mode.date ? D.daily.score : 0;
    if (!won) mode.score += ENG.result(S).score;
    const best = mode.score > old,
      fresh = META.newDaily(mode.date, today());
    if (best) D.daily = { date: mode.date, score: mode.score };
    const earned = META.daily(D, mode.date, mode.ribbon.length);
    earned.opened.forEach(openIssue);
    save();
    climb();
    if (won) award('daily');
    const marks = mode.plan.eras
      .map((e, i) =>
        i < mode.stars.length ? '⭐'.repeat(mode.stars[i]) : i === mode.stars.length ? '💀' : '·',
      )
      .join(' | ');
    show(
      `<div class="hero" style="background:${won ? '#1b8a72' : '#7a8791'}">${iconSVG(won ? 'trophy' : 'dead', 46, '#fff')}</div><h2>${won ? 'All three chapters survived!' : `You made it through ${plural(mode.ribbon.length, 'chapter')}`}</h2><p style="font-size:1.5rem;margin:.3rem"><b>${counted(mode.score)} points</b></p><p class="sub">${fresh ? 'A new daily challenge is ready.' : `${best && old ? 'A new best for today. ' : ''}The next challenge arrives in ${plural(...META.untilDaily(new Date()))}.`}</p><div class="tally"><span><b>${D.labStreak}</b>${D.labStreak === 1 ? 'day' : 'days'} in a row</span><span><b>+${counted(earned.gain)}</b>${earned.gain === 1 ? 'fragment' : 'fragments'}</span></div>${earned.opened.length ? `<div class="goalbox">${iconSVG('book', 24, '#8a5d00')}<span>Your fragments opened a special issue: <b>${PAPERS.issues[earned.opened[0]].title}</b> <button class="ba" id="is">Read it</button></span></div>` : nextUp()}${won ? '' : `<div class="goalbox">${iconSVG('bulb', 24, '#8a5d00')}<span>${T(STORY[CH[ci].key].tip)}</span></div>`}<button class="ok" id="sh">Copy result</button>${mode.ribbon.length ? '<button class="quiet" id="pc">Make a postcard</button>' : ''}<button class="quiet" id="ag">${fresh ? "Play today's challenge" : 'Play again'}</button><button class="quiet" id="hm">Back to the start</button>`,
    );
    const share = () =>
        copy(`Primordial daily ${mode.date}\n${marks}\n${mode.score} points` + link('?daily')),
      again = () => {
        title();
        dailyIntro();
      };
    const back = $('pop').innerHTML;
    const wire = () => {
      on('sh', share);
      if (mode.ribbon.length)
        on('pc', () =>
          postcard(cardData(true), () => {
            show(back);
            wire();
          }),
        );
      on('ag', again);
      on('hm', title);
      on('is', () =>
        onePaper(
          D.publications.find((p) => p.kind === 'issue' && p.ch === earned.opened[0]),
          () => {
            show(back);
            wire();
          },
        ),
      );
    };
    wire();
    on('hm', title);
  }

  // ---------- population report: one line for everyone, one for carriers ----------
  function report(back) {
    const c = CH[S.ch],
      hosts = !!c.hosts,
      A = hosts ? 'h' : 'n',
      B = hosts ? 'hk' : 'k',
      who = hosts ? (c.hostKind === 'plant' ? 'plants' : 'giants') : 'cells',
      h = S.hist,
      s = S.stats;
    show(
      `<h2>How your gene is spreading</h2><p class="sub">${T(`When the share of ${who} with [${c.need}] changes, you are watching evolution happen.`)}</p><div class="legend"><span><i style="background:#4a545b"></i>All ${who}</span><span><i style="background:#2a78d6"></i>${who[0].toUpperCase() + who.slice(1)} with the ${GENES[c.need].name}</span></div><div class="chart" id="chart"></div>
  <details><summary>Show as a table</summary><button class="ba" id="copyChart">Copy table for a spreadsheet</button><table id="chartTable"><tr><th>Turn</th><th>All</th><th>With gene</th><th>Share</th></tr>${h.map((p) => `<tr><td>${p.gen}</td><td>${p[A]}</td><td>${p[B]}</td><td>${p[A] ? Math.round((p[B] / p[A]) * 100) : 0}%</td></tr>`).join('')}</table></details>
  <div class="fact"><h3>So far this chapter</h3>${plural(s.born, 'copy', 'copies')} made, ${s.broke} came out broken, ${plural(s.gained, 'lucky mistake')}, ${plural(s.got, 'gene')} shared. Nature took ${s.died}, viruses took ${s.virus}.</div>${mode.traits && mode.traits.length ? `<div class="fact"><h3>Your branch</h3>${mode.traits.map((t) => `<b>${TRAITS[t].name}:</b> ${chap(TRAITS[t].up)}. ${chap(TRAITS[t].down)}.`).join('<br>')}</div>` : ''}`,
      { wide: true, close: back || (() => {}) },
    );
    drawChart($('chart'), h, A, B, c, who);
    on('copyChart', () => {
      const rows = Array.from($('chartTable').rows, (row) =>
        Array.from(row.cells, (cell) => cell.textContent).join('\t'),
      );
      copy(rows.join('\n'));
    });
  }
  function drawChart(el, h, A, B, c, who) {
    const w = Math.max(260, el.clientWidth),
      H = 210,
      l = 34,
      r = 14,
      t = 12,
      b = 30,
      max = Math.max(hostsMax(h, A), 4),
      step = max > 30 ? 10 : max > 12 ? 5 : max > 6 ? 2 : 1,
      top = Math.ceil(max / step) * step,
      x = (g) => l + (g / c.gens) * (w - l - r),
      y = (v) => H - b - (v / top) * (H - t - b);
    const line = (k) => h.map((p, i) => `${i ? 'L' : 'M'}${x(p.gen)} ${y(p[k])}`).join(''),
      area = `${line(B)}L${x(h[h.length - 1].gen)} ${y(0)}L${x(0)} ${y(0)}Z`,
      e = h[h.length - 1];
    let grid = '';
    for (let v = 0; v <= top; v += step)
      grid += `<line x1="${l}" x2="${w - r}" y1="${y(v)}" y2="${y(v)}" stroke="#e2dccb"/><text x="${l - 7}" y="${y(v) + 4}" text-anchor="end" font-size="12" fill="#4d6779">${v}</text>`;
    for (let g = 0; g <= c.gens; g++)
      grid += `<text x="${x(g)}" y="${H - 10}" text-anchor="middle" font-size="12" fill="#4d6779">${g}</text>`;
    el.innerHTML = `<svg viewBox="0 0 ${w} ${H}" role="img" aria-label="Turn by turn: all ${who}, and those with the gene">${grid}<path d="${area}" fill="#2a78d6" opacity=".12"/><path d="${line(A)}" fill="none" stroke="#4a545b" stroke-width="2" stroke-linejoin="round"/><path d="${line(B)}" fill="none" stroke="#2a78d6" stroke-width="2" stroke-linejoin="round"/><circle cx="${x(e.gen)}" cy="${y(e[A])}" r="4" fill="#4a545b" stroke="#fbf7ee" stroke-width="2"/><circle cx="${x(e.gen)}" cy="${y(e[B])}" r="4" fill="#2a78d6" stroke="#fbf7ee" stroke-width="2"/><line id="cx" y1="${t}" y2="${H - b}" stroke="#12304a" stroke-dasharray="3 3" visibility="hidden"/></svg><div class="tip hidden"></div>`;
    const tip = el.querySelector('.tip'),
      cx = el.querySelector('#cx');
    el.onpointermove = (ev) => {
      const bx = el.getBoundingClientRect(),
        g = Math.max(
          0,
          Math.min(h.length - 1, Math.round(((ev.clientX - bx.left - l) / (w - l - r)) * c.gens)),
        ),
        p = h[g];
      cx.setAttribute('x1', x(p.gen));
      cx.setAttribute('x2', x(p.gen));
      cx.setAttribute('visibility', 'visible');
      tip.classList.remove('hidden');
      tip.innerHTML = `Turn ${p.gen}: <b>${p[B]}</b> of ${p[A]} have it`;
      tip.style.left =
        Math.max(0, Math.min(w - tip.offsetWidth, x(p.gen) - tip.offsetWidth / 2)) + 'px';
    };
    el.onpointerdown = el.onpointermove;
    el.onpointerleave = () => {
      tip.classList.add('hidden');
      cx.setAttribute('visibility', 'hidden');
    };
  }
  const hostsMax = (h, A) => Math.max(...h.map((p) => p[A]));

  // ---------- cell inspector ----------
  let insT;
  function hideInspect() {
    $('inspect').classList.add('hidden');
  }
  function inspect(id, px, py) {
    if (hand) return tapCell(id, px, py);
    const x = id && S && S.cells.find((q) => q.id === id);
    if (!x) return hideInspect();
    SND.sfx('tap');
    D.looked++;
    checkAward('curious');
    if (D.looked % 5 === 0) save();
    const by = {
      mistake: 'copying mistake',
      shared: 'shared by a neighbor',
      radiation: 'radiation damage',
      lab: 'a head start from your lab work',
    };
    const kids = S.cells.filter((q) => q.parent === x.id).length,
      el = $('inspect');
    el.innerHTML = `<h3>Cell ${x.id}</h3><small>${x.gen ? `${plural(x.gen, 'division')} from a founder` : 'A founder of this colony'}, ${kids ? plural(kids, 'living daughter') : 'no living daughters'}</small>${x.bad ? '<small style="color:#a03434"><b>Broken copy.</b> Its genes don\'t work, so it doesn\'t count. Its copies are broken too.</small>' : ''}<ul>${[...x.g].map((g) => `<li>${geneBadge(g, 24)}<span>${GENES[g].name}<small>${x.how[g] ? `${x.how[g].turn ? `new on turn ${x.how[g].turn}: ` : ''}${by[x.how[g].by]}` : 'inherited from earlier chapters'}</small></span></li>`).join('') || '<li>No special genes yet</li>'}</ul>`;
    el.classList.remove('hidden');
    const r = el.getBoundingClientRect();
    el.style.left = Math.max(8, Math.min(innerWidth - r.width - 8, px + 18)) + 'px';
    el.style.top = Math.max(8, Math.min(innerHeight - r.height - 8, py - r.height / 2)) + 'px';
    clearTimeout(insT);
    insT = setTimeout(hideInspect, 6000);
  }

  // ---------- field guide ----------
  const TABS = {
    play: [
      'How to play',
      () => `${mode.type === 'title' ? '<div class="choices"><button class="choice" data-opening><b>How genes evolve</b><span>New to genes? Watch the opening story: nine taps, about a minute</span></button></div>' : ''}<p>You are a scientist. In each chapter you overhear a rumor and <b>test it on phages</b>. Then you use the result in a simulation, where you guide a <b>family of cells</b>. Nature removes cells that lack one gene. Get that gene, spread it, and end the chapter with enough healthy cells that carry it.</p>
   ${[
     [
       'grow',
       '#1d8a5c',
       'Grow (+1 energy)',
       'Every cell copies itself. A few copies break, and now and then a lucky mistake makes a new gene.',
     ],
     [
       'share',
       '#c93f84',
       'Share (1 energy)',
       'Take genes from neighbors, or give yours to others. It also mends broken cells, but viruses can sneak in.',
     ],
     [
       'mutate',
       '#7a4fd0',
       'Mutate (2 energy)',
       'Half your cells copy sloppily, and luck decides what changes. New genes are 4 times more likely, but at least twice as many copies break, and a failed copy can hurt its parent too. The more broken cells you have, the worse it gets.',
     ],
     [
       'shelter',
       '#2a7fae',
       'Shelter (1 energy)',
       'Nobody copies. The risk this turn drops by more than half.',
     ],
     [
       'bulb',
       '#a8741a',
       'Puzzles',
       'Now and then you do a move by hand. A solved puzzle adds a cell, heals one or earns 1 energy. There is no clock, and Skip costs nothing. You can switch them off in Settings.',
     ],
     [
       'flask',
       '#24597d',
       'The lab',
       'A supported hypothesis gives you an advantage in that chapter and an extra branch afterwards. An unsupported one costs 1 energy on your first try.',
     ],
     [
       'phage',
       '#7a4fd0',
       'Dr. Phage-Bot',
       'Your research agent spots patterns, asks questions and shows what each move would mean for a phage. Tap a remark to open its panel.',
     ],
   ]
     .map(([i, c, n, d]) => entry(i, c, n, d))
     .join('')}
   <div class="fact"><h3>Good to know</h3>Broken cells can't use their genes, so they never count toward the goal. Share mends some of them.<br>Next turn shows the risk for cells <b>without</b> the gene. Cells with it are safe from nature, but not from viruses or bad luck.<br>Once a few cells have the gene, Grow is usually the fastest way to spread it.<br>Drag to look around, pinch or scroll to zoom, tap a cell to inspect it.</div>${inApp ? '' : '<p class="sub">Keyboard: <kbd>1</kbd> to <kbd>4</kbd> act, <kbd>M</kbd> sound, <kbd>R</kbd> report, <kbd>G</kbd> guide, <kbd>P</kbd> Phage-Bot, <kbd>Esc</kbd> menu. In puzzles, press <kbd>1</kbd> to <kbd>9</kbd> or the letter on a piece. <kbd>Esc</kbd> skips the puzzle.</p>'}`,
    ],
    phages: [
      'Phages',
      () =>
        `<p>Every experiment in this game copies the idea of a published one. The ones you haven't run yet stay hidden.</p>` +
        CH.map((c) => discovery(c)).join(''),
    ],
    figs: [
      'Figures',
      () =>
        `<p>Tap a picture to study it under the microscope. Every one hides at least one mistake.</p><div class="figs">${Object.keys(
          FIGS,
        )
          .map(
            (k) =>
              `<div>${figure(k)}<b>${FIGS[k].name}</b>${D.lab.figs[k] ? `<small>${iconSVG('check', 14, '#13694f')} Studied</small>` : ''}</div>`,
          )
          .join('')}</div>`,
    ],
    eras: [
      'Chapters',
      () =>
        CH.map((c) =>
          entry(
            ERA_ICON[c.key],
            GCOL[c.need],
            c.title,
            STORY[c.key].fact + ' ' + STORY[c.key].more,
            c.era,
          ),
        ).join(''),
    ],
    genes: [
      'Genes',
      () =>
        `<p class="sub">You have found ${Object.keys(GENES).filter((g) => D.genes.includes(g)).length} of ${Object.keys(GENES).length}. Every gene gives you a small boost in later runs, except in the daily, where everyone starts equal.</p>` +
        Object.keys(GENES)
          .map((g) => {
            const f = D.genes.includes(g);
            return entry(
              f ? g : 'lock',
              f ? GCOL[g] : null,
              f ? cap(GENES[g].name) : 'Not found yet',
              f
                ? `${ENG.PERKS[g] ? `<b class="boost">Boost: ${ENG.PERKS[g].text}</b>` : ''}Stands for: ${GENES[g].real}.${PIC(`gene_${g}_a`) && PIC(`gene_${g}_b`) ? ` <button class="ba" data-ba="${g}">Before and after</button>` : ''}`
                : 'Keep playing to discover this one.',
            );
          })
          .join(''),
    ],
    traits: [
      'Branches',
      () =>
        Object.values(TRAITS)
          .map((t) => entry('lineage', '#24597d', t.name, t.real, `${t.up}. ${t.down}.`))
          .join(''),
    ],
    words: [
      'Words',
      () =>
        GLOSSARY.slice()
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([a, b]) => `<div class="entry"><div><h3>${a}</h3><p>${b}</p></div></div>`)
          .join(''),
    ],
    honest: [
      'Game or real?',
      () =>
        '<p>Games simplify. Here is where this one does.</p>' +
        HONEST.map(([a, b]) => `<div class="entry"><div><h3>${a}</h3><p>${b}</p></div></div>`).join(
          '',
        ),
    ],
    sources: [
      'Sources',
      () =>
        `<p>The science comes from these. The dates of early events are estimates, and experts still debate many of them.</p>` +
        SOURCES.map((s) => `<div class="entry"><div><p>${s}</p></div></div>`).join(''),
    ],
  };
  const cap = (s) => s[0].toUpperCase() + s.slice(1);
  function seen(k) {
    if (!D.news[k]) return;
    delete D.news[k];
    save();
    const b = document.querySelector(`.tray [data-news="${k}"]`);
    if (b) b.classList.remove('new');
  }
  const entry = (ic, col, h, p, sub) =>
    `<div class="entry"><div class="coin ${col ? '' : 'off'}" style="background:${col}">${iconSVG(ic, 25, '#fff')}</div><div><h3>${h}</h3>${sub ? `<div class="sub">${sub}</div>` : ''}<p>${p}</p></div></div>`;
  // Choosing a tab draws the card again. Keep the row where it was and the focus on the chosen tab.
  function keepTab(b, draw) {
    const sx = b.parentNode.scrollLeft;
    draw();
    $('pop').classList.add('still');
    const row = document.querySelector('.tabs'),
      now = document.querySelector(`[data-tab="${b.dataset.tab}"]`);
    row.scrollLeft = sx;
    now.focus({ preventScroll: true });
    // an arrow key can open a tab outside the visible part of the row
    const r = row.getBoundingClientRect(),
      t = now.getBoundingClientRect();
    if (t.left < r.left) row.scrollLeft -= r.left - t.left + 24;
    else if (t.right > r.right) row.scrollLeft += t.right - r.right + 24;
  }
  // Tabs follow the W3C pattern: one Tab stop, arrows move and open, Home/End jump.
  function wireTabs(open) {
    const tabs = [...document.querySelectorAll('[data-tab]')];
    tabs.forEach((b, i) => {
      b.onclick = () => {
        SND.sfx('tap');
        keepTab(b, () => open(b.dataset.tab));
      };
      b.onkeydown = (e) => {
        if (e.altKey || e.ctrlKey || e.metaKey) return; // the browser's own keys, such as Alt+Left for Back
        const n = {
          ArrowRight: (i + 1) % tabs.length,
          ArrowLeft: (i - 1 + tabs.length) % tabs.length,
          Home: 0,
          End: tabs.length - 1,
        }[e.key];
        if (n === undefined) return;
        e.preventDefault();
        SND.sfx('tap');
        keepTab(tabs[n], () => open(tabs[n].dataset.tab));
      };
    });
  }
  function guide(tab = 'play', back) {
    seen('guide');
    show(
      `<h2>Field guide</h2><div class="tabs" role="tablist">${Object.entries(TABS)
        .map(
          ([k, [n]]) =>
            `<button role="tab" data-tab="${k}" aria-selected="${k === tab}" tabindex="${k === tab ? 0 : -1}">${n}</button>`,
        )
        .join('')}</div><div role="tabpanel">${TABS[tab][1]()}</div>`,
      { wide: true, close: back || (() => {}) },
    );
    wireTabs((t) => guide(t, back));
  }
  const discovery = (c) =>
    logged(c.key)
      .map((n) => {
        const L = caseOf(c.key, n);
        return entry(
          'phage',
          '#7a4fd0',
          L.name,
          T(L.found) + `<small class="src">${L.src}</small>`,
          `${n ? 'Classic experiment' : CASE[c.key].era}${D.lab.ok[c.key] ? ', hypothesis supported' : ''}`,
        );
      })
      .join('') ||
    entry('lock', null, 'Not discovered yet', `Chapter ${CH.indexOf(c) + 1}: ${CASE[c.key].era}.`);
  function notebookText() {
    const parts = [];
    CH.forEach((c, i) => {
      for (const n of logged(c.key)) {
        const { name, found, src } = caseOf(c.key, n);
        parts.push(`Chapter ${i + 1} - ${c.title}\n${name}\n${found}\nSource: ${src}`);
      }
    });
    const notes = Object.entries(NOTES)
      .filter(([k]) => D.lab.notes[k])
      .map(([, [name, text]]) => `${name}\n${text}`);
    if (notes.length) parts.push('Field notes', ...notes);
    if (!parts.length) return '';
    return ['Primordial lab notebook', ...parts]
      .join('\n\n')
      .replace(/\[(\w+)\]/g, (_, key) => GENES[key]?.name || key);
  }
  // ---------- researcher credentials: badges, notebook, awards ----------
  const PAGES = {
    place: [
      'Rank',
      () => {
        const f = impact(),
          up = META.LADDER[D.place + 1],
          papers = D.publications.length,
          cited = D.publications.reduce((a, p) => a + p.citations, 0),
          row = (n, v) => `<div><b>${v}</b><span>${n}</span></div>`;
        return `<div class="promo big">${iconSVG('trophy', 62, '#ffcf5a')}<span><small>Your academic rank</small><b>${META.LADDER[D.place].name}</b></span></div>
    <div class="tiles">${row('Impact factor', counted(f, 1))}${row(papers === 1 ? 'paper' : 'papers', papers)}${row(cited === 1 ? 'citation' : 'citations', cited)}${row('of the field guide', pct(META.guide(ENG, D, Object.keys(NOTES))))}${row('days in a row', META.streak(D, today()))}${row(D.assayFragments === 1 ? 'assay fragment' : 'assay fragments', D.assayFragments)}</div>
    ${up ? `<div class="fact"><h3>Next: ${up.name}</h3><div class="goalrow"><span>Impact factor</span><b>${Math.min(f, up.at).toFixed(1)} of ${up.at}</b><i><u style="width:${Math.min(1, f / up.at) * 100}%"></u></i></div></div>` : '<div class="fact"><h3>You reached the top</h3>There is no higher rank. Try Extinction, or teach someone else.</div>'}
    <h3>What counts</h3><p>A chapter you win brings a paper, and so does a hypothesis that holds up. Papers earn citations when a later win builds on them. The field guide and your longest daily streak count too. You never lose a rank.</p>
    <ol class="ladder">${META.LADDER.map((r, i) => `<li class="${i <= D.place ? 'got' : ''}"><b>${r.name}</b><small>${i <= D.place ? 'Reached' : `Impact factor ${r.at}`}</small></li>`).join('')}</ol>`;
      },
    ],
    papers: ['Papers', () => paperList()],
    ranks: [
      'Badges',
      () => {
        const p = AGENT.progress(ENG, D),
          nx = AGENT.RANKS[D.rank],
          meter = (n, h, t) =>
            `<div class="goalrow"><span>${n}</span><b>${Math.min(h, t)} of ${t}</b><i><u style="width:${Math.min(1, h / t) * 100}%"></u></i></div>`;
        return `<div class="promo big">${emblem(Math.max(0, D.rank - 1), 86, D.rank > 0)}<span><small>${D.rank ? 'Your badge' : 'No badge yet'}</small><b>${D.rank ? RANK_TEXT[AGENT.RANKS[D.rank - 1].id] : 'New to the lab'}</b></span></div>
    ${nx ? `<div class="fact"><h3>Next: ${RANK_TEXT[nx.id]}</h3>${meter('Chapters solved', p.done, nx.done)}${nx.supported ? meter('Hypotheses supported', p.supported, nx.supported) : ''}${nx.three ? meter('Chapters with 3 stars', p.three, nx.three) : ''}<small class="src">A chapter is solved when you have won it and logged its phage discovery.</small></div>` : '<div class="fact"><h3>You reached the top</h3>This is the highest badge. Try Extinction, or teach someone else.</div>'}
    <div class="ranks">${AGENT.RANKS.map((r, i) => `<div class="${i < D.rank ? 'got' : ''} ${i === D.rank ? 'next' : ''}">${emblem(i, 58, i < D.rank)}<b>${RANK_TEXT[r.id]}</b><small>${i < D.rank ? 'Earned' : `Solve ${plural(r.done, 'chapter')}${r.supported ? `, ${r.supported} supported hypotheses, one 3-star chapter` : ''}`}</small></div>`).join('')}</div>`;
      },
    ],
    book: [
      'Notebook',
      () =>
        `<p class="sub">${CH.filter((c) => D.lab.found[c.key]).length} of ${CH.length} phage discoveries, ${Object.keys(NOTES).filter((k) => D.lab.notes[k]).length} of ${Object.keys(NOTES).length} field notes</p>${notebookText() ? '<button class="quiet" id="copyBook">Copy as text</button>' : ''}<h3>Phage discoveries</h3>${CH.map(discovery).join('')}<h3 class="gap">Field notes</h3><p class="sub">Dr. Phage-Bot logs these when they really happen in your simulation.</p>${Object.entries(
          NOTES,
        )
          .map(([k, [a, b]]) =>
            D.lab.notes[k]
              ? entry('book', '#24597d', a, b)
              : entry('lock', null, 'Not seen yet', 'Keep playing. Dr. Phage-Bot is watching.'),
          )
          .join('')}`,
    ],
    awards: ['Awards', () => trophyList()],
  };
  function profile(tab = 'place', back) {
    seen('creds');
    show(
      `<h2>Researcher credentials</h2><div class="tabs" role="tablist">${Object.entries(PAGES)
        .map(
          ([k, [n]]) =>
            `<button role="tab" data-tab="${k}" aria-selected="${k === tab}" tabindex="${k === tab ? 0 : -1}">${n}</button>`,
        )
        .join('')}</div><div role="tabpanel">${PAGES[tab][1]()}</div>`,
      { wide: true, close: back || (() => {}) },
    );
    if (tab === 'papers') wirePapers();
    if (tab === 'book' && $('copyBook')) $('copyBook').onclick = () => copy(notebookText());
    wireTabs((t) => profile(t, back));
  }
  // ---------- Primordial Science, the journal ----------
  // JOURNAL holds the rules, this part shows them. A new paper goes through peer review once, right after it was earned.
  const issueOf = (p) => p.kind === 'issue' && PAPERS.issues.find((q) => q.key === p.trait);
  const paperColor = (p) => GCOL[p.gene] || (issueOf(p) || {}).color || '#1b8a72';
  const signed = (p) => (issueOf(p) ? 'The editors of Primordial Science' : D.author);
  const coverOf = (p) => JOURNAL.cover(p, signed(p), paperColor(p));
  function publishWin(r) {
    const c = CH[ci],
      x = {
        kind: 'win',
        ch: ci,
        key: c.key,
        gene: c.need,
        trait: (mode.traits || []).slice(-1)[0] || '',
        traits: mode.traits || [],
        run: runSeed + ':' + bot.acts.join(''),
        date: today(),
        gens: c.gens,
        stars: r.stars,
        n: S.cells.length,
        k: S.cells.filter((q) => q.g.has(c.carrier || c.need) && !q.bad).length,
        tree: JOURNAL.family(
          kin,
          S.cells.filter((q) => !q.bad).map((q) => q.id),
        ),
      },
      fresh = JOURNAL.publish(D, PAPERS, x),
      cited = JOURNAL.cite(D, x, fresh);
    if (cited.length)
      toast(
        iconSVG('book', 24, '#ffcf5a'),
        `+${plural(cited.length, 'citation')}`,
        cited.length > 1 ? 'Your win builds on your earlier papers.' : cited[0].title,
      );
    if (fresh || cited.length) news('creds');
    save();
    climb();
    return fresh;
  }
  function publishLab(i, c, L, bold) {
    const k = CH[i].key,
      p = JOURNAL.publish(D, PAPERS, {
        kind: 'lab',
        ch: i,
        key: k,
        gene: CH[i].need,
        trait: c ? 'classic' : 'dilemma',
        run: '',
        date: today(),
        title: L.name,
        after: L.src,
        bold: bold ? 1 : null,
        bars: L.chart.bars.slice(0, 6).map(([n, v]) => [n, v]),
      });
    if (p) news('creds');
    save();
    climb();
    return p;
  }
  function openIssue(i) {
    const q = PAPERS.issues[i];
    JOURNAL.publish(D, PAPERS, {
      kind: 'issue',
      id: 'issue' + (i + 1),
      ch: i,
      trait: q.key,
      title: q.title,
      note: q.note,
      date: today(),
    });
    news('creds');
  }
  // The field for the player's name. Every place that shows the name uses this one.
  const signRow = (ask, note) =>
    `<label class="sign">${ask}<input id="who" type="text" maxlength="32" autocomplete="off" autocapitalize="words" enterkeyhint="done" spellcheck="false" placeholder="${JOURNAL.NOBODY}"><small>${note}</small></label>`;
  // Saves the name with every key and calls redraw when the player pauses, so typing never waits for a picture.
  function wireName(redraw) {
    const who = $('who');
    let t = 0;
    const now = () => {
      clearTimeout(t);
      t = 0;
      if (who.isConnected) redraw();
    };
    who.value = JOURNAL.name(D.author) === JOURNAL.NOBODY ? '' : JOURNAL.name(D.author);
    who.oninput = () => {
      D.author = JOURNAL.name(who.value) || JOURNAL.NOBODY;
      save();
      clearTimeout(t);
      t = setTimeout(now, 250);
    };
    // Braces matter here: a handler that returns false cancels the key.
    who.onkeydown = (e) => {
      if (e.key === 'Enter') who.blur();
    };
    // a phone's keyboard covers half the screen, so bring the field back into view once it is open
    who.onfocus = () =>
      setTimeout(
        () => who.isConnected && who.scrollIntoView({ block: 'center', behavior: 'instant' }),
        350,
      );
    return () => t && now(); // for buttons that need the finished picture at once
  }
  // Under review, a remark from Reviewer 2, the stamp. About two and a half seconds, and a tap skips to the end.
  function review(p, done, lab) {
    const note =
      p.kind === 'lab'
        ? PAPERS.lab[JOURNAL.hash(p.id) % PAPERS.lab.length]
        : PAPERS.notes[CH[p.ch].key];
    show(
      `<div class="review" data-step="0"><div class="paper">${coverOf(p)}<b class="stamp" aria-hidden="true">Accepted</b></div><div class="verdict"><h2>Primordial Science</h2><p class="status" role="status">Under review</p><blockquote><small>Reviewer 2</small>${note}</blockquote></div></div><div class="after" hidden>${signRow('Whose name goes on it?', 'A nickname is fine. It stays on this device.')}${shareRow()}</div><button class="ok" id="go" hidden>Carry on</button>`,
      { lab },
    );
    const box = $('pop').querySelector('.review'),
      stage = [
        () => SND.sfx('data'),
        () => {},
        () => {
          SND.sfx('stamp');
          haptic('heavy');
          W.party();
        },
        () => {
          SND.sfx('badge');
          $('pop').querySelector('.after').hidden = false;
          $('go').hidden = false;
          $('go').focus({ preventScroll: true });
        },
      ];
    let at = -1,
      t = 0;
    const step = () => {
      if (!box.isConnected) return;
      stage[++at]();
      box.dataset.step = at;
      if (at === 2) box.querySelector('.status').textContent = 'Accepted';
      if (at < 3) t = setTimeout(step, still() ? 0 : [700, 1100, 700][at]);
    };
    box.onclick = () => {
      clearTimeout(t);
      while (at < 3) {
        step();
        clearTimeout(t);
      }
    };
    step();
    const flush = wireName(() => {
      const c = box.querySelector('.paper svg');
      if (c) c.outerHTML = coverOf(p);
    });
    const sign = () => {
      if (!D.author) D.author = JOURNAL.NOBODY;
      flush();
      save();
    };
    wireShare($('pop'), p, sign);
    on('go', () => {
      sign();
      done();
    });
  }
  const paperList = () => {
    const l = D.publications,
      n = l.reduce((a, p) => a + p.citations, 0);
    return `<p class="sub">${plural(l.length, 'paper')}, ${plural(n, 'citation')}. <i>Primordial Science</i> is an imaginary journal.</p>${
      l.length
        ? `${signRow('Name on your papers', 'It stays on this device.')}<div class="papers">${l
            .map(
              (p, i) =>
                `<article><button class="paper" data-p="${i}" aria-label="Open ${p.title.replace(/"/g, '')}">${coverOf(p)}</button><div><b>${p.title}</b><small>${JOURNAL.doi(p)}</small><small>${p.kind === 'issue' ? 'Special issue' : p.citations ? `Cited ${p.citations === 1 ? 'once' : p.citations + ' times'}` : 'Not cited yet'}</small></div></article>`,
            )
            .reverse()
            .join('')}</div>`
        : `<div class="fact"><h3>Nothing published yet</h3>Win a chapter, or get a hypothesis right in the lab. Reviewer 2 is waiting.</div>`
    }`;
  };
  function wirePapers() {
    if ($('who'))
      wireName(() =>
        document
          .querySelectorAll('[data-p]')
          .forEach((b) => (b.innerHTML = coverOf(D.publications[b.dataset.p]))),
      );
    document.querySelectorAll('[data-p]').forEach(
      (b) =>
        (b.onclick = () => {
          SND.sfx('tap');
          onePaper(D.publications[b.dataset.p]);
        }),
    );
  }
  function onePaper(p, back = () => profile('papers')) {
    const q = issueOf(p);
    show(
      `<div class="single"><div class="paper">${coverOf(p)}</div></div>${q ? `<h2>${q.title}</h2><p>${q.text}</p><small class="src">${q.src}</small>` : ''}<div class="after">${shareRow()}</div>`,
      { close: back },
    );
    wireShare($('pop'), p, () => {});
  }
  // Saving and sharing a cover. The iPhone app has neither, so there it suggests a screenshot.
  const shareRow = () =>
    inApp
      ? '<p class="sub">Take a screenshot to keep the cover.</p>'
      : `<div class="sending"><button data-save>${iconSVG('save', 19)} Save cover</button><button data-share hidden>${iconSVG('send', 19)} Share</button></div>`;
  function toPNG(svg, w, h) {
    return new Promise((ok, no) => {
      const im = new Image();
      im.onload = () => {
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        c.getContext('2d').drawImage(im, 0, 0, w, h);
        c.toBlob((b) => (b ? ok(b) : no(new Error('no picture'))), 'image/png');
      };
      im.onerror = no;
      im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    });
  }
  function download(f, said = 'Picture saved') {
    const a = document.createElement('a'),
      u = URL.createObjectURL(f);
    a.href = u;
    a.download = f.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(u), 4000);
    toast(iconSVG('check', 24, '#59d99a'), said, 'Look in your downloads.');
  }
  const canSend = () =>
    !!navigator.canShare &&
    navigator.canShare({ files: [new File([''], 'a.png', { type: 'image/png' })] });
  function wireShare(root, p, sign) {
    const keep = root.querySelector('[data-save]'),
      send = root.querySelector('[data-share]');
    if (!keep) return;
    const file = async () => {
      sign();
      const b = await toPNG(coverOf(p), 1200, 1600);
      return new File([b], `primordial-science-${p.id.replace('.', '-')}.png`, {
        type: 'image/png',
      });
    };
    const fail = () =>
      toast(iconSVG('close', 24, '#ff8a8a'), 'Could not make the picture', 'Try a screenshot.');
    keep.onclick = () => {
      SND.sfx('tap');
      file().then(download, fail);
    };
    if (!canSend()) return;
    send.hidden = false;
    send.onclick = () => {
      SND.sfx('tap');
      file()
        .then((f) => navigator.share({ files: [f], text: p.title + link() }))
        .catch((e) => e.name === 'AbortError' || fail());
    };
  }
  // ---------- the awards page ----------
  function trophyList() {
    const n = Object.keys(TROPHIES).filter((k) => D.ach[k]).length;
    return `<p class="sub">${n} of ${Object.keys(TROPHIES).length} earned</p>${Object.entries(
      TROPHIES,
    )
      .map(([k, [a, b]]) => {
        if (D.ach[k]) return entry('trophy', '#c98a10', a, b);
        const count = progress[k] ? ` (${progress[k]().join(' of ')})` : '';
        return entry('lock', null, a, b + count);
      })
      .join('')}`;
  }
  // ---------- how to join in ----------
  // Shown as text, never as a link: docs/privacy.html promises that the game doesn't link to other websites.
  // Hidden in the iPhone app, which stays fully inside itself.
  const REPO = 'github.com/kroy3/primordial-app';
  function joinIn(back) {
    show(
      `<h2>Help build Primordial</h2><p>This game is free and open source. You can help make it better, even if you don't write code.</p>
  <div class="fact"><h3>Pick what suits you</h3><b>Players:</b> tell us what broke or felt confusing.<br><b>Biologists:</b> check a chapter against its study.<br><b>Artists:</b> redraw a picture that has a mistake in it.<br><b>Teachers:</b> make a sentence easier to read.<br><b>Coders:</b> take a small starter task.</div>
  <p>Our project page:<br><b class="addr">${REPO}</b></p><button class="ok" id="gc">Copy the address</button><p class="sub">Paste it into your browser. To take part you need a GitHub account, which is for ages 13 and up.</p>`,
      { wide: true, close: back || (() => {}) },
    );
    on('gc', () => copy('https://' + REPO));
  }
  // ---------- settings and the pause menu ----------
  // The offline part of the settings: what is saved, how much the rest is, and a button for it
  const KEPT = {
    done: 'Everything is saved. The whole game works without a connection.',
    stopped: 'Stopped. What has arrived is saved.',
    full: "This device doesn't have enough free space.",
    failed: 'Some files are still missing. Check your connection and try again.',
  };
  async function keepRow() {
    if (inApp || !('serviceWorker' in navigator)) return;
    const row = $('keep'),
      text = $('kept'),
      b = $('kall'),
      put = (t) => t !== text.textContent && (text.textContent = t),
      run = () => {
        b.textContent = 'Stop';
        b.onclick = () => KEEP.stop();
        const tell = (part) => {
          row.style.setProperty('--got', pct(part));
          put(`Saving: ${Math.floor(part * 10) * 10}%`); // in steps, so a screen reader isn't busy all the time
        };
        row.classList.add('busy');
        tell(Math.max(0, KEEP.now));
        KEEP.save(tell).then((end) => {
          row.classList.remove('busy');
          rest(KEPT[end]);
        });
      },
      rest = async (said) => {
        const { files } = await KEEP.missing(),
          big = files.some((f) => /^assets\/(music|motion)\//.test(f)),
          mb = Math.max(1, Math.round(KEEP.size(files)));
        put(
          said ||
            (files.length
              ? big
                ? 'Texts and still pictures work offline. Save the music and moving pictures, too?'
                : 'A few files are still missing.'
              : KEPT.done),
        );
        if (!files.length && document.activeElement === b) row.focus(); // the button goes away
        b.hidden = !files.length;
        b.textContent = `Save ${mb} MB`;
        b.setAttribute('aria-label', `Save everything for offline play, ${mb} MB`);
        b.onclick = () => {
          b.removeAttribute('aria-label');
          run();
        };
      };
    try {
      if (KEEP.now >= 0) run();
      else await rest();
      row.hidden = false;
    } catch (e) {
      // this browser can't save the game, for example in a private window
    }
  }
  // Progress as a file: a copy to keep, or to take to another device.
  function saveFile() {
    const name = `primordial-progress-${today()}.json`;
    download(
      new File([META.pack(KEY, D)], name, { type: 'application/json' }),
      'Progress saved to a file',
    );
  }
  async function loadFile(f, back) {
    const told = $('filed'),
      small = f.size < 1e6, // the biggest save there can be is under 200 KB
      s = small && META.unpack(ENG, blank(), KEY, await f.text().catch(() => ''));
    if (!told.isConnected) return; // the player has closed the settings
    if (!s) {
      told.textContent =
        "This file doesn't work. It is damaged, or not from this game. Nothing has changed.";
      told.classList.add('wrong');
      return;
    }
    const d = revive(s),
      sum = (x) =>
        `${META.LADDER[x.place].name}, ${plural(x.publications.length, 'paper')}, ${plural(CH.filter((c) => x.best[c.key]).length, 'chapter')} won`;
    show(
      `<h2>Replace your progress?</h2><p>The file takes the place of everything you have on this device: ranks, papers, notebook, saved story and settings.</p><div class="fact"><h3>In the file</h3>${sum(d)}</div><div class="fact"><h3>On this device</h3>${sum(D)}</div><button class="ok" id="go">Load the file</button><button class="quiet" id="no">Keep what I have</button>`,
      { wide: true, close: () => settings(back) },
    );
    on('no', () => settings(back));
    on('go', () => {
      D = d;
      save();
      tune();
      title();
      toast(iconSVG('check', 24, '#59d99a'), 'Progress loaded', 'Carry on where you left off.');
    });
  }
  function settings(back) {
    const s = D.set;
    show(
      `<h2>Settings</h2><label class="set">Music<input type="range" id="vm" min="0" max="1" step=".05" value="${s.music}" aria-valuetext="${pct(s.music)}"><span class="vol" aria-hidden="true">${pct(s.music)}</span></label><label class="set">Sound effects<input type="range" id="vs" min="0" max="1" step=".05" value="${s.sfx}" aria-valuetext="${pct(s.sfx)}"><span class="vol" aria-hidden="true">${pct(s.sfx)}</span></label>
  <label class="set"><span>Calm mode<small>No screen shake, camera drift or moving pictures</small></span><input type="checkbox" id="calm" ${s.calm ? 'checked' : ''}></label><label class="set"><span>Vibration<small>Short taps on phones that support it</small></span><input type="checkbox" id="buzz" ${s.buzz ? 'checked' : ''}></label><label class="set"><span>Puzzles<small>Do some moves by hand: match, copy and find</small></span><input type="checkbox" id="puz" ${s.hands ? 'checked' : ''}></label><label class="set"><span>Open every chapter<small>Handy for teachers</small></span><input type="checkbox" id="open" ${s.open ? 'checked' : ''}></label>
  <div class="set" style="display:block">Difficulty for new games<div class="seg">${LEVELS.map(
    (k) =>
      `<button data-d="${k}" class="${s.diff === k ? 'sel' : ''}" aria-pressed="${s.diff === k}">${DIFF[k].name}</button>`,
  ).join('')}</div></div>
  <div class="set" id="keep" tabindex="-1" hidden><span>Play offline<small id="kept" role="status"></small></span><button id="kall"></button></div>${
    inApp
      ? ''
      : `
  <div class="set" style="display:block">Your progress as a file<small id="filed" role="status">Keep a copy, or take it to another device</small><div class="seg"><button id="fs">Save to a file</button><button id="fl">Load a file</button></div><input type="file" id="ff" accept=".json,application/json" tabindex="-1" hidden></div>`
  }
  <button class="quiet" id="wipe">Erase my progress</button><p class="sub">Progress is stored only on this device. Nothing is sent anywhere.</p>${inApp ? '' : '<button class="quiet" id="jn">Help build this game</button>'}`,
      { wide: true, close: back || (() => {}) },
    );
    const showVol = (el) => {
      el.setAttribute('aria-valuetext', pct(+el.value));
      el.nextElementSibling.textContent = pct(+el.value);
    };
    $('vm').oninput = (e) => {
      showVol(e.target);
      s.music = +e.target.value;
      SND.setVol('music', s.music);
      save();
    };
    $('vs').oninput = (e) => {
      showVol(e.target);
      s.sfx = +e.target.value;
      SND.setVol('sfx', s.sfx);
      save();
    };
    $('vs').onchange = () => SND.sfx('star', 1);
    $('calm').onchange = (e) => {
      s.calm = e.target.checked;
      settle();
      save();
    };
    $('buzz').onchange = (e) => {
      s.buzz = e.target.checked;
      save();
      haptic('light');
    };
    keepRow();
    $('puz').onchange = (e) => {
      s.hands = e.target.checked;
      if (!s.hands) closeHand();
      save();
    };
    $('open').onchange = (e) => {
      s.open = e.target.checked;
      save();
    };
    document.querySelectorAll('[data-d]').forEach(
      (b) =>
        (b.onclick = () => {
          SND.sfx('tap');
          s.diff = b.dataset.d;
          save();
          document.querySelectorAll('[data-d]').forEach((q) => {
            q.classList.toggle('sel', q === b);
            q.setAttribute('aria-pressed', q === b);
          });
        }),
    );
    on('jn', () => joinIn(() => settings(back)));
    on('fs', saveFile);
    on('fl', () => $('ff').click());
    if (!inApp)
      $('ff').onchange = (e) => {
        const [f] = e.target.files;
        e.target.value = ''; // so the same file can be chosen again
        if (f) loadFile(f, back);
      };
    let sure = 0;
    const wipe = $('wipe'),
      calm = wipe.textContent;
    wipe.onclick = () => {
      if (!sure) {
        wipe.textContent = 'Tap again to erase your ranks, papers, notebook and saved story';
        // stand down after five seconds, so a stray tap later can't erase anything
        sure = setTimeout(() => {
          sure = 0;
          wipe.textContent = calm;
        }, 5000);
        return;
      }
      clearTimeout(sure);
      const keep = D.set;
      D = blank();
      D.set = keep;
      META.clean(ENG, D);
      save();
      title();
    };
  }
  function pauseMenu() {
    if (!S || mode.type === 'title' || busy || S.over || S.eventKey) return;
    const again = () => pauseMenu();
    const chapterLink = mode.type === 'daily' ? '' : link(`?chapter=${ci + 1}`).trim();
    const share = chapterLink
      ? '<button class="choice" id="m7"><b>Copy chapter link</b><span>Open this chapter in practice mode</span></button>'
      : '';
    show(
      `<h2>${CH[ci].title}</h2><p class="sub">${mode.type === 'daily' ? 'Daily challenge' : DIFF[S.diff].name}, turn ${S.gen} of ${CH[ci].gens}</p><div class="choices"><button class="choice" id="m1"><b>Field guide</b><span>How to play, chapters, genes and sources</span></button><button class="choice" id="m6"><b>Researcher credentials</b><span>Badges, notebook and awards</span></button><button class="choice" id="m2"><b>Settings</b><span>Sound, calm mode, difficulty</span></button>${share}${mode.type === 'daily' ? '' : '<button class="choice" id="m3"><b>Restart this chapter</b><span>Your stars, ranks and notebook are safe</span></button>'}${fsOk ? `<button class="choice" id="m5"><b>${document.fullscreenElement || document.webkitFullscreenElement ? 'Leave full screen' : 'Full screen'}</b></button>` : ''}<button class="choice" id="m4"><b>Quit to title</b><span>${mode.type === 'story' ? 'You can continue from the start of this chapter' : 'This attempt will not be saved'}</span></button></div>`,
      { close() {} },
    );
    on('m1', () => guide('play', again));
    on('m2', () => settings(again));
    on('m6', () => profile('ranks', again));
    on('m7', () => copy(chapterLink));
    on('m3', () => {
      startEra(ci);
      hide();
    });
    on('m4', title);
    on('m5', () => {
      fullscreen();
      hide();
    });
  }
  const fsOk = !inApp && (document.fullscreenEnabled || document.webkitFullscreenEnabled);
  function fullscreen() {
    try {
      const de = document.documentElement;
      const p =
        document.fullscreenElement || document.webkitFullscreenElement
          ? (document.exitFullscreen || document.webkitExitFullscreen).call(document)
          : (de.requestFullscreen || de.webkitRequestFullscreen).call(de);
      if (p && p.catch) p.catch(() => {});
    } catch (e) {}
  }

  // ---------- title and menus ----------
  function newStory() {
    mode = { type: 'story', traits: [], ribbon: [], score: 0, stars: [], diff: D.set.diff };
    losses = 0;
    begin(0);
  }
  function chooseDiff() {
    show(
      `<h2>How tough is nature?</h2><p class="sub">You can change this for each new story.</p><div class="choices">${[
        ['easy', 'Gentler nature, luckier cells. Best for your first story.'],
        ['normal', 'Plan ahead, or lose a few families.'],
        ['hard', 'Nature hits harder and luck is rare. Scores count 1.5 times.'],
      ]
        .map(
          ([k, d]) =>
            `<button class="choice ${D.set.diff === k ? 'sel' : ''}" data-d="${k}" aria-pressed="${D.set.diff === k}"><b>${DIFF[k].name}</b><span>${d}</span></button>`,
        )
        .join(
          '',
        )}</div>${D.run ? '<p class="sub">Starting a new story replaces your saved one.</p>' : ''}`,
      { close() {} },
    );
    document.querySelectorAll('[data-d]').forEach(
      (b) =>
        (b.onclick = () => {
          SND.sfx('tap');
          D.set.diff = b.dataset.d;
          save();
          newStory();
        }),
    );
  }
  // The whole story from left to right. Chapters nobody has reached yet stay dark.
  function eraSelect() {
    const open = (i) => D.set.open || i <= D.reach || !!D.best[CH[i].key],
      at = Math.max(
        0,
        ...CH.map((_, i) => (open(i) && (D.reach >= i || D.best[CH[i].key]) ? i : 0)),
      );
    show(
      `<h2>Eight chapters</h2><p class="sub">Replay any chapter you have reached and go for 3 stars. No branch traits here.</p><div class="journey" tabindex="-1"><ol class="${PIC('map') ? 'painted' : ''}" ${PIC('map') ? `style="background-image:url(${PIC('map')})"` : ''}>${CH.map(
        (c, i) => {
          const un = open(i),
            b = D.best[c.key];
          return `<li class="${un ? '' : 'dark'}" data-w="${c.key}"><button class="stop" data-e="${i}" ${un ? '' : 'disabled'}><i>${un ? iconSVG(ERA_ICON[c.key], 30, '#fff') : iconSVG('lock', 24, '#7f97a3')}</i><small>Chapter ${i + 1}</small><b>${c.title}</b><small>${b ? `<span role="img" aria-label="${b.stars} of 3 stars">${'★'.repeat(b.stars)}${'☆'.repeat(3 - b.stars)}</span> ${b.score}` : un ? CHAPTERS[i].sub : 'Reach it in the story'}</small></button></li>`;
        },
      ).join('')}</ol></div>`,
      { wide: true, close() {} },
    );
    const road = document.querySelector('.journey'),
      stops = [...road.querySelectorAll('[data-e]:not(:disabled)')],
      go = (b, soft) =>
        road.scrollTo({
          left: b.parentElement.offsetLeft - road.clientWidth / 2 + b.offsetWidth / 2,
          behavior: soft && !still() ? 'smooth' : 'auto',
        });
    go(stops.find((b) => +b.dataset.e === at) || stops[0]);
    stops.forEach((b, i) => {
      b.onfocus = () => go(b, true);
      b.onkeydown = (e) => {
        const n = { ArrowRight: stops[i + 1], ArrowLeft: stops[i - 1] }[e.key];
        if (n) n.focus({ preventScroll: true });
      };
    });
    document.querySelectorAll('[data-e]').forEach(
      (b) =>
        (b.onclick = () => {
          SND.sfx('tap');
          practice(+b.dataset.e);
        }),
    );
  }
  function practice(i) {
    mode = { type: 'practice', traits: [], ribbon: [], diff: D.set.diff };
    losses = 0;
    begin(i);
  }
  // One piece of the ring around the main button for every chapter of the story.
  const ring = (done) =>
    `<svg class="ring" viewBox="0 0 284 88" aria-hidden="true">${CH.map((_, i) => `<rect class="${i < done ? 'done' : i === done ? 'now' : ''}" x="3" y="3" width="278" height="82" rx="41" pathLength="800" stroke-dasharray="84 716" stroke-dashoffset="${-i * 100 - 8}"/>`).join('')}</svg>`;
  function title() {
    document.title = startTitle;
    timers++;
    closeHand();
    busy = false;
    hide();
    hush();
    scene = null;
    $('scene').classList.add('hidden');
    $('zoom').classList.add('hidden');
    hideInspect();
    mode = { type: 'title' };
    rookie = false;
    closeScope();
    $('vig').classList.remove('risk');
    document.body.classList.remove('in-lab', 'in-story');
    document.body.classList.add('at-title');
    closeDrawer(true);
    const demo = ENG.startChapter(0, ENG.makeRng(5), { noEvents: true });
    for (let i = 0; i < 3; i++) ENG.stepGen(demo, 'grow');
    demo.cells.length = Math.min(demo.cells.length, 18);
    demo.cells.forEach((x) => {
      x.bad = false;
      x.parent = null;
    });
    demo.gen = 0;
    demo.over = null;
    S = demo;
    const mine = D.publications.filter((p) => GCOL[p.gene]).pop();
    W.buildEra(demo, {
      title: true,
      honor: mine && { place: D.place, color: GCOL[mine.gene] },
    });
    SND.era('title');
    SND.setTension(0.1);
    const r = D.run;
    $('title').classList.remove('hidden');
    const pill = (id, t) => `<button id="${id}">${t}</button>`,
      small = (id, ic, t, k) =>
        `<button id="${id}" ${k ? `data-news="${k}"` : ''} class="${k && D.news[k] ? 'new' : ''}"><i>${ic}</i>${t}${k && D.news[k] ? '<span class="sr">, something new</span>' : ''}</button>`;
    $('title').innerHTML =
      `<header><h1 class="logo" data-word="Primordial">Primordial</h1><p class="tag">Guide a family of cells through 4 billion years of evolution.</p></header><nav class="menu" aria-label="Play"><button class="main" id="${r ? 'tc' : 'tn'}">${ring(r ? (r.ribbon || []).length : 0)}<b>${r ? 'Continue' : 'Play'}</b><small>${r ? `Chapter ${r.ch + 1}: ${CH[r.ch].title}<span class="sr">, ${(r.ribbon || []).length} of ${CH.length} chapters done</span>` : 'No biology needed'}</small></button><div class="pills">${r ? pill('tn', 'New story') : ''}${pill('td', `Daily${META.streak(D, today()) ? `<em><span class="sr">, your streak: </span>${META.streak(D, today())}</em>` : ''}`)}${pill('te', 'Chapters')}${r ? '' : pill('tf', 'Difficulty')}</div></nav>
   <footer><nav class="tray" aria-label="More">${small('tg', iconSVG('book', 24, '#fff'), 'Field guide', 'guide')}${small('tt', D.rank ? emblem(D.rank - 1, 26) : iconSVG('trophy', 24, '#fff'), 'Credentials', 'creds')}${small('ts', iconSVG('sound', 24, '#fff'), 'Settings')}</nav>${inApp ? '' : '<button class="quiet" id="tj">Free and open source. Help build it</button>'}</footer>`;
    on('tc', () => {
      mode = {
        type: 'story',
        traits: r.traits || [],
        ribbon: r.ribbon || [],
        score: r.score || 0,
        stars: r.stars || [],
        diff: r.diff,
        lab: r.lab,
        owe: r.owe,
      };
      losses = 0;
      if (r.after == null) return begin(r.ch);
      ci = r.after;
      afterWin();
    });
    on('tn', () => (r ? chooseDiff() : newStory()));
    on('tf', chooseDiff);
    on('td', dailyIntro);
    on('te', eraSelect);
    on('tg', () => guide());
    on('tt', () => profile());
    on('ts', () => settings());
    on('tj', () => joinIn());
  }

  // ---------- input & lifecycle ----------
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const open = !$('ov').classList.contains('hidden'),
      k = e.key.toLowerCase();
    if (scope) {
      if (k === 'escape') closeScope();
      else if (k === 'arrowright') look(scope.i + 1);
      else if (k === 'arrowleft') look(scope.i - 1);
      else if (k === 'tab') {
        const f = [...$('scope').querySelectorAll('button:not(:disabled)')],
          i = f.indexOf(document.activeElement);
        e.preventDefault();
        f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
      }
      return;
    }
    if (scene) {
      const b = [...$('scene').querySelectorAll('button')];
      if (k === 'escape') endScene();
      else if (k === 'arrowright') stepScene();
      else if (k === 'm') $('muteBtn').click();
      else if ((k === ' ' || k === 'enter') && !b.includes(document.activeElement)) {
        e.preventDefault();
        stepScene();
      } else if (k === 'tab') {
        e.preventDefault();
        b[(b.indexOf(document.activeElement) + 1) % b.length].focus();
      }
      return;
    }
    if (!$('zoom').classList.contains('hidden')) $('zoom').click();
    if (hand && !open && k !== 'm' && k !== 'tab') {
      if (k === 'escape') skipHand();
      else if (!hand.won && !e.repeat) {
        const digit = /^[1-9]$/.test(k);
        if (hand.want) {
          if (digit) $('spots').querySelector(`[aria-keyshortcuts="${k}"]:not([hidden])`)?.click();
        } else {
          const keys = [...document.querySelectorAll('#hands [data-h]')];
          const b = digit ? keys[k - 1] : keys.find((q) => q.dataset.h.toLowerCase() === k);
          if (b) tryHand(b);
        }
      }
      return;
    }
    if (k === 'escape') {
      if (!open && !docked() && !$('drawer').classList.contains('hidden')) closeDrawer();
      else open ? closeCard() : pauseMenu();
      return;
    }
    if (open && e.key === 'Tab') {
      const f = [...$('pop').querySelectorAll('button,input,summary')].filter(
        (x) => !x.disabled && x.tabIndex >= 0,
      );
      if (!f.length) return;
      const i = f.indexOf(document.activeElement);
      if (e.shiftKey && i <= 0) {
        e.preventDefault();
        f[f.length - 1].focus();
      } else if (!e.shiftKey && i === f.length - 1) {
        e.preventDefault();
        f[0].focus();
      }
      return;
    }
    if (e.target.tagName === 'INPUT') return;
    if (k === 'm') $('muteBtn').click();
    if (open || mode.type === 'title') return;
    if (k >= '1' && k <= '4' && !e.repeat) play(ACTS[k - 1][0]);
    if (k === 'r') report();
    if (k === 'g') guide();
    if (k === 'p') openDrawer();
  });
  ['pointerdown', 'keydown', 'touchend'].forEach((ev) =>
    document.addEventListener(ev, () => SND.unlock(), { capture: true, passive: true }),
  );
  document.addEventListener('visibilitychange', () => SND.sleep(document.hidden));
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  ['fullscreenchange', 'webkitfullscreenchange'].forEach((ev) =>
    document.addEventListener(ev, () => setTimeout(W.resize, 120)),
  );

  tune();
  LESS.addEventListener && LESS.addEventListener('change', settle);
  if (!W.webgl)
    show(
      `<h2>3D isn't available</h2><p>This browser can't show 3D graphics. WebGL may be turned off. Try a recent version of Safari, Chrome, Edge or Firefox.</p>`,
    );
  else {
    W.init($('cv'), inspect);
    title();
    W.start();
    if (!inApp) {
      const params = new URLSearchParams(location.search);
      const chapter = params.get('chapter');
      if (params.has('daily')) dailyIntro();
      else if (/^[1-9]\d*$/.test(chapter) && Number(chapter) <= CH.length)
        practice(Number(chapter) - 1);
    }
  }
  // Home-screen install and offline play on the web version
  if (!inApp && location.protocol === 'https:' && 'serviceWorker' in navigator)
    window.addEventListener('load', () =>
      navigator.serviceWorker
        .register('sw.js')
        .then(() => navigator.serviceWorker.ready)
        .then((r) => {
          r.active.postMessage('basics');
          KEEP.watch();
        })
        .catch(() => {}),
    );
  window.PRIMORDIAL = {
    get S() {
      return S;
    },
    get mode() {
      return mode;
    },
    get D() {
      return D;
    },
    startEra,
    play,
  };
})();
