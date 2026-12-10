/* ==========================================================================
   FILE: tasks.js
   Task Data Access, Rollover, Quick-Add Composer, and Task List View
   ========================================================================== */

import {
    pad2,
    toDateKey,
    fromDateKey,
    getTodayKey,
    addDays,
    enumerateDateRange,
    formatFullDate,
    formatShortDate,
    formatTime,
    escapeHtml
} from "./dates.js";
import { parseQuickAdd } from "./parser.js";

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
const SHORT_DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function isRepeatingTask(task) {
    return Boolean(task && task.repeat && task.repeat.type && task.repeat.type !== "none");
}

export function matchesRepeatRule(task, originDate, dateKey) {
    if (!isRepeatingTask(task)) return false;
    const start = task.fromDate || originDate;
    if (!start || dateKey < start) return false;
    const { type, days } = task.repeat;
    if (type === "daily") return true;
    const dow = fromDateKey(dateKey).getDay();
    if (type === "weekdays") return dow >= 1 && dow <= 5;
    if (type === "weekly") return dow === fromDateKey(start).getDay();
    if (type === "monthly") {
        const originDay = Number(start.slice(8, 10));
        const dt = fromDateKey(dateKey);
        const maxDay = new Date(dt.getFullYear(), dt.getMonth() + 1, 0).getDate();
        return dt.getDate() === Math.min(originDay, maxDay);
    }
    if (type === "custom") {
        return Array.isArray(days) && days.includes(dow);
    }
    return false;
}

export function formatRepeatLabel(repeat) {
    if (!repeat || !repeat.type || repeat.type === "none") return "";
    if (repeat.type === "daily") return "Daily";
    if (repeat.type === "weekdays") return "Weekdays";
    if (repeat.type === "weekly") return "Weekly";
    if (repeat.type === "monthly") return "Monthly";
    if (repeat.type === "custom" && Array.isArray(repeat.days) && repeat.days.length > 0) {
        return repeat.days.map((d) => SHORT_DAY_NAMES[d]).filter(Boolean).join(", ");
    }
    return "";
}

export function getTagColorIndex(tag) {
    let hash = 0;
    for (let i = 0; i < tag.length; i++) {
        hash = ((hash << 5) - hash + tag.charCodeAt(i)) | 0;
    }
    return Math.abs(hash) % 8;
}

