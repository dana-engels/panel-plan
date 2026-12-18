# Keep a local board recovery snapshot

Accepted.

After the primary write succeeds, save the same board separately. The native store writes `Board.last-known-good.json` atomically beside `Board.json`. The browser writes a separate local storage key. Neither primary format changes. Older boards get a snapshot on their first successful save with this implementation.

A failed snapshot write reports a backup error while leaving the successful primary save in place. A missing or damaged primary can be restored only through confirmation and only from a snapshot accepted by the existing decoder. Compare the primary and snapshot again before writing, and archive the damaged primary before replacing it. Restore can fail if there is insufficient space to retain that copy.

This covers damage to the primary, while a manual export still provides a copy outside local storage or the app’s support directory. The two writes are independent, so a crash between them can leave a snapshot one save behind. Concurrent writers are checked on a best-effort basis.
