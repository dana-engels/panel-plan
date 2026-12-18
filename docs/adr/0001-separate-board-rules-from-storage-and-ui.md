# Separate board rules from storage and the interface

Accepted for Panel Plan 2.5, build 8.

Panel Plan ships one static board in the browser and inside a shared native WKWebView. Focus projects starred tasks from their home lists. Recurrence uses a local day beginning at 6 a.m. Keeping those rules inside DOM event handlers made them hard to verify, and treating every storage failure as a new board put saved tasks at risk.

Keep the static script loading and direct Swift build. `board.js` owns task rules and view projection. `persistence.js` normalizes the saved shape and manages browser reads and writes. `app.js` connects board operations to DOM events and renders their results. `native-bridge.js` handles web-side AppKit messages. Swift's `BoardFile` handles the original native path, checks whether the file changed since it was read, and writes atomically.

Both environments keep the existing on-disk shape and storage keys. Optional legacy fields receive defaults. Recoverable records can be displayed from a partial save, with writes held for that session so the original remains available. Browser edits stay in memory on a failed write and retry with the next edit. Native writes have explicit replies, and a recovered WebKit process reloads the latest durable board.

Classic scripts support direct `file://` opening and need no bundler. They use a small number of named globals, with CommonJS exports for tests. The app still writes full snapshots. Changes detected outside the current session require manual reconciliation via backup, and comparing a snapshot before writing has a race if two processes write at exactly the same time.
