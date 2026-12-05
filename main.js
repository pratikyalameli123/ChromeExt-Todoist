/* ==========================================================================
   FILE: main.js
   Application Controller, State, Theme Sync, Extension Hooks & Boot
   ========================================================================== */

import { Storage } from "./storage.js";
import { createSyncModule } from "./sync.js";
import { toDateKey, fromDateKey, getTodayKey, addDays, formatFullDate, formatShortDate, escapeHtml } from "./dates.js";
import { resolveDateToken, parseQuickAdd } from "./parser.js";
import { createTasksModule, buildMarkdownExport } from "./tasks.js";
import { createCalendarModule } from "./calendar.js";
import { createPlannerModule } from "./planner.js";

const THEME_KEY = "minimalist_todo_theme_v1";
const ACCENT_KEY = "minimalist_todo_accent_v1";

const initialToday = getTodayKey();
const initialDateObj = fromDateKey(initialToday);

const state = {
    data: { version: 1, tasks: {}, plans: [], templates: [], settings: {} },
    plans: [],
    templates: [],
    activeView: "tasks",
    activePlanId: null,
    selectedDate: initialToday,
    calView: "month",
    viewYear: initialDateObj.getFullYear(),
    viewMonth: initialDateObj.getMonth(),
    filter: "all",
    activeTag: "",
    searchQuery: "",
    searchFilters: { tag: "", priority: "", from: "", to: "" },
    editingTaskId: null,
    editingTaskDate: null,
    expandedSubtasks: new Set(),
    draggedTaskId: null,
    draggedTaskDate: null,
    undoPayload: null,
    saveTimer: null,
    toastTimer: null,
    searchTimer: null,
    lastTodayKey: initialToday,
    lastGreetingStr: ""
};

const dom = {
    greetingText: document.getElementById("greeting-text"),
    todayFullDate: document.getElementById("today-full-date"),
    navbarTabs: document.getElementById("navbar-tabs"),
    navPlansBadge: document.getElementById("nav-plans-badge"),
    tasksView: document.getElementById("tasks-view"),
    plannerView: document.getElementById("planner-view"),
    newPlanBtn: document.getElementById("new-plan-btn"),
    importPlanBtn: document.getElementById("import-plan-btn"),
    plansList: document.getElementById("plans-list"),
    templatesSection: document.getElementById("templates-section"),
    planEditorContainer: document.getElementById("plan-editor-container"),
    importPlanModalBackdrop: document.getElementById("import-plan-modal-backdrop"),
    importPlanDialog: document.getElementById("import-plan-dialog"),
    importPlanCloseBtn: document.getElementById("import-plan-close-btn"),
    importPlanStepsPanel: document.getElementById("import-plan-steps-panel"),
    importPlanCopyPromptBtn: document.getElementById("import-plan-copy-prompt-btn"),
    importPlanPromptPreview: document.getElementById("import-plan-prompt-preview"),
    importPlanFileName: document.getElementById("import-plan-file-name"),
    importPlanUploadBtn: document.getElementById("import-plan-upload-btn"),
    importPlanFileInput: document.getElementById("import-plan-file-input"),
    importPlanJsonInput: document.getElementById("import-plan-json-input"),
    importPlanError: document.getElementById("import-plan-error"),
    importPlanCancelStepBtn: document.getElementById("import-plan-cancel-step-btn"),
    importPlanSubmitBtn: document.getElementById("import-plan-submit-btn"),
    importPlanPreviewPanel: document.getElementById("import-plan-preview-panel"),
    importPlanSummary: document.getElementById("import-plan-summary"),
    importPlanWarning: document.getElementById("import-plan-warning"),
    importPlanPreviewList: document.getElementById("import-plan-preview-list"),
    importPlanBackBtn: document.getElementById("import-plan-back-btn"),
    importPlanCancelBtn: document.getElementById("import-plan-cancel-btn"),
    importPlanConfirmBtn: document.getElementById("import-plan-confirm-btn"),
    searchInput: document.getElementById("search-input"),
    searchClear: document.getElementById("search-clear"),
    saveTabBtn: document.getElementById("save-tab-btn"),
    exportBtn: document.getElementById("export-btn"),
    exportMdBtn: document.getElementById("export-md-btn"),
    importBtn: document.getElementById("import-btn"),
    importFileInput: document.getElementById("import-file-input"),
    themeToggle: document.getElementById("theme-toggle"),
    themeIconSun: document.getElementById("theme-icon-sun"),
    themeIconMoon: document.getElementById("theme-icon-moon"),
    settingsBtn: document.getElementById("settings-btn"),

    selectedDateSubtitle: document.getElementById("selected-date-subtitle"),
    selectedDateHeading: document.getElementById("selected-date-heading"),
    overdueBanner: document.getElementById("overdue-banner"),
    overdueBannerText: document.getElementById("overdue-banner-text"),
    overdueViewBtn: document.getElementById("overdue-view-btn"),
    overdueMoveBtn: document.getElementById("overdue-move-btn"),
    onboardingHint: document.getElementById("onboarding-hint"),
    onboardingDismissBtn: document.getElementById("onboarding-dismiss-btn"),
    pomoBar: document.getElementById("pomo-bar"),
    pomoPhase: document.getElementById("pomo-phase"),
    pomoTaskTitle: document.getElementById("pomo-task-title"),
    pomoDisplay: document.getElementById("pomo-display"),
    pomoToggleBtn: document.getElementById("pomo-toggle-btn"),
    pomoSkipBtn: document.getElementById("pomo-skip-btn"),
    pomoStopBtn: document.getElementById("pomo-stop-btn"),
    moveUnfinishedBtn: document.getElementById("move-unfinished-btn"),
    moveUnfinishedLabel: document.getElementById("move-unfinished-label"),

    progressSection: document.getElementById("progress-section"),
    progressFill: document.getElementById("progress-fill"),
    progressLabel: document.getElementById("progress-label"),

    filterGroup: document.getElementById("filter-group"),
    tagFilterBar: document.getElementById("tag-filter-bar"),
    searchFiltersBar: document.getElementById("search-filters-bar"),
    searchFilterTag: document.getElementById("search-filter-tag"),
    searchFilterPriority: document.getElementById("search-filter-priority"),
    searchFilterStatus: document.getElementById("search-filter-status"),
    searchFilterFrom: document.getElementById("search-filter-from"),
    searchFilterTo: document.getElementById("search-filter-to"),
    searchFilterReset: document.getElementById("search-filter-reset"),
    countAll: document.getElementById("count-all"),
    countActive: document.getElementById("count-active"),
    countCompleted: document.getElementById("count-completed"),
    taskSortSelect: document.getElementById("task-sort-select"),
    clearCompletedBtn: document.getElementById("clear-completed-btn"),
    openComposerBtn: document.getElementById("open-composer-btn"),

    composerForm: document.getElementById("composer-form"),
    composerTitle: document.getElementById("composer-title"),
    quickParsePreview: document.getElementById("quick-parse-preview"),
    composerNotes: document.getElementById("composer-notes"),
    composerFromDate: document.getElementById("composer-from-date"),
    composerToDate: document.getElementById("composer-to-date"),
    composerPriority: document.getElementById("composer-priority"),
    composerTime: document.getElementById("composer-time"),
    composerRepeat: document.getElementById("composer-repeat"),
    composerRepeatDays: document.getElementById("composer-repeat-days"),
    composerTags: document.getElementById("composer-tags"),
    toggleNotesBtn: document.getElementById("toggle-notes-btn"),
    cancelComposerBtn: document.getElementById("cancel-composer-btn"),

    taskList: document.getElementById("task-list"),
    emptyState: document.getElementById("empty-state"),
    dailyNotesBox: document.getElementById("daily-notes-box"),
    dailyNotesInput: document.getElementById("daily-notes-input"),
    dailyNotesStatus: document.getElementById("daily-notes-status"),

    calMonthLabel: document.getElementById("cal-month-label"),
    calViewToggle: document.getElementById("cal-view-toggle"),
    calWeekdays: document.getElementById("cal-weekdays"),
    calTodayBtn: document.getElementById("cal-today-btn"),
    calPrevBtn: document.getElementById("cal-prev-btn"),
    calNextBtn: document.getElementById("cal-next-btn"),
    calGrid: document.getElementById("cal-grid"),
    calStreakPill: document.getElementById("cal-streak-pill"),
    calMonthSummary: document.getElementById("cal-month-summary"),
    statWeekDone: document.getElementById("stat-week-done"),
    statWeekRate: document.getElementById("stat-week-rate"),
    statBestStreak: document.getElementById("stat-best-streak"),

    toast: document.getElementById("toast"),
    toastMessage: document.getElementById("toast-message"),
    toastUndoBtn: document.getElementById("toast-undo-btn"),
    cmdPaletteBackdrop: document.getElementById("cmd-palette-backdrop"),
    cmdPaletteInput: document.getElementById("cmd-palette-input"),
    cmdPaletteList: document.getElementById("cmd-palette-list"),
    shortcutsBackdrop: document.getElementById("shortcuts-modal-backdrop"),
    shortcutsCloseBtn: document.getElementById("shortcuts-close-btn"),
    settingsBackdrop: document.getElementById("settings-modal-backdrop"),
    settingsCloseBtn: document.getElementById("settings-close-btn"),
    settingAccentGroup: document.getElementById("setting-accent-group"),
    settingWeekStart: document.getElementById("setting-week-start"),
    settingClockFormat: document.getElementById("setting-clock-format"),
    settingDefaultPriority: document.getElementById("setting-default-priority"),
    settingPomoWork: document.getElementById("setting-pomo-work"),
    settingPomoBreak: document.getElementById("setting-pomo-break"),
    quickLinksList: document.getElementById("quick-links-list"),
    quickLinksAddBtn: document.getElementById("quick-links-add-btn"),
    quickLinksEditBtn: document.getElementById("quick-links-edit-btn"),
    quickLinkForm: document.getElementById("quick-link-form"),
    quickLinkLabel: document.getElementById("quick-link-label"),
    quickLinkUrl: document.getElementById("quick-link-url"),
    quickLinkCancelBtn: document.getElementById("quick-link-cancel-btn"),
    copyDateBackdrop: document.getElementById("copy-date-modal-backdrop"),
    copyDateCloseBtn: document.getElementById("copy-date-close-btn"),
    copyDateForm: document.getElementById("copy-date-form"),
    copyDateTaskLabel: document.getElementById("copy-date-task-label"),
    copyDateInput: document.getElementById("copy-date-input"),
    syncOpenBtn: document.getElementById("sync-open-btn"),
    syncTriggerLabel: document.getElementById("sync-trigger-label"),
    syncBackdrop: document.getElementById("sync-modal-backdrop"),
    syncCloseBtn: document.getElementById("sync-close-btn"),
    syncBadge: document.getElementById("sync-badge"),
    syncSignedOutPanel: document.getElementById("sync-signed-out-panel"),
    syncForm: document.getElementById("sync-form"),
    syncEmailInput: document.getElementById("sync-email-input"),
    syncPasswordInput: document.getElementById("sync-password-input"),
    syncSignInBtn: document.getElementById("sync-signin-btn"),
    syncError: document.getElementById("sync-error"),
    syncSignedInPanel: document.getElementById("sync-signed-in-panel"),
    syncAccountEmail: document.getElementById("sync-account-email"),
    syncStatusText: document.getElementById("sync-status-text"),
    syncNowBtn: document.getElementById("sync-now-btn"),
    syncSignOutBtn: document.getElementById("sync-signout-btn")
};

