// Sets saved theme and accent before first paint to prevent flash
(() => {
    try {
        const savedTheme = localStorage.getItem("minimalist_todo_theme_v1");
        if (savedTheme === "light" || savedTheme === "dark") {
            document.documentElement.setAttribute("data-theme", savedTheme);
        }
        const savedAccent = localStorage.getItem("minimalist_todo_accent_v1");
        if (savedAccent && /^(blue|emerald|violet|amber|rose|slate)$/.test(savedAccent)) {
            document.documentElement.setAttribute("data-accent", savedAccent);
        }
    } catch (_) {
        // Ignore storage errors
    }
})();
