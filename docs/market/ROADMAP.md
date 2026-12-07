# Last Bell — launch and revenue roadmap

> **Intended shared path:** `files/boxing-game/market/ROADMAP.md`. Staged here because child sessions cannot write `files/`.

## The honest starting point

**Revenue is not guaranteed.** This document is a sequence of tests, not a forecast. A finished UI, store page, launch, wishlist count, or payment button does not establish demand. The most likely outcome for an unknown small browser game is little or no meaningful revenue unless the game is compelling and distribution works.

The recommended strategy is to earn repeat play first, test voluntary support second, and expand only when real player behavior justifies the cost. Do not spend against a US$1M expectation.

## Launch thesis

Offer the complete browser loop free, learn whether people voluntarily replay and recommend it, then test optional supporter payments without weakening the game. The original monetization UI was a flagged local preview only: no checkout, remote ads, entitlements, or payment network calls were implemented. Verify the final build independently before making any monetization claim.

## Milestones and decision gates

### Gate 0 — prove a shippable bout (pre-launch)

**Deliver**
- Integrate the final UI and engine; verify every control, pause path, and result path.
- Complete at least 20 moderated external playtests across desktop and touch devices. Observe behavior; do not only ask whether the game is “fun.”
- Verify that new players can start, understand the controls, finish a bout, and choose rematch without developer help.
- Fix blocking frame-rate, audio, input, resizing, licensing, and accessibility defects.
- Replace all concept store art with actual gameplay and publish honest support/privacy information.

**Illustrative gate, not a benchmark claim:** at least 16/20 first-time testers complete a bout without coaching; at least half choose an immediate rematch unprompted. If not, improve the core game before buying reach or adding monetization.

### Gate 1 — launch and learn (days 0–30)

**Deliver**
- Launch free on itch.io and the web with the real store URL, captures, trailer, and support route.
- Make small, disclosed updates based on reproducible issues and player feedback.
- Use store-provided aggregate statistics and voluntary feedback before considering any new instrumentation.
- Track development hours and direct expenses so “revenue” is never confused with a sustainable business.

**Decide**
- Where do first-time players stop?
- Do players finish and replay without prompting?
- Which device/browser class has the worst real experience?
- Is organic sharing happening without incentives?

There is no minimum revenue target at this gate. A zero-revenue launch is useful evidence, not a reason to add manipulative monetization.

### Gate 2 — test voluntary support (days 31–90)

Only after the core loop works and payment operations can be supported:

- Enable itch.io pay-what-you-want with a suggested US$5 supporter contribution.
- Explain exactly what support funds. Never present a cosmetic preview as an owned unlock.
- If cosmetics are later shipped, make them cosmetic, attainable as described, and independent of fight power.
- Test one clear supporter prompt outside active play; do not stack prompts.
- Record gross payments, refunds, platform/payment deductions, taxes, support time, and net proceeds separately.

**Stop the experiment** if support requests generate confusion, refund burden, or a meaningful trust/retention decline. A supporter upsell is not assumed to improve the business.

### Gate 3 — expand only on evidence (months 3–12)

Possible options, in priority order:

1. Improve replayability and performance on the devices players already use.
2. Make focused content updates and re-approach previous players through disclosed store updates.
3. Approach fitting curated portals or platform programs with measured, representative results.
4. Evaluate a paid downloadable edition only if it adds real value beyond the free browser game.
5. Consider remote advertising only after a separate privacy, policy, UX, and unit-economics review. A first-party house-ad slot alone does not justify an ad network.

Do not commit to a career mode, multiplayer, live service, mobile ports, or regular content calendar until each is independently scoped and supported by demand.

## Revenue assumptions

All calculations below are **illustrative arithmetic, not predictions**. “US$1M” means cumulative gross consumer spending unless explicitly labeled net; it is not profit, salary, or company valuation.