/* -------------------- Shared Module Context -------------------- */

const ctx = {
    state,
    dom,
    scheduleSave,
    flushSaveNow,
    showToast,
    dismissToast,
    selectDate,
    switchView,
    getTasksForDate: (...args) => tasksMod.getTasksForDate(...args),
    getDaySummary: (...args) => tasksMod.getDaySummary(...args),
    setTasksForDate: (...args) => tasksMod.setTasksForDate(...args),
    createTask: (...args) => tasksMod.createTask(...args),
    moveTaskToDate: (...args) => tasksMod.moveTaskToDate(...args),
    getStreaks: (...args) => tasksMod.getStreaks(...args),
    calculateCompletionStreak: (...args) => tasksMod.calculateCompletionStreak(...args),
    calculateBestStreak: (...args) => tasksMod.calculateBestStreak(...args),
    updateCalendarDayIndicator: (...args) => calendarMod.updateCalendarDayIndicator(...args),
    renderCalendar: (...args) => calendarMod.renderCalendar(...args),
    startPomodoro: (...args) => startPomodoro(...args)
};

const tasksMod = createTasksModule(ctx);
const calendarMod = createCalendarModule(ctx);
const plannerMod = createPlannerModule(ctx);

function renderSyncStatus(status) {
    if (dom.syncOpenBtn && dom.syncTriggerLabel) {
        dom.syncTriggerLabel.textContent = status.signedIn ? "Synced" : "Local";
        dom.syncOpenBtn.classList.toggle("is-synced", Boolean(status.signedIn));
        dom.syncOpenBtn.title = status.signedIn
            ? `Synced (${status.email || "account"})`
            : "Local — click to sign in for cloud sync";
    }
    if (!dom.syncBadge || !dom.syncSignedOutPanel || !dom.syncSignedInPanel) return;
    if (status.signedIn) {
        dom.syncBadge.textContent = "Synced";
        dom.syncBadge.classList.add("is-connected");
        dom.syncSignedOutPanel.hidden = true;
        dom.syncSignedInPanel.hidden = false;
        if (dom.syncAccountEmail) dom.syncAccountEmail.textContent = status.email || "Signed in";
        if (dom.syncStatusText) {
            dom.syncStatusText.textContent = status.message || (status.lastSyncedAt ? "Connected" : "");
        }
    } else {
        dom.syncBadge.textContent = "Local";
        dom.syncBadge.classList.remove("is-connected");
        dom.syncSignedOutPanel.hidden = false;
        dom.syncSignedInPanel.hidden = true;
        if (status.message && dom.syncError) {
            dom.syncError.textContent = status.message;
            dom.syncError.hidden = false;
        }
    }
}

async function applySyncedDataset(remoteData) {
    clearTimeout(state.saveTimer);
    state.saveTimer = null;
    const fresh = await Storage.importData(remoteData);
    applyLoadedDatasetToState(fresh);
}

