/* PRIMORDIAL: moving pictures. MOTION in chapters.js lists which pictures move, and how.
 * Each one is a sheet of small frames, five to a row, in assets/motion/. The still picture is always there first:
 * without its sheet, or in Calm mode, it simply stays still. */
const MOVE = (window.MOVE = (() => {
  const COLS = 5,
    FPS = 10,
    BIG = 3, // how many full sheets to keep in memory
    sheets = new Map(), // name → Promise of { src, w, h, n }
    clocks = {}, // name → when it started, so a picture that comes back carries on
    live = new Set(),
    seen = new WeakSet(); // a new card and the pictures in it can both be reported: draw each one once
  let on = false,
    raf = 0,
    last = 0;

  const url = (n) => `assets/motion/${n}.webp`,
    small = (n) => n.startsWith('cast_');
  function load(n) {
    let p = sheets.get(n);
    sheets.delete(n);
    if (!p) {
      const im = new Image();
      im.src = url(n);
      p = im
        .decode()
        .then(() => (window.createImageBitmap ? createImageBitmap(im) : im))
        .then((src) => {
          const w = src.width / COLS,
            h = small(n) ? w : (w * 9) / 16;
          return { src, w, h, n: COLS * Math.round(src.height / h) };
        });
      p.catch(() => sheets.delete(n));
    }
    sheets.set(n, p); // newest last
    const big = [...sheets.keys()].filter((k) => !small(k)),
      used = new Set([...live].map((m) => m.name));
    for (const k of big.slice(0, -BIG))
      if (!used.has(k)) {
        sheets.get(k).then(
          (s) => s.src.close && s.src.close(),
          () => {},
        );
        sheets.delete(k);
      }
    return p;
  }

  // Which frame to show after s seconds. The part behind the comma fades into the next frame.
  function at(how, n, s) {
    const wave = (t, len) => (1 - Math.cos((Math.PI * t) / len)) / 2;
    if (how === 'loop') return (s * FPS) % n;
    if (how === 'sway') return (n - 1) * wave(s, (n - 1) / FPS + 1);
    const end = (n - 1) / FPS;
    return s < end ? s * FPS : n - 1 - Math.min(6, n - 1) * wave(s - end, 2.2);
  }
  function draw(m, now) {
    const { src, w, h, n } = m.sheet,
      f = at(MOTION[m.name], n, Math.max(0, now - m.t0) / 1000),
      i = Math.floor(f),
      put = (k, a) => {
        m.ctx.globalAlpha = a;
        m.ctx.drawImage(src, (k % COLS) * w, Math.floor(k / COLS) * h, w, h, 0, 0, w, h);
      };
    put(i % n, 1);
    if (f > i) put((i + 1) % n, f - i);
  }
  function tick(now) {
    raf = 0;
    if (now - last > 30) {
      last = now;
      for (const m of [...live]) {
        // the second picture of a morph waits until it is revealed
        if (m.wait && m.wait.isConnected && !m.wait.classList.contains('go')) m.t0 = now;
        else m.wait = null;
        // and the first one stops once the second covers it
        if (m.under && m.under.classList.contains('go')) m.over = m.over || now;
        if (!m.el.isConnected || now - m.over > 2200) live.delete(m);
        else if (!m.el.closest('.old') && m.el.offsetParent !== null) draw(m, now);
        clocks[m.name] = m.t0;
      }
    }
    if (live.size) raf = requestAnimationFrame(tick);
  }

  function play(img) {
    const name = img.dataset.pic,
      fig = img.closest('.morph'),
      second = fig && img !== fig.querySelector('img'),
      el = document.createElement('canvas'),
      asked = performance.now();
    el.setAttribute('aria-hidden', 'true');
    if (!small(name)) {
      el.className = second ? 'mv to' : 'mv';
      img.after(el);
    }
    load(name).then(
      (sheet) => {
        if (!on || !(small(name) ? img : el).isConnected) return;
        el.width = sheet.w;
        el.height = sheet.h;
        const now = performance.now(),
          m = {
            el,
            name,
            sheet,
            ctx: el.getContext('2d'),
            t0: now,
            wait: second ? fig : null,
            under: fig && !second ? fig : null,
          };
        // the first picture of a morph was on screen before: carry on, or show how it ended
        if (fig && !second) m.t0 = clocks[name] || asked - 6000;
        // a slow connection: people already saw how it ends, so don't jump back to the start
        else if (MOTION[name] === 'once' && now - asked > 1500)
          m.t0 = now - ((sheet.n - 1) / FPS) * 1000;
        draw(m, now);
        if (small(name)) {
          el.className = img.className;
          el.style.cssText = img.style.cssText;
          img.replaceWith(el);
        } else el.classList.add('on');
        live.add(m);
        raf = raf || requestAnimationFrame(tick);
      },
      () => el.remove(),
    );
  }
  const find = (root) => {
    if (!on || root.nodeType !== 1) return;
    for (const i of [root, ...root.querySelectorAll('img[data-pic]')])
      if (i.dataset.pic && MOTION[i.dataset.pic] && !seen.has(i)) {
        seen.add(i);
        play(i);
      }
  };
  new MutationObserver((list) => list.forEach((c) => c.addedNodes.forEach(find))).observe(
    document.documentElement,
    { childList: true, subtree: true },
  );

  return {
    url: (n) => (on && MOTION[n] ? url(n) : ''),
    soon: (names) => on && names.forEach((n) => MOTION[n] && load(n).catch(() => {})),
    calm(c) {
      const net = navigator.connection;
      on = !c && !(net && net.saveData); // a phone that saves data gets the still pictures
      if (on) return;
      live.clear();
      document.querySelectorAll('canvas.mv').forEach((x) => x.remove());
    },
  };
})());
