// Offline play for the web version. Network first, so a new deploy shows up on the next visit;
// the saved copy is used when there is no connection.
const CACHE = 'primordial-v5';
// The game cannot start without these.
const CORE = [
  './',
  'index.html',
  'style.css',
  'fonts.css',
  'three.min.js',
  'js/engine.js',
  'js/agent.js',
  'js/icons.js',
  'js/music.js',
  'js/audio.js',
  'js/content.js',
  'js/chapters.js',
  'js/first.js',
  'js/motion.js',
  'js/life.js',
  'js/world.js',
  'js/ui.js',
];
// The game works without these, so a failed one must not stop the rest from being saved.
const EXTRA = [
  'manifest.webmanifest',
  'icons/icon-192.png',
  'icons/icon-512.png',
  ...['baloo-2', 'nunito'].flatMap((f) =>
    [500, 600, 700, 800].map((w) => `fonts/${f}-latin-${w}-normal.woff2`),
  ),
  ...[
    'era1_2_attachment',
    'era2_receptor_mutation',
    'era3_lysogeny',
    'era4_crispr_arms_race',
    'era5_transduction',
    'era5_lysis_burst',
    'era7_synthetic_microfluidics',
    'evolution_tree_console',
  ].map((f) => `assets/images/${f}.jpg`),
  ...[1, 2, 3, 4, 5, 6, 7].map((i) => `assets/images/badge_${i}.png`),
  // the story pictures, in the order the player meets them
  ...[
    'cast_pip',
    'cast_murmur',
    'cast_twins',
    'cast_grudge',
    'cast_ember',
    'cast_six',
    'cast_mo',
    'cast_gulp',
    'cast_sprig',
    'cast_bot',
    'first_day',
    'map',
    'ch1_open',
    'ch1_gossip',
    'ch1_world',
    'ch1_danger',
    'ch1_win',
    'ch1_loss',
    'ch1_next',
    'ch2_open',
    'ch2_gossip',
    'ch2_world',
    'ch2_danger',
    'ch2_win',
    'ch2_loss',
    'ch2_next',
    'ch3_open',
    'ch3_gossip',
    'ch3_world',
    'ch3_danger',
    'ch3_win',
    'ch3_loss',
    'ch3_next',
    'ch4_open',
    'ch4_gossip',
    'ch4_world',
    'ch4_danger',
    'ch4_win',
    'ch4_loss',
    'ch4_next',
    'ch5_open',
    'ch5_gossip',
    'ch5_world',
    'ch5_danger',
    'ch5_win',
    'ch5_loss',
    'ch5_next',
    'ch6_open',
    'ch6_gossip',
    'ch6_world',
    'ch6_danger',
    'ch6_win',
    'ch6_loss',
    'ch6_next',
    'ch7_open',
    'ch7_gossip',
    'ch7_world',
    'ch7_danger',
    'ch7_win',
    'ch7_loss',
    'ch7_next',
    'ch8_open',
    'ch8_gossip',
    'ch8_world',
    'ch8_danger',
    'ch8_win',
    'ch8_loss',
    'ch8_next',
    'event_meteor',
    'event_bloom',
    'event_phage',
    'event_flare',
    'event_slide',
    'event_loose',
    'event_strangers',
    'gene_tool_a',
    'gene_tool_b',
    'gene_shield_a',
    'gene_shield_b',
    'gene_nif_a',
    'gene_nif_b',
    'gene_oxy_a',
    'gene_oxy_b',
    'gene_pump_a',
    'gene_pump_b',
    'gene_glue_a',
    'gene_glue_b',
    'gene_pal_a',
    'gene_pal_b',
    'gene_res_a',
    'gene_res_b',
    'you_1',
    'you_2',
    'you_3',
    'you_4',
    'daily',
  ].map((f) => `assets/images/${f}.webp`),
  // the moving versions come last: every picture also works as a still
  ...[
    'cast_murmur',
    'cast_twins',
    'cast_grudge',
    'cast_bot',
    'ch1_open',
    'ch1_gossip',
    'ch1_world',
    'ch1_danger',
    'ch1_win',
    'ch1_loss',
    'ch1_next',
    'cast_pip',
    'cast_ember',
    'ch2_open',
    'ch2_gossip',
    'ch2_world',
    'ch2_danger',
    'ch2_win',
    'ch2_loss',
    'ch2_next',
    'ch3_open',
    'ch3_world',
    'ch3_win',
    'cast_mo',
    'cast_gulp',
    'cast_sprig',
    'cast_six',
  ].map((f) => `assets/motion/${f}.webp`),
];
const FILES = [...CORE, ...EXTRA];
const save = (c, f, tries = 3) =>
  c.add(f).catch((err) => {
    if (tries < 2) throw err;
    return new Promise((ok) => setTimeout(ok, 1000)).then(() => save(c, f, tries - 1));
  });
self.addEventListener('install', (e) => {
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) => Promise.all(CORE.map((f) => save(c, f))))
      .then(() => self.skipWaiting()),
  );
});
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((ks) =>
        Promise.all(
          ks.filter((k) => k.startsWith('primordial-') && k !== CACHE).map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});
// The page sends this on every visit: save whatever is still missing, a few files at a time and in order,
// so the game stays quick while it fills up.
self.addEventListener('message', (e) => {
  if (e.data !== 'fill') return;
  e.waitUntil(
    caches.open(CACHE).then((c) => {
      const net = self.navigator && self.navigator.connection,
        todo = FILES.filter((f) => !(net && net.saveData && f.startsWith('assets/motion/'))),
        next = () => {
          const f = todo.shift();
          if (!f) return;
          return c
            .match(f, { ignoreVary: true })
            .then((r) => r || save(c, f).catch(() => {}))
            .then(next);
        };
      return Promise.all([next(), next(), next(), next()]);
    }),
  );
});
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then((r) => {
        if (r.ok) {
          const k = r.clone();
          e.waitUntil(caches.open(CACHE).then((c) => c.put(e.request, k)));
        }
        return r;
      })
      .catch(() =>
        caches
          .match(e.request, { ignoreSearch: true, ignoreVary: true })
          .then((r) => r || Response.error()),
      ),
  );
});
