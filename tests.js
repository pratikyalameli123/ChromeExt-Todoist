/* ==========================================================================
   FILE: tests.js
   Lazy-Loaded Test Series Tracker Module
   ========================================================================== */

import { getTodayKey, fromDateKey, addDays, formatShortDate, escapeHtml } from "./dates.js";

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
const VALID_STATUSES = new Set(["upcoming", "attempted", "analysed"]);
const VALID_MISTAKE_REASONS = new Set(["concept", "silly", "time", "other"]);
const MISTAKE_REASON_LABELS = {
    concept: "Concept",
    silly: "Silly",
    time: "Time",
    other: "Other"
};

const TRASH_ICON_SVG = `
<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <polyline points="3 6 5 6 21 6"></polyline>
    <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path>
    <path d="M10 11v6"></path>
    <path d="M14 11v6"></path>
</svg>`;

const DUPLICATE_ICON_SVG = `
<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
</svg>`;

const CALENDAR_ICON_SVG = `
<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
    <line x1="16" y1="2" x2="16" y2="6"></line>
    <line x1="8" y1="2" x2="8" y2="6"></line>
    <line x1="3" y1="10" x2="21" y2="10"></line>
</svg>`;

const CHEVRON_RIGHT_SVG = `
<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <polyline points="9 18 15 12 9 6"></polyline>
</svg>`;

const ARROW_UP_SVG = `
<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <polyline points="18 15 12 9 6 15"></polyline>
</svg>`;

const ARROW_DOWN_SVG = `
<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <polyline points="6 9 12 15 18 9"></polyline>
</svg>`;

