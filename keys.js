/* ==========================================================================
   FILE: keys.js
   Shared Storage Key Constants (Loaded Synchronous Before First Paint & Modules)
   ========================================================================== */
(function (global) {
    global.__MINIMALIST_TODO_KEYS__ = Object.freeze({
        THEME: "minimalist_todo_theme_v1",
        ACCENT: "minimalist_todo_accent_v1",
        POMO: "minimalist_todo_pomo_v1",
        SYNC_SESSION: "minimalist_todo_sync_session_v1",
        SYNC_META: "minimalist_todo_sync_meta_v1"
    });
})(typeof globalThis !== "undefined" ? globalThis : window);
