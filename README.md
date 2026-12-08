# Last Bell

A cinematic 3D arcade boxing game for the browser, built with Vite, TypeScript and Three.js.

Six fighters stand between you and the belt. Read them, outwork them, and be standing at the last bell.

**Play:** https://1sakshm.github.io/last-bell/

## Run

```bash
npm install
npm run dev      # http://localhost:5173/last-bell/
npm test         # headless fight-engine tests
npm run build    # type-check + static build in dist/
```

## Game modes

- **Career.** Climb a ladder of six fighters, each with their own style, AI personality, look and tale of the tape. Beat one to unlock the next. Your record, KO count, best wins and the championship are saved locally.
- **Quick fight.** Fight any unlocked opponent, with a choice of 1:00, 1:30 or 2:00 rounds.
- **Training camp.** Twelve guided drills with Coach Mo: footwork, every punch, body shots, combos, block, slip, parry, counter and the Haymaker. Start here if you are new.

| # | Fighter | Style | Weakness |
| --- | --- | --- | --- |
| 6 | **The Kid** · Danny Reyes | Eager novice | Rarely punishes a miss |
| 5 | **The Brick** · Bruno Kowalski | Plodding brawler | Slow, telegraphed hooks |
| 4 | **The Viper** · Marcus Vale | Counter-puncher | Body work, feints |
| 3 | **The Tank** · Oleg Varga | Pressure fighter | Uppercuts split his high guard |
| 2 | **Ghost** · Shinji Aoki | Elusive technician | Hooks catch slips |
| ★ | **The King** · Rex Calloway | Complete champion | Parry, slip, punish |

## Controls

| Action | Keyboard / mouse | Gamepad |
| --- | --- | --- |
| Move / circle | `WASD` or arrows | Left stick / D-pad |
| Jab | `J` / left click | A |
| Cross | `K` / right click | X |
| Hook | `L` / middle click | Y |
| Uppercut | `U` | B |
| Body shot | hold `Shift` + punch | hold LT |
| Block (hold) / parry (tap just before impact) | `Space` | RT |
| Slip left / right | `Q` / `E` | LB / RB |
| Haymaker (meter full) | `F` | R3 |
| Pause | `Esc` / `P` | Start |
| Get up from a knockdown | mash `Space` or any punch | mash RT / face buttons |

Menus work with arrows, `Enter`, `Esc`, mouse or gamepad. On touch devices an on-screen pad and buttons appear automatically.

## How fights work

- **Punches.** Each punch has its own startup, reach, damage, stamina cost and recovery. Jabs are quick, crosses are strong, hooks hit hard at short range and *catch slips*, and uppercuts work up close and *split a high guard*. Press the next punch during recovery and it is buffered into a combo.
- **Defence.** Holding the guard reduces damage to chip but drains stamina, and the longer you leave it parked the more leaks through it: blocking a barrage costs health, so a guard you *time* beats a guard you hold. Raising it *just* before impact is a **parry**: no damage, the attacker is stunned, and you get a counter window. A late **perfect slip** also opens a counter window.
- **Tells.** Opponent gloves glow orange while a heavy shot loads and red for a Haymaker. Tougher opponents telegraph less.
- **Momentum and the Haymaker.** Clean hits, counters, parries and perfect slips fill a gold meter. When it is full, `F` throws a slow, devastating Haymaker that breaks guards and can drop a hurt fighter.
- **Damage and recovery.** Part of every hit is recoverable damage (the striped part of the health bar). It heals back if you stay out of trouble, and partly between rounds. Taking a burst of damage leaves you **rocked**: slow, with a weak guard. Body shots drain stamina and slow its recovery for the rest of the fight.
- **Knockdowns.** Hurt fighters can be dropped by heavy shots. When you are down, mash to fill the get-up meter before ten. Each knockdown makes the next one harder to survive. Three knockdowns is a TKO.
- **Scoring.** Each round is scored 10-point-must on damage, clean punches, counters, power shots and defence, with a point off per knockdown. Between rounds your corner shows the judges' score, the round's stats and advice based on how the round went.

## Presentation

- A procedural arena: canvas with a printed centre logo, padded corners, sagging ropes that shake on impact, apron banners, scrolling LED boards, press row, tiered stands with an animated crowd, camera flashes, a lighting truss with volumetric beams, coloured corner rim lights, and a centre-hung jumbotron showing the live score.
- Post-processing: bloom, vignette, grain, chromatic aberration on big hits, red flashes and desaturation when you are hurt.
- A cinematic camera: a menu orbit, a walkout close-up on your opponent, a three-quarter broadcast angle during the fight, a slow-motion orbit on knockdowns, a corner shot between rounds and a victory orbit.
- Animation layering: KayKit clips blended with a raised guard, stance bounce, spring-driven head snaps and body recoil, uppercut and body-shot lean, Haymaker wind-up, a reverse-played get-up, and a referee who keeps his distance and counts.
- Web Audio mixer: pitch-varied samples, synthesised punch whooshes, body thuds, parry chimes, Haymaker risers, a crowd that swells with the action, and a heartbeat when you are hurt.
- Settings persist: volume, sound, music, quality (bloom, shadows, resolution), camera shake, reduced motion, control hints and touch controls.

## Project map

- `src/game/Game.ts`: fixed-step fight simulation (phases, combat, parries, slips, momentum, knockdowns, scoring, training drills)
- `src/game/ai.ts`: opponent brain (reactions, defence, parry timing, punishes, combos, adaptation)
- `src/game/roster.ts`: fighter profiles and training drills
- `src/game/config.ts`: all combat tuning
- `src/game/Renderer.ts`: renderer and camera director
- `src/render/`: arena, fighter rigs and referee, particles, post-processing, canvas textures
- `src/audio/Sound.ts`: Web Audio mixer and synthesis
- `src/game/Input.ts`: keyboard, mouse and gamepad
- `src/ui/`: menus, HUD, corner screen, results, settings, career progress, styles
- `tests/game.test.ts`: renderer-stubbed engine tests (rounds and decisions, KO count, mash-to-rise, TKO, parry, chip damage, perfect slips, Haymaker, input buffering, recovery, training, and every roster fight running to a finish)
- `tests/guard.test.ts`: guard balance tests (a parked guard leaks more than a timed one, a fighter who only ever holds block gets stopped, a timed guard still holds up)

In `npm run dev`, `window.__lastbell` exposes `game`, `assets`, `sound`, `renderer` and `animations` for debugging. It is not exposed in production builds.

## Assets and licences

`src/assets.ts` loads `public/assets/manifest.json` at runtime: KayKit fighters, a Kenney referee, Poly Pizza gloves and gym props, Poly Haven textures, and OpenGameArt sounds. All are CC0 or CC-BY 3.0, with full attribution in [`CREDITS.md`](CREDITS.md), which is also shown in-game. Every asset fails independently to a procedural or silent fallback.

## Deploy

Pushing to `main` runs `.github/workflows/deploy-pages.yml`: install, test, build, verify the Pages build, deploy to GitHub Pages, then run `verify:live` against the freshly deployed URL in headless Chrome (the `verify` job, which retries while the CDN catches up). To check a production build locally:

```bash
npm run build && npm run verify:build
npm run preview -- --host 127.0.0.1 --port 4175
npm run verify:live -- http://127.0.0.1:4175/last-bell/   # needs CHROME_BIN
```

---

Made with [Alan](https://tryalan.ai).
