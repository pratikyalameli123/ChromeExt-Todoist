/* ==========================================================================
   FILE: sw.js
   Lightweight PWA Service Worker (Web App Only — Never Registered in Extension)
   ========================================================================== */

const CACHE_NAME = "minimalist-todo-pwa-v19";
const STATIC_ASSETS = [
    "./",
    "./index.html",
    "./styles.css?v=19",
    "./keys.js",
    "./theme.js",
    "./main.js",
    "./tasks.js",
    "./calendar.js",
    "./planner.js",
    "./planner-import.js",
    "./tests.js",
    "./cmd-palette.js",
    "./settings-modal.js",
    "./storage.js",
    "./sync.js",
    "./dates.js",
    "./parser.js",
    "./app.webmanifest",
    "./icons/icon48.png",
    "./icons/icon128.png",
    "./icons/icon192.png",
    "./icons/icon512.png",
    "./fonts/plus-jakarta-sans-600.woff2",
    "./fonts/plus-jakarta-sans-700.woff2",
    "./fonts/inter-400.woff2",
    "./fonts/inter-500.woff2",
    "./fonts/inter-600.woff2",
    "./fonts/jetbrains-mono-400.woff2",
    "./fonts/jetbrains-mono-500.woff2"
];

self.addEventListener("install", (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS)).then(() => self.skipWaiting())
    );
});

self.addEventListener("activate", (event) => {
    event.waitUntil(
        caches.keys().then((keys) =>
            Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
        ).then(() => self.clients.claim())
    );
});

function isCacheFirstAsset(url) {
    if (url.origin !== self.location.origin) return false;
    const p = url.pathname;
    if (url.search && (p.endsWith(".css") || p.endsWith(".js"))) return true;
    return (
        p.includes("/fonts/")
        || p.includes("/icons/")
        || p.endsWith(".woff2")
        || p.endsWith(".png")
        || p.endsWith("app.webmanifest")
    );
}

self.addEventListener("fetch", (event) => {
    const req = event.request;
    if (req.method !== "GET") return;
    const url = new URL(req.url);
    if (url.origin !== self.location.origin) return;
    if (url.hostname.endsWith(".supabase.co")) return;

    if (isCacheFirstAsset(url)) {
        event.respondWith(
            caches.match(req).then((cached) => {
                if (cached) return cached;
                return fetch(req).then((networkResp) => {
                    if (networkResp && networkResp.ok) {
                        const copy = networkResp.clone();
                        caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
                    }
                    return networkResp;
                });
            })
        );
        return;
    }

    event.respondWith(
        caches.match(req).then((cached) => {
            const fetchPromise = fetch(req)
                .then((networkResp) => {
                    if (networkResp && networkResp.ok) {
                        const copy = networkResp.clone();
                        caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
                    }
                    return networkResp;
                })
                .catch(() => cached);
            return cached || fetchPromise;
        })
    );
});
