/*
 * Offline strategy
 *
 * These projects are websites first. Offline support is an
 * optional convenience, especially for returning PWA users.
 * Full offline availability after the first visit is generally
 * not a goal.
 *
 * Precaching makes sense primarily when normal browsing is
 * unlikely to cover a complete set of resources that users
 * may reasonably expect to be available offline.
 *
 * Users should not have to deliberately visit every variation,
 * select every option, or encounter every possible outcome
 * just to make those resources available offline.
 *
 * The benefits of precaching should outweigh the additional
 * download size and maintenance cost, taking expected reuse
 * into account.
 *
 * Where possible, asset lists should be derived from existing
 * project data to avoid maintaining duplicate inventories.
 *
 * API data that requires caching belongs in a separate,
 * application-managed cache with its own refresh and
 * invalidation logic, independent of the service worker cache.
 */

const CACHE_NAME = "--SPA-cache-v1";

// A Map that tracks network requests during the session
const sessionCacheMap = new Map();

// Install event: Skip waiting to activate the service worker immediately
self.addEventListener("install", () => {
    self.skipWaiting();
});

// Fetch event: Handle network-first on the first request, then cache-only for the rest of the session
self.addEventListener("fetch", event => {
    // Handle only GET requests
    if (event.request.method === "GET") {
        const sessionFlag = event.request.url;
        const requestUrl = new URL(event.request.url);
        // Static pages in this scope read query parameters only on the client.
        const isStaticHtmlNavigation = event.request.mode === "navigate" &&
            requestUrl.href.startsWith(self.registration.scope) &&
            (requestUrl.pathname.endsWith("/") || /\.html?$/i.test(requestUrl.pathname));
        const cacheKey = isStaticHtmlNavigation ? requestUrl.origin + requestUrl.pathname : event.request;
        const matchCached = () => isStaticHtmlNavigation
            ? caches.open(CACHE_NAME).then(cache => cache.match(cacheKey))
            : caches.match(event.request);

        // Check if we've already fetched this file from the network in this session
        if (sessionCacheMap.has(sessionFlag)) {
            // Already fetched in this session – use cache only
            console.log(`Serving from cache: ${event.request.url}`);
            event.respondWith(
                matchCached().then(cachedResponse => 
                    cachedResponse || fetch(event.request)  // If not in cache, fallback to network
                )
            );
        } else {
            // First fetch: Use network-before-cache strategy
            event.respondWith(
                fetch(event.request).then(networkResponse => {
                    console.log(`Fetched from network: ${event.request.url}`);
                    // Cache the response and set the session flag
                    return caches.open(CACHE_NAME).then(cache => {
                        if (!isStaticHtmlNavigation || networkResponse.ok) {
                            cache.put(cacheKey, networkResponse.clone());
                        }
                        sessionCacheMap.set(sessionFlag, true);  // Mark session entry
                        return networkResponse;  // Return the network response
                    });
                }).catch(() => {
                    console.log(`Network failed, serving from cache (if available): ${event.request.url}`);
                    // If network fails, use the cache
                    return matchCached();
                })
            );
        }
    } else {
        // For non-GET requests, fetch directly from the network
        event.respondWith(fetch(event.request));
    }
});

// Activate event to clear old caches
self.addEventListener("activate", event => {
    const cacheWhitelist = [CACHE_NAME];  // Keep only the current cache
    event.waitUntil(
        caches.keys().then(cacheNames => Promise.all(
            cacheNames.map(cacheName => {
                if (!cacheWhitelist.includes(cacheName)) {
                    console.log(`Deleting old cache: ${cacheName}`);
                    return caches.delete(cacheName);
                }
            })
        ))
    );
    self.clients.claim();
});