// Service worker : un petit programme que le navigateur garde en arrière-plan.
//
// Stratégie « réseau d'abord » :
//  - on essaie TOUJOURS d'aller chercher la version la plus récente sur Internet ;
//  - on en garde une copie ;
//  - si on est hors ligne, on affiche la dernière copie gardée.
// Comme ça, tu n'auras jamais une vieille version coincée sur ton iPhone.
//
// On ne touche PAS aux requêtes vers Supabase (autre adresse) : les données
// (listes, cadeaux, cochages, messages) viennent toujours directement de la base.

const CACHE = 'liste-cadeaux-v1'

self.addEventListener('install', () => self.skipWaiting())

self.addEventListener('activate', (event) => {
  // On supprime les anciens caches si on change le nom de CACHE un jour
  event.waitUntil(
    caches.keys()
      .then((noms) => Promise.all(noms.filter((n) => n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim())
  )
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  // Seulement les lectures (GET) de NOTRE site
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return

  event.respondWith(
    fetch(req)
      .then((reponse) => {
        const copie = reponse.clone()
        caches.open(CACHE).then((cache) => cache.put(req, copie))
        return reponse
      })
      .catch(() => caches.match(req).then((r) => r || caches.match('/')))
  )
})
