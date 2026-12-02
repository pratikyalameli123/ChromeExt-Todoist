/* ==========================================================================
   FILE: parser.js
   Quick-Add Natural Language Parser
   ========================================================================== */

import { pad2, fromDateKey, getTodayKey, addDays } from "./dates.js";

const WEEKDAY_MAP = {
    sunday: 0, sun: 0,
    monday: 1, mon: 1,
    tuesday: 2, tue: 2, tues: 2,
    wednesday: 3, wed: 3,
    thursday: 4, thu: 4, thur: 4, thurs: 4,
    friday: 5, fri: 5,
    saturday: 6, sat: 6
};

const MONTH_MAP = {
    jan: 0, january: 0,
    feb: 1, february: 1,
    mar: 2, march: 2,
    apr: 3, april: 3,
    may: 4,
    jun: 5, june: 5,
    jul: 6, july: 6,
    aug: 7, august: 7,
    sep: 8, sept: 8, september: 8,
    oct: 9, october: 9,
    nov: 10, november: 10,
    dec: 11, december: 11
};

export function resolveDateToken(tokenStr, todayKey) {
    const clean = tokenStr.trim().toLowerCase();
    if (!clean) return null;
    if (clean === "today") return todayKey;
    if (clean === "tomorrow" || clean === "tmr") return addDays(todayKey, 1);
    if (clean === "next week") return addDays(todayKey, 7);

    if (Object.prototype.hasOwnProperty.call(WEEKDAY_MAP, clean)) {
        const targetDow = WEEKDAY_MAP[clean];
        const todayObj = fromDateKey(todayKey);
        let diff = (targetDow - todayObj.getDay() + 7) % 7;
        if (diff === 0) diff = 7;
        return addDays(todayKey, diff);
    }

    const mdMatch = clean.match(
        /^(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2})$/i
    );
    if (mdMatch) {
        const monthIdx = MONTH_MAP[mdMatch[1].toLowerCase()];
        const dayNum = Number(mdMatch[2]);
        if (monthIdx !== undefined && dayNum >= 1 && dayNum <= 31) {
            const now = fromDateKey(todayKey);
            let year = now.getFullYear();
            const isRealDay = (y, mIdx, dNum) => {
                const probe = new Date(y, mIdx, dNum, 12, 0, 0, 0);
                return probe.getFullYear() === y && probe.getMonth() === mIdx && probe.getDate() === dNum;
            };
            if (!isRealDay(year, monthIdx, dayNum)) {
                if (monthIdx === 1 && dayNum === 29 && isRealDay(year + 1, monthIdx, dayNum)) {
                    year += 1;
                } else {
                    return null;
                }
            }
            let candidate = `${year}-${pad2(monthIdx + 1)}-${pad2(dayNum)}`;
            if (candidate < todayKey) {
                year += 1;
                if (!isRealDay(year, monthIdx, dayNum)) return null;
                candidate = `${year}-${pad2(monthIdx + 1)}-${pad2(dayNum)}`;
            }
            return candidate;
        }
    }
    return null;
}

