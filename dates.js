/* ==========================================================================
   FILE: dates.js
   Local-timezone-safe date utilities and HTML escaping helper
   ========================================================================== */

export const MONTH_NAMES = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"
];

const FULL_DATE_FMT = new Intl.DateTimeFormat(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric"
});

const SHORT_DATE_FMT = new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric"
});

const fullDateCache = new Map();
const shortDateCache = new Map();
const MAX_FMT_CACHE = 400;

export function pad2(n) {
    return n < 10 ? `0${n}` : `${n}`;
}

export function toDateKey(dateObj) {
    return `${dateObj.getFullYear()}-${pad2(dateObj.getMonth() + 1)}-${pad2(dateObj.getDate())}`;
}

export function fromDateKey(dateKey) {
    return new Date(
        Number(dateKey.slice(0, 4)),
        Number(dateKey.slice(5, 7)) - 1,
        Number(dateKey.slice(8, 10)),
        12, 0, 0, 0
    );
}

export function getTodayKey() {
    return toDateKey(new Date());
}

export function addDays(dateKey, deltaDays) {
    const dt = fromDateKey(dateKey);
    dt.setDate(dt.getDate() + deltaDays);
    return toDateKey(dt);
}

export function addMonthsClamped(dateKey, deltaMonths) {
    const y = Number(dateKey.slice(0, 4));
    const m = Number(dateKey.slice(5, 7));
    const d = Number(dateKey.slice(8, 10));
    const targetYear = y + Math.floor((m - 1 + deltaMonths) / 12);
    const targetMonth = (((m - 1 + deltaMonths) % 12) + 12) % 12;
    const maxDay = new Date(targetYear, targetMonth + 1, 0).getDate();
    return `${targetYear}-${pad2(targetMonth + 1)}-${pad2(Math.min(d, maxDay))}`;
}

export function enumerateDateRange(fromKey, toKey, maxDays = 365) {
    const start = fromKey;
    const end = !toKey || toKey < start ? start : toKey;
    const keys = [];
    const dt = fromDateKey(start);
    for (let i = 0; i < maxDays; i++) {
        const key = toDateKey(dt);
        keys.push(key);
        if (key >= end) break;
        dt.setDate(dt.getDate() + 1);
    }
    return keys;
}

export function formatFullDate(dateKey) {
    let cached = fullDateCache.get(dateKey);
    if (cached !== undefined) return cached;
    cached = FULL_DATE_FMT.format(fromDateKey(dateKey));
    if (fullDateCache.size >= MAX_FMT_CACHE) fullDateCache.clear();
    fullDateCache.set(dateKey, cached);
    return cached;
}

export function formatShortDate(dateKey) {
    let cached = shortDateCache.get(dateKey);
    if (cached !== undefined) return cached;
    cached = SHORT_DATE_FMT.format(fromDateKey(dateKey));
    if (shortDateCache.size >= MAX_FMT_CACHE) shortDateCache.clear();
    shortDateCache.set(dateKey, cached);
    return cached;
}

export function formatTime(timeStr, use24h = false) {
    if (!timeStr || !/^\d{2}:\d{2}$/.test(timeStr)) return "";
    if (use24h) return timeStr;
    const h = Number(timeStr.slice(0, 2));
    const mStr = timeStr.slice(3, 5);
    const period = h >= 12 ? "PM" : "AM";
    const h12 = h % 12 || 12;
    return `${h12}:${mStr} ${period}`;
}

const HTML_ESCAPE_RE = /[&<>"']/;

export function escapeHtml(str) {
    const s = String(str);
    if (!HTML_ESCAPE_RE.test(s)) return s;
    return s
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}
