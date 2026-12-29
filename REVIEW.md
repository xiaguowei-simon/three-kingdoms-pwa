# Code Review Standards

## Fatal Defects (Block Merge)
- Rule engine invariant violation: duplicate card IDs across zones, negative hand count, dead player prompted to act, or actions accepted after `status === 'finished'`.
- Hidden-information leak: AI peeking at unrevealed `player.identity` or opponent `player.hand` contents, or UI displaying hidden identity colors.
- Subpath / offline breakage: root-absolute asset URLs (`/assets/...`), external CDN font/JS dependencies, or broken `manifest.webmanifest` / `sw.js`.
- Unhandled infinite loop in `stepEngine` or AI fallback stall.

## Review Rules
- Cite exact `file:line` evidence for every finding.
- Skip formatting/type checks already verified by CI (`bash scripts/check.sh`).
- Limit style-only nits to at most 5 items.