const syncMod = createSyncModule({
    getLocalData: () => state.data,
    applyRemoteData: applySyncedDataset,
    onStatusChange: renderSyncStatus
});

/* -------------------- Chrome / Brave Extension Ready-Hooks -------------------- */

const ExtensionBridge = {
    isExtensionContext() {
        return typeof chrome !== "undefined" && Boolean(chrome.runtime && chrome.runtime.id);
    },

    updateBadge() {
        if (!this.isExtensionContext()) return;
        try {
            if (typeof chrome.action === "undefined" || typeof chrome.action.setBadgeText !== "function") return;
            const todayTasks = tasksMod.getTasksForDate(getTodayKey());
            const activeCount = todayTasks.filter((t) => !t.done).length;
            const text = activeCount > 0 ? String(activeCount) : "";
            if (typeof chrome.action.setBadgeBackgroundColor === "function") {
                chrome.action.setBadgeBackgroundColor({ color: "#2563eb" });
            }
            chrome.action.setBadgeText({ text });
        } catch (_) {
            // Safe no-op outside extension permissions
        }
    },

    initSaveTabAction() {
        if (!this.isExtensionContext()) return;
        if (typeof chrome.tabs === "undefined" || typeof chrome.tabs.query !== "function") return;
        dom.saveTabBtn.hidden = false;
        dom.saveTabBtn.addEventListener("click", () => {
            try {
                chrome.tabs.query({ currentWindow: true }, (tabs) => {
                    if (chrome.runtime && chrome.runtime.lastError) {
                        showToast("Unable to access browser tab.");
                        return;
                    }
                    const list = Array.isArray(tabs) ? tabs : [];
                    const isInternalUrl = (u) => {
                        if (!u || typeof u !== "string") return false;
                        return (
                            u.startsWith("chrome://") ||
                            u.startsWith("brave://") ||
                            u.startsWith("edge://") ||
                            u.startsWith("about:") ||
                            u.startsWith("chrome-extension://")
                        );
                    };

                    const candidates = list.filter((t) => {
                        if (!t) return false;
                        if (t.url && isInternalUrl(t.url)) return false;
                        if (!t.url && t.active) return false;
                        return Boolean(t.title || t.url);
                    });

                    // Prefer active webpage tab; otherwise most recently accessed webpage tab in window
                    candidates.sort((a, b) => {
                        if (Boolean(b.active) !== Boolean(a.active)) return b.active ? 1 : -1;
                        return (Number(b.lastAccessed) || 0) - (Number(a.lastAccessed) || 0);
                    });

                    const targetTab = candidates[0] || null;
                    if (!targetTab) {
                        showToast("No open webpage tab found to save.");
                        return;
                    }
                    const rawUrl = typeof targetTab.url === "string" ? targetTab.url : "";
                    const rawTitle = typeof targetTab.title === "string" ? targetTab.title.trim() : "";
                    const title = rawTitle || rawUrl;
                    if (!title) {
                        showToast("No open webpage tab found to save.");
                        return;
                    }

                    const todayKey = getTodayKey();
                    const created = tasksMod.createTask(todayKey, {
                        title,
                        priority: (state.data.settings && state.data.settings.defaultPriority) || "medium",
                        repeat: { type: "none", days: [] },
                        notes: rawUrl
                    });

                    if (created) {
                        selectDate(todayKey);
                        switchView("tasks");
                        showToast(`Saved tab "${title.slice(0, 42)}" to Today.`);
                    }
                });
            } catch (_) {
                showToast("Unable to access browser tab.");
            }
        });
    }
};

/* -------------------- Persistence (Debounced 300ms) -------------------- */

function syncPlansIntoDataset() {
    state.data.plans = Array.isArray(state.plans) ? state.plans : [];
    state.data.templates = Array.isArray(state.templates) ? state.templates : [];
    ExtensionBridge.updateBadge();
}

function scheduleSave() {
    syncPlansIntoDataset();
    clearTimeout(state.saveTimer);
    state.saveTimer = setTimeout(async () => {
        state.saveTimer = null;
        await Storage.save(state.data);
        syncMod.markLocalDirty();
    }, 300);
}

async function flushSaveNow() {
    syncPlansIntoDataset();
    clearTimeout(state.saveTimer);
    state.saveTimer = null;
    const ok = await Storage.save(state.data);
    if (ok) syncMod.markLocalDirty();
    return ok;
}

/* -------------------- Theme Management -------------------- */

function getEffectiveTheme() {
    const attr = document.documentElement.getAttribute("data-theme");
    if (attr === "light" || attr === "dark") return attr;
    return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light";
}

function applyTheme(theme) {
    if (theme === "light" || theme === "dark") {
        document.documentElement.setAttribute("data-theme", theme);
    } else {
        document.documentElement.removeAttribute("data-theme");
    }
    const effective = getEffectiveTheme();
    dom.themeIconSun.hidden = effective !== "dark";
    dom.themeIconMoon.hidden = effective === "dark";
}

function initTheme() {
    try {
        const saved = localStorage.getItem(THEME_KEY);
        applyTheme(saved === "light" || saved === "dark" ? saved : null);
    } catch (_) {
        applyTheme(null);
    }

    if (window.matchMedia) {
        const mq = window.matchMedia("(prefers-color-scheme: dark)");
        const handleChange = () => {
            if (!document.documentElement.hasAttribute("data-theme")) {
                applyTheme(null);
            }
        };
        if (typeof mq.addEventListener === "function") {
            mq.addEventListener("change", handleChange);
        }
    }
}

function toggleTheme() {
    const next = getEffectiveTheme() === "dark" ? "light" : "dark";
    applyTheme(next);
    try {
        localStorage.setItem(THEME_KEY, next);
    } catch (_) {
        // Ignore storage quota errors
    }
}

/* -------------------- Greeting & Date Header -------------------- */

function updateGreetingAndDate() {
    const now = new Date();
    const todayKey = toDateKey(now);
    const hour = now.getHours();
    const greeting =
        hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

    if (greeting !== state.lastGreetingStr) {
        dom.greetingText.textContent = greeting;
        state.lastGreetingStr = greeting;
    }

    if (todayKey !== state.lastTodayKey) {
        const wasOnOldToday = state.selectedDate === state.lastTodayKey;
        state.lastTodayKey = todayKey;
        tasksMod.rolloverUnfinishedPastTasks(todayKey);
        if (wasOnOldToday) {
            state.selectedDate = todayKey;
            state.viewYear = now.getFullYear();
            state.viewMonth = now.getMonth();
        }
        calendarMod.renderCalendar();
        tasksMod.renderTaskList();
    }

    dom.todayFullDate.textContent = formatFullDate(todayKey);
}

/* -------------------- Toast Notifications -------------------- */

function dismissToast() {
    clearTimeout(state.toastTimer);
    dom.toast.classList.remove("is-visible");
}

