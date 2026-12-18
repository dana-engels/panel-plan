# Panel Plan

Panel Plan is a fast, offline-first macOS menu bar task board built around four practical modes of work: **Critical**, **Architect**, **Maintain**, and **Explore**.

It opens as a compact menu bar panel for quick capture and can expand into a full, resizable window when more space is useful. Tasks stay on the Mac in `~/Library/Application Support/PanelPlan/Board.json`.

![Panel Plan with sample tasks in Focus, the four main lists, and two side lists](docs/images/panel-plan-board.png)

## Download and install

**[Download Panel Plan 2.5 (build 9) for macOS](https://github.com/dana-engels/panel-plan/releases/download/v2.5-build.9/Panel-Plan-2.5-build-9-macOS-arm64.zip)**

Requires an Apple Silicon Mac running macOS 14 or later.

1. Double-click the ZIP to extract `PanelPlan.app`.
2. Quit any running copy of Panel Plan, then drag the extracted app into **Applications**. If prompted, replace the previous copy. Your existing board data stays in place.
3. Open **PanelPlan** from Applications. Its icon appears in the menu bar.

The download is ad-hoc signed and has no Apple notarization. If macOS blocks the first launch, verify that you downloaded it from this release and follow [Apple’s instructions](https://support.apple.com/en-us/102445).

## Features

- Full-width **Focus** list for starred priorities
- **All**, **Focus**, and **Core 4** saved views
- Move tasks between lists by dragging or using Task actions. Dropping a task on Focus stars it and keeps its home list.
- Optional daily recurrence that resets a task at 6:00 a.m. local time
- Editable list titles, subtitles, and colors
- Custom side lists with show/hide controls
- Batch task entry: press **Shift+Enter** for another line, then **Enter** to add the group
- Native macOS menu bar popover and standalone resizable window
- Offline storage with no account or external service required

## Project layout

```text
dist/      Static web interface, board rules, persistence, and bundled font
native/    AppKit/WKWebView shell, Board.json file storage, and build script
tests/     Dependency-free JavaScript and Swift tests
docs/      Architecture decisions, review retrospective, and development workflow
```

The interface uses dependency-free HTML, CSS, and JavaScript. It loads directly from disk. The board rules and saved-data migration run independently of the DOM. An event-driven Swift AppKit shell moves a shared `WKWebView` between the menu bar popover and the full window. See [the architecture decision](docs/adr/0001-separate-board-rules-from-storage-and-ui.md) and the [engineering retrospective](docs/retrospective.md).

## Build the macOS app

Requirements:

- macOS 14 or newer
- Apple Silicon Mac
- Xcode Command Line Tools with `swiftc`

From the repository root:

```sh
sh native/build.sh ./PanelPlan.app
open ./PanelPlan.app
```

The build stages a fresh bundle and checks its ad-hoc signature before replacing the requested output. For distribution without macOS security prompts, sign with an Apple Developer ID certificate and notarize the resulting app.

## Run the web interface

Open `dist/index.html` directly in a browser. Browser data is saved in local storage under the key `panel-plan-v1` and is separate from data saved by the native app. Some browsers restrict local storage for files opened directly. Serving `dist/` from localhost gives the browser a stable origin.

Use **Export backup** and **Import backup** to move tasks between installations. Imports merge by task ID.

## Recover a saved board

After a successful edit, Panel Plan saves a separate local snapshot. If the current save goes missing or becomes unreadable, choose **Restore last backup** and confirm. Export first if you want to keep unsaved or partially recovered tasks shown on screen.

On macOS, the snapshot is `Board.last-known-good.json` alongside `Board.json`. Restoring keeps any damaged file as a separate `Board.damaged-*.json` copy. The browser uses separate keys in the same local storage, so clearing site data can remove both the board and its backup. Export a backup to keep a copy outside the app’s storage.

## Run the tests

Use Node.js 22 or newer for the browser-independent tests. The native storage test requires the Swift compiler.

```sh
TZ=America/Los_Angeles node --test tests/*.test.cjs
panel_test_dir="$(mktemp -d)"
swiftc -module-cache-path "$panel_test_dir/modules" native/BoardFile.swift tests/BoardFileTests.swift -o "$panel_test_dir/board-file-tests"
"$panel_test_dir/board-file-tests"
```

## Version

Current release: **2.5 (build 9)**
