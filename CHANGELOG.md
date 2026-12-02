# Changelog

All notable changes to this project are documented in this file.

## Unreleased

### Added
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
