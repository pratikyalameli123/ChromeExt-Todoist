# Changelog

All notable changes to this project are documented in this file.

## Unreleased

### Added
- **Repeat Tasks (v3)**: Store a single repeating task (`daily`, `weekly`, `monthly`, `weekdays`, `custom` days) with parser support (`daily`, `weekdays`, `weekly`, `monthly`), generating occurrences on the fly and tracking completion per date via `completedDates` (`storage.js` v3 migration).
- **Task Time & Time Sorting (v2)**: Optional `time` (`HH:MM`) per task in quick-add composer, inline edit form, and natural language parser (`at 2pm`, `14:30`), displayed as a time badge and sorted chronologically (`storage.js` v2 migration).