function showToast(message, undoCallback = null) {
    clearTimeout(state.toastTimer);
    dom.toastMessage.textContent = message;
    dom.toastUndoBtn.textContent = "Undo";

    if (typeof undoCallback === "function") {
        state.undoPayload = undoCallback;
        dom.toastUndoBtn.hidden = false;
    } else {
        state.undoPayload = null;
        dom.toastUndoBtn.hidden = true;
    }

    dom.toast.classList.add("is-visible");
    state.toastTimer = setTimeout(() => {
        dom.toast.classList.remove("is-visible");
        state.undoPayload = null;
    }, 4500);
}

/* -------------------- Pomodoro Focus Timer -------------------- */

const BASE_DOC_TITLE = document.title;
const pomo = {
    taskId: null,
    originDate: "",
    taskTitle: "",
    phase: "focus",
    remainingSec: 25 * 60,
    running: false,
    timerId: null
};

function getPomoDurations() {
    const s = state.data.settings || {};
    const work = Number.isFinite(Number(s.pomoWorkMinutes)) && Number(s.pomoWorkMinutes) >= 1 ? Number(s.pomoWorkMinutes) : 25;
    const brk = Number.isFinite(Number(s.pomoBreakMinutes)) && Number(s.pomoBreakMinutes) >= 1 ? Number(s.pomoBreakMinutes) : 5;
    return { workSec: work * 60, breakSec: brk * 60 };
}

function playPomoChime() {
    try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        const audio = new AudioCtx();
        const now = audio.currentTime;
        [523.25, 659.25].forEach((freq, i) => {
            const osc = audio.createOscillator();
            const gain = audio.createGain();
            osc.type = "sine";
            osc.frequency.value = freq;
            gain.gain.setValueAtTime(0.08, now + i * 0.14);
            gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.14 + 0.35);
            osc.connect(gain);
            gain.connect(audio.destination);
            osc.start(now + i * 0.14);
            osc.stop(now + i * 0.14 + 0.36);
        });
    } catch (_) {
        // Ignore audio restrictions
    }
}

