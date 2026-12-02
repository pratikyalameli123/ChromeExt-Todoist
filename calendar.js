/* ==========================================================================
   FILE: calendar.js
   Monthly Calendar Rendering & Day Status Indicators
   ========================================================================== */

import { MONTH_NAMES, pad2, getTodayKey, formatFullDate } from "./dates.js";

export function createCalendarModule(ctx) {
    const { state, dom } = ctx;

    function getDateTaskStatus(dateKey, todayKey) {
        const tasks = ctx.getTasksForDate(dateKey);
        if (tasks.length === 0) return { count: 0, hasOverdue: false, allDone: false };
        const hasOverdue = dateKey < todayKey && tasks.some((t) => !t.done);
        const allDone = tasks.every((t) => t.done);
        return { count: tasks.length, hasOverdue, allDone };
    }

    function updateCalendarMonthSummary() {
        const daysInMonth = new Date(state.viewYear, state.viewMonth + 1, 0).getDate();
        let openTasks = 0;
        let doneTasks = 0;
        for (let day = 1; day <= daysInMonth; day++) {
            const dateKey = `${state.viewYear}-${pad2(state.viewMonth + 1)}-${pad2(day)}`;
            const list = ctx.getTasksForDate(dateKey);
            for (const t of list) {
                if (t.done) doneTasks++;
                else openTasks++;
            }
        }
        dom.calMonthSummary.textContent = `${openTasks} open · ${doneTasks} done`;

        const streak = ctx.calculateCompletionStreak();
        if (streak > 0) {
            dom.calStreakPill.hidden = false;
            dom.calStreakPill.textContent = `${streak}d streak`;
        } else {
            dom.calStreakPill.hidden = true;
        }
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
    }

    function renderCalendar() {
        const todayKey = getTodayKey();
        dom.calMonthLabel.innerHTML = `<span>${MONTH_NAMES[state.viewMonth]}</span><span class="cal-year-num">${state.viewYear}</span>`;
        updateCalendarMonthSummary();

        const firstOfMonth = new Date(state.viewYear, state.viewMonth, 1, 12, 0, 0);
        const startWeekday = firstOfMonth.getDay();
        const daysInMonth = new Date(state.viewYear, state.viewMonth + 1, 0).getDate();
        const prevMonthDays = new Date(state.viewYear, state.viewMonth, 0).getDate();

        const totalCells = Math.ceil((startWeekday + daysInMonth) / 7) * 7;
        const frag = document.createDocumentFragment();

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

            frag.appendChild(btn);
        }

        dom.calGrid.replaceChildren(frag);
    }

    function bindCalendarEvents() {
        dom.calGrid.addEventListener("click", (e) => {
            const btn = e.target.closest(".cal-day");
            if (!btn || !btn.dataset.date) return;
            ctx.selectDate(btn.dataset.date);
        });

        dom.calPrevBtn.addEventListener("click", () => {
            state.viewMonth -= 1;
            if (state.viewMonth < 0) {
                state.viewMonth = 11;
                state.viewYear -= 1;
            }
            renderCalendar();
        });

        dom.calNextBtn.addEventListener("click", () => {
            state.viewMonth += 1;
            if (state.viewMonth > 11) {
                state.viewMonth = 0;
                state.viewYear += 1;
            }
            renderCalendar();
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
