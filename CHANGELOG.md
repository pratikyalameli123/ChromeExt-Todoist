# Changelog

All notable changes to this project are documented in this file.

## Unreleased

### Fixed & Improved
- **Security & Escaping**: Escaped interpolated metadata in `calendar.js` and `tasks.js` (focus header counts, date badges, date ranges, Pomodoro counts, and checklist counts); tightened `normalizeQuickLinkUrl` in `storage.js` to reject non-`http(s):` URLs (`javascript:`, `data:`, `file:`, `vbscript:`) and ASCII control characters.
- **Manifest Permissions**: Removed unused `"tabs"` permission from `manifest.json` while keeping `"storage"` and Supabase `host_permissions`.
- **Single Storage & Keys Path**: Exported `storageAdapter` from `storage.js` for reuse in `sync.js`, removed per-save `setTimeout` write-tracking timers in favor of monotonic write counters and cached serialized JSON, and centralized `localStorage` key constants in `keys.js`.
- **Resilient Pomodoro Timer**: Switched countdown calculation to an `endTimeMs` target against `Date.now()`, enforced a single active interval cleared on every pause/stop/skip/completion transition, and persisted timer state across page reloads.
- **Sync Throttling & Payload Deduplication**: Throttled window `focus`, `online`, and `visibilitychange` cloud pulls to once every 30 seconds and skipped Supabase pushes when the payload hash matches the last pushed state.
- **Fonts, CSS & Service Worker Assets**: Removed unused `google-sans-*.woff2` files and dead CSS classes (`.utility-group`, `.composer-footer`, `.subtasks-box`, `.sync-section-head`, `.sync-section-title`), bumped cache version to `v13`, and listed every active app/font/icon asset in `sw.js`.

### Performance
- **Lazy-Loaded Non-Critical Modules**: Dynamically loaded `planner.js`, `planner-import.js`, `cmd-palette.js`, `settings-modal.js`, and `sync.js` (only when signed in or when opening Sync settings) via `import()`.
- **Preloaded First-Paint Font & Smart SW Caching**: Preloaded `fonts/inter-400.woff2`, enabled cache-first serving in `sw.js` for versioned static assets/fonts/icons and stale-while-revalidate for shell modules (never caching Supabase responses).
- **Incremental DOM & Render Caching**: Added single-row task DOM updates (`replaceTaskRow`), cached month repeat expansion maps in `tasks.js`, cached search matches, skipped redundant `calendar.js` rebuilds via `markDirty()`, updated only countdown text in the Pomodoro bar, and aligned greeting updates to minute boundaries.

### Added
- **Test Series Page (v12)**: Added a lazy-loaded `Tests` tab (`tests.js`) with multiple test series, subject tables (scores, dates, statuses, countdowns, targets, inline editing, duplicate/drag-reorder), expandable test detail panels (rank, percentile, notes, mistake log with weak-topics checklist linking), syllabus checklist with progress bar, inline SVG progress charts, score heatmap, overall summary strip with trend and weekly streak, goal banner, side-by-side test comparison modal, upcoming test diamond markers on the calendar (`calendar.js`), automatic `+2`/`+7` day revision reminders, Markdown/CSV exports, and `storage.js` v12 migration.
- **Empty-State Tips & Onboarding Hint (v11)**: Added rotating productivity tips on empty future/today lists and a dismissible first-run quick-start hint (`storage.js` v11 migration).
- **Search Filters**: Added search filter controls for tag, priority, done/active status, and date range (`From` → `To`) when searching.
- **Daily Notes Box (v10)**: Added a per-date daily notes box below the task list (auto-saved, read-only on past dates, included in Markdown export; `storage.js` v10 migration).
- **Markdown Export & Weekly Backup Reminder (v9)**: Added one-click Markdown export (`.md`) and a weekly non-blocking JSON backup reminder toast (`storage.js` v9 migration).
- **Task Sort Options (v8)**: Added a sort selector (`Time`, `Manual`, `Priority`, `Title`) persisted in `settings.sortBy` (`storage.js` v8 migration).
- **Drag Task to Calendar Date**: Drag any task onto a Today/future calendar day cell to move it to that date with Undo support.
- **Task Duplication & Copy to Date**: Added one-click task duplication and a "Copy to date" modal on task rows.
- **Quick Links Row (v7)**: Added an editable favorite sites bar below the header with safe URL validation (`storage.js` v7 migration).
- **Settings Panel (v6)**: Added a settings modal for accent color presets (zero-flash cached), week start day (Sun/Mon), 12/24-hour clock format, default task priority, and Pomodoro focus/break durations (`storage.js` v6 migration).
- **Keyboard Shortcuts Help (`?`)**: Added a shortcuts reference modal triggered via `?` or the command palette.
- **Command Palette (`Ctrl/Cmd+K`)**: Added a keyboard-driven command palette to jump to dates (including natural language dates), quick-add tasks, switch views, or toggle theme/calendar view.
- **Pomodoro Focus Timer (v5)**: Added a task-attached focus/break timer bar (25/5 min default in `settings`), chime notification, and per-task completed session count (`storage.js` v5 migration).
- **Weekly Stats Card**: Added a compact stats card below the calendar showing tasks done this week, weekly completion rate (%), and best streak.
- **Calendar Week View**: Added a Month / Week toggle in the calendar header with week navigation and summary.
- **Snooze Tasks**: Added a snooze menu on active tasks to move them to Tomorrow (+1 day) or Next week (+7 days) with Undo support.
- **Overdue Banner**: Displays an overdue banner at the top of the task pane whenever unfinished tasks exist on past dates, with "View" and "Move all to Today" actions.
- **Clear Completed**: Added a "Clear completed" button in the tasks toolbar with Undo support.
- **Tags & Categories (v4)**: Task tags with colored dots, `#tag` quick-add parsing, clickable tag badges, and a tag filter bar (`storage.js` v4 migration).
- **Repeat Tasks (v3)**: Store a single repeating task (`daily`, `weekly`, `monthly`, `weekdays`, `custom` days) with parser support (`daily`, `weekdays`, `weekly`, `monthly`), generating occurrences on the fly and tracking completion per date via `completedDates` (`storage.js` v3 migration).
- **Task Time & Time Sorting (v2)**: Optional `time` (`HH:MM`) per task in quick-add composer, inline edit form, and natural language parser (`at 2pm`, `14:30`), displayed as a time badge and sorted chronologically (`storage.js` v2 migration).
