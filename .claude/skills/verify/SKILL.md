---
name: verify
description: Verify built app by running scripts/check.sh and previewing core gameplay and edge paths.
---

# Verify Three Kingdoms Card Battle PWA

1. Run `bash scripts/check.sh` and confirm exit code 0 (covers TypeScript, Vitest unit & AI simulation suites, production Vite build, JSON validation, and acceptance smoke tests).
2. Start `npm run preview -- --port 4173` and verify:
   - Home lobby renders at mobile (390x844) and desktop (1280x800) viewports with zero console errors.
   - Launch a 5-player game, pick a hero, verify play phase / target selection / AI turns / battle log drawer.
   - Open Multiplayer page and confirm honest "待接入权威服务" status (empty endpoint validation message).
   - Open Hero Gallery, Card Gallery, and Tutorial Lesson 1 and verify interactive play-to-win flow.
