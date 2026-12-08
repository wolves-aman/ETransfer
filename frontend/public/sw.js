/* ETransfer service worker: app shell cache */
const CACHE = 'etransfer-shell-v5'
const SHELL = ['./', './index.html', './boot.css', './boot.js', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png']

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE)
            .then((cache) => cache.addAll(SHELL))
            .catch(() => null)
            .then(() => self.skipWaiting())
    )
})

self.addEventListener('activate', (event) => {
    event.waitUntil((async () => {
        const keys = await caches.keys()
        await Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))
        await self.clients.claim()
    })())
})

self.addEventListener('fetch', (event) => {
    const request = event.request
    const url = new URL(request.url)

    if (request.method !== 'GET' || url.origin !== self.location.origin) {
        return
    }
    if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/ws')) {
        return
    }

    if (request.mode === 'navigate') {
        event.respondWith(networkFirst(request))
        return
    }
    event.respondWith(cacheFirst(request))
})

async function networkFirst(request) {
    try {
        const response = await fetch(request)
        const cache = await caches.open(CACHE)
        cache.put(request, response.clone()).catch(() => {})
        return response
    } catch {
        return (await caches.match(request)) || (await caches.match('./index.html'))
    }
}

async function cacheFirst(request) {
    const cached = await caches.match(request)
    if (cached) return cached
    try {
        const response = await fetch(request)
        if (response.ok) {
            const cache = await caches.open(CACHE)
            cache.put(request, response.clone()).catch(() => {})
        }
        return response
    } catch {
        return new Response('', { status: 504 })
    }
}