function formatCountdown(sec) {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m < 10 ? "0" : ""}${m}:${s < 10 ? "0" : ""}${s}`;
}

function renderPomoBar() {
    if (!dom.pomoBar) return;
    if (!pomo.taskId) {
        dom.pomoBar.hidden = true;
        document.title = BASE_DOC_TITLE;
        return;
    }
    dom.pomoBar.hidden = false;
    dom.pomoPhase.textContent = pomo.phase === "focus" ? "Focus" : "Break";
    dom.pomoTaskTitle.textContent = pomo.taskTitle;
    const timeStr = formatCountdown(pomo.remainingSec);
    dom.pomoDisplay.textContent = timeStr;
    dom.pomoToggleBtn.textContent = pomo.running ? "Pause" : "Resume";
    document.title = pomo.running ? `${timeStr} · ${pomo.phase === "focus" ? "Focus" : "Break"}` : BASE_DOC_TITLE;
}

function stopPomodoro() {
    clearInterval(pomo.timerId);
    pomo.timerId = null;
    pomo.running = false;
    pomo.taskId = null;
    pomo.originDate = "";
    pomo.taskTitle = "";
    renderPomoBar();
}

function advancePomoPhase(completed) {
    const { workSec, breakSec } = getPomoDurations();
    if (pomo.phase === "focus") {
        if (completed && pomo.taskId) {
            tasksMod.incrementTaskPomo(pomo.taskId, pomo.originDate);
            playPomoChime();
            showToast(`Completed focus session on "${pomo.taskTitle}". Time for a break.`);
        }
        pomo.phase = "break";
        pomo.remainingSec = breakSec;
    } else {
        if (completed) {
            playPomoChime();
            showToast("Break finished. Ready to focus again.");
        }
        pomo.phase = "focus";
        pomo.remainingSec = workSec;
        pomo.running = false;
        clearInterval(pomo.timerId);
        pomo.timerId = null;
    }
    renderPomoBar();
}

function tickPomodoro() {
    if (!pomo.running) return;
    if (pomo.remainingSec > 1) {
        pomo.remainingSec -= 1;
        renderPomoBar();
        return;
    }
    pomo.remainingSec = 0;
    advancePomoPhase(true);
}

function startPomodoro(task, originDate) {
    const { workSec } = getPomoDurations();
    clearInterval(pomo.timerId);
    pomo.taskId = task.id;
    pomo.originDate = originDate;
    pomo.taskTitle = task.title;
    pomo.phase = "focus";
    pomo.remainingSec = workSec;
    pomo.running = true;
    pomo.timerId = setInterval(tickPomodoro, 1000);
    renderPomoBar();
}

function togglePomodoroPause() {
    if (!pomo.taskId) return;
    if (pomo.running) {
        pomo.running = false;
        clearInterval(pomo.timerId);
        pomo.timerId = null;
    } else {
        pomo.running = true;
        pomo.timerId = setInterval(tickPomodoro, 1000);
    }
    renderPomoBar();
}

/* -------------------- View & Date Navigation -------------------- */

function triggerViewEnterAnimation(el) {
    if (!el) return;
    if (typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        return;
    }
    el.classList.remove("is-view-entering");
    void el.offsetWidth;
    el.classList.add("is-view-entering");
    el.addEventListener("animationend", () => {
        el.classList.remove("is-view-entering");
    }, { once: true });
}

function switchView(viewName) {
    const nextView = viewName === "planner" ? "planner" : "tasks";
    const changed = state.activeView !== nextView;
    state.activeView = nextView;
    const isPlanner = state.activeView === "planner";

    dom.tasksView.hidden = isPlanner;
    dom.plannerView.hidden = !isPlanner;

    const tabs = dom.navbarTabs.querySelectorAll(".nav-tab");
    for (const tab of tabs) {
        const active = tab.dataset.view === state.activeView;
        tab.classList.toggle("is-active", active);
        if (active) tab.setAttribute("aria-current", "page");
        else tab.removeAttribute("aria-current");
    }

    if (isPlanner) {
        plannerMod.renderPlanner();
        if (changed) triggerViewEnterAnimation(dom.plannerView);
    } else {
        calendarMod.renderCalendar();
        tasksMod.renderTaskList();
        if (changed) triggerViewEnterAnimation(dom.tasksView);
    }
}

function selectDate(newDateKey) {
    const prevDate = state.selectedDate;
    state.selectedDate = newDateKey;
    state.editingTaskId = null;
    state.editingTaskDate = null;

    const dt = fromDateKey(newDateKey);
    const monthChanged = dt.getFullYear() !== state.viewYear || dt.getMonth() !== state.viewMonth;
    state.viewYear = dt.getFullYear();
    state.viewMonth = dt.getMonth();

    const todayKey = getTodayKey();
    if (!dom.composerForm.hidden) {
        if (newDateKey < todayKey) {
            tasksMod.closeComposer();
        } else {
            dom.composerFromDate.min = todayKey;
            dom.composerFromDate.value = newDateKey;
            dom.composerToDate.min = newDateKey;
            dom.composerToDate.value = newDateKey;
        }
    }

    if (monthChanged || state.calView === "week") {
        calendarMod.renderCalendar();
    } else {
        const prevEl = dom.calGrid.querySelector(`.cal-day[data-date="${prevDate}"]`);
        const nextEl = dom.calGrid.querySelector(`.cal-day[data-date="${newDateKey}"]`);
        if (prevEl) {
            prevEl.classList.remove("is-selected");
            prevEl.removeAttribute("aria-selected");
        }
        if (nextEl) {
            nextEl.classList.add("is-selected");
            nextEl.setAttribute("aria-selected", "true");
        }
    }

    tasksMod.renderTaskList();
}

/* -------------------- Command Palette (Ctrl/Cmd+K) -------------------- */

let cmdItems = [];
let cmdSelectedIndex = 0;

function getCommandPaletteItems(rawQuery) {
    const query = rawQuery.trim();
    const lower = query.toLowerCase();
    const todayKey = getTodayKey();
    const items = [];

    if (/^\d{4}-\d{2}-\d{2}$/.test(query)) {
        items.push({
            label: `Jump to ${formatFullDate(query)}`,
            hint: query,
            run: () => {
                switchView("tasks");
                selectDate(query);
            }
        });
    } else if (query) {
        const resolved = resolveDateToken(query, todayKey);
        if (resolved) {
            items.push({
                label: `Jump to ${formatFullDate(resolved)}`,
                hint: "Date",
                run: () => {
                    switchView("tasks");
                    selectDate(resolved);
                }
            });
        }
    }

    if (query) {
        const cleanRaw = query.replace(/^(add|new|task)\s+/i, "");
        const parsed = parseQuickAdd(cleanRaw, state.selectedDate >= todayKey ? state.selectedDate : todayKey);
        items.push({
            label: `Add task: "${parsed.title}"`,
            hint: formatShortDate(parsed.fromDate),
            run: () => {
                const entries = tasksMod.createTaskRange(parsed.fromDate, parsed.toDate, {
                    title: parsed.title,
                    priority: parsed.priority || (state.data.settings && state.data.settings.defaultPriority) || "medium",
                    time: parsed.time || "",
                    repeat: parsed.repeat || { type: "none", days: [] },
                    tags: parsed.tags || [],
                    notes: ""
                });
                for (const entry of entries) calendarMod.updateCalendarDayIndicator(entry.date);
                switchView("tasks");
                selectDate(parsed.fromDate);
                showToast(`Added "${parsed.title}".`);
            }
        });
    }

    const staticActions = [
        {
            label: "Jump to Today",
            hint: "T",
            run: () => { switchView("tasks"); selectDate(todayKey); }
        },
        {
            label: "Jump to Tomorrow",
            hint: formatShortDate(addDays(todayKey, 1)),
            run: () => { switchView("tasks"); selectDate(addDays(todayKey, 1)); }
        },
        {
            label: "New Task (open composer)",
            hint: "N",
            run: () => { switchView("tasks"); tasksMod.openComposer(); }
        },
        {
            label: "Switch to Tasks view",
            hint: "View",
            run: () => switchView("tasks")
        },
        {
            label: "Switch to Planner view",
            hint: "View",
            run: () => switchView("planner")
        },
        {
            label: `Toggle Calendar ${state.calView === "month" ? "Week" : "Month"} view`,
            hint: "Calendar",
            run: () => {
                state.calView = state.calView === "month" ? "week" : "month";
                switchView("tasks");
            }
        },
        {
            label: "Toggle Light / Dark theme",
            hint: "Theme",
            run: () => toggleTheme()
        },
        {
            label: "Keyboard shortcuts help",
            hint: "?",
            run: () => openShortcutsModal()
        },
        {
            label: "Open Settings",
            hint: "Prefs",
            run: () => openSettingsModal()
        },
        {
            label: "Export tasks as Markdown",
            hint: ".md",
            run: () => exportMarkdownBackup()
        }
    ];

    for (const act of staticActions) {
        if (!lower || act.label.toLowerCase().includes(lower) || act.hint.toLowerCase().includes(lower)) {
            items.push(act);
        }
    }
    return items;
}

function renderCommandPaletteList() {
    if (!dom.cmdPaletteList) return;
    cmdItems = getCommandPaletteItems(dom.cmdPaletteInput.value);
    if (cmdSelectedIndex >= cmdItems.length) cmdSelectedIndex = 0;

    const frag = document.createDocumentFragment();
    cmdItems.forEach((item, idx) => {
        const li = document.createElement("li");
        li.className = `cmd-palette-item${idx === cmdSelectedIndex ? " is-selected" : ""}`;
        li.dataset.cmdIndex = String(idx);
        li.setAttribute("role", "option");
        li.setAttribute("aria-selected", idx === cmdSelectedIndex ? "true" : "false");
        li.innerHTML = `<span>${escapeHtml(item.label)}</span><span class="cmd-palette-hint">${escapeHtml(item.hint)}</span>`;
        frag.appendChild(li);
    });
    dom.cmdPaletteList.replaceChildren(frag);
}

function openCommandPalette() {
    if (!dom.cmdPaletteBackdrop) return;
    dom.cmdPaletteBackdrop.hidden = false;
    dom.cmdPaletteInput.value = "";
    cmdSelectedIndex = 0;
    renderCommandPaletteList();
    dom.cmdPaletteInput.focus();
}

function closeCommandPalette() {
    if (!dom.cmdPaletteBackdrop) return;
    dom.cmdPaletteBackdrop.hidden = true;
}

function executeCommandAt(idx) {
    const item = cmdItems[idx];
    if (!item) return;
    closeCommandPalette();
    item.run();
}

function openShortcutsModal() {
    if (dom.shortcutsBackdrop) dom.shortcutsBackdrop.hidden = false;
}

function closeShortcutsModal() {
    if (dom.shortcutsBackdrop) dom.shortcutsBackdrop.hidden = true;
}

function applySettings() {
    const s = state.data.settings || {};
    const accent = s.accent || "blue";
    if (accent === "blue") {
        document.documentElement.removeAttribute("data-accent");
    } else {
        document.documentElement.setAttribute("data-accent", accent);
    }
    try {
        localStorage.setItem(ACCENT_KEY, accent);
    } catch (_) {
        // Ignore storage errors
    }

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
    if (dom.taskSortSelect) dom.taskSortSelect.value = s.sortBy || "time";
    if (dom.onboardingHint) dom.onboardingHint.hidden = Boolean(s.onboardingDismissed);
    renderQuickLinks();
}

let quickLinksEditing = false;

function normalizeLinkUrl(rawUrl) {
    let trimmed = String(rawUrl || "").trim();
    if (!trimmed) return "";
    if (!/^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(trimmed)) {
        trimmed = `https://${trimmed}`;
    }
    try {
        const parsed = new URL(trimmed);
        if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "";
        return parsed.href;
    } catch (_) {
        return "";
    }
}

function renderQuickLinks() {
    if (!dom.quickLinksList) return;
    const links = Array.isArray(state.data.settings && state.data.settings.quickLinks)
        ? state.data.settings.quickLinks
        : [];
    if (links.length === 0) quickLinksEditing = false;

    if (dom.quickLinksEditBtn) {
        dom.quickLinksEditBtn.hidden = links.length === 0;
        dom.quickLinksEditBtn.textContent = quickLinksEditing ? "Done" : "Edit";
    }

    const frag = document.createDocumentFragment();
    for (const link of links) {
        const item = document.createElement("span");
        item.className = "quick-link-item";
        item.dataset.linkId = link.id;
        item.innerHTML = `<a class="quick-link-anchor" href="${escapeHtml(link.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(link.label)}</a><button type="button" class="quick-link-del-btn" aria-label="Remove ${escapeHtml(link.label)}"${quickLinksEditing ? "" : " hidden"}>&times;</button>`;
        frag.appendChild(item);
    }
    dom.quickLinksList.replaceChildren(frag);
}

