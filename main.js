/* ==========================================================================
   FILE: main.js
   Application Controller, State, Theme Sync, Extension Hooks & Boot
   ========================================================================== */

import { Storage, storageAdapter, normalizeQuickLinkUrl } from "./storage.js";
import { toDateKey, fromDateKey, getTodayKey, addDays, formatFullDate, formatShortDate, escapeHtml } from "./dates.js";
import { createTasksModule, buildMarkdownExport } from "./tasks.js";
import { createCalendarModule } from "./calendar.js";

const APP_KEYS = globalThis.__MINIMALIST_TODO_KEYS__ || {
    THEME: "minimalist_todo_theme_v1",
    ACCENT: "minimalist_todo_accent_v1",
    SYNC_SESSION: "minimalist_todo_sync_session_v1",
    SYNC_META: "minimalist_todo_sync_meta_v1"
};

const initialToday = getTodayKey();
const initialDateObj = fromDateKey(initialToday);

const state = {
    data: { version: 1, tasks: {}, plans: [], templates: [], testSeries: [], settings: {} },
    plans: [],
    templates: [],
    testSeries: [],
    activeSeriesId: null,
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
    lastGreetingStr: "",
    lastDateStr: ""
};

const dom = {
    greetingText: document.getElementById("greeting-text"),
    todayFullDate: document.getElementById("today-full-date"),
    navbarTabs: document.getElementById("navbar-tabs"),
    navPlansBadge: document.getElementById("nav-plans-badge"),
    templatesSummaryLabel: document.getElementById("templates-summary-label"),
    tasksView: document.getElementById("tasks-view"),
    plannerView: document.getElementById("planner-view"),
    testsView: document.getElementById("tests-view"),
    testsRoot: document.getElementById("tests-root"),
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
    quickLinksList: document.getElementById("quick-links-list"),
    quickLinksAddBtn: document.getElementById("quick-links-add-btn"),
    quickLinksEditBtn: document.getElementById("quick-links-edit-btn"),
    quickLinksPlanSummary: document.getElementById("quick-links-plan-summary"),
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
    mobileSearchBtn: document.getElementById("mobile-search-btn"),
    mobileSyncBtn: document.getElementById("mobile-sync-btn"),
    mobileSettingsBtn: document.getElementById("mobile-settings-btn"),
    mobileBottomNav: document.getElementById("mobile-bottom-nav"),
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
    getMonthSummaryMap: (...args) => tasksMod.getMonthSummaryMap(...args),
    getTasksRevision: () => tasksMod.getTasksRevision(),
    setTasksForDate: (...args) => tasksMod.setTasksForDate(...args),
    createTask: (...args) => tasksMod.createTask(...args),
    moveTaskToDate: (...args) => tasksMod.moveTaskToDate(...args),
    getStreaks: (...args) => tasksMod.getStreaks(...args),
    calculateCompletionStreak: (...args) => tasksMod.calculateCompletionStreak(...args),
    calculateBestStreak: (...args) => tasksMod.calculateBestStreak(...args),
    updateCalendarDayIndicator: (...args) => calendarMod.updateCalendarDayIndicator(...args),
    renderCalendar: (...args) => calendarMod.renderCalendar(...args),
    downloadTextFile
};

const tasksMod = createTasksModule(ctx);
const calendarMod = createCalendarModule(ctx);

let plannerMod = null;
let plannerModPromise = null;
let testsMod = null;
let testsModPromise = null;
let syncMod = null;
let syncModPromise = null;
let cmdMod = null;
let cmdModPromise = null;
let settingsMod = null;
let settingsModPromise = null;

function updateNavBadge() {
    const count = Array.isArray(state.plans) ? state.plans.length : 0;
    if (dom.navPlansBadge) {
        dom.navPlansBadge.textContent = String(count);
        dom.navPlansBadge.hidden = count === 0;
    }
}

