# Changelog

Every release is built by `bun run release`, which also checks that the ZIP the
landing page serves is the build this version produces.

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
