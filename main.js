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
    POMO: "minimalist_todo_pomo_v1",
    SYNC_SESSION: "minimalist_todo_sync_session_v1",
    SYNC_META: "minimalist_todo_sync_meta_v1"
};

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
    lastGreetingStr: "",
    lastDateStr: ""
};

const dom = {
    greetingText: document.getElementById("greeting-text"),
    todayFullDate: document.getElementById("today-full-date"),
    navbarTabs: document.getElementById("navbar-tabs"),
    navPlansBadge: document.getElementById("nav-plans-badge"),
    mobileSearchBtn: document.getElementById("mobile-search-btn"),
    searchBox: document.getElementById("search-box"),
    mobileMenuBtn: document.getElementById("mobile-menu-btn"),
    mobileNavDropdown: document.getElementById("mobile-nav-dropdown"),
    mobileNavPlansBadge: document.getElementById("mobile-nav-plans-badge"),
    mobileMenuSettingsBtn: document.getElementById("mobile-menu-settings-btn"),
    templatesSummaryLabel: document.getElementById("templates-summary-label"),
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
    startPomodoro: (...args) => startPomodoro(...args)
};

const tasksMod = createTasksModule(ctx);
const calendarMod = createCalendarModule(ctx);

let plannerMod = null;
let plannerModPromise = null;
let syncMod = null;
let syncModPromise = null;
let cmdMod = null;
let cmdModPromise = null;
let settingsMod = null;
let settingsModPromise = null;

function updateNavBadge() {
    const count = Array.isArray(state.plans) ? state.plans.length : 0;
    for (const badge of [dom.navPlansBadge, dom.mobileNavPlansBadge]) {
        if (!badge) continue;
        badge.textContent = String(count);
        badge.hidden = count === 0;
    }
}

let mobileMenuCloseTimer = null;

