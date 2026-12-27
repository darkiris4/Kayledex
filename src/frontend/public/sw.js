// Keeps the app shell (the page, its script and its styles) so that the app opens at
// once. Records are never kept: nothing under /api is read from or written to a cache,
// and nothing is queued to be sent later.

const CACHE = "kayledex-shell-v1"
const SHELL = "/"
const ICONS = ["/manifest.webmanifest", "/favicon.png", "/logo.png", "/icon-192.png"]
// Answered by the server, never by the app shell.
const SERVER_PATHS = ["/api/", "/docs", "/redoc", "/openapi.json"]

function assetsOf(html) {
  return [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((match) => match[1])
}

// A page worth keeping is the app's own, not a proxy's sign-in page or an error.
function isShell(response) {
  return (
    response.ok &&
    !response.redirected &&
    (response.headers.get("content-type") ?? "").startsWith("text/html")
  )
}

// Stores the page and forgets the scripts and styles of earlier releases.
async function keepShell(response) {
  const cache = await caches.open(CACHE)
  const assets = assetsOf(await response.clone().text())
  await cache.put(SHELL, response)
  if (!assets.length) return
  await cache.addAll(assets)
  for (const request of await cache.keys()) {
    const { pathname } = new URL(request.url)
    if (/^\/assets\/.*\.(js|css)$/.test(pathname) && !assets.includes(pathname)) {
      await cache.delete(request)
    }
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const page = await fetch(SHELL, { cache: "reload" })
      if (isShell(page)) await keepShell(page)
      const cache = await caches.open(CACHE)
      await Promise.allSettled(ICONS.map((path) => cache.add(path)))
      await self.skipWaiting()
    })(),
  )
})

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name.startsWith("kayledex-") && name !== CACHE) await caches.delete(name)
      }
      await self.clients.claim()
    })(),
  )
})

// The page is asked for from the server first, so that a new release shows at once; the
// kept copy is for when the server cannot be reached.
async function page(event) {
  try {
    const response = await fetch(event.request)
    if (isShell(response)) event.waitUntil(keepShell(response.clone()))
    return response
  } catch (error) {
    const kept = await caches.match(SHELL)
    if (kept) return kept
    throw error
  }
}

// Built files carry a hash of their contents in their names, so a kept one is current.
async function asset(event) {
  const kept = await caches.match(event.request)
  if (kept) return kept
  const response = await fetch(event.request)
  if (response.ok) {
    const cache = await caches.open(CACHE)
    event.waitUntil(cache.put(event.request, response.clone()))
  }
  return response
}

self.addEventListener("fetch", (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method !== "GET" || url.origin !== self.location.origin) return
  if (SERVER_PATHS.some((path) => url.pathname.startsWith(path))) return
  if (url.pathname.startsWith("/assets/")) event.respondWith(asset(event))
  // Only the app's screens, not a file opened on its own.
  else if (request.mode === "navigate" && !/\.[a-z0-9]+$/i.test(url.pathname)) {
    event.respondWith(page(event))
  } else if (ICONS.includes(url.pathname)) {
    event.respondWith(fetch(request).catch(async () => (await caches.match(request)) ?? Response.error()))
  }
})
