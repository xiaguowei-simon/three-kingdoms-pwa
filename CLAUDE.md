# Project Guidelines

## Verification Command
Run the single deterministic check entrypoint before finishing any change:

```bash
bash scripts/check.sh
```

## Implicit Constraints
- **Subpath deployment**: Vite builds with `VITE_BASE=./` (relative paths) so GitHub Pages subpaths (`https://xiaguowei-simon.github.io/three-kingdoms-pwa/`) and offline PWA caching both work without 404s. Never hardcode root-absolute `/assets/` or `/icons/` links.
- **Strict hidden-information isolation**: AI modules (`src/ai/*`) and UI views must never read unrevealed opponent identities or hand cards directly — always go through `getVisibleGameState` / `AIIdentity`.
- **Single source of truth**: Hero Gallery, Card Gallery, Hero Selection, and `GameEngine` all share `src/data/heroes/heroes.ts`, `src/data/skills/skills.ts`, and `src/data/cards/cards.ts`.
- **Honest multiplayer**: Pure static GitHub Pages does not run a live WebSocket room server. Never add fake room codes or mock online matches to `src/network/`.