function renderPlannerSkeleton() {
    if (dom.plansList) {
        dom.plansList.innerHTML = `
          <div class="skeleton-card is-skeleton" aria-hidden="true">
            <span class="skeleton-line skeleton-line-lg"></span>
            <span class="skeleton-line skeleton-line-sm"></span>
          </div>
          <div class="skeleton-card is-skeleton" aria-hidden="true">
            <span class="skeleton-line skeleton-line-md"></span>
            <span class="skeleton-line skeleton-line-sm"></span>
          </div>
        `;
    }
    if (dom.planEditorContainer) {
        dom.planEditorContainer.innerHTML = `
          <div class="plan-editor surface-card is-skeleton" aria-busy="true" aria-label="Loading planner">
            <div class="skeleton-block skeleton-line-lg"></div>
            <div class="skeleton-block skeleton-line-md"></div>
            <div class="skeleton-block skeleton-row"></div>
            <div class="skeleton-block skeleton-row"></div>
          </div>
        `;
    }
}

function ensurePlannerMod() {
    if (plannerMod) return Promise.resolve(plannerMod);
    if (!plannerModPromise) {
        plannerModPromise = import("./planner.js").then(({ createPlannerModule }) => {
            const mod = createPlannerModule(ctx);
            mod.bindPlannerEvents();
            if (state.templates.length === 0) {
                state.templates = mod.getStarterTemplates();
                scheduleSave();
            }
            plannerMod = mod;
            return mod;
        });
    }
    return plannerModPromise;
}

function ensureTestsMod() {
    if (testsMod) return Promise.resolve(testsMod);
    if (!testsModPromise) {
        testsModPromise = import("./tests.js").then(({ createTestsModule }) => {
            const mod = createTestsModule(ctx);
            mod.bindTestsEvents();
            testsMod = mod;
            return mod;
        });
    }
    return testsModPromise;
}

function renderSyncStatus(status) {
    if (dom.syncOpenBtn && dom.syncTriggerLabel) {
        dom.syncTriggerLabel.textContent = status.signedIn ? "Synced" : "Local";
        dom.syncOpenBtn.classList.toggle("is-synced", Boolean(status.signedIn));
        dom.syncOpenBtn.title = status.signedIn
            ? `Synced (${status.email || "account"})`
            : "Local — click to sign in for cloud sync";
    }
    if (dom.mobileSyncBtn) {
        dom.mobileSyncBtn.classList.toggle("is-synced", Boolean(status.signedIn));
        dom.mobileSyncBtn.title = status.signedIn
            ? `Synced (${status.email || "account"})`
            : "Local — click to sign in for cloud sync";
        const mobileSyncLabel = document.getElementById("mobile-sync-label");
        if (mobileSyncLabel) mobileSyncLabel.textContent = status.signedIn ? "Synced" : "Local";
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

function bindSyncModalControls(mod) {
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
                const syncRes = await mod.signIn(dom.syncEmailInput.value, dom.syncPasswordInput.value);
                if (dom.syncPasswordInput) dom.syncPasswordInput.value = "";
                if (syncRes && syncRes.ok) {
                    showToast(syncRes.action === "pulled" ? "Signed in — updated from cloud." : "Signed in — cloud sync active.");
                } else if (syncRes && syncRes.error) {
                    if (dom.syncError) {
                        dom.syncError.textContent = syncRes.error;
                        dom.syncError.hidden = false;
                    }
                    showToast(syncRes.error);
                } else {
                    showToast("Signed in — cloud sync active.");
                }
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
            const res = await mod.syncNow();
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
            await mod.signOut();
            showToast("Signed out — local storage intact.");
        });
    }
}

function ensureSyncMod() {
    if (syncMod) return Promise.resolve(syncMod);
    if (!syncModPromise) {
        syncModPromise = import("./sync.js").then(({ createSyncModule }) => {
            const mod = createSyncModule({
                getLocalData: () => state.data,
                applyRemoteData: applySyncedDataset,
                onStatusChange: renderSyncStatus
            });
            bindSyncModalControls(mod);
            syncMod = mod;
            syncMod.bootSyncPromise = mod.init();
            return mod;
        });
    }
    return syncModPromise;
}

