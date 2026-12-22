// Offline play for the web version. Network first, so a new deploy shows up on the next visit;
// the saved copy is used when there is no connection.
const CACHE = 'primordial-v4';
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
  'js/audio.js',
  'js/content.js',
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
// The page sends this on every visit: save whatever is still missing.
self.addEventListener('message', (e) => {
  if (e.data !== 'fill') return;
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) =>
        Promise.all(
          FILES.map((f) =>
            c.match(f, { ignoreVary: true }).then((r) => r || save(c, f).catch(() => {})),
          ),
        ),
      ),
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