export function parseTagInput(raw) {
    if (!raw || typeof raw !== "string") return [];
    const seen = new Set();
    const tags = [];
    for (const part of raw.split(/[\s,]+/)) {
        const clean = part.trim().replace(/^#+/, "").toLowerCase();
        if (!clean || seen.has(clean)) continue;
        seen.add(clean);
        tags.push(clean);
    }
    return tags;
}

const PRIO_RANK = { high: 0, medium: 1, low: 2 };

export function matchesSearchFilters(task, dateKey, query, filters = {}) {
    const q = (query || "").trim().toLowerCase();
    if (q) {
        const titleMatch = task.title.toLowerCase().includes(q);
        const notesMatch = task.notes && task.notes.toLowerCase().includes(q);
        const subMatch =
            Array.isArray(task.subtasks) &&
            task.subtasks.some((st) => st.title.toLowerCase().includes(q));
        const tagMatch =
            Array.isArray(task.tags) &&
            task.tags.some((tg) => tg.toLowerCase().includes(q));
        if (!titleMatch && !notesMatch && !subMatch && !tagMatch) return false;
    }
    if (filters.tag) {
        if (!Array.isArray(task.tags) || !task.tags.includes(filters.tag)) return false;
    }
    if (filters.priority && task.priority !== filters.priority) {
        return false;
    }
    if (filters.status === "active" && task.done) return false;
    if (filters.status === "completed" && !task.done) return false;
    if (filters.from && dateKey < filters.from) return false;
    if (filters.to && dateKey > filters.to) return false;
    return true;
}

export function sortTasks(tasksArray, sortBy = "time") {
    if (sortBy === "manual") return [...tasksArray];
    return tasksArray
        .map((task, idx) => ({ task, idx }))
        .sort((a, b) => {
            if (sortBy === "priority") {
                const pa = PRIO_RANK[a.task.priority] ?? 1;
                const pb = PRIO_RANK[b.task.priority] ?? 1;
                return (pa - pb) || (a.idx - b.idx);
            }
            if (sortBy === "title") {
                return a.task.title.localeCompare(b.task.title) || (a.idx - b.idx);
            }
            // Default: "time"
            const ta = a.task.time || "";
            const tb = b.task.time || "";
            if (ta && tb) return ta.localeCompare(tb) || (a.idx - b.idx);
            if (ta) return -1;
            if (tb) return 1;
            return a.idx - b.idx;
        })
        .map((entry) => entry.task);
}

export function buildMarkdownExport(data, clock24h = false) {
    const lines = ["# Tasks Export", ""];
    const tasksMap = data && data.tasks ? data.tasks : {};
    const notesMap = data && data.settings && data.settings.dailyNotes ? data.settings.dailyNotes : {};
    const dateKeys = [...new Set([
        ...Object.keys(tasksMap).filter((k) => DATE_KEY_RE.test(k)),
        ...Object.keys(notesMap).filter((k) => DATE_KEY_RE.test(k) && notesMap[k])
    ])].sort();

    if (dateKeys.length === 0) {
        lines.push("_No tasks recorded._");
        return lines.join("\n");
    }

    for (const dateKey of dateKeys) {
        const list = Array.isArray(tasksMap[dateKey]) ? tasksMap[dateKey] : [];
        const dayNote = typeof notesMap[dateKey] === "string" ? notesMap[dateKey].trim() : "";
        if (list.length === 0 && !dayNote) continue;
        lines.push(`## ${dateKey} — ${formatFullDate(dateKey)}`);
        if (dayNote) {
            lines.push(`> ${dayNote.replace(/\r?\n/g, "\n> ")}`, "");
        }
        for (const task of list) {
            const check = task.done ? "x" : " ";
            const meta = [];
            if (task.time) meta.push(formatTime(task.time, clock24h));
            if (task.priority && task.priority !== "medium") meta.push(`!${task.priority}`);
            const rep = formatRepeatLabel(task.repeat);
            if (rep) meta.push(`↻ ${rep}`);
            if (Array.isArray(task.tags) && task.tags.length > 0) {
                meta.push(task.tags.map((t) => `#${t}`).join(" "));
            }
            const suffix = meta.length > 0 ? ` (${meta.join(" · ")})` : "";
            lines.push(`- [${check}] ${task.title}${suffix}`);
            if (task.notes) {
                lines.push(`  > ${task.notes.replace(/\r?\n/g, " ")}`);
            }
            if (Array.isArray(task.subtasks)) {
                for (const st of task.subtasks) {
                    lines.push(`  - [${st.done ? "x" : " "}] ${st.title}`);
                }
            }
        }
        lines.push("");
    }
    return lines.join("\n");
}

export function createTasksModule(ctx) {
    const { state, dom } = ctx;

    let tasksRevision = 0;
    let cachedTasksRef = null;
    let cachedRevision = -1;
    let cachedRepeating = [];
    const monthSummaryCache = new Map();
    let lastTagBarSig = null;
    let lastSearchFilterSig = null;
    let cachedSearchMatches = null;
    const enteringTaskIds = new Set();
    let editingSubtaskId = null;
    let editingSubtaskTaskId = null;

    function prefersReducedMotion() {
        return typeof window !== "undefined"
            && typeof window.matchMedia === "function"
            && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    }

    function applyEnterAnimationIfMarked(li, taskId) {
        if (!enteringTaskIds.has(taskId)) return;
        enteringTaskIds.delete(taskId);
        if (prefersReducedMotion()) return;
        li.classList.add("is-entering");
        li.addEventListener("animationend", () => {
            li.classList.remove("is-entering");
        }, { once: true });
    }

    function invalidateTaskCache() {
        tasksRevision += 1;
        monthSummaryCache.clear();
        lastTagBarSig = null;
        lastSearchFilterSig = null;
        cachedSearchMatches = null;
    }

    function getRepeatingIndex() {
        const tasksMap = state.data.tasks;
        if (cachedTasksRef === tasksMap && cachedRevision === tasksRevision) {
            return cachedRepeating;
        }
        const list = [];
        if (tasksMap) {
            for (const [originDate, dayList] of Object.entries(tasksMap)) {
                if (!DATE_KEY_RE.test(originDate) || !Array.isArray(dayList)) continue;
                for (const task of dayList) {
                    if (!isRepeatingTask(task)) continue;
                    const start = task.fromDate || originDate;
                    const startDt = fromDateKey(start);
                    let daysMask = 0;
                    if (task.repeat.type === "custom" && Array.isArray(task.repeat.days)) {
                        for (const d of task.repeat.days) {
                            if (d >= 0 && d <= 6) daysMask |= (1 << d);
                        }
                    }
                    list.push({
                        task,
                        originDate,
                        start,
                        originDow: startDt.getDay(),
                        originDay: Number(start.slice(8, 10)),
                        daysMask
                    });
                }
            }
        }
        cachedTasksRef = tasksMap;
        cachedRevision = tasksRevision;
        cachedRepeating = list;
        return list;
    }

    function matchesRepeatEntryFast(entry, dateKey, dow, year, monthIdx, dayNum) {
        if (dateKey < entry.start) return false;
        const type = entry.task.repeat.type;
        if (type === "daily") return true;
        if (type === "weekdays") return dow >= 1 && dow <= 5;
        if (type === "weekly") return dow === entry.originDow;
        if (type === "monthly") {
            const maxDay = new Date(year, monthIdx + 1, 0).getDate();
            return dayNum === (entry.originDay < maxDay ? entry.originDay : maxDay);
        }
        if (type === "custom") {
            return (entry.daysMask & (1 << dow)) !== 0;
        }
        return false;
    }

    /* -------------------- Data Access Helpers -------------------- */

    function getAllDateKeys() {
        return Object.keys(state.data.tasks || {})
            .filter((k) => DATE_KEY_RE.test(k))
            .sort();
    }

    function getStoredTasksForDate(dateKey) {
        const tasksMap = state.data.tasks || {};
        return Array.isArray(tasksMap[dateKey]) ? tasksMap[dateKey] : [];
    }

    function getTasksForDate(dateKey) {
        const stored = getStoredTasksForDate(dateKey);
        const regular = [];
        for (const t of stored) {
            if (!isRepeatingTask(t)) regular.push(t);
        }

        const repeating = getRepeatingIndex();
        if (repeating.length === 0) return regular;

        const year = Number(dateKey.slice(0, 4));
        const monthIdx = Number(dateKey.slice(5, 7)) - 1;
        const dayNum = Number(dateKey.slice(8, 10));
        const dow = new Date(year, monthIdx, dayNum, 12, 0, 0, 0).getDay();

        for (const entry of repeating) {
            if (matchesRepeatEntryFast(entry, dateKey, dow, year, monthIdx, dayNum)) {
                regular.push({
                    ...entry.task,
                    done: Boolean(entry.task.completedDates && entry.task.completedDates[dateKey]),
                    _originDate: entry.originDate,
                    _isRepeatOccurrence: true
                });
            }
        }
        return regular;
    }

    function getMonthSummaryMap(year, monthIdx, todayKey) {
        const cacheKey = `${year}-${monthIdx}|${todayKey}`;
        const cached = monthSummaryCache.get(cacheKey);
        if (cached && cached.rev === tasksRevision) {
            return cached.map;
        }

        const map = new Map();
        const daysInMonth = new Date(year, monthIdx + 1, 0).getDate();
        const ymPrefix = `${year}-${pad2(monthIdx + 1)}-`;
        const repeating = getRepeatingIndex();

        const dayMeta = [];
        for (let day = 1; day <= daysInMonth; day++) {
            const dateKey = `${ymPrefix}${pad2(day)}`;
            const stored = getStoredTasksForDate(dateKey);
            let count = 0;
            let doneCount = 0;
            for (const t of stored) {
                if (isRepeatingTask(t)) continue;
                count++;
                if (t.done) doneCount++;
            }
            const dow = repeating.length > 0 ? new Date(year, monthIdx, day, 12, 0, 0, 0).getDay() : 0;
            dayMeta.push({ day, dateKey, dow, count, doneCount });
        }

        if (repeating.length > 0) {
            for (const entry of repeating) {
                for (let i = 0; i < dayMeta.length; i++) {
                    const meta = dayMeta[i];
                    if (matchesRepeatEntryFast(entry, meta.dateKey, meta.dow, year, monthIdx, meta.day)) {
                        meta.count++;
                        if (entry.task.completedDates && entry.task.completedDates[meta.dateKey]) {
                            meta.doneCount++;
                        }
                    }
                }
            }
        }

        for (let i = 0; i < dayMeta.length; i++) {
            const meta = dayMeta[i];
            if (meta.count > 0) {
                map.set(meta.dateKey, {
                    count: meta.count,
                    doneCount: meta.doneCount,
                    hasOverdue: meta.dateKey < todayKey && meta.doneCount < meta.count,
                    allDone: meta.doneCount === meta.count
                });
            }
        }

        monthSummaryCache.set(cacheKey, { rev: tasksRevision, map });
        return map;
    }

    const EMPTY_DAY_SUMMARY = Object.freeze({
        count: 0,
        doneCount: 0,
        hasOverdue: false,
        allDone: false
    });

    function getDaySummary(dateKey, todayKey) {
        if (!DATE_KEY_RE.test(dateKey)) return EMPTY_DAY_SUMMARY;
        const year = Number(dateKey.slice(0, 4));
        const monthIdx = Number(dateKey.slice(5, 7)) - 1;
        const map = getMonthSummaryMap(year, monthIdx, todayKey);
        return map.get(dateKey) || EMPTY_DAY_SUMMARY;
    }

    function findTaskSource(taskId, dateKey) {
        const localList = getStoredTasksForDate(dateKey);
        const localIdx = localList.findIndex((t) => t.id === taskId);
        if (localIdx !== -1) {
            return { list: localList, idx: localIdx, task: localList[localIdx], originDate: dateKey };
        }
        for (const entry of getRepeatingIndex()) {
            if (entry.task.id === taskId) {
                const list = getStoredTasksForDate(entry.originDate);
                const idx = list.findIndex((t) => t.id === taskId);
                if (idx !== -1) {
                    return { list, idx, task: list[idx], originDate: entry.originDate };
                }
            }
        }
        return null;
    }

    function setTasksForDate(dateKey, tasksArray) {
        if (!state.data.tasks) state.data.tasks = {};
        if (!tasksArray || tasksArray.length === 0) {
            delete state.data.tasks[dateKey];
        } else {
            state.data.tasks[dateKey] = tasksArray;
        }
        invalidateTaskCache();
    }

    function createTask(dateKey, payload) {
        const todayKey = getTodayKey();
        if (!dateKey || dateKey < todayKey) {
            return null;
        }

        const fromDate = payload.fromDate && payload.fromDate >= todayKey ? payload.fromDate : dateKey;
        const toDate = payload.toDate && payload.toDate >= fromDate ? payload.toDate : fromDate;
        const repeat = payload.repeat && typeof payload.repeat === "object" && payload.repeat.type
            ? {
                type: payload.repeat.type,
                days: Array.isArray(payload.repeat.days) ? [...payload.repeat.days] : []
            }
            : { type: "none", days: [] };

        const task = {
            ...payload,
            id: `t_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            title: payload.title.trim(),
            done: false,
            focused: Boolean(payload.focused),
            priority: payload.priority || "medium",
            time: payload.time || "",
            repeat,
            completedDates: payload.completedDates && typeof payload.completedDates === "object" ? { ...payload.completedDates } : {},
            tags: Array.isArray(payload.tags) ? [...payload.tags] : [],
            fromDate,
            toDate: repeat.type !== "none" ? fromDate : toDate,
            rangeGroupId: repeat.type !== "none" ? "" : (payload.rangeGroupId || ""),
            notes: (payload.notes || "").trim(),
            subtasks: Array.isArray(payload.subtasks) ? payload.subtasks : [],
            planId: payload.planId || "",
            stepId: payload.stepId || ""
        };

        const existing = [...getStoredTasksForDate(dateKey), task];
        setTasksForDate(dateKey, existing);
        ctx.scheduleSave();
        return task;
    }

    function createTaskRange(fromDateKey, toDateKey, payload) {
        const todayKey = getTodayKey();
        const safeFrom = fromDateKey && fromDateKey >= todayKey ? fromDateKey : todayKey;
        const safeTo = toDateKey && toDateKey >= safeFrom ? toDateKey : safeFrom;

        if (payload.repeat && payload.repeat.type && payload.repeat.type !== "none") {
            const single = createTask(safeFrom, {
                ...payload,
                fromDate: safeFrom,
                toDate: safeFrom,
                rangeGroupId: ""
            });
            return single ? [{ task: single, date: safeFrom }] : [];
        }

        const dateKeys = enumerateDateRange(safeFrom, safeTo);
        const rangeGroupId = dateKeys.length > 1
            ? (payload.rangeGroupId || `rg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`)
            : "";

        const created = [];
        for (const dKey of dateKeys) {
            const item = createTask(dKey, {
                ...payload,
                fromDate: safeFrom,
                toDate: safeTo,
                rangeGroupId,
                subtasks: Array.isArray(payload.subtasks)
                    ? payload.subtasks.map((st) => ({
                        id: `st_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
                        title: st.title,
                        done: Boolean(st.done)
                    }))
                    : []
            });
            if (item) {
                created.push({ task: item, date: dKey });
            }
        }
        return created;
    }

    function rolloverUnfinishedPastTasks(todayKey) {
        const allKeys = getAllDateKeys();
        const movedEntries = [];
        const todayList = [...getStoredTasksForDate(todayKey)];

        for (const key of allKeys) {
            if (key >= todayKey) continue;
            const tasks = getStoredTasksForDate(key);
            const unfinished = tasks.filter((t) => !t.done && !isRepeatingTask(t));
            if (unfinished.length === 0) continue;

            const remaining = tasks.filter((t) => t.done || isRepeatingTask(t));
            setTasksForDate(key, remaining);

            for (const task of unfinished) {
                movedEntries.push({ task, fromDate: key });
                if (task.fromDate && task.fromDate < todayKey) {
                    task.fromDate = todayKey;
                }
                if (!task.toDate || task.toDate < todayKey) {
                    task.toDate = todayKey;
                }
                todayList.push(task);
            }
        }

        if (movedEntries.length > 0) {
            setTasksForDate(todayKey, todayList);
            ctx.scheduleSave();
        }

        return movedEntries;
    }

    /* -------------------- Habit Completion Streak -------------------- */

    function getStreaks() {
        const todayKey = getTodayKey();
        const tasksMap = state.data.tasks || {};
        const repeating = getRepeatingIndex();
        const hasRepeating = repeating.length > 0;

        // Compute currentStreak and bestStreak in a single backward 366-day walk using one Date
        let currentStreak = 0;
        let currentBroken = false;
        let bestStreak = 0;
        let currentRun = 0;

        const dt = fromDateKey(todayKey);
        for (let i = 0; i <= 365; i++) {
            const year = dt.getFullYear();
            const monthIdx = dt.getMonth();
            const dayNum = dt.getDate();
            const key = `${year}-${pad2(monthIdx + 1)}-${pad2(dayNum)}`;

            let count = 0;
            let doneCount = 0;
            const stored = tasksMap[key];
            if (Array.isArray(stored)) {
                for (const t of stored) {
                    if (isRepeatingTask(t)) continue;
                    count++;
                    if (t.done) doneCount++;
                }
            }

            if (hasRepeating) {
                const dow = dt.getDay();
                for (const entry of repeating) {
                    if (matchesRepeatEntryFast(entry, key, dow, year, monthIdx, dayNum)) {
                        count++;
                        if (entry.task.completedDates && entry.task.completedDates[key]) {
                            doneCount++;
                        }
                    }
                }
            }

            const dayAllDone = count > 0 && doneCount === count;
            if (dayAllDone) {
                currentRun += 1;
                if (currentRun > bestStreak) bestStreak = currentRun;
                if (!currentBroken) currentStreak += 1;
            } else {
                currentRun = 0;
                // Today incomplete does not break yesterday's streak until we pass today (i > 0)
                if (i > 0) currentBroken = true;
            }

            dt.setDate(dayNum - 1);
        }

        return { currentStreak, bestStreak };
    }

    function calculateCompletionStreak() {
        return getStreaks().currentStreak;
    }

    function calculateBestStreak() {
        return getStreaks().bestStreak;
    }

    /* -------------------- Composer (Quick-Add) -------------------- */

    function setComposerNotesVisible(willShow) {
        dom.composerNotes.hidden = !willShow;
        dom.toggleNotesBtn.textContent = willShow ? "− Note" : "+ Note";
        const chipNoteBtn = document.querySelector('#composer-mobile-chips [data-chip-action="toggle-notes"]');
        if (chipNoteBtn) {
            chipNoteBtn.classList.toggle("is-selected", willShow);
            chipNoteBtn.textContent = willShow ? "− Note" : "+ Note";
        }
        if (willShow) dom.composerNotes.focus();
    }

    function syncMobileComposerChips() {
        const chipsEl = document.getElementById("composer-mobile-chips");
        if (!chipsEl) return;
        const prio = dom.composerPriority ? dom.composerPriority.value : "medium";
        for (const btn of chipsEl.querySelectorAll("[data-chip-priority]")) {
            btn.classList.toggle("is-selected", btn.dataset.chipPriority === prio);
        }
        const todayKey = getTodayKey();
        const tomorrowKey = addDays(todayKey, 1);
        const fromVal = dom.composerFromDate ? dom.composerFromDate.value : todayKey;
        const toVal = dom.composerToDate ? dom.composerToDate.value : fromVal;
        const dateMode = fromVal === todayKey && toVal === todayKey
            ? "today"
            : (fromVal === tomorrowKey && toVal === tomorrowKey ? "tomorrow" : "custom");
        for (const btn of chipsEl.querySelectorAll("[data-chip-date]")) {
            btn.classList.toggle("is-selected", btn.dataset.chipDate === dateMode);
        }
        dom.composerForm.classList.toggle("show-custom-dates", dateMode === "custom");
        const moreBtn = chipsEl.querySelector('[data-chip-action="toggle-more"]');
        if (moreBtn) {
            moreBtn.classList.toggle("is-selected", dom.composerForm.classList.contains("show-more-fields"));
        }
    }

    function openComposer() {
        const todayKey = getTodayKey();
        const isSearching = state.searchQuery.trim().length > 0;
        if (!isSearching && state.selectedDate < todayKey) {
            ctx.showToast("Cannot add tasks to past dates.");
            return;
        }

        const defaultDate = state.selectedDate < todayKey ? todayKey : state.selectedDate;
        const backdrop = document.getElementById("composer-backdrop");
        if (backdrop) backdrop.hidden = false;
        dom.composerForm.hidden = false;
        dom.composerFromDate.min = todayKey;
        dom.composerFromDate.value = defaultDate;
        dom.composerToDate.min = defaultDate;
        dom.composerToDate.value = defaultDate;
        dom.composerPriority.value = (state.data.settings && state.data.settings.defaultPriority) || "medium";
        if (dom.composerTime) dom.composerTime.value = "";
        if (dom.composerRepeat) dom.composerRepeat.value = "none";
        if (dom.composerRepeatDays) {
            dom.composerRepeatDays.hidden = true;
            for (const cb of dom.composerRepeatDays.querySelectorAll("input")) {
                cb.checked = false;
            }
        }
        if (dom.composerTags) dom.composerTags.value = "";
        dom.composerNotes.value = "";
        setComposerNotesVisible(false);
        dom.composerForm.classList.remove("show-more-fields");
        dom.quickParsePreview.replaceChildren();
        syncMobileComposerChips();
        dom.composerTitle.focus();
    }

    function closeComposer() {
        const backdrop = document.getElementById("composer-backdrop");
        if (backdrop) backdrop.hidden = true;
        dom.composerForm.classList.remove("show-custom-dates", "show-more-fields");
        setComposerNotesVisible(false);
        dom.composerForm.hidden = true;
        dom.composerForm.reset();
        dom.quickParsePreview.replaceChildren();
    }

    function updateQuickParsePreview() {
        const raw = dom.composerTitle.value;
        if (!raw.trim()) {
            dom.quickParsePreview.replaceChildren();
            return;
        }
        const baseFrom = dom.composerFromDate.value || state.selectedDate;
        const baseTo = dom.composerToDate.value || baseFrom;
        const parsed = parseQuickAdd(raw, baseFrom, baseTo);
        if (!parsed.hasParsedMeta) {
            dom.quickParsePreview.replaceChildren();
            return;
        }

        const chips = [];
        if (parsed.fromDate !== parsed.toDate) {
            chips.push(`${formatShortDate(parsed.fromDate)} → ${formatShortDate(parsed.toDate)}`);
        } else if (parsed.fromDate !== baseFrom) {
            chips.push(`Date: ${formatShortDate(parsed.fromDate)}`);
        }
        if (parsed.time) {
            const use24h = Boolean(state.data.settings && state.data.settings.clock24h);
            chips.push(`Time: ${formatTime(parsed.time, use24h)}`);
        }
        if (parsed.repeat && parsed.repeat.type !== "none") {
            chips.push(`Repeat: ${formatRepeatLabel(parsed.repeat)}`);
        }
        if (parsed.tags && parsed.tags.length > 0) {
            chips.push(`Tags: ${parsed.tags.map((t) => `#${t}`).join(" ")}`);
        }
        if (parsed.priority) {
            chips.push(`Priority: ${parsed.priority[0].toUpperCase() + parsed.priority.slice(1)}`);
        }

        const frag = document.createDocumentFragment();
        for (const label of chips) {
            const chip = document.createElement("span");
            chip.className = "parse-chip";
            chip.textContent = label;
            frag.appendChild(chip);
        }
        dom.quickParsePreview.replaceChildren(frag);
    }

    /* -------------------- Rendering: Left Task Pane -------------------- */

    function getOverdueSummary() {
        const todayKey = getTodayKey();
        const tasksMap = state.data.tasks || {};
        let count = 0;
        let earliestDate = "";
        for (const [dKey, list] of Object.entries(tasksMap)) {
            if (dKey >= todayKey || !DATE_KEY_RE.test(dKey) || !Array.isArray(list)) continue;
            for (const t of list) {
                if (!t.done && !isRepeatingTask(t)) {
                    count++;
                    if (!earliestDate || dKey < earliestDate) earliestDate = dKey;
                }
            }
        }
        return { count, earliestDate };
    }

    function updateOverdueBanner() {
        if (!dom.overdueBanner) return;
        const { count } = getOverdueSummary();
        if (count === 0) {
            dom.overdueBanner.hidden = true;
            return;
        }
        dom.overdueBanner.hidden = false;
        dom.overdueBannerText.textContent = `${count} overdue task${count === 1 ? "" : "s"} from earlier dates`;
    }

    function updateDailyNotesBox(isSearching, isPastDate) {
        if (!dom.dailyNotesBox || !dom.dailyNotesInput) return;
        if (isSearching) {
            dom.dailyNotesBox.hidden = true;
            return;
        }
        dom.dailyNotesBox.hidden = false;
        const notesMap = (state.data.settings && state.data.settings.dailyNotes) || {};
        const noteText = notesMap[state.selectedDate] || "";
        if (document.activeElement !== dom.dailyNotesInput) {
            dom.dailyNotesInput.value = noteText;
        }
        dom.dailyNotesInput.readOnly = isPastDate;
        if (dom.dailyNotesStatus) {
            dom.dailyNotesStatus.textContent = isPastDate ? "Read-only" : (noteText ? "Saved" : "");
        }
    }

    function updateHeaderAndProgress() {
        updateOverdueBanner();
        const todayKey = getTodayKey();
        const isSearching = state.searchQuery.trim().length > 0;
        const isPastDate = !isSearching && state.selectedDate < todayKey;
        updateDailyNotesBox(isSearching, isPastDate);

        dom.openComposerBtn.hidden = isPastDate;
        if (isPastDate && !dom.composerForm.hidden) {
            closeComposer();
        }

        if (isSearching) {
            dom.selectedDateSubtitle.textContent = "Search Across All Dates";
            dom.selectedDateSubtitle.classList.remove("is-muted");
            dom.selectedDateHeading.textContent = `Results for "${state.searchQuery.trim()}"`;
            dom.moveUnfinishedBtn.hidden = true;
            dom.progressSection.hidden = true;
            if (dom.clearCompletedBtn) dom.clearCompletedBtn.hidden = true;
            return;
        }

        dom.progressSection.hidden = false;
        dom.selectedDateHeading.textContent = formatFullDate(state.selectedDate);

        if (state.selectedDate === todayKey) {
            dom.selectedDateSubtitle.textContent = "Today";
            dom.selectedDateSubtitle.classList.remove("is-muted");
        } else if (state.selectedDate === addDays(todayKey, 1)) {
            dom.selectedDateSubtitle.textContent = "Tomorrow";
            dom.selectedDateSubtitle.classList.remove("is-muted");
        } else if (state.selectedDate > todayKey) {
            const diffDays = Math.round(
                (fromDateKey(state.selectedDate).getTime() - fromDateKey(todayKey).getTime()) / 86400000
            );
            dom.selectedDateSubtitle.textContent = `In ${diffDays} days`;
            dom.selectedDateSubtitle.classList.remove("is-muted");
        } else {
            dom.selectedDateSubtitle.textContent = "Past Date · Read Only";
            dom.selectedDateSubtitle.classList.add("is-muted");
        }

        const tasks = getTasksForDate(state.selectedDate);
        const total = tasks.length;
        const doneCount = tasks.filter((t) => t.done).length;
        const ratio = total > 0 ? doneCount / total : 0;

        dom.progressFill.style.transform = `scaleX(${ratio})`;
        dom.progressLabel.textContent =
            total === 0 ? "No tasks scheduled" : `${doneCount} of ${total} done`;

        const unfinishedCount = total - doneCount;
        if (isPastDate && unfinishedCount > 0) {
            dom.moveUnfinishedBtn.hidden = false;
            dom.moveUnfinishedLabel.textContent = `Move ${unfinishedCount} unfinished to Today`;
        } else {
            dom.moveUnfinishedBtn.hidden = true;
        }

        if (dom.clearCompletedBtn) {
            const hasClearable = getStoredTasksForDate(state.selectedDate).some((t) => !isRepeatingTask(t) && t.done);
            dom.clearCompletedBtn.hidden = !hasClearable;
        }
    }

    const EMPTY_TIPS = [
        'Tip: Try quick-add syntax like "Design review tomorrow 2pm #work !high".',
        "Tip: Press Ctrl+K (or Cmd+K) to jump to any date or add a task fast.",
        "Tip: Drag a task onto any calendar day cell to reschedule it.",
        "Tip: Press ? anytime to view all keyboard shortcuts."
    ];

    function renderEmptyState(isSearching) {
        const todayKey = getTodayKey();
        const isPastDate = !isSearching && state.selectedDate < todayKey;
        let title = "No tasks scheduled for this day.";
        let actionHtml = !isPastDate
            ? `<button class="primary-btn" type="button" data-empty-action="new-task">+ New Task</button>`
            : "";

        if (isSearching) {
            title = "No matching tasks found.";
            actionHtml = "";
        } else if (state.filter === "active") {
            title = "Everything on this day is done.";
            actionHtml = "";
        } else if (state.filter === "completed") {
            title = "No completed tasks yet.";
            actionHtml = "";
        } else if (isPastDate) {
            title = "No tasks recorded on this date.";
            actionHtml = "";
        }

        dom.emptyState.innerHTML = `
          <div class="empty-state-icon" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="9 11 12 14 22 4"></polyline>
              <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"></path>
            </svg>
          </div>
          <p class="empty-state-title">${escapeHtml(title)}</p>
          ${actionHtml}
        `;
    }

    function buildTaskItemElement(task, dateKey, showDateBadge = false) {
        const li = document.createElement("li");
        li.className = `task-item${task.done ? " is-done" : ""}${task.focused ? " is-focused" : ""}`;
        li.dataset.id = task.id;
        li.dataset.date = dateKey;
        li.dataset.priority = task.priority || "medium";
        li.draggable = !showDateBadge && state.editingTaskId !== task.id;

        if (state.editingTaskId === task.id && state.editingTaskDate === dateKey) {
            const todayKey = getTodayKey();
            const currentFrom = task.fromDate || dateKey;
            const currentTo = task.toDate && task.toDate >= currentFrom ? task.toDate : currentFrom;
            const minDateAttr = currentFrom >= todayKey ? `min="${todayKey}"` : "";
            const safeTaskId = escapeHtml(task.id);
            const safeDateKey = escapeHtml(dateKey);
            li.innerHTML = `
            <form class="task-edit-form" data-id="${safeTaskId}" data-date="${safeDateKey}">
              <input class="edit-title-input" name="title" type="text" value="${escapeHtml(task.title)}" required>
              <textarea class="edit-notes-input" name="notes" placeholder="Notes (optional)">${escapeHtml(task.notes || "")}</textarea>
              <div class="composer-meta-row">
                <div class="composer-fields">
                  <div class="date-range-group">
                    <label class="date-pill-label">
                      <span>From</span>
                      <input class="date-pill-input" name="fromDate" type="date" ${minDateAttr} value="${currentFrom}">
                    </label>
                    <span class="date-range-sep" aria-hidden="true">&rarr;</span>
                    <label class="date-pill-label">
                      <span>To</span>
                      <input class="date-pill-input" name="toDate" type="date" min="${currentFrom}" value="${currentTo}">
                    </label>
                  </div>
                  <select class="field-pill" name="priority">
                    <option value="low"${task.priority === "low" ? " selected" : ""}>Low</option>
                    <option value="medium"${task.priority === "medium" ? " selected" : ""}>Medium</option>
                    <option value="high"${task.priority === "high" ? " selected" : ""}>High</option>
                  </select>
                  <input class="field-pill time-pill-input" name="time" type="time" value="${escapeHtml(task.time || "")}" aria-label="Optional time">
                  <select class="field-pill" name="repeatType" aria-label="Repeat">
                    <option value="none"${!task.repeat || task.repeat.type === "none" ? " selected" : ""}>No repeat</option>
                    <option value="daily"${task.repeat && task.repeat.type === "daily" ? " selected" : ""}>Daily</option>
                    <option value="weekdays"${task.repeat && task.repeat.type === "weekdays" ? " selected" : ""}>Weekdays</option>
                    <option value="weekly"${task.repeat && task.repeat.type === "weekly" ? " selected" : ""}>Weekly</option>
                    <option value="monthly"${task.repeat && task.repeat.type === "monthly" ? " selected" : ""}>Monthly</option>
                    <option value="custom"${task.repeat && task.repeat.type === "custom" ? " selected" : ""}>Custom days</option>
                  </select>
                  <input class="field-pill tags-pill-input" name="tags" type="text" placeholder="Tags (work, home)" value="${escapeHtml(Array.isArray(task.tags) ? task.tags.join(", ") : "")}" aria-label="Tags">
                </div>
                <div class="composer-actions">
                  <button class="btn-ghost" type="button" data-action="cancel-edit">Cancel</button>
                  <button class="btn-solid-sm" type="submit">Save</button>
                </div>
              </div>
              <div class="repeat-days-group edit-repeat-days"${task.repeat && task.repeat.type === "custom" ? "" : " hidden"}>
                ${SHORT_DAY_NAMES.map((lbl, idx) => `
                  <label class="repeat-day-chip">
                    <input type="checkbox" name="repeatDays" value="${idx}"${task.repeat && Array.isArray(task.repeat.days) && task.repeat.days.includes(idx) ? " checked" : ""}>
                    <span>${lbl[0]}</span>
                  </label>
                `).join("")}
              </div>
            </form>
          `;
            return li;
        }

        const badges = [];
        if (showDateBadge) {
            badges.push(
                `<button type="button" class="meta-badge meta-badge-link" data-action="jump-date" title="Go to date">${escapeHtml(formatShortDate(dateKey))}</button>`
            );
        }
        if (task.time) {
            const use24h = Boolean(state.data.settings && state.data.settings.clock24h);
            badges.push(
                `<span class="meta-badge meta-badge-time" title="Scheduled time">${escapeHtml(formatTime(task.time, use24h))}</span>`
            );
        }
        const repeatLabel = formatRepeatLabel(task.repeat);
        if (repeatLabel) {
            badges.push(
                `<span class="meta-badge meta-badge-repeat" title="Repeating task">&#8635; ${escapeHtml(repeatLabel)}</span>`
            );
        }
        if (task.fromDate && task.toDate && task.fromDate !== task.toDate) {
            badges.push(
                `<span class="meta-badge" title="Scheduled date range">${escapeHtml(formatShortDate(task.fromDate))} &rarr; ${escapeHtml(formatShortDate(task.toDate))}</span>`
            );
        }
        if (Array.isArray(task.tags)) {
            for (const tag of task.tags) {
                const colorIdx = getTagColorIndex(tag);
                badges.push(
                    `<button type="button" class="meta-badge meta-badge-tag" data-action="filter-tag" data-tag="${escapeHtml(tag)}" title="Filter by #${escapeHtml(tag)}"><span class="tag-dot tag-color-${colorIdx}"></span>${escapeHtml(tag)}</button>`
                );
            }
        }

        const subtasks = Array.isArray(task.subtasks) ? task.subtasks : [];
        const isSubtasksOpen = subtasks.length > 0 || state.expandedSubtasks.has(task.id);
        if (subtasks.length > 0) {
            const doneSubCount = subtasks.filter((s) => s.done).length;
            badges.push(
                `<button type="button" class="meta-badge" data-action="toggle-subtasks" title="Checklist progress">${escapeHtml(String(doneSubCount))}/${escapeHtml(String(subtasks.length))}</button>`
            );
        }

        const safeTaskId = escapeHtml(task.id);
        const safeDateKey = escapeHtml(dateKey);
        const prio = task.priority || "medium";
        const subtasksHtml = isSubtasksOpen
            ? `
            <div class="subtasks-wrap">
              ${subtasks
                .map(
                    (st) => {
                        const isEditingSub = editingSubtaskTaskId === task.id && editingSubtaskId === st.id;
                        if (isEditingSub) {
                            return `
                <div class="subtask-row is-editing${st.done ? " is-done" : ""}" data-subtask-id="${escapeHtml(st.id)}">
                  <input
                    class="subtask-edit-input"
                    type="text"
                    value="${escapeHtml(st.title)}"
                    data-task-id="${safeTaskId}"
                    data-date="${safeDateKey}"
                    data-subtask-id="${escapeHtml(st.id)}"
                    aria-label="Edit subtask title"
                  >
                  <div class="subtask-edit-actions">
                    <button class="subtask-save-btn" type="button" data-action="save-subtask">Save</button>
                    <button class="subtask-cancel-btn" type="button" data-action="cancel-subtask-edit" aria-label="Cancel edit" title="Cancel">
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <line x1="18" y1="6" x2="6" y2="18"></line>
                        <line x1="6" y1="6" x2="18" y2="18"></line>
                      </svg>
                    </button>
                  </div>
                </div>
              `;
                        }
                        return `
                <div class="subtask-row is-clickable${st.done ? " is-done" : ""}" data-subtask-id="${escapeHtml(st.id)}" data-action="toggle-subtask">
                  <button class="subtask-check-btn" type="button" data-action="toggle-subtask" aria-label="${st.done ? "Mark subtask incomplete" : "Mark subtask complete"}">
                    ${st.done
                            ? `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>`
                            : ""
                        }
                  </button>
                  <span class="subtask-title">${escapeHtml(st.title)}</span>
                  <div class="subtask-actions">
                    <button class="subtask-action-btn" type="button" data-action="edit-subtask" aria-label="Edit subtask" title="Edit subtask">
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
                        <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
                      </svg>
                    </button>
                    <button class="subtask-del-btn" type="button" data-action="delete-subtask" aria-label="Remove subtask" title="Remove subtask">
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <line x1="18" y1="6" x2="6" y2="18"></line>
                        <line x1="6" y1="6" x2="18" y2="18"></line>
                      </svg>
                    </button>
                  </div>
                </div>
              `;
                    }
                )
                .join("")}
              <div class="subtask-add-row">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--text-faint)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <line x1="12" y1="5" x2="12" y2="19"></line>
                  <line x1="5" y1="12" x2="19" y2="12"></line>
                </svg>
                <input
                  class="subtask-add-input"
                  type="text"
                  data-task-id="${safeTaskId}"
                  data-date="${safeDateKey}"
                  placeholder="+ Add subtask..."
                  aria-label="Add subtask"
                >
                <button class="subtask-add-btn" type="button" data-action="add-subtask">Add</button>
              </div>
            </div>
          `
            : "";

        li.innerHTML = `
          ${!showDateBadge ? `
          <span class="drag-handle" aria-hidden="true" title="Drag to reorder">
            <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor">
              <circle cx="5.5" cy="3.5" r="1.2"></circle>
              <circle cx="10.5" cy="3.5" r="1.2"></circle>
              <circle cx="5.5" cy="8" r="1.2"></circle>
              <circle cx="10.5" cy="8" r="1.2"></circle>
              <circle cx="5.5" cy="12.5" r="1.2"></circle>
              <circle cx="10.5" cy="12.5" r="1.2"></circle>
            </svg>
          </span>` : ""}
          <button class="task-check-btn" type="button" data-action="toggle" aria-label="${task.done ? "Mark as incomplete" : "Mark as complete"}">
            <svg class="task-check-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <polyline points="20 6 9 17 4 12"></polyline>
            </svg>
          </button>
          <div class="task-body">
            <div class="task-top-line">
              <span class="prio-dot" data-priority="${escapeHtml(prio)}" title="${escapeHtml(prio[0].toUpperCase() + prio.slice(1))} priority"></span>
              <span class="task-title">${escapeHtml(task.title)}</span>
              ${badges.length ? `<span class="task-badges">${badges.join("")}</span>` : ""}
            </div>
            ${task.notes ? `<p class="task-notes">${escapeHtml(task.notes)}</p>` : ""}
            ${subtasksHtml}
          </div>
          <div class="task-actions">
            <button class="row-action-btn${task.focused ? " is-pinned" : ""}" type="button" data-action="toggle-focus" aria-label="${task.focused ? "Unpin from Top 3 Focus" : "Pin to Top 3 Focus"}" title="${task.focused ? "Unpin Focus" : "Pin to Top 3 Focus"}">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="${task.focused ? "currentColor" : "none"}" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon>
              </svg>
            </button>
            <button class="row-action-btn" type="button" data-action="toggle-subtasks" aria-label="Add or toggle subtasks" title="Subtasks">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <line x1="8" y1="6" x2="21" y2="6"></line>
                <line x1="8" y1="12" x2="21" y2="12"></line>
                <line x1="8" y1="18" x2="21" y2="18"></line>
                <line x1="3" y1="6" x2="3.01" y2="6"></line>
                <line x1="3" y1="12" x2="3.01" y2="12"></line>
                <line x1="3" y1="18" x2="3.01" y2="18"></line>
              </svg>
            </button>
            <button class="row-action-btn" type="button" data-action="duplicate" aria-label="Duplicate task" title="Duplicate">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
                <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
              </svg>
            </button>
            <button class="row-action-btn" type="button" data-action="copy-to-date" aria-label="Copy to another date" title="Copy to date">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
                <line x1="16" y1="2" x2="16" y2="6"></line>
                <line x1="8" y1="2" x2="8" y2="6"></line>
                <line x1="3" y1="10" x2="21" y2="10"></line>
              </svg>
            </button>
            <button class="row-action-btn" type="button" data-action="edit" aria-label="Edit task" title="Edit">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
                <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
              </svg>
            </button>
            ${!isRepeatingTask(task) && !task.done ? `
            <div class="task-action-menu-wrap">
              <button class="row-action-btn" type="button" data-action="toggle-snooze" aria-label="Snooze task" title="Snooze">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <circle cx="12" cy="12" r="9"></circle>
                  <polyline points="12 7 12 12 15 14"></polyline>
                </svg>
              </button>
              <div class="snooze-popover" hidden>
                <button type="button" class="snooze-option-btn" data-action="snooze-tomorrow">
                  <span>Tomorrow</span>
                  <span class="snooze-option-hint">+1d</span>
                </button>
                <button type="button" class="snooze-option-btn" data-action="snooze-next-week">
                  <span>Next week</span>
                  <span class="snooze-option-hint">+7d</span>
                </button>
              </div>
            </div>` : ""}
            <button class="row-action-btn is-danger" type="button" data-action="delete" aria-label="Delete task" title="Delete">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <polyline points="3 6 5 6 21 6"></polyline>
                <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path>
                <path d="M10 11v6"></path>
                <path d="M14 11v6"></path>
              </svg>
            </button>
          </div>
        `;
        return li;
    }

    function getAllTags() {
        const tagSet = new Set();
        const tasksMap = state.data.tasks || {};
        for (const list of Object.values(tasksMap)) {
            if (!Array.isArray(list)) continue;
            for (const task of list) {
                if (Array.isArray(task.tags)) {
                    for (const tag of task.tags) {
                        if (tag) tagSet.add(tag);
                    }
                }
            }
        }
        return [...tagSet].sort();
    }

    function renderTagFilterBar() {
        if (!dom.tagFilterBar) return;
        const allTags = getAllTags();
        if (state.activeTag && !allTags.includes(state.activeTag)) {
            state.activeTag = "";
        }
        const sig = `${allTags.join(",")}|${state.activeTag}`;
        if (sig === lastTagBarSig) return;
        lastTagBarSig = sig;

        if (allTags.length === 0) {
            dom.tagFilterBar.hidden = true;
            dom.tagFilterBar.replaceChildren();
            return;
        }
        dom.tagFilterBar.hidden = false;
        const frag = document.createDocumentFragment();

        const allBtn = document.createElement("button");
        allBtn.type = "button";
        allBtn.className = `tag-filter-pill${!state.activeTag ? " is-active" : ""}`;
        allBtn.dataset.tag = "";
        allBtn.textContent = "All tags";
        frag.appendChild(allBtn);

        for (const tag of allTags) {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = `tag-filter-pill${state.activeTag === tag ? " is-active" : ""}`;
            btn.dataset.tag = tag;
            btn.innerHTML = `<span class="tag-dot tag-color-${getTagColorIndex(tag)}"></span><span>${escapeHtml(tag)}</span>`;
            frag.appendChild(btn);
        }

        dom.tagFilterBar.replaceChildren(frag);
    }

    function matchesCurrentFilter(task) {
        if (state.activeTag) {
            if (!Array.isArray(task.tags) || !task.tags.includes(state.activeTag)) {
                return false;
            }
        }
        if (state.filter === "active") return !task.done;
        if (state.filter === "completed") return task.done;
        return true;
    }

    function updateFilterCounts(tasksArray) {
        let active = 0;
        let completed = 0;
        for (const t of tasksArray) {
            if (t.done) completed++;
            else active++;
        }
        dom.countAll.textContent = String(tasksArray.length);
        dom.countActive.textContent = String(active);
        dom.countCompleted.textContent = String(completed);
    }

    function renderSearchFiltersBar(isSearching) {
        if (!dom.searchFiltersBar) return;
        dom.searchFiltersBar.hidden = !isSearching;
        if (!isSearching) return;

        if (dom.searchFilterTag) {
            const currentVal = state.searchFilters.tag || "";
            const tags = getAllTags();
            const opts = ['<option value="">All tags</option>'];
            for (const tg of tags) {
                opts.push(`<option value="${escapeHtml(tg)}"${tg === currentVal ? " selected" : ""}>#${escapeHtml(tg)}</option>`);
            }
            dom.searchFilterTag.innerHTML = opts.join("");
        }
        if (dom.searchFilterPriority) dom.searchFilterPriority.value = state.searchFilters.priority || "";
        if (dom.searchFilterStatus) dom.searchFilterStatus.value = state.filter || "all";
        if (dom.searchFilterFrom) dom.searchFilterFrom.value = state.searchFilters.from || "";
        if (dom.searchFilterTo) dom.searchFilterTo.value = state.searchFilters.to || "";
    }

    function findRenderedTaskRow(taskId, dateKey) {
        if (!dom.taskList) return null;
        for (const child of dom.taskList.children) {
            if (!child.classList || !child.classList.contains("task-item")) continue;
            if (child.dataset.id === taskId && (!dateKey || child.dataset.date === dateKey)) {
                return child;
            }
        }
        return null;
    }

    function replaceTaskRow(taskId, dateKey, showDateBadge = false) {
        const existing = findRenderedTaskRow(taskId, dateKey);
        if (!existing) return null;
        const loc = findTaskSource(taskId, dateKey);
        if (!loc) return null;
        const baseTask = loc.task;
        const displayTask = isRepeatingTask(baseTask)
            ? {
                ...baseTask,
                done: Boolean(baseTask.completedDates && baseTask.completedDates[dateKey]),
                _originDate: loc.originDate,
                _isRepeatOccurrence: loc.originDate !== dateKey
            }
            : baseTask;
        const nextRow = buildTaskItemElement(displayTask, dateKey, showDateBadge);
        existing.replaceWith(nextRow);
        return nextRow;
    }

    function renderTaskList() {
        updateHeaderAndProgress();
        renderTagFilterBar();
        const sortBy = (state.data.settings && state.data.settings.sortBy) || "time";
        const query = state.searchQuery.trim().toLowerCase();
        const isSearching = query.length > 0;
        renderSearchFiltersBar(isSearching);
        const frag = document.createDocumentFragment();
        let renderedCount = 0;

        if (isSearching) {
            const sf = state.searchFilters || {};
            const searchSig = `${tasksRevision}|${state.selectedDate}|${query}|${sf.tag || ""}|${sf.priority || ""}|${sf.from || ""}|${sf.to || ""}`;
            let matchingAll;
            if (searchSig === lastSearchFilterSig && cachedSearchMatches) {
                matchingAll = cachedSearchMatches;
            } else {
                matchingAll = [];
                const seenRepeatIds = new Set();
                for (const dateKey of getAllDateKeys()) {
                    const list = getStoredTasksForDate(dateKey);
                    for (const task of list) {
                        if (isRepeatingTask(task)) {
                            if (seenRepeatIds.has(task.id)) continue;
                            seenRepeatIds.add(task.id);
                        }
                        const effectiveDate = isRepeatingTask(task) ? (task.fromDate || dateKey) : dateKey;
                        const displayTask = isRepeatingTask(task)
                            ? { ...task, done: Boolean(task.completedDates && task.completedDates[state.selectedDate]) }
                            : task;
                        if (matchesSearchFilters(displayTask, effectiveDate, query, state.searchFilters)) {
                            matchingAll.push({ task: displayTask, dateKey: effectiveDate });
                        }
                    }
                }
                lastSearchFilterSig = searchSig;
                cachedSearchMatches = matchingAll;
            }

            updateFilterCounts(matchingAll.map((entry) => entry.task));

            for (const entry of matchingAll) {
                if (!matchesCurrentFilter(entry.task)) continue;
                const row = buildTaskItemElement(entry.task, entry.dateKey, true);
                applyEnterAnimationIfMarked(row, entry.task.id);
                frag.appendChild(row);
                renderedCount++;
            }
        } else {
            const list = getTasksForDate(state.selectedDate);
            updateFilterCounts(list);
            const visibleTasks = list.filter(matchesCurrentFilter);
            const pinnedTasks = sortTasks(visibleTasks.filter((t) => t.focused), sortBy);
            const regularTasks = sortTasks(visibleTasks.filter((t) => !t.focused), sortBy);

            if (pinnedTasks.length > 0) {
                const totalPinnedOnDay = list.filter((t) => t.focused).length;
                const focusHeader = document.createElement("li");
                focusHeader.className = "focus-section-header";
                focusHeader.innerHTML = `<span>Top 3 Focus</span><span>${escapeHtml(String(totalPinnedOnDay))}/3 pinned</span>`;
                frag.appendChild(focusHeader);

                for (const task of pinnedTasks) {
                    const row = buildTaskItemElement(task, state.selectedDate, false);
                    applyEnterAnimationIfMarked(row, task.id);
                    frag.appendChild(row);
                    renderedCount++;
                }

                if (regularTasks.length > 0) {
                    const divider = document.createElement("li");
                    divider.className = "focus-divider";
                    divider.setAttribute("aria-hidden", "true");
                    frag.appendChild(divider);
                }
            }

            for (const task of regularTasks) {
                const row = buildTaskItemElement(task, state.selectedDate, false);
                applyEnterAnimationIfMarked(row, task.id);
                frag.appendChild(row);
                renderedCount++;
            }
        }

        enteringTaskIds.clear();
        dom.taskList.replaceChildren(frag);
        dom.emptyState.hidden = renderedCount > 0;
        if (renderedCount === 0) {
            renderEmptyState(isSearching);
        }
    }

    /* -------------------- Task Event Listeners -------------------- */

    function bindTaskEvents() {
        dom.filterGroup.addEventListener("click", (e) => {
            const btn = e.target.closest(".filter-btn");
            if (!btn || !btn.dataset.filter) return;
            state.filter = btn.dataset.filter;
            for (const tab of dom.filterGroup.querySelectorAll(".filter-btn")) {
                const active = tab === btn;
                tab.classList.toggle("is-active", active);
                tab.setAttribute("aria-selected", active ? "true" : "false");
            }
            renderTaskList();
        });

        if (dom.searchFilterTag) {
            dom.searchFilterTag.addEventListener("change", () => {
                state.searchFilters.tag = dom.searchFilterTag.value;
                renderTaskList();
            });
        }
        if (dom.searchFilterPriority) {
            dom.searchFilterPriority.addEventListener("change", () => {
                state.searchFilters.priority = dom.searchFilterPriority.value;
                renderTaskList();
            });
        }
        if (dom.searchFilterStatus) {
            dom.searchFilterStatus.addEventListener("change", () => {
                state.filter = dom.searchFilterStatus.value;
                for (const tab of dom.filterGroup.querySelectorAll(".filter-btn")) {
                    const active = tab.dataset.filter === state.filter;
                    tab.classList.toggle("is-active", active);
                    tab.setAttribute("aria-selected", active ? "true" : "false");
                }
                renderTaskList();
            });
        }
        if (dom.searchFilterFrom) {
            dom.searchFilterFrom.addEventListener("change", () => {
                state.searchFilters.from = dom.searchFilterFrom.value;
                renderTaskList();
            });
        }
        if (dom.searchFilterTo) {
            dom.searchFilterTo.addEventListener("change", () => {
                state.searchFilters.to = dom.searchFilterTo.value;
                renderTaskList();
            });
        }
        if (dom.searchFilterReset) {
            dom.searchFilterReset.addEventListener("click", () => {
                state.searchFilters = { tag: "", priority: "", from: "", to: "" };
                state.filter = "all";
                for (const tab of dom.filterGroup.querySelectorAll(".filter-btn")) {
                    const active = tab.dataset.filter === "all";
                    tab.classList.toggle("is-active", active);
                    tab.setAttribute("aria-selected", active ? "true" : "false");
                }
                renderTaskList();
            });
        }

        if (dom.tagFilterBar) {
            dom.tagFilterBar.addEventListener("click", (e) => {
                const pill = e.target.closest(".tag-filter-pill");
                if (!pill) return;
                const tag = pill.dataset.tag || "";
                state.activeTag = state.activeTag === tag ? "" : tag;
                renderTaskList();
            });
        }

        if (dom.dailyNotesInput) {
            dom.dailyNotesInput.addEventListener("input", () => {
                const todayKey = getTodayKey();
                if (state.selectedDate < todayKey) return;
                if (!state.data.settings) state.data.settings = {};
                if (!state.data.settings.dailyNotes || typeof state.data.settings.dailyNotes !== "object") {
                    state.data.settings.dailyNotes = {};
                }
                const val = dom.dailyNotesInput.value;
                if (val.trim()) {
                    state.data.settings.dailyNotes[state.selectedDate] = val;
                    if (dom.dailyNotesStatus) dom.dailyNotesStatus.textContent = "Saved";
                } else {
                    delete state.data.settings.dailyNotes[state.selectedDate];
                    if (dom.dailyNotesStatus) dom.dailyNotesStatus.textContent = "";
                }
                ctx.scheduleSave();
            });
        }

        if (dom.taskSortSelect) {
            dom.taskSortSelect.addEventListener("change", () => {
                if (!state.data.settings) state.data.settings = {};
                state.data.settings.sortBy = dom.taskSortSelect.value;
                ctx.scheduleSave();
                renderTaskList();
            });
        }

        if (dom.clearCompletedBtn) {
            dom.clearCompletedBtn.addEventListener("click", () => {
                const dateKey = state.selectedDate;
                const previousList = [...getStoredTasksForDate(dateKey)];
                const cleared = previousList.filter((t) => !isRepeatingTask(t) && t.done);
                if (cleared.length === 0) return;

                const remaining = previousList.filter((t) => isRepeatingTask(t) || !t.done);
                setTasksForDate(dateKey, remaining);
                ctx.scheduleSave();
                renderTaskList();
                ctx.updateCalendarDayIndicator(dateKey);

                ctx.showToast(`Cleared ${cleared.length} completed task${cleared.length === 1 ? "" : "s"}.`, () => {
                    setTasksForDate(dateKey, previousList);
                    ctx.scheduleSave();
                    renderTaskList();
                    ctx.updateCalendarDayIndicator(dateKey);
                    ctx.dismissToast();
                });
            });
        }

        dom.openComposerBtn.addEventListener("click", () => {
            if (dom.composerForm.hidden) {
                openComposer();
            } else {
                dom.composerTitle.focus();
            }
        });

        dom.cancelComposerBtn.addEventListener("click", closeComposer);

        const sheetCloseBtn = document.getElementById("composer-sheet-close");
        if (sheetCloseBtn) sheetCloseBtn.addEventListener("click", closeComposer);

        const composerBackdrop = document.getElementById("composer-backdrop");
        if (composerBackdrop) composerBackdrop.addEventListener("click", closeComposer);

        const mobileChips = document.getElementById("composer-mobile-chips");
        if (mobileChips) {
            mobileChips.addEventListener("click", (e) => {
                const prioChip = e.target.closest("[data-chip-priority]");
                if (prioChip && dom.composerPriority) {
                    dom.composerPriority.value = prioChip.dataset.chipPriority;
                    syncMobileComposerChips();
                    return;
                }
                const dateChip = e.target.closest("[data-chip-date]");
                if (dateChip) {
                    const todayKey = getTodayKey();
                    const mode = dateChip.dataset.chipDate;
                    if (mode === "today") {
                        dom.composerFromDate.value = todayKey;
                        dom.composerToDate.min = todayKey;
                        dom.composerToDate.value = todayKey;
                    } else if (mode === "tomorrow") {
                        const tmrw = addDays(todayKey, 1);
                        dom.composerFromDate.value = tmrw;
                        dom.composerToDate.min = tmrw;
                        dom.composerToDate.value = tmrw;
                    } else if (mode === "custom") {
                        const willOpen = !dom.composerForm.classList.contains("show-custom-dates");
                        dom.composerForm.classList.toggle("show-custom-dates", willOpen);
                        if (willOpen && dom.composerFromDate) dom.composerFromDate.focus();
                        return;
                    }
                    syncMobileComposerChips();
                    return;
                }
                const actionChip = e.target.closest("[data-chip-action]");
                if (actionChip) {
                    const chipAction = actionChip.dataset.chipAction;
                    if (chipAction === "toggle-notes") {
                        setComposerNotesVisible(dom.composerNotes.hidden);
                    } else if (chipAction === "toggle-more") {
                        const willExpand = !dom.composerForm.classList.contains("show-more-fields");
                        dom.composerForm.classList.toggle("show-more-fields", willExpand);
                        actionChip.classList.toggle("is-selected", willExpand);
                    }
                }
            });
        }
        if (dom.composerPriority) dom.composerPriority.addEventListener("change", syncMobileComposerChips);
        if (dom.composerFromDate) dom.composerFromDate.addEventListener("change", syncMobileComposerChips);
        if (dom.composerToDate) dom.composerToDate.addEventListener("change", syncMobileComposerChips);

        if (dom.emptyState) {
            dom.emptyState.addEventListener("click", (e) => {
                if (e.target.closest('[data-empty-action="new-task"]')) {
                    openComposer();
                }
            });
        }

        dom.toggleNotesBtn.addEventListener("click", () => {
            setComposerNotesVisible(dom.composerNotes.hidden);
        });

        dom.composerTitle.addEventListener("input", updateQuickParsePreview);

        if (dom.composerRepeat) {
            dom.composerRepeat.addEventListener("change", () => {
                if (dom.composerRepeatDays) {
                    dom.composerRepeatDays.hidden = dom.composerRepeat.value !== "custom";
                }
            });
        }

        dom.composerFromDate.addEventListener("change", () => {
            const todayKey = getTodayKey();
            let fromVal = dom.composerFromDate.value || todayKey;
            if (fromVal < todayKey) {
                fromVal = todayKey;
                dom.composerFromDate.value = todayKey;
                ctx.showToast("Cannot schedule tasks on past dates.");
            }
            dom.composerToDate.min = fromVal;
            if (!dom.composerToDate.value || dom.composerToDate.value < fromVal) {
                dom.composerToDate.value = fromVal;
            }
            updateQuickParsePreview();
        });

        dom.composerToDate.addEventListener("change", () => {
            const todayKey = getTodayKey();
            const minFrom = dom.composerFromDate.value >= todayKey ? dom.composerFromDate.value : todayKey;
            if (!dom.composerToDate.value || dom.composerToDate.value < minFrom) {
                dom.composerToDate.value = minFrom;
                ctx.showToast("To date cannot be earlier than From date.");
            }
            updateQuickParsePreview();
        });

        dom.composerForm.addEventListener("submit", (e) => {
            e.preventDefault();
            const rawTitle = dom.composerTitle.value.trim();
            if (!rawTitle) return;

            const todayKey = getTodayKey();
            const explicitFrom = dom.composerFromDate.value || state.selectedDate;
            const explicitTo = dom.composerToDate.value || explicitFrom;

            if (explicitFrom < todayKey || explicitTo < todayKey) {
                ctx.showToast("Cannot add tasks to past dates.");
                dom.composerFromDate.min = todayKey;
                dom.composerFromDate.value = todayKey;
                dom.composerToDate.min = todayKey;
                dom.composerToDate.value = todayKey;
                return;
            }

            const parsed = parseQuickAdd(rawTitle, explicitFrom, explicitTo);
            const targetFrom = parsed.fromDate >= todayKey ? parsed.fromDate : todayKey;
            const targetTo = parsed.toDate >= targetFrom ? parsed.toDate : targetFrom;
            const finalPriority = parsed.priority || dom.composerPriority.value;
            const finalTime = parsed.time || (dom.composerTime ? dom.composerTime.value : "");
            const inputTags = dom.composerTags ? parseTagInput(dom.composerTags.value) : [];
            const finalTags = [...new Set([...(parsed.tags || []), ...inputTags])];
            const notes = dom.composerNotes.value.trim();

            let finalRepeat = parsed.repeat;
            if (!finalRepeat && dom.composerRepeat && dom.composerRepeat.value !== "none") {
                const repeatType = dom.composerRepeat.value;
                const customDays = repeatType === "custom" && dom.composerRepeatDays
                    ? [...dom.composerRepeatDays.querySelectorAll("input:checked")].map((cb) => Number(cb.value))
                    : [];
                if (repeatType === "custom" && customDays.length === 0) {
                    ctx.showToast("Select at least one day for custom repeat.");
                    return;
                }
                finalRepeat = { type: repeatType, days: customDays };
            }

            const createdEntries = createTaskRange(targetFrom, targetTo, {
                title: parsed.title,
                priority: finalPriority,
                time: finalTime,
                repeat: finalRepeat || { type: "none", days: [] },
                tags: finalTags,
                notes
            });

            for (const entry of createdEntries) {
                if (entry.task && entry.task.id) {
                    enteringTaskIds.add(entry.task.id);
                }
            }

            closeComposer();

            if (finalRepeat && finalRepeat.type !== "none") {
                ctx.renderCalendar();
            } else {
                for (const entry of createdEntries) {
                    ctx.updateCalendarDayIndicator(entry.date);
                }
            }

            if (targetFrom !== state.selectedDate) {
                ctx.selectDate(targetFrom);
            } else {
                renderTaskList();
            }

            if (createdEntries.length > 1) {
                ctx.showToast(`Added across ${createdEntries.length} days (${formatShortDate(targetFrom)} → ${formatShortDate(targetTo)}).`);
            } else if (targetFrom !== state.selectedDate) {
                ctx.showToast(`Added to ${formatShortDate(targetFrom)}.`);
            }
        });

        function commitSubtaskFromInput(input, { refocus = false, rerender = true } = {}) {
            if (!input) return false;
            const title = input.value.trim();
            if (!title) return false;

            const taskId = input.dataset.taskId;
            const dateKey = input.dataset.date;
            const loc = findTaskSource(taskId, dateKey);
            if (!loc) return false;

            input.value = "";
            const task = loc.task;
            if (!Array.isArray(task.subtasks)) task.subtasks = [];
            task.subtasks.push({
                id: `st_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
                title,
                done: false
            });
            state.expandedSubtasks.add(taskId);
            ctx.flushSaveNow();

            if (rerender) {
                const isSearching = Boolean(state.searchQuery.trim());
                const replaced = replaceTaskRow(taskId, dateKey, isSearching);
                if (!replaced) renderTaskList();
                if (refocus) {
                    const targetRow = replaced || findRenderedTaskRow(taskId, dateKey);
                    const nextInput = targetRow ? targetRow.querySelector(".subtask-add-input") : null;
                    if (nextInput) nextInput.focus();
                }
            }
            return true;
        }

        function saveEditedSubtask(input, { rerender = true } = {}) {
            if (!input) return false;
            const taskId = input.dataset.taskId;
            const dateKey = input.dataset.date;
            const subId = input.dataset.subtaskId;
            const nextTitle = input.value.trim();

            editingSubtaskId = null;
            editingSubtaskTaskId = null;

            const loc = findTaskSource(taskId, dateKey);
            if (!loc || !Array.isArray(loc.task.subtasks)) {
                if (rerender) renderTaskList();
                return false;
            }
            const sub = loc.task.subtasks.find((s) => s.id === subId);
            if (sub && nextTitle) {
                sub.title = nextTitle;
                ctx.flushSaveNow();
            }
            if (rerender) {
                const isSearching = Boolean(state.searchQuery.trim());
                if (!replaceTaskRow(taskId, dateKey, isSearching)) {
                    renderTaskList();
                }
            }
            return Boolean(sub && nextTitle);
        }

        dom.taskList.addEventListener("mousedown", (e) => {
            if (e.target.closest('[data-action="add-subtask"], [data-action="save-subtask"], [data-action="cancel-subtask-edit"]')) {
                e.preventDefault();
            }
        });

        dom.taskList.addEventListener("click", (e) => {
            const actionBtn = e.target.closest("[data-action]");
            if (!actionBtn) return;

            const li = actionBtn.closest(".task-item");
            if (!li) return;
            const taskId = li.dataset.id;
            const dateKey = li.dataset.date;
            const action = actionBtn.dataset.action;

            if (action === "jump-date") {
                dom.searchInput.value = "";
                dom.searchClear.classList.remove("is-visible");
                state.searchQuery = "";
                ctx.selectDate(dateKey);
                return;
            }

            if (action === "filter-tag") {
                const tag = actionBtn.dataset.tag || "";
                state.activeTag = state.activeTag === tag ? "" : tag;
                renderTaskList();
                return;
            }

            if (action === "add-subtask") {
                const addInput = li.querySelector(".subtask-add-input");
                commitSubtaskFromInput(addInput, { refocus: true });
                return;
            }

            if (action !== "delete") {
                const pendingSubInput = li.querySelector(".subtask-add-input");
                if (pendingSubInput && pendingSubInput.value.trim()) {
                    commitSubtaskFromInput(pendingSubInput, { rerender: false });
                }
            }

            const loc = findTaskSource(taskId, dateKey);
            if (!loc) return;
            const { list, idx, task: sourceTask, originDate } = loc;

            if (action === "toggle") {
                let nextDone;
                if (isRepeatingTask(sourceTask)) {
                    if (!sourceTask.completedDates || typeof sourceTask.completedDates !== "object") {
                        sourceTask.completedDates = {};
                    }
                    nextDone = !sourceTask.completedDates[dateKey];
                    if (nextDone) sourceTask.completedDates[dateKey] = true;
                    else delete sourceTask.completedDates[dateKey];
                } else {
                    sourceTask.done = !sourceTask.done;
                    nextDone = sourceTask.done;
                }
                ctx.scheduleSave();

                if (state.filter === "all") {
                    li.classList.toggle("is-done", nextDone);
                    actionBtn.setAttribute("aria-label", nextDone ? "Mark as incomplete" : "Mark as complete");
                    if (!state.searchQuery.trim()) {
                        updateFilterCounts(getTasksForDate(state.selectedDate));
                    }
                    updateHeaderAndProgress();
                } else {
                    renderTaskList();
                }

                ctx.updateCalendarDayIndicator(dateKey);
                return;
            }

            if (action === "toggle-focus") {
                if (!sourceTask.focused) {
                    const dayTasks = getTasksForDate(dateKey);
                    const currentFocusedCount = dayTasks.filter((t) => t.focused).length;
                    if (currentFocusedCount >= 3) {
                        ctx.showToast("Top 3 Focus is full — unpin one task first.");
                        return;
                    }
                }
                sourceTask.focused = !sourceTask.focused;
                ctx.scheduleSave();
                renderTaskList();
                return;
            }

            if (action === "toggle-subtasks") {
                if (state.expandedSubtasks.has(taskId)) {
                    state.expandedSubtasks.delete(taskId);
                } else {
                    state.expandedSubtasks.add(taskId);
                }
                const isSearching = Boolean(state.searchQuery.trim());
                const replaced = replaceTaskRow(taskId, dateKey, isSearching);
                if (!replaced) renderTaskList();
                const targetRow = replaced || findRenderedTaskRow(taskId, dateKey);
                const input = targetRow ? targetRow.querySelector(".subtask-add-input") : null;
                if (input) input.focus();
                return;
            }

            if (action === "toggle-subtask") {
                const subRow = actionBtn.closest(".subtask-row");
                if (!subRow || !Array.isArray(sourceTask.subtasks)) return;
                const sub = sourceTask.subtasks.find((s) => s.id === subRow.dataset.subtaskId);
                if (!sub) return;
                sub.done = !sub.done;
                ctx.flushSaveNow();
                if (!replaceTaskRow(taskId, dateKey, Boolean(state.searchQuery.trim()))) {
                    renderTaskList();
                }
                return;
            }

            if (action === "edit-subtask") {
                const subRow = actionBtn.closest(".subtask-row");
                if (!subRow || !Array.isArray(sourceTask.subtasks)) return;
                editingSubtaskId = subRow.dataset.subtaskId;
                editingSubtaskTaskId = taskId;
                const isSearching = Boolean(state.searchQuery.trim());
                const replaced = replaceTaskRow(taskId, dateKey, isSearching);
                if (!replaced) renderTaskList();
                const editInput = (replaced || findRenderedTaskRow(taskId, dateKey) || dom.taskList).querySelector(".subtask-edit-input");
                if (editInput) {
                    editInput.focus();
                    editInput.setSelectionRange(editInput.value.length, editInput.value.length);
                }
                return;
            }

            if (action === "save-subtask") {
                const subRow = actionBtn.closest(".subtask-row");
                const editInput = subRow ? subRow.querySelector(".subtask-edit-input") : null;
                saveEditedSubtask(editInput);
                return;
            }

            if (action === "cancel-subtask-edit") {
                editingSubtaskId = null;
                editingSubtaskTaskId = null;
                if (!replaceTaskRow(taskId, dateKey, Boolean(state.searchQuery.trim()))) {
                    renderTaskList();
                }
                return;
            }

            if (action === "delete-subtask") {
                const subRow = actionBtn.closest(".subtask-row");
                if (!subRow || !Array.isArray(sourceTask.subtasks)) return;
                const removedId = subRow.dataset.subtaskId;
                if (editingSubtaskId === removedId) {
                    editingSubtaskId = null;
                    editingSubtaskTaskId = null;
                }
                sourceTask.subtasks = sourceTask.subtasks.filter((s) => s.id !== removedId);
                ctx.flushSaveNow();
                if (!replaceTaskRow(taskId, dateKey, Boolean(state.searchQuery.trim()))) {
                    renderTaskList();
                }
                return;
            }

            if (action === "duplicate") {
                const todayKey = getTodayKey();
                const targetDate = dateKey >= todayKey ? dateKey : todayKey;
                const copySubtasks = Array.isArray(sourceTask.subtasks)
                    ? sourceTask.subtasks.map((st) => ({
                        id: `st_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
                        title: st.title,
                        done: false
                    }))
                    : [];
                const duplicated = createTask(targetDate, {
                    title: `${sourceTask.title} (copy)`,
                    priority: sourceTask.priority || "medium",
                    time: sourceTask.time || "",
                    tags: Array.isArray(sourceTask.tags) ? [...sourceTask.tags] : [],
                    notes: sourceTask.notes || "",
                    subtasks: copySubtasks,
                    fromDate: targetDate,
                    toDate: targetDate
                });
                if (duplicated) {
                    enteringTaskIds.add(duplicated.id);
                    renderTaskList();
                    ctx.updateCalendarDayIndicator(targetDate);
                    ctx.showToast(targetDate === dateKey ? "Duplicated task." : "Duplicated task to Today.");
                }
                return;
            }

            if (action === "copy-to-date") {
                if (!dom.copyDateBackdrop || !dom.copyDateInput) return;
                const todayKey = getTodayKey();
                const defaultTarget = addDays(dateKey > todayKey ? dateKey : todayKey, 1);
                state.copySource = { task: sourceTask };
                dom.copyDateTaskLabel.textContent = sourceTask.title;
                dom.copyDateInput.min = todayKey;
                dom.copyDateInput.value = defaultTarget;
                dom.copyDateBackdrop.hidden = false;
                dom.copyDateInput.focus();
                return;
            }

            if (action === "edit") {
                editingSubtaskId = null;
                editingSubtaskTaskId = null;
                const prevEditId = state.editingTaskId;
                const prevEditDate = state.editingTaskDate;
                state.editingTaskId = taskId;
                state.editingTaskDate = dateKey;
                const isSearching = Boolean(state.searchQuery.trim());
                if (prevEditId && (prevEditId !== taskId || prevEditDate !== dateKey)) {
                    replaceTaskRow(prevEditId, prevEditDate, isSearching);
                }
                const replaced = replaceTaskRow(taskId, dateKey, isSearching);
                if (!replaced) renderTaskList();
                const titleInput = (replaced || dom.taskList).querySelector(".edit-title-input");
                if (titleInput) {
                    titleInput.focus();
                    titleInput.setSelectionRange(titleInput.value.length, titleInput.value.length);
                }
                return;
            }

            if (action === "cancel-edit") {
                const prevId = state.editingTaskId || taskId;
                const prevDate = state.editingTaskDate || dateKey;
                state.editingTaskId = null;
                state.editingTaskDate = null;
                if (!replaceTaskRow(prevId, prevDate, Boolean(state.searchQuery.trim()))) {
                    renderTaskList();
                }
                return;
            }

            if (action === "toggle-snooze") {
                const wrap = actionBtn.closest(".task-action-menu-wrap");
                const popover = wrap ? wrap.querySelector(".snooze-popover") : null;
                if (!popover) return;
                const willOpen = popover.hidden;
                for (const p of dom.taskList.querySelectorAll(".snooze-popover")) {
                    p.hidden = true;
                }
                popover.hidden = !willOpen;
                return;
            }

            if (action === "snooze-tomorrow" || action === "snooze-next-week") {
                if (isRepeatingTask(sourceTask)) return;
                const todayKey = getTodayKey();
                const baseKey = originDate > todayKey ? originDate : todayKey;
                const delta = action === "snooze-tomorrow" ? 1 : 7;
                const targetDate = addDays(baseKey, delta);
                const label = action === "snooze-tomorrow" ? "Tomorrow" : "Next week";

                const [moved] = list.splice(idx, 1);
                setTasksForDate(originDate, list);
                const movedCopy = {
                    ...moved,
                    fromDate: targetDate,
                    toDate: targetDate,
                    rangeGroupId: ""
                };
                setTasksForDate(targetDate, [...getStoredTasksForDate(targetDate), movedCopy]);
                ctx.scheduleSave();
                renderTaskList();
                ctx.updateCalendarDayIndicator(originDate);
                ctx.updateCalendarDayIndicator(targetDate);

                ctx.showToast(`Snoozed "${moved.title}" to ${label} (${formatShortDate(targetDate)}).`, () => {
                    setTasksForDate(targetDate, getStoredTasksForDate(targetDate).filter((t) => t.id !== movedCopy.id));
                    const restored = [...getStoredTasksForDate(originDate)];
                    restored.splice(Math.min(idx, restored.length), 0, moved);
                    setTasksForDate(originDate, restored);
                    ctx.scheduleSave();
                    renderTaskList();
                    ctx.updateCalendarDayIndicator(originDate);
                    ctx.updateCalendarDayIndicator(targetDate);
                    ctx.dismissToast();
                });
                return;
            }

            if (action === "delete") {
                if (li.classList.contains("is-deleting")) return;
                const wasRepeating = isRepeatingTask(sourceTask);
                const wasFocused = Boolean(sourceTask.focused);
                const [removed] = list.splice(idx, 1);
                setTasksForDate(originDate, list);
                ctx.scheduleSave();
                if (wasRepeating) ctx.renderCalendar();
                else ctx.updateCalendarDayIndicator(originDate);

                ctx.showToast(`Deleted "${removed.title}"`, () => {
                    const current = [...getStoredTasksForDate(originDate)];
                    current.splice(Math.min(idx, current.length), 0, removed);
                    setTasksForDate(originDate, current);
                    ctx.scheduleSave();
                    renderTaskList();
                    if (wasRepeating) ctx.renderCalendar();
                    else ctx.updateCalendarDayIndicator(originDate);
                    ctx.dismissToast();
                });

                if (prefersReducedMotion() || state.editingTaskId === taskId) {
                    renderTaskList();
                    return;
                }

                if (!state.searchQuery.trim()) {
                    updateFilterCounts(getTasksForDate(state.selectedDate));
                }
                updateHeaderAndProgress();
                li.classList.add("is-deleting");

                let finalized = false;
                const finalizeDeleteDom = () => {
                    if (finalized) return;
                    finalized = true;
                    if (li.isConnected) {
                        li.remove();
                    }
                    const remainingRows = dom.taskList.querySelectorAll(".task-item");
                    if (remainingRows.length === 0 || (wasFocused && !dom.taskList.querySelector(".task-item.is-focused"))) {
                        renderTaskList();
                    }
                };

                li.addEventListener("transitionend", (ev) => {
                    if (ev.target === li && ev.propertyName === "opacity") {
                        finalizeDeleteDom();
                    }
                }, { once: true });
                setTimeout(finalizeDeleteDom, 170);
            }
        });

        dom.taskList.addEventListener("change", (e) => {
            const sel = e.target.closest('select[name="repeatType"]');
            if (!sel) return;
            const form = sel.closest(".task-edit-form");
            const daysWrap = form ? form.querySelector(".edit-repeat-days") : null;
            if (daysWrap) {
                daysWrap.hidden = sel.value !== "custom";
            }
        });

        dom.taskList.addEventListener("keydown", (e) => {
            const addInput = e.target.closest(".subtask-add-input");
            if (addInput) {
                if (e.key === "Enter" || e.keyCode === 13) {
                    e.preventDefault();
                    commitSubtaskFromInput(addInput, { refocus: true });
                } else if (e.key === "Escape") {
                    e.preventDefault();
                    e.stopPropagation();
                    addInput.value = "";
                    addInput.blur();
                }
                return;
            }

            const editInput = e.target.closest(".subtask-edit-input");
            if (editInput) {
                if (e.key === "Enter" || e.keyCode === 13) {
                    e.preventDefault();
                    saveEditedSubtask(editInput);
                } else if (e.key === "Escape") {
                    e.preventDefault();
                    e.stopPropagation();
                    const taskId = editInput.dataset.taskId;
                    const dateKey = editInput.dataset.date;
                    editingSubtaskId = null;
                    editingSubtaskTaskId = null;
                    if (!replaceTaskRow(taskId, dateKey, Boolean(state.searchQuery.trim()))) {
                        renderTaskList();
                    }
                }
            }
        });

        dom.taskList.addEventListener("focusout", (e) => {
            const addInput = e.target.closest(".subtask-add-input");
            if (addInput) {
                if (!addInput.value.trim()) return;
                const parentRow = addInput.closest(".task-item");
                if (e.relatedTarget && parentRow && e.relatedTarget.closest && e.relatedTarget.closest(".task-item") === parentRow) {
                    return;
                }
                setTimeout(() => {
                    if (addInput.isConnected && addInput.value.trim()) {
                        commitSubtaskFromInput(addInput, { refocus: false });
                    }
                }, 0);
                return;
            }

            const editInput = e.target.closest(".subtask-edit-input");
            if (editInput) {
                if (e.relatedTarget && e.relatedTarget.closest && e.relatedTarget.closest('[data-action="save-subtask"], [data-action="cancel-subtask-edit"]')) {
                    return;
                }
                const targetSubId = editInput.dataset.subtaskId;
                setTimeout(() => {
                    if (editInput.isConnected && editingSubtaskId === targetSubId) {
                        saveEditedSubtask(editInput);
                    }
                }, 0);
            }
        });

        dom.taskList.addEventListener("submit", (e) => {
            const form = e.target.closest(".task-edit-form");
            if (!form) return;
            e.preventDefault();

            const taskId = form.dataset.id;
            const oldDate = form.dataset.date;
            const newTitle = form.elements.title.value.trim();
            if (!newTitle) return;

            const todayKey = getTodayKey();
            const newFrom = form.elements.fromDate.value || oldDate;
            const rawTo = form.elements.toDate.value || newFrom;
            const newTo = rawTo >= newFrom ? rawTo : newFrom;

            if (newFrom < todayKey && newFrom !== oldDate) {
                ctx.showToast("Cannot move tasks to past dates.");
                form.elements.fromDate.value = oldDate >= todayKey ? oldDate : todayKey;
                return;
            }

            const loc = findTaskSource(taskId, oldDate);
            if (!loc) return;

            const { list: oldList, idx, task: originalTask, originDate } = loc;
            const newPriority = form.elements.priority.value;
            const newTime = form.elements.time ? form.elements.time.value : (originalTask.time || "");
            const newTags = form.elements.tags ? parseTagInput(form.elements.tags.value) : (originalTask.tags || []);
            const newNotes = form.elements.notes.value.trim();

            const repeatType = form.elements.repeatType ? form.elements.repeatType.value : "none";
            const customDays = repeatType === "custom"
                ? [...form.querySelectorAll('input[name="repeatDays"]:checked')].map((cb) => Number(cb.value))
                : [];
            if (repeatType === "custom" && customDays.length === 0) {
                ctx.showToast("Select at least one day for custom repeat.");
                return;
            }
            const nextRepeat = { type: repeatType, days: customDays };

            const affectedDates = new Set([originDate]);

            if (originalTask.rangeGroupId) {
                for (const dKey of getAllDateKeys()) {
                    const dayTasks = getStoredTasksForDate(dKey);
                    const filtered = dayTasks.filter((t) => t.rangeGroupId !== originalTask.rangeGroupId);
                    if (filtered.length !== dayTasks.length) {
                        setTasksForDate(dKey, filtered);
                        affectedDates.add(dKey);
                    }
                }
            } else {
                oldList.splice(idx, 1);
                setTasksForDate(originDate, oldList);
            }

            if (nextRepeat.type !== "none") {
                const updatedRepeatTask = {
                    ...originalTask,
                    title: newTitle,
                    priority: newPriority,
                    time: newTime,
                    repeat: nextRepeat,
                    completedDates: originalTask.completedDates || {},
                    tags: newTags,
                    fromDate: newFrom,
                    toDate: newFrom,
                    rangeGroupId: "",
                    notes: newNotes
                };
                setTasksForDate(newFrom, [...getStoredTasksForDate(newFrom), updatedRepeatTask]);
                state.editingTaskId = null;
                state.editingTaskDate = null;
                ctx.scheduleSave();
                renderTaskList();
                ctx.renderCalendar();
                return;
            }

            const desiredDates = enumerateDateRange(newFrom, newTo);
            const nextGroupId = desiredDates.length > 1
                ? (originalTask.rangeGroupId || `rg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`)
                : "";

            for (const dKey of desiredDates) {
                affectedDates.add(dKey);
                const taskForDay = {
                    ...originalTask,
                    id: dKey === originDate ? originalTask.id : `t_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
                    title: newTitle,
                    priority: newPriority,
                    time: newTime,
                    repeat: { type: "none", days: [] },
                    tags: newTags,
                    fromDate: newFrom,
                    toDate: newTo,
                    rangeGroupId: nextGroupId,
                    notes: newNotes
                };
                setTasksForDate(dKey, [...getStoredTasksForDate(dKey), taskForDay]);
            }

            state.editingTaskId = null;
            state.editingTaskDate = null;
            ctx.scheduleSave();

            const isSearching = Boolean(state.searchQuery.trim());
            const sortBy = (state.data.settings && state.data.settings.sortBy) || "time";
            const sameOrderKeys =
                !isSearching
                && !originalTask.rangeGroupId
                && desiredDates.length === 1
                && newFrom === originDate
                && newFrom === state.selectedDate
                && sortBy === "time"
                && newTime === (originalTask.time || "");
            if (sameOrderKeys && replaceTaskRow(originalTask.id, originDate, false)) {
                renderTagFilterBar();
                updateHeaderAndProgress();
            } else {
                renderTaskList();
            }
            for (const dKey of affectedDates) {
                ctx.updateCalendarDayIndicator(dKey);
            }
        });

        /* Drag-and-Drop Reordering Within a Day */
        dom.taskList.addEventListener("dragstart", (e) => {
            const li = e.target.closest(".task-item");
            if (!li || state.searchQuery.trim() || state.editingTaskId) {
                e.preventDefault();
                return;
            }
            state.draggedTaskId = li.dataset.id;
            state.draggedTaskDate = li.dataset.date;
            li.classList.add("is-dragging");
            if (e.dataTransfer) {
                e.dataTransfer.effectAllowed = "move";
                e.dataTransfer.setData("text/plain", li.dataset.id);
            }
        });

        dom.taskList.addEventListener("dragover", (e) => {
            if (!state.draggedTaskId) return;
            e.preventDefault();
            const li = e.target.closest(".task-item");
            for (const el of dom.taskList.querySelectorAll(".is-drag-over")) {
                el.classList.remove("is-drag-over");
            }
            if (li && li.dataset.id !== state.draggedTaskId) {
                li.classList.add("is-drag-over");
            }
        });

        dom.taskList.addEventListener("drop", (e) => {
            if (!state.draggedTaskId) return;
            e.preventDefault();
            const targetLi = e.target.closest(".task-item");
            const draggedId = state.draggedTaskId;
            state.draggedTaskId = null;
            state.draggedTaskDate = null;

            if (!targetLi || targetLi.dataset.id === draggedId) {
                renderTaskList();
                return;
            }

            const list = [...getStoredTasksForDate(state.selectedDate)];
            const fromIdx = list.findIndex((t) => t.id === draggedId);
            const toIdx = list.findIndex((t) => t.id === targetLi.dataset.id);
            if (fromIdx === -1 || toIdx === -1) {
                renderTaskList();
                return;
            }

            const [moved] = list.splice(fromIdx, 1);
            list.splice(toIdx, 0, moved);
            setTasksForDate(state.selectedDate, list);
            ctx.scheduleSave();
            renderTaskList();
        });

        if (dom.tagFilterBar) {
            dom.tagFilterBar.addEventListener("click", (e) => {
                const pill = e.target.closest(".tag-filter-pill");
                if (!pill) return;
                const tag = pill.dataset.tag || "";
                state.activeTag = state.activeTag === tag ? "" : tag;
                renderTaskList();
            });
        }

        dom.taskList.addEventListener("dragend", () => {
            state.draggedTaskId = null;
            state.draggedTaskDate = null;
            for (const el of dom.taskList.querySelectorAll(".is-dragging, .is-drag-over")) {
                el.classList.remove("is-dragging", "is-drag-over");
            }
            for (const el of dom.calGrid.querySelectorAll(".is-drop-target")) {
                el.classList.remove("is-drop-target");
            }
        });

        /* Move Unfinished Tasks from Past Date to Today */
        dom.moveUnfinishedBtn.addEventListener("click", () => {
            const sourceDate = state.selectedDate;
            const todayKey = getTodayKey();
            if (sourceDate >= todayKey) return;

            const sourceList = getStoredTasksForDate(sourceDate);
            const unfinished = sourceList.filter((t) => !t.done && !isRepeatingTask(t));
            if (unfinished.length === 0) return;

            const remaining = sourceList.filter((t) => t.done || isRepeatingTask(t));
            setTasksForDate(sourceDate, remaining);
            setTasksForDate(todayKey, [...getStoredTasksForDate(todayKey), ...unfinished]);

            ctx.scheduleSave();
            ctx.updateCalendarDayIndicator(sourceDate);
            ctx.updateCalendarDayIndicator(todayKey);
            ctx.selectDate(todayKey);
            ctx.showToast(`Moved ${unfinished.length} unfinished task${unfinished.length > 1 ? "s" : ""} to Today.`);
        });

        if (dom.overdueViewBtn) {
            dom.overdueViewBtn.addEventListener("click", () => {
                const { earliestDate } = getOverdueSummary();
                if (earliestDate) ctx.selectDate(earliestDate);
            });
        }

        if (dom.overdueMoveBtn) {
            dom.overdueMoveBtn.addEventListener("click", () => {
                const todayKey = getTodayKey();
                const moved = rolloverUnfinishedPastTasks(todayKey);
                if (moved.length === 0) return;
                ctx.renderCalendar();
                ctx.selectDate(todayKey);
                ctx.showToast(`Moved ${moved.length} overdue task${moved.length === 1 ? "" : "s"} to Today.`);
            });
        }

        document.addEventListener("click", (e) => {
            if (!e.target.closest(".task-action-menu-wrap")) {
                for (const p of dom.taskList.querySelectorAll(".snooze-popover")) {
                    p.hidden = true;
                }
            }
        });

        if (dom.copyDateBackdrop) {
            dom.copyDateBackdrop.addEventListener("click", (e) => {
                if (e.target === dom.copyDateBackdrop) dom.copyDateBackdrop.hidden = true;
            });
        }
        if (dom.copyDateCloseBtn) {
            dom.copyDateCloseBtn.addEventListener("click", () => {
                dom.copyDateBackdrop.hidden = true;
            });
        }
        if (dom.copyDateForm) {
            dom.copyDateForm.addEventListener("submit", (e) => {
                e.preventDefault();
                if (!state.copySource || !state.copySource.task) return;
                const todayKey = getTodayKey();
                const targetDate = dom.copyDateInput.value;
                if (!targetDate || targetDate < todayKey) {
                    ctx.showToast("Please pick Today or a future date.");
                    return;
                }
                const src = state.copySource.task;
                const copySubtasks = Array.isArray(src.subtasks)
                    ? src.subtasks.map((st) => ({
                        id: `st_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
                        title: st.title,
                        done: false
                    }))
                    : [];
                const copied = createTask(targetDate, {
                    title: src.title,
                    priority: src.priority || "medium",
                    time: src.time || "",
                    tags: Array.isArray(src.tags) ? [...src.tags] : [],
                    notes: src.notes || "",
                    subtasks: copySubtasks,
                    fromDate: targetDate,
                    toDate: targetDate
                });
                dom.copyDateBackdrop.hidden = true;
                state.copySource = null;
                if (copied) {
                    ctx.updateCalendarDayIndicator(targetDate);
                    renderTaskList();
                    ctx.showToast(`Copied "${src.title}" to ${formatShortDate(targetDate)}.`);
                }
            });
        }
    }

    function moveTaskToDate(taskId, sourceDate, targetDate) {
        const todayKey = getTodayKey();
        if (!targetDate || targetDate < todayKey) {
            ctx.showToast("Cannot move tasks to past dates.");
            return false;
        }
        const loc = findTaskSource(taskId, sourceDate);
        if (!loc) return false;
        const { list, idx, task: sourceTask, originDate } = loc;
        if (targetDate === originDate) return false;

        const [moved] = list.splice(idx, 1);
        setTasksForDate(originDate, list);
        const movedCopy = {
            ...moved,
            fromDate: targetDate,
            toDate: targetDate,
            rangeGroupId: ""
        };
        setTasksForDate(targetDate, [...getStoredTasksForDate(targetDate), movedCopy]);
        ctx.scheduleSave();
        renderTaskList();

        const wasRepeating = isRepeatingTask(moved);
        if (wasRepeating) {
            ctx.renderCalendar();
        } else {
            ctx.updateCalendarDayIndicator(originDate);
            ctx.updateCalendarDayIndicator(targetDate);
        }

        ctx.showToast(`Moved "${moved.title}" to ${formatShortDate(targetDate)}.`, () => {
            setTasksForDate(targetDate, getStoredTasksForDate(targetDate).filter((t) => t.id !== movedCopy.id));
            const restored = [...getStoredTasksForDate(originDate)];
            restored.splice(Math.min(idx, restored.length), 0, moved);
            setTasksForDate(originDate, restored);
            ctx.scheduleSave();
            renderTaskList();
            if (wasRepeating) ctx.renderCalendar();
            else {
                ctx.updateCalendarDayIndicator(originDate);
                ctx.updateCalendarDayIndicator(targetDate);
            }
            ctx.dismissToast();
        });
        return true;
    }

    return {
        getAllDateKeys,
        getTasksForDate,
        getDaySummary,
        getMonthSummaryMap,
        getTasksRevision: () => tasksRevision,
        markDirty: invalidateTaskCache,
        setTasksForDate,
        createTask,
        createTaskRange,
        rolloverUnfinishedPastTasks,
        getStreaks,
        calculateCompletionStreak,
        calculateBestStreak,
        moveTaskToDate,
        openComposer,
        closeComposer,
        updateHeaderAndProgress,
        renderTaskList,
        bindTaskEvents
    };
}
