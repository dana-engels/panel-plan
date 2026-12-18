# Panel Plan 2.5 engineering retrospective

The original release had a clear task model and a low-friction build. Each task had one home list, Focus showed starred tasks from those lists, and the same WKWebView moved between the menu bar and window. Keeping the web assets local made the app easy to run and inspect offline.

The review reproduced two ways to lose work. Browser startup overwrote unreadable saves with example tasks, and a second edit could discard an unsaved first edit after a write error. The native loader also treated read failures as an empty board. UI review uncovered keyboard moves that committed while choosing a destination, focus loss when a task disappeared from a list, and timers that could interrupt a drag or miss the 6 a.m. rollover. Deleting a custom list gave no indication that its tasks were included.

Build 8 keeps the saved formats and separates board rules, migration, rendering, and native messaging. When a saved board is only partially recoverable, Panel Plan displays the usable records and preserves the original. Browser edits remain in memory after a failed write, and native saves return a status to the interface. The update also adds a confirmation for deleting a populated list, defers background refreshes during a drag, and stages the native bundle before replacing the output. The [architecture decision](adr/0001-separate-board-rules-from-storage-and-ui.md) explains why the app still uses classic scripts and whole-board snapshots.

## Verification

- **Automated.** Twelve Node tests cover migration, malformed data, write failures and conflicts, Focus, moves, presets, batch entry, and daily completion around 6 a.m. and daylight saving transitions. Swift file-store tests cover atomic replacement, restart, conflict detection, and preservation of unreadable data.
- **Browser.** Playwright drove Chrome at 420×690 and 1200×800. The checks covered single and batch entry, keyboard capture and completion, drag-and-drop, Focus, side lists and visibility, all presets, recurrence, reload, backup export, and protection of malformed local storage.
- **Native.** A fresh Apple Silicon build passed strict ad-hoc signature and version checks. An instrumented AppKit test bundle with isolated data exercised the real WKWebView, the menu bar popover, window resizing, a task save through the Swift bridge, return to the popover, and reloading the last saved board through the WebKit recovery callback. System file pickers and a real WebKit process crash were outside the native interaction check.

## Remaining work

The highest-value improvement is a last-known-good snapshot with an explicit restore flow. Recovery currently depends on the original file and a user-exported backup. The storage checks catch observed changes from other sessions, but the compare and write are separate operations and there is no automatic merge. Add real historical fixtures if earlier saves surface. The migration tests use synthetic data that matches the legacy conventions visible in the initial release. A repeatable native UI smoke test covering file panels would close the largest test gap. The build still needs Developer ID signing and notarization for distribution.
