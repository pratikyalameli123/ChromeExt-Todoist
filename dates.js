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

export function pad2(n) {
    return n < 10 ? `0${n}` : `${n}`;
}

export function toDateKey(dateObj) {
    return `${dateObj.getFullYear()}-${pad2(dateObj.getMonth() + 1)}-${pad2(dateObj.getDate())}`;
}

export function fromDateKey(dateKey) {
    const [y, m, d] = dateKey.split("-").map(Number);
    return new Date(y, m - 1, d, 12, 0, 0, 0);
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
    const [y, m, d] = dateKey.split("-").map(Number);
    const targetYear = y + Math.floor((m - 1 + deltaMonths) / 12);
    const targetMonth = (((m - 1 + deltaMonths) % 12) + 12) % 12;
    const maxDay = new Date(targetYear, targetMonth + 1, 0).getDate();
    return `${targetYear}-${pad2(targetMonth + 1)}-${pad2(Math.min(d, maxDay))}`;
}

export function enumerateDateRange(fromKey, toKey, maxDays = 365) {
    const start = fromKey;
    const end = !toKey || toKey < start ? start : toKey;
    const keys = [];
    let cursor = start;
    for (let i = 0; i < maxDays; i++) {
        keys.push(cursor);
        if (cursor >= end) break;
        cursor = addDays(cursor, 1);
    }
    return keys;
}

export function formatFullDate(dateKey) {
    return FULL_DATE_FMT.format(fromDateKey(dateKey));
}

export function formatShortDate(dateKey) {
    return SHORT_DATE_FMT.format(fromDateKey(dateKey));
}

export function formatTime(timeStr, use24h = false) {
    if (!timeStr || !/^\d{2}:\d{2}$/.test(timeStr)) return "";
    if (use24h) return timeStr;
    const [hStr, mStr] = timeStr.split(":");
    const h = Number(hStr);
    const period = h >= 12 ? "PM" : "AM";
    const h12 = h % 12 || 12;
    return `${h12}:${mStr} ${period}`;
}

export function escapeHtml(str) {
    return String(str)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}
