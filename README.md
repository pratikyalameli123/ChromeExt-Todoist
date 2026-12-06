# Minimalist To-Do

A calm, offline-first minimalist to-do and planning web app built with plain HTML, CSS, and ES modules—zero frameworks, zero build step, and Manifest V3 extension-ready.

## Features

- **Daily Task Management**: Add, edit, complete, prioritize (`low`, `medium`, `high`), drag-to-reorder, pin to **Top 3 Focus**, add notes and checklist subtasks, and undo deletions.
- **Natural Language Quick-Add**: Parse dates (`today`, `tomorrow`, `friday`, `dec 15`, `tomorrow to friday`), times (`at 2pm`, `14:30`), priorities (`!high`, `p1`), repeat rules (`daily`, `weekdays`, `weekly`, `monthly`), and `#tags`.
- **Optional Task Time & Sorting**: Schedule optional times per task (`12h`/`24h`), displayed as a badge, with sort modes (`Time`, `Manual`, `Priority`, `Title`).
- **Repeating Tasks**: Store one canonical task with a repeat rule (`daily`, `weekly`, `monthly`, `weekdays`, or `custom` days) and track completions per date without creating duplicate copies.
- **Tags & Search Filters**: Colored-dot tags with a quick tag filter bar, plus global search with tag, priority, status, and date-range filters.
- **Snooze, Duplicate, Copy & Drag-to-Date**: Snooze tasks to Tomorrow or Next week, duplicate tasks, copy to any date, or drag tasks directly onto calendar day cells.
- **Overdue Banner & Clear Completed**: Past dates stay read-only; unfinished non-repeating tasks auto-move to Today (with undo) or appear in the overdue banner; clear completed tasks with one click.
- **Month & Week Calendar + Weekly Stats**: Switch between Month and Week views, track daily completion dots and streaks, and see weekly done count, completion rate (%), and best streak.
- **Daily Notes**: Per-date daily notes box below the task list (read-only on past dates, included in Markdown exports).
- **Pomodoro Focus Timer**: Attach a configurable Focus/Break timer (`25/5` min default) to any task with session counting and a subtle audio chime.
- **Planner Studio & Templates**: Draft multi-step roadmaps, bulk-add tasks, save reusable templates (or load starter templates), and sync plans directly to calendar dates.
- **Command Palette & Shortcuts**: Press `Ctrl+K` / `Cmd+K` for the command palette, `?` for keyboard shortcuts help, and customize accent color, week start (`Sun`/`Mon`), clock format, and default priority in Settings.
- **Quick Links**: Editable favorite sites bar below the header.
- **Backups & Multi-Tab Sync**: Async storage layer with versioned migrations (`v0`–`v11`), JSON export/import, Markdown export (`.md`), weekly backup reminder toast, and live multi-tab synchronization.

## File Structure

```text
.
├── manifest.json     # Chrome/Edge Manifest V3 extension configuration (newtab override)
├── app.webmanifest   # PWA web app manifest
├── sw.js             # PWA service worker (cache-first static assets, SWR for app shell)
├── index.html        # Semantic markup only (no inline styles or scripts)
├── styles.css        # Minimalist light/dark theme, accent presets, and layout styles
├── keys.js           # Shared localStorage key constants loaded before paint
├── theme.js          # Pre-paint script in <head> to apply theme & accent without flash
├── storage.js        # Async storage adapter, schema migrations (v11), and sanitizers
├── sync.js           # Lazy-loaded Supabase cloud sync engine (session-gated)
├── dates.js          # Local-timezone-safe date formatting and range utilities
├── parser.js         # Natural language quick-add parser
├── tasks.js          # Task CRUD, repeat engine, sorting, filtering, and Markdown export
├── calendar.js       # Month/Week calendar rendering, drag-drop targets, and weekly stats
├── planner.js        # Lazy-loaded multi-step plans, templates, and calendar sync
├── planner-import.js # Lazy-loaded JSON AI-plan parser & prompt generator
├── cmd-palette.js    # Lazy-loaded Ctrl/Cmd+K command palette module
├── settings-modal.js # Lazy-loaded preferences modal module
├── main.js           # App controller, Pomodoro timer, quick links, and boot orchestration
├── icons/            # App & extension PNG icons (16px–512px)
├── fonts/            # Local Plus Jakarta Sans, Inter, and JetBrains Mono WOFF2 fonts
├── CHANGELOG.md      # Feature history
└── README.md         # Project documentation
```

## How to Run Locally

Because the app uses native ES modules (`<script type="module">`), serve the folder over HTTP using any local server:

### Using Python
```bash
python -m http.server 8080
```
Then open `http://localhost:8080` in your browser.

### Using Node (`serve`) or VS Code Live Server
- Open the project folder in VS Code and click **Go Live** (Live Server extension), or run:
```bash
npx serve .
```
