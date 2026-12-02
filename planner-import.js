/* ==========================================================================
   FILE: planner-import.js
   AI Prompt Builder & JSON Importer for Minimalist To-Do Planner
   ========================================================================== */

import { addDays, getTodayKey } from "./dates.js";
import { sanitizePlan } from "./storage.js";

export const PLANNER_IMPORT_FORMAT = "minimalist-todo-planner";
export const PLANNER_IMPORT_VERSION = 1;
export const MAX_IMPORT_PLANS = 50;
export const MAX_IMPORT_STEPS = 500;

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

export function buildPlannerPrompt(todayKey = getTodayKey(), timeZone = getUserTimeZone()) {
    const futureExampleDate = addDays(todayKey, 44);
    const dayTwo = addDays(todayKey, 2);
    const dayThree = addDays(todayKey, 3);
    const daySix = addDays(todayKey, 6);

    const schemaPayload = {
        format: PLANNER_IMPORT_FORMAT,
        version: PLANNER_IMPORT_VERSION,
        plans: [
            {
                title: "string",
                description: "string",
                steps: [
                    {
                        title: "string",
                        fromDate: "YYYY-MM-DD",
                        toDate: "YYYY-MM-DD",
                        priority: "low | medium | high"
                    }
                ]
            }
        ]
    };

    const examplePayload = {
        format: PLANNER_IMPORT_FORMAT,
        version: PLANNER_IMPORT_VERSION,
        plans: [
            {
                title: "7-Day Interview Prep",
                description: "About 2 hours per day.",
                steps: [
                    {
                        title: "Review core data structures",
                        fromDate: todayKey,
                        toDate: dayTwo,
                        priority: "high"
                    },
                    {
                        title: "Complete 4 timed practice sets",
                        fromDate: dayThree,
                        toDate: daySix,
                        priority: "medium"
                    }
                ]
            }
        ]
    };

    return [
        "You are helping me build a step-by-step action plan that I will import into my Minimalist To-Do app.",
        "",
        `Today's date: ${todayKey} (timezone: ${timeZone}).`,
        "",
        "STEP 1: ASK FIRST",
        "If I have not given you all three of these, reply with ONLY your questions, then wait for my answers:",
        "1. My goal",
        `2. My target timeline (for example, "in 4 weeks" or "by ${futureExampleDate}")`,
        '3. My daily available time (for example, "2 hours per day, weekdays only")',
        "",
        "Do not output any JSON until I answer all three.",
        "",
        "STEP 2: OUTPUT JSON (only after I answer all three)",
        "Reply with ONLY valid JSON, using this exact schema:",
        JSON.stringify(schemaPayload, null, 2),
        "",
        "RULES FOR THE JSON",
        "- No markdown fences (no ```), no preamble, no commentary. Start with { and end with }.",
        '- Put my daily available time in each plan\'s "description" (for example, "About 2 hours per day, weekdays only.").',
        "- Use at most 3 plans and at most 40 steps in total.",
        `- Every fromDate and toDate must be on or after ${todayKey}, and in YYYY-MM-DD format.`,
        "- Every toDate must be on or after its fromDate.",
        "- Keep step titles short, concrete, and actionable.",
        "- Spread the steps across my timeline so they fit my daily available time.",
        "- The example below is only to show the format. Do not reuse its titles or dates.",
        "",
        "EXAMPLE (format only):",
        JSON.stringify(examplePayload, null, 2)
    ].join("\n");
}

export function stripCodeFences(rawText) {
    if (typeof rawText !== "string") return "";
    let text = rawText.replace(/^\uFEFF/, "").trim();
    const fenceMatch = text.match(/^```(?:json|JSON)?\s*\r?\n?([\s\S]*?)\r?\n?```$/);
    if (fenceMatch) {
        return fenceMatch[1].trim();
    }
    return text;
}

export function parsePlannerImport(rawText, todayKey = getTodayKey()) {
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

    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed) || !Array.isArray(parsed.plans)) {
        return {
            ok: false,
            error: "This file isn't a planner export. Use the Copy prompt button to generate one."
        };
    }

    const warnings = [];
    if (parsed.format !== PLANNER_IMPORT_FORMAT || parsed.version !== PLANNER_IMPORT_VERSION) {
        warnings.push("Missing or unrecognized planner header (expected format \"minimalist-todo-planner\", version 1) — continuing anyway.");
    }

    const validRawPlans = parsed.plans.filter((p) => p && typeof p === "object" && !Array.isArray(p));
    let plansCapped = false;
    let stepsCapped = false;

    const limitedRawPlans = validRawPlans.length > MAX_IMPORT_PLANS
        ? ((plansCapped = true), validRawPlans.slice(0, MAX_IMPORT_PLANS))
        : validRawPlans;

    let remainingSteps = MAX_IMPORT_STEPS;
    const plans = [];

    for (const rawPlan of limitedRawPlans) {
        const hasTitle = typeof rawPlan.title === "string" && rawPlan.title.trim().length > 0;
        const sanitized = sanitizePlan(rawPlan);
        if (!sanitized) continue;

        const importedSteps = [];
        for (const step of sanitized.steps) {
            if (!step.title) continue;
            if (remainingSteps <= 0) {
                stepsCapped = true;
                break;
            }
            const fromDate = !step.fromDate || step.fromDate < todayKey ? todayKey : step.fromDate;
            const toDate = !step.toDate || step.toDate < fromDate ? fromDate : step.toDate;
            importedSteps.push({
                id: nextImportId("s"),
                title: step.title,
                fromDate,
                toDate,
                priority: step.priority,
                linkedEntries: []
            });
            remainingSteps -= 1;
        }

        if (sanitized.steps.filter((s) => Boolean(s.title)).length > importedSteps.length) {
            stepsCapped = true;
        }

        plans.push({
            id: nextImportId("p"),
            title: hasTitle ? sanitized.title : "Imported Plan",
            description: sanitized.description,
            steps: importedSteps
        });
    }

    if (plans.length === 0) {
        return {
            ok: false,
            error: "No valid plans found in this input."
        };
    }

    if (plansCapped || stepsCapped) {
        warnings.push(`Import capped at ${MAX_IMPORT_PLANS} plans and ${MAX_IMPORT_STEPS} total steps; extra items were skipped.`);
    }

    const totalSteps = plans.reduce((sum, p) => sum + p.steps.length, 0);

    return {
        ok: true,
        plans,
        totalSteps,
        warnings
    };
}
