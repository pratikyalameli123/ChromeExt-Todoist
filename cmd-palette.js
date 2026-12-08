/* ==========================================================================
   FILE: cmd-palette.js
   Lazy-Loaded Command Palette (Ctrl/Cmd + K)
   ========================================================================== */

import { getTodayKey, addDays, formatFullDate, formatShortDate, escapeHtml } from "./dates.js";
import { resolveDateToken, parseQuickAdd } from "./parser.js";

export function createCommandPaletteModule(ctx) {
    const { state, dom } = ctx;
    let cmdItems = [];
    let cmdSelectedIndex = 0;

    function getCommandPaletteItems(rawQuery) {
        const query = rawQuery.trim();
        const lower = query.toLowerCase();
        const todayKey = getTodayKey();
        const items = [];

        if (/^\d{4}-\d{2}-\d{2}$/.test(query)) {
            items.push({
                label: `Jump to ${formatFullDate(query)}`,
                hint: query,
                run: () => {
                    ctx.switchView("tasks");
                    ctx.selectDate(query);
                }
            });
        } else if (query) {
            const resolved = resolveDateToken(query, todayKey);
            if (resolved) {
                items.push({
                    label: `Jump to ${formatFullDate(resolved)}`,
                    hint: "Date",
                    run: () => {
                        ctx.switchView("tasks");
                        ctx.selectDate(resolved);
                    }
                });
            }
        }

        if (query) {
            const cleanRaw = query.replace(/^(add|new|task)\s+/i, "");
            const parsed = parseQuickAdd(cleanRaw, state.selectedDate >= todayKey ? state.selectedDate : todayKey);
            items.push({
                label: `Add task: "${parsed.title}"`,
                hint: formatShortDate(parsed.fromDate),
                run: () => {
                    const entries = ctx.tasksMod.createTaskRange(parsed.fromDate, parsed.toDate, {
                        title: parsed.title,
                        priority: parsed.priority || (state.data.settings && state.data.settings.defaultPriority) || "medium",
                        time: parsed.time || "",
                        repeat: parsed.repeat || { type: "none", days: [] },
                        tags: parsed.tags || [],
                        notes: ""
                    });
                    for (const entry of entries) ctx.calendarMod.updateCalendarDayIndicator(entry.date);
                    ctx.switchView("tasks");
                    ctx.selectDate(parsed.fromDate);
                    ctx.showToast(`Added "${parsed.title}".`);
                }
            });
        }

        const staticActions = [
            {
                label: "Jump to Today",
                hint: "T",
                run: () => { ctx.switchView("tasks"); ctx.selectDate(todayKey); }
            },
            {
                label: "Jump to Tomorrow",
                hint: formatShortDate(addDays(todayKey, 1)),
                run: () => { ctx.switchView("tasks"); ctx.selectDate(addDays(todayKey, 1)); }
            },
            {
                label: "New Task (open composer)",
                hint: "N",
                run: () => { ctx.switchView("tasks"); ctx.tasksMod.openComposer(); }
            },
            {
                label: "Switch to Tasks view",
                hint: "View",
                run: () => ctx.switchView("tasks")
            },
            {
                label: "Switch to Planner view",
                hint: "View",
                run: () => ctx.switchView("planner")
            },
            {
                label: "Switch to Tests view",
                hint: "View",
                run: () => ctx.switchView("tests")
            },
            {
                label: `Toggle Calendar ${state.calView === "month" ? "Week" : "Month"} view`,
                hint: "Calendar",
                run: () => {
                    state.calView = state.calView === "month" ? "week" : "month";
                    ctx.switchView("tasks");
                }
            },
            {
                label: "Toggle Light / Dark theme",
                hint: "Theme",
                run: () => ctx.toggleTheme()
            },
            {
                label: "Keyboard shortcuts help",
                hint: "?",
                run: () => ctx.openShortcutsModal()
            },
            {
                label: "Open Settings",
                hint: "Prefs",
                run: () => ctx.openSettingsModal()
            },
            {
                label: "Export tasks as Markdown",
                hint: ".md",
                run: () => ctx.exportMarkdownBackup()
            }
        ];

        for (const act of staticActions) {
            if (!lower || act.label.toLowerCase().includes(lower) || act.hint.toLowerCase().includes(lower)) {
                items.push(act);
            }
        }
        return items;
    }

    function renderCommandPaletteList() {
        if (!dom.cmdPaletteList) return;
        cmdItems = getCommandPaletteItems(dom.cmdPaletteInput.value);
        if (cmdSelectedIndex >= cmdItems.length) cmdSelectedIndex = 0;

        const frag = document.createDocumentFragment();
        cmdItems.forEach((item, idx) => {
            const li = document.createElement("li");
            li.className = `cmd-palette-item${idx === cmdSelectedIndex ? " is-selected" : ""}`;
            li.dataset.cmdIndex = String(idx);
            li.setAttribute("role", "option");
            li.setAttribute("aria-selected", idx === cmdSelectedIndex ? "true" : "false");
            li.innerHTML = `<span>${escapeHtml(item.label)}</span><span class="cmd-palette-hint">${escapeHtml(item.hint)}</span>`;
            frag.appendChild(li);
        });
        dom.cmdPaletteList.replaceChildren(frag);
    }

    function openCommandPalette() {
        if (!dom.cmdPaletteBackdrop) return;
        dom.cmdPaletteBackdrop.hidden = false;
        dom.cmdPaletteInput.value = "";
        cmdSelectedIndex = 0;
        renderCommandPaletteList();
        dom.cmdPaletteInput.focus();
    }

    function closeCommandPalette() {
        if (!dom.cmdPaletteBackdrop) return;
        dom.cmdPaletteBackdrop.hidden = true;
    }

    function executeCommandAt(idx) {
        const item = cmdItems[idx];
        if (!item) return;
        closeCommandPalette();
        item.run();
    }

    function bindCommandPaletteEvents() {
        if (!dom.cmdPaletteBackdrop) return;
        dom.cmdPaletteBackdrop.addEventListener("click", (e) => {
            if (e.target === dom.cmdPaletteBackdrop) closeCommandPalette();
        });
        dom.cmdPaletteInput.addEventListener("input", () => {
            cmdSelectedIndex = 0;
            renderCommandPaletteList();
        });
        dom.cmdPaletteInput.addEventListener("keydown", (e) => {
            if (e.key === "ArrowDown") {
                e.preventDefault();
                if (cmdItems.length > 0) {
                    cmdSelectedIndex = (cmdSelectedIndex + 1) % cmdItems.length;
                    renderCommandPaletteList();
                }
            } else if (e.key === "ArrowUp") {
                e.preventDefault();
                if (cmdItems.length > 0) {
                    cmdSelectedIndex = (cmdSelectedIndex - 1 + cmdItems.length) % cmdItems.length;
                    renderCommandPaletteList();
                }
            } else if (e.key === "Enter") {
                e.preventDefault();
                executeCommandAt(cmdSelectedIndex);
            } else if (e.key === "Escape") {
                e.preventDefault();
                closeCommandPalette();
            }
        });
        dom.cmdPaletteList.addEventListener("click", (e) => {
            const li = e.target.closest(".cmd-palette-item");
            if (!li) return;
            executeCommandAt(Number(li.dataset.cmdIndex));
        });
    }

    return {
        openCommandPalette,
        closeCommandPalette,
        bindCommandPaletteEvents
    };
}