function openSettingsModal() {
    if (!dom.settingsBackdrop) return;
    applySettings();
    dom.settingsBackdrop.hidden = false;
}

function closeSettingsModal() {
    if (dom.settingsBackdrop) dom.settingsBackdrop.hidden = true;
}

function openSyncModal() {
    if (!dom.syncBackdrop) return;
    if (dom.syncError) {
        dom.syncError.textContent = "";
        dom.syncError.hidden = true;
    }
    dom.syncBackdrop.hidden = false;
    const status = syncMod.getStatus();
    if (!status.signedIn && dom.syncEmailInput) {
        dom.syncEmailInput.focus();
    }
}

function closeSyncModal() {
    if (dom.syncBackdrop) dom.syncBackdrop.hidden = true;
}

function downloadTextFile(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
}

async function exportJsonBackup() {
    if (!state.data.settings) state.data.settings = {};
    state.data.settings.lastBackupDate = getTodayKey();
    syncPlansIntoDataset();
    scheduleSave();
    const jsonStr = await Storage.exportData(state.data);
    downloadTextFile(`tasks-backup-${getTodayKey()}.json`, jsonStr, "application/json");
    showToast("Exported tasks as JSON.");
}

function exportMarkdownBackup() {
    const use24h = Boolean(state.data.settings && state.data.settings.clock24h);
    const mdStr = buildMarkdownExport(state.data, use24h);
    downloadTextFile(`tasks-export-${getTodayKey()}.md`, mdStr, "text/markdown;charset=utf-8");
    showToast("Exported tasks as Markdown.");
}

function checkWeeklyBackupReminder() {
    const todayKey = getTodayKey();
    if (!state.data.settings) state.data.settings = {};
    const dateCount = tasksMod.getAllDateKeys().length;
    if (dateCount === 0) {
        if (!state.data.settings.lastBackupDate) {
            state.data.settings.lastBackupDate = todayKey;
            scheduleSave();
        }
        return;
    }

    const lastReminded = state.data.settings.lastBackupReminderDate;
    if (lastReminded === todayKey) return;

    const lastBackup = state.data.settings.lastBackupDate;
    let shouldRemind = !lastBackup;
    if (lastBackup) {
        const daysSince = Math.round(
            (fromDateKey(todayKey).getTime() - fromDateKey(lastBackup).getTime()) / 86400000
        );
        shouldRemind = daysSince >= 7;
    }

    if (shouldRemind) {
        state.data.settings.lastBackupReminderDate = todayKey;
        scheduleSave();
        showToast("Weekly backup reminder — save a JSON backup of your tasks.", () => {
            exportJsonBackup();
            dismissToast();
        });
        dom.toastUndoBtn.textContent = "Backup";
    }
}

/* -------------------- Global Event Listeners -------------------- */