export function parseQuickAdd(rawText, fallbackFromKey, fallbackToKey = fallbackFromKey) {
    let text = rawText.trim();
    const todayKey = getTodayKey();
    let parsedFrom = fallbackFromKey >= todayKey ? fallbackFromKey : todayKey;
    let parsedTo = fallbackToKey >= parsedFrom ? fallbackToKey : parsedFrom;
    let parsedPriority = null;
    let parsedTime = "";
    let parsedRepeat = null;
    const parsedTags = [];
    let hasParsedMeta = false;

    // Hashtag tokens (#work, #errands)
    text = text.replace(/(?:^|\s)#([a-z0-9_-]{1,24})(?=\s|$)/gi, (_, tag) => {
        const clean = tag.toLowerCase();
        if (!parsedTags.includes(clean)) parsedTags.push(clean);
        hasParsedMeta = true;
        return " ";
    });

    // Repeat token ("every day", "daily", "every weekday", "weekdays", "every week", "weekly", "every month", "monthly")
    text = text.replace(
        /(?:^|\s)(every\s+weekday|weekdays|every\s+day|daily|every\s+week|weekly|every\s+month|monthly)(?=\s|$)/i,
        (_, rTok) => {
            const lower = rTok.toLowerCase().replace(/\s+/g, " ");
            if (lower === "every day" || lower === "daily") parsedRepeat = { type: "daily", days: [] };
            else if (lower === "every weekday" || lower === "weekdays") parsedRepeat = { type: "weekdays", days: [] };
            else if (lower === "every week" || lower === "weekly") parsedRepeat = { type: "weekly", days: [] };
            else if (lower === "every month" || lower === "monthly") parsedRepeat = { type: "monthly", days: [] };
            hasParsedMeta = true;
            return " ";
        }
    );

    // Time token ("at 2pm", "at 14:30", "@9:30am", "2:30pm", "14:30")
    text = text.replace(
        /(?:^|\s)(?:at\s+|@)?(?:(\d{1,2})(?::(\d{2}))?\s*(am|pm)|(?:at\s+|@)(\d{1,2})(?::(\d{2}))?)(?=\s|$)/i,
        (match, h12, m12, ampm, hAt, mAt) => {
            if (ampm) {
                let h = Number(h12);
                const m = m12 !== undefined ? Number(m12) : 0;
                if (h < 1 || h > 12 || m < 0 || m > 59) return match;
                const lower = ampm.toLowerCase();
                if (lower === "pm" && h !== 12) h += 12;
                if (lower === "am" && h === 12) h = 0;
                parsedTime = `${pad2(h)}:${pad2(m)}`;
                hasParsedMeta = true;
                return " ";
            }
            if (hAt !== undefined) {
                const h = Number(hAt);
                const m = mAt !== undefined ? Number(mAt) : 0;
                if (h < 0 || h > 23 || m < 0 || m > 59) return match;
                parsedTime = `${pad2(h)}:${pad2(m)}`;
                hasParsedMeta = true;
                return " ";
            }
            return match;
        }
    );

    if (!parsedTime) {
        text = text.replace(/(?:^|\s)([01]?\d|2[0-3]):([0-5]\d)(?=\s|$)/, (_, h24, m24) => {
            parsedTime = `${pad2(Number(h24))}:${m24}`;
            hasParsedMeta = true;
            return " ";
        });
    }

    // Priority token (!high, !medium, !med, !low, p1, p2, p3)
    text = text.replace(/(?:^|\s)(?:!(high|medium|med|low)|p([123]))(?=\s|$)/i, (_, pWord, pNum) => {
        hasParsedMeta = true;
        if (pWord) {
            const w = pWord.toLowerCase();
            parsedPriority = w === "med" ? "medium" : w;
        } else if (pNum) {
            parsedPriority = pNum === "1" ? "high" : pNum === "2" ? "medium" : "low";
        }
        return " ";
    });

    // Date range token ("from today to friday", "tomorrow to monday", "dec 10 to dec 14", "dec 10 - dec 14")
    const dateTokenPattern = "(?:today|tomorrow|tmr|next week|sunday|sun|monday|mon|tuesday|tue|tues|wednesday|wed|thursday|thu|thur|thurs|friday|fri|saturday|sat|(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\s+\\d{1,2})";
    const rangeRegex = new RegExp(
        `(?:^|\\s)(?:from\\s+)?(${dateTokenPattern})\\s*(?:to|through|thru|-)\\s*(${dateTokenPattern})(?=\\s|$)`,
        "i"
    );

    let matchedRange = false;
    text = text.replace(rangeRegex, (_, startTok, endTok) => {
        const d1 = resolveDateToken(startTok, todayKey);
        const d2 = resolveDateToken(endTok, todayKey);
        if (d1 && d2) {
            matchedRange = true;
            hasParsedMeta = true;
            parsedFrom = d1;
            parsedTo = d2 >= d1 ? d2 : d1;
            return " ";
        }
        return _;
    });

    if (!matchedRange) {
        // Single relative date keywords ("today", "tomorrow", "tmr", "next week")
        text = text.replace(/(?:^|\s)(today|tomorrow|tmr|next week)(?=\s|$)/i, (_, kw) => {
            const resolved = resolveDateToken(kw, todayKey);
            if (resolved) {
                hasParsedMeta = true;
                parsedFrom = resolved;
                parsedTo = resolved;
            }
            return " ";
        });

        // Single weekday names ("next friday", "monday", "on wed")
        text = text.replace(
            /(?:^|\s)(?:on\s+|next\s+)?(sunday|sun|monday|mon|tuesday|tue|tues|wednesday|wed|thursday|thu|thur|thurs|friday|fri|saturday|sat)(?=\s|$)/i,
            (_, dayWord) => {
                const resolved = resolveDateToken(dayWord, todayKey);
                if (resolved) {
                    hasParsedMeta = true;
                    parsedFrom = resolved;
                    parsedTo = resolved;
                }
                return " ";
            }
        );

        // Single explicit Month + Day ("dec 15", "january 3")
        text = text.replace(
            /(?:^|\s)(?:on\s+)?((?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+\d{1,2})(?=\s|$)/i,
            (_, mdWord) => {
                const resolved = resolveDateToken(mdWord, todayKey);
                if (resolved) {
                    hasParsedMeta = true;
                    parsedFrom = resolved;
                    parsedTo = resolved;
                }
                return " ";
            }
        );
    }

    const cleanTitle = text.replace(/\s+/g, " ").trim() || rawText.trim();
    if (parsedFrom < todayKey) parsedFrom = todayKey;
    if (parsedTo < parsedFrom) parsedTo = parsedFrom;

    return {
        title: cleanTitle,
        fromDate: parsedFrom,
        toDate: parsedTo,
        priority: parsedPriority,
        time: parsedTime,
        repeat: parsedRepeat,
        tags: parsedTags,
        hasParsedMeta
    };
}
