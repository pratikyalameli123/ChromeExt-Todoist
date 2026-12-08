# Minimalist To-Do

A calm, offline-first to-do list, calendar, and project planner built with plain HTML, CSS, and native ES modules—zero frameworks, zero build step, and ready to run as both a **Manifest V3 Chrome/Edge/Brave Extension** and an **installable Web App (PWA)**.

---

## Highlights

- **Tasks & Top 3 Focus**: Create, edit, complete, drag-to-reorder, and prioritize tasks (`low`, `medium`, `high`), pin up to 3 focus tasks, attach notes and checklist subtasks, duplicate, copy to any date, snooze (`Tomorrow` / `Next week`), drag tasks directly onto calendar days, and undo deletions.
- **Natural Language Quick-Add**: Type dates, date ranges, times, priorities, repeat rules, and `#tags` inline with live parse previews.
- **Repeating Tasks & Daily Notes**: Store a single canonical repeating task (`daily`, `weekdays`, `weekly`, `monthly`, or `custom` days) with per-date completion tracking, plus a per-date **Daily Notes** box below the task list.
- **Month & Week Calendar + Weekly Stats**: Switch between Month and Week views, inspect daily progress dots, track current and best streaks, and view weekly completed count and completion rate. Unfinished non-repeating tasks from past dates automatically roll over to Today (with Undo) or appear in the overdue banner.
- **Planner Studio, Templates & AI Plan Import**: Build multi-step project roadmaps synced directly to calendar dates, reuse custom or starter templates, or use **Import Planner** to copy an AI prompt and import structured JSON plans from any AI assistant.
- **Test Series Tracker**: Manage multiple test series and subjects, log scores, dates, status, ranks/percentiles, and mistake logs, set subject targets and overall goals, view inline SVG progress charts, score heatmaps, weekly test streaks, compare tests side-by-side, track syllabus coverage, auto-schedule `+2`/`+7` day revision tasks, and export to Markdown or CSV.
- **Optional Cloud Sync**: Works 100% locally offline by default. Optionally sign in under **Account & Cloud Sync** to sync tasks, plans, templates, and settings between the browser extension and web/PWA via Supabase.
- **Customization, Quick Links & Backups**: Automatic light/dark theme, 6 accent color presets, Sunday/Monday week start, 12/24-hour clock format, editable favorite-site Quick Links bar, JSON backup export/import, Markdown (`.md`) export, and a weekly backup reminder.

---

## Getting Started

### 1. Load as a Chrome / Edge / Brave Extension (New Tab)

1. Clone or download this repository:
   ```bash
   git clone https://github.com/pratikyalameli123/ChromeExt-Todoist.git
   ```
2. Open `chrome://extensions` (or `edge://extensions` / `brave://extensions`).
3. Turn on **Developer mode** in the top-right corner.
4. Click **Load unpacked** and select the cloned `ChromeExt-Todoist` folder.
5. Open a new browser tab — Minimalist To-Do overrides the New Tab page and shows today's remaining active task count on the extension icon badge.

### 2. Run as a Web App / PWA

Because the app uses native ES modules (`<script type="module">`), serve the folder over HTTP (do not open `index.html` via `file://`):

- **Using Python**
  ```bash
  python -m http.server 8080
  ```
  Then open `http://localhost:8080`.

- **Using Node (`serve`) or VS Code Live Server**
  ```bash
  npx serve .
  ```
  Or click **Go Live** in VS Code with the Live Server extension.

- **Static Hosting / GitHub Pages**
  Deploy the repository root directly on any static host (such as GitHub Pages on the `main` branch). In web mode, `sw.js` and `app.webmanifest` provide offline caching and standalone PWA installation.

---

## Natural Language Quick-Add Syntax

Type tokens anywhere in the task title when adding a task or using the Command Palette:

| Category | Examples |
| --- | --- |
| **Dates** | `today`, `tomorrow`, `tmr`, `next week`, `friday`, `next mon`, `dec 15` |
| **Date Ranges** | `tomorrow to friday`, `from today to wednesday`, `dec 10 - dec 14` |
| **Times** | `at 2pm`, `@9:30am`, `14:30`, `at 18` |
| **Priorities** | `!high` / `p1`, `!medium` / `!med` / `p2`, `!low` / `p3` |
| **Repeat** | `daily` / `every day`, `weekdays` / `every weekday`, `weekly` / `every week`, `monthly` / `every month` |
| **Tags** | `#work`, `#errands`, `#health` |

Example: `"Design review tomorrow 3pm #work !high"`

---

## Keyboard Shortcuts

| Key | Action |
| --- | --- |
| `N` | Open the New Task composer |
| `T` | Jump to Today |
| `←` `→` `↑` `↓` | Navigate calendar dates |
| `/` | Focus the task search box |
| `Ctrl + K` / `Cmd + K` | Open the Command Palette |
| `?` | Open Keyboard Shortcuts help |
| `Esc` | Close modal, cancel edit/composer, or clear search |

---

## Architecture & Storage

- **Zero Dependencies & Lazy Loading**: Core boot loads immediately, while secondary modules (`planner.js`, `planner-import.js`, `tests.js`, `cmd-palette.js`, `settings-modal.js`, and `sync.js`) are dynamically imported on demand.
- **Storage Layer (`storage.js`)**: Automatically uses `chrome.storage.local` in extension mode and `localStorage` in web/PWA mode, with schema validation, versioned migrations (`v0`–`v12`), and live cross-tab synchronization.
- **Privacy**: Local-first with no analytics or tracking. Cloud sync only activates when you explicitly sign in.

---

## File Structure

```text
.
├── manifest.json     # Chrome/Edge Manifest V3 extension configuration (newtab override)
├── app.webmanifest   # PWA web app manifest
├── sw.js             # PWA service worker (cache-first static assets, SWR for app shell)
├── index.html        # Semantic markup only (no inline styles or scripts)
├── styles.css        # Minimalist light/dark theme, accent presets, and responsive layout
├── keys.js           # Shared localStorage key constants loaded before paint
├── theme.js          # Pre-paint script in <head> to apply theme & accent without flash
├── storage.js        # Async storage adapter, schema migrations (v12), and sanitizers
├── sync.js           # Lazy-loaded Supabase cloud sync engine (session-gated)
├── dates.js          # Local-timezone-safe date formatting and range utilities
├── parser.js         # Natural language quick-add parser
├── tasks.js          # Task CRUD, repeat engine, sorting, filtering, and Markdown export
├── calendar.js       # Month/Week calendar rendering, drag-drop targets, and weekly stats
├── planner.js        # Lazy-loaded multi-step plans, templates, and calendar sync
├── planner-import.js # Lazy-loaded JSON AI-plan parser & prompt generator
├── tests.js          # Lazy-loaded Test Series tracker, insights, SVG charts, and exports
├── cmd-palette.js    # Lazy-loaded Ctrl/Cmd+K command palette module
├── settings-modal.js # Lazy-loaded preferences modal module
├── main.js           # App controller, quick links, and boot orchestration
├── icons/            # App & extension PNG icons (16px–512px)
├── fonts/            # Local Plus Jakarta Sans, Inter, and JetBrains Mono WOFF2 fonts
├── CHANGELOG.md      # Feature history
└── README.md         # Project documentation
```

---

## Author

Made by **Pratik Yalameli**.
