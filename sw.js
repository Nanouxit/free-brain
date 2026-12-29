/* Cerveau Libre — fonctionne hors ligne et démarre instantanément.
 * Stratégie : « cache d'abord » pour les fichiers de l'appli (ouverture immédiate, même sans réseau) ;
 * une nouvelle version se télécharge en arrière-plan, puis l'appli propose « Recharger ».
 * Incrémente VERSION à chaque mise à jour des fichiers. Les appels GitHub/Gemini ne passent jamais par le cache. */
const VERSION = 'cl-v15';
const FILES = ['./', 'index.html', 'styles.css', 'ui.js', 'store.js', 'github.js', 'core.js', 'places-data.js', 'planner.js', 'app.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES)).then(() => {
    // Première installation : on s'active tout de suite. Mise à jour : on attend que tu touches « Recharger ».
    if (!self.registration.active) return self.skipWaiting();
  }));
});
self.addEventListener('message', (e) => { if (e.data === 'activer') self.skipWaiting(); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  // Une ouverture de page (y compris ?ajout=… ou un partage) sert l'appli en cache
  const key = e.request.mode === 'navigate' ? './' : e.request;
  e.respondWith(
    caches.match(key, { ignoreSearch: true }).then((hit) => hit || fetch(e.request).then((res) => {
      if (res.ok && res.type === 'basic') { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(e.request, copy)); }
      return res;
    }).catch(() => caches.match('./')))
  );
});
