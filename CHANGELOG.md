# Changelog

Every release is built by `bun run release`, which also checks that the ZIP the
landing page serves is the build this version produces.

## 1.2.0 — 2026-12-02

- **Nightscout, built in**: paste your own site's address in Settings and press
  Connect. Chrome asks for that one origin, the worker polls it once a minute,
  and the readings drive the same loop as any other feed. It stays off until you
  connect it.
- **Optional host permission only**: an optional `http(s)` pattern is declared,
  but nothing is granted until the Connect button requests the origin you typed;
  clearing the address clears the alarm again.
- The permission status is a live region, so a refused prompt is announced.
- Docs now state the exception everywhere — README, privacy page, store listing —
  and `docs/BRIDGE.md` is a how-to for the built-in feed instead of a build
  patch.

## 1.1.0 — 2026-12-01

- **The week**: the last seven real days as dots, filled when that day's goal was
  met, plus the week's average time in range and its best day.
- **Elders with traits**: every fifth boss is Armored (hits harder), Swift
  (swings sooner) or Cursed (takes more from every strike). The panel shows the
  trait next to the foe.
- **Crests**: a new crest rim every five levels, drawn on the knight.
- **Desktop notices**: one per milestone (goal, badge, level, Elder), off by
  default, and never a reading or health advice.
- **Progress sync**: opt-in and progress only (level, XP, floor, badges,
  totals) through `chrome.storage.sync`; a profile that is further along wins
  and readings never leave the device.
- **Türkçe**: the panel and the popup follow the browser language, with every
  string in `lib/i18n.ts` and English as the fallback.
- **Accessibility**: the arena announces the fight through its label, the battle
  log is a live region, and `prefers-reduced-motion` holds the idle animation
  still.
- **Firefox**: the same build now ships a `sidebar_action` and an add-on id; the
  panel opens in Firefox's sidebar (built, not yet verified in Firefox).

## 1.0.1 — 2026-12-02

- `bun run release` now ends by running `bun run download:check` itself, and
  `publish-zip` copies the archive named after the version instead of the
  newest file in `.output`.

## 1.0.0 — 2026-12-01

- First packaged release: the side-panel loop, the Sugar Cavern arena, the daily
  goal, badges, the 24-hour history, the demo feed and the bridge contract,
  plus the landing page and the manual-install ZIP.
