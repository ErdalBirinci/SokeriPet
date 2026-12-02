# SokeriPet

**[Live page →](https://erdalbirinci.github.io/SokeriPet/)**

A pixel-art idle RPG that lives in the browser side panel and is fed by your
real-time glucose. Every minute you stay inside the target range charges the
knight's shield and strike power; the knight then auto-battles sugar monsters in
the Sugar Cavern. Out-of-range swings change the knight's state instead of
taking anything away:

<p align="center">
  <img src="docs/assets/panel.png" width="360" alt="The SokeriPet side panel: a knight facing a Caramel Wraith beside the live glucose readout, shield and strike meters, streak stats and today's goal.">
</p>

| State | Trigger | What happens |
| --- | --- | --- |
| **Focus** | inside 70–180 mg/dL (3.9–10.0 mmol/L) | +25 strike power and +12 shield per minute, auto-strikes when the gauge is full |
| **Hyper Warrior** | a rise of 3 mg/dL/min or steeper (or a high reading still climbing) | the knight hits harder visually but only 40% of strikes land |
| **Hypo Sleep** | a reading below range, or a steep fall inside range | the knight lies down and cannot attack; power is kept, nothing decays |

Progress is never lost: a retreat keeps monster damage, sleep keeps the charged
gauge, and **returning to focus pays a comeback bonus** (XP plus 35% shield)
sized by the time spent away.

## The loop runs without the panel

The **background service worker owns the game**. A `chrome.alarms` tick every
30 seconds (plus every incoming CGM reading) advances the state, so minutes in
range, strikes, levels and the time-in-range statistic keep accruing while the
side panel is closed — even when no page is open at all.

- `lib/game/advance.ts` is the only way time passes. It walks from
  `state.updatedAt` to now in one-minute slices, so a single minute can never be
  counted twice, and a long absence is replayed as many small steps rather than
  one jump. A single catch-up is capped at four hours. When the panel reopens it
  resumes from the stored `updatedAt` to the live clock the same way, so the
  minutes between the last save and the greeting are credited instead of being
  skipped (a resume replays up to one game day).
- The demo feed is a **stateless curve** (`simulatedSample(seed, instant)`), so
  the worker can reconstruct exactly what the simulated glucose did while the
  panel was closed. `sokeri.feed` anchors the accelerated demo clock to wall
  time, keeping the pace identical whether the panel or the worker is ticking.
- When the panel is open it holds a 20-second lease (`sokeri.panel`) and ticks
  the same state at frame rate for smooth animation; the worker skips its tick
  while that lease is fresh. The panel releases the lease when it is hidden or
  closed, and adopts the stored state when it comes back.
- On the way back in, the panel greets you with one line about the gap —
  `sokeri.away` records the progress you last saw, so it can say *While you were
  away · 12 min · 38 min in range · 2 foes slain* without storing a second
  history. In demo mode the game clock runs faster than the wall clock, so
  game time is written as hours and marked as cavern time
  (*· 11 h 40 m in range (cavern time)*) instead of standing next to the wall
  gap as another count of plain minutes.

## Run it

```sh
bun install
bun run dev      # builds and opens a Chromium instance with the extension
bun test
bun run typecheck
bun run build
```

For a manual install: `bun run build`, open the browser's extensions page, turn
on Developer mode, and load `.output/chrome-mv3` as an unpacked extension. Click
the toolbar icon for the compact readout, then **Open SokeriPet** to open the
side panel (Chrome 116+ supports the side panel API; without it the panel opens
in a tab).

`bun run e2e` drives the built extension in Chrome for Testing over CDP: it
loads the unpacked build, fires the tick alarm, checks that the worker owns the
loop while no panel is open, that a fresh panel lease holds it back, that the
worker takes over again once the lease expires, and that the popup's open button
reaches the side panel. It needs a browser that honours `--load-extension`
(Chrome for Testing, or point `CHROME_PATH` at one) and a `bun run build` first.

`bun run zip` produces a store-ready ZIP in `.output/`.

## Publishing

- Icons live in `public/icon/` (16, 32, 48, 96 and 128 px) and are declared in
  the manifest, so the toolbar and the store listing show the mint gem.
- `bun run zip` writes the store-ready archive; `bun run build` remains the
  unpacked build for manual testing.
- `bun run og` redraws the 1200×630 social card (`docs/assets/og.png`) with a
  canvas in headless Chrome; set `CHROME_PATH` if the browser is not installed
  in a standard location.
- `bun run store` renders the store artwork into `docs/store/`, and
  `docs/STORE.md` holds the listing copy, screenshot order and privacy answers.
- `bun run release` builds, zips and copies the archive to
  `docs/download/SokeriPet-chrome.zip`, which is the file the landing page
  offers for `Load unpacked`, and writes the version and size the page quotes
  between its `release:` markers. Bump the version in `package.json` and rerun it
  after a change to the extension. It finishes with `bun run download:check`
  (also a CI step), which fails if the served archive is not exactly what the
  current build produces.
- Permissions are `storage`, `sidePanel` and `alarms`, plus optional
  `notifications` and one optional host permission the player grants for their
  own Nightscout site. Without a connected feed the extension makes no network
  request; with one it polls that origin only. That is what the store's
  data-usage form states.
- `PRIVACY.md` holds the short policy text for the listing; `docs/privacy.html` is the same policy as a self-contained page, and it is the URL the store form uses.

## The side panel

![The Sugar Cavern arena: floor 3, the knight with sword and shield, and a Caramel Wraith](docs/assets/arena.png)

- **Arena** — pixel-art canvas at a 224×132 logical resolution, scaled with
  nearest-neighbour. It is drawn with `fillRect` only, so it stays crisp and
  cheap to render.
- **Readout** — glucose value, trend arrow, mode pill and a target-range bar.
- **Meters** — shield, strike power and the current foe's HP.
- **Stats** — in-range streak, best streak, monsters slain, time-in-range
  (accrued by the worker too).
- **Week** — the last seven days as dots, filled when that day's goal was
  met, with the week's average time in range and its best day.
- **Elders** — every fifth boss carries a trait: Armored hits harder, Swift
  swings sooner, Cursed takes more from every strike. A crest rim unlocks
  every five levels.
- **Battle log** — the last 14 events of the session.
- **Settings** — feed source, units, target range, demo speed, optional
  notices, optional progress sync and a two-tap reset. Everything is stored on
  the device unless you turn sync on.
- **Türkçe** — the panel and the popup follow the browser language; every
  string comes from `lib/i18n.ts`, which falls back to English.

In **Demo feed** the built-in simulator runs a seeded glucose curve with meals
and activity dips at 60× time, so a minute of real time is one hour in the
cavern. **SokeriExtension** switches to the live bridge.

## Connecting a CGM feed

SokeriPet never talks to a sensor directly. There are two ways to feed it: the
built-in Nightscout poll, and a small validated contract for any other pipeline.

**Nightscout (built in).** Paste your site's address in **Settings → Nightscout**
(or the archive secret if the site needs one) and press **Connect**. Chrome asks
for permission for that origin alone — the prompt names your own site — and the
worker then polls `/api/v1/entries.json?count=2` once a minute, derives the trend
from the newest two entries and credits the game through the same contract below.
Nothing is fetched from anywhere else, and clearing the address stops it.

**Any other pipeline.** The worker consumes this contract, so the existing
SokeriExtension CGM pipeline can push readings in without new host permissions:

1. **Storage key** `sokeri.reading`

   ```js
   await chrome.storage.local.set({
     'sokeri.reading': { value: 112, unit: 'mgdl', at: Date.now() },
   })
   ```

2. **Runtime message** `sokeripet:reading`

   ```js
   await chrome.runtime.sendMessage({
     type: 'sokeripet:reading',
     value: 6.2,
     unit: 'mmol',
     at: Date.now(),
   })
   ```

Accepted shapes: `{ value, unit }`, `{ valueMgdl }`, `{ mgdl }`, a bare number,
or any of those nested under `reading`, `sample` or `data`. A value under 30
without a declared unit is read as mmol/L. Readings are converted to mg/dL
internally, clamped to 20–600 mg/dL, and impossible payloads are dropped so a
broken feed can never move the game. Timestamps are optional; the worker stamps
them. The stored reading is normalized as `sokeri.lastReading` with a smoothed
trend, so the panel and the worker always agree and a reading older than 12
minutes simply stops counting.

A reading is a point sample, but the game credits whole minutes. Before a new
value is stored, the worker settles the minutes up to its timestamp with the
reading that was live during them, so a jump from 110 to 250 mg/dL cannot
rewrite the time in range that came before the jump.

`docs/BRIDGE.md` collects the details: the Nightscout feed end to end, the
runtime-message push for an existing pipeline, and a thirty-second console test.

## Architecture

```
entrypoints/
  background.ts  game loop (alarms), CGM ingestion, toolbar badge
  sidepanel/     arena canvas, HUD, settings; holds the loop while visible
  popup/         compact readout and the "open panel" button
lib/
  game/
    types.ts       domain types and defaults
    glucose.ts     unit conversion, zones, mode classification, trend
    engine.ts      pure reducer: minute rewards, auto-battle, bonuses
    advance.ts     minute-sliced catch-up shared by worker and panel
    away.ts        one-line summary of the time the panel missed
    clock.ts       accelerated demo clock anchored to wall time
    simulator.ts   stateless seeded demo CGM curve
    bridge.ts      validated feed payloads and trend tracking
    ingest.ts      ordered bridge ingestion: settle the gap, then swap readings
    store.ts       storage keys, load/save helpers, panel lease, away mark
    queue.ts       runs the worker's ingestion and tick writes in order
    save.ts        settings/state sanitizing and HUD snapshots
    render.ts      canvas pixel-art renderer
  platform.ts    storage/messaging wrapper with a browser-tab fallback
tests/           advance, engine, glucose, bridge, ingest, away, queue, simulator, save, renderer
```

`step(state, { now, sample, settings })` is pure and deterministic when given a
`random`, and `advance` only ever calls it in one-minute slices, which is why
the balance and the offline catch-up are covered by exact tests.

The panel also renders in a normal browser tab: `platform.ts` falls back to
`localStorage` when extension APIs are absent. That fallback is for review only
— without the worker, time only passes while the tab is open.

## Permissions and privacy

- `storage`, `sidePanel` and `alarms`; optional `notifications` and one optional
  host permission for the player's own Nightscout site. No content scripts.
- Glucose data stays on the device. Nothing is uploaded and nothing is written
  back to the CGM source. The Nightscout poll reads your own site and nothing
  else. Progress sync is off by default; when you turn it on, only level, badges
  and totals go to `chrome.storage.sync` — never a reading.
- This is a game, not a medical device or a therapy aid. It does not advise on
  insulin, food or treatment.
- Firefox builds with `bunx wxt build -b firefox`, but the side panel API is
  Chromium-only; only the Chromium build is verified here.

## License

MIT © 2026 Erdal Birinci — see [LICENSE](LICENSE).