- The game is complete, stable, legally distributable, enjoyable enough to replay, and supported after launch.
- Distribution reaches a large relevant audience. No audience, virality, press coverage, search ranking, or store featuring is assumed to be guaranteed.
- Players can pay through a real, compliant payment flow that does not yet exist in the delivered build.
- Illustrative average payment values are US$5, US$10, and US$20; actual pay-what-you-want averages may be far lower.
- Illustrative payer conversion is 1–2% of unique players; no Last Bell conversion data currently exists.
- Platform share, payment fees, refunds, chargebacks, taxes, currency effects, marketing, contractors, hardware, support, and development labor reduce proceeds.
- A 70% retained-proceeds scenario is used only to show sensitivity. It is not an assertion about any store's current or future terms and excludes tax and development cost.
- No advertising revenue is assumed. Ad rates, fill, retention impact, consent, and policy eligibility are unknown.
- No timeframe is promised. Reaching these totals could take years or never happen.

### What US$1M gross would require

At 100% gross-to-player arithmetic, before every deduction:

| Average payment | Required payments | Gross consumer spending |
| ---: | ---: | ---: |
| US$5 | 200,000 | US$1,000,000 |
| US$10 | 100,000 | US$1,000,000 |
| US$20 | 50,000 | US$1,000,000 |

At an illustrative US$10 average payment and 2% payer conversion, 100,000 payers require **5,000,000 unique players**. At 1%, they require **10,000,000 unique players**. This is why distribution and repeat recommendation matter more than adding another upsell.

For **US$1M retained before tax and development cost** under the illustrative 70% retention assumption, required gross spending is about **US$1.43M** (`1,000,000 / 0.70`). At US$10 per payment, that is at least **142,858 payments**, before adjusting for the exclusions above.

### What would have to be true for US$1M

1. The core bout must be strong enough that millions of relevant players are willing to try it and a substantial number return or recommend it.
2. Reach must scale far beyond an initial indie launch without acquisition costs consuming the proceeds.
3. Tens or hundreds of thousands of players must voluntarily pay, at sustainable average payments, with manageable refunds and support.
4. The game must remain functional and discoverable over the entire earning period.
5. Platform, payment, licensing, privacy, and tax obligations must remain satisfied.
6. Net economics must survive all direct costs and the full cost of development time.
7. Timing, differentiation, audience fit, and luck must cooperate. Even if every operating assumption is met, **US$1M remains possible rather than promised**.

## Biggest failure modes

1. **The bout is not compelling enough to replay.** Better store copy cannot repair weak game feel, unclear feedback, or a shallow loop. This is the primary product risk.
2. **Nobody discovers it.** A free launch can still attract almost no players; store publication is not distribution.
3. **Reach exists but support conversion is negligible.** Voluntary payment rates may be below every illustrative assumption.
4. **Mobile looks supported but feels poor.** Thermal throttling, browser chrome, safe areas, accidental gestures, and audio interruptions can destroy the experience.
5. **Monetization damages trust.** Early or repeated upsells and intrusive ads can reduce replay and recommendations by more than they earn.
6. **Scope expands before evidence.** Multiplayer, live content, ports, and accounts create recurring cost and delay without guaranteeing demand.
7. **Launch materials overclaim.** Concept imagery, unverified feature lists, or uncleared music/assets can cause takedowns and reputational damage.
8. **Gross is mistaken for income.** Small payment volume can be outweighed by fees, tax, support, and years of labor.
9. **Measurement creates a second product.** Heavy analytics can hurt performance and privacy while still failing to explain why players leave.

## Review cadence and stop rules

Review monthly for the first quarter, then quarterly. Record actual reach, completion/replay observations, gross payments, net proceeds, hours, and unresolved defects separately. If instrumentation is added, disclose it and obtain consent where required; the original landing page intentionally had no trackers.

Pause monetization and paid acquisition when the core loop has blocking defects or no observed organic replay. Pivot or stop when several honest iterations fail to produce completion, replay, or recommendations. Preserving time and trust is a valid outcome; the roadmap does not assume every launch must become a business.