function bindEvents() {
    dom.themeToggle.addEventListener("click", toggleTheme);

    dom.navbarTabs.addEventListener("click", (e) => {
        const tab = e.target.closest(".nav-tab");
        if (!tab || !tab.dataset.view) return;
        switchView(tab.dataset.view);
    });

    tasksMod.bindTaskEvents();
    calendarMod.bindCalendarEvents();
    plannerMod.bindPlannerEvents();

    if (dom.pomoToggleBtn) dom.pomoToggleBtn.addEventListener("click", togglePomodoroPause);
    if (dom.pomoSkipBtn) {
        dom.pomoSkipBtn.addEventListener("click", () => {
            if (!pomo.taskId) return;
            advancePomoPhase(false);
        });
    }
    if (dom.pomoStopBtn) dom.pomoStopBtn.addEventListener("click", stopPomodoro);

    if (dom.cmdPaletteBackdrop) {
        dom.cmdPaletteBackdrop.addEventListener("click", (e) => {
            if (e.target === dom.cmdPaletteBackdrop) closeCommandPalette();
        });
        dom.cmdPaletteInput.addEventListener("input", () => {
            cmdSelectedIndex = 0;
            renderCommandPaletteList();
        });
        dom.cmdPaletteInput.addEventListener("keydown", (e) => {
            if (e.key === "ArrowDown") {
                e.preventDefault();
                if (cmdItems.length > 0) {
                    cmdSelectedIndex = (cmdSelectedIndex + 1) % cmdItems.length;
                    renderCommandPaletteList();
                }
            } else if (e.key === "ArrowUp") {
                e.preventDefault();
                if (cmdItems.length > 0) {
                    cmdSelectedIndex = (cmdSelectedIndex - 1 + cmdItems.length) % cmdItems.length;
                    renderCommandPaletteList();
                }
            } else if (e.key === "Enter") {
                e.preventDefault();
                executeCommandAt(cmdSelectedIndex);
            } else if (e.key === "Escape") {
                e.preventDefault();
                closeCommandPalette();
            }
        });
        dom.cmdPaletteList.addEventListener("click", (e) => {
            const li = e.target.closest(".cmd-palette-item");
            if (!li) return;
            executeCommandAt(Number(li.dataset.cmdIndex));
        });
    }

    if (dom.shortcutsBackdrop) {
        dom.shortcutsBackdrop.addEventListener("click", (e) => {
            if (e.target === dom.shortcutsBackdrop) closeShortcutsModal();
        });
    }
    if (dom.shortcutsCloseBtn) {
        dom.shortcutsCloseBtn.addEventListener("click", closeShortcutsModal);
    }

    if (dom.settingsBtn) {
        dom.settingsBtn.addEventListener("click", openSettingsModal);
    }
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
            applySettings();
            scheduleSave();
        });
    }
    if (dom.settingWeekStart) {
        dom.settingWeekStart.addEventListener("change", () => {
            state.data.settings.weekStart = dom.settingWeekStart.value === "1" ? 1 : 0;
            scheduleSave();
            calendarMod.renderCalendar();
        });
    }
    if (dom.settingClockFormat) {
        dom.settingClockFormat.addEventListener("change", () => {
            state.data.settings.clock24h = dom.settingClockFormat.value === "24";
            scheduleSave();
            tasksMod.renderTaskList();
        });
    }
    if (dom.settingDefaultPriority) {
        dom.settingDefaultPriority.addEventListener("change", () => {
            state.data.settings.defaultPriority = dom.settingDefaultPriority.value;
            scheduleSave();
        });
    }
    if (dom.settingPomoWork) {
        dom.settingPomoWork.addEventListener("change", () => {
            const val = Math.max(1, Math.min(120, Math.floor(Number(dom.settingPomoWork.value) || 25)));
            dom.settingPomoWork.value = String(val);
            state.data.settings.pomoWorkMinutes = val;
            scheduleSave();
        });
    }
    if (dom.settingPomoBreak) {
        dom.settingPomoBreak.addEventListener("change", () => {
            const val = Math.max(1, Math.min(60, Math.floor(Number(dom.settingPomoBreak.value) || 5)));
            dom.settingPomoBreak.value = String(val);
            state.data.settings.pomoBreakMinutes = val;
            scheduleSave();
        });
    }

    if (dom.syncOpenBtn) {
        dom.syncOpenBtn.addEventListener("click", openSyncModal);
    }
    if (dom.syncBackdrop) {
        dom.syncBackdrop.addEventListener("click", (e) => {
            if (e.target === dom.syncBackdrop) closeSyncModal();
        });
    }
    if (dom.syncCloseBtn) {
        dom.syncCloseBtn.addEventListener("click", closeSyncModal);
    }

    if (dom.syncForm) {
        dom.syncForm.addEventListener("submit", async (e) => {
            e.preventDefault();
            if (dom.syncError) {
                dom.syncError.textContent = "";
                dom.syncError.hidden = true;
            }
            if (dom.syncSignInBtn) {
                dom.syncSignInBtn.disabled = true;
                dom.syncSignInBtn.textContent = "Signing in...";
            }
            try {
                await syncMod.signIn(dom.syncEmailInput.value, dom.syncPasswordInput.value);
                if (dom.syncPasswordInput) dom.syncPasswordInput.value = "";
                showToast("Signed in — cloud sync active.");
            } catch (err) {
                if (dom.syncError) {
                    dom.syncError.textContent = err && err.message ? err.message : "Sign-in failed.";
                    dom.syncError.hidden = false;
                }
            } finally {
                if (dom.syncSignInBtn) {
                    dom.syncSignInBtn.disabled = false;
                    dom.syncSignInBtn.textContent = "Sign in";
                }
            }
        });
    }

    if (dom.syncNowBtn) {
        dom.syncNowBtn.addEventListener("click", async () => {
            dom.syncNowBtn.disabled = true;
            const res = await syncMod.syncNow();
            dom.syncNowBtn.disabled = false;
            if (res.ok) {
                showToast(res.action === "pulled" ? "Updated from cloud." : "Synced with cloud.");
            } else if (res.error) {
                showToast(res.error);
            }
        });
    }

    if (dom.syncSignOutBtn) {
        dom.syncSignOutBtn.addEventListener("click", async () => {
            await syncMod.signOut();
            showToast("Signed out — local storage intact.");
        });
    }

    if (dom.quickLinksAddBtn) {
        dom.quickLinksAddBtn.addEventListener("click", () => {
            if (!dom.quickLinkForm) return;
            dom.quickLinkForm.hidden = false;
            dom.quickLinkLabel.value = "";
            dom.quickLinkUrl.value = "";
            dom.quickLinkLabel.focus();
        });
    }
    if (dom.quickLinkCancelBtn) {
        dom.quickLinkCancelBtn.addEventListener("click", () => {
            if (dom.quickLinkForm) dom.quickLinkForm.hidden = true;
        });
    }
    if (dom.quickLinksEditBtn) {
        dom.quickLinksEditBtn.addEventListener("click", () => {
            quickLinksEditing = !quickLinksEditing;
            renderQuickLinks();
        });
    }
    if (dom.quickLinkForm) {
        dom.quickLinkForm.addEventListener("submit", (e) => {
            e.preventDefault();
            const label = dom.quickLinkLabel.value.trim();
            const url = normalizeLinkUrl(dom.quickLinkUrl.value);
            if (!label || !url) {
                showToast("Enter a valid label and http(s) URL.");
                return;
            }
            if (!Array.isArray(state.data.settings.quickLinks)) {
                state.data.settings.quickLinks = [];
            }
            state.data.settings.quickLinks.push({
                id: `ql_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
                label: label.slice(0, 32),
                url
            });
            dom.quickLinkForm.hidden = true;
            scheduleSave();
            renderQuickLinks();
        });
    }
    if (dom.quickLinksList) {
        dom.quickLinksList.addEventListener("click", (e) => {
            const delBtn = e.target.closest(".quick-link-del-btn");
            if (!delBtn) return;
            const item = delBtn.closest(".quick-link-item");
            if (!item) return;
            const id = item.dataset.linkId;
            state.data.settings.quickLinks = (state.data.settings.quickLinks || []).filter((l) => l.id !== id);
            scheduleSave();
            renderQuickLinks();
        });
    }

    if (dom.onboardingDismissBtn) {
        dom.onboardingDismissBtn.addEventListener("click", () => {
            if (!state.data.settings) state.data.settings = {};
            state.data.settings.onboardingDismissed = true;
            if (dom.onboardingHint) dom.onboardingHint.hidden = true;
            scheduleSave();
        });
    }

    /* Debounced Search (~150ms) */
    dom.searchInput.addEventListener("input", () => {
        const val = dom.searchInput.value;
        dom.searchClear.classList.toggle("is-visible", val.length > 0);
        clearTimeout(state.searchTimer);
        state.searchTimer = setTimeout(() => {
            state.searchQuery = val;
            if (state.activeView !== "tasks") {
                switchView("tasks");
            } else {
                tasksMod.renderTaskList();
            }
        }, 150);
    });

    dom.searchClear.addEventListener("click", () => {
        dom.searchInput.value = "";
        dom.searchClear.classList.remove("is-visible");
        state.searchQuery = "";
        state.searchFilters = { tag: "", priority: "", from: "", to: "" };
        tasksMod.renderTaskList();
        dom.searchInput.focus();
    });

    /* Export / Import JSON & Markdown */
    dom.exportBtn.addEventListener("click", exportJsonBackup);
    if (dom.exportMdBtn) {
        dom.exportMdBtn.addEventListener("click", exportMarkdownBackup);
    }

    dom.importBtn.addEventListener("click", () => {
        dom.importFileInput.value = "";
        dom.importFileInput.click();
    });

    dom.importFileInput.addEventListener("change", () => {
        const file = dom.importFileInput.files && dom.importFileInput.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = async () => {
            try {
                const imported = await Storage.importData(String(reader.result || ""));
                state.data = imported;
                state.plans = Array.isArray(imported.plans) ? imported.plans : [];
                state.templates = Array.isArray(imported.templates) ? imported.templates : [];
                state.activePlanId = state.plans.length > 0 ? state.plans[0].id : null;
                const dateCount = tasksMod.getAllDateKeys().length;
                const rolled = tasksMod.rolloverUnfinishedPastTasks(getTodayKey());
                applySettings();
                plannerMod.updateNavBadge();
                ExtensionBridge.updateBadge();
                if (state.activeView === "planner") {
                    plannerMod.renderPlanner();
                } else {
                    calendarMod.renderCalendar();
                    tasksMod.renderTaskList();
                }
                const extraNote = rolled.length > 0 ? ` (${rolled.length} unfinished rolled over to Today)` : "";
                showToast(`Imported tasks across ${dateCount} date${dateCount === 1 ? "" : "s"}${extraNote}.`);
            } catch (err) {
                showToast(err && err.message ? err.message : "Could not import JSON file.");
            }
        };
        reader.readAsText(file);
    });

    dom.toastUndoBtn.addEventListener("click", () => {
        if (typeof state.undoPayload === "function") {
            const fn = state.undoPayload;
            state.undoPayload = null;
            fn();
        }
    });

    /* Global Keyboard Shortcuts */
    document.addEventListener("keydown", (e) => {
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
            e.preventDefault();
            if (dom.cmdPaletteBackdrop && dom.cmdPaletteBackdrop.hidden) {
                openCommandPalette();
            } else {
                closeCommandPalette();
            }
            return;
        }

        const target = e.target;
        const isTyping =
            target &&
            (target.tagName === "INPUT" ||
                target.tagName === "TEXTAREA" ||
                target.tagName === "SELECT" ||
                target.isContentEditable);

        if (e.key === "Escape") {
            if (typeof plannerMod.isImportModalOpen === "function" && plannerMod.isImportModalOpen()) {
                plannerMod.closeImportModal();
                return;
            }
            if (dom.copyDateBackdrop && !dom.copyDateBackdrop.hidden) {
                dom.copyDateBackdrop.hidden = true;
                return;
            }
            if (dom.settingsBackdrop && !dom.settingsBackdrop.hidden) {
                closeSettingsModal();
                return;
            }
            if (dom.syncBackdrop && !dom.syncBackdrop.hidden) {
                closeSyncModal();
                return;
            }
            if (dom.shortcutsBackdrop && !dom.shortcutsBackdrop.hidden) {
                closeShortcutsModal();
                return;
            }
            if (dom.cmdPaletteBackdrop && !dom.cmdPaletteBackdrop.hidden) {
                closeCommandPalette();
                return;
            }
            if (!dom.composerForm.hidden) {
                tasksMod.closeComposer();
                return;
            }
            if (state.editingTaskId) {
                state.editingTaskId = null;
                state.editingTaskDate = null;
                tasksMod.renderTaskList();
                return;
            }
            if (dom.searchInput.value) {
                dom.searchInput.value = "";
                dom.searchClear.classList.remove("is-visible");
                state.searchQuery = "";
                state.searchFilters = { tag: "", priority: "", from: "", to: "" };
                tasksMod.renderTaskList();
                return;
            }
            if (isTyping) {
                target.blur();
            }
            return;
        }

        if (isTyping || e.metaKey || e.ctrlKey || e.altKey) return;

        if (e.key === "/") {
            e.preventDefault();
            dom.searchInput.focus();
            dom.searchInput.select();
            return;
        }

        if (e.key === "?") {
            e.preventDefault();
            if (dom.shortcutsBackdrop && dom.shortcutsBackdrop.hidden) openShortcutsModal();
            else closeShortcutsModal();
            return;
        }

        if (state.activeView === "planner") {
            return;
        }

        if (e.key === "n" || e.key === "N") {
            e.preventDefault();
            tasksMod.openComposer();
            return;
        }

        if (e.key === "t" || e.key === "T") {
            e.preventDefault();
            selectDate(getTodayKey());
            return;
        }

        if (e.key === "ArrowLeft") {
            e.preventDefault();
            selectDate(addDays(state.selectedDate, -1));
        } else if (e.key === "ArrowRight") {
            e.preventDefault();
            selectDate(addDays(state.selectedDate, 1));
        } else if (e.key === "ArrowUp") {
            e.preventDefault();
            selectDate(addDays(state.selectedDate, -7));
        } else if (e.key === "ArrowDown") {
            e.preventDefault();
            selectDate(addDays(state.selectedDate, 7));
        }
    });

    /* Flush pending writes when tab hides, and pull cloud updates when returning */
    document.addEventListener("visibilitychange", async () => {
        if (document.visibilityState === "hidden") {
            if (state.saveTimer) {
                await flushSaveNow();
            }
            syncMod.flushPushNow();
        } else if (document.visibilityState === "visible") {
            syncMod.syncOnFocus();
        }
    });

    window.addEventListener("focus", () => {
        syncMod.syncOnFocus();
    });

    window.addEventListener("online", () => {
        syncMod.syncOnFocus();
    });

    window.addEventListener("pagehide", () => {
        if (state.saveTimer) {
            flushSaveNow();
        }
    });
}

/* -------------------- Multi-Tab Sync -------------------- */

function applyLoadedDatasetToState(fresh) {
    state.data = fresh;
    state.plans = Array.isArray(fresh.plans) ? fresh.plans : [];
    state.templates = Array.isArray(fresh.templates) ? fresh.templates : [];
    if (!state.plans.some((p) => p.id === state.activePlanId)) {
        state.activePlanId = state.plans.length > 0 ? state.plans[0].id : null;
    }
    state.editingTaskId = null;
    state.editingTaskDate = null;

    applySettings();
    plannerMod.updateNavBadge();
    ExtensionBridge.updateBadge();
    if (state.activeView === "planner") {
        plannerMod.renderPlanner();
    } else {
        calendarMod.renderCalendar();
        tasksMod.renderTaskList();
    }
}

function bindExternalSync() {
    Storage.onExternalChange(async () => {
        clearTimeout(state.saveTimer);
        state.saveTimer = null;
        const fresh = await Storage.load();
        applyLoadedDatasetToState(fresh);
    });
}

/* -------------------- Boot Application -------------------- */

async function init() {
    initTheme();
    const loadedDataset = await Storage.load();
    state.data = loadedDataset;
    state.plans = Array.isArray(loadedDataset.plans) ? loadedDataset.plans : [];
    state.templates = Array.isArray(loadedDataset.templates) ? loadedDataset.templates : [];
    state.activePlanId = state.plans.length > 0 ? state.plans[0].id : null;

    if (state.templates.length === 0) {
        state.templates = plannerMod.getStarterTemplates();
        scheduleSave();
    }

    ExtensionBridge.initSaveTabAction();
    applySettings();
    const rollover = tasksMod.rolloverUnfinishedPastTasks(initialToday);
    updateGreetingAndDate();
    plannerMod.updateNavBadge();
    ExtensionBridge.updateBadge();
    setInterval(updateGreetingAndDate, 30000);
    calendarMod.renderCalendar();
    tasksMod.renderTaskList();
    bindEvents();
    bindExternalSync();
    syncMod.init();

    if (!ExtensionBridge.isExtensionContext() && "serviceWorker" in navigator) {
        navigator.serviceWorker.register("./sw.js").catch(() => {});
    }

    if (rollover.length > 0) {
        showToast(
            `Moved ${rollover.length} unfinished task${rollover.length === 1 ? "" : "s"} from earlier dates to Today.`,
            () => {
                const todayKey = getTodayKey();
                const movedIds = new Set(rollover.map((entry) => entry.task.id));
                const remainingToday = tasksMod.getTasksForDate(todayKey).filter((t) => !movedIds.has(t.id));
                tasksMod.setTasksForDate(todayKey, remainingToday);

                const affectedDates = new Set([todayKey]);
                for (const entry of rollover) {
                    affectedDates.add(entry.fromDate);
                    tasksMod.setTasksForDate(entry.fromDate, [...tasksMod.getTasksForDate(entry.fromDate), entry.task]);
                }

                scheduleSave();
                for (const d of affectedDates) {
                    calendarMod.updateCalendarDayIndicator(d);
                }
                tasksMod.renderTaskList();
                dismissToast();
            }
        );
    } else {
        checkWeeklyBackupReminder();
    }
}

init();
