# Last Bell — store launch kit

> **Status:** launch copy is ready for review; the name, links, engine claims, and final captures still require owner approval. `Last Bell` is a reversible working title. All supplied store SVGs were illustrations, **not gameplay screenshots**. This is the preserved launch package; referenced asset paths may need to be recreated in the final repository.
>
> **Intended shared path:** `files/boxing-game/market/STORE.md`. Staged here because child sessions cannot write `files/`.

## Store identity

- **Title:** Last Bell
- **Subtitle:** Boxing Club
- **Tagline:** Read the tell. Find the opening. Own the round.
- **Short itch.io description:** Step into a focused browser boxing bout. Train, choose your challenge, and come back for one more round with keyboard or touch controls.
- **Web listing summary:** A fast, touch-ready boxing game with quick bouts, training, adjustable difficulty, and a clean rematch loop.
- **Primary call to action:** Play free in your browser
- **Secondary call to action:** Wishlist on itch.io (only after the real listing URL exists)

## itch.io long description

**One more round.**

Last Bell is a focused browser boxing game about finding your rhythm and making the opening count. Step straight into a bout, spend time in training, or tune the setup to match your corner.

### Step into the pocket
- **Quick bouts:** a direct menu gets you from first click to fight night without an account flow.
- **Training mode:** a dedicated place to learn the controls and settle into the rhythm.
- **Three difficulty settings:** choose Rookie, Contender, or Champion.
- **Keyboard and touch presentation:** use automatic controls or explicitly choose your preferred scheme.
- **Your setup:** master volume and Auto, Performance, or High visual-quality options.
- **A clean next step:** pause, resume, restart, view the result, and rematch.

No download is required for the browser edition. The proposed landing page contains no analytics, ad trackers, or third-party scripts; recheck this against the final deployed page.

### Controls
- **A / Left arrow:** move left
- **D / Right arrow:** move right
- **J:** jab
- **K:** cross
- **L (hold):** block
- **Space:** dodge
- **Escape:** pause / resume
- **Touch:** on-screen movement, punch, block, and dodge controls

Before publication, verify that every control and gameplay statement matches the final engine build. Do not imply multiplayer, licensed boxers, a career mode, gamepad support, or a content breadth that has not shipped.

## Web / browser-store copy

**Listing name:** Last Bell – Boxing Club  
**Category:** Games / Sports  
**Short description:** A focused, touch-ready browser boxing game. Train, choose your difficulty, and answer the bell.

**Description:**

Answer the bell with Last Bell, a browser boxing experience designed around direct play and a fast rematch. Use training to find your rhythm, select a difficulty that fits your corner, and adjust audio, visual quality, and controls without leaving the game.

Play with keyboard mappings or responsive touch controls. Pause when you need a breath, then resume, restart, or return for another bout.

**Launch disclosure:** free browser play; no in-game checkout or third-party advertising at launch. If a store requires permission disclosures, generate them from the final bundled build rather than copying an assumed list. Validate supported browser versions and offline behavior before making either claim.

## Recommended tags

Primary: `boxing`, `sports`, `arcade`, `action`, `browser-game`, `touch-friendly`, `indie`, `free`

Use `single-player` only after confirming the shipped mode. Avoid `multiplayer`, `controller`, `3D`, `pixel-art`, `roguelike`, and platform tags unless the final build genuinely supports them. Store tag availability and limits vary; choose the closest approved equivalents rather than creating misleading variants.

## Pricing and monetization recommendation

**Launch default: free browser play, with itch.io pay-what-you-want support enabled only when a real, tested payment flow exists.** A suggested **US$5** supporter payment is a testable starting point, not a valuation or revenue forecast.