export function createTestsModule(ctx) {
    const { state, dom } = ctx;
    let eventsBound = false;

    // Session-only UI & sort/filter state (not saved to storage)
    let subjectSort = "manual";
    let testSort = "manual";
    let statusFilter = "all";
    const expandedTests = new Set();
    const chartOpenState = new Map();
    const syllabusOpenState = new Map();
    let heatmapOpen = false;

    // Drag-and-drop state
    let lastPointerHandle = null;
    let dragPayload = null;

    // Lazy refs for #test-push-modal-backdrop
    let pushModalRefs = null;
    let pushModalBound = false;
    let pendingPushItem = null;
    let lastPushTrigger = null;

    // Lazy refs for #test-compare-modal-backdrop
    let compareModalRefs = null;
    let compareModalBound = false;
    let lastCompareTrigger = null;

    // Lazy refs for #import-tests-modal-backdrop
    let importModalRefs = null;
    let importModalBound = false;
    let lastImportTrigger = null;
    let pendingImportResult = null;
    let testsImportModPromise = null;

    function newId(prefix) {
        return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    }

    function round1(n) {
        return Math.round(n * 10) / 10;
    }

    function isValidDateKeyStr(key) {
        if (typeof key !== "string" || !DATE_KEY_RE.test(key)) return false;
        const [y, m, d] = key.split("-").map(Number);
        const dt = fromDateKey(key);
        return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
    }

    function daysBetween(aKey, bKey) {
        const a = fromDateKey(aKey);
        const b = fromDateKey(bKey);
        a.setHours(12, 0, 0, 0);
        b.setHours(12, 0, 0, 0);
        return Math.round((b - a) / 86400000);
    }

    function pct(test) {
        if (!test || test.obtained === null || test.obtained === undefined || !(test.total > 0)) {
            return null;
        }
        return round1((test.obtained / test.total) * 100);
    }

    function formatPct(n) {
        return n === null || !Number.isFinite(n) ? "—" : `${n}%`;
    }

    function subjectAverage(subject) {
        if (!subject || !Array.isArray(subject.tests)) return null;
        let sum = 0;
        let count = 0;
        for (const t of subject.tests) {
            const p = pct(t);
            if (p !== null) {
                sum += p;
                count += 1;
            }
        }
        return count > 0 ? round1(sum / count) : null;
    }

    function overallSeriesAverage(series) {
        const subjects = series && Array.isArray(series.subjects) ? series.subjects : [];
        let sum = 0;
        let count = 0;
        for (const s of subjects) {
            const avg = subjectAverage(s);
            if (avg !== null) {
                sum += avg;
                count += 1;
            }
        }
        return count > 0 ? round1(sum / count) : null;
    }

    function getActiveSeries() {
        if (!Array.isArray(state.testSeries)) {
            state.testSeries = [];
        }
        if (state.testSeries.length === 0) {
            const created = {
                id: newId("ts"),
                name: "My Test Series",
                goalPct: null,
                autoRevision: true,
                subjects: []
            };
            state.testSeries.push(created);
            state.activeSeriesId = created.id;
            ctx.scheduleSave();
            return created;
        }
        let found = state.testSeries.find((s) => s.id === state.activeSeriesId);
        if (!found) {
            found = state.testSeries[0];
            state.activeSeriesId = found.id;
        }
        return found;
    }

    function findSubject(series, subjectId) {
        if (!series || !Array.isArray(series.subjects)) return null;
        return series.subjects.find((s) => s.id === subjectId) || null;
    }

    function findTest(subject, testId) {
        if (!subject || !Array.isArray(subject.tests)) return null;
        return subject.tests.find((t) => t.id === testId) || null;
    }

    /* -------------------- Modals: Push to Calendar & Compare Tests -------------------- */

    function getPushModalRefs() {
        if (pushModalRefs) return pushModalRefs;
        if (typeof document === "undefined") return null;
        const backdrop = document.getElementById("test-push-modal-backdrop");
        if (!backdrop) return null;
        pushModalRefs = {
            backdrop,
            closeBtn: document.getElementById("test-push-close-btn"),
            form: document.getElementById("test-push-form"),
            label: document.getElementById("test-push-label"),
            input: document.getElementById("test-push-input")
        };
        return pushModalRefs;
    }

    function closePushModal({ returnFocus = true } = {}) {
        const refs = getPushModalRefs();
        if (!refs || refs.backdrop.hidden) return;
        refs.backdrop.hidden = true;
        pendingPushItem = null;
        if (returnFocus && lastPushTrigger && lastPushTrigger.isConnected) {
            lastPushTrigger.focus();
        }
        lastPushTrigger = null;
    }

    function bindPushModalEvents() {
        if (pushModalBound) return;
        const refs = getPushModalRefs();
        if (!refs) return;
        pushModalBound = true;

        if (refs.closeBtn) {
            refs.closeBtn.addEventListener("click", () => closePushModal({ returnFocus: true }));
        }
        refs.backdrop.addEventListener("click", (e) => {
            if (e.target === refs.backdrop) {
                closePushModal({ returnFocus: true });
            }
        });
        if (refs.form) {
            refs.form.addEventListener("submit", (e) => {
                e.preventDefault();
                if (!pendingPushItem || !refs.input) return;
                const dateKey = refs.input.value;
                if (!isValidDateKeyStr(dateKey)) {
                    ctx.showToast("Pick today or a future date");
                    return;
                }
                const created = ctx.createTask(dateKey, {
                    title: pendingPushItem.text,
                    tags: ["tests"],
                    priority: "medium",
                    notes: `From Test Series: ${pendingPushItem.subjectName}`
                });
                if (!created) {
                    ctx.showToast("Pick today or a future date");
                    return;
                }
                closePushModal({ returnFocus: true });
                ctx.showToast("Added to calendar");
                ctx.renderCalendar();
            });
        }
        document.addEventListener("keydown", (e) => {
            if (e.key === "Escape" && !refs.backdrop.hidden) {
                e.preventDefault();
                e.stopPropagation();
                closePushModal({ returnFocus: true });
            }
        }, true);
    }

    function openPushModal(subject, todo, triggerEl) {
        const refs = getPushModalRefs();
        if (!refs) return;
        bindPushModalEvents();
        pendingPushItem = { text: todo.text, subjectName: subject.name };
        lastPushTrigger = triggerEl || null;
        if (refs.label) refs.label.textContent = todo.text;
        if (refs.input) refs.input.value = getTodayKey();
        refs.backdrop.hidden = false;
        if (refs.input) refs.input.focus();
    }

    function getScoredTestEntries(series) {
        const entries = [];
        const subjects = series && Array.isArray(series.subjects) ? series.subjects : [];
        for (const subject of subjects) {
            const tests = Array.isArray(subject.tests) ? subject.tests : [];
            for (const test of tests) {
                const p = pct(test);
                if (p !== null) {
                    entries.push({ id: test.id, subject, test, pct: p });
                }
            }
        }
        return entries;
    }

    function getCompareModalRefs() {
        if (compareModalRefs) return compareModalRefs;
        if (typeof document === "undefined") return null;
        const backdrop = document.getElementById("test-compare-modal-backdrop");
        if (!backdrop) return null;
        compareModalRefs = {
            backdrop,
            closeBtn: document.getElementById("test-compare-close-btn"),
            selectA: document.getElementById("test-compare-select-a"),
            selectB: document.getElementById("test-compare-select-b"),
            body: document.getElementById("test-compare-body")
        };
        return compareModalRefs;
    }

    function closeCompareModal({ returnFocus = true } = {}) {
        const refs = getCompareModalRefs();
        if (!refs || refs.backdrop.hidden) return;
        refs.backdrop.hidden = true;
        if (returnFocus && lastCompareTrigger && lastCompareTrigger.isConnected) {
            lastCompareTrigger.focus();
        }
        lastCompareTrigger = null;
    }

    function renderCompareTable() {
        const refs = getCompareModalRefs();
        if (!refs || !refs.body || !refs.selectA || !refs.selectB) return;
        const series = getActiveSeries();
        const entries = getScoredTestEntries(series);
        const entryA = entries.find((e) => e.id === refs.selectA.value) || entries[0];
        const entryB = entries.find((e) => e.id === refs.selectB.value) || entries[1] || entries[0];
        if (!entryA || !entryB) {
            refs.body.innerHTML = "";
            return;
        }

        const formatDateCell = (t) => (isValidDateKeyStr(t.date) ? formatShortDate(t.date) : "—");
        const formatMistakeCount = (t) => String(Array.isArray(t.mistakes) ? t.mistakes.length : 0);
        const diff = round1(entryB.pct - entryA.pct);
        let diffClass = "is-steady";
        let diffText = "● 0.0 pts";
        if (diff > 0) {
            diffClass = "is-up";
            diffText = `▲ +${diff.toFixed(1)} pts`;
        } else if (diff < 0) {
            diffClass = "is-down";
            diffText = `▼ −${Math.abs(diff).toFixed(1)} pts`;
        }

        refs.body.innerHTML = `
          <div class="ts-table-wrap">
            <table class="ts-compare-table">
              <thead>
                <tr>
                  <th scope="col">Metric</th>
                  <th scope="col">Test A</th>
                  <th scope="col">Test B</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th scope="row">Subject</th>
                  <td>${escapeHtml(entryA.subject.name)}</td>
                  <td>${escapeHtml(entryB.subject.name)}</td>
                </tr>
                <tr>
                  <th scope="row">Test</th>
                  <td>${escapeHtml(entryA.test.name)}</td>
                  <td>${escapeHtml(entryB.test.name)}</td>
                </tr>
                <tr>
                  <th scope="row">Date</th>
                  <td>${escapeHtml(formatDateCell(entryA.test))}</td>
                  <td>${escapeHtml(formatDateCell(entryB.test))}</td>
                </tr>
                <tr>
                  <th scope="row">Marks</th>
                  <td>${escapeHtml(`${entryA.test.obtained}/${entryA.test.total}`)}</td>
                  <td>${escapeHtml(`${entryB.test.obtained}/${entryB.test.total}`)}</td>
                </tr>
                <tr>
                  <th scope="row">%</th>
                  <td>${escapeHtml(formatPct(entryA.pct))}</td>
                  <td>${escapeHtml(formatPct(entryB.pct))}</td>
                </tr>
                <tr>
                  <th scope="row">Mistakes</th>
                  <td>${escapeHtml(formatMistakeCount(entryA.test))}</td>
                  <td>${escapeHtml(formatMistakeCount(entryB.test))}</td>
                </tr>
                <tr>
                  <th scope="row">Difference (B &minus; A)</th>
                  <td colspan="2" class="ts-compare-diff">
                    <span class="ts-trend-val ${diffClass}">${escapeHtml(diffText)}</span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        `;
    }

    function bindCompareModalEvents() {
        if (compareModalBound) return;
        const refs = getCompareModalRefs();
        if (!refs) return;
        compareModalBound = true;

        if (refs.closeBtn) {
            refs.closeBtn.addEventListener("click", () => closeCompareModal({ returnFocus: true }));
        }
        refs.backdrop.addEventListener("click", (e) => {
            if (e.target === refs.backdrop) {
                closeCompareModal({ returnFocus: true });
            }
        });
        if (refs.selectA) refs.selectA.addEventListener("change", renderCompareTable);
        if (refs.selectB) refs.selectB.addEventListener("change", renderCompareTable);

        document.addEventListener("keydown", (e) => {
            if (e.key === "Escape" && !refs.backdrop.hidden) {
                e.preventDefault();
                e.stopPropagation();
                closeCompareModal({ returnFocus: true });
            }
        }, true);
    }

    function openCompareModal(triggerEl) {
        const series = getActiveSeries();
        const entries = getScoredTestEntries(series);
        if (entries.length < 2) {
            ctx.showToast("Need at least 2 scored tests");
            return;
        }
        const refs = getCompareModalRefs();
        if (!refs) return;
        bindCompareModalEvents();
        lastCompareTrigger = triggerEl || null;

        const populateSelect = (sel, defaultIdx) => {
            if (!sel) return;
            sel.replaceChildren();
            entries.forEach((entry) => {
                const opt = document.createElement("option");
                opt.value = entry.id;
                opt.textContent = `${entry.subject.name} - ${entry.test.name} (${entry.pct}%)`;
                sel.appendChild(opt);
            });
            sel.value = entries[Math.min(defaultIdx, entries.length - 1)].id;
        };

        populateSelect(refs.selectA, 0);
        populateSelect(refs.selectB, 1);
        renderCompareTable();
        refs.backdrop.hidden = false;
        if (refs.selectA) refs.selectA.focus();
    }

    /* -------------------- Import Test Series Modal -------------------- */

    function loadTestsImport() {
        if (!testsImportModPromise) {
            testsImportModPromise = import("./tests-import.js");
        }
        return testsImportModPromise;
    }

    function getImportModalRefs() {
        if (!importModalRefs) {
            const backdrop = document.getElementById("import-tests-modal-backdrop");
            if (!backdrop) return null;
            importModalRefs = {
                backdrop,
                dialog: document.getElementById("import-tests-dialog"),
                closeBtn: document.getElementById("import-tests-close-btn"),
                stepsPanel: document.getElementById("import-tests-steps-panel"),
                copyPromptBtn: document.getElementById("import-tests-copy-prompt-btn"),
                promptPreview: document.getElementById("import-tests-prompt-preview"),
                fileName: document.getElementById("import-tests-file-name"),
                uploadBtn: document.getElementById("import-tests-upload-btn"),
                fileInput: document.getElementById("import-tests-file-input"),
                jsonInput: document.getElementById("import-tests-json-input"),
                error: document.getElementById("import-tests-error"),
                cancelStepBtn: document.getElementById("import-tests-cancel-step-btn"),
                submitBtn: document.getElementById("import-tests-submit-btn"),
                previewPanel: document.getElementById("import-tests-preview-panel"),
                summary: document.getElementById("import-tests-summary"),
                warning: document.getElementById("import-tests-warning"),
                modeNew: document.getElementById("import-tests-mode-new"),
                modeAppend: document.getElementById("import-tests-mode-append"),
                appendLabel: document.getElementById("import-tests-append-label"),
                previewList: document.getElementById("import-tests-preview-list"),
                backBtn: document.getElementById("import-tests-back-btn"),
                cancelBtn: document.getElementById("import-tests-cancel-btn"),
                confirmBtn: document.getElementById("import-tests-confirm-btn")
            };
        }
        return importModalRefs;
    }

    function showImportTestsError(msg) {
        const refs = getImportModalRefs();
        if (!refs || !refs.error) return;
        refs.error.textContent = msg;
        refs.error.hidden = false;
    }

    function clearImportTestsError() {
        const refs = getImportModalRefs();
        if (!refs || !refs.error) return;
        refs.error.textContent = "";
        refs.error.hidden = true;
    }

    function getFocusableImportElements(refs) {
        if (!refs || !refs.dialog) return [];
        return Array.from(
            refs.dialog.querySelectorAll("button:not([disabled]), textarea:not([disabled]), input:not([disabled]):not([hidden]), [tabindex]:not([tabindex='-1'])")
        ).filter((el) => !el.hidden && el.offsetParent !== null);
    }

    function closeImportModal({ returnFocus = true } = {}) {
        const refs = getImportModalRefs();
        if (!refs || refs.backdrop.hidden) return;
        pendingImportResult = null;
        refs.backdrop.hidden = true;
        if (returnFocus && lastImportTrigger && lastImportTrigger.isConnected) {
            lastImportTrigger.focus();
        }
        lastImportTrigger = null;
    }

    function showImportTestsPreview(result) {
        const refs = getImportModalRefs();
        if (!refs) return;
        pendingImportResult = result;
        const activeSeries = getActiveSeries();

        refs.summary.textContent =
            `Found "${result.series.name}" — ${result.totalSubjects} subject${result.totalSubjects === 1 ? "" : "s"}, ${result.totalTests} test${result.totalTests === 1 ? "" : "s"}`;

        if (refs.appendLabel) {
            refs.appendLabel.textContent = `Add subjects to "${activeSeries.name}"`;
        }
        if (refs.modeNew) refs.modeNew.checked = true;
        if (refs.modeAppend) refs.modeAppend.checked = false;

        if (result.warnings && result.warnings.length > 0) {
            refs.warning.textContent = result.warnings.join(" ");
            refs.warning.hidden = false;
        } else {
            refs.warning.textContent = "";
            refs.warning.hidden = true;
        }

        const frag = document.createDocumentFragment();
        for (const sub of result.series.subjects) {
            const li = document.createElement("li");
            li.className = "ts-import-preview-item";

            const row = document.createElement("div");
            row.className = "ts-import-subject-row";

            const titleSpan = document.createElement("span");
            titleSpan.className = "import-plan-preview-title";
            titleSpan.textContent = sub.name;

            const metaSpan = document.createElement("span");
            metaSpan.className = "import-plan-preview-meta";
            metaSpan.textContent = `${sub.tests.length} test${sub.tests.length === 1 ? "" : "s"}`;

            row.appendChild(titleSpan);
            row.appendChild(metaSpan);
            li.appendChild(row);

            if (sub.tests.length > 0) {
                const subList = document.createElement("ul");
                subList.className = "ts-import-subject-tests";
                for (const t of sub.tests) {
                    const chip = document.createElement("li");
                    chip.className = "ts-import-test-chip";
                    const labelText = t.topic ? `${t.name} (${t.topic})` : t.name;
                    chip.textContent = labelText;
                    chip.title = labelText;
                    subList.appendChild(chip);
                }
                li.appendChild(subList);
            } else {
                const emptyNote = document.createElement("span");
                emptyNote.className = "ts-import-empty-subject";
                emptyNote.textContent = "No tests listed";
                li.appendChild(emptyNote);
            }

            frag.appendChild(li);
        }

        refs.previewList.replaceChildren(frag);
        refs.stepsPanel.hidden = true;
        refs.previewPanel.hidden = false;
        if (refs.confirmBtn) refs.confirmBtn.focus();
    }

    function commitPendingTestsImport() {
        const refs = getImportModalRefs();
        if (!refs || !pendingImportResult || !pendingImportResult.series) return;

        const importedSeries = pendingImportResult.series;
        const appendMode = Boolean(refs.modeAppend && refs.modeAppend.checked);

        if (appendMode) {
            const targetSeries = getActiveSeries();
            if (!Array.isArray(targetSeries.subjects)) targetSeries.subjects = [];
            if (targetSeries.subjects.length + importedSeries.subjects.length > 50) {
                refs.warning.textContent = "Adding these subjects would exceed the 50-subject limit in the current series. Choose \"Create new test series\" instead.";
                refs.warning.hidden = false;
                return;
            }
            const addedIds = new Set(importedSeries.subjects.map((s) => s.id));
            targetSeries.subjects.push(...importedSeries.subjects);
            ctx.scheduleSave();
            renderTests();
            closeImportModal({ returnFocus: false });

            const subCount = importedSeries.subjects.length;
            const testCount = pendingImportResult ? pendingImportResult.totalTests : importedSeries.subjects.reduce((n, s) => n + s.tests.length, 0);
            ctx.showToast(
                `Added ${subCount} subject${subCount === 1 ? "" : "s"} (${testCount} test${testCount === 1 ? "" : "s"}) to "${targetSeries.name}"`,
                () => {
                    targetSeries.subjects = targetSeries.subjects.filter((s) => !addedIds.has(s.id));
                    ctx.scheduleSave();
                    renderTests();
                    ctx.dismissToast();
                }
            );
            return;
        }

        if (!Array.isArray(state.testSeries)) state.testSeries = [];
        if (state.testSeries.length >= 30) {
            refs.warning.textContent = "Series limit reached (max 30 series). Delete an unused series or add to the current series.";
            refs.warning.hidden = false;
            return;
        }

        const prevActiveSeriesId = state.activeSeriesId;
        state.testSeries.push(importedSeries);
        state.activeSeriesId = importedSeries.id;
        ctx.scheduleSave();
        renderTests();
        closeImportModal({ returnFocus: false });

        ctx.showToast(`Imported "${importedSeries.name}"`, () => {
            state.testSeries = state.testSeries.filter((s) => s.id !== importedSeries.id);
            state.activeSeriesId = state.testSeries.some((s) => s.id === prevActiveSeriesId)
                ? prevActiveSeriesId
                : (state.testSeries.length > 0 ? state.testSeries[0].id : null);
            ctx.scheduleSave();
            renderTests();
            ctx.renderCalendar();
            ctx.dismissToast();
        });
    }

    function bindImportModalEvents() {
        if (importModalBound) return;
        const refs = getImportModalRefs();
        if (!refs) return;
        importModalBound = true;

        const handleClose = () => closeImportModal({ returnFocus: true });
        if (refs.closeBtn) refs.closeBtn.addEventListener("click", handleClose);
        if (refs.cancelStepBtn) refs.cancelStepBtn.addEventListener("click", handleClose);
        if (refs.cancelBtn) refs.cancelBtn.addEventListener("click", handleClose);

        refs.backdrop.addEventListener("click", (e) => {
            if (e.target === refs.backdrop) handleClose();
        });

        refs.backdrop.addEventListener("keydown", (e) => {
            if (e.key !== "Tab") return;
            const focusables = getFocusableImportElements(refs);
            if (focusables.length === 0) {
                e.preventDefault();
                return;
            }
            const first = focusables[0];
            const last = focusables[focusables.length - 1];
            if (!refs.dialog.contains(document.activeElement)) {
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

        document.addEventListener("keydown", (e) => {
            if (e.key === "Escape" && !refs.backdrop.hidden) {
                e.preventDefault();
                e.stopPropagation();
                closeImportModal({ returnFocus: true });
            }
        }, true);

        if (refs.copyPromptBtn) {
            refs.copyPromptBtn.addEventListener("click", async () => {
                const { buildTestsPrompt } = await loadTestsImport();
                const promptText = buildTestsPrompt();
                if (refs.promptPreview) refs.promptPreview.value = promptText;
                try {
                    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
                        await navigator.clipboard.writeText(promptText);
                        ctx.showToast("Prompt copied");
                        return;
                    }
                } catch (_) {
                    // Fall through to manual copy hint
                }
                if (refs.promptPreview) {
                    refs.promptPreview.focus();
                    refs.promptPreview.select();
                }
                ctx.showToast("Prompt selected — press Ctrl+C to copy");
            });
        }

        if (refs.uploadBtn && refs.fileInput) {
            refs.uploadBtn.addEventListener("click", () => {
                refs.fileInput.value = "";
                refs.fileInput.click();
            });

            refs.fileInput.addEventListener("change", () => {
                const file = refs.fileInput.files && refs.fileInput.files[0];
                if (!file) return;
                if (!/\.(json|txt)$/i.test(file.name)) {
                    showImportTestsError("Please choose a .json or .txt file.");
                    return;
                }
                const reader = new FileReader();
                reader.onload = () => {
                    const text = typeof reader.result === "string" ? reader.result : "";
                    if (refs.jsonInput) refs.jsonInput.value = text;
                    if (refs.fileName) {
                        refs.fileName.textContent = file.name;
                        refs.fileName.hidden = false;
                    }
                    clearImportTestsError();
                    if (refs.submitBtn) refs.submitBtn.focus();
                };
                reader.onerror = () => {
                    showImportTestsError("Unable to read the selected file.");
                };
                reader.readAsText(file);
            });
        }

        if (refs.jsonInput) {
            refs.jsonInput.addEventListener("input", () => {
                if (refs.error && !refs.error.hidden) {
                    clearImportTestsError();
                }
            });
        }

        if (refs.submitBtn) {
            refs.submitBtn.addEventListener("click", async () => {
                const { parseTestsImport } = await loadTestsImport();
                const result = parseTestsImport(refs.jsonInput ? refs.jsonInput.value : "");
                if (!result.ok) {
                    showImportTestsError(result.error);
                    return;
                }
                clearImportTestsError();
                showImportTestsPreview(result);
            });
        }

        if (refs.backBtn) {
            refs.backBtn.addEventListener("click", () => {
                pendingImportResult = null;
                refs.previewPanel.hidden = true;
                refs.stepsPanel.hidden = false;
                if (refs.jsonInput) refs.jsonInput.focus();
            });
        }

        if (refs.confirmBtn) {
            refs.confirmBtn.addEventListener("click", commitPendingTestsImport);
        }
    }

    async function openImportModal(triggerEl) {
        const refs = getImportModalRefs();
        if (!refs) return;
        bindImportModalEvents();
        lastImportTrigger = triggerEl || null;
        pendingImportResult = null;
        if (refs.promptPreview) refs.promptPreview.value = "";
        if (refs.jsonInput) refs.jsonInput.value = "";
        if (refs.fileInput) refs.fileInput.value = "";
        if (refs.fileName) {
            refs.fileName.textContent = "";
            refs.fileName.hidden = true;
        }
        clearImportTestsError();
        if (refs.warning) {
            refs.warning.textContent = "";
            refs.warning.hidden = true;
        }
        if (refs.previewList) refs.previewList.replaceChildren();
        refs.stepsPanel.hidden = false;
        refs.previewPanel.hidden = true;
        refs.backdrop.hidden = false;

        const { buildTestsPrompt } = await loadTestsImport();
        if (refs.backdrop.hidden) return;
        if (refs.promptPreview) {
            refs.promptPreview.value = buildTestsPrompt();
        }
        if (refs.copyPromptBtn) {
            refs.copyPromptBtn.focus();
        }
    }

    /* -------------------- Helpers: Revision Reminders & Sorting -------------------- */

    function maybeScheduleRevisionReminders(series, subject, test) {
        if (!series || !subject || !test) return;
        if (test.status !== "attempted") return;
        if (!isValidDateKeyStr(test.date)) return;
        if (series.autoRevision === false) return;
        if (test.revisionScheduled) return;

        const targetDates = [addDays(test.date, 2), addDays(test.date, 7)];
        let createdCount = 0;
        for (const dKey of targetDates) {
            const created = ctx.createTask(dKey, {
                title: `Revise mistakes: ${subject.name} - ${test.name}`,
                tags: ["tests"],
                priority: "medium",
                notes: "Created from Test Series"
            });
            if (created) createdCount += 1;
        }
        test.revisionScheduled = true;
        ctx.scheduleSave();
        ctx.showToast(createdCount > 0 ? "Revision reminders added" : "No future dates left for reminders");
        ctx.renderCalendar();
    }

    function getNearestUpcomingDate(subject) {
        if (!subject || !Array.isArray(subject.tests)) return null;
        let earliest = null;
        for (const t of subject.tests) {
            if (t.status === "upcoming" && isValidDateKeyStr(t.date)) {
                if (earliest === null || t.date < earliest) {
                    earliest = t.date;
                }
            }
        }
        return earliest;
    }

    function getSortedSubjects(subjects) {
        const copy = [...subjects];
        if (subjectSort === "name") {
            copy.sort((a, b) => a.name.localeCompare(b.name));
        } else if (subjectSort === "avg") {
            copy.sort((a, b) => {
                const avgA = subjectAverage(a);
                const avgB = subjectAverage(b);
                if (avgA === null && avgB === null) return 0;
                if (avgA === null) return 1;
                if (avgB === null) return -1;
                return avgA - avgB;
            });
        } else if (subjectSort === "next-date") {
            copy.sort((a, b) => {
                const da = getNearestUpcomingDate(a);
                const db = getNearestUpcomingDate(b);
                if (da === null && db === null) return 0;
                if (da === null) return 1;
                if (db === null) return -1;
                return da.localeCompare(db);
            });
        }
        return copy;
    }

    function getDisplayedTests(tests) {
        const copy = statusFilter === "all"
            ? [...tests]
            : tests.filter((t) => (t.status || "upcoming") === statusFilter);

        if (testSort === "date") {
            copy.sort((a, b) => {
                const va = isValidDateKeyStr(a.date) ? a.date : "";
                const vb = isValidDateKeyStr(b.date) ? b.date : "";
                if (!va && !vb) return 0;
                if (!va) return 1;
                if (!vb) return -1;
                return va.localeCompare(vb);
            });
        } else if (testSort === "pct") {
            copy.sort((a, b) => {
                const pa = pct(a);
                const pb = pct(b);
                if (pa === null && pb === null) return 0;
                if (pa === null) return 1;
                if (pb === null) return -1;
                return pa - pb;
            });
        }
        return copy;
    }

    /* -------------------- Inline Editors -------------------- */

    function startInlineEdit(buttonEl, { value, maxLength = 120, ariaLabel = "Edit text", allowEmpty = false, onCommit }) {
        if (!buttonEl || !buttonEl.parentNode) return;
        const input = document.createElement("input");
        input.type = "text";
        input.className = "ts-inline-input";
        input.maxLength = maxLength;
        input.setAttribute("aria-label", ariaLabel);
        input.value = value;

        buttonEl.replaceWith(input);
        input.focus();
        input.select();

        let finished = false;
        const finish = (shouldCommit) => {
            if (finished) return;
            finished = true;
            if (shouldCommit) {
                const next = input.value.trim();
                if (next || allowEmpty) {
                    onCommit(next);
                    return;
                }
            }
            if (input.parentNode) {
                input.replaceWith(buttonEl);
            }
        };

        input.addEventListener("keydown", (e) => {
            if (e.key === "Enter") {
                e.preventDefault();
                finish(true);
            } else if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                finish(false);
            }
        });

        input.addEventListener("blur", () => {
            finish(true);
        });
    }

    function startNumberEdit(buttonEl, { value, ariaLabel, onCommit }) {
        if (!buttonEl || !buttonEl.parentNode) return;
        const input = document.createElement("input");
        input.type = "number";
        input.step = "any";
        input.min = "0";
        input.max = "100";
        input.inputMode = "decimal";
        input.className = "field-pill ts-target-input";
        input.setAttribute("aria-label", ariaLabel);
        input.placeholder = "0-100";
        input.value = value === null || value === undefined ? "" : String(value);

        buttonEl.replaceWith(input);
        input.focus();
        input.select();

        let finished = false;
        const finish = (shouldCommit) => {
            if (finished) return;
            finished = true;
            if (shouldCommit) {
                const raw = input.value.trim();
                if (raw === "") {
                    onCommit(null);
                    return;
                }
                const val = Number(raw);
                if (!Number.isFinite(val) || val < 0 || val > 100) {
                    ctx.showToast("Enter a target between 0 and 100");
                } else {
                    onCommit(round1(val));
                    return;
                }
            }
            if (input.parentNode) {
                input.replaceWith(buttonEl);
            }
        };

        input.addEventListener("keydown", (e) => {
            if (e.key === "Enter") {
                e.preventDefault();
                finish(true);
            } else if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                finish(false);
            }
        });

        input.addEventListener("blur", () => {
            finish(true);
        });
    }

    /* -------------------- Streak, Export & Render Sections -------------------- */

    function getWeekStartKey(dateKey, weekStart) {
        const dt = fromDateKey(dateKey);
        const diff = (dt.getDay() - weekStart + 7) % 7;
        return addDays(dateKey, -diff);
    }

    function computeWeeklyTestStreak(series) {
        const weekStart = state.data && state.data.settings && state.data.settings.weekStart === 1 ? 1 : 0;
        const weekSet = new Set();
        const subjects = series && Array.isArray(series.subjects) ? series.subjects : [];
        for (const s of subjects) {
            const tests = Array.isArray(s.tests) ? s.tests : [];
            for (const t of tests) {
                if ((t.status === "attempted" || t.status === "analysed") && isValidDateKeyStr(t.date)) {
                    weekSet.add(getWeekStartKey(t.date, weekStart));
                }
            }
        }

        const thisWeek = getWeekStartKey(getTodayKey(), weekStart);
        let cursor = weekSet.has(thisWeek) ? thisWeek : addDays(thisWeek, -7);
        let current = 0;
        while (weekSet.has(cursor)) {
            current += 1;
            cursor = addDays(cursor, -7);
        }

        const sortedWeeks = [...weekSet].sort();
        let best = 0;
        let run = 0;
        let prev = null;
        for (const wk of sortedWeeks) {
            if (prev && addDays(prev, 7) === wk) {
                run += 1;
            } else {
                run = 1;
            }
            if (run > best) best = run;
            prev = wk;
        }

        return { current, best };
    }

    function slugifySeriesName(name) {
        const slug = String(name || "series")
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-+|-+$/g, "");
        return slug || "series";
    }

    function buildSeriesMarkdown(series) {
        const lines = [`# ${series.name}`, ""];
        const subjects = Array.isArray(series.subjects) ? series.subjects : [];
        if (subjects.length === 0) {
            lines.push("_No subjects yet._");
            return lines.join("\n");
        }
        for (const subject of subjects) {
            const avg = subjectAverage(subject);
            lines.push(`## ${subject.name} (Avg: ${formatPct(avg)})`, "");
            const tests = Array.isArray(subject.tests) ? subject.tests : [];
            if (tests.length > 0) {
                lines.push("| Test | Topic | Date | Status | Marks | % |");
                lines.push("| --- | --- | --- | --- | --- | --- |");
                for (const t of tests) {
                    const safeName = String(t.name || "").replace(/\|/g, "\\|");
                    const safeTopic = t.topic ? String(t.topic).replace(/\|/g, "\\|") : "—";
                    const dateStr = isValidDateKeyStr(t.date) ? t.date : "—";
                    const marksStr = t.obtained !== null && t.obtained !== undefined ? `${t.obtained}/${t.total}` : `—/${t.total}`;
                    lines.push(`| ${safeName} | ${safeTopic} | ${dateStr} | ${t.status || "upcoming"} | ${marksStr} | ${formatPct(pct(t))} |`);
                }
                lines.push("");
            }

            const todos = Array.isArray(subject.todos) ? subject.todos : [];
            if (todos.length > 0) {
                lines.push("### Topics and questions to complete");
                for (const td of todos) {
                    lines.push(`- [${td.done ? "x" : " "}] ${td.text}`);
                }
                lines.push("");
            }

            const syllabus = Array.isArray(subject.syllabus) ? subject.syllabus : [];
            if (syllabus.length > 0) {
                lines.push("### Syllabus");
                for (const sy of syllabus) {
                    lines.push(`- [${sy.done ? "x" : " "}] ${sy.title}`);
                }
                lines.push("");
            }
        }
        return lines.join("\n");
    }

    function csvCell(val, protectFormula = false) {
        let s = val === null || val === undefined ? "" : String(val);
        if (protectFormula && /^[=+\-@]/.test(s)) {
            s = `'${s}`;
        }
        return `"${s.replace(/"/g, '""')}"`;
    }

    function buildSeriesCsv(series) {
        const rows = [
            ["Subject", "Test", "Topic", "Date", "Status", "Obtained", "Total", "Percent"]
                .map((h) => csvCell(h, false))
                .join(",")
        ];
        const subjects = Array.isArray(series.subjects) ? series.subjects : [];
        for (const subject of subjects) {
            const tests = Array.isArray(subject.tests) ? subject.tests : [];
            for (const t of tests) {
                const p = pct(t);
                rows.push([
                    csvCell(subject.name, true),
                    csvCell(t.name, true),
                    csvCell(t.topic || "", true),
                    csvCell(isValidDateKeyStr(t.date) ? t.date : "", true),
                    csvCell(t.status || "upcoming", true),
                    csvCell(t.obtained !== null && t.obtained !== undefined ? t.obtained : "", false),
                    csvCell(t.total, false),
                    csvCell(p !== null ? p : "", false)
                ].join(","));
            }
        }
        return `\uFEFF${rows.join("\r\n")}`;
    }

    function renderSeriesBar(series) {
        return `
          <div class="surface-card ts-series-bar" role="region" aria-label="Test series selector">
            <div class="ts-series-picker">
              <select class="field-pill ts-series-select" data-field="series-select" aria-label="Select test series"></select>
              <button type="button" class="ts-inline-text ts-series-name-label" data-action="rename-series">${escapeHtml(series.name)}</button>
            </div>
            <div class="ts-series-actions">
              <button type="button" class="btn-secondary-text" data-action="rename-series-btn">Rename</button>
              <button type="button" class="btn-secondary-text" data-action="new-series">New series</button>
              <button type="button" class="btn-secondary-text is-danger" data-action="delete-series">Delete series</button>
            </div>
          </div>
        `;
    }

    function renderGoalBanner(series, overallAvg) {
        if (series.goalPct === null || series.goalPct === undefined) {
            return `
              <div class="ts-goal-unset">
                <button type="button" class="btn-secondary-text" data-action="edit-series-goal">Set goal %</button>
              </div>
            `;
        }
        const avgText = overallAvg === null ? "—" : `${overallAvg}%`;
        const wayPct = overallAvg !== null && series.goalPct > 0
            ? Math.min(100, Math.round((overallAvg / series.goalPct) * 100))
            : (overallAvg !== null && series.goalPct === 0 ? 100 : 0);
        const wayLabel = overallAvg !== null ? `${wayPct}% of the way` : "No scored tests yet";

        return `
          <div class="surface-card ts-goal-banner" role="region" aria-label="Series goal progress">
            <div class="ts-goal-banner-row">
              <span>Average ${escapeHtml(avgText)} &rarr; target <button type="button" class="ts-inline-text ts-goal-value-btn" data-action="edit-series-goal">${escapeHtml(String(series.goalPct))}%</button></span>
              <span class="ts-goal-way">${escapeHtml(wayLabel)}</span>
            </div>
            <div class="ts-bar ts-goal-bar" aria-hidden="true"><span style="width:${wayPct}%"></span></div>
          </div>
        `;
    }

    function renderCountdownBadge(test, todayKey) {
        if ((test.status || "upcoming") !== "upcoming" || !isValidDateKeyStr(test.date)) {
            return "";
        }
        const diff = daysBetween(todayKey, test.date);
        if (diff === 0) {
            return `<span class="ts-countdown is-soon">Today</span>`;
        }
        if (diff === 1) {
            return `<span class="ts-countdown is-soon">Tomorrow</span>`;
        }
        if (diff > 1) {
            return `<span class="ts-countdown">In ${diff} days</span>`;
        }
        const abs = Math.abs(diff);
        return `<span class="ts-countdown is-overdue">Overdue by ${abs} ${abs === 1 ? "day" : "days"}</span>`;
    }

    function renderPctChip(testPct, targetPct) {
        if (testPct === null) {
            return `<span class="ts-chip ts-chip-neutral ts-chip-empty">—</span>`;
        }
        if (targetPct !== null && targetPct !== undefined) {
            if (testPct >= targetPct) {
                return `<span class="ts-chip ts-chip-good">&#10003; ${escapeHtml(formatPct(testPct))}</span>`;
            }
            return `<span class="ts-chip ts-chip-bad">&#8595; ${escapeHtml(formatPct(testPct))}</span>`;
        }
        return `<span class="ts-chip ts-chip-neutral">${escapeHtml(formatPct(testPct))}</span>`;
    }

    function renderTestDetailRow(test) {
        const mistakes = Array.isArray(test.mistakes) ? test.mistakes : [];
        const counts = { concept: 0, silly: 0, time: 0, other: 0 };
        for (const m of mistakes) {
            const key = VALID_MISTAKE_REASONS.has(m.reason) ? m.reason : "other";
            counts[key] += 1;
        }

        const mistakesListHtml = mistakes.map((m) => `
          <div class="ts-mistake-item" data-mistake-id="${escapeHtml(m.id)}">
            <div class="ts-mistake-main">
              <button type="button" class="ts-inline-text ts-mistake-text" data-action="edit-mistake-text">${escapeHtml(m.text)}</button>
              <button type="button" class="ts-inline-text ts-mistake-fix${m.fix ? "" : " is-empty"}" data-action="edit-mistake-fix">${escapeHtml(m.fix || "Add fix")}</button>
            </div>
            <div class="ts-mistake-controls">
              <select class="field-pill ts-mistake-reason" data-field="mistake-reason" aria-label="Mistake reason">
                <option value="concept">Concept</option>
                <option value="silly">Silly</option>
                <option value="time">Time</option>
                <option value="other">Other</option>
              </select>
              <button type="button" class="btn-secondary-text ts-mistake-todo-btn" data-action="mistake-to-todo">Add to tasks box</button>
              <button type="button" class="row-action-btn is-danger" data-action="delete-mistake" aria-label="Delete mistake" title="Delete mistake">${TRASH_ICON_SVG}</button>
            </div>
          </div>
        `).join("");

        const tallyHtml = mistakes.length > 0
            ? `<p class="ts-mistake-tally">Concept ${counts.concept} &middot; Silly ${counts.silly} &middot; Time ${counts.time}${counts.other > 0 ? ` &middot; Other ${counts.other}` : ""}</p>`
            : "";

        return `
          <tr class="ts-detail-row" data-test-id="${escapeHtml(test.id)}">
            <td colspan="6">
              <div class="ts-detail-panel">
                <label class="ts-detail-topic-wrap">
                  <span class="ts-detail-label">Topic</span>
                  <input type="text" class="field-pill ts-detail-topic" data-field="topic" maxlength="200" placeholder="What this test is about (e.g. Kinematics, Laws of Motion)" aria-label="Test topic">
                </label>

                <label class="ts-detail-notes-wrap">
                  <span class="ts-detail-label">Notes</span>
                  <textarea class="field-pill ts-detail-notes" data-field="notes" maxlength="2000" rows="2" placeholder="Notes, takeaways, topics to review..." aria-label="Test notes"></textarea>
                </label>

                <div class="ts-mistakes-section">
                  <span class="ts-detail-label">Mistake log</span>
                  ${mistakes.length > 0 ? `<div class="ts-mistakes-list">${mistakesListHtml}</div>` : ""}
                  ${tallyHtml}
                  <div class="ts-mistake-add-row">
                    <input type="text" class="field-pill ts-mistake-add-input" maxlength="300" placeholder="Add a mistake" aria-label="Add a mistake">
                    <button type="button" class="btn-solid-sm ts-mistake-add-btn" data-action="add-mistake">Add</button>
                  </div>
                </div>

                <div class="ts-detail-actions">
                  <button type="button" class="btn-secondary-text" data-action="duplicate-test">Duplicate test</button>
                </div>
              </div>
            </td>
          </tr>
        `;
    }

    function renderSubjectMistakeSummary(subject) {
        const counts = { concept: 0, silly: 0, time: 0, other: 0 };
        let total = 0;
        const tests = Array.isArray(subject.tests) ? subject.tests : [];
        for (const t of tests) {
            const list = Array.isArray(t.mistakes) ? t.mistakes : [];
            for (const m of list) {
                const key = VALID_MISTAKE_REASONS.has(m.reason) ? m.reason : "other";
                counts[key] += 1;
                total += 1;
            }
        }
        if (total < 3) return "";
        let topKey = "concept";
        for (const key of ["concept", "silly", "time", "other"]) {
            if (counts[key] > counts[topKey]) topKey = key;
        }
        const topCount = counts[topKey];
        const share = Math.round((topCount / total) * 100);
        return `<p class="ts-subject-mistake-summary">Most common mistake type in this subject: ${escapeHtml(MISTAKE_REASON_LABELS[topKey])} (${topCount} of ${total}, ${share}%)</p>`;
    }

    function renderSyllabusSection(subject) {
        const syllabus = Array.isArray(subject.syllabus) ? subject.syllabus : [];
        const total = syllabus.length;
        const done = syllabus.filter((item) => item.done).length;
        const pctVal = total > 0 ? Math.round((done / total) * 100) : 0;
        const isOpen = syllabusOpenState.has(subject.id) ? syllabusOpenState.get(subject.id) : false;

        const itemsHtml = syllabus.map((item) => `
          <div class="ts-syllabus-item${item.done ? " is-done" : ""}" data-syllabus-id="${escapeHtml(item.id)}">
            <input type="checkbox" class="ts-task-check" data-action="toggle-syllabus" aria-label="Mark syllabus topic complete"${item.done ? " checked" : ""}>
            <button type="button" class="ts-inline-text ts-task-text" data-action="edit-syllabus-title">${escapeHtml(item.title)}</button>
            <button type="button" class="row-action-btn is-danger" data-action="delete-syllabus" aria-label="Delete syllabus topic" title="Delete syllabus topic">${TRASH_ICON_SVG}</button>
          </div>
        `).join("");

        return `
          <details class="ts-syllabus"${isOpen ? " open" : ""}>
            <summary class="ts-syllabus-summary">
              <div class="ts-syllabus-head">
                <span>Syllabus ${done}/${total} (${pctVal}%)</span>
                <div class="ts-bar" aria-hidden="true"><span style="width:${pctVal}%"></span></div>
              </div>
            </summary>
            <div class="ts-syllabus-body">
              ${total > 0 ? `<div class="ts-syllabus-list">${itemsHtml}</div>` : ""}
              <div class="ts-syllabus-add-row">
                <input type="text" class="field-pill ts-syllabus-add-input" maxlength="200" placeholder="Add syllabus topic..." aria-label="Add syllabus topic">
                <button type="button" class="btn-solid-sm ts-syllabus-add-btn" data-action="add-syllabus">Add</button>
              </div>
            </div>
          </details>
        `;
    }

    function renderSubjectChart(subject) {
        const isDefaultOpen = typeof window !== "undefined" ? window.innerWidth > 640 : true;
        const isOpen = chartOpenState.has(subject.id) ? chartOpenState.get(subject.id) : isDefaultOpen;

        const tests = Array.isArray(subject.tests) ? subject.tests : [];
        const scoredEntries = [];
        tests.forEach((t, idx) => {
            const p = pct(t);
            if (p !== null) {
                scoredEntries.push({
                    test: t,
                    pct: p,
                    idx,
                    hasDate: isValidDateKeyStr(t.date)
                });
            }
        });

        scoredEntries.sort((a, b) => {
            if (a.hasDate && b.hasDate) {
                return a.test.date.localeCompare(b.test.date) || (a.idx - b.idx);
            }
            if (a.hasDate) return -1;
            if (b.hasDate) return 1;
            return a.idx - b.idx;
        });

        let bodyHtml;
        if (scoredEntries.length < 2) {
            bodyHtml = `<p class="ts-chart-empty">Add at least 2 scored tests to see progress</p>`;
        } else {
            const w = 320;
            const h = 140;
            const padLeft = 30;
            const padRight = 14;
            const padTop = 14;
            const padBottom = 18;
            const plotW = w - padLeft - padRight;
            const plotH = h - padTop - padBottom;
            const toY = (val) => round1(padTop + (1 - val / 100) * plotH);
            const count = scoredEntries.length;

            const gridLevels = [25, 50, 75];
            const gridHtml = gridLevels.map((lvl) => {
                const y = toY(lvl);
                return `
                  <line x1="${padLeft}" y1="${y}" x2="${w - padRight}" y2="${y}" stroke="var(--border)" stroke-width="1"></line>
                  <text x="${padLeft - 5}" y="${y + 3}" text-anchor="end" fill="var(--text-muted)" font-size="9">${lvl}</text>
                `;
            }).join("");

            let targetHtml = "";
            if (subject.targetPct !== null && subject.targetPct !== undefined) {
                const ty = toY(subject.targetPct);
                const labelY = ty < padTop + 12 ? ty + 11 : ty - 4;
                targetHtml = `
                  <line x1="${padLeft}" y1="${ty}" x2="${w - padRight}" y2="${ty}" stroke="var(--ts-good)" stroke-width="1.2" stroke-dasharray="4 3"></line>
                  <text x="${w - padRight}" y="${labelY}" text-anchor="end" fill="var(--text-muted)" font-size="9">Target ${subject.targetPct}%</text>
                `;
            }

            const coords = scoredEntries.map((entry, idx) => {
                const x = round1(padLeft + (idx / (count - 1)) * plotW);
                const y = toY(entry.pct);
                return { x, y, entry };
            });

            const pointsAttr = coords.map((c) => `${c.x},${c.y}`).join(" ");
            const circlesHtml = coords.map(({ x, y, entry }) => {
                const t = entry.test;
                const titleText = `${t.name}: ${entry.pct}% (${t.obtained}/${t.total})`;
                return `
                  <circle cx="${x}" cy="${y}" r="4" fill="var(--surface)" stroke="var(--accent)" stroke-width="2">
                    <title>${escapeHtml(titleText)}</title>
                  </circle>
                `;
            }).join("");

            const ariaPctList = scoredEntries.map((e) => e.pct).join(", ");
            const ariaLabel = `Progress for ${subject.name}: ${ariaPctList} percent`;

            bodyHtml = `
              <svg class="ts-chart-svg" viewBox="0 0 ${w} ${h}" width="100%" role="img" aria-label="${escapeHtml(ariaLabel)}">
                ${gridHtml}
                ${targetHtml}
                <polyline fill="none" stroke="var(--accent)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" points="${pointsAttr}"></polyline>
                ${circlesHtml}
              </svg>
            `;
        }

        return `
          <details class="ts-chart"${isOpen ? " open" : ""}>
            <summary class="ts-chart-summary">Progress chart</summary>
            <div class="ts-chart-body">${bodyHtml}</div>
          </details>
        `;
    }

    function renderSummaryStrip(series, overallAvg) {
        const subjects = Array.isArray(series.subjects) ? series.subjects : [];
        const scoredSubjects = subjects
            .map((s) => ({ subject: s, avg: subjectAverage(s) }))
            .filter((x) => x.avg !== null);

        let bestEntry = null;
        let weakestEntry = null;
        if (scoredSubjects.length >= 2) {
            bestEntry = scoredSubjects[0];
            weakestEntry = scoredSubjects[0];
            for (const entry of scoredSubjects) {
                if (entry.avg > bestEntry.avg) bestEntry = entry;
                if (entry.avg < weakestEntry.avg) weakestEntry = entry;
            }
        }

        const datedScored = [];
        let seq = 0;
        for (const s of subjects) {
            const list = Array.isArray(s.tests) ? s.tests : [];
            for (const t of list) {
                const p = pct(t);
                if (p !== null && isValidDateKeyStr(t.date)) {
                    datedScored.push({ date: t.date, pct: p, seq });
                }
                seq += 1;
            }
        }
        datedScored.sort((a, b) => a.date.localeCompare(b.date) || (a.seq - b.seq));

        let trendHtml = `<span class="ts-trend-val">—</span>`;
        if (datedScored.length >= 2) {
            let diff;
            if (datedScored.length >= 6) {
                const last3 = datedScored.slice(-3);
                const prev3 = datedScored.slice(-6, -3);
                const meanLast = last3.reduce((acc, x) => acc + x.pct, 0) / 3;
                const meanPrev = prev3.reduce((acc, x) => acc + x.pct, 0) / 3;
                diff = round1(meanLast - meanPrev);
            } else {
                const earlier = datedScored.slice(0, -1);
                const last = datedScored[datedScored.length - 1];
                const meanEarlier = earlier.reduce((acc, x) => acc + x.pct, 0) / earlier.length;
                diff = round1(last.pct - meanEarlier);
            }

            if (Math.abs(diff) < 1) {
                trendHtml = `<span class="ts-trend-val is-steady">&#9679; steady</span>`;
            } else if (diff >= 1) {
                trendHtml = `<span class="ts-trend-val is-up">&#9650; +${diff.toFixed(1)} pts</span>`;
            } else {
                trendHtml = `<span class="ts-trend-val is-down">&#9660; &minus;${Math.abs(diff).toFixed(1)} pts</span>`;
            }
        }

        const { current: streakCurr, best: streakBest } = computeWeeklyTestStreak(series);

        const bestCardHtml = bestEntry
            ? `
              <div class="surface-card ts-stat-card">
                <span class="ts-stat-label">Best subject</span>
                <span class="ts-stat-value">${escapeHtml(formatPct(bestEntry.avg))}</span>
                <span class="ts-stat-sub" title="${escapeHtml(bestEntry.subject.name)}">${escapeHtml(bestEntry.subject.name)}</span>
              </div>
            `
            : "";

        const weakestCardHtml = weakestEntry
            ? `
              <div class="surface-card ts-stat-card">
                <span class="ts-stat-label">Weakest subject</span>
                <span class="ts-stat-value">${escapeHtml(formatPct(weakestEntry.avg))}</span>
                <span class="ts-stat-sub" title="${escapeHtml(weakestEntry.subject.name)}">${escapeHtml(weakestEntry.subject.name)}</span>
              </div>
            `
            : "";

        return `
          <div class="ts-summary-grid" aria-label="Test series summary">
            <div class="surface-card ts-stat-card">
              <span class="ts-stat-label">Overall average</span>
              <span class="ts-stat-value">${escapeHtml(formatPct(overallAvg))}</span>
              <span class="ts-stat-sub">${escapeHtml(String(scoredSubjects.length))} scored subject${scoredSubjects.length === 1 ? "" : "s"}</span>
            </div>
            ${bestCardHtml}
            ${weakestCardHtml}
            <div class="surface-card ts-stat-card">
              <span class="ts-stat-label">Trend</span>
              <span class="ts-stat-value">${trendHtml}</span>
              <span class="ts-stat-sub">${datedScored.length >= 2 ? `${datedScored.length} dated tests` : "Need 2+ dated tests"}</span>
            </div>
            <div class="surface-card ts-stat-card">
              <span class="ts-stat-label">Streak</span>
              <span class="ts-stat-value">${escapeHtml(`${streakCurr} ${streakCurr === 1 ? "week" : "weeks"}`)}</span>
              <span class="ts-stat-sub">${escapeHtml(`Best: ${streakBest} ${streakBest === 1 ? "week" : "weeks"}`)}</span>
            </div>
          </div>
        `;
    }

    function getHeatmapBandClass(testPct) {
        if (testPct === null) return "ts-hm-none";
        if (testPct < 40) return "ts-hm-bad";
        if (testPct < 60) return "ts-hm-warn";
        if (testPct < 80) return "ts-hm-mid";
        return "ts-hm-high";
    }

    function renderHeatmap(subjects) {
        if (!subjects || subjects.length === 0) return "";
        const rowsHtml = subjects.map((subject) => {
            const tests = Array.isArray(subject.tests) ? subject.tests : [];
            const slice = tests.length > 12 ? tests.slice(-12) : tests;
            const cellsHtml = slice.length > 0
                ? slice.map((t) => {
                    const p = pct(t);
                    const rounded = p === null ? null : Math.round(p);
                    const cellText = rounded === null ? "—" : `${rounded}%`;
                    const titleStr = `${t.name}, ${rounded === null ? "No score" : `${rounded}%`}`;
                    return `<span class="ts-hm-cell ${getHeatmapBandClass(p)}" title="${escapeHtml(titleStr)}">${escapeHtml(cellText)}</span>`;
                }).join("")
                : `<span class="ts-chart-empty">No tests</span>`;

            return `
              <div class="ts-heatmap-row">
                <span class="ts-heatmap-subject" title="${escapeHtml(subject.name)}">${escapeHtml(subject.name)}</span>
                <div class="ts-heatmap-cells">${cellsHtml}</div>
              </div>
            `;
        }).join("");

        return `
          <details class="surface-card ts-heatmap-card"${heatmapOpen ? " open" : ""}>
            <summary class="ts-heatmap-summary">
              <span>Score heatmap</span>
              <svg class="ts-disclosure-chevron" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <polyline points="6 9 12 15 18 9"></polyline>
              </svg>
            </summary>
            <div class="ts-heatmap-wrap">
              <div class="ts-heatmap-grid">${rowsHtml}</div>
            </div>
          </details>
        `;
    }

    function renderToolbar() {
        return `
          <div class="ts-toolbar" role="region" aria-label="Sort and filter tests">
            <label class="ts-toolbar-field">
              <span>Subjects</span>
              <select class="field-pill" data-filter-control="subject-sort" aria-label="Sort subjects">
                <option value="manual">Manual</option>
                <option value="name">Name A-Z</option>
                <option value="avg">Average % low to high</option>
                <option value="next-date">Next test date</option>
              </select>
            </label>
            <label class="ts-toolbar-field">
              <span>Tests</span>
              <select class="field-pill" data-filter-control="test-sort" aria-label="Sort tests">
                <option value="manual">Manual</option>
                <option value="date">Date (oldest first)</option>
                <option value="pct">% low to high</option>
              </select>
            </label>
            <label class="ts-toolbar-field">
              <span>Status</span>
              <select class="field-pill" data-filter-control="status-filter" aria-label="Filter tests by status">
                <option value="all">All</option>
                <option value="upcoming">Upcoming</option>
                <option value="attempted">Attempted</option>
                <option value="analysed">Analysed</option>
              </select>
            </label>
            <label class="ts-toolbar-check">
              <input type="checkbox" data-filter-control="auto-revision">
              <span>Auto-add revision reminders</span>
            </label>
            <div class="ts-toolbar-actions">
              <button type="button" class="btn-secondary-text" data-action="open-compare">Compare tests</button>
              <button type="button" class="btn-secondary-text" data-action="export-md">Export .md</button>
              <button type="button" class="btn-secondary-text" data-action="export-csv">Export .csv</button>
            </div>
          </div>
        `;
    }

    function renderSubjectCard(subject, todayKey, subjectIndex, totalSubjects) {
        const avg = subjectAverage(subject);
        const rawTests = Array.isArray(subject.tests) ? subject.tests : [];
        const displayedTests = getDisplayedTests(rawTests);
        const todos = Array.isArray(subject.todos) ? subject.todos : [];
        const doneCount = todos.filter((t) => t.done).length;
        const sortedTodos = [
            ...todos.filter((t) => !t.done),
            ...todos.filter((t) => t.done)
        ];

        const targetLabel = subject.targetPct !== null && subject.targetPct !== undefined
            ? `Target: ${subject.targetPct}%`
            : "Set target";

        const isSubjectManual = subjectSort === "manual";
        const isTestManual = testSort === "manual";

        let testRowsHtml;
        if (displayedTests.length === 0 && statusFilter !== "all") {
            testRowsHtml = `
              <tr class="ts-filter-empty-row">
                <td colspan="6" class="ts-filter-empty">No tests match this filter</td>
              </tr>`;
        } else {
            testRowsHtml = displayedTests.map((test, tIdx) => {
                const testPct = pct(test);
                const countdownHtml = renderCountdownBadge(test, todayKey);
                const isExpanded = expandedTests.has(test.id);
                const testStatus = VALID_STATUSES.has(test.status) ? test.status : "upcoming";
                const statusLabel = testStatus === "analysed" ? "Analysed" : (testStatus === "attempted" ? "Attempted" : "Upcoming");
                const obtainedLabel = test.obtained !== null && test.obtained !== undefined
                    ? (Number.isInteger(test.obtained) ? String(test.obtained) : Number(test.obtained).toFixed(2).replace(/\.?0+$/, ""))
                    : "--";
                const totalLabel = Number.isFinite(Number(test.total)) ? Number(test.total).toFixed(2) : "100.00";
                const scoreLabel = `${obtainedLabel} / ${totalLabel}`;
                const testMoveControlsHtml = isTestManual
                    ? `
                      <span class="ts-drag-handle" data-drag-kind="test" aria-hidden="true" title="Drag to reorder">&#8942;&#8942;</span>
                      <span class="ts-move-btns">
                        <button type="button" class="row-action-btn ts-move-btn" data-action="move-test-up" aria-label="Move up"${tIdx === 0 ? " disabled" : ""}>${ARROW_UP_SVG}</button>
                        <button type="button" class="row-action-btn ts-move-btn" data-action="move-test-down" aria-label="Move down"${tIdx === displayedTests.length - 1 ? " disabled" : ""}>${ARROW_DOWN_SVG}</button>
                      </span>
                    `
                    : "";

                return `
                  <tr class="ts-test-row${testPct !== null ? " is-scored" : ""}${isExpanded ? " is-expanded" : ""}" data-test-id="${escapeHtml(test.id)}"${isTestManual ? ' draggable="true"' : ""}>
                    <td>
                      <button type="button" class="ts-mobile-row-btn" data-action="toggle-test" aria-expanded="${isExpanded ? "true" : "false"}">
                        <span class="ts-mobile-dot is-${testStatus}" aria-hidden="true"></span>
                        <span class="ts-mobile-name">${escapeHtml(test.name)}</span>
                        <span class="ts-mobile-status is-${testStatus}">${statusLabel}</span>
                        <span class="ts-mobile-score">${escapeHtml(scoreLabel)}</span>
                      </button>
                      <div class="ts-name-cell">
                        ${testMoveControlsHtml}
                        <button type="button" class="row-action-btn ts-chevron-btn${isExpanded ? " is-expanded" : ""}" data-action="toggle-test" aria-expanded="${isExpanded ? "true" : "false"}" aria-label="Show test details">${CHEVRON_RIGHT_SVG}</button>
                        <button type="button" class="ts-inline-text ts-test-name" data-action="edit-test-name"${test.topic ? ` title="${escapeHtml(test.topic)}"` : ""}>${escapeHtml(test.name)}</button>
                      </div>
                    </td>
                    <td>
                      <div class="ts-date-cell">
                        <input type="date" class="field-pill ts-date-input" data-field="date" aria-label="Test date">
                        ${countdownHtml}
                      </div>
                    </td>
                    <td>
                      <select class="field-pill ts-status-select" data-field="status" aria-label="Test status">
                        <option value="upcoming">Upcoming</option>
                        <option value="attempted">Attempted</option>
                        <option value="analysed">Analysed</option>
                      </select>
                    </td>
                    <td>
                      <div class="ts-marks-cell">
                        <input type="number" step="any" min="0" inputmode="decimal" class="field-pill ts-num" data-field="obtained" aria-label="Marks obtained" placeholder="—">
                        <span class="ts-marks-sep" aria-hidden="true">/</span>
                        <input type="number" step="any" min="0.01" inputmode="decimal" class="field-pill ts-num" data-field="total" aria-label="Total marks">
                      </div>
                    </td>
                    <td class="ts-pct">${renderPctChip(testPct, subject.targetPct)}</td>
                    <td class="ts-cell-actions">
                      <button type="button" class="row-action-btn is-danger" data-action="delete-test" aria-label="Delete test" title="Delete test">${TRASH_ICON_SVG}</button>
                    </td>
                  </tr>
                  ${isExpanded ? renderTestDetailRow(test) : ""}`;
            }).join("");
        }

        const subjectMoveControlsHtml = isSubjectManual
            ? `
              <span class="ts-drag-handle" data-drag-kind="subject" aria-hidden="true" title="Drag to reorder">&#8942;&#8942;</span>
              <span class="ts-move-btns">
                <button type="button" class="row-action-btn ts-move-btn" data-action="move-subject-up" aria-label="Move up"${subjectIndex === 0 ? " disabled" : ""}>${ARROW_UP_SVG}</button>
                <button type="button" class="row-action-btn ts-move-btn" data-action="move-subject-down" aria-label="Move down"${subjectIndex === totalSubjects - 1 ? " disabled" : ""}>${ARROW_DOWN_SVG}</button>
              </span>
            `
            : "";

        const todosHtml = sortedTodos.map((item) => `
          <div class="ts-task-item${item.done ? " is-done" : ""}" data-todo-id="${escapeHtml(item.id)}">
            <input type="checkbox" class="ts-task-check" data-action="toggle-todo" aria-label="Mark item complete"${item.done ? " checked" : ""}>
            <button type="button" class="ts-inline-text ts-task-text" data-action="edit-todo-text">${escapeHtml(item.text)}</button>
            <button type="button" class="row-action-btn" data-action="todo-to-calendar" aria-label="Add to calendar" title="Add to calendar">${CALENDAR_ICON_SVG}</button>
            <button type="button" class="row-action-btn is-danger" data-action="delete-todo" aria-label="Delete item" title="Delete item">${TRASH_ICON_SVG}</button>
          </div>
        `).join("");

        return `
          <article class="surface-card ts-subject" data-subject-id="${escapeHtml(subject.id)}">
            <div class="ts-subject-head"${isSubjectManual ? ' draggable="true"' : ""}>
              <div class="ts-subject-head-inner">
                <div class="ts-subject-head-top">
                  <div class="ts-name-cell">
                    ${subjectMoveControlsHtml}
                    <button type="button" class="ts-inline-text ts-subject-name" data-action="edit-subject-name">${escapeHtml(subject.name)}</button>
                  </div>
                  <button type="button" class="ts-head-add-btn" data-action="add-test">+ Add test</button>
                </div>
                <div class="ts-subject-head-meta">
                  <button type="button" class="ts-target-btn" data-action="edit-subject-target">${escapeHtml(targetLabel)}</button>
                  <span class="ts-subject-tests-count">${rawTests.length} test${rawTests.length === 1 ? "" : "s"}</span>
                  <span class="ts-subject-avg">Avg ${escapeHtml(formatPct(avg))}</span>
                  <button type="button" class="row-action-btn" data-action="duplicate-subject" aria-label="Duplicate subject" title="Duplicate subject">${DUPLICATE_ICON_SVG}</button>
                  <button type="button" class="row-action-btn is-danger" data-action="delete-subject" aria-label="Delete subject" title="Delete subject">${TRASH_ICON_SVG}</button>
                </div>
              </div>
            </div>
            <div class="ts-table-wrap">
              <table class="ts-table">
                <thead>
                  <tr class="ts-col-headers">
                    <th scope="col">Test name</th>
                    <th scope="col">Date</th>
                    <th scope="col">Status</th>
                    <th scope="col">Marks</th>
                    <th scope="col">%</th>
                    <th scope="col" class="ts-col-actions"><span class="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  ${testRowsHtml}
                  <tr class="ts-add-row">
                    <td colspan="6">
                      <button type="button" class="ts-add-test-btn" data-action="add-test">+ Add test</button>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            ${renderSubjectChart(subject)}

            <div class="ts-tasks">
              <div class="ts-tasks-head">
                <h3 class="ts-tasks-title">Topics and questions to complete</h3>
                <span class="ts-tasks-count">${escapeHtml(String(doneCount))}/${escapeHtml(String(todos.length))} done</span>
              </div>
              ${todos.length > 0 ? `<div class="ts-tasks-list">${todosHtml}</div>` : ""}
              <div class="ts-task-add-row">
                <input type="text" class="field-pill ts-task-add-input" maxlength="300" placeholder="Add topic or question..." aria-label="Add topic or question">
                <button type="button" class="btn-solid-sm ts-task-add-btn" data-action="add-todo">Add</button>
              </div>
              ${renderSubjectMistakeSummary(subject)}
            </div>

            ${renderSyllabusSection(subject)}

            <div class="ts-subject-mobile-footer">
              <span class="ts-subject-avg">Avg ${escapeHtml(formatPct(avg))}</span>
              <div class="ts-subject-mobile-footer-actions">
                <button type="button" class="btn-secondary-text" data-action="duplicate-subject">Duplicate</button>
                <button type="button" class="btn-secondary-text is-danger" data-action="delete-subject">Delete subject</button>
              </div>
            </div>
          </article>
        `;
    }

    function captureDisclosureStates() {
        if (!dom.testsRoot) return;
        const hm = dom.testsRoot.querySelector(".ts-heatmap-card");
        if (hm) heatmapOpen = hm.open;
        for (const card of dom.testsRoot.querySelectorAll("[data-subject-id]")) {
            const subId = card.dataset.subjectId;
            if (!subId) continue;
            const chartEl = card.querySelector(".ts-chart");
            if (chartEl) chartOpenState.set(subId, chartEl.open);
            const sylEl = card.querySelector(".ts-syllabus");
            if (sylEl) syllabusOpenState.set(subId, sylEl.open);
        }
    }

    function syncRenderedInputs(series) {
        if (!dom.testsRoot) return;
        const seriesSelect = dom.testsRoot.querySelector('[data-field="series-select"]');
        if (seriesSelect) {
            seriesSelect.replaceChildren();
            for (const s of state.testSeries) {
                const opt = document.createElement("option");
                opt.value = s.id;
                opt.textContent = s.name;
                seriesSelect.appendChild(opt);
            }
            seriesSelect.value = series.id;
        }

        const subSortEl = dom.testsRoot.querySelector('[data-filter-control="subject-sort"]');
        const testSortEl = dom.testsRoot.querySelector('[data-filter-control="test-sort"]');
        const statusFilterEl = dom.testsRoot.querySelector('[data-filter-control="status-filter"]');
        const autoRevEl = dom.testsRoot.querySelector('[data-filter-control="auto-revision"]');
        if (subSortEl) subSortEl.value = subjectSort;
        if (testSortEl) testSortEl.value = testSort;
        if (statusFilterEl) statusFilterEl.value = statusFilter;
        if (autoRevEl) autoRevEl.checked = series.autoRevision !== false;

        for (const subject of series.subjects) {
            const cardEl = dom.testsRoot.querySelector(`[data-subject-id="${CSS.escape(subject.id)}"]`);
            if (!cardEl) continue;
            for (const test of subject.tests) {
                const rowEl = cardEl.querySelector(`tr[data-test-id="${CSS.escape(test.id)}"]:not(.ts-detail-row)`);
                if (rowEl) {
                    const dateInput = rowEl.querySelector('[data-field="date"]');
                    const statusSelect = rowEl.querySelector('[data-field="status"]');
                    const obtainedInput = rowEl.querySelector('[data-field="obtained"]');
                    const totalInput = rowEl.querySelector('[data-field="total"]');
                    if (dateInput) dateInput.value = isValidDateKeyStr(test.date) ? test.date : "";
                    if (statusSelect) statusSelect.value = VALID_STATUSES.has(test.status) ? test.status : "upcoming";
                    if (obtainedInput) {
                        obtainedInput.value = test.obtained === null || test.obtained === undefined ? "" : String(test.obtained);
                    }
                    if (totalInput) {
                        totalInput.value = String(test.total);
                    }
                }

                const detailRow = cardEl.querySelector(`tr.ts-detail-row[data-test-id="${CSS.escape(test.id)}"]`);
                if (detailRow) {
                    const topicInput = detailRow.querySelector('[data-field="topic"]');
                    const notesInput = detailRow.querySelector('[data-field="notes"]');
                    if (topicInput) topicInput.value = typeof test.topic === "string" ? test.topic : "";
                    if (notesInput) notesInput.value = typeof test.notes === "string" ? test.notes : "";

                    const mistakes = Array.isArray(test.mistakes) ? test.mistakes : [];
                    for (const m of mistakes) {
                        const mEl = detailRow.querySelector(`[data-mistake-id="${CSS.escape(m.id)}"]`);
                        const sel = mEl ? mEl.querySelector('[data-field="mistake-reason"]') : null;
                        if (sel) sel.value = VALID_MISTAKE_REASONS.has(m.reason) ? m.reason : "other";
                    }
                }
            }
        }
    }

    function renderTests() {
        if (!dom.testsRoot) return;
        captureDisclosureStates();
        const series = getActiveSeries();
        const rawSubjects = Array.isArray(series.subjects) ? series.subjects : [];
        const displayedSubjects = getSortedSubjects(rawSubjects);
        const todayKey = getTodayKey();
        const overallAvg = overallSeriesAverage(series);

        let bodyHtml;
        if (rawSubjects.length === 0) {
            bodyHtml = `
              ${renderGoalBanner(series, overallAvg)}
              <div class="surface-card ts-empty">
                <p class="ts-empty-text">No subjects yet. Add your first subject to start tracking tests, scores, and revision topics.</p>
                <button type="button" class="primary-btn" data-action="add-subject">+ Add Subject</button>
              </div>
            `;
        } else {
            bodyHtml = `
              ${renderToolbar()}
              ${renderGoalBanner(series, overallAvg)}
              <div class="ts-subjects-list">${displayedSubjects.map((s, idx) => renderSubjectCard(s, todayKey, idx, displayedSubjects.length)).join("")}</div>
            `;
        }
        dom.testsRoot.innerHTML = `
          <div class="ts-layout">
            <aside class="ts-sidebar">
              ${renderSeriesBar(series)}
              ${renderSummaryStrip(series, overallAvg)}
              ${renderHeatmap(displayedSubjects)}
            </aside>
            <div class="ts-main">
              <div class="ts-topbar">
                <h2 class="page-title ts-page-title">Test Series</h2>
                <div class="ts-topbar-actions">
                  <button type="button" class="btn-secondary-text" data-action="import-tests">Import tests</button>
                  <button type="button" class="primary-btn" data-action="add-subject">+ Add Subject</button>
                </div>
              </div>
              ${bodyHtml}
            </div>
          </div>
        `;

        syncRenderedInputs(series);
    }

    function handleAddTodo(subjectCard) {
        const subjectId = subjectCard ? subjectCard.dataset.subjectId : "";
        const input = subjectCard ? subjectCard.querySelector(".ts-task-add-input") : null;
        if (!subjectId || !input) return;
        const text = input.value.trim().slice(0, 300);
        if (!text) {
            input.focus();
            return;
        }
        const series = getActiveSeries();
        const subject = findSubject(series, subjectId);
        if (!subject) return;
        if (!Array.isArray(subject.todos)) subject.todos = [];
        if (subject.todos.length >= 500) {
            ctx.showToast("Topic list limit reached for this subject.");
            return;
        }
        subject.todos.push({
            id: newId("td"),
            text,
            done: false,
            fromTestId: ""
        });
        ctx.scheduleSave();
        renderTests();
        const updatedCard = dom.testsRoot.querySelector(`[data-subject-id="${CSS.escape(subjectId)}"]`);
        const nextInput = updatedCard ? updatedCard.querySelector(".ts-task-add-input") : null;
        if (nextInput) nextInput.focus();
    }

    function handleAddMistake(detailRow) {
        if (!detailRow) return;
        const subjectCard = detailRow.closest("[data-subject-id]");
        const subjectId = subjectCard ? subjectCard.dataset.subjectId : "";
        const testId = detailRow.dataset.testId || "";
        const input = detailRow.querySelector(".ts-mistake-add-input");
        if (!subjectId || !testId || !input) return;
        const text = input.value.trim().slice(0, 300);
        if (!text) {
            input.focus();
            return;
        }
        const series = getActiveSeries();
        const subject = findSubject(series, subjectId);
        const test = findTest(subject, testId);
        if (!test) return;
        if (!Array.isArray(test.mistakes)) test.mistakes = [];
        if (test.mistakes.length >= 100) {
            ctx.showToast("Mistake log limit reached for this test.");
            return;
        }
        test.mistakes.push({
            id: newId("mk"),
            text,
            reason: "concept",
            fix: ""
        });
        ctx.scheduleSave();
        renderTests();
        const nextDetail = dom.testsRoot.querySelector(`[data-subject-id="${CSS.escape(subjectId)}"] tr.ts-detail-row[data-test-id="${CSS.escape(testId)}"]`);
        const nextInput = nextDetail ? nextDetail.querySelector(".ts-mistake-add-input") : null;
        if (nextInput) nextInput.focus();
    }

    function handleAddSyllabus(subjectCard) {
        const subjectId = subjectCard ? subjectCard.dataset.subjectId : "";
        const input = subjectCard ? subjectCard.querySelector(".ts-syllabus-add-input") : null;
        if (!subjectId || !input) return;
        const title = input.value.trim().slice(0, 200);
        if (!title) {
            input.focus();
            return;
        }
        const series = getActiveSeries();
        const subject = findSubject(series, subjectId);
        if (!subject) return;
        if (!Array.isArray(subject.syllabus)) subject.syllabus = [];
        if (subject.syllabus.length >= 500) {
            ctx.showToast("Syllabus limit reached for this subject.");
            return;
        }
        subject.syllabus.push({
            id: newId("sy"),
            title,
            done: false
        });
        syllabusOpenState.set(subjectId, true);
        ctx.scheduleSave();
        renderTests();
        const updatedCard = dom.testsRoot.querySelector(`[data-subject-id="${CSS.escape(subjectId)}"]`);
        const nextInput = updatedCard ? updatedCard.querySelector(".ts-syllabus-add-input") : null;
        if (nextInput) nextInput.focus();
    }

    function clearDropIndicators() {
        if (!dom.testsRoot) return;
        for (const el of dom.testsRoot.querySelectorAll(".ts-drop-before, .ts-drop-after, .is-dragging")) {
            el.classList.remove("ts-drop-before", "ts-drop-after", "is-dragging");
        }
    }

    function bindDragEvents() {
        const recordHandle = (e) => {
            const handle = e.target.closest(".ts-drag-handle");
            lastPointerHandle = handle ? handle.dataset.dragKind : null;
        };
        dom.testsRoot.addEventListener("pointerdown", recordHandle);
        dom.testsRoot.addEventListener("mousedown", recordHandle);

        dom.testsRoot.addEventListener("dragstart", (e) => {
            const testRow = e.target.closest("tr.ts-test-row");
            if (testRow) {
                if (testSort !== "manual" || lastPointerHandle !== "test") {
                    e.preventDefault();
                    return;
                }
                const card = testRow.closest("[data-subject-id]");
                dragPayload = {
                    kind: "test",
                    subjectId: card ? card.dataset.subjectId : "",
                    testId: testRow.dataset.testId || ""
                };
                testRow.classList.add("is-dragging");
                if (e.dataTransfer) {
                    e.dataTransfer.effectAllowed = "move";
                    e.dataTransfer.setData("text/plain", dragPayload.testId);
                }
                return;
            }

            const headRow = e.target.closest(".ts-subject-head");
            if (headRow) {
                if (subjectSort !== "manual" || lastPointerHandle !== "subject") {
                    e.preventDefault();
                    return;
                }
                const card = headRow.closest("[data-subject-id]");
                dragPayload = {
                    kind: "subject",
                    subjectId: card ? card.dataset.subjectId : ""
                };
                if (card) card.classList.add("is-dragging");
                if (e.dataTransfer) {
                    e.dataTransfer.effectAllowed = "move";
                    e.dataTransfer.setData("text/plain", dragPayload.subjectId);
                }
            }
        });

        dom.testsRoot.addEventListener("dragover", (e) => {
            if (!dragPayload) return;
            for (const el of dom.testsRoot.querySelectorAll(".ts-drop-before, .ts-drop-after")) {
                el.classList.remove("ts-drop-before", "ts-drop-after");
            }

            if (dragPayload.kind === "test") {
                const targetRow = e.target.closest("tr.ts-test-row");
                const card = targetRow ? targetRow.closest("[data-subject-id]") : null;
                if (!targetRow || !card || card.dataset.subjectId !== dragPayload.subjectId || targetRow.dataset.testId === dragPayload.testId) {
                    return;
                }
                e.preventDefault();
                const rect = targetRow.getBoundingClientRect();
                const after = e.clientY >= rect.top + rect.height / 2;
                targetRow.classList.add(after ? "ts-drop-after" : "ts-drop-before");
                return;
            }

            if (dragPayload.kind === "subject") {
                const targetCard = e.target.closest(".ts-subject[data-subject-id]");
                if (!targetCard || targetCard.dataset.subjectId === dragPayload.subjectId) return;
                e.preventDefault();
                const rect = targetCard.getBoundingClientRect();
                const after = e.clientY >= rect.top + rect.height / 2;
                targetCard.classList.add(after ? "ts-drop-after" : "ts-drop-before");
            }
        });

        dom.testsRoot.addEventListener("drop", (e) => {
            if (!dragPayload) return;
            const series = getActiveSeries();

            if (dragPayload.kind === "test") {
                const targetRow = e.target.closest("tr.ts-test-row");
                const card = targetRow ? targetRow.closest("[data-subject-id]") : null;
                if (!targetRow || !card || card.dataset.subjectId !== dragPayload.subjectId || targetRow.dataset.testId === dragPayload.testId) {
                    clearDropIndicators();
                    return;
                }
                e.preventDefault();
                const rect = targetRow.getBoundingClientRect();
                const after = e.clientY >= rect.top + rect.height / 2;
                const subject = findSubject(series, dragPayload.subjectId);
                const fromId = dragPayload.testId;
                clearDropIndicators();
                dragPayload = null;
                if (!subject || !Array.isArray(subject.tests)) return;
                const actualFrom = subject.tests.findIndex((t) => t.id === fromId);
                if (actualFrom === -1) return;
                const [moved] = subject.tests.splice(actualFrom, 1);
                let toIdx = subject.tests.findIndex((t) => t.id === targetRow.dataset.testId);
                if (toIdx === -1) toIdx = subject.tests.length;
                else if (after) toIdx += 1;
                subject.tests.splice(toIdx, 0, moved);
                ctx.scheduleSave();
                renderTests();
                return;
            }

            if (dragPayload.kind === "subject") {
                const targetCard = e.target.closest(".ts-subject[data-subject-id]");
                if (!targetCard || targetCard.dataset.subjectId === dragPayload.subjectId) {
                    clearDropIndicators();
                    return;
                }
                e.preventDefault();
                const rect = targetCard.getBoundingClientRect();
                const after = e.clientY >= rect.top + rect.height / 2;
                const fromId = dragPayload.subjectId;
                clearDropIndicators();
                dragPayload = null;
                const fromIdx = series.subjects.findIndex((s) => s.id === fromId);
                if (fromIdx === -1) return;
                const [moved] = series.subjects.splice(fromIdx, 1);
                let toIdx = series.subjects.findIndex((s) => s.id === targetCard.dataset.subjectId);
                if (toIdx === -1) toIdx = series.subjects.length;
                else if (after) toIdx += 1;
                series.subjects.splice(toIdx, 0, moved);
                ctx.scheduleSave();
                renderTests();
            }
        });

        dom.testsRoot.addEventListener("dragend", () => {
            dragPayload = null;
            lastPointerHandle = null;
            clearDropIndicators();
        });
    }

    function bindTestsEvents() {
        if (eventsBound || !dom.testsRoot) return;
        eventsBound = true;
        bindPushModalEvents();
        bindCompareModalEvents();
        bindDragEvents();

        dom.testsRoot.addEventListener("click", (e) => {
            const actionEl = e.target.closest("[data-action]");
            if (!actionEl) return;

            const action = actionEl.dataset.action;
            const series = getActiveSeries();

            if (action === "rename-series" || action === "rename-series-btn") {
                const labelBtn = dom.testsRoot.querySelector('[data-action="rename-series"]');
                if (!labelBtn) return;
                startInlineEdit(labelBtn, {
                    value: series.name,
                    maxLength: 80,
                    ariaLabel: "Rename test series",
                    onCommit: (nextName) => {
                        series.name = nextName;
                        ctx.scheduleSave();
                        renderTests();
                    }
                });
                return;
            }

            if (action === "new-series") {
                if (state.testSeries.length >= 30) {
                    ctx.showToast("Series limit reached");
                    return;
                }
                const nextSeries = {
                    id: newId("ts"),
                    name: `Series ${state.testSeries.length + 1}`,
                    goalPct: null,
                    autoRevision: true,
                    subjects: []
                };
                state.testSeries.push(nextSeries);
                state.activeSeriesId = nextSeries.id;
                ctx.scheduleSave();
                renderTests();
                return;
            }

            if (action === "delete-series") {
                const idx = state.testSeries.findIndex((s) => s.id === series.id);
                if (idx === -1) return;
                const wasLast = state.testSeries.length === 1;
                const [removed] = state.testSeries.splice(idx, 1);
                state.activeSeriesId = state.testSeries.length > 0
                    ? state.testSeries[Math.max(0, idx - 1)].id
                    : null;
                ctx.scheduleSave();
                renderTests();
                ctx.renderCalendar();
                ctx.showToast("Series deleted", () => {
                    if (wasLast && state.testSeries.length === 1 && state.testSeries[0].subjects.length === 0) {
                        state.testSeries.splice(0, 1, removed);
                    } else {
                        state.testSeries.splice(Math.min(idx, state.testSeries.length), 0, removed);
                    }
                    state.activeSeriesId = removed.id;
                    ctx.scheduleSave();
                    renderTests();
                    ctx.renderCalendar();
                    ctx.dismissToast();
                });
                return;
            }

            if (action === "edit-series-goal") {
                startNumberEdit(actionEl, {
                    value: series.goalPct,
                    ariaLabel: "Series goal percentage",
                    onCommit: (nextGoal) => {
                        series.goalPct = nextGoal;
                        ctx.scheduleSave();
                        renderTests();
                    }
                });
                return;
            }

            if (action === "open-compare") {
                openCompareModal(actionEl);
                return;
            }

            if (action === "import-tests") {
                openImportModal(actionEl);
                return;
            }

            if (action === "export-md") {
                if (typeof ctx.downloadTextFile === "function") {
                    const slug = slugifySeriesName(series.name);
                    ctx.downloadTextFile(`test-series-${slug}-${getTodayKey()}.md`, buildSeriesMarkdown(series), "text/markdown;charset=utf-8");
                    ctx.showToast("Exported test series as Markdown.");
                }
                return;
            }

            if (action === "export-csv") {
                if (typeof ctx.downloadTextFile === "function") {
                    const slug = slugifySeriesName(series.name);
                    ctx.downloadTextFile(`test-series-${slug}-${getTodayKey()}.csv`, buildSeriesCsv(series), "text/csv;charset=utf-8");
                    ctx.showToast("Exported test series as CSV.");
                }
                return;
            }

            if (action === "add-subject") {
                if (series.subjects.length >= 50) {
                    ctx.showToast("Subject limit reached for this series.");
                    return;
                }
                const newSub = {
                    id: newId("sb"),
                    name: "New Subject",
                    targetPct: null,
                    tests: [],
                    todos: [],
                    syllabus: []
                };
                series.subjects.push(newSub);
                ctx.scheduleSave();
                renderTests();
                const newCard = dom.testsRoot.querySelector(`[data-subject-id="${CSS.escape(newSub.id)}"]`);
                const nameBtn = newCard ? newCard.querySelector('[data-action="edit-subject-name"]') : null;
                if (nameBtn) {
                    startInlineEdit(nameBtn, {
                        value: newSub.name,
                        maxLength: 80,
                        ariaLabel: "Edit subject name",
                        onCommit: (nextName) => {
                            newSub.name = nextName;
                            ctx.scheduleSave();
                            renderTests();
                        }
                    });
                }
                return;
            }

            const subjectCard = actionEl.closest("[data-subject-id]");
            const subjectId = subjectCard ? subjectCard.dataset.subjectId : "";
            const subject = findSubject(series, subjectId);
            if (!subject) return;

            if (action === "move-subject-up" || action === "move-subject-down") {
                if (subjectSort !== "manual") return;
                const idx = series.subjects.findIndex((s) => s.id === subjectId);
                const swapIdx = action === "move-subject-up" ? idx - 1 : idx + 1;
                if (idx === -1 || swapIdx < 0 || swapIdx >= series.subjects.length) return;
                [series.subjects[idx], series.subjects[swapIdx]] = [series.subjects[swapIdx], series.subjects[idx]];
                ctx.scheduleSave();
                renderTests();
                return;
            }

            if (action === "duplicate-subject") {
                if (series.subjects.length >= 50) {
                    ctx.showToast("Subject limit reached for this series.");
                    return;
                }
                const idx = series.subjects.findIndex((s) => s.id === subjectId);
                if (idx === -1) return;
                const copy = {
                    id: newId("sb"),
                    name: `${subject.name} (copy)`.slice(0, 80),
                    targetPct: subject.targetPct,
                    tests: (Array.isArray(subject.tests) ? subject.tests : []).map((t) => ({
                        id: newId("tt"),
                        name: t.name,
                        topic: typeof t.topic === "string" ? t.topic : "",
                        date: "",
                        status: "upcoming",
                        obtained: null,
                        total: t.total,
                        notes: "",
                        mistakes: [],
                        revisionScheduled: false
                    })),
                    todos: (Array.isArray(subject.todos) ? subject.todos : []).map((td) => ({
                        id: newId("td"),
                        text: td.text,
                        done: false,
                        fromTestId: ""
                    })),
                    syllabus: (Array.isArray(subject.syllabus) ? subject.syllabus : []).map((sy) => ({
                        id: newId("sy"),
                        title: sy.title,
                        done: false
                    }))
                };
                series.subjects.splice(idx + 1, 0, copy);
                ctx.scheduleSave();
                renderTests();
                ctx.showToast("Subject duplicated");
                return;
            }

            if (action === "edit-subject-name") {
                startInlineEdit(actionEl, {
                    value: subject.name,
                    maxLength: 80,
                    ariaLabel: "Edit subject name",
                    onCommit: (nextName) => {
                        subject.name = nextName;
                        ctx.scheduleSave();
                        renderTests();
                        ctx.renderCalendar();
                    }
                });
                return;
            }

            if (action === "edit-subject-target") {
                startNumberEdit(actionEl, {
                    value: subject.targetPct,
                    ariaLabel: "Target percentage",
                    onCommit: (nextTarget) => {
                        subject.targetPct = nextTarget;
                        ctx.scheduleSave();
                        renderTests();
                    }
                });
                return;
            }

            if (action === "delete-subject") {
                const idx = series.subjects.findIndex((s) => s.id === subjectId);
                if (idx === -1) return;
                const [removed] = series.subjects.splice(idx, 1);
                ctx.scheduleSave();
                renderTests();
                ctx.renderCalendar();
                ctx.showToast("Subject deleted", () => {
                    series.subjects.splice(Math.min(idx, series.subjects.length), 0, removed);
                    ctx.scheduleSave();
                    renderTests();
                    ctx.renderCalendar();
                    ctx.dismissToast();
                });
                return;
            }

            if (action === "add-test") {
                if (!Array.isArray(subject.tests)) subject.tests = [];
                if (subject.tests.length >= 200) {
                    ctx.showToast("Test limit reached for this subject.");
                    return;
                }
                const newTest = {
                    id: newId("tt"),
                    name: "New Test",
                    topic: "",
                    date: "",
                    status: "upcoming",
                    obtained: null,
                    total: 100,
                    notes: "",
                    mistakes: [],
                    revisionScheduled: false
                };
                subject.tests.push(newTest);
                if (typeof window !== "undefined" && window.innerWidth <= 640) {
                    expandedTests.add(newTest.id);
                }
                ctx.scheduleSave();
                renderTests();
                const testRow = dom.testsRoot.querySelector(`[data-subject-id="${CSS.escape(subjectId)}"] tr[data-test-id="${CSS.escape(newTest.id)}"]:not(.ts-detail-row)`);
                const testBtn = testRow ? testRow.querySelector('[data-action="edit-test-name"]') : null;
                if (testBtn) {
                    startInlineEdit(testBtn, {
                        value: newTest.name,
                        maxLength: 120,
                        ariaLabel: "Edit test name",
                        onCommit: (nextName) => {
                            newTest.name = nextName;
                            ctx.scheduleSave();
                            renderTests();
                        }
                    });
                }
                return;
            }

            if (action === "move-test-up" || action === "move-test-down") {
                if (testSort !== "manual" || !Array.isArray(subject.tests)) return;
                const testRow = actionEl.closest("[data-test-id]");
                const testId = testRow ? testRow.dataset.testId : "";
                const idx = subject.tests.findIndex((t) => t.id === testId);
                const swapIdx = action === "move-test-up" ? idx - 1 : idx + 1;
                if (idx === -1 || swapIdx < 0 || swapIdx >= subject.tests.length) return;
                [subject.tests[idx], subject.tests[swapIdx]] = [subject.tests[swapIdx], subject.tests[idx]];
                ctx.scheduleSave();
                renderTests();
                return;
            }

            if (action === "toggle-test") {
                const testRow = actionEl.closest("[data-test-id]");
                const testId = testRow ? testRow.dataset.testId : "";
                if (!testId) return;
                if (expandedTests.has(testId)) expandedTests.delete(testId);
                else expandedTests.add(testId);
                renderTests();
                return;
            }

            if (action === "duplicate-test") {
                const detailRow = actionEl.closest("tr.ts-detail-row");
                const testId = detailRow ? detailRow.dataset.testId : "";
                const idx = Array.isArray(subject.tests) ? subject.tests.findIndex((t) => t.id === testId) : -1;
                if (idx === -1) return;
                if (subject.tests.length >= 200) {
                    ctx.showToast("Test limit reached for this subject.");
                    return;
                }
                const orig = subject.tests[idx];
                const copy = {
                    id: newId("tt"),
                    name: `${orig.name} (copy)`.slice(0, 120),
                    topic: typeof orig.topic === "string" ? orig.topic : "",
                    date: "",
                    status: "upcoming",
                    obtained: null,
                    total: orig.total,
                    notes: "",
                    mistakes: [],
                    revisionScheduled: false
                };
                subject.tests.splice(idx + 1, 0, copy);
                ctx.scheduleSave();
                renderTests();
                ctx.showToast("Test duplicated");
                return;
            }

            if (action === "edit-test-name") {
                const testRow = actionEl.closest("[data-test-id]");
                const test = findTest(subject, testRow ? testRow.dataset.testId : "");
                if (!test) return;
                startInlineEdit(actionEl, {
                    value: test.name,
                    maxLength: 120,
                    ariaLabel: "Edit test name",
                    onCommit: (nextName) => {
                        test.name = nextName;
                        ctx.scheduleSave();
                        renderTests();
                        ctx.renderCalendar();
                    }
                });
                return;
            }

            if (action === "delete-test") {
                const testRow = actionEl.closest("[data-test-id]");
                const testId = testRow ? testRow.dataset.testId : "";
                const idx = subject.tests.findIndex((t) => t.id === testId);
                if (idx === -1) return;
                const [removed] = subject.tests.splice(idx, 1);
                expandedTests.delete(testId);
                ctx.scheduleSave();
                renderTests();
                ctx.renderCalendar();
                ctx.showToast("Test deleted", () => {
                    subject.tests.splice(Math.min(idx, subject.tests.length), 0, removed);
                    ctx.scheduleSave();
                    renderTests();
                    ctx.renderCalendar();
                    ctx.dismissToast();
                });
                return;
            }

            if (action === "add-mistake") {
                handleAddMistake(actionEl.closest("tr.ts-detail-row"));
                return;
            }

            if (action === "edit-mistake-text" || action === "edit-mistake-fix" || action === "delete-mistake" || action === "mistake-to-todo") {
                const detailRow = actionEl.closest("tr.ts-detail-row");
                const test = findTest(subject, detailRow ? detailRow.dataset.testId : "");
                const mistakeEl = actionEl.closest("[data-mistake-id]");
                const mistakeId = mistakeEl ? mistakeEl.dataset.mistakeId : "";
                if (!test || !Array.isArray(test.mistakes)) return;
                const mIdx = test.mistakes.findIndex((m) => m.id === mistakeId);
                if (mIdx === -1) return;
                const mistake = test.mistakes[mIdx];

                if (action === "edit-mistake-text") {
                    startInlineEdit(actionEl, {
                        value: mistake.text,
                        maxLength: 300,
                        ariaLabel: "Edit mistake",
                        onCommit: (nextText) => {
                            mistake.text = nextText;
                            ctx.scheduleSave();
                            renderTests();
                        }
                    });
                    return;
                }

                if (action === "edit-mistake-fix") {
                    startInlineEdit(actionEl, {
                        value: mistake.fix || "",
                        maxLength: 300,
                        ariaLabel: "Edit mistake fix",
                        allowEmpty: true,
                        onCommit: (nextFix) => {
                            mistake.fix = nextFix;
                            ctx.scheduleSave();
                            renderTests();
                        }
                    });
                    return;
                }

                if (action === "delete-mistake") {
                    const [removed] = test.mistakes.splice(mIdx, 1);
                    ctx.scheduleSave();
                    renderTests();
                    ctx.showToast("Mistake deleted", () => {
                        test.mistakes.splice(Math.min(mIdx, test.mistakes.length), 0, removed);
                        ctx.scheduleSave();
                        renderTests();
                        ctx.dismissToast();
                    });
                    return;
                }

                if (action === "mistake-to-todo") {
                    if (!Array.isArray(subject.todos)) subject.todos = [];
                    const text = mistake.text.slice(0, 300);
                    const duplicate = subject.todos.some((t) => t.fromTestId === test.id && t.text === text);
                    if (duplicate) {
                        ctx.showToast("Already in tasks box");
                        return;
                    }
                    if (subject.todos.length >= 500) {
                        ctx.showToast("Topic list limit reached for this subject.");
                        return;
                    }
                    subject.todos.push({
                        id: newId("td"),
                        text,
                        done: false,
                        fromTestId: test.id
                    });
                    ctx.scheduleSave();
                    renderTests();
                    ctx.showToast("Added to tasks box");
                    return;
                }
            }

            if (action === "add-todo") {
                handleAddTodo(subjectCard);
                return;
            }

            if (action === "edit-todo-text") {
                const todoEl = actionEl.closest("[data-todo-id]");
                const todoId = todoEl ? todoEl.dataset.todoId : "";
                const todo = Array.isArray(subject.todos) ? subject.todos.find((t) => t.id === todoId) : null;
                if (!todo) return;
                startInlineEdit(actionEl, {
                    value: todo.text,
                    maxLength: 300,
                    ariaLabel: "Edit topic or question",
                    onCommit: (nextText) => {
                        todo.text = nextText;
                        ctx.scheduleSave();
                        renderTests();
                    }
                });
                return;
            }

            if (action === "todo-to-calendar") {
                const todoEl = actionEl.closest("[data-todo-id]");
                const todoId = todoEl ? todoEl.dataset.todoId : "";
                const todo = Array.isArray(subject.todos) ? subject.todos.find((t) => t.id === todoId) : null;
                if (!todo) return;
                openPushModal(subject, todo, actionEl);
                return;
            }

            if (action === "delete-todo") {
                const todoEl = actionEl.closest("[data-todo-id]");
                const todoId = todoEl ? todoEl.dataset.todoId : "";
                const idx = Array.isArray(subject.todos) ? subject.todos.findIndex((t) => t.id === todoId) : -1;
                if (idx === -1) return;
                const [removed] = subject.todos.splice(idx, 1);
                ctx.scheduleSave();
                renderTests();
                ctx.showToast("Item deleted", () => {
                    subject.todos.splice(Math.min(idx, subject.todos.length), 0, removed);
                    ctx.scheduleSave();
                    renderTests();
                    ctx.dismissToast();
                });
                return;
            }

            if (action === "add-syllabus") {
                handleAddSyllabus(subjectCard);
                return;
            }

            if (action === "edit-syllabus-title") {
                const sylEl = actionEl.closest("[data-syllabus-id]");
                const sylId = sylEl ? sylEl.dataset.syllabusId : "";
                const item = Array.isArray(subject.syllabus) ? subject.syllabus.find((s) => s.id === sylId) : null;
                if (!item) return;
                startInlineEdit(actionEl, {
                    value: item.title,
                    maxLength: 200,
                    ariaLabel: "Edit syllabus topic",
                    onCommit: (nextTitle) => {
                        item.title = nextTitle;
                        ctx.scheduleSave();
                        renderTests();
                    }
                });
                return;
            }

            if (action === "delete-syllabus") {
                const sylEl = actionEl.closest("[data-syllabus-id]");
                const sylId = sylEl ? sylEl.dataset.syllabusId : "";
                const idx = Array.isArray(subject.syllabus) ? subject.syllabus.findIndex((s) => s.id === sylId) : -1;
                if (idx === -1) return;
                const [removed] = subject.syllabus.splice(idx, 1);
                ctx.scheduleSave();
                renderTests();
                ctx.showToast("Syllabus item deleted", () => {
                    subject.syllabus.splice(Math.min(idx, subject.syllabus.length), 0, removed);
                    ctx.scheduleSave();
                    renderTests();
                    ctx.dismissToast();
                });
            }
        });

        dom.testsRoot.addEventListener("change", (e) => {
            const target = e.target;

            if (target.dataset.field === "series-select") {
                if (state.testSeries.some((s) => s.id === target.value)) {
                    state.activeSeriesId = target.value;
                    renderTests();
                }
                return;
            }

            const series = getActiveSeries();

            const filterCtrl = target.dataset.filterControl;
            if (filterCtrl === "subject-sort") {
                subjectSort = target.value;
                renderTests();
                return;
            }
            if (filterCtrl === "test-sort") {
                testSort = target.value;
                renderTests();
                return;
            }
            if (filterCtrl === "status-filter") {
                statusFilter = target.value;
                renderTests();
                return;
            }
            if (filterCtrl === "auto-revision") {
                series.autoRevision = Boolean(target.checked);
                ctx.scheduleSave();
                renderTests();
                return;
            }

            const subjectCard = target.closest("[data-subject-id]");
            const subject = findSubject(series, subjectCard ? subjectCard.dataset.subjectId : "");
            if (!subject) return;

            if (target.dataset.action === "toggle-todo") {
                const todoEl = target.closest("[data-todo-id]");
                const todoId = todoEl ? todoEl.dataset.todoId : "";
                const todo = Array.isArray(subject.todos) ? subject.todos.find((t) => t.id === todoId) : null;
                if (!todo) return;
                todo.done = Boolean(target.checked);
                ctx.scheduleSave();
                renderTests();
                return;
            }

            if (target.dataset.action === "toggle-syllabus") {
                const sylEl = target.closest("[data-syllabus-id]");
                const sylId = sylEl ? sylEl.dataset.syllabusId : "";
                const item = Array.isArray(subject.syllabus) ? subject.syllabus.find((s) => s.id === sylId) : null;
                if (!item) return;
                item.done = Boolean(target.checked);
                syllabusOpenState.set(subject.id, true);
                ctx.scheduleSave();
                renderTests();
                return;
            }

            const field = target.dataset.field;
            if (!field) return;
            const testRow = target.closest("[data-test-id]");
            const test = findTest(subject, testRow ? testRow.dataset.testId : "");
            if (!test) return;

            if (field === "mistake-reason") {
                const mistakeEl = target.closest("[data-mistake-id]");
                const mistakeId = mistakeEl ? mistakeEl.dataset.mistakeId : "";
                const mistake = Array.isArray(test.mistakes) ? test.mistakes.find((m) => m.id === mistakeId) : null;
                if (!mistake) return;
                mistake.reason = VALID_MISTAKE_REASONS.has(target.value) ? target.value : "other";
                ctx.scheduleSave();
                renderTests();
                return;
            }

            if (field === "topic") {
                test.topic = target.value.trim().slice(0, 200);
                ctx.scheduleSave();
                const nameBtn = subjectCard
                    ? subjectCard.querySelector(`tr.ts-test-row[data-test-id="${CSS.escape(test.id)}"] [data-action="edit-test-name"]`)
                    : null;
                if (nameBtn) {
                    if (test.topic) nameBtn.title = test.topic;
                    else nameBtn.removeAttribute("title");
                }
                return;
            }

            if (field === "notes") {
                test.notes = target.value.trim().slice(0, 2000);
                ctx.scheduleSave();
                return;
            }

            if (field === "date") {
                const rawDate = target.value.trim();
                test.date = isValidDateKeyStr(rawDate) ? rawDate : "";
                ctx.scheduleSave();
                renderTests();
                ctx.renderCalendar();
                return;
            }

            if (field === "status") {
                const nextStatus = VALID_STATUSES.has(target.value) ? target.value : "upcoming";
                test.status = nextStatus;
                ctx.scheduleSave();
                if (nextStatus === "attempted") {
                    maybeScheduleRevisionReminders(series, subject, test);
                }
                renderTests();
                ctx.renderCalendar();
                return;
            }

            const raw = target.value.trim();
            if (field === "obtained") {
                if (raw === "") {
                    test.obtained = null;
                    ctx.scheduleSave();
                    renderTests();
                    return;
                }
                const val = Number(raw);
                if (!Number.isFinite(val) || val < 0) {
                    ctx.showToast("Enter a valid number");
                    renderTests();
                    return;
                }
                if (val > test.total) {
                    test.obtained = test.total;
                    ctx.showToast("Marks cannot exceed total");
                } else {
                    test.obtained = val;
                }
                const autoAttempted = test.status === "upcoming";
                if (autoAttempted) {
                    test.status = "attempted";
                }
                ctx.scheduleSave();
                if (autoAttempted) {
                    maybeScheduleRevisionReminders(series, subject, test);
                    ctx.renderCalendar();
                }
                renderTests();
                return;
            }

            if (field === "total") {
                const val = Number(raw);
                if (!raw || !Number.isFinite(val) || val <= 0) {
                    ctx.showToast("Enter a valid number");
                    renderTests();
                    return;
                }
                test.total = val;
                if (test.obtained !== null && test.obtained > test.total) {
                    test.obtained = test.total;
                }
                ctx.scheduleSave();
                renderTests();
            }
        });

        dom.testsRoot.addEventListener("keydown", (e) => {
            if (e.key !== "Enter") return;
            const todoInput = e.target.closest(".ts-task-add-input");
            if (todoInput) {
                e.preventDefault();
                handleAddTodo(todoInput.closest("[data-subject-id]"));
                return;
            }
            const mistakeInput = e.target.closest(".ts-mistake-add-input");
            if (mistakeInput) {
                e.preventDefault();
                handleAddMistake(mistakeInput.closest("tr.ts-detail-row"));
                return;
            }
            const syllabusInput = e.target.closest(".ts-syllabus-add-input");
            if (syllabusInput) {
                e.preventDefault();
                handleAddSyllabus(syllabusInput.closest("[data-subject-id]"));
            }
        });
    }

    return {
        bindTestsEvents,
        renderTests
    };
}
