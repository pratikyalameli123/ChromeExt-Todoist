// Sets saved theme before first paint to prevent flash
(() => {
    try {
        const saved = localStorage.getItem("minimalist_todo_theme_v1");
        if (saved === "light" || saved === "dark") {
            document.documentElement.setAttribute("data-theme", saved);
        }
    } catch (_) {
        // Ignore storage errors
    }
})();
