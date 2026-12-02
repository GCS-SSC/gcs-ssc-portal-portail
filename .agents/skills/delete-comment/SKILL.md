---
name: delete-comment
description: Audit and remove source comments, preserve functional directives, and tighten the comment lint ratchet.
---

1. Run `bun run comments:inventory` and review each comment in source context. Exclude third-party source and immutable migration history.
2. Delete tautologies and stale prose. Move durable decisions to the owning architecture contract or an ADR. Record unresolved workarounds as actionable local deferred work. Preserve functional directives and required attribution.
3. Compare executable code and Vue output or run the affected builds and tests. Report comment count, comment-only lines, and exclusions.
4. Run `bun run comments:prune` to drop removed baseline entries. Run `bun run lint:comments`. Preserve the baseline floor and do not add entries to make a change pass.
