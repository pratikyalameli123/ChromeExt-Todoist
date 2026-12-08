/* ==========================================================================
   FILE: tests.js
   Lazy-Loaded Test Series Tracker Module
   ========================================================================== */

import { getTodayKey, formatShortDate, escapeHtml } from "./dates.js";

const TRASH_ICON_SVG = `
<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <polyline points="3 6 5 6 21 6"></polyline>
    <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path>
    <path d="M10 11v6"></path>
    <path d="M14 11v6"></path>
</svg>`;

export function createTestsModule(ctx) {
    const { state, dom } = ctx;
    let eventsBound = false;

    function newId(prefix) {
        return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    }

    function round1(n) {
        return Math.round(n * 10) / 10;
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

    function startInlineEdit(buttonEl, { value, maxLength = 120, ariaLabel = "Edit text", onCommit }) {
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
                if (next) {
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

    function renderSubjectCard(subject) {
        const avg = subjectAverage(subject);
        const tests = Array.isArray(subject.tests) ? subject.tests : [];
        const todos = Array.isArray(subject.todos) ? subject.todos : [];
        const doneCount = todos.filter((t) => t.done).length;
        const sortedTodos = [
            ...todos.filter((t) => !t.done),
            ...todos.filter((t) => t.done)
        ];

        const testRowsHtml = tests.map((test) => {
            const testPct = pct(test);
            return `
              <tr data-test-id="${escapeHtml(test.id)}">
                <td>
                  <button type="button" class="ts-inline-text ts-test-name" data-action="edit-test-name">${escapeHtml(test.name)}</button>
                </td>
                <td>
                  <div class="ts-marks-cell">
                    <input type="number" step="any" min="0" inputmode="decimal" class="field-pill ts-num" data-field="obtained" aria-label="Marks obtained" placeholder="—">
                    <span class="ts-marks-sep" aria-hidden="true">/</span>
                    <input type="number" step="any" min="0.01" inputmode="decimal" class="field-pill ts-num" data-field="total" aria-label="Total marks">
                  </div>
                </td>
                <td class="ts-pct">${escapeHtml(formatPct(testPct))}</td>
                <td class="ts-cell-actions">
                  <button type="button" class="row-action-btn is-danger" data-action="delete-test" aria-label="Delete test" title="Delete test">${TRASH_ICON_SVG}</button>
                </td>
              </tr>`;
        }).join("");

        const todosHtml = sortedTodos.map((item) => `
          <div class="ts-task-item${item.done ? " is-done" : ""}" data-todo-id="${escapeHtml(item.id)}">
            <input type="checkbox" class="ts-task-check" data-action="toggle-todo" aria-label="Mark item complete"${item.done ? " checked" : ""}>
            <button type="button" class="ts-inline-text ts-task-text" data-action="edit-todo-text">${escapeHtml(item.text)}</button>
            <button type="button" class="row-action-btn is-danger" data-action="delete-todo" aria-label="Delete item" title="Delete item">${TRASH_ICON_SVG}</button>
          </div>
        `).join("");

        return `
          <article class="surface-card ts-subject" data-subject-id="${escapeHtml(subject.id)}">
            <div class="ts-table-wrap">
              <table class="ts-table">
                <thead>
                  <tr class="ts-subject-head-row">
                    <th colspan="4" class="ts-subject-head">
                      <div class="ts-subject-head-inner">
                        <button type="button" class="ts-inline-text ts-subject-name" data-action="edit-subject-name">${escapeHtml(subject.name)}</button>
                        <div class="ts-subject-head-meta">
                          <span class="ts-subject-avg">Avg ${escapeHtml(formatPct(avg))}</span>
                          <button type="button" class="row-action-btn is-danger" data-action="delete-subject" aria-label="Delete subject" title="Delete subject">${TRASH_ICON_SVG}</button>
                        </div>
                      </div>
                    </th>
                  </tr>
                  <tr class="ts-col-headers">
                    <th scope="col">Test name</th>
                    <th scope="col">Marks</th>
                    <th scope="col">%</th>
                    <th scope="col" class="ts-col-actions"><span class="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  ${testRowsHtml}
                  <tr class="ts-add-row">
                    <td colspan="4">
                      <button type="button" class="ts-add-test-btn" data-action="add-test">+ Add test</button>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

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
            </div>
          </article>
        `;
    }

    function syncRenderedTestInputs(series) {
        if (!dom.testsRoot) return;
        for (const subject of series.subjects) {
            const cardEl = dom.testsRoot.querySelector(`[data-subject-id="${CSS.escape(subject.id)}"]`);
            if (!cardEl) continue;
            for (const test of subject.tests) {
                const rowEl = cardEl.querySelector(`[data-test-id="${CSS.escape(test.id)}"]`);
                if (!rowEl) continue;
                const obtainedInput = rowEl.querySelector('[data-field="obtained"]');
                const totalInput = rowEl.querySelector('[data-field="total"]');
                if (obtainedInput) {
                    obtainedInput.value = test.obtained === null || test.obtained === undefined ? "" : String(test.obtained);
                }
                if (totalInput) {
                    totalInput.value = String(test.total);
                }
            }
        }
    }

    function renderTests() {
        if (!dom.testsRoot) return;
        const series = getActiveSeries();
        const subjects = Array.isArray(series.subjects) ? series.subjects : [];

        const bodyHtml = subjects.length === 0
            ? `
              <div class="surface-card ts-empty">
                <p class="ts-empty-text">No subjects yet. Add your first subject to start tracking tests, scores, and revision topics.</p>
                <button type="button" class="primary-btn" data-action="add-subject">+ Add Subject</button>
              </div>
            `
            : `<div class="ts-subjects-list">${subjects.map(renderSubjectCard).join("")}</div>`;

        dom.testsRoot.innerHTML = `
          <div class="ts-topbar">
            <h2 class="page-title ts-page-title">Test Series</h2>
            <button type="button" class="primary-btn" data-action="add-subject">+ Add Subject</button>
          </div>
          ${bodyHtml}
        `;

        syncRenderedTestInputs(series);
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

    function bindTestsEvents() {
        if (eventsBound || !dom.testsRoot) return;
        eventsBound = true;

        dom.testsRoot.addEventListener("click", (e) => {
            const actionEl = e.target.closest("[data-action]");
            if (!actionEl) return;

            const action = actionEl.dataset.action;
            const series = getActiveSeries();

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

            if (action === "edit-subject-name") {
                startInlineEdit(actionEl, {
                    value: subject.name,
                    maxLength: 80,
                    ariaLabel: "Edit subject name",
                    onCommit: (nextName) => {
                        subject.name = nextName;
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
                ctx.showToast("Subject deleted", () => {
                    series.subjects.splice(Math.min(idx, series.subjects.length), 0, removed);
                    ctx.scheduleSave();
                    renderTests();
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
                    date: "",
                    status: "upcoming",
                    obtained: null,
                    total: 100,
                    rank: null,
                    percentile: null,
                    notes: "",
                    mistakes: [],
                    revisionScheduled: false
                };
                subject.tests.push(newTest);
                ctx.scheduleSave();
                renderTests();
                const testRow = dom.testsRoot.querySelector(`[data-subject-id="${CSS.escape(subjectId)}"] [data-test-id="${CSS.escape(newTest.id)}"]`);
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
                ctx.scheduleSave();
                renderTests();
                ctx.showToast("Test deleted", () => {
                    subject.tests.splice(Math.min(idx, subject.tests.length), 0, removed);
                    ctx.scheduleSave();
                    renderTests();
                    ctx.dismissToast();
                });
                return;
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
            }
        });

        dom.testsRoot.addEventListener("change", (e) => {
            const target = e.target;
            const series = getActiveSeries();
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

            const field = target.dataset.field;
            if (field !== "obtained" && field !== "total") return;
            const testRow = target.closest("[data-test-id]");
            const test = findTest(subject, testRow ? testRow.dataset.testId : "");
            if (!test) return;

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
                if (test.status === "upcoming") {
                    test.status = "attempted";
                }
                ctx.scheduleSave();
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
            const addInput = e.target.closest(".ts-task-add-input");
            if (!addInput) return;
            e.preventDefault();
            handleAddTodo(addInput.closest("[data-subject-id]"));
        });
    }

    return {
        bindTestsEvents,
        renderTests
    };
}
