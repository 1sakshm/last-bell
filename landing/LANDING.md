# Last Bell — landing page content and rebuild brief

> **Intended shared path:** `files/boxing-game/market/LANDING.md`. Staged here because child sessions cannot write `files/`.
>
> This preserves the page copy, section order, link contract, and visual behavior. It does not require the original UI source or assume the final engine implementation.

## Metadata and global identity

- **Document title:** `Last Bell — Boxing Club`
- **Meta description:** `Last Bell is a fast, touch-ready browser boxing game. Train, read the opening, and step back in for one more round.`
- **Theme color:** `#111416`
- **Brand:** `LAST BELL`, with `BOXING CLUB` as the small subtitle.
- **Language:** English (`lang="en"`).
- Include a first-focus **Skip to content** link targeting `#main`.

## Page structure and copy

### 1. Site header

- Brand links to `#top`, with accessible label `Last Bell home`.
- Navigation label: `Main navigation`.
- Links: `Features` → `#features`; `Your corner` → `#corner`; `Play now` → the deployed game entry point (originally `../index.html`).
- Give Play now the outlined/action treatment rather than making all navigation items equal-weight buttons.

### 2. Hero — `#top`

**Eyebrow:**  
`A browser boxing game`

**H1, with a line break before the emphasized red word:**  
`One more`  
`round.`

**Lede:**  
`Read the tell. Find the opening. Own the round. Step into a focused boxing bout built for quick sessions and a clean rematch.`

**Actions:**
- Primary: `Play free ↗` → deployed game entry point (originally `../index.html`). The arrow is decorative and should be hidden from assistive technology.
- Secondary: `Wishlist` → `#wishlist` until a real store URL exists.

**Microcopy:**  
`No download. No sign-up. Keyboard and touch controls.`

**Hero figure:**
- Original local asset: `./assets/screenshot-01-bout.svg`, 1280×720.
- Alt: `Concept illustration of two fighters in a boxing ring`.
- Caption left: `01 / The bout`.
- Caption right: `Concept frame — gameplay capture coming soon`.
- Replace the illustration and concept disclosure with representative final gameplay before launch.

### 3. Qualities ticker

Use a labelled group (`aria-label="Game qualities"`) containing three phrases separated by decorative diamonds:

- `MOVE WITH INTENT`
- `BOX ON YOUR TERMS`
- `ANSWER THE BELL`

The strip must wrap on narrow screens rather than cause horizontal scrolling.

### 4. Features — `#features`

**Eyebrow:** `Built for the next bout`

**H2:**  
`Less waiting.`  
`More boxing.`

**Intro:**  
`Get from the menu to the action without losing the options that make a session yours.`

Four numbered feature articles:

1. **Quick bouts**  
   `Play drops you toward the next fight with a direct, distraction-free menu.`
2. **A place to learn**  
   `Training mode gives new fighters a clear starting point and returning fighters a place to find their rhythm.`
3. **Pick your challenge**  
   `Rookie, Contender, and Champion difficulty settings let you choose the kind of night you want.`
4. **Touch-ready**  
   `Safe-area-aware controls keep movement and punches close at hand on smaller screens.`

Verify all feature statements against the final shipped game.

### 5. Gameplay frames section

Use `aria-labelledby="frames-title"`.

**Eyebrow:** `From first bell to final word`

**H2 (`id="frames-title"`):** `Find your rhythm.`

Two figures, originally in a two-column grid:

**Training figure**
- Original local asset: `./assets/screenshot-02-training.svg`, 1280×720, lazy-loaded.
- Alt: `Concept illustration of a boxing training gym`.
- Caption left: `02 / Training`.
- Caption right: `Concept placeholder`.

**Results/rematch figure**
- Original local asset: `./assets/screenshot-03-results.svg`, 1280×720, lazy-loaded.
- Alt: `Concept illustration of a boxing results screen`.
- Caption left: `03 / The rematch`.
- Caption right: `Concept placeholder`.

**Disclosure below the grid:**  
`Store imagery is currently illustrative. Replace every concept frame with representative gameplay before launch.`

### 6. Settings/corner — `#corner`

**Eyebrow:** `Your corner, your rules`

**H2:**  
`A clean setup.`  
`A clear head.`

Use a definition list with these four rows:

- **Audio** — `A single, responsive master-volume control.`
- **Visual quality** — `Auto, performance, and high-quality options.`
- **Controls** — `Automatic, keyboard, or touch presentation.`
- **Interruption-ready** — `Pause, adjust, resume, restart, or return to the menu.`

### 7. Wishlist — `#wishlist`

Use a contrasting off-white section so this reads as a clear final call to action.

**Eyebrow:** `The store page is next`

**H2:**  
`Keep a corner`  
`for Last Bell.`

**Body:**  
`The itch.io wishlist link will live here when the public store page is available. Until then, the browser edition is the honest way in.`

**Primary CTA:** `Play the browser edition` → deployed game entry point (originally `../index.html`).

**Status text:** `Wishlist listing · coming soon`

Do not add a fake wishlist URL or collect email addresses without a separately reviewed, disclosed backend. Once a real itch.io page exists, replace this interim treatment with the actual wishlist link.

### 8. Footer

- Brand link: `LAST BELL` → `#top`.
- Line: `Built for one more round.`
- Navigation label: `Legal and asset links`.
- `Asset credits & licenses` → deployed credits document (originally `../CREDITS.md`).
- `Store launch notes` → the final store launch document (originally `../docs/market/STORE.md`).
- Final note: `No analytics, trackers, or third-party scripts on this page.` Keep this only if the deployed page still satisfies it.

## What the original HTML/CSS did

- It was a **framework-free static HTML5 page with one local stylesheet and no JavaScript**, trackers, analytics, third-party fonts, or remote assets. All artwork was local SVG.
- The visual system used dark ink, warm off-white, red, and restrained gold; system-ui fonts; oversized uppercase editorial headings; thin borders; small letter-spaced labels; red primary buttons; and subtle shadows/rotation around the hero artwork.
- Desktop used a two-column hero and gameplay-frame grid, a four-column feature grid, and a split settings section. Responsive breakpoints stacked these layouts for tablets/phones; the wishlist became a large contrasting closing panel.
- The header was sticky with a dark translucent background/backdrop blur. A skip link, semantic landmarks/figures/articles, explicit navigation labels, descriptive alt text, visible keyboard focus, and reduced-motion handling were included.
- Responsive CSS used fluid typography and grids. The qualities ticker wrapped on mobile, and the decorative hero glow was contained within the artwork bounds to eliminate a measured 21px phone overflow. Chromium checks passed at 1440×900 and 390×844 with no horizontal overflow, missing images, or page errors.
- The three SVGs were explicitly **concept frames**, not captured gameplay. Final implementation must replace them with real captures and update the alt/captions accordingly.

## Rebuild/link checklist

1. Map every Play CTA to the actual deployed game route; do not assume `../index.html` works on the final host.
2. Preserve `#top`, `#main`, `#features`, `#corner`, and `#wishlist` anchors or update all navigation consistently.
3. Keep imagery local or use properly licensed, optimized final assets; do not hotlink unlicensed work.
4. Replace all concept labels only after real gameplay captures are installed.
5. Recheck claims, controls, difficulty names, touch behavior, privacy text, and credit/store links against the final build.
6. Verify keyboard focus, reduced motion, responsive layouts, real-device safe areas, and no horizontal overflow after rebuilding.
