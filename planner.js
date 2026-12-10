/* ==========================================================================
   FILE: planner.js
   Planner Studio: Multi-Step Plans, Templates & Calendar Sync
   ========================================================================== */

import {
    fromDateKey,
    getTodayKey,
    addDays,
    enumerateDateRange,
    formatShortDate,
    escapeHtml
} from "./dates.js";
import { parseQuickAdd } from "./parser.js";

let plannerImportPromise = null;
function loadPlannerImport() {
    if (!plannerImportPromise) {
        plannerImportPromise = import("./planner-import.js");
    }
    return plannerImportPromise;
}

export function createPlannerModule(ctx) {
    const { state, dom } = ctx;
    let pendingImportResult = null;
    let lastFocusedBeforeImport = null;
    let importCloseTimer = null;
    let lastAnimatedPlanId = null;
    let bulkScheduleMode = "spread";
    let bulkStartDate = "";

    function prefersReducedMotion() {
        return typeof window !== "undefined"
            && typeof window.matchMedia === "function"
            && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    }

    function isImportModalOpen() {
        return Boolean(
            dom.importPlanModalBackdrop
            && !dom.importPlanModalBackdrop.hidden
            && !dom.importPlanModalBackdrop.classList.contains("is-closing")
        );
    }

    function updateNavBadge() {
        const count = state.plans.length;
        dom.navPlansBadge.textContent = String(count);
        dom.navPlansBadge.hidden = count === 0;
        if (dom.quickLinksPlanSummary) {
            if (state.activeView === "planner" && count > 0) {
                const totalSteps = state.plans.reduce((sum, p) => sum + (Array.isArray(p.steps) ? p.steps.length : 0), 0);
                dom.quickLinksPlanSummary.innerHTML = `<span class="plan-summary-dot" aria-hidden="true"></span><span>${count} Active Plan${count === 1 ? "" : "s"} &bull; ${totalSteps} Total Step${totalSteps === 1 ? "" : "s"}</span>`;
                dom.quickLinksPlanSummary.hidden = false;
            } else {
                dom.quickLinksPlanSummary.hidden = true;
            }
        }
    }

    function getActivePlan() {
        if (state.plans.length === 0) return null;
        let found = state.plans.find((p) => p.id === state.activePlanId);
        if (!found) {
            found = state.plans[0];
            state.activePlanId = found.id;
        }
        return found;
    }

    function createNewPlan() {
        const todayKey = getTodayKey();
        const plan = {
            id: `p_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            title: "New Plan",
            description: "",
            steps: [
                {
                    id: `s_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
                    title: "",
                    fromDate: todayKey,
                    toDate: todayKey,
                    priority: "medium",
                    linkedEntries: []
                }
            ]
        };
        state.plans.unshift(plan);
        state.activePlanId = plan.id;
        ctx.scheduleSave();
        renderPlanner();

        const titleInput = dom.planEditorContainer.querySelector(".plan-title-input");
        if (titleInput) {
            titleInput.focus();
            titleInput.select();
        }
    }

    function deletePlan(planId) {
        state.plans = state.plans.filter((p) => p.id !== planId);
        state.activePlanId = state.plans.length > 0 ? state.plans[0].id : null;
        ctx.scheduleSave();
        renderPlanner();
        ctx.showToast("Plan deleted.");
    }

    function syncPlanToCalendar(plan) {
        if (!plan) return;
        const todayKey = getTodayKey();
        const validSteps = plan.steps.filter((s) => s.title.trim().length > 0);
        if (validSteps.length === 0) {
            ctx.showToast("Add at least one titled step to sync to the calendar.");
            return;
        }

        let createdCount = 0;
        let updatedCount = 0;
        let firstTargetDate = null;

        for (const step of validSteps) {
            const targetFrom = step.fromDate && step.fromDate >= todayKey ? step.fromDate : todayKey;
            const targetTo = step.toDate && step.toDate >= targetFrom ? step.toDate : targetFrom;
            step.fromDate = targetFrom;
            step.toDate = targetTo;

            if (!firstTargetDate || targetFrom < firstTargetDate) {
                firstTargetDate = targetFrom;
            }

            const desiredDates = enumerateDateRange(targetFrom, targetTo);
            const rangeGroupId = desiredDates.length > 1
                ? `rg_plan_${step.id}`
                : "";

            const existingByDate = new Map();
            if (Array.isArray(step.linkedEntries)) {
                for (const entry of step.linkedEntries) {
                    const dayList = ctx.getTasksForDate(entry.date);
                    const found = dayList.find((t) => t.id === entry.taskId);
                    if (found) {
                        existingByDate.set(entry.date, found);
                    }
                }
            }

            const desiredSet = new Set(desiredDates);
            for (const [oldDate, oldTask] of existingByDate.entries()) {
                if (!desiredSet.has(oldDate)) {
                    const filtered = ctx.getTasksForDate(oldDate).filter((t) => t.id !== oldTask.id);
                    ctx.setTasksForDate(oldDate, filtered);
                }
            }

            const nextLinkedEntries = [];
            for (const dKey of desiredDates) {
                const matchedTask = existingByDate.get(dKey);
                if (matchedTask) {
                    matchedTask.title = step.title.trim();
                    matchedTask.priority = step.priority || "medium";
                    matchedTask.fromDate = targetFrom;
                    matchedTask.toDate = targetTo;
                    matchedTask.rangeGroupId = rangeGroupId;
                    matchedTask.notes = `Plan: ${plan.title}`;
                    nextLinkedEntries.push({ taskId: matchedTask.id, date: dKey });
                    updatedCount++;
                } else {
                    const newTask = ctx.createTask(dKey, {
                        title: step.title.trim(),
                        priority: step.priority || "medium",
                        fromDate: targetFrom,
                        toDate: targetTo,
                        rangeGroupId,
                        notes: `Plan: ${plan.title}`,
                        planId: plan.id,
                        stepId: step.id
                    });
                    if (newTask) {
                        nextLinkedEntries.push({ taskId: newTask.id, date: dKey });
                        createdCount++;
                    }
                }
            }

            step.linkedEntries = nextLinkedEntries;
        }

        ctx.scheduleSave();
        renderPlanner();

        const summaryParts = [];
        if (createdCount > 0) summaryParts.push(`${createdCount} added`);
        if (updatedCount > 0) summaryParts.push(`${updatedCount} updated`);
        ctx.showToast(
            `Synced plan to calendar (${summaryParts.join(", ")}).`,
            () => {
                ctx.selectDate(firstTargetDate);
                ctx.switchView("tasks");
                ctx.dismissToast();
            }
        );
        dom.toastUndoBtn.textContent = "View";
    }

    function savePlanAsTemplate(plan) {
        if (!plan) return;
        const validSteps = plan.steps.filter((s) => s.title.trim().length > 0);
        if (validSteps.length === 0) {
            ctx.showToast("Add at least one step before saving as a template.");
            return;
        }

        const todayKey = getTodayKey();
        const fromDates = validSteps.map((s) => (s.fromDate && s.fromDate >= todayKey ? s.fromDate : todayKey));
        const baseDate = fromDates.reduce((min, d) => (d < min ? d : min), fromDates[0]);
        const baseMs = fromDateKey(baseDate).getTime();

        const tplSteps = validSteps.map((s) => {
            const stepFrom = s.fromDate && s.fromDate >= todayKey ? s.fromDate : todayKey;
            const stepTo = s.toDate && s.toDate >= stepFrom ? s.toDate : stepFrom;
            const offset = Math.max(0, Math.round((fromDateKey(stepFrom).getTime() - baseMs) / 86400000));
            const duration = Math.max(1, Math.round((fromDateKey(stepTo).getTime() - fromDateKey(stepFrom).getTime()) / 86400000) + 1);
            return {
                title: s.title.trim(),
                dayOffset: offset,
                durationDays: duration,
                priority: s.priority || "medium"
            };
        });

        state.templates.unshift({
            id: `tpl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            title: (plan.title || "").trim() || "Untitled Template",
            description: (plan.description || "").trim(),
            steps: tplSteps
        });

        ctx.scheduleSave();
        renderTemplatesSidebar();
        ctx.showToast(`Saved "${(plan.title || "").trim() || "Untitled Template"}" as a template.`);
    }

    function instantiateTemplate(templateId) {
        const tpl = state.templates.find((t) => t.id === templateId);
        if (!tpl) return;
        const todayKey = getTodayKey();
        const plan = {
            id: `p_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            title: tpl.title,
            description: tpl.description || "",
            steps: tpl.steps.map((s) => {
                const stepFrom = addDays(todayKey, s.dayOffset || 0);
                const duration = Math.max(1, Number(s.durationDays) || 1);
                const stepTo = addDays(stepFrom, duration - 1);
                return {
                    id: `s_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
                    title: s.title,
                    fromDate: stepFrom,
                    toDate: stepTo,
                    priority: s.priority || "medium",
                    linkedEntries: []
                };
            })
        };
        state.plans.unshift(plan);
        state.activePlanId = plan.id;
        ctx.scheduleSave();
        renderPlanner();
        ctx.showToast(`Created plan from "${tpl.title}".`);
    }

    function getStarterTemplates() {
        const now = Date.now();
        return [
            {
                id: `tpl_${now}_study`,
                title: "Study Planner",
                description: "Structured 5-day syllabus review, active recall, and mock test roadmap.",
                steps: [
                    { title: "Audit syllabus & organize lecture notes", dayOffset: 0, durationDays: 1, priority: "high" },
                    { title: "Core concept deep-dive & summary sheets", dayOffset: 1, durationDays: 2, priority: "high" },
                    { title: "Practice problems & active recall drills", dayOffset: 2, durationDays: 2, priority: "medium" },
                    { title: "Timed mock test & weak-topic revision", dayOffset: 4, durationDays: 1, priority: "high" }
                ]
            },
            {
                id: `tpl_${now}_weekly`,
                title: "Weekly Review & Reset",
                description: "Clear inbox, review goals, and map out the upcoming week.",
                steps: [
                    { title: "Clear open tasks and notes", dayOffset: 0, durationDays: 1, priority: "medium" },
                    { title: "Review top 3 priorities for next week", dayOffset: 0, durationDays: 1, priority: "high" },
                    { title: "Execute deep work blocks on calendar", dayOffset: 1, durationDays: 3, priority: "medium" }
                ]
            },
            {
                id: `tpl_${now}_launch`,
                title: "Project Launch Checklist",
                description: "End-to-end 4-day shipping roadmap.",
                steps: [
                    { title: "Finalize scope and acceptance criteria", dayOffset: 0, durationDays: 1, priority: "high" },
                    { title: "Complete build and self-QA walkthrough", dayOffset: 1, durationDays: 2, priority: "high" },
                    { title: "Prepare release notes and announcement", dayOffset: 2, durationDays: 1, priority: "medium" },
                    { title: "Ship release and monitor feedback", dayOffset: 3, durationDays: 1, priority: "high" }
                ]
            }
        ];
    }

    function loadStarterTemplates() {
        const existingTitles = new Set(state.templates.map((t) => t.title.trim().toLowerCase()));
        const missingStarters = getStarterTemplates().filter(
            (tpl) => !existingTitles.has(tpl.title.toLowerCase())
        );
        if (missingStarters.length === 0) {
            ctx.showToast("All starter templates are already loaded.");
            return;
        }
        state.templates.push(...missingStarters);
        ctx.scheduleSave();
        renderTemplatesSidebar();
        ctx.showToast(`Added ${missingStarters.length} starter template${missingStarters.length === 1 ? "" : "s"}.`);
    }

    function renderTemplatesSidebar() {
        if (!dom.templatesSection) return;
        const summaryLabelEl = dom.templatesSummaryLabel || document.getElementById("templates-summary-label");
        if (summaryLabelEl) {
            summaryLabelEl.textContent = state.templates.length > 0
                ? `Templates (${state.templates.length})`
                : "Templates";
        }
        const existingTitles = new Set(state.templates.map((t) => t.title.trim().toLowerCase()));
        const hasMissingStarters = getStarterTemplates().some(
            (tpl) => !existingTitles.has(tpl.title.toLowerCase())
        );
        const startersBtnHtml = hasMissingStarters
            ? `<div class="templates-actions-row"><button type="button" class="btn-secondary-text" data-tpl-action="load-starters">+ Starters</button></div>`
            : "";

        if (state.templates.length === 0) {
            dom.templatesSection.innerHTML = `
            <p class="templates-empty-hint">Save any plan as a template or load starter templates.</p>
            ${startersBtnHtml}
          `;
            return;
        }

        const cardsHtml = state.templates
            .map(
                (tpl) => `
            <div class="template-card" data-tpl-id="${escapeHtml(tpl.id)}">
              <div class="template-info">
                <span class="template-title">${escapeHtml(tpl.title)}</span>
                <span class="template-meta">${tpl.steps.length} step${tpl.steps.length === 1 ? "" : "s"}</span>
              </div>
              <div class="template-actions">
                <button type="button" class="btn-secondary-text btn-tpl-use" data-tpl-action="use-template">Use</button>
                <button type="button" class="row-action-btn is-danger row-action-btn-xs" data-tpl-action="delete-template" title="Delete template" aria-label="Delete template">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <line x1="18" y1="6" x2="6" y2="18"></line>
                    <line x1="6" y1="6" x2="18" y2="18"></line>
                  </svg>
                </button>
              </div>
            </div>
          `
            )
            .join("");

        dom.templatesSection.innerHTML = `
          ${cardsHtml}
          ${startersBtnHtml}
        `;
    }

    function renderPlanner() {
        updateNavBadge();
        renderTemplatesSidebar();
        const todayKey = getTodayKey();

        if (state.plans.length === 0) {
            dom.plansList.innerHTML = `<p class="templates-empty-hint plans-empty-hint">No plans yet.</p>`;
            dom.planEditorContainer.innerHTML = `
            <div class="empty-state surface-card">
              <div class="empty-state-icon" aria-hidden="true">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                  <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
                  <line x1="16" y1="2" x2="16" y2="6"></line>
                  <line x1="8" y1="2" x2="8" y2="6"></line>
                  <line x1="3" y1="10" x2="21" y2="10"></line>
                </svg>
              </div>
              <p class="empty-state-title">Plan big projects in one place.</p>
              <button id="empty-create-plan-btn" class="primary-btn empty-create-plan-btn" type="button">+ New Plan</button>
            </div>
          `;
            return;
        }

        const activePlan = getActivePlan();
        const planChanged = activePlan && activePlan.id !== lastAnimatedPlanId;
        lastAnimatedPlanId = activePlan ? activePlan.id : null;

        const listFrag = document.createDocumentFragment();
        for (const plan of state.plans) {
            const isActive = plan.id === activePlan.id;
            const syncedCount = plan.steps.filter((s) => Array.isArray(s.linkedEntries) && s.linkedEntries.length > 0).length;
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = `plan-card${isActive ? " is-active" : ""}`;
            btn.dataset.planId = plan.id;
            btn.innerHTML = `
            <div class="plan-card-top">
              <span class="plan-card-title">${escapeHtml(plan.title || "Untitled Plan")}</span>
              ${isActive ? `<span class="plan-card-active-pill">Active</span>` : ""}
            </div>
            <div class="plan-card-meta">
              <span class="plan-meta-item">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <line x1="8" y1="6" x2="21" y2="6"></line>
                  <line x1="8" y1="12" x2="21" y2="12"></line>
                  <line x1="8" y1="18" x2="21" y2="18"></line>
                  <line x1="3" y1="6" x2="3.01" y2="6"></line>
                  <line x1="3" y1="12" x2="3.01" y2="12"></line>
                  <line x1="3" y1="18" x2="3.01" y2="18"></line>
                </svg>
                <span>${plan.steps.length} step${plan.steps.length === 1 ? "" : "s"}</span>
              </span>
              <span class="sync-pill${syncedCount > 0 ? " is-synced" : ""}">
                ${syncedCount > 0 ? `
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
                  <line x1="16" y1="2" x2="16" y2="6"></line>
                  <line x1="8" y1="2" x2="8" y2="6"></line>
                  <line x1="3" y1="10" x2="21" y2="10"></line>
                  <path d="m9 16 2 2 4-4"></path>
                </svg>
                <span>${syncedCount} synced</span>` : "Draft"}
              </span>
            </div>
          `;
            listFrag.appendChild(btn);
        }
        dom.plansList.replaceChildren(listFrag);

        const stepsRowsHtml = activePlan.steps
            .map((step) => {
                const safeFrom = step.fromDate && step.fromDate >= todayKey ? step.fromDate : todayKey;
                const safeTo = step.toDate && step.toDate >= safeFrom ? step.toDate : safeFrom;
                const prio = step.priority === "high" || step.priority === "low" ? step.priority : "medium";
                return `
              <div class="plan-step-row" data-step-id="${escapeHtml(step.id)}" data-priority="${escapeHtml(prio)}">
                <div class="step-title-wrap">
                  <span class="step-prio-dot" data-priority="${escapeHtml(prio)}" aria-hidden="true"></span>
                  <input
                    class="step-title-input"
                    type="text"
                    data-step-field="title"
                    value="${escapeHtml(step.title)}"
                    placeholder="Step title..."
                  >
                </div>
                <div class="step-controls-wrap">
                  <div class="step-date-cell">
                    <span class="step-date-label">From</span>
                    <input
                      class="field-pill"
                      type="date"
                      data-step-field="fromDate"
                      aria-label="From date"
                      min="${escapeHtml(todayKey)}"
                      value="${escapeHtml(safeFrom)}"
                    >
                  </div>
                  <div class="step-date-cell">
                    <span class="step-date-label">To</span>
                    <input
                      class="field-pill"
                      type="date"
                      data-step-field="toDate"
                      aria-label="To date"
                      min="${escapeHtml(safeFrom)}"
                      value="${escapeHtml(safeTo)}"
                    >
                  </div>
                  <select class="field-pill step-prio-select" data-step-field="priority" data-priority="${escapeHtml(prio)}" aria-label="Priority">
                    <option value="low"${prio === "low" ? " selected" : ""}>Low</option>
                    <option value="medium"${prio === "medium" ? " selected" : ""}>Medium</option>
                    <option value="high"${prio === "high" ? " selected" : ""}>High</option>
                  </select>
                  <div class="step-row-actions">
                    <button class="row-action-btn" type="button" data-step-action="move-up" title="Move up" aria-label="Move step up">
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <polyline points="18 15 12 9 6 15"></polyline>
                      </svg>
                    </button>
                    <button class="row-action-btn" type="button" data-step-action="move-down" title="Move down" aria-label="Move step down">
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <polyline points="6 9 12 15 18 9"></polyline>
                      </svg>
                    </button>
                    <button class="row-action-btn is-danger" type="button" data-step-action="remove-step" title="Remove step" aria-label="Remove step">
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <line x1="18" y1="6" x2="6" y2="18"></line>
                        <line x1="6" y1="6" x2="18" y2="18"></line>
                      </svg>
                    </button>
                  </div>
                </div>
              </div>
            `;
            })
            .join("");

        dom.planEditorContainer.innerHTML = `
          <div class="plan-editor" data-plan-id="${escapeHtml(activePlan.id)}">
            <div class="plan-editor-header surface-card card-header">
              <div class="plan-meta-inputs">
                <input
                  class="plan-title-input"
                  type="text"
                  data-plan-field="title"
                  value="${escapeHtml(activePlan.title)}"
                  placeholder="Plan title (e.g., Q1 Product Launch)"
                >
                <input
                  class="plan-desc-input"
                  type="text"
                  data-plan-field="description"
                  value="${escapeHtml(activePlan.description || "")}"
                  placeholder="Add a brief goal or description for this plan..."
                >
              </div>
              <div class="plan-header-actions">
                <button type="button" class="btn-ghost plan-action-chip" data-plan-action="save-template">Save Template</button>
                <button type="button" class="btn-ghost plan-action-chip is-danger" data-plan-action="delete-plan">Delete Plan</button>
                <button type="button" class="primary-btn" data-plan-action="sync-calendar">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
                    <line x1="16" y1="2" x2="16" y2="6"></line>
                    <line x1="8" y1="2" x2="8" y2="6"></line>
                    <line x1="3" y1="10" x2="21" y2="10"></line>
                    <path d="m9 16 2 2 4-4"></path>
                  </svg>
                  <span>Sync to Calendar</span>
                </button>
              </div>
            </div>

            <!-- Quick Multi-Line Bulk Add -->
            <div class="bulk-add-box surface-card">
              <div class="bulk-add-header">
                <span class="bulk-add-label">Quick Bulk Add</span>
                <span class="bulk-add-hint">One step per line</span>
              </div>
              <textarea
                id="bulk-steps-input"
                class="bulk-add-textarea"
                placeholder="Paste or type plan steps here (e.g. Indexing &amp; B+ Trees - Part 1)..."
              ></textarea>
              <div class="bulk-add-controls">
                <div class="schedule-tools">
                  <label for="plan-start-date" class="sync-start-label">Start Date</label>
                  <input id="plan-start-date" class="field-pill" type="date" min="${todayKey}" value="${bulkStartDate && bulkStartDate >= todayKey ? bulkStartDate : todayKey}">
                  <div class="schedule-mode-group segmented-control">
                    <button type="button" class="segmented-btn${bulkScheduleMode === "spread" ? " is-active" : ""}" data-plan-action="distribute-daily">Spread Daily</button>
                    <button type="button" class="segmented-btn${bulkScheduleMode === "all" ? " is-active" : ""}" data-plan-action="set-all-date">Set All to Date</button>
                  </div>
                </div>
                <button type="button" class="btn-solid-sm bulk-add-submit-btn" data-plan-action="add-bulk-lines">+ Add Lines to Plan</button>
              </div>
            </div>

            <!-- Editable Steps List -->
            <div class="plan-steps-section">
              <div class="plan-steps-header">
                <span class="plan-steps-count">${activePlan.steps.length} Plan Step${activePlan.steps.length === 1 ? "" : "s"}</span>
                <button type="button" class="btn-ghost plan-action-chip" data-plan-action="add-single-step">+ Add Step</button>
              </div>

              <div id="plan-steps-list" class="plan-steps-list">
                ${stepsRowsHtml}
              </div>

              <div class="plan-sync-footer">
                <span class="plan-sync-hint">Edits save automatically. Sync anytime to add or update tasks across your calendar.</span>
                <button type="button" class="primary-btn" data-plan-action="sync-calendar">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <polyline points="20 6 9 17 4 12"></polyline>
                  </svg>
                  <span>Sync to Calendar</span>
                </button>
              </div>
            </div>
          </div>
        `;
        if (planChanged && !prefersReducedMotion()) {
            const editorEl = dom.planEditorContainer.querySelector(".plan-editor");
            if (editorEl) {
                editorEl.classList.add("is-plan-entering");
                editorEl.addEventListener("animationend", () => {
                    editorEl.classList.remove("is-plan-entering");
                }, { once: true });
            }
        }
    }

    function clearImportError() {
        if (!dom.importPlanError) return;
        dom.importPlanError.textContent = "";
        dom.importPlanError.hidden = true;
    }

    function showImportError(message) {
        if (!dom.importPlanError) return;
        dom.importPlanError.textContent = message;
        dom.importPlanError.hidden = false;
    }

    function getFocusableImportElements() {
        if (!dom.importPlanDialog) return [];
        const candidates = dom.importPlanDialog.querySelectorAll(
            'button:not([disabled]):not([hidden]), textarea:not([disabled]):not([hidden]), input:not([type="hidden"]):not([disabled]):not([hidden]), [tabindex]:not([tabindex="-1"])'
        );
        return Array.from(candidates).filter((el) => el.offsetParent !== null);
    }

    async function openImportModal() {
        if (!dom.importPlanModalBackdrop) return;
        clearTimeout(importCloseTimer);
        importCloseTimer = null;
        dom.importPlanModalBackdrop.classList.remove("is-closing");
        lastFocusedBeforeImport = document.activeElement instanceof HTMLElement
            ? document.activeElement
            : dom.importPlanBtn;
        pendingImportResult = null;
        dom.importPlanPromptPreview.value = "";
        dom.importPlanJsonInput.value = "";
        dom.importPlanFileInput.value = "";
        dom.importPlanFileName.textContent = "";
        dom.importPlanFileName.hidden = true;
        clearImportError();
        dom.importPlanWarning.textContent = "";
        dom.importPlanWarning.hidden = true;
        dom.importPlanPreviewList.replaceChildren();
        dom.importPlanStepsPanel.hidden = false;
        dom.importPlanPreviewPanel.hidden = true;
        dom.importPlanModalBackdrop.hidden = false;
        if (!prefersReducedMotion()) {
            void dom.importPlanModalBackdrop.offsetWidth;
        }
        dom.importPlanModalBackdrop.classList.add("is-open");
        const { buildPlannerPrompt } = await loadPlannerImport();
        if (!isImportModalOpen()) return;
        dom.importPlanPromptPreview.value = buildPlannerPrompt();
        if (dom.importPlanCopyPromptBtn) {
            dom.importPlanCopyPromptBtn.focus();
        }
    }

    function closeImportModal() {
        if (!isImportModalOpen()) return;
        pendingImportResult = null;
        dom.importPlanModalBackdrop.classList.remove("is-open");
        if (lastFocusedBeforeImport && document.contains(lastFocusedBeforeImport)) {
            lastFocusedBeforeImport.focus();
        } else if (dom.importPlanBtn) {
            dom.importPlanBtn.focus();
        }
        lastFocusedBeforeImport = null;

        if (prefersReducedMotion()) {
            dom.importPlanModalBackdrop.classList.remove("is-closing");
            dom.importPlanModalBackdrop.hidden = true;
            return;
        }

        dom.importPlanModalBackdrop.classList.add("is-closing");
        clearTimeout(importCloseTimer);
        importCloseTimer = setTimeout(() => {
            dom.importPlanModalBackdrop.hidden = true;
            dom.importPlanModalBackdrop.classList.remove("is-closing");
            importCloseTimer = null;
        }, 200);
    }

    function showImportPreview(result) {
        pendingImportResult = result;
        const planCount = result.plans.length;
        const stepCount = result.totalSteps;
        dom.importPlanSummary.textContent =
            `Found ${planCount} plan${planCount === 1 ? "" : "s"} and ${stepCount} step${stepCount === 1 ? "" : "s"}`;

        if (result.warnings && result.warnings.length > 0) {
            dom.importPlanWarning.textContent = result.warnings.join(" ");
            dom.importPlanWarning.hidden = false;
        } else {
            dom.importPlanWarning.textContent = "";
            dom.importPlanWarning.hidden = true;
        }

        const frag = document.createDocumentFragment();
        for (const plan of result.plans) {
            const li = document.createElement("li");
            li.className = "import-plan-preview-item";

            const titleSpan = document.createElement("span");
            titleSpan.className = "import-plan-preview-title";
            titleSpan.textContent = plan.title;

            const metaSpan = document.createElement("span");
            metaSpan.className = "import-plan-preview-meta";
            metaSpan.textContent = `${plan.steps.length} step${plan.steps.length === 1 ? "" : "s"}`;

            li.appendChild(titleSpan);
            li.appendChild(metaSpan);
            frag.appendChild(li);
        }
        dom.importPlanPreviewList.replaceChildren(frag);
        dom.importPlanStepsPanel.hidden = true;
        dom.importPlanPreviewPanel.hidden = false;
        if (dom.importPlanConfirmBtn) {
            dom.importPlanConfirmBtn.focus();
        }
    }

    function commitPendingImport() {
        if (!pendingImportResult || !pendingImportResult.plans || pendingImportResult.plans.length === 0) return;
        const importedPlans = pendingImportResult.plans;
        const importedIds = new Set(importedPlans.map((p) => p.id));
        const prevActivePlanId = state.activePlanId;

        state.plans = [...importedPlans, ...state.plans];
        state.activePlanId = importedPlans[0].id;
        ctx.scheduleSave();
        updateNavBadge();
        renderPlanner();
        closeImportModal();

        const count = importedPlans.length;
        ctx.showToast(
            `Imported ${count} plan${count === 1 ? "" : "s"}`,
            () => {
                state.plans = state.plans.filter((p) => !importedIds.has(p.id));
                if (importedIds.has(state.activePlanId)) {
                    state.activePlanId = state.plans.some((p) => p.id === prevActivePlanId)
                        ? prevActivePlanId
                        : (state.plans.length > 0 ? state.plans[0].id : null);
                }
                ctx.scheduleSave();
                updateNavBadge();
                renderPlanner();
                ctx.dismissToast();
            }
        );
    }

    function bindPlannerEvents() {
        dom.newPlanBtn.addEventListener("click", createNewPlan);

        if (dom.importPlanBtn && dom.importPlanModalBackdrop) {
            dom.importPlanBtn.addEventListener("click", openImportModal);
            dom.importPlanCloseBtn.addEventListener("click", closeImportModal);
            dom.importPlanCancelStepBtn.addEventListener("click", closeImportModal);
            dom.importPlanCancelBtn.addEventListener("click", closeImportModal);

            dom.importPlanModalBackdrop.addEventListener("click", (e) => {
                if (e.target === dom.importPlanModalBackdrop) {
                    closeImportModal();
                }
            });

            dom.importPlanModalBackdrop.addEventListener("keydown", (e) => {
                if (e.key !== "Tab") return;
                const focusables = getFocusableImportElements();
                if (focusables.length === 0) {
                    e.preventDefault();
                    return;
                }
                const first = focusables[0];
                const last = focusables[focusables.length - 1];
                if (!dom.importPlanDialog.contains(document.activeElement)) {
                    e.preventDefault();
                    first.focus();
                    return;
                }
                if (e.shiftKey && document.activeElement === first) {
                    e.preventDefault();
                    last.focus();
                } else if (!e.shiftKey && document.activeElement === last) {
                    e.preventDefault();
                    first.focus();
                }
            });

            dom.importPlanCopyPromptBtn.addEventListener("click", async () => {
                const { buildPlannerPrompt } = await loadPlannerImport();
                const promptText = buildPlannerPrompt();
                dom.importPlanPromptPreview.value = promptText;
                try {
                    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
                        await navigator.clipboard.writeText(promptText);
                        ctx.showToast("Prompt copied");
                        return;
                    }
                } catch (_) {
                    // Fall through to manual copy hint
                }
                dom.importPlanPromptPreview.focus();
                dom.importPlanPromptPreview.select();
                ctx.showToast("Prompt selected — press Ctrl+C to copy");
            });

            dom.importPlanUploadBtn.addEventListener("click", () => {
                dom.importPlanFileInput.value = "";
                dom.importPlanFileInput.click();
            });

            dom.importPlanFileInput.addEventListener("change", () => {
                const file = dom.importPlanFileInput.files && dom.importPlanFileInput.files[0];
                if (!file) return;
                if (!/\.(json|txt)$/i.test(file.name)) {
                    showImportError("Please choose a .json or .txt file.");
                    return;
                }
                const reader = new FileReader();
                reader.onload = () => {
                    const text = typeof reader.result === "string" ? reader.result : "";
                    dom.importPlanJsonInput.value = text;
                    dom.importPlanFileName.textContent = file.name;
                    dom.importPlanFileName.hidden = false;
                    clearImportError();
                    dom.importPlanSubmitBtn.focus();
                };
                reader.onerror = () => {
                    showImportError("Unable to read the selected file.");
                };
                reader.readAsText(file);
            });

            dom.importPlanJsonInput.addEventListener("input", () => {
                if (!dom.importPlanError.hidden) {
                    clearImportError();
                }
            });

            dom.importPlanSubmitBtn.addEventListener("click", async () => {
                const { parsePlannerImport } = await loadPlannerImport();
                const result = parsePlannerImport(dom.importPlanJsonInput.value);
                if (!result.ok) {
                    showImportError(result.error);
                    return;
                }
                clearImportError();
                showImportPreview(result);
            });

            dom.importPlanBackBtn.addEventListener("click", () => {
                pendingImportResult = null;
                dom.importPlanPreviewPanel.hidden = true;
                dom.importPlanStepsPanel.hidden = false;
                dom.importPlanJsonInput.focus();
            });

            dom.importPlanConfirmBtn.addEventListener("click", commitPendingImport);
        }

        dom.plansList.addEventListener("click", (e) => {
            const card = e.target.closest(".plan-card");
            if (!card || !card.dataset.planId) return;
            state.activePlanId = card.dataset.planId;
            renderPlanner();
        });

        dom.templatesSection.addEventListener("click", (e) => {
            const btn = e.target.closest("[data-tpl-action]");
            if (!btn) return;
            const action = btn.dataset.tplAction;
            if (action === "load-starters") {
                loadStarterTemplates();
                return;
            }
            const card = btn.closest(".template-card");
            if (!card || !card.dataset.tplId) return;
            if (action === "use-template") {
                instantiateTemplate(card.dataset.tplId);
            } else if (action === "delete-template") {
                state.templates = state.templates.filter((t) => t.id !== card.dataset.tplId);
                ctx.scheduleSave();
                renderTemplatesSidebar();
                ctx.showToast("Template removed.");
            }
        });

        dom.planEditorContainer.addEventListener("input", (e) => {
            if (e.target.id === "plan-start-date") {
                const todayKey = getTodayKey();
                bulkStartDate = e.target.value >= todayKey ? e.target.value : todayKey;
                return;
            }
            const plan = getActivePlan();
            if (!plan) return;

            const planField = e.target.dataset.planField;
            if (planField) {
                plan[planField] = e.target.value;
                ctx.scheduleSave();
                if (planField === "title") {
                    const cardTitle = dom.plansList.querySelector(`.plan-card[data-plan-id="${plan.id}"] .plan-card-title`);
                    if (cardTitle) cardTitle.textContent = plan.title.trim() || "Untitled Plan";
                }
                return;
            }

            const stepField = e.target.dataset.stepField;
            if (stepField) {
                const stepRow = e.target.closest(".plan-step-row");
                if (!stepRow) return;
                const step = plan.steps.find((s) => s.id === stepRow.dataset.stepId);
                if (!step) return;

                const todayKey = getTodayKey();
                if (stepField === "fromDate") {
                    const prevFrom = step.fromDate || todayKey;
                    let newFrom = e.target.value || todayKey;
                    if (newFrom < todayKey) {
                        newFrom = todayKey;
                        e.target.value = todayKey;
                        ctx.showToast("Dates before today are not allowed.");
                    }
                    step.fromDate = newFrom;

                    const toInput = stepRow.querySelector('[data-step-field="toDate"]');
                    if (!step.toDate || step.toDate < newFrom || step.toDate === prevFrom) {
                        step.toDate = newFrom;
                        if (toInput) toInput.value = newFrom;
                    }
                    if (toInput) toInput.min = newFrom;
                    ctx.scheduleSave();
                    return;
                }

                if (stepField === "toDate") {
                    const minFrom = step.fromDate && step.fromDate >= todayKey ? step.fromDate : todayKey;
                    let newTo = e.target.value || minFrom;
                    if (newTo < minFrom) {
                        newTo = minFrom;
                        e.target.value = minFrom;
                        ctx.showToast("To date cannot be earlier than From date.");
                    }
                    step.toDate = newTo;
                    ctx.scheduleSave();
                    return;
                }

                step[stepField] = e.target.value;
                if (stepField === "priority") {
                    const nextPrio = step.priority === "high" || step.priority === "low" ? step.priority : "medium";
                    stepRow.dataset.priority = nextPrio;
                    const dot = stepRow.querySelector(".step-prio-dot");
                    if (dot) dot.dataset.priority = nextPrio;
                    e.target.dataset.priority = nextPrio;
                }
                ctx.scheduleSave();
            }
        });

        dom.planEditorContainer.addEventListener("click", (e) => {
            if (e.target.id === "empty-create-plan-btn") {
                createNewPlan();
                return;
            }

            const plan = getActivePlan();
            if (!plan) return;
            const todayKey = getTodayKey();

            const actionBtn = e.target.closest("[data-plan-action]");
            if (actionBtn) {
                const action = actionBtn.dataset.planAction;

                if (action === "delete-plan") {
                    deletePlan(plan.id);
                    return;
                }

                if (action === "save-template") {
                    savePlanAsTemplate(plan);
                    return;
                }

                if (action === "sync-calendar") {
                    syncPlanToCalendar(plan);
                    return;
                }

                if (action === "add-single-step") {
                    const lastStep = plan.steps.length > 0 ? plan.steps[plan.steps.length - 1] : null;
                    const lastDate =
                        lastStep && lastStep.toDate && lastStep.toDate >= todayKey
                            ? lastStep.toDate
                            : lastStep && lastStep.fromDate && lastStep.fromDate >= todayKey
                                ? lastStep.fromDate
                                : todayKey;
                    plan.steps.push({
                        id: `s_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
                        title: "",
                        fromDate: lastDate,
                        toDate: lastDate,
                        priority: "medium",
                        linkedEntries: []
                    });
                    ctx.scheduleSave();
                    renderPlanner();
                    const inputs = dom.planEditorContainer.querySelectorAll(".step-title-input");
                    if (inputs.length > 0) inputs[inputs.length - 1].focus();
                    return;
                }

                if (action === "add-bulk-lines") {
                    const textarea = document.getElementById("bulk-steps-input");
                    const startInput = document.getElementById("plan-start-date");
                    if (!textarea) return;
                    const lines = textarea.value
                        .split(/\r?\n/)
                        .map((l) => l.trim())
                        .filter(Boolean);
                    if (lines.length === 0) {
                        ctx.showToast("Enter at least one line to add.");
                        return;
                    }
                    const baseDate = startInput && startInput.value >= todayKey ? startInput.value : todayKey;
                    bulkStartDate = baseDate;
                    const altDate = addDays(baseDate, 1);
                    const onlyBlankStep = plan.steps.length === 1
                        && !String(plan.steps[0].title || "").trim()
                        && (!Array.isArray(plan.steps[0].linkedEntries) || plan.steps[0].linkedEntries.length === 0);
                    if (onlyBlankStep) {
                        plan.steps = [];
                    }
                    lines.forEach((line, idx) => {
                        const parsed = parseQuickAdd(line, baseDate, baseDate);
                        const parsedAlt = parseQuickAdd(line, altDate, altDate);
                        const hasExplicitDate = !(
                            parsed.fromDate === baseDate && parsedAlt.fromDate === altDate &&
                            parsed.toDate === baseDate && parsedAlt.toDate === altDate
                        );
                        let stepFrom;
                        let stepTo;
                        if (hasExplicitDate) {
                            stepFrom = parsed.fromDate >= todayKey ? parsed.fromDate : todayKey;
                            stepTo = parsed.toDate >= stepFrom ? parsed.toDate : stepFrom;
                        } else {
                            const scheduledDate = bulkScheduleMode === "spread" ? addDays(baseDate, idx) : baseDate;
                            stepFrom = scheduledDate >= todayKey ? scheduledDate : todayKey;
                            stepTo = stepFrom;
                        }
                        plan.steps.push({
                            id: `s_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
                            title: parsed.title,
                            fromDate: stepFrom,
                            toDate: stepTo,
                            priority: parsed.priority || "medium",
                            linkedEntries: []
                        });
                    });
                    ctx.scheduleSave();
                    renderPlanner();
                    ctx.showToast(`Added ${lines.length} step${lines.length === 1 ? "" : "s"} to plan.`);
                    return;
                }

                if (action === "distribute-daily") {
                    const startInput = document.getElementById("plan-start-date");
                    const baseDate = startInput && startInput.value >= todayKey ? startInput.value : todayKey;
                    bulkScheduleMode = "spread";
                    bulkStartDate = baseDate;
                    plan.steps.forEach((step, idx) => {
                        const d = addDays(baseDate, idx);
                        step.fromDate = d;
                        step.toDate = d;
                    });
                    ctx.scheduleSave();
                    renderPlanner();
                    ctx.showToast(`Distributed ${plan.steps.length} steps daily starting ${formatShortDate(baseDate)}.`);
                    return;
                }

                if (action === "set-all-date") {
                    const startInput = document.getElementById("plan-start-date");
                    const baseDate = startInput && startInput.value >= todayKey ? startInput.value : todayKey;
                    bulkScheduleMode = "all";
                    bulkStartDate = baseDate;
                    plan.steps.forEach((step) => {
                        step.fromDate = baseDate;
                        step.toDate = baseDate;
                    });
                    ctx.scheduleSave();
                    renderPlanner();
                    ctx.showToast(`Scheduled all steps on ${formatShortDate(baseDate)}.`);
                    return;
                }
            }

            const stepActionBtn = e.target.closest("[data-step-action]");
            if (stepActionBtn) {
                const stepRow = stepActionBtn.closest(".plan-step-row");
                if (!stepRow) return;
                const idx = plan.steps.findIndex((s) => s.id === stepRow.dataset.stepId);
                if (idx === -1) return;

                const stepAction = stepActionBtn.dataset.stepAction;
                if (stepAction === "move-up" && idx > 0) {
                    const [moved] = plan.steps.splice(idx, 1);
                    plan.steps.splice(idx - 1, 0, moved);
                    ctx.scheduleSave();
                    renderPlanner();
                } else if (stepAction === "move-down" && idx < plan.steps.length - 1) {
                    const [moved] = plan.steps.splice(idx, 1);
                    plan.steps.splice(idx + 1, 0, moved);
                    ctx.scheduleSave();
                    renderPlanner();
                } else if (stepAction === "remove-step") {
                    plan.steps.splice(idx, 1);
                    ctx.scheduleSave();
                    renderPlanner();
                }
            }
        });
    }

    return {
        updateNavBadge,
        getStarterTemplates,
        renderTemplatesSidebar,
        renderPlanner,
        bindPlannerEvents,
        isImportModalOpen,
        closeImportModal
    };
}
