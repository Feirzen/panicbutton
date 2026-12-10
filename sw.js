// Keeps the app working with no signal. Tries the network first so updates show up, but if the
// network hasn't answered within 3 seconds (weak signal) it uses the saved copy so the app never hangs.
const CACHE = "pb-v9";
const FILES = ["./", "index.html", "style.css", "app.js", "manifest.json", "icons/icon-192.png", "icons/apple-touch-icon.png"];
const NETWORK_TIMEOUT = 3000;
// Save each file on its own, so one missing file can't stop the whole install.
self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => Promise.all(FILES.map(f => c.add(f).catch(() => {})))));
  self.skipWaiting();
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))));
  self.clients.claim();
});
async function saved(req) {
  const hit = await caches.match(req, { ignoreSearch: false });
  if (hit) return hit;
  if (req.mode === "navigate") return (await caches.match("index.html")) || (await caches.match("./"));
  return undefined;
}
function handle(req) {
  // The network request keeps going after the timeout and still refreshes the saved copy when it answers.
  const net = fetch(req).then(r => {
    if (r && r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {}); }
    return r;
  });
  const slow = new Promise(res => setTimeout(async () => res(await saved(req)), NETWORK_TIMEOUT));
  const fallback = net.catch(async () => {
    const hit = await saved(req);
    if (hit) return hit;
    throw new Error("offline");
  });
  // Whichever gives a usable answer first: the network, or the saved copy after 3 seconds.
  return new Promise((resolve, reject) => {
    let done = false;
    const ok = r => { if (!done && r) { done = true; resolve(r); } };
    fallback.then(ok, e => { if (!done) { done = true; reject(e); } });
    slow.then(ok);
  });
}
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  if (new URL(e.request.url).pathname.startsWith("/_fh/")) return;   // Flag Hub calls always go to the network
  e.respondWith(handle(e.request));
});
