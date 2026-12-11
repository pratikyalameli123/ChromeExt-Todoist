// Sets saved theme, accent, and web/extension mode before first paint to prevent flash
(() => {
    try {
        const root = document.documentElement;
        const isExtension =
            (typeof location !== "undefined" && /^(chrome|edge|moz|safari-web)-extension:$/.test(location.protocol)) ||
            (typeof chrome !== "undefined" && Boolean(chrome.runtime && chrome.runtime.id));
        root.setAttribute("data-app-mode", isExtension ? "extension" : "web");

        if (!isExtension) {
            const favicon = document.getElementById("app-favicon");
            if (favicon) {
                favicon.type = "image/svg+xml";
                favicon.href = "icons/web-icon.svg";
            }
            const touchIcon = document.getElementById("app-touch-icon");
            if (touchIcon) {
                touchIcon.href = "icons/web-icon-192.png";
            }

            const prefersReducedMotion =
                typeof window.matchMedia === "function" &&
                window.matchMedia("(prefers-reduced-motion: reduce)").matches;
            if (!prefersReducedMotion) {
                root.setAttribute("data-web-opening", "active");
                setTimeout(() => {
                    if (root.getAttribute("data-web-opening") === "active") {
                        root.setAttribute("data-web-opening", "done");
                    }
                }, 2600);
            }
        }

        const keys = globalThis.__MINIMALIST_TODO_KEYS__ || {};
        const themeKey = keys.THEME || "minimalist_todo_theme_v1";
        const accentKey = keys.ACCENT || "minimalist_todo_accent_v1";

        const savedTheme = localStorage.getItem(themeKey);
        if (savedTheme === "light" || savedTheme === "dark") {
            root.setAttribute("data-theme", savedTheme);
        } else {
            root.setAttribute("data-theme", "dark");
        }
        const savedAccent = localStorage.getItem(accentKey);
        if (savedAccent && /^(blue|emerald|violet|amber|rose|slate)$/.test(savedAccent)) {
            root.setAttribute("data-accent", savedAccent);
        } else {
            root.setAttribute("data-accent", "rose");
        }
    } catch (_) {
        // Ignore storage errors
    }
})();
