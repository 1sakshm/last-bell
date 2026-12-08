# Cornerman

A complete, playable 3D browser boxing game built with Vite, TypeScript, and Three.js. The fight simulation is independent of WebGL and runs the same fixed-step loop in the browser and in headless tests.

## Run

```bash
npm install
npm run dev
```

Open the local URL printed by Vite (normally `http://localhost:5173/last-bell/`). For a production build:

```bash
npm run build
npm run preview
```

`npm run build` type-checks the project and writes a static site to `dist/`. Vite's base is `/last-bell/`; serve that directory at the same subpath locally and on GitHub Pages.

## Controls

| Action | Keyboard | Mouse |
| --- | --- | --- |
| Move / circle / retreat | WASD or arrow keys | — |
| Jab | J | Left click |
| Cross | K | Right click |
| Hook | L | Middle click |
| Body punch | Hold Shift + any punch | Hold Shift + any punch button |
| Block | Hold Space | — |
| Dodge / weave left or right | Q / E | — |
| Pause / resume | P or Escape | — |
| Start / rematch | Enter or the menu button | Menu button |

Movement is relative to your opponent: W closes distance, S retreats, and A/D circle. Punches have different startup time, reach, damage, recovery, and stamina costs. A missed punch leaves you open to an AI counter.

On touch devices, use the directional pad for movement and the on-screen JAB, CROSS, HOOK, BODY, BLOCK, and dodge buttons. Touch and keyboard commands enter the same `FightGame.commandPlayer()` path. The control presentation can be automatic, keyboard-only, or touch-only in Settings.

## Fight rules

- Three 90-second rounds with 12-second corner breaks. Round length, break length, and all combat tuning live in `src/game/config.ts`.
- Head punches deal more health damage. Body punches also drain stamina; accumulated body damage reduces stamina regeneration.
- Blocking reduces incoming health damage but absorbs stamina. Holding a guard costs more stamina than it recovers, so a held guard drains dry in about 25 seconds; a guard that reaches zero breaks, stunning the fighter for a moment and leaving them open until they release the block and recover. Punching while tired reduces power. Weaves cost stamina and have a cooldown.
- A punch pressed during another punch's recovery is buffered for 0.6 seconds and fires as soon as the fighter is free.
- Landing while the opponent is in a punch animation earns a counter-hit damage bonus.
- Heavy blows against a hurt fighter can cause a nonfatal knockdown. The referee counts and the fighter rises between six and eight. Three knockdowns in one fight trigger a TKO.
- Zero health causes a knockdown with no rise; a ten count is a KO. Knockdowns include slow motion, and clean impacts add a short freeze and camera shake.
- Each round uses 10-point-must scoring based on effective damage, clean punches, and counters, with knockdown deductions. The final bell produces a points decision or draw. The result screen offers an immediate rematch.

## Opponent tiers

| Tier | Reaction | Aggression | Defence | Behavior |
| --- | --- | --- | --- | --- |
| Rookie | 420 ms | 38% | 30% | Slower footwork and decisions |
| Contender | 230 ms | 60% | 57% | Balanced pressure and guard |
| Champion | 110 ms | 80% | 80% | Faster reactions, frequent defence and whiff punishment |

All tiers close distance, circle, retreat when tired, block or weave in response to attacks, and punish missed punches during recovery.

## Assets and licenses

`src/assets.ts` reads `assets/manifest.json` beneath Vite's base at runtime. The complete local package contains **26 files: 9 models, 5 textures, and 12 sounds**, totaling **9,644,611 bytes** (about 9.64 MB), as reported by `npm run verify:build`.

- Models: `boxer`, `opponent`, `ring`, `gloves`, `boxerKenney`, `opponentKenney`, `punchingBag`, `speedBag`, `fighterStatic`
- Textures: `ringFloor`, `ringFloorNormal`, `canvas`, `canvasNormal`, `venueFloor`
- Audio: `punch`, `punchAlt`, `hitLight`, `hitHeavy`, `block`, `bell`, `bellRound`, `gong`, `crowd`, `ambience`, `music`, `ko`

The visible rigs are KayKit Barbarian and Knight. Both retain only the 14 clips used by the renderer; unused tracks were removed without re-encoding meshes or textures. Kenney characters are loaded as optional alternate assets and satisfy their manifest keys, but are not substituted for the visible animated KayKit fighters.

| State | Clip mapping |
| --- | --- |
| Idle / walk / run | `Unarmed_Idle` / `Walking_A` / `Running_A` |
| Jab / cross / hook | `Unarmed_Melee_Attack_Punch_A` / `Unarmed_Melee_Attack_Punch_B` / `1H_Melee_Attack_Slice_Horizontal` |
| Block / left dodge / right dodge | `Blocking` / `Dodge_Left` / `Dodge_Right` |
| Hit reactions | `Hit_A`, `Hit_B` |
| Knockdown / KO | `Death_A`, `Death_B` |
| Winner | `Cheer` |

The renderer maps timing onto these general-purpose clips. `Death_A`/`Death_B` are used for knockdown poses as well as KO; they do not change the authoritative rise/KO rules. Multi-mesh licensed gloves are attached to the animated `handslotl` and `handslotr` bones. Ring placement uses measured source bounds rather than an arbitrary origin offset.