function ensureCmdPaletteMod() {
    if (cmdMod) return Promise.resolve(cmdMod);
    if (!cmdModPromise) {
        cmdModPromise = import("./cmd-palette.js").then(({ createCommandPaletteModule }) => {
            const mod = createCommandPaletteModule({
                state,
                dom,
                tasksMod,
                calendarMod,
                selectDate,
                switchView,
                showToast,
                toggleTheme,
                openShortcutsModal,
                openSettingsModal,
                exportMarkdownBackup
            });
            mod.bindCommandPaletteEvents();
            cmdMod = mod;
            return mod;
        });
    }
    return cmdModPromise;
}

function ensureSettingsMod() {
    if (settingsMod) return Promise.resolve(settingsMod);
    if (!settingsModPromise) {
        settingsModPromise = import("./settings-modal.js").then(({ createSettingsModalModule }) => {
            const mod = createSettingsModalModule({
                state,
                dom,
                applySettings,
                scheduleSave,
                renderCalendar: (...args) => calendarMod.renderCalendar(...args),
                renderTaskList: (...args) => tasksMod.renderTaskList(...args)
            });
            mod.bindSettingsModalEvents();
            settingsMod = mod;
            return mod;
        });
    }
    return settingsModPromise;
}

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
    state.data.testSeries = Array.isArray(state.testSeries) ? state.testSeries : [];
    ExtensionBridge.updateBadge();
}

function notifySyncDirty() {
    if (syncMod) {
        syncMod.markLocalDirty();
    } else if (syncModPromise) {
        syncModPromise.then((mod) => mod.markLocalDirty()).catch(() => {});
    }
}

let bootRolloverPending = false;

function scheduleSave(options = null) {
    if (!options || !options.isBootRollover) {
        bootRolloverPending = false;
    }
    syncPlansIntoDataset();
    tasksMod.markDirty();
    clearTimeout(state.saveTimer);
    state.saveTimer = setTimeout(async () => {
        state.saveTimer = null;
        const ok = await Storage.save(state.data);
        if (ok && !bootRolloverPending) notifySyncDirty();
    }, 300);
}

async function flushSaveNow() {
    syncPlansIntoDataset();
    tasksMod.markDirty();
    clearTimeout(state.saveTimer);
    state.saveTimer = null;
    const ok = await Storage.save(state.data);
    if (ok) notifySyncDirty();
    return ok;
}

/* -------------------- Theme Management -------------------- */

function getEffectiveTheme() {
    const attr = document.documentElement.getAttribute("data-theme");
    if (attr === "light" || attr === "dark") return attr;
    return "dark";
}

function applyTheme(theme) {
    if (theme === "light" || theme === "dark") {
        document.documentElement.setAttribute("data-theme", theme);
    } else {
        document.documentElement.setAttribute("data-theme", "dark");
    }
    const effective = getEffectiveTheme();
    dom.themeIconSun.hidden = effective !== "dark";
    dom.themeIconMoon.hidden = effective === "dark";
}

function initTheme() {
    try {
        const saved = localStorage.getItem(APP_KEYS.THEME);
        applyTheme(saved === "light" || saved === "dark" ? saved : "dark");
    } catch (_) {
        applyTheme("dark");
    }
}

