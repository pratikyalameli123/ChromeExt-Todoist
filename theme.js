// Sets saved theme and accent before first paint to prevent flash
(() => {
    try {
        const keys = globalThis.__MINIMALIST_TODO_KEYS__ || {};
        const themeKey = keys.THEME || "minimalist_todo_theme_v1";
        const accentKey = keys.ACCENT || "minimalist_todo_accent_v1";

        const savedTheme = localStorage.getItem(themeKey);
        if (savedTheme === "light" || savedTheme === "dark") {
            document.documentElement.setAttribute("data-theme", savedTheme);
        } else {
            document.documentElement.setAttribute("data-theme", "dark");
        }
        const savedAccent = localStorage.getItem(accentKey);
        if (savedAccent && /^(blue|emerald|violet|amber|rose|slate)$/.test(savedAccent)) {
            document.documentElement.setAttribute("data-accent", savedAccent);
        } else {
            document.documentElement.setAttribute("data-accent", "rose");
        }
    } catch (_) {
        // Ignore storage errors
    }
})();
