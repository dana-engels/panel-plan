# Panel Plan

Panel Plan is a fast, offline-first macOS menu bar task board built around four practical modes of work: **Critical**, **Architect**, **Maintain**, and **Explore**.

It opens as a compact menu bar panel for quick capture and can expand into a full, resizable window when more space is useful. Tasks stay on the Mac in `~/Library/Application Support/PanelPlan/Board.json`.

## Features

- Full-width **Focus** list for starred priorities
- **All**, **Focus**, and **Core 4** saved views
- Drag-and-drop tasks between lists, including the Dump Zone and Focus
- Optional daily recurrence that resets a task at 6:00 a.m. local time
- Editable list titles, subtitles, and colors
- Custom side lists with show/hide controls
- Batch task entry: press **Shift+Enter** for another line, then **Enter** to add the group
- Native macOS menu bar popover and standalone resizable window
- Offline storage with no account or external service required

## Project layout

```text
dist/      HTML, CSS, JavaScript, and bundled font used by the interface
native/    Swift AppKit/WKWebView shell, Info.plist, and build script
docs/      Local development workflow documentation
```

The interface is dependency-free HTML, CSS, and JavaScript. The native shell is a small Swift AppKit application containing a shared `WKWebView` that moves between the menu bar popover and the full window.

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

The local build is ad-hoc signed. For distribution without macOS security prompts, sign with an Apple Developer ID certificate and notarize the resulting app.

## Run the web interface

Open `dist/index.html` directly in a browser. Browser data is saved in local storage under the key `panel-plan-v1` and is separate from data saved by the native app.

## Version

Current release: **2.5 (build 7)**
