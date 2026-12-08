/* ==========================================================================
   FILE: tests-import.js
   AI Prompt Builder & JSON Importer for Minimalist To-Do Test Series
   ========================================================================== */

import { addDays, getTodayKey } from "./dates.js";

export const TESTS_IMPORT_FORMAT = "minimalist-todo-test-series";
export const TESTS_IMPORT_VERSION = 1;
export const MAX_IMPORT_SUBJECTS = 50;
export const MAX_IMPORT_TESTS_PER_SUBJECT = 200;
export const MAX_IMPORT_ITEMS_PER_LIST = 500;

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
const VALID_STATUSES = new Set(["upcoming", "attempted", "analysed"]);

let importIdCounter = 0;

function nextImportId(prefix) {
    importIdCounter = (importIdCounter + 1) % 1000000;
    const rand = Math.random().toString(36).slice(2, 7);
    return `${prefix}_${Date.now()}_${importIdCounter}_${rand}`;
}

export function getUserTimeZone() {
    try {
        return Intl.DateTimeFormat().resolvedOptions().timeZone || "local";
    } catch (_) {
        return "local";
    }
}

function isValidDateKey(val) {
    if (typeof val !== "string" || !DATE_KEY_RE.test(val)) return false;
    const [y, m, d] = val.split("-").map(Number);
    const dt = new Date(y, m - 1, d);
    return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

function cleanStr(val, maxLen, fallback = "") {
    if (typeof val !== "string") return fallback;
    const trimmed = val.trim().slice(0, maxLen);
    return trimmed.length > 0 ? trimmed : fallback;
}

function cleanNum(val, min, max) {
    if (val === null || val === undefined || val === "") return null;
    const n = typeof val === "number" ? val : Number(val);
    if (!Number.isFinite(n) || n < min || n > max) return null;
    return Math.round(n * 100) / 100;
}

export function buildTestsPrompt(todayKey = getTodayKey(), timeZone = getUserTimeZone()) {
    const sampleDate1 = addDays(todayKey, 3);
    const sampleDate2 = addDays(todayKey, 7);
    const sampleDate3 = addDays(todayKey, 10);

    const schemaPayload = {
        format: TESTS_IMPORT_FORMAT,
        version: TESTS_IMPORT_VERSION,
        name: "string (test series name)",
        goalPct: 75,
        subjects: [
            {
                name: "string (subject name)",
                targetPct: 75,
                tests: [
                    {
                        name: "string (test name under this subject)",
                        topic: "string (what this test is about, max 200 chars)",
                        date: "YYYY-MM-DD or \"\"",
                        total: 100
                    }
                ],
                syllabus: ["optional syllabus topic string"]
            }
        ]
    };

    const examplePayload = {
        format: TESTS_IMPORT_FORMAT,
        version: TESTS_IMPORT_VERSION,
        name: "Target Exam 2027",
        goalPct: 80,
        subjects: [
            {
                name: "Physics",
                targetPct: 78,
                tests: [
                    {
                        name: "Mechanics Part Test 1",
                        topic: "Kinematics, vectors & Newton's laws of motion",
                        date: sampleDate1,
                        total: 100
                    },
                    {
                        name: "Electromagnetism Mock 2",
                        topic: "Electrostatics, Gauss law & capacitance",
                        date: sampleDate2,
                        total: 100
                    }
                ],
                syllabus: ["Kinematics", "Laws of Motion", "Electrostatics"]
            },
            {
                name: "Mathematics",
                targetPct: 82,
                tests: [
                    {
                        name: "Calculus Foundation Test 1",
                        topic: "Limits, continuity & differentiability",
                        date: sampleDate3,
                        total: 100
                    },
                    {
                        name: "Algebra & Vectors Mock 2",
                        topic: "Quadratic equations, matrices & 3D vectors",
                        date: "",
                        total: 100
                    }
                ],
                syllabus: ["Limits and Continuity", "Matrices"]
            }
        ]
    };

    return [
        "You are helping me create a custom Test Series that I will import into my Minimalist To-Do app.",
        "",
        `Today's date: ${todayKey} (timezone: ${timeZone}).`,
        "",
        "STEP 1: ASK FIRST",
        "If I have not already given you these details, reply with ONLY short clarifying questions and wait for my answers:",
        "1. Test series / exam name (for example, \"JEE Mock Series\" or \"Semester 4 Finals\")",
        "2. Subjects to include (for example, Physics, Chemistry, Maths)",
        "3. Specific test names under each subject, what topics/chapters each test is about, total marks, and optional dates/syllabus",
        "",
        "Do not output any JSON until I answer.",
        "",
        "STEP 2: OUTPUT JSON (only after I have answered)",
        "Reply with ONLY valid JSON, using this exact schema:",
        JSON.stringify(schemaPayload, null, 2),
        "",
        "RULES FOR THE JSON",
        "- No markdown fences (no ```), no preamble, no commentary. Start with { and end with }.",
        "- Every subject object MUST have a clear \"name\" and a \"tests\" array listing each test under that subject.",
        "- Keep subject names concise (max 80 chars), test names concise (max 120 chars), and include a short \"topic\" describing what each test is about (max 200 chars, or \"\" if unknown).",
        `- Use YYYY-MM-DD for \"date\" on or after ${todayKey} when scheduled, or \"\" if unscheduled.`,
        "- Set \"total\" to a positive number (default 100 if unknown).",
        "- \"goalPct\", \"targetPct\", and \"syllabus\" are optional.",
        "- At most 50 subjects and 200 tests per subject.",
        "- The example below is only to show the format. Use my subjects and test names.",
        "",
        "EXAMPLE (format only):",
        JSON.stringify(examplePayload, null, 2)
    ].join("\n");
}

export function stripCodeFences(rawText) {
    if (typeof rawText !== "string") return "";
    const text = rawText.replace(/^\uFEFF/, "").trim();
    const fenceMatch = text.match(/^```(?:json|JSON)?\s*\r?\n?([\s\S]*?)\r?\n?```$/);
    if (fenceMatch) {
        return fenceMatch[1].trim();
    }
    return text;
}

function sanitizeImportedTest(rawTest) {
    if (typeof rawTest === "string") {
        const name = cleanStr(rawTest, 120, "");
        if (!name) return null;
        return {
            id: nextImportId("tt"),
            name,
            topic: "",
            date: "",
            status: "upcoming",
            obtained: null,
            total: 100,
            notes: "",
            mistakes: [],
            revisionScheduled: false
        };
    }

    if (!rawTest || typeof rawTest !== "object" || Array.isArray(rawTest)) return null;
    const rawName = typeof rawTest.name === "string" ? rawTest.name : rawTest.title;
    const name = cleanStr(rawName, 120, "");
    if (!name) return null;

    const rawTopic = typeof rawTest.topic === "string"
        ? rawTest.topic
        : (Array.isArray(rawTest.topics) ? rawTest.topics.filter((x) => typeof x === "string").join(", ") : rawTest.topics);

    const parsedTotal = cleanNum(rawTest.total, 0.01, 100000);
    const total = parsedTotal !== null ? parsedTotal : 100;
    let obtained = cleanNum(rawTest.obtained, 0, 100000);
    if (obtained !== null && obtained > total) obtained = total;

    let status = VALID_STATUSES.has(rawTest.status) ? rawTest.status : "upcoming";
    if (obtained !== null && status === "upcoming") {
        status = "attempted";
    }

    return {
        id: nextImportId("tt"),
        name,
        topic: cleanStr(rawTopic, 200, ""),
        date: isValidDateKey(rawTest.date) ? rawTest.date : "",
        status,
        obtained,
        total,
        notes: cleanStr(rawTest.notes, 2000, ""),
        mistakes: [],
        revisionScheduled: false
    };
}

function sanitizeImportedSyllabus(rawList) {
    if (!Array.isArray(rawList)) return { items: [], capped: false };
    const capped = rawList.length > MAX_IMPORT_ITEMS_PER_LIST;
    const items = [];
    for (const entry of rawList.slice(0, MAX_IMPORT_ITEMS_PER_LIST)) {
        const title = typeof entry === "string"
            ? cleanStr(entry, 200, "")
            : (entry && typeof entry === "object" ? cleanStr(entry.title ?? entry.name, 200, "") : "");
        if (!title) continue;
        items.push({
            id: nextImportId("sy"),
            title,
            done: Boolean(entry && typeof entry === "object" && entry.done)
        });
    }
    return { items, capped };
}

function sanitizeImportedTodos(rawList) {
    if (!Array.isArray(rawList)) return { items: [], capped: false };
    const capped = rawList.length > MAX_IMPORT_ITEMS_PER_LIST;
    const items = [];
    for (const entry of rawList.slice(0, MAX_IMPORT_ITEMS_PER_LIST)) {
        const text = typeof entry === "string"
            ? cleanStr(entry, 300, "")
            : (entry && typeof entry === "object" ? cleanStr(entry.text ?? entry.title, 300, "") : "");
        if (!text) continue;
        items.push({
            id: nextImportId("td"),
            text,
            done: Boolean(entry && typeof entry === "object" && entry.done),
            fromTestId: ""
        });
    }
    return { items, capped };
}

export function parseTestsImport(rawText) {
    const cleaned = stripCodeFences(rawText);
    if (!cleaned) {
        return {
            ok: false,
            error: "Paste JSON or upload a .json / .txt file first."
        };
    }

    let parsed;
    try {
        parsed = JSON.parse(cleaned);
    } catch (_) {
        return {
            ok: false,
            error: "That doesn't look like valid JSON. Check for missing commas or brackets."
        };
    }

    let root = parsed;
    if (root && typeof root === "object" && !Array.isArray(root) && !Array.isArray(root.subjects)) {
        if (root.series && typeof root.series === "object" && Array.isArray(root.series.subjects)) {
            root = root.series;
        } else if (root.testSeries && typeof root.testSeries === "object" && Array.isArray(root.testSeries.subjects)) {
            root = root.testSeries;
        }
    }

    if (!root || typeof root !== "object" || Array.isArray(root) || !Array.isArray(root.subjects)) {
        return {
            ok: false,
            error: "This input isn't a test series export. Use Copy prompt to generate JSON with subjects and tests."
        };
    }

    const warnings = [];
    if (parsed.format !== TESTS_IMPORT_FORMAT || parsed.version !== TESTS_IMPORT_VERSION) {
        warnings.push(
            `Missing or unrecognized header (expected "${TESTS_IMPORT_FORMAT}", version ${TESTS_IMPORT_VERSION}) — continuing anyway.`
        );
    }

    const validRawSubjects = root.subjects.filter((s) => s && typeof s === "object" && !Array.isArray(s));
    let subjectsCapped = validRawSubjects.length > MAX_IMPORT_SUBJECTS;
    let testsCapped = false;
    let listsCapped = false;

    const subjects = [];
    for (const rawSub of validRawSubjects.slice(0, MAX_IMPORT_SUBJECTS)) {
        const subName = cleanStr(rawSub.name ?? rawSub.subject ?? rawSub.title, 80, "");
        if (!subName) continue;

        const rawTests = Array.isArray(rawSub.tests) ? rawSub.tests : [];
        if (rawTests.length > MAX_IMPORT_TESTS_PER_SUBJECT) {
            testsCapped = true;
        }
        const tests = rawTests
            .slice(0, MAX_IMPORT_TESTS_PER_SUBJECT)
            .map(sanitizeImportedTest)
            .filter(Boolean);

        const syl = sanitizeImportedSyllabus(rawSub.syllabus);
        const tds = sanitizeImportedTodos(rawSub.todos);
        if (syl.capped || tds.capped) listsCapped = true;

        subjects.push({
            id: nextImportId("sb"),
            name: subName,
            targetPct: cleanNum(rawSub.targetPct, 0, 100),
            tests,
            todos: tds.items,
            syllabus: syl.items
        });
    }

    if (subjects.length === 0) {
        return {
            ok: false,
            error: "No valid subjects found in this input. Each subject needs a name."
        };
    }

    if (subjectsCapped || testsCapped || listsCapped) {
        warnings.push(
            `Import capped at ${MAX_IMPORT_SUBJECTS} subjects and ${MAX_IMPORT_TESTS_PER_SUBJECT} tests per subject; extra items were skipped.`
        );
    }

    const seriesName = cleanStr(root.name ?? root.seriesName ?? root.title, 80, "Imported Test Series");
    const totalTests = subjects.reduce((sum, s) => sum + s.tests.length, 0);

    const series = {
        id: nextImportId("ts"),
        name: seriesName,
        goalPct: cleanNum(root.goalPct, 0, 100),
        autoRevision: root.autoRevision !== false,
        subjects
    };

    return {
        ok: true,
        series,
        totalSubjects: subjects.length,
        totalTests,
        warnings
    };
}