Every asset fails independently: missing fighters use articulated primitive boxers, missing ring/gloves/props use procedural or omitted visual equivalents, missing textures use material colors, and missing audio stays silent. An absent manifest does not stop the fight. These fallback branches are intentional; the verified full-package run exercised the loaded-asset path.

`CREDITS.md` contains the complete attribution, modifications, source links, and CC0/CC-BY 3.0 notices for the actual bundled files. It is served unchanged from the project root, `public/CREDITS.md`, `dist/CREDITS.md`, `/last-bell/CREDITS.md`, and the in-game Asset Credits screen. The 22 CC0 files and four CC-BY 3.0 models are also identified in `public/assets/manifest.json`.

## Full UI, settings, and audio

`src/ui/index.ts` exports the complete `mountUI(root, hooks)` interface. It owns the menu, HUD, announcements, pause, settings, credits, results, and touch controls. The deliberately named `FallbackUI` is mounted only if the full UI cannot be loaded.

Settings persist in local storage and include sound, music, camera shake, reduced motion, quality, and control presentation. Reduced motion disables camera shake and reduces UI transitions. Keyboard controls support both left/right-handed play through Shift body modifiers and Q/E dodges. Touch controls use pointer capture, safe-area padding, and accessible names.

Audio starts only after user interaction. Music, crowd, and ambience loop during a fight; punch, impact, bell, gong, and KO sounds are triggered by authoritative game events. Sound and music can be controlled independently. Failed audio decoding or playback is recorded without interrupting gameplay.

### Development diagnostics

In `npm run dev`, `window.__cornerman` exposes `game`, `assets`, `sound`, `renderer`, and `animations`. `__cornerman.assets` reports exact loaded/missing manifest keys, `__cornerman.animations` reports current and available clips, and `__cornerman.sound` records played effects and audio failures. These diagnostics are intentionally not exposed in the production build.

## Tests and production verification

```bash
npm test
npm run build
npm run preview
npm audit
```

The Vitest suite injects a stub renderer into the real `FightGame` loop and verifies:

1. A simulated full three-round fight, both breaks, final decision, landed punches, and scorecard totals.
2. Zero health leading to a referee ten-count KO, followed by a clean rematch.
3. The three-knockdown TKO stoppage rule.
4. Bell-driven round advancement, body damage, punch stamina cost, and dodge stamina cost.

The decision fixture resets fighter health each tick to prevent an early stoppage; commands, AI, hit detection, statistics, timers, and scoring are not mocked.

Browser verification also covers actual WebGL rendering, model/clip loading, glove attachment, desktop keyboard input, coarse-pointer touch input, pause/settings/credits, looping audio and effects, a real knockdown/ten-count KO, an accelerated authoritative three-round decision, and rematch reset. The accelerated decision advances the real engine timers and scoring; it is not represented as a real-time 270-second manual playthrough. `tests/regression.test.ts` and `tests/camera.test.ts` additionally cover knockdowns through a held guard, guard breakability, punch buffering, camera framing at every range, HUD label order, and fight copy.

## GitHub Pages publication

The configured target is the public repository `https://github.com/1sakshm/last-bell` and the live game `https://1sakshm.github.io/last-bell/`. Publication requires an authenticated GitHub CLI session for `1sakshm` with permission to create repositories, push `main`, and administer Pages.

```bash
gh auth status
./scripts/publish-github-pages.sh
```

The publish script is safe to re-run. It validates the build first, creates the public repository only if absent, commits every unignored source/asset/document file, refuses an unexpected remote or a non-fast-forward push, enables workflow-based Pages, watches the deployment, and verifies the live game in Chromium. It does not use force-push or persist Git credential-helper changes.

To reproduce the production subpath check without publishing:

```bash
npm ci
npm test
npm run build
npm run verify:build
npm run preview -- --host 127.0.0.1 --port 4175
# In another terminal:
npm run verify:live -- http://127.0.0.1:4175/last-bell/
```

`verify:build` checks every built HTML entry and all 26 manifest assets below `/last-bell/`, plus byte-identical credits. `verify:live` checks the live HTTP resources, then starts a fight in headless Chromium, advances the HUD clock, dispatches movement and punch input, pauses, and loads the in-game credits. Set `CHROME_BIN` if Chromium is not in a standard location; set `LIVE_CAPTURE` to save the fight screenshot.

## Project map

- `src/game/Game.ts` — fixed-step fight state machine, combat, scoring, and AI
- `src/game/Renderer.ts` — Three.js arena, skinned animation, attached gloves, camera application, hit feedback
- `src/game/Input.ts` — keyboard and mouse controls
- `src/game/FallbackUI.ts` — independent playable fallback interface
- `src/ui/` — full interface, styles, touch input, settings, credits, and results
- `src/assets.ts` — manifest loading, audio playback, and independent visual/audio fallbacks
- `src/main.ts` — production composition, event wiring, shared input, and animation loop
- `src/game/camera.ts` — ringside camera placement and field of view
- `src/game/config.ts` — all combat, round, and difficulty tuning
- `tests/game.test.ts` — renderer-stubbed real-game-loop coverage
- `tests/regression.test.ts`, `tests/camera.test.ts` — fixed-defect regression coverage
- `docs/market/STORE.md`, `docs/market/ROADMAP.md`, `landing/LANDING.md` — preserved pre-launch material using the reversible working title “Last Bell”; review their claims before publication