- Keep the full boxing loop available at US$0 during initial discovery.
- Do not sell power, hide training behind payment, or interrupt a bout with an interstitial.
- Treat cosmetic supporter extras as a later experiment. The original corner-kit UI was only a local preview; it did not unlock content or process payments.
- Keep any ad slot for first-party announcements. No third-party ad network is integrated or recommended for launch.
- If future evidence supports a premium downloadable edition, evaluate US$5–10 separately. Do not convert the browser launch to paid solely to chase a revenue target.
- Final pricing must account for local taxes, currency, refunds, platform settings, and applicable consumer rules.

## Screenshot and capsule checklist

Recheck each store's current specifications before export.

- [ ] Replace the capsule concept with final key art; the concept used a 630×500 viewBox (2× the classic 315×250 itch capsule ratio).
- [ ] Replace all three concept frames with representative, unmodified gameplay captures.
- [ ] Capture one clear exchange, one training moment, one touch-layout view, and one results/rematch view.
- [ ] Export clean 16:9 PNG or high-quality JPEG screenshots; 1920×1080 is the preferred final capture target, with 1280×720 as a minimum working target.
- [ ] Keep text legible at thumbnail size; do not add fake statistics or simulated review quotes.
- [ ] Include an accurate mobile screenshot if mobile is promoted.
- [ ] Add useful alt text wherever the store supports it.
- [ ] Export a final 1200×630 social card and a square icon if required by the chosen store.
- [ ] Check that capsule art and every capture use cleared assets and match the shipped title.
- [ ] Remove “concept frame” language only when the corresponding real capture has replaced it.

## 30–45 second trailer beat sheet (42-second target)

| Time | Visual | Audio / on-screen copy | Purpose |
| --- | --- | --- | --- |
| 0–3s | Black frame; a ring-light snaps on; title mark lands. | One cleared bell hit. “READ THE TELL.” | Immediate identity; no long studio logo. |
| 3–8s | Real menu capture; select Play; cut on the transition. | Short rhythmic hit. “FIND THE OPENING.” | Prove this is playable and browser-direct. |
| 8–16s | Real footwork/movement, a block, then a dodge. Keep the whole sequence readable. | Glove and movement sound from the cleared mix. | Show defensive play before spectacle. |
| 16–25s | Two real punch exchanges, including one successful opening. Use native speed. | Strongest musical phrase; no fake impact effects. | Demonstrate the core feel. |
| 25–31s | Quick real cuts: training, difficulty selection, touch controls. | Captions: “TRAIN.” / “YOUR CHALLENGE.” / “KEYBOARD + TOUCH.” | Establish feature range honestly. |
| 31–36s | Real result screen and immediate rematch selection. | “ONE MORE ROUND.” | Show the replay loop. |
| 36–42s | Final capsule art, actual store/play URL, and “PLAY FREE” if still accurate. | Resolve music; optional restrained final bell. | One clear call to action. |

Trailer requirements: capture final gameplay, use burned-in captions, make it understandable muted, avoid rapid flashes, clear music and sound licenses, and do not use concept frames as if they were gameplay. A 30-second cut can remove the second exchange and shorten feature cards; do not exceed 45 seconds for the first store loop.

## Publication checklist

- [ ] Approve the working title and check domain/trademark/store-name conflicts.
- [ ] Replace the local `#wishlist` landing anchor with the real itch.io URL only after publication.
- [ ] Verify the Play CTA path in the deployed environment.
- [ ] Integrate the final UI with the engine and complete desktop and real-device mobile playthroughs.
- [ ] Serve `CREDITS.md` at `/CREDITS.md` or provide equivalent in-game credits; verify every license and attribution.
- [ ] Replace all concept assets and record the final trailer.
- [ ] Confirm actual browser support, loading size, frame pacing, audio behavior, and interruption/resume behavior.
- [ ] Test keyboard-only use, reduced motion, zoom, screen-reader labels, and common safe areas.
- [ ] Publish support/contact details and a privacy disclosure matching the final build.
- [ ] Keep checkout and external ads disabled until separately implemented, reviewed, and tested.
