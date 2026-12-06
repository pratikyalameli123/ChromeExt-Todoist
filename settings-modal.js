/* ==========================================================================
   FILE: settings-modal.js
   Lazy-Loaded Preferences Modal
   ========================================================================== */

export function createSettingsModalModule(ctx) {
    const { state, dom } = ctx;

    function syncControls() {
        const s = state.data.settings || {};
        const accent = s.accent || "blue";
        if (dom.settingAccentGroup) {
            for (const btn of dom.settingAccentGroup.querySelectorAll(".accent-swatch")) {
                btn.classList.toggle("is-active", btn.dataset.accent === accent);
            }
        }
        if (dom.settingWeekStart) dom.settingWeekStart.value = String(s.weekStart === 1 ? 1 : 0);
        if (dom.settingClockFormat) dom.settingClockFormat.value = s.clock24h ? "24" : "12";
        if (dom.settingDefaultPriority) dom.settingDefaultPriority.value = s.defaultPriority || "medium";
        if (dom.settingPomoWork) dom.settingPomoWork.value = String(s.pomoWorkMinutes || 25);
        if (dom.settingPomoBreak) dom.settingPomoBreak.value = String(s.pomoBreakMinutes || 5);
    }

    function openSettingsModal() {
        if (!dom.settingsBackdrop) return;
        ctx.applySettings();
        syncControls();
        dom.settingsBackdrop.hidden = false;
    }

    function closeSettingsModal() {
        if (dom.settingsBackdrop) dom.settingsBackdrop.hidden = true;
    }

    function bindSettingsModalEvents() {
        if (dom.settingsBackdrop) {
            dom.settingsBackdrop.addEventListener("click", (e) => {
                if (e.target === dom.settingsBackdrop) closeSettingsModal();
            });
        }
        if (dom.settingsCloseBtn) {
            dom.settingsCloseBtn.addEventListener("click", closeSettingsModal);
        }
        if (dom.settingAccentGroup) {
            dom.settingAccentGroup.addEventListener("click", (e) => {
                const swatch = e.target.closest(".accent-swatch");
                if (!swatch || !swatch.dataset.accent) return;
                state.data.settings.accent = swatch.dataset.accent;
                ctx.applySettings();
                syncControls();
                ctx.scheduleSave();
            });
        }
        if (dom.settingWeekStart) {
            dom.settingWeekStart.addEventListener("change", () => {
                state.data.settings.weekStart = dom.settingWeekStart.value === "1" ? 1 : 0;
                ctx.scheduleSave();
                ctx.renderCalendar();
            });
        }
        if (dom.settingClockFormat) {
            dom.settingClockFormat.addEventListener("change", () => {
                state.data.settings.clock24h = dom.settingClockFormat.value === "24";
                ctx.scheduleSave();
                ctx.renderTaskList();
            });
        }
        if (dom.settingDefaultPriority) {
            dom.settingDefaultPriority.addEventListener("change", () => {
                state.data.settings.defaultPriority = dom.settingDefaultPriority.value;
                ctx.scheduleSave();
            });
        }
        if (dom.settingPomoWork) {
            dom.settingPomoWork.addEventListener("change", () => {
                const val = Math.max(1, Math.min(120, Math.floor(Number(dom.settingPomoWork.value) || 25)));
                dom.settingPomoWork.value = String(val);
                state.data.settings.pomoWorkMinutes = val;
                ctx.scheduleSave();
            });
        }
        if (dom.settingPomoBreak) {
            dom.settingPomoBreak.addEventListener("change", () => {
                const val = Math.max(1, Math.min(60, Math.floor(Number(dom.settingPomoBreak.value) || 5)));
                dom.settingPomoBreak.value = String(val);
                state.data.settings.pomoBreakMinutes = val;
                ctx.scheduleSave();
            });
        }
    }

    return {
        syncControls,
        openSettingsModal,
        closeSettingsModal,
        bindSettingsModalEvents
    };
}
