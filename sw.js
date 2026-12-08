/* ==========================================================================
   FILE: sw.js
   Lightweight PWA Service Worker (Web App Only — Never Registered in Extension)
   ========================================================================== */

const CACHE_NAME = "minimalist-todo-pwa-v25";
const STATIC_ASSETS = [
    "./",
    "./index.html",
    "./styles.css?v=25",
    "./keys.js",
    "./theme.js",
    "./main.js",
    "./tasks.js",
    "./calendar.js",
    "./planner.js",
    "./planner-import.js",
    "./tests.js",
    "./tests-import.js",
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
        caches.open(CACHE_NAME).then(async (cache) => {
            await Promise.all(
                STATIC_ASSETS.map(async (asset) => {
                    const resp = await fetch(new Request(asset, { cache: "no-cache" }));
                    if (!resp.ok) {
                        throw new Error(`Failed to precache ${asset}: ${resp.status}`);
                    }
                    await cache.put(asset, resp);
                })
            );
        }).then(() => self.skipWaiting())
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

    if (req.mode === "navigate") {
        event.respondWith(
            fetch(req)
                .then((networkResp) => {
                    if (networkResp && networkResp.ok) {
                        const copy = networkResp.clone();
                        caches.open(CACHE_NAME).then((cache) => cache.put("./index.html", copy)).catch(() => {});
                    }
                    return networkResp;
                })
                .catch(async () => {
                    return (
                        (await caches.match(req))
                        || (await caches.match("./index.html"))
                        || (await caches.match("./"))
                        || new Response("Offline", { status: 503, statusText: "Offline" })
                    );
                })
        );
        return;
    }

    if (isCacheFirstAsset(url)) {
        event.respondWith(
            caches.match(req).then(async (cached) => {
                if (cached) return cached;
                try {
                    const networkResp = await fetch(req);
                    if (networkResp && networkResp.ok) {
                        const copy = networkResp.clone();
                        caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
                        return networkResp;
                    }
                    const fallback = await caches.match(req, { ignoreSearch: true });
                    return fallback || networkResp;
                } catch (_) {
                    const fallback = await caches.match(req, { ignoreSearch: true });
                    return fallback || new Response("", { status: 504, statusText: "Offline" });
                }
            })
        );
        return;
    }

    event.respondWith(
        caches.match(req).then(async (cached) => {
            const matchFallback = cached || (await caches.match(req, { ignoreSearch: true }));
            const fetchPromise = fetch(req)
                .then((networkResp) => {
                    if (networkResp && networkResp.ok) {
                        const copy = networkResp.clone();
                        caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
                    }
                    return networkResp;
                })
                .catch(() => matchFallback || new Response("", { status: 504, statusText: "Offline" }));
            return matchFallback || fetchPromise;
        })
    );
});