function prefersReducedMotion() {
    return typeof window !== "undefined"
        && typeof window.matchMedia === "function"
        && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function isMobileMenuOpen() {
    return Boolean(
        dom.mobileNavDropdown
        && !dom.mobileNavDropdown.hidden
        && dom.mobileNavDropdown.getAttribute("aria-hidden") !== "true"
    );
}

function openMobileMenu() {
    if (!dom.mobileNavDropdown || !dom.mobileMenuBtn) return;
    clearTimeout(mobileMenuCloseTimer);
    mobileMenuCloseTimer = null;
    dom.mobileNavDropdown.hidden = false;
    dom.mobileNavDropdown.setAttribute("aria-hidden", "false");
    dom.mobileMenuBtn.setAttribute("aria-expanded", "true");
    if (!prefersReducedMotion()) {
        void dom.mobileNavDropdown.offsetWidth;
    }
    dom.mobileNavDropdown.classList.add("is-open");
}

function closeMobileMenu(options = {}) {
    const returnFocus = Boolean(options && options.returnFocus);
    if (!dom.mobileNavDropdown || !dom.mobileMenuBtn) return;
    const wasOpen = !dom.mobileNavDropdown.hidden;
    dom.mobileNavDropdown.classList.remove("is-open");
    dom.mobileNavDropdown.setAttribute("aria-hidden", "true");
    dom.mobileMenuBtn.setAttribute("aria-expanded", "false");
    if (returnFocus && wasOpen) {
        dom.mobileMenuBtn.focus();
    }
    if (!wasOpen) {
        dom.mobileNavDropdown.hidden = true;
        return;
    }
    if (prefersReducedMotion()) {
        dom.mobileNavDropdown.hidden = true;
        return;
    }
    clearTimeout(mobileMenuCloseTimer);
    mobileMenuCloseTimer = setTimeout(() => {
        if (dom.mobileNavDropdown.getAttribute("aria-hidden") === "true") {
            dom.mobileNavDropdown.hidden = true;
        }
        mobileMenuCloseTimer = null;
    }, 150);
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
        const saved = localStorage.getItem(APP_KEYS.THEME);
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

/* -------------------- Pomodoro Focus Timer -------------------- */

const BASE_DOC_TITLE = document.title;
const pomo = {
    taskId: null,
    originDate: "",
    taskTitle: "",
    phase: "focus",
    remainingSec: 25 * 60,
    endTimeMs: 0,
    running: false,
    timerId: null
};
let lastPomoDisplayStr = "";
let lastPomoDocTitle = "";

function clearPomoInterval() {
    if (pomo.timerId !== null) {
        clearInterval(pomo.timerId);
        pomo.timerId = null;
    }
}

function startPomoInterval() {
    clearPomoInterval();
    pomo.timerId = setInterval(tickPomodoro, 1000);
}

function computePomoRemainingSec(endTimeMs) {
    return Math.max(0, Math.ceil((endTimeMs - Date.now()) / 1000));
}

function persistPomoState() {
    try {
        if (!pomo.taskId) {
            localStorage.removeItem(APP_KEYS.POMO);
            return;
        }
        localStorage.setItem(
            APP_KEYS.POMO,
            JSON.stringify({
                taskId: pomo.taskId,
                originDate: pomo.originDate,
                taskTitle: pomo.taskTitle,
                phase: pomo.phase,
                remainingSec: pomo.remainingSec,
                endTimeMs: pomo.endTimeMs,
                running: pomo.running
            })
        );
    } catch (_) {
        // Ignore storage errors
    }
}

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
    const safeSec = Math.max(0, Math.floor(sec));
    const m = Math.floor(safeSec / 60);
    const s = safeSec % 60;
    return `${m < 10 ? "0" : ""}${m}:${s < 10 ? "0" : ""}${s}`;
}

function updatePomoCountdownDisplay() {
    if (!pomo.taskId || !dom.pomoDisplay) return;
    const timeStr = formatCountdown(pomo.remainingSec);
    if (timeStr !== lastPomoDisplayStr) {
        dom.pomoDisplay.textContent = timeStr;
        lastPomoDisplayStr = timeStr;
    }
    const nextTitle = pomo.running
        ? `${timeStr} · ${pomo.phase === "focus" ? "Focus" : "Break"}`
        : BASE_DOC_TITLE;
    if (nextTitle !== lastPomoDocTitle) {
        document.title = nextTitle;
        lastPomoDocTitle = nextTitle;
    }
}

function renderPomoBar() {
    if (!dom.pomoBar) return;
    if (!pomo.taskId) {
        dom.pomoBar.hidden = true;
        lastPomoDisplayStr = "";
        if (lastPomoDocTitle !== BASE_DOC_TITLE) {
            document.title = BASE_DOC_TITLE;
            lastPomoDocTitle = BASE_DOC_TITLE;
        }
        return;
    }
    dom.pomoBar.hidden = false;
    dom.pomoPhase.textContent = pomo.phase === "focus" ? "Focus" : "Break";
    dom.pomoTaskTitle.textContent = pomo.taskTitle;
    dom.pomoToggleBtn.textContent = pomo.running ? "Pause" : "Resume";
    lastPomoDisplayStr = "";
    updatePomoCountdownDisplay();
}

function stopPomodoro() {
    clearPomoInterval();
    pomo.running = false;
    pomo.taskId = null;
    pomo.originDate = "";
    pomo.taskTitle = "";
    pomo.endTimeMs = 0;
    pomo.remainingSec = 0;
    persistPomoState();
    renderPomoBar();
}

function advancePomoPhase(completed) {
    const { workSec, breakSec } = getPomoDurations();
    const wasRunning = pomo.running;
    clearPomoInterval();
    if (pomo.phase === "focus") {
        if (completed && pomo.taskId) {
            tasksMod.incrementTaskPomo(pomo.taskId, pomo.originDate);
            playPomoChime();
            showToast(`Completed focus session on "${pomo.taskTitle}". Time for a break.`);
        }
        pomo.phase = "break";
        pomo.remainingSec = breakSec;
        if (wasRunning) {
            pomo.endTimeMs = Date.now() + breakSec * 1000;
            startPomoInterval();
        } else {
            pomo.endTimeMs = 0;
        }
    } else {
        if (completed) {
            playPomoChime();
            showToast("Break finished. Ready to focus again.");
        }
        pomo.phase = "focus";
        pomo.remainingSec = workSec;
        pomo.endTimeMs = 0;
        pomo.running = false;
    }
    persistPomoState();
    renderPomoBar();
}

function tickPomodoro() {
    if (!pomo.running || !pomo.endTimeMs) return;
    const remaining = computePomoRemainingSec(pomo.endTimeMs);
    if (remaining > 0) {
        pomo.remainingSec = remaining;
        updatePomoCountdownDisplay();
        return;
    }
    clearPomoInterval();
    pomo.remainingSec = 0;
    pomo.endTimeMs = 0;
    advancePomoPhase(true);
}

function startPomodoro(task, originDate) {
    const { workSec } = getPomoDurations();
    clearPomoInterval();
    pomo.taskId = task.id;
    pomo.originDate = originDate;
    pomo.taskTitle = task.title;
    pomo.phase = "focus";
    pomo.remainingSec = workSec;
    pomo.endTimeMs = Date.now() + workSec * 1000;
    pomo.running = true;
    startPomoInterval();
    persistPomoState();
    renderPomoBar();
}

function togglePomodoroPause() {
    if (!pomo.taskId) return;
    if (pomo.running) {
        pomo.remainingSec = pomo.endTimeMs ? computePomoRemainingSec(pomo.endTimeMs) : pomo.remainingSec;
        pomo.endTimeMs = 0;
        pomo.running = false;
        clearPomoInterval();
    } else {
        const secs = Math.max(1, pomo.remainingSec || 1);
        pomo.remainingSec = secs;
        pomo.endTimeMs = Date.now() + secs * 1000;
        pomo.running = true;
        startPomoInterval();
    }
    persistPomoState();
    renderPomoBar();
}

function restorePomodoroState() {
    try {
        const raw = localStorage.getItem(APP_KEYS.POMO);
        if (!raw) return;
        const saved = JSON.parse(raw);
        if (!saved || !saved.taskId) return;
        pomo.taskId = String(saved.taskId);
        pomo.originDate = typeof saved.originDate === "string" ? saved.originDate : "";
        pomo.taskTitle = typeof saved.taskTitle === "string" ? saved.taskTitle : "";
        pomo.phase = saved.phase === "break" ? "break" : "focus";

        if (saved.running && Number(saved.endTimeMs) > 0) {
            const remaining = computePomoRemainingSec(Number(saved.endTimeMs));
            if (remaining > 0) {
                pomo.remainingSec = remaining;
                pomo.endTimeMs = Number(saved.endTimeMs);
                pomo.running = true;
                startPomoInterval();
                renderPomoBar();
                return;
            }
            const { workSec, breakSec } = getPomoDurations();
            pomo.running = false;
            pomo.endTimeMs = 0;
            if (pomo.phase === "focus") {
                tasksMod.incrementTaskPomo(pomo.taskId, pomo.originDate);
                pomo.phase = "break";
                pomo.remainingSec = breakSec;
            } else {
                pomo.phase = "focus";
                pomo.remainingSec = workSec;
            }
            persistPomoState();
            renderPomoBar();
            return;
        }

        const savedRem = Math.max(1, Math.floor(Number(saved.remainingSec) || getPomoDurations().workSec));
        pomo.remainingSec = savedRem;
        pomo.endTimeMs = 0;
        pomo.running = false;
        renderPomoBar();
    } catch (_) {
        // Ignore corrupted timer persistence
    }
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
    if (dom.mobileNavDropdown) {
        for (const tab of dom.mobileNavDropdown.querySelectorAll(".nav-tab")) {
            const active = tab.dataset.view === state.activeView;
            tab.classList.toggle("is-active", active);
            tab.setAttribute("aria-checked", active ? "true" : "false");
            if (active) tab.setAttribute("aria-current", "page");
            else tab.removeAttribute("aria-current");
        }
    }

    if (isPlanner) {
        if (!plannerMod) {
            renderPlannerSkeleton();
        }
        const mod = await ensurePlannerMod();
        if (state.activeView !== "planner") return;
        mod.renderPlanner();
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
    const accent = s.accent || "blue";
    if (accent === "blue") {
        document.documentElement.removeAttribute("data-accent");
    } else {
        document.documentElement.setAttribute("data-accent", accent);
    }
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

    if (dom.mobileSearchBtn && dom.searchBox) {
        dom.mobileSearchBtn.addEventListener("click", () => {
            const nextOpen = !dom.searchBox.classList.contains("is-open");
            dom.searchBox.classList.toggle("is-open", nextOpen);
            dom.mobileSearchBtn.setAttribute("aria-expanded", nextOpen ? "true" : "false");
            if (nextOpen && dom.searchInput) {
                dom.searchInput.focus();
            }
        });
    }

    if (dom.mobileMenuBtn && dom.mobileNavDropdown) {
        dom.mobileMenuBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            if (isMobileMenuOpen()) {
                closeMobileMenu({ returnFocus: true });
            } else {
                openMobileMenu();
            }
        });

        dom.mobileNavDropdown.addEventListener("click", (e) => {
            const tab = e.target.closest(".nav-tab");
            if (tab && tab.dataset.view) {
                closeMobileMenu({ returnFocus: false });
                switchView(tab.dataset.view);
                return;
            }
            if (e.target.closest("#mobile-menu-settings-btn")) {
                closeMobileMenu({ returnFocus: false });
                openSettingsModal();
            }
        });

        document.addEventListener("click", (e) => {
            if (!isMobileMenuOpen()) return;
            if (!dom.mobileNavDropdown.contains(e.target) && !dom.mobileMenuBtn.contains(e.target)) {
                closeMobileMenu({ returnFocus: false });
            }
        });
    }

    tasksMod.bindTaskEvents();
    calendarMod.bindCalendarEvents();

    if (dom.pomoToggleBtn) dom.pomoToggleBtn.addEventListener("click", togglePomodoroPause);
    if (dom.pomoSkipBtn) {
        dom.pomoSkipBtn.addEventListener("click", () => {
            if (!pomo.taskId) return;
            advancePomoPhase(false);
        });
    }
    if (dom.pomoStopBtn) dom.pomoStopBtn.addEventListener("click", stopPomodoro);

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
                state.activePlanId = state.plans.length > 0 ? state.plans[0].id : null;
                tasksMod.markDirty();
                const dateCount = tasksMod.getAllDateKeys().length;
                const rolled = tasksMod.rolloverUnfinishedPastTasks(getTodayKey());
                applySettings();
                updateNavBadge();
                ExtensionBridge.updateBadge();
                if (state.activeView === "planner") {
                    const mod = await ensurePlannerMod();
                    mod.renderPlanner();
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
            if (isMobileMenuOpen()) {
                closeMobileMenu({ returnFocus: true });
                return;
            }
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
            triggerFocusSync();
        }
    });

    window.addEventListener("focus", triggerFocusSync);

    window.addEventListener("online", triggerFocusSync);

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
    tasksMod.markDirty();

    applySettings();
    updateNavBadge();
    ExtensionBridge.updateBadge();
    if (state.activeView === "planner") {
        ensurePlannerMod().then((mod) => mod.renderPlanner());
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
    restorePomodoroState();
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