function toggleTheme() {
    const next = getEffectiveTheme() === "dark" ? "light" : "dark";
    applyTheme(next);
    try {
        localStorage.setItem(APP_KEYS.THEME, next);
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

    const nextDateStr = formatFullDate(todayKey);
    if (nextDateStr !== state.lastDateStr) {
        dom.todayFullDate.textContent = nextDateStr;
        state.lastDateStr = nextDateStr;
    }
}

function scheduleGreetingTick() {
    const now = new Date();
    const msUntilNextMinute = (60 - now.getSeconds()) * 1000 - now.getMilliseconds() + 25;
    setTimeout(() => {
        updateGreetingAndDate();
        scheduleGreetingTick();
    }, Math.max(250, msUntilNextMinute));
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

async function switchView(viewName) {
    const nextView = viewName === "planner" ? "planner" : viewName === "tests" ? "tests" : "tasks";
    const changed = state.activeView !== nextView;
    state.activeView = nextView;

    dom.tasksView.hidden = nextView !== "tasks";
    dom.plannerView.hidden = nextView !== "planner";
    dom.testsView.hidden = nextView !== "tests";

    const tabs = dom.navbarTabs.querySelectorAll(".nav-tab");
    for (const tab of tabs) {
        const active = tab.dataset.view === state.activeView;
        tab.classList.toggle("is-active", active);
        if (active) tab.setAttribute("aria-current", "page");
        else tab.removeAttribute("aria-current");
    }

    if (dom.mobileBottomNav) {
        for (const btn of dom.mobileBottomNav.querySelectorAll(".mobile-nav-btn")) {
            const active = btn.dataset.view === state.activeView;
            btn.classList.toggle("is-active", active);
            if (active) btn.setAttribute("aria-current", "page");
            else btn.removeAttribute("aria-current");
        }
    }

    if (dom.quickLinksPlanSummary) {
        const showSummary = nextView === "planner" && state.plans.length > 0;
        dom.quickLinksPlanSummary.hidden = !showSummary;
    }

    if (nextView === "planner") {
        if (!plannerMod) {
            renderPlannerSkeleton();
        }
        const mod = await ensurePlannerMod();
        if (state.activeView !== "planner") return;
        mod.renderPlanner();
        if (changed) triggerViewEnterAnimation(dom.plannerView);
    } else if (nextView === "tests") {
        const mod = await ensureTestsMod();
        if (state.activeView !== "tests") return;
        mod.renderTests();
        if (changed) triggerViewEnterAnimation(dom.testsView);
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

/* -------------------- Command Palette, Modals & Quick Links -------------------- */

async function openCommandPalette() {
    const mod = await ensureCmdPaletteMod();
    mod.openCommandPalette();
}

function closeCommandPalette() {
    if (cmdMod) cmdMod.closeCommandPalette();
}

function openShortcutsModal() {
    if (dom.shortcutsBackdrop) dom.shortcutsBackdrop.hidden = false;
}

function closeShortcutsModal() {
    if (dom.shortcutsBackdrop) dom.shortcutsBackdrop.hidden = true;
}

function applySettings() {
    const s = state.data.settings || {};
    const accent = s.accent || "rose";
    document.documentElement.setAttribute("data-accent", accent);
    try {
        localStorage.setItem(APP_KEYS.ACCENT, accent);
    } catch (_) {
        // Ignore storage errors
    }

    if (dom.taskSortSelect) dom.taskSortSelect.value = s.sortBy || "time";
    if (dom.onboardingHint) dom.onboardingHint.hidden = Boolean(s.onboardingDismissed);
    renderQuickLinks();
    if (settingsMod) settingsMod.syncControls();
}

let quickLinksEditing = false;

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

async function openSettingsModal() {
    const mod = await ensureSettingsMod();
    mod.openSettingsModal();
}

function closeSettingsModal() {
    if (settingsMod) settingsMod.closeSettingsModal();
    else if (dom.settingsBackdrop) dom.settingsBackdrop.hidden = true;
}

async function openSyncModal() {
    if (!dom.syncBackdrop) return;
    if (dom.syncError) {
        dom.syncError.textContent = "";
        dom.syncError.hidden = true;
    }
    dom.syncBackdrop.hidden = false;
    const mod = await ensureSyncMod();
    const status = mod.getStatus();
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

    if (dom.syncOpenBtn) {
        dom.syncOpenBtn.addEventListener("click", openSyncModal);
    }

    if (dom.mobileSearchBtn) {
        dom.mobileSearchBtn.addEventListener("click", () => {
            if (dom.searchInput) {
                dom.searchInput.scrollIntoView({ behavior: "smooth", block: "center" });
                dom.searchInput.focus();
            }
        });
    }

    if (dom.mobileSyncBtn) {
        dom.mobileSyncBtn.addEventListener("click", openSyncModal);
    }

    if (dom.mobileSettingsBtn) {
        dom.mobileSettingsBtn.addEventListener("click", openSettingsModal);
    }

    if (dom.mobileBottomNav) {
        dom.mobileBottomNav.addEventListener("click", (e) => {
            const btn = e.target.closest(".mobile-nav-btn");
            if (!btn || !btn.dataset.view) return;
            switchView(btn.dataset.view);
            window.scrollTo({ top: 0, behavior: "smooth" });
        });
    }
    if (dom.syncBackdrop) {
        dom.syncBackdrop.addEventListener("click", (e) => {
            if (e.target === dom.syncBackdrop) closeSyncModal();
        });
    }
    if (dom.syncCloseBtn) {
        dom.syncCloseBtn.addEventListener("click", closeSyncModal);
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
            const url = normalizeQuickLinkUrl(dom.quickLinkUrl.value);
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
            const nextTrimmed = val.trim().toLowerCase();
            const prevTrimmed = state.searchQuery.trim().toLowerCase();
            state.searchQuery = val;
            if (state.activeView !== "tasks") {
                switchView("tasks");
            } else if (nextTrimmed !== prevTrimmed) {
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
                state.testSeries = Array.isArray(imported.testSeries) ? imported.testSeries : [];
                state.activePlanId = state.plans.length > 0 ? state.plans[0].id : null;
                state.activeSeriesId = state.testSeries.length > 0 ? state.testSeries[0].id : null;
                tasksMod.markDirty();
                const dateCount = tasksMod.getAllDateKeys().length;
                const rolled = tasksMod.rolloverUnfinishedPastTasks(getTodayKey());
                applySettings();
                updateNavBadge();
                ExtensionBridge.updateBadge();
                if (state.activeView === "planner") {
                    const mod = await ensurePlannerMod();
                    mod.renderPlanner();
                } else if (state.activeView === "tests") {
                    const mod = await ensureTestsMod();
                    mod.renderTests();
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
            if (plannerMod && typeof plannerMod.isImportModalOpen === "function" && plannerMod.isImportModalOpen()) {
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

        if (state.activeView !== "tasks") {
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

    function triggerFocusSync() {
        if (syncMod) {
            syncMod.syncOnFocus();
            return;
        }
        storageAdapter.get(APP_KEYS.SYNC_SESSION).then((auth) => {
            if (auth && (auth.access_token || auth.refresh_token)) {
                ensureSyncMod();
            }
        }).catch(() => {});
    }

    /* Flush pending writes when tab hides, and pull cloud updates when returning */
    document.addEventListener("visibilitychange", async () => {
        if (document.visibilityState === "hidden") {
            if (state.saveTimer) {
                await flushSaveNow();
            }
            if (syncMod) syncMod.flushPushNow();
        } else if (document.visibilityState === "visible") {
            updateGreetingAndDate();
            triggerFocusSync();
        }
    });

    window.addEventListener("focus", triggerFocusSync);

    window.addEventListener("online", triggerFocusSync);

    window.addEventListener("pagehide", () => {
        if (state.saveTimer) {
            flushSaveNow().then(() => {
                if (syncMod) syncMod.flushPushNow();
            });
        } else if (syncMod) {
            syncMod.flushPushNow();
        }
    });
}

/* -------------------- Multi-Tab Sync -------------------- */

function applyLoadedDatasetToState(fresh) {
    state.data = fresh;
    state.plans = Array.isArray(fresh.plans) ? fresh.plans : [];
    state.templates = Array.isArray(fresh.templates) ? fresh.templates : [];
    state.testSeries = Array.isArray(fresh.testSeries) ? fresh.testSeries : [];
    if (!state.plans.some((p) => p.id === state.activePlanId)) {
        state.activePlanId = state.plans.length > 0 ? state.plans[0].id : null;
    }
    if (!state.testSeries.some((s) => s.id === state.activeSeriesId)) {
        state.activeSeriesId = state.testSeries.length > 0 ? state.testSeries[0].id : null;
    }
    state.editingTaskId = null;
    state.editingTaskDate = null;
    tasksMod.markDirty();

    applySettings();
    updateNavBadge();
    ExtensionBridge.updateBadge();
    if (state.activeView === "planner") {
        ensurePlannerMod().then((mod) => mod.renderPlanner());
    } else if (state.activeView === "tests") {
        ensureTestsMod().then((mod) => mod.renderTests());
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
    if (typeof storageAdapter.onKeysChanged === "function") {
        storageAdapter.onKeysChanged([APP_KEYS.SYNC_SESSION], async () => {
            if (syncMod) return;
            const auth = await storageAdapter.get(APP_KEYS.SYNC_SESSION).catch(() => null);
            if (auth && (auth.access_token || auth.refresh_token)) {
                ensureSyncMod();
            } else {
                renderSyncStatus({ signedIn: false, email: "", lastSyncedAt: "", pendingPush: false, message: "" });
            }
        });
    }
}

/* -------------------- Boot Application -------------------- */

function runWebOpeningAnimation() {
    const root = document.documentElement;
    const isExt =
        (typeof location !== "undefined" && /^(chrome|edge|moz|safari-web)-extension:$/.test(location.protocol)) ||
        ExtensionBridge.isExtensionContext();
    if (isExt) {
        root.setAttribute("data-app-mode", "extension");
        root.removeAttribute("data-web-opening");
        return;
    }

    const splash = document.getElementById("web-opening-splash");
    if (!splash || root.getAttribute("data-web-opening") !== "active") {
        root.setAttribute("data-web-opening", "done");
        return;
    }

    let finished = false;
    let exitStarted = false;
    let holdTimer = null;
    let cleanupTimer = null;

    const finalize = () => {
        if (finished) return;
        finished = true;
        if (holdTimer) clearTimeout(holdTimer);
        if (cleanupTimer) clearTimeout(cleanupTimer);
        window.removeEventListener("keydown", skipHandler);
        splash.removeEventListener("pointerdown", skipHandler);
        root.setAttribute("data-web-opening", "done");
    };

    const startExit = () => {
        if (exitStarted || finished) return;
        exitStarted = true;
        if (holdTimer) clearTimeout(holdTimer);
        root.setAttribute("data-web-opening", "exiting");

        const anims = typeof splash.getAnimations === "function"
            ? splash.getAnimations({ subtree: false })
            : [];
        if (anims.length > 0) {
            Promise.race([
                Promise.allSettled(anims.map((a) => a.finished)),
                new Promise((resolve) => setTimeout(resolve, 480))
            ]).then(finalize);
        } else {
            cleanupTimer = setTimeout(finalize, 420);
        }
    };

    const skipHandler = () => startExit();
    window.addEventListener("keydown", skipHandler, { once: true });
    splash.addEventListener("pointerdown", skipHandler, { once: true });
    holdTimer = setTimeout(startExit, 780);
}

async function init() {
    runWebOpeningAnimation();
    initTheme();
    const loadedDataset = await Storage.load();
    state.data = loadedDataset;
    state.plans = Array.isArray(loadedDataset.plans) ? loadedDataset.plans : [];
    state.templates = Array.isArray(loadedDataset.templates) ? loadedDataset.templates : [];
    state.testSeries = Array.isArray(loadedDataset.testSeries) ? loadedDataset.testSeries : [];
    state.activePlanId = state.plans.length > 0 ? state.plans[0].id : null;
    state.activeSeriesId = state.testSeries.length > 0 ? state.testSeries[0].id : null;

    ExtensionBridge.initSaveTabAction();
    applySettings();
    const rollover = tasksMod.rolloverUnfinishedPastTasks(initialToday);
    if (rollover.length > 0) {
        bootRolloverPending = true;
        scheduleSave({ isBootRollover: true });
    }
    updateGreetingAndDate();
    updateNavBadge();
    ExtensionBridge.updateBadge();
    scheduleGreetingTick();
    calendarMod.renderCalendar();
    tasksMod.renderTaskList();
    bindEvents();
    bindExternalSync();

    storageAdapter.get(APP_KEYS.SYNC_SESSION).then(async (auth) => {
        if (auth && (auth.access_token || auth.refresh_token)) {
            const mod = await ensureSyncMod();
            await mod.bootSyncPromise;
            if (bootRolloverPending) {
                const postRollover = tasksMod.rolloverUnfinishedPastTasks(getTodayKey());
                bootRolloverPending = false;
                if (postRollover.length > 0) {
                    scheduleSave();
                }
            }
        } else {
            bootRolloverPending = false;
        }
    }).catch(() => {
        bootRolloverPending = false;
    });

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
