/* ==========================================================================
   FILE: tasks.js
   Task Data Access, Rollover, Quick-Add Composer, and Task List View
   ========================================================================== */

import {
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

export function createTasksModule(ctx) {
    const { state, dom } = ctx;

    /* -------------------- Data Access Helpers -------------------- */

    function getAllDateKeys() {
        return Object.keys(state.data.tasks || {})
            .filter((k) => DATE_KEY_RE.test(k))
            .sort();
    }

    function getTasksForDate(dateKey) {
        const tasksMap = state.data.tasks || {};
        return Array.isArray(tasksMap[dateKey]) ? tasksMap[dateKey] : [];
    }

    function setTasksForDate(dateKey, tasksArray) {
        if (!state.data.tasks) state.data.tasks = {};
        if (!tasksArray || tasksArray.length === 0) {
            delete state.data.tasks[dateKey];
        } else {
            state.data.tasks[dateKey] = tasksArray;
        }
    }

    function createTask(dateKey, payload) {
        const todayKey = getTodayKey();
        if (!dateKey || dateKey < todayKey) {
            return null;
        }

        const fromDate = payload.fromDate && payload.fromDate >= todayKey ? payload.fromDate : dateKey;
        const toDate = payload.toDate && payload.toDate >= fromDate ? payload.toDate : fromDate;

        const task = {
            ...payload,
            id: `t_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            title: payload.title.trim(),
            done: false,
            focused: Boolean(payload.focused),
            priority: payload.priority || "medium",
            time: payload.time || "",
            fromDate,
            toDate,
            rangeGroupId: payload.rangeGroupId || "",
            notes: (payload.notes || "").trim(),
            subtasks: Array.isArray(payload.subtasks) ? payload.subtasks : [],
            planId: payload.planId || "",
            stepId: payload.stepId || ""
        };

        const existing = [...getTasksForDate(dateKey), task];
        setTasksForDate(dateKey, existing);
        ctx.scheduleSave();
        return task;
    }

    function createTaskRange(fromDateKey, toDateKey, payload) {
        const todayKey = getTodayKey();
        const safeFrom = fromDateKey && fromDateKey >= todayKey ? fromDateKey : todayKey;
        const safeTo = toDateKey && toDateKey >= safeFrom ? toDateKey : safeFrom;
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
        const todayList = [...getTasksForDate(todayKey)];

        for (const key of allKeys) {
            if (key >= todayKey) continue;
            const tasks = getTasksForDate(key);
            const unfinished = tasks.filter((t) => !t.done);
            if (unfinished.length === 0) continue;

            const completedOnly = tasks.filter((t) => t.done);
            setTasksForDate(key, completedOnly);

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

    function calculateCompletionStreak() {
        const todayKey = getTodayKey();
        let streak = 0;

        const todayTasks = getTasksForDate(todayKey);
        if (todayTasks.length > 0 && todayTasks.every((t) => t.done)) {
            streak += 1;
        }

        let cursor = addDays(todayKey, -1);
        for (let i = 0; i < 365; i++) {
            const dayTasks = getTasksForDate(cursor);
            if (dayTasks.length > 0 && dayTasks.every((t) => t.done)) {
                streak += 1;
                cursor = addDays(cursor, -1);
            } else {
                break;
            }
        }
        return streak;
    }

    /* -------------------- Composer (Quick-Add) -------------------- */

    function openComposer() {
        const todayKey = getTodayKey();
        const isSearching = state.searchQuery.trim().length > 0;
        if (!isSearching && state.selectedDate < todayKey) {
            ctx.showToast("Cannot add tasks to past dates.");
            return;
        }

        const defaultDate = state.selectedDate < todayKey ? todayKey : state.selectedDate;
        dom.composerForm.hidden = false;
        dom.composerFromDate.min = todayKey;
        dom.composerFromDate.value = defaultDate;
        dom.composerToDate.min = defaultDate;
        dom.composerToDate.value = defaultDate;
        dom.composerPriority.value = "medium";
        if (dom.composerTime) dom.composerTime.value = "";
        dom.composerNotes.value = "";
        dom.composerNotes.hidden = true;
        dom.toggleNotesBtn.textContent = "+ Note";
        dom.quickParsePreview.replaceChildren();
        dom.composerTitle.focus();
    }

    function closeComposer() {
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
            chips.push(`Time: ${formatTime(parsed.time)}`);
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

    function updateHeaderAndProgress() {
        const todayKey = getTodayKey();
        const isSearching = state.searchQuery.trim().length > 0;
        const isPastDate = !isSearching && state.selectedDate < todayKey;

        dom.openComposerBtn.hidden = isPastDate;
        if (isPastDate && !dom.composerForm.hidden) {
            closeComposer();
        }

        if (isSearching) {
            dom.selectedDateSubtitle.textContent = "SEARCH ACROSS ALL DATES";
            dom.selectedDateSubtitle.classList.remove("is-muted");
            dom.selectedDateHeading.textContent = `Results for "${state.searchQuery.trim()}"`;
            dom.moveUnfinishedBtn.hidden = true;
            dom.progressSection.hidden = true;
            return;
        }

        dom.progressSection.hidden = false;
        dom.selectedDateHeading.textContent = formatFullDate(state.selectedDate);

        if (state.selectedDate === todayKey) {
            dom.selectedDateSubtitle.textContent = "TODAY";
            dom.selectedDateSubtitle.classList.remove("is-muted");
        } else if (state.selectedDate === addDays(todayKey, 1)) {
            dom.selectedDateSubtitle.textContent = "TOMORROW";
            dom.selectedDateSubtitle.classList.remove("is-muted");
        } else if (state.selectedDate > todayKey) {
            const diffDays = Math.round(
                (fromDateKey(state.selectedDate).getTime() - fromDateKey(todayKey).getTime()) / 86400000
            );
            dom.selectedDateSubtitle.textContent = `IN ${diffDays} DAYS`;
            dom.selectedDateSubtitle.classList.remove("is-muted");
        } else {
            dom.selectedDateSubtitle.textContent = "PAST DATE · READ ONLY";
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
    }

    function renderEmptyState(isSearching) {
        const todayKey = getTodayKey();
        const isPastDate = !isSearching && state.selectedDate < todayKey;
        let title = "No tasks scheduled for this day";
        let sub = "Press N or click New Task to plan something.";

        if (isSearching) {
            title = "No matching tasks found";
            sub = "Try another keyword or clear your search filter.";
        } else if (state.filter === "active") {
            title = "All tasks completed";
            sub = "Everything on this day is checked off.";
        } else if (state.filter === "completed") {
            title = "No completed tasks yet";
            sub = "Check off a task to see it here.";
        } else if (isPastDate) {
            title = "No tasks recorded on this date";
            sub = "Select Today or a future date to add new tasks.";
        }

        dom.emptyState.innerHTML = `
          <div class="empty-state-icon" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="9 11 12 14 22 4"></polyline>
              <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"></path>
            </svg>
          </div>
          <p class="empty-state-title">${escapeHtml(title)}</p>
          <p class="empty-state-sub">${escapeHtml(sub)}</p>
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
            li.innerHTML = `
            <form class="task-edit-form" data-id="${task.id}" data-date="${dateKey}">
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
                </div>
                <div class="composer-actions">
                  <button class="btn-ghost" type="button" data-action="cancel-edit">Cancel</button>
                  <button class="btn-solid-sm" type="submit">Save</button>
                </div>
              </div>
            </form>
          `;
            return li;
        }

        const badges = [];
        if (showDateBadge) {
            badges.push(
                `<button type="button" class="meta-badge meta-badge-link" data-action="jump-date" title="Go to date">${formatShortDate(dateKey)}</button>`
            );
        }
        if (task.time) {
            badges.push(
                `<span class="meta-badge meta-badge-time" title="Scheduled time">${escapeHtml(formatTime(task.time))}</span>`
            );
        }
        if (task.fromDate && task.toDate && task.fromDate !== task.toDate) {
            badges.push(
                `<span class="meta-badge" title="Scheduled date range">${formatShortDate(task.fromDate)} &rarr; ${formatShortDate(task.toDate)}</span>`
            );
        }

        const subtasks = Array.isArray(task.subtasks) ? task.subtasks : [];
        const isSubtasksOpen = subtasks.length > 0 || state.expandedSubtasks.has(task.id);
        if (subtasks.length > 0) {
            const doneSubCount = subtasks.filter((s) => s.done).length;
            badges.push(
                `<button type="button" class="meta-badge" data-action="toggle-subtasks" title="Checklist progress">${doneSubCount}/${subtasks.length}</button>`
            );
        }

        const subtasksHtml = isSubtasksOpen
            ? `
            <div class="subtasks-wrap">
              ${subtasks
                .map(
                    (st) => `
                <div class="subtask-row${st.done ? " is-done" : ""}" data-subtask-id="${st.id}">
                  <button class="subtask-check-btn" type="button" data-action="toggle-subtask" aria-label="${st.done ? "Mark subtask incomplete" : "Mark subtask complete"}">
                    ${st.done
                            ? `<svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>`
                            : ""
                        }
                  </button>
                  <span class="subtask-title">${escapeHtml(st.title)}</span>
                  <button class="subtask-del-btn" type="button" data-action="delete-subtask" aria-label="Remove subtask" title="Remove subtask">
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
                      <line x1="18" y1="6" x2="6" y2="18"></line>
                      <line x1="6" y1="6" x2="18" y2="18"></line>
                    </svg>
                  </button>
                </div>
              `
                )
                .join("")}
              <div class="subtask-add-row">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="var(--text-faint)" stroke-width="2" stroke-linecap="round" aria-hidden="true">
                  <line x1="12" y1="5" x2="12" y2="19"></line>
                  <line x1="5" y1="12" x2="19" y2="12"></line>
                </svg>
                <input
                  class="subtask-add-input"
                  type="text"
                  data-task-id="${task.id}"
                  data-date="${dateKey}"
                  placeholder="Add subtask and press Enter..."
                >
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
            <svg class="task-check-icon" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <polyline points="20 6 9 17 4 12"></polyline>
            </svg>
          </button>
          <div class="task-body">
            <div class="task-top-line">
              <span class="prio-dot" data-priority="${task.priority}" title="${task.priority[0].toUpperCase() + task.priority.slice(1)} priority"></span>
              <span class="task-title">${escapeHtml(task.title)}</span>
              ${badges.length ? `<span class="task-badges">${badges.join("")}</span>` : ""}
            </div>
            ${task.notes ? `<p class="task-notes">${escapeHtml(task.notes)}</p>` : ""}
            ${subtasksHtml}
          </div>
          <div class="task-actions">
            <button class="row-action-btn${task.focused ? " is-pinned" : ""}" type="button" data-action="toggle-focus" aria-label="${task.focused ? "Unpin from Top 3 Focus" : "Pin to Top 3 Focus"}" title="${task.focused ? "Unpin Focus" : "Pin to Top 3 Focus"}">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="${task.focused ? "currentColor" : "none"}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon>
              </svg>
            </button>
            <button class="row-action-btn" type="button" data-action="toggle-subtasks" aria-label="Add or toggle subtasks" title="Subtasks">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <line x1="8" y1="6" x2="21" y2="6"></line>
                <line x1="8" y1="12" x2="21" y2="12"></line>
                <line x1="8" y1="18" x2="21" y2="18"></line>
                <line x1="3" y1="6" x2="3.01" y2="6"></line>
                <line x1="3" y1="12" x2="3.01" y2="12"></line>
                <line x1="3" y1="18" x2="3.01" y2="18"></line>
              </svg>
            </button>
            <button class="row-action-btn" type="button" data-action="edit" aria-label="Edit task" title="Edit">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
                <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
              </svg>
            </button>
            <button class="row-action-btn is-danger" type="button" data-action="delete" aria-label="Delete task" title="Delete">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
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

    function matchesCurrentFilter(task) {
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

    function sortByTimeStable(tasksArray) {
        return tasksArray
            .map((task, idx) => ({ task, idx }))
            .sort((a, b) => {
                const ta = a.task.time || "";
                const tb = b.task.time || "";
                if (ta && tb) return ta.localeCompare(tb) || (a.idx - b.idx);
                if (ta) return -1;
                if (tb) return 1;
                return a.idx - b.idx;
            })
            .map((entry) => entry.task);
    }

    function renderTaskList() {
        updateHeaderAndProgress();
        const query = state.searchQuery.trim().toLowerCase();
        const isSearching = query.length > 0;
        const frag = document.createDocumentFragment();
        let renderedCount = 0;

        if (isSearching) {
            const matchingAll = [];
            for (const dateKey of getAllDateKeys()) {
                const list = getTasksForDate(dateKey);
                for (const task of list) {
                    const titleMatch = task.title.toLowerCase().includes(query);
                    const notesMatch = task.notes && task.notes.toLowerCase().includes(query);
                    const subMatch =
                        Array.isArray(task.subtasks) &&
                        task.subtasks.some((st) => st.title.toLowerCase().includes(query));
                    if (titleMatch || notesMatch || subMatch) {
                        matchingAll.push({ task, dateKey });
                    }
                }
            }

            updateFilterCounts(matchingAll.map((entry) => entry.task));

            for (const entry of matchingAll) {
                if (!matchesCurrentFilter(entry.task)) continue;
                frag.appendChild(buildTaskItemElement(entry.task, entry.dateKey, true));
                renderedCount++;
            }
        } else {
            const list = getTasksForDate(state.selectedDate);
            updateFilterCounts(list);
            const visibleTasks = list.filter(matchesCurrentFilter);
            const pinnedTasks = sortByTimeStable(visibleTasks.filter((t) => t.focused));
            const regularTasks = sortByTimeStable(visibleTasks.filter((t) => !t.focused));

            if (pinnedTasks.length > 0) {
                const totalPinnedOnDay = list.filter((t) => t.focused).length;
                const focusHeader = document.createElement("li");
                focusHeader.className = "focus-section-header";
                focusHeader.innerHTML = `<span>Top 3 Focus</span><span>${totalPinnedOnDay}/3 pinned</span>`;
                frag.appendChild(focusHeader);

                for (const task of pinnedTasks) {
                    frag.appendChild(buildTaskItemElement(task, state.selectedDate, false));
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
                frag.appendChild(buildTaskItemElement(task, state.selectedDate, false));
                renderedCount++;
            }
        }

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

        dom.openComposerBtn.addEventListener("click", () => {
            if (dom.composerForm.hidden) {
                openComposer();
            } else {
                dom.composerTitle.focus();
            }
        });

        dom.cancelComposerBtn.addEventListener("click", closeComposer);

        dom.toggleNotesBtn.addEventListener("click", () => {
            const willShow = dom.composerNotes.hidden;
            dom.composerNotes.hidden = !willShow;
            dom.toggleNotesBtn.textContent = willShow ? "− Note" : "+ Note";
            if (willShow) dom.composerNotes.focus();
        });

        dom.composerTitle.addEventListener("input", updateQuickParsePreview);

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
            const notes = dom.composerNotes.value.trim();

            const createdEntries = createTaskRange(targetFrom, targetTo, {
                title: parsed.title,
                priority: finalPriority,
                time: finalTime,
                notes
            });

            closeComposer();

            for (const entry of createdEntries) {
                ctx.updateCalendarDayIndicator(entry.date);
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

            const list = getTasksForDate(dateKey);
            const idx = list.findIndex((t) => t.id === taskId);
            if (idx === -1) return;

            if (action === "toggle") {
                const task = list[idx];
                task.done = !task.done;
                ctx.scheduleSave();

                if (state.filter === "all") {
                    li.classList.toggle("is-done", task.done);
                    actionBtn.setAttribute("aria-label", task.done ? "Mark as incomplete" : "Mark as complete");
                    updateHeaderAndProgress();
                } else {
                    renderTaskList();
                }

                ctx.updateCalendarDayIndicator(dateKey);
                return;
            }

            if (action === "toggle-focus") {
                const task = list[idx];
                if (!task.focused) {
                    const currentFocusedCount = list.filter((t) => t.focused).length;
                    if (currentFocusedCount >= 3) {
                        ctx.showToast("Top 3 Focus is full — unpin one task first.");
                        return;
                    }
                }
                task.focused = !task.focused;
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
                renderTaskList();
                const input = dom.taskList.querySelector(`.subtask-add-input[data-task-id="${taskId}"]`);
                if (input) input.focus();
                return;
            }

            if (action === "toggle-subtask") {
                const task = list[idx];
                const subRow = actionBtn.closest(".subtask-row");
                if (!subRow || !Array.isArray(task.subtasks)) return;
                const sub = task.subtasks.find((s) => s.id === subRow.dataset.subtaskId);
                if (!sub) return;
                sub.done = !sub.done;
                ctx.scheduleSave();
                renderTaskList();
                return;
            }

            if (action === "delete-subtask") {
                const task = list[idx];
                const subRow = actionBtn.closest(".subtask-row");
                if (!subRow || !Array.isArray(task.subtasks)) return;
                task.subtasks = task.subtasks.filter((s) => s.id !== subRow.dataset.subtaskId);
                ctx.scheduleSave();
                renderTaskList();
                return;
            }

            if (action === "edit") {
                state.editingTaskId = taskId;
                state.editingTaskDate = dateKey;
                renderTaskList();
                const titleInput = dom.taskList.querySelector(".edit-title-input");
                if (titleInput) {
                    titleInput.focus();
                    titleInput.setSelectionRange(titleInput.value.length, titleInput.value.length);
                }
                return;
            }

            if (action === "cancel-edit") {
                state.editingTaskId = null;
                state.editingTaskDate = null;
                renderTaskList();
                return;
            }

            if (action === "delete") {
                const [removed] = list.splice(idx, 1);
                setTasksForDate(dateKey, list);
                ctx.scheduleSave();
                renderTaskList();
                ctx.updateCalendarDayIndicator(dateKey);

                ctx.showToast(`Deleted "${removed.title}"`, () => {
                    const current = [...getTasksForDate(dateKey)];
                    current.splice(Math.min(idx, current.length), 0, removed);
                    setTasksForDate(dateKey, current);
                    ctx.scheduleSave();
                    renderTaskList();
                    ctx.updateCalendarDayIndicator(dateKey);
                    ctx.dismissToast();
                });
            }
        });

        dom.taskList.addEventListener("keydown", (e) => {
            if (e.key !== "Enter") return;
            const input = e.target.closest(".subtask-add-input");
            if (!input) return;
            e.preventDefault();

            const title = input.value.trim();
            if (!title) return;
            const taskId = input.dataset.taskId;
            const dateKey = input.dataset.date;
            const list = getTasksForDate(dateKey);
            const task = list.find((t) => t.id === taskId);
            if (!task) return;

            if (!Array.isArray(task.subtasks)) task.subtasks = [];
            task.subtasks.push({
                id: `st_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
                title,
                done: false
            });
            state.expandedSubtasks.add(taskId);
            ctx.scheduleSave();
            renderTaskList();

            const nextInput = dom.taskList.querySelector(`.subtask-add-input[data-task-id="${taskId}"]`);
            if (nextInput) nextInput.focus();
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

            const newPriority = form.elements.priority.value;
            const newTime = form.elements.time ? form.elements.time.value : (originalTask.time || "");
            const newNotes = form.elements.notes.value.trim();

            const oldList = getTasksForDate(oldDate);
            const idx = oldList.findIndex((t) => t.id === taskId);
            if (idx === -1) return;

            const originalTask = oldList[idx];
            const affectedDates = new Set([oldDate]);

            if (originalTask.rangeGroupId) {
                for (const dKey of getAllDateKeys()) {
                    const dayTasks = getTasksForDate(dKey);
                    const filtered = dayTasks.filter((t) => t.rangeGroupId !== originalTask.rangeGroupId);
                    if (filtered.length !== dayTasks.length) {
                        setTasksForDate(dKey, filtered);
                        affectedDates.add(dKey);
                    }
                }
            } else {
                oldList.splice(idx, 1);
                setTasksForDate(oldDate, oldList);
            }

            const desiredDates = enumerateDateRange(newFrom, newTo);
            const nextGroupId = desiredDates.length > 1
                ? (originalTask.rangeGroupId || `rg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`)
                : "";

            for (const dKey of desiredDates) {
                affectedDates.add(dKey);
                const taskForDay = {
                    ...originalTask,
                    id: dKey === oldDate ? originalTask.id : `t_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
                    title: newTitle,
                    priority: newPriority,
                    time: newTime,
                    fromDate: newFrom,
                    toDate: newTo,
                    rangeGroupId: nextGroupId,
                    notes: newNotes
                };
                setTasksForDate(dKey, [...getTasksForDate(dKey), taskForDay]);
            }

            state.editingTaskId = null;
            state.editingTaskDate = null;
            ctx.scheduleSave();
            renderTaskList();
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

            if (!targetLi || targetLi.dataset.id === draggedId) {
                renderTaskList();
                return;
            }

            const list = [...getTasksForDate(state.selectedDate)];
            const fromIdx = list.findIndex((t) => t.id === draggedId);
            const toIdx = list.findIndex((t) => t.id === targetLi.dataset.id);
            if (fromIdx === -1 || toIdx === -1) return;

            const [moved] = list.splice(fromIdx, 1);
            list.splice(toIdx, 0, moved);
            setTasksForDate(state.selectedDate, list);
            ctx.scheduleSave();
            renderTaskList();
        });

        dom.taskList.addEventListener("dragend", () => {
            state.draggedTaskId = null;
            for (const el of dom.taskList.querySelectorAll(".is-dragging, .is-drag-over")) {
                el.classList.remove("is-dragging", "is-drag-over");
            }
        });

        /* Move Unfinished Tasks from Past Date to Today */
        dom.moveUnfinishedBtn.addEventListener("click", () => {
            const sourceDate = state.selectedDate;
            const todayKey = getTodayKey();
            if (sourceDate >= todayKey) return;

            const sourceList = getTasksForDate(sourceDate);
            const unfinished = sourceList.filter((t) => !t.done);
            if (unfinished.length === 0) return;

            const remaining = sourceList.filter((t) => t.done);
            setTasksForDate(sourceDate, remaining);
            setTasksForDate(todayKey, [...getTasksForDate(todayKey), ...unfinished]);

            ctx.scheduleSave();
            ctx.updateCalendarDayIndicator(sourceDate);
            ctx.updateCalendarDayIndicator(todayKey);
            ctx.selectDate(todayKey);
            ctx.showToast(`Moved ${unfinished.length} unfinished task${unfinished.length > 1 ? "s" : ""} to Today.`);
        });
    }

    return {
        getAllDateKeys,
        getTasksForDate,
        setTasksForDate,
        createTask,
        createTaskRange,
        rolloverUnfinishedPastTasks,
        calculateCompletionStreak,
        openComposer,
        closeComposer,
        updateHeaderAndProgress,
        renderTaskList,
        bindTaskEvents
    };
}
