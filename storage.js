/* ==========================================================================
   FILE: storage.js
   Extension-Ready Async Storage Layer
   Exposes ONLY: load(), save(data), exportData(), importData(json), onExternalChange(callback)
   Data shape: { version: 1, tasks: { "YYYY-MM-DD": [...] }, plans: [], templates: [], testSeries: [], settings: {} }
   ========================================================================== */

const CURRENT_VERSION = 12;
const STORAGE_KEY = "minimalist_todo_data_v2";
const LEGACY_STORAGE_KEY = "minimalist_todo_data_v1";
const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const VALID_PRIORITIES = new Set(["low", "medium", "high"]);
const VALID_REPEAT_TYPES = new Set(["none", "daily", "weekly", "monthly", "weekdays", "custom"]);
const VALID_ACCENTS = new Set(["blue", "emerald", "violet", "amber", "rose", "slate"]);
const VALID_SORT_MODES = new Set(["manual", "priority", "time", "title"]);
const VALID_TEST_STATUS = new Set(["upcoming", "attempted", "analysed"]);
const VALID_MISTAKE_REASONS = new Set(["concept", "silly", "time", "other"]);
const SAFE_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype", "_originDate", "_isRepeatOccurrence"]);

function isValidDateKey(key) {
    if (typeof key !== "string" || !DATE_KEY_RE.test(key)) return false;
    const [y, m, d] = key.split("-").map(Number);
    const dt = new Date(y, m - 1, d, 12, 0, 0, 0);
    return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

function sanitizeId(rawId, prefix) {
    if (typeof rawId === "string" && SAFE_ID_RE.test(rawId)) return rawId;
    return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

function copySafeFields(rawObj) {
    const out = {};
    if (!rawObj || typeof rawObj !== "object" || Array.isArray(rawObj)) return out;
    for (const [k, v] of Object.entries(rawObj)) {
        if (FORBIDDEN_KEYS.has(k)) continue;
        out[k] = v;
    }
    return out;
}

let memoryData = createEmptyDataset();
let lastSerialized = "";
let localWriteSeq = 0;
const lastKeySerialized = new Map();

function hasChromeStorage() {
    return typeof chrome !== "undefined" && Boolean(chrome.storage && chrome.storage.local);
}

const adapter = {
    async get(key) {
        try {
            if (hasChromeStorage()) {
                const result = await chrome.storage.local.get(key);
                return result && Object.prototype.hasOwnProperty.call(result, key) ? result[key] : null;
            }
            const raw = localStorage.getItem(key);
            return raw ? JSON.parse(raw) : null;
        } catch (_) {
            return null;
        }
    },
    async set(key, value, preSerialized = null) {
        const serialized = typeof preSerialized === "string" ? preSerialized : JSON.stringify(value);
        lastKeySerialized.set(key, serialized);
        if (key === STORAGE_KEY) {
            lastSerialized = serialized;
            localWriteSeq += 1;
        }

        if (hasChromeStorage()) {
            await chrome.storage.local.set({ [key]: value });
            return;
        }
        localStorage.setItem(key, serialized);
    },
    async remove(key) {
        lastKeySerialized.delete(key);
        if (key === STORAGE_KEY) {
            lastSerialized = "";
            localWriteSeq += 1;
        }
        if (hasChromeStorage()) {
            await chrome.storage.local.remove(key);
            return;
        }
        localStorage.removeItem(key);
    },
    onKeysChanged(keys, listener) {
        const keySet = new Set(Array.isArray(keys) ? keys : [keys]);
        if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.onChanged) {
            const handler = (changes, areaName) => {
                if (areaName !== "local") return;
                const changedKeys = [];
                for (const key of keySet) {
                    const change = changes[key];
                    if (!change) continue;
                    const incomingSerialized = change.newValue !== undefined ? JSON.stringify(change.newValue) : "";
                    if (incomingSerialized && incomingSerialized === lastKeySerialized.get(key)) {
                        continue;
                    }
                    lastKeySerialized.set(key, incomingSerialized);
                    changedKeys.push(key);
                }
                if (changedKeys.length > 0) listener(changedKeys);
            };
            chrome.storage.onChanged.addListener(handler);
            return () => chrome.storage.onChanged.removeListener(handler);
        }

        const handler = (event) => {
            if (event.storageArea !== localStorage) return;
            if (!keySet.has(event.key)) return;
            if (event.newValue !== null && event.newValue === lastKeySerialized.get(event.key)) {
                return;
            }
            if (event.newValue === null) lastKeySerialized.delete(event.key);
            else lastKeySerialized.set(event.key, event.newValue);
            listener([event.key]);
        };
        window.addEventListener("storage", handler);
        return () => window.removeEventListener("storage", handler);
    },
    onChanged(listener) {
        return adapter.onKeysChanged([STORAGE_KEY], () => listener());
    }
};

function createEmptyDataset() {
    return {
        version: CURRENT_VERSION,
        tasks: {},
        plans: [],
        templates: [],
        testSeries: [],
        settings: sanitizeSettings({})
    };
}

/* Rejects any non-http/https URL (e.g. javascript:, data:, file:, vbscript:) and control characters. */
function normalizeQuickLinkUrl(rawUrl) {
    if (typeof rawUrl !== "string") return "";
    if (/[\u0000-\u001F\u007F]/.test(rawUrl)) return "";
    let trimmed = rawUrl.trim();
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

function sanitizeQuickLinks(rawLinks) {
    if (!Array.isArray(rawLinks)) return [];
    const clean = [];
    for (const item of rawLinks) {
        if (!item || typeof item !== "object") continue;
        const label = typeof item.label === "string" ? item.label.trim() : "";
        const url = normalizeQuickLinkUrl(item.url);
        if (!label || !url) continue;
        clean.push({
            id: sanitizeId(item.id, "ql"),
            label: label.slice(0, 32),
            url
        });
    }
    return clean;
}

function sanitizeDailyNotes(rawNotes) {
    const clean = {};
    if (!rawNotes || typeof rawNotes !== "object" || Array.isArray(rawNotes)) return clean;
    for (const [key, val] of Object.entries(rawNotes)) {
        if (isValidDateKey(key) && typeof val === "string" && val.trim()) {
            clean[key] = val;
        }
    }
    return clean;
}

function sanitizeSettings(raw) {
    const s = copySafeFields(raw);
    return {
        ...s,
        accent: VALID_ACCENTS.has(s.accent) ? s.accent : "rose",
        weekStart: s.weekStart === 1 ? 1 : 0,
        clock24h: Boolean(s.clock24h),
        defaultPriority: VALID_PRIORITIES.has(s.defaultPriority) ? s.defaultPriority : "medium",
        sortBy: VALID_SORT_MODES.has(s.sortBy) ? s.sortBy : "time",
        lastBackupDate: isValidDateKey(s.lastBackupDate) ? s.lastBackupDate : "",
        lastBackupReminderDate: isValidDateKey(s.lastBackupReminderDate) ? s.lastBackupReminderDate : "",
        onboardingDismissed: Boolean(s.onboardingDismissed),
        quickLinks: sanitizeQuickLinks(s.quickLinks),
        dailyNotes: sanitizeDailyNotes(s.dailyNotes)
    };
}

function sanitizeSubtasks(rawList) {
    if (!Array.isArray(rawList)) return [];
    const clean = [];
    for (const s of rawList) {
        if (!s || typeof s !== "object") continue;
        const title = typeof s.title === "string" ? s.title.trim() : "";
        if (!title) continue;
        clean.push({
            id: sanitizeId(s.id, "st"),
            title,
            done: Boolean(s.done)
        });
    }
    return clean;
}

function sanitizeRepeat(rawRepeat) {
    if (!rawRepeat) return { type: "none", days: [] };
    if (typeof rawRepeat === "string") {
        const type = VALID_REPEAT_TYPES.has(rawRepeat) ? rawRepeat : "none";
        return { type, days: [] };
    }
    if (typeof rawRepeat !== "object") return { type: "none", days: [] };
    const type = VALID_REPEAT_TYPES.has(rawRepeat.type) ? rawRepeat.type : "none";
    const days = type === "custom" && Array.isArray(rawRepeat.days)
        ? [...new Set(rawRepeat.days.map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort((a, b) => a - b)
        : [];
    return { type: type === "custom" && days.length === 0 ? "none" : type, days };
}

function sanitizeCompletedDates(rawMap) {
    const clean = {};
    if (!rawMap || typeof rawMap !== "object" || Array.isArray(rawMap)) return clean;
    for (const [k, v] of Object.entries(rawMap)) {
        if (isValidDateKey(k) && v) {
            clean[k] = true;
        }
    }
    return clean;
}

function sanitizeTags(rawTags) {
    if (!Array.isArray(rawTags)) return [];
    const seen = new Set();
    const clean = [];
    for (const item of rawTags) {
        if (typeof item !== "string") continue;
        const tag = item.trim().replace(/^#+/, "").toLowerCase();
        if (!tag || seen.has(tag)) continue;
        seen.add(tag);
        clean.push(tag);
    }
    return clean;
}

function sanitizeTask(raw, fallbackDateKey = "") {
    if (!raw || typeof raw !== "object") return null;
    const title = typeof raw.title === "string" ? raw.title.trim() : "";
    if (!title) return null;

    const rawFrom = isValidDateKey(raw.fromDate)
        ? raw.fromDate
        : fallbackDateKey;
    const rawTo = isValidDateKey(raw.toDate)
        ? raw.toDate
        : rawFrom;
    const normalizedTo = rawFrom && rawTo && rawTo < rawFrom ? rawFrom : rawTo;

    const rawTime = typeof raw.time === "string" && TIME_RE.test(raw.time.trim())
        ? raw.time.trim()
        : "";
    const repeat = sanitizeRepeat(raw.repeat);
    const completedDates = sanitizeCompletedDates(raw.completedDates);
    const tags = sanitizeTags(raw.tags);

    // Preserve unknown extra fields safely (no prototype keys or runtime flags)
    return {
        ...copySafeFields(raw),
        id: sanitizeId(raw.id, "t"),
        title,
        done: Boolean(raw.done),
        focused: Boolean(raw.focused),
        priority: VALID_PRIORITIES.has(raw.priority) ? raw.priority : "medium",
        time: rawTime,
        repeat,
        completedDates,
        tags,
        fromDate: rawFrom,
        toDate: normalizedTo,
        rangeGroupId: typeof raw.rangeGroupId === "string" && SAFE_ID_RE.test(raw.rangeGroupId) ? raw.rangeGroupId : "",
        notes: typeof raw.notes === "string" ? raw.notes : "",
        subtasks: sanitizeSubtasks(raw.subtasks),
        planId: typeof raw.planId === "string" && SAFE_ID_RE.test(raw.planId) ? raw.planId : "",
        stepId: typeof raw.stepId === "string" && SAFE_ID_RE.test(raw.stepId) ? raw.stepId : ""
    };
}

function sanitizePlan(raw) {
    if (!raw || typeof raw !== "object") return null;
    const title = typeof raw.title === "string" ? raw.title.trim() : "";
    const steps = Array.isArray(raw.steps)
        ? raw.steps
            .filter((s) => s && typeof s === "object" && typeof s.title === "string")
            .map((s) => {
                const legacyDate = isValidDateKey(s.date) ? s.date : "";
                const fromDate = isValidDateKey(s.fromDate)
                    ? s.fromDate
                    : legacyDate;
                const rawTo = isValidDateKey(s.toDate)
                    ? s.toDate
                    : fromDate;
                const toDate = fromDate && rawTo && rawTo < fromDate ? fromDate : rawTo;

                const linkedEntries = Array.isArray(s.linkedEntries)
                    ? s.linkedEntries
                        .filter((e) => e && typeof e.taskId === "string" && SAFE_ID_RE.test(e.taskId) && isValidDateKey(e.date))
                        .map((e) => ({ taskId: e.taskId, date: e.date }))
                    : (typeof s.linkedTaskId === "string" && SAFE_ID_RE.test(s.linkedTaskId) && isValidDateKey(s.syncedDate))
                        ? [{ taskId: s.linkedTaskId, date: s.syncedDate }]
                        : [];

                return {
                    id: sanitizeId(s.id, "s"),
                    title: s.title.trim(),
                    fromDate,
                    toDate,
                    priority: VALID_PRIORITIES.has(s.priority) ? s.priority : "medium",
                    linkedEntries
                };
            })
        : [];

    return {
        id: sanitizeId(raw.id, "p"),
        title: title || "Untitled Plan",
        description: typeof raw.description === "string" ? raw.description : "",
        steps
    };
}

function sanitizeTemplate(raw) {
    if (!raw || typeof raw !== "object") return null;
    const title = typeof raw.title === "string" ? raw.title.trim() : "";
    if (!title) return null;

    const steps = Array.isArray(raw.steps)
        ? raw.steps
            .filter((s) => s && typeof s === "object" && typeof s.title === "string" && s.title.trim())
            .map((s) => ({
                title: s.title.trim(),
                dayOffset: Number.isFinite(Number(s.dayOffset)) ? Math.max(0, Math.floor(Number(s.dayOffset))) : 0,
                durationDays: Number.isFinite(Number(s.durationDays)) ? Math.max(1, Math.floor(Number(s.durationDays))) : 1,
                priority: VALID_PRIORITIES.has(s.priority) ? s.priority : "medium"
            }))
        : [];

    return {
        id: sanitizeId(raw.id, "tpl"),
        title,
        description: typeof raw.description === "string" ? raw.description : "",
        steps
    };
}

function cleanStr(v, max, fallback = "") {
    if (typeof v !== "string") return fallback;
    const trimmed = v.trim().slice(0, max);
    return trimmed || fallback;
}

function cleanNum(v, min, max) {
    if (v === null || v === undefined || typeof v === "boolean") return null;
    if (typeof v === "string" && v.trim() === "") return null;
    const n = Number(v);
    if (!Number.isFinite(n)) return null;
    return Math.min(max, Math.max(min, n));
}

function sanitizeMistake(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const text = cleanStr(raw.text, 300, "");
    if (!text) return null;
    return {
        id: sanitizeId(raw.id, "mk"),
        text,
        reason: VALID_MISTAKE_REASONS.has(raw.reason) ? raw.reason : "other",
        fix: cleanStr(raw.fix, 300, "")
    };
}

function sanitizeTest(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const parsedTotal = cleanNum(raw.total, 0.01, 100000);
    const total = parsedTotal !== null ? parsedTotal : 100;
    let obtained = cleanNum(raw.obtained, 0, 100000);
    if (obtained !== null && obtained > total) obtained = total;

    return {
        id: sanitizeId(raw.id, "tt"),
        name: cleanStr(raw.name, 120, "New Test"),
        topic: cleanStr(raw.topic, 200, ""),
        date: isValidDateKey(raw.date) ? raw.date : "",
        status: VALID_TEST_STATUS.has(raw.status) ? raw.status : "upcoming",
        obtained,
        total,
        notes: cleanStr(raw.notes, 2000, ""),
        mistakes: Array.isArray(raw.mistakes)
            ? raw.mistakes.slice(0, 100).map(sanitizeMistake).filter(Boolean)
            : [],
        revisionScheduled: Boolean(raw.revisionScheduled)
    };
}

function sanitizeSubjectTodo(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const text = cleanStr(raw.text, 300, "");
    if (!text) return null;
    const fromTestId = typeof raw.fromTestId === "string" && SAFE_ID_RE.test(raw.fromTestId) ? raw.fromTestId : "";
    return {
        id: sanitizeId(raw.id, "td"),
        text,
        done: Boolean(raw.done),
        fromTestId
    };
}

function sanitizeSyllabusItem(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const title = cleanStr(raw.title, 200, "");
    if (!title) return null;
    return {
        id: sanitizeId(raw.id, "sy"),
        title,
        done: Boolean(raw.done)
    };
}

function sanitizeSubject(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    return {
        id: sanitizeId(raw.id, "sb"),
        name: cleanStr(raw.name, 80, "New Subject"),
        targetPct: cleanNum(raw.targetPct, 0, 100),
        tests: Array.isArray(raw.tests)
            ? raw.tests.slice(0, 200).map(sanitizeTest).filter(Boolean)
            : [],
        todos: Array.isArray(raw.todos)
            ? raw.todos.slice(0, 500).map(sanitizeSubjectTodo).filter(Boolean)
            : [],
        syllabus: Array.isArray(raw.syllabus)
            ? raw.syllabus.slice(0, 500).map(sanitizeSyllabusItem).filter(Boolean)
            : []
    };
}

function sanitizeSeries(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    return {
        id: sanitizeId(raw.id, "ts"),
        name: cleanStr(raw.name, 80, "My Test Series"),
        goalPct: cleanNum(raw.goalPct, 0, 100),
        autoRevision: raw.autoRevision !== false,
        subjects: Array.isArray(raw.subjects)
            ? raw.subjects.slice(0, 50).map(sanitizeSubject).filter(Boolean)
            : []
    };
}

function sanitizeTasksMap(rawTasks) {
    const cleanTasks = {};
    if (!rawTasks || typeof rawTasks !== "object" || Array.isArray(rawTasks)) {
        return cleanTasks;
    }
    for (const [key, list] of Object.entries(rawTasks)) {
        if (!isValidDateKey(key) || !Array.isArray(list)) continue;
        const sanitizedList = list.map((item) => sanitizeTask(item, key)).filter(Boolean);
        if (sanitizedList.length > 0) {
            cleanTasks[key] = sanitizedList;
        }
    }
    return cleanTasks;
}

function migrate(raw) {
    const clean = createEmptyDataset();
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
        return clean;
    }

    const isVersionedFormat = Number.isFinite(raw.version) && raw.version >= 1 &&
        raw.tasks && typeof raw.tasks === "object" && !Array.isArray(raw.tasks);

    if (isVersionedFormat) {
        let working = {
            version: raw.version,
            tasks: sanitizeTasksMap(raw.tasks),
            plans: Array.isArray(raw.plans) ? raw.plans.map(sanitizePlan).filter(Boolean) : [],
            templates: Array.isArray(raw.templates) ? raw.templates.map(sanitizeTemplate).filter(Boolean) : [],
            testSeries: Array.isArray(raw.testSeries) ? raw.testSeries.slice(0, 30).map(sanitizeSeries).filter(Boolean) : [],
            settings: sanitizeSettings(raw.settings)
        };
        // Migrate earlier schema versions to CURRENT_VERSION
        if (working.version < CURRENT_VERSION) {
            working.version = CURRENT_VERSION;
        }
        return working;
    }

    // Legacy v0 format: top-level YYYY-MM-DD keys + _plans / _templates -> v2
    clean.tasks = sanitizeTasksMap(raw);
    clean.plans = Array.isArray(raw._plans) ? raw._plans.map(sanitizePlan).filter(Boolean) : [];
    clean.templates = Array.isArray(raw._templates) ? raw._templates.map(sanitizeTemplate).filter(Boolean) : [];
    return clean;
}

async function load() {
    try {
        const current = await adapter.get(STORAGE_KEY);
        if (current) {
            memoryData = migrate(current);
            lastSerialized = JSON.stringify(memoryData);
            return memoryData;
        }

        const legacy = await adapter.get(LEGACY_STORAGE_KEY);
        if (legacy) {
            memoryData = migrate(legacy);
            await adapter.set(STORAGE_KEY, memoryData);
            return memoryData;
        }

        memoryData = createEmptyDataset();
        return memoryData;
    } catch (err) {
        console.error("Failed to load tasks from storage:", err);
        memoryData = createEmptyDataset();
        return memoryData;
    }
}

async function save(data) {
    try {
        const clean = migrate(data);
        memoryData = clean;
        const serialized = JSON.stringify(clean);
        await adapter.set(STORAGE_KEY, clean, serialized);
        return true;
    } catch (err) {
        console.error("Failed to save tasks to storage:", err);
        return false;
    }
}

function getLastSerialized() {
    return lastSerialized;
}

async function exportData(data = memoryData) {
    const clean = migrate(data);
    return JSON.stringify(clean, null, 2);
}

async function importData(json) {
    const parsed = typeof json === "string" ? JSON.parse(json) : json;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error("Invalid backup format: expected a JSON object.");
    }
    const normalized = migrate(parsed);
    await save(normalized);
    return normalized;
}

function onExternalChange(callback) {
    if (typeof callback !== "function") return () => {};
    return adapter.onChanged(() => {
        callback();
    });
}

export { sanitizePlan, normalizeQuickLinkUrl, adapter as storageAdapter };

export const Storage = Object.freeze({
    load,
    save,
    exportData,
    importData,
    onExternalChange,
    getLastSerialized
});
