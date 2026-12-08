/* ==========================================================================
   FILE: calendar.js
   Monthly Calendar Rendering & Day Status Indicators
   ========================================================================== */

import { MONTH_NAMES, pad2, fromDateKey, addDays, getTodayKey, formatFullDate, formatShortDate, escapeHtml } from "./dates.js";

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function createCalendarModule(ctx) {
    const { state, dom } = ctx;
    let lastCalRenderSig = null;

    function syncSelectedDateHighlight() {
        if (!dom.calGrid) return;
        for (const el of dom.calGrid.querySelectorAll(".cal-day.is-selected")) {
            if (el.dataset.date !== state.selectedDate) {
                el.classList.remove("is-selected");
                el.removeAttribute("aria-selected");
            }
        }
        for (const el of dom.calGrid.querySelectorAll(".cal-day")) {
            if (el.dataset.date === state.selectedDate) {
                el.classList.add("is-selected");
                el.setAttribute("aria-selected", "true");
                break;
            }
        }
    }

    function getWeekStart() {
        return state.data.settings && state.data.settings.weekStart === 1 ? 1 : 0;
    }

    function getWeekDates(anchorDateKey) {
        const weekStart = getWeekStart();
        const dt = fromDateKey(anchorDateKey);
        const diff = (dt.getDay() - weekStart + 7) % 7;
        const startKey = addDays(anchorDateKey, -diff);
        const keys = [];
        for (let i = 0; i < 7; i++) {
            keys.push(addDays(startKey, i));
        }
        return keys;
    }

    function renderWeekdaysHeader() {
        if (!dom.calWeekdays) return;
        const weekStart = getWeekStart();
        const spans = [];
        for (let i = 0; i < 7; i++) {
            spans.push(`<span>${escapeHtml(DAY_NAMES[(weekStart + i) % 7])}</span>`);
        }
        dom.calWeekdays.innerHTML = spans.join("");
    }

    function getDateTaskStatus(dateKey, todayKey) {
        return ctx.getDaySummary(dateKey, todayKey);
    }

    function getUpcomingTestsOn(dateKey) {
        const list = [];
        const allSeries = Array.isArray(state.testSeries) ? state.testSeries : [];
        for (const series of allSeries) {
            if (!series || !Array.isArray(series.subjects)) continue;
            for (const subject of series.subjects) {
                if (!subject || !Array.isArray(subject.tests)) continue;
                for (const test of subject.tests) {
                    if (test && test.status === "upcoming" && test.date === dateKey) {
                        list.push(`${subject.name}: ${test.name}`);
                    }
                }
            }
        }
        return list;
    }

    function getUpcomingTestsSig() {
        const parts = [];
        const allSeries = Array.isArray(state.testSeries) ? state.testSeries : [];
        for (const series of allSeries) {
            if (!series || !Array.isArray(series.subjects)) continue;
            for (const subject of series.subjects) {
                if (!subject || !Array.isArray(subject.tests)) continue;
                for (const test of subject.tests) {
                    if (test && test.status === "upcoming" && test.date) {
                        parts.push(`${test.date}:${subject.name}:${test.name}`);
                    }
                }
            }
        }
        return parts.join("|");
    }

    function syncTestMarkOnCell(cell, dateKey) {
        const upcoming = getUpcomingTestsOn(dateKey);
        const existingMark = cell.querySelector(".cal-test-mark");
        if (upcoming.length > 0) {
            cell.classList.add("has-test");
            cell.setAttribute("title", upcoming.join("\n"));
            if (!existingMark) {
                const mark = document.createElement("span");
                mark.className = "cal-test-mark";
                mark.setAttribute("aria-hidden", "true");
                cell.appendChild(mark);
            }
        } else {
            cell.classList.remove("has-test");
            cell.removeAttribute("title");
            if (existingMark) existingMark.remove();
        }
    }

    function updateStatsCard(bestStreak) {
        if (!dom.statWeekDone || !dom.statWeekRate || !dom.statBestStreak) return;
        const todayKey = getTodayKey();
        const weekKeys = getWeekDates(todayKey);
        let weekTotal = 0;
        let weekDone = 0;
        for (const dKey of weekKeys) {
            const summary = ctx.getDaySummary(dKey, todayKey);
            weekTotal += summary.count;
            weekDone += summary.doneCount;
        }
        const rate = weekTotal > 0 ? Math.round((weekDone / weekTotal) * 100) : 0;
        dom.statWeekDone.textContent = String(weekDone);
        dom.statWeekRate.textContent = `${rate}%`;
        dom.statBestStreak.textContent = `${bestStreak}d`;
    }

    function updateCalendarMonthSummary() {
        const todayKey = getTodayKey();
        let openTasks = 0;
        let doneTasks = 0;
        if (state.calView === "week") {
            for (const dateKey of getWeekDates(state.selectedDate)) {
                const summary = ctx.getDaySummary(dateKey, todayKey);
                doneTasks += summary.doneCount;
                openTasks += summary.count - summary.doneCount;
            }
        } else {
            const monthMap = typeof ctx.getMonthSummaryMap === "function"
                ? ctx.getMonthSummaryMap(state.viewYear, state.viewMonth, todayKey)
                : null;
            if (monthMap) {
                for (const summary of monthMap.values()) {
                    doneTasks += summary.doneCount;
                    openTasks += summary.count - summary.doneCount;
                }
            } else {
                const daysInMonth = new Date(state.viewYear, state.viewMonth + 1, 0).getDate();
                const ymPrefix = `${state.viewYear}-${pad2(state.viewMonth + 1)}-`;
                for (let day = 1; day <= daysInMonth; day++) {
                    const summary = ctx.getDaySummary(`${ymPrefix}${pad2(day)}`, todayKey);
                    doneTasks += summary.doneCount;
                    openTasks += summary.count - summary.doneCount;
                }
            }
        }
        dom.calMonthSummary.textContent = `${openTasks} open · ${doneTasks} done`;

        const { currentStreak, bestStreak } = ctx.getStreaks();
        if (currentStreak > 0) {
            dom.calStreakPill.hidden = false;
            dom.calStreakPill.textContent = `${currentStreak}d streak`;
        } else {
            dom.calStreakPill.hidden = true;
        }
        updateStatsCard(bestStreak);
    }

    function updateCalendarDayIndicator(dateKey) {
        updateCalendarMonthSummary();
        const cell = dom.calGrid.querySelector(`.cal-day[data-date="${dateKey}"]`);
        if (!cell) return;
        const todayKey = getTodayKey();
        const status = getDateTaskStatus(dateKey, todayKey);
        cell.classList.toggle("has-tasks", status.count > 0);
        cell.classList.toggle("has-overdue", status.hasOverdue);
        cell.classList.toggle("all-done", status.allDone);

        const dotsWrap = cell.querySelector(".cal-dots");
        if (dotsWrap) {
            const dotCount = Math.min(status.count, 3);
            dotsWrap.innerHTML = '<span class="cal-dot"></span>'.repeat(dotCount);
        }
        syncTestMarkOnCell(cell, dateKey);
    }

    function buildCalendarCell(dateKey, dayNumber, isOutside, todayKey) {
        const status = getDateTaskStatus(dateKey, todayKey);

        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "cal-day";
        btn.dataset.date = dateKey;
        btn.setAttribute("role", "gridcell");
        btn.setAttribute("aria-label", formatFullDate(dateKey));

        if (isOutside) btn.classList.add("is-outside");
        if (dateKey < todayKey) btn.classList.add("is-past");
        if (dateKey === todayKey) btn.classList.add("is-today");
        if (dateKey === state.selectedDate) {
            btn.classList.add("is-selected");
            btn.setAttribute("aria-selected", "true");
        }
        if (status.count > 0) btn.classList.add("has-tasks");
        if (status.hasOverdue) btn.classList.add("has-overdue");
        if (status.allDone) btn.classList.add("all-done");

        const numSpan = document.createElement("span");
        numSpan.textContent = String(dayNumber);
        btn.appendChild(numSpan);

        const dotsWrap = document.createElement("span");
        dotsWrap.className = "cal-dots";
        dotsWrap.setAttribute("aria-hidden", "true");
        const dotCount = Math.min(status.count, 3);
        for (let d = 0; d < dotCount; d++) {
            const dot = document.createElement("span");
            dot.className = "cal-dot";
            dotsWrap.appendChild(dot);
        }
        btn.appendChild(dotsWrap);
        syncTestMarkOnCell(btn, dateKey);

        return btn;
    }

    function renderCalendar(options = null) {
        const todayKey = getTodayKey();
        const weekStart = getWeekStart();
        const rev = typeof ctx.getTasksRevision === "function" ? ctx.getTasksRevision() : -1;
        const weekAnchor = state.calView === "week" ? state.selectedDate : "";
        const testSig = getUpcomingTestsSig();
        const calSig = `${state.calView}|${state.viewYear}|${state.viewMonth}|${weekAnchor}|${weekStart}|${todayKey}|${rev}|${testSig}`;
        if ((!options || !options.force) && calSig === lastCalRenderSig) {
            syncSelectedDateHighlight();
            return;
        }
        lastCalRenderSig = calSig;

        renderWeekdaysHeader();
        if (dom.calViewToggle) {
            for (const btn of dom.calViewToggle.querySelectorAll(".cal-view-btn")) {
                btn.classList.toggle("is-active", btn.dataset.calView === state.calView);
            }
        }
        dom.calGrid.classList.toggle("is-week-view", state.calView === "week");

        const frag = document.createDocumentFragment();

        if (state.calView === "week") {
            const weekKeys = getWeekDates(state.selectedDate);
            const firstDt = fromDateKey(weekKeys[0]);
            const lastDt = fromDateKey(weekKeys[6]);
            const label = firstDt.getMonth() === lastDt.getMonth()
                ? `${MONTH_NAMES[firstDt.getMonth()]} ${firstDt.getDate()}–${lastDt.getDate()}`
                : `${formatShortDate(weekKeys[0])} – ${formatShortDate(weekKeys[6])}`;
            dom.calMonthLabel.innerHTML = `<span>${escapeHtml(label)}</span><span class="cal-year-num">${escapeHtml(String(lastDt.getFullYear()))}</span>`;
            updateCalendarMonthSummary();

            for (const dateKey of weekKeys) {
                const dt = fromDateKey(dateKey);
                const isOutside = dt.getMonth() !== state.viewMonth;
                frag.appendChild(buildCalendarCell(dateKey, dt.getDate(), isOutside, todayKey));
            }
            dom.calGrid.replaceChildren(frag);
            return;
        }

        dom.calMonthLabel.innerHTML = `<span>${escapeHtml(MONTH_NAMES[state.viewMonth])}</span><span class="cal-year-num">${escapeHtml(String(state.viewYear))}</span>`;
        updateCalendarMonthSummary();

        const firstOfMonth = new Date(state.viewYear, state.viewMonth, 1, 12, 0, 0);
        const startWeekday = (firstOfMonth.getDay() - weekStart + 7) % 7;
        const daysInMonth = new Date(state.viewYear, state.viewMonth + 1, 0).getDate();
        const prevMonthDays = new Date(state.viewYear, state.viewMonth, 0).getDate();

        const totalCells = Math.ceil((startWeekday + daysInMonth) / 7) * 7;

        for (let i = 0; i < totalCells; i++) {
            let cellYear = state.viewYear;
            let cellMonth = state.viewMonth;
            let dayNumber = 1;
            let isOutside = false;

            if (i < startWeekday) {
                isOutside = true;
                dayNumber = prevMonthDays - startWeekday + i + 1;
                cellMonth -= 1;
                if (cellMonth < 0) {
                    cellMonth = 11;
                    cellYear -= 1;
                }
            } else if (i >= startWeekday + daysInMonth) {
                isOutside = true;
                dayNumber = i - (startWeekday + daysInMonth) + 1;
                cellMonth += 1;
                if (cellMonth > 11) {
                    cellMonth = 0;
                    cellYear += 1;
                }
            } else {
                dayNumber = i - startWeekday + 1;
            }

            const dateKey = `${cellYear}-${pad2(cellMonth + 1)}-${pad2(dayNumber)}`;
            frag.appendChild(buildCalendarCell(dateKey, dayNumber, isOutside, todayKey));
        }

        dom.calGrid.replaceChildren(frag);
    }

    function triggerGridSlide(direction) {
        if (!dom.calGrid) return;
        if (typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
            return;
        }
        dom.calGrid.classList.remove("is-slide-prev", "is-slide-next", "is-view-fade");
        void dom.calGrid.offsetWidth;
        const cls = direction === "fade"
            ? "is-view-fade"
            : (direction === "prev" ? "is-slide-prev" : "is-slide-next");
        dom.calGrid.classList.add(cls);
    }

    function bindCalendarEvents() {
        dom.calGrid.addEventListener("animationend", () => {
            dom.calGrid.classList.remove("is-slide-prev", "is-slide-next", "is-view-fade");
        });

        if (dom.calViewToggle) {
            dom.calViewToggle.addEventListener("click", (e) => {
                const btn = e.target.closest(".cal-view-btn");
                if (!btn || !btn.dataset.calView) return;
                const nextCalView = btn.dataset.calView === "week" ? "week" : "month";
                const viewChanged = state.calView !== nextCalView;
                state.calView = nextCalView;
                renderCalendar();
                if (viewChanged) triggerGridSlide("fade");
            });
        }

        dom.calGrid.addEventListener("click", (e) => {
            const btn = e.target.closest(".cal-day");
            if (!btn || !btn.dataset.date) return;
            ctx.selectDate(btn.dataset.date);
        });

        dom.calGrid.addEventListener("dragover", (e) => {
            if (!state.draggedTaskId) return;
            const btn = e.target.closest(".cal-day");
            for (const el of dom.calGrid.querySelectorAll(".is-drop-target")) {
                el.classList.remove("is-drop-target");
            }
            if (!btn || !btn.dataset.date || btn.dataset.date < getTodayKey()) return;
            e.preventDefault();
            if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
            btn.classList.add("is-drop-target");
        });

        dom.calGrid.addEventListener("dragleave", (e) => {
            const btn = e.target.closest(".cal-day");
            if (btn) btn.classList.remove("is-drop-target");
        });

        dom.calGrid.addEventListener("drop", (e) => {
            if (!state.draggedTaskId) return;
            e.preventDefault();
            const btn = e.target.closest(".cal-day");
            for (const el of dom.calGrid.querySelectorAll(".is-drop-target")) {
                el.classList.remove("is-drop-target");
            }
            const taskId = state.draggedTaskId;
            const sourceDate = state.draggedTaskDate || state.selectedDate;
            state.draggedTaskId = null;
            state.draggedTaskDate = null;
            if (!btn || !btn.dataset.date) return;
            ctx.moveTaskToDate(taskId, sourceDate, btn.dataset.date);
        });

        dom.calPrevBtn.addEventListener("click", () => {
            if (state.calView === "week") {
                ctx.selectDate(addDays(state.selectedDate, -7));
                triggerGridSlide("prev");
                return;
            }
            state.viewMonth -= 1;
            if (state.viewMonth < 0) {
                state.viewMonth = 11;
                state.viewYear -= 1;
            }
            renderCalendar();
            triggerGridSlide("prev");
        });

        dom.calNextBtn.addEventListener("click", () => {
            if (state.calView === "week") {
                ctx.selectDate(addDays(state.selectedDate, 7));
                triggerGridSlide("next");
                return;
            }
            state.viewMonth += 1;
            if (state.viewMonth > 11) {
                state.viewMonth = 0;
                state.viewYear += 1;
            }
            renderCalendar();
            triggerGridSlide("next");
        });

        dom.calTodayBtn.addEventListener("click", () => {
            ctx.selectDate(getTodayKey());
        });
    }

    return {
        updateCalendarMonthSummary,
        updateCalendarDayIndicator,
        renderCalendar,
        bindCalendarEvents
    };
}
