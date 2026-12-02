# Chrome Web Store submission

Everything the listing form asks for, ready to paste. Artwork lives in
`docs/store/` and is regenerated with `bun run store` (needs a Chromium; set
`CHROME_PATH` if it is not in a standard place). The upload package is
`bun run zip` → `.output/browser-extension-<version>-chrome.zip`; `bun run release`
does that and then refreshes `docs/download/SokeriPet-chrome.zip`, the copy the
landing page hands out for manual installs.

---

## Listing

**Name** (45 chars max)

```
SokeriPet — live CGM companion RPG
```

**Short description** (132 chars max)

```
A pixel-art idle RPG in Chrome's side panel. Minutes in your target range charge the knight; sugar monsters fall.
```

**Category** — Fun
**Language** — English (United States)
**Regions** — all

**Detailed description**

```
SokeriPet is a small pixel-art idle RPG that lives in Chrome's side panel and is
fed by glucose readings. Every minute you spend inside your target range charges
the knight's shield and strike power, and the knight spends it fighting the
sugar monsters of the Sugar Cavern.

It is a game, not a dashboard: the point is that looking after your range feels
like something is happening, without charts or scores to keep up with.

HOW THE LOOP WORKS
• Focus — inside your target band the knight earns +25 strike power and +12
  shield per minute, and auto-strikes whenever the gauge fills.
• Hyper Warrior — a steep rise makes the knight hit harder but land only 40% of
  strikes.
• Hypo Sleep — a low reading makes the knight lie down. The charged gauge is
  kept, nothing decays, and returning to focus pays a comeback bonus.
Nothing is ever taken away: a broken shield means a retreat, not a loss.

THE SUGAR CAVERN
• Floors get deeper, and every fifth floor is an Elder boss with double health
  and double XP.
• Six badges mark the milestones, from the first foe to a full hour in range.
• A daily goal pays once for 120 in-range minutes, and it is keyed to the real
  day — the accelerated demo clock cannot hand it out twice.
• Under the bars, 24 hours of time-in-range history show how the day actually
  went.

IT KEEPS PLAYING WHILE YOU ARE AWAY
A background worker advances the game every 30 seconds and on every new reading,
so minutes in range, strikes, levels and the time-in-range statistic keep
accruing with the panel closed. Reopening the panel greets you with one line
about what happened while you were gone.

NO SENSOR YET?
The built-in demo feed simulates a seeded glucose curve at 60× speed, so you can
see the whole loop in a minute: meals, dips, retreats, bosses and badges.

CONNECT YOUR OWN CGM
SokeriPet never talks to a sensor. Any extension or script can push readings
into it — there are no host permissions and no network code:

  await chrome.storage.local.set({
    'sokeri.reading': { value: 112, unit: 'mgdl', at: Date.now() },
  })

or send { type: 'sokeripet:reading', value: 6.2, unit: 'mmol' } with
chrome.runtime.sendMessage. Values are converted to mg/dL, clamped to 20–600,
and impossible payloads are dropped; a reading older than twelve minutes simply
stops counting.

PRIVACY
• Permissions: storage, sidePanel and alarms. No host permissions, no content
  scripts, no network requests.
• Readings and progress stay in chrome.storage.local on your device. Nothing is
  uploaded, and nothing is written back to the CGM source.
• No accounts, no analytics, no ads.

NOT A MEDICAL DEVICE
SokeriPet is a game. It does not advise on insulin, food or treatment, and it is
not a substitute for a CGM app or medical advice.
```

---

## Artwork

Upload in this order; all files sit in `docs/store/`.

| File | Size | Caption intent |
| --- | --- | --- |
| `screenshot-1.png` | 1280×800 | The panel: arena, readout, meters and stats |
| `screenshot-2.png` | 1280×800 | Elder bosses on every fifth floor |
| `screenshot-3.png` | 1280×800 | Daily goal on the real day, 24 h of history |
| `promo-440x280.png` | 440×280 | Small promo tile |
| `marquee-1400x560.png` | 1400×560 | Marquee banner for the top of the listing |

Store rules the artwork already follows: 1280×800 PNG, no rounded corners or
added padding from the store, and every screenshot shows the real UI (captured
from the built extension).

---

## Privacy practices

**Single purpose** (1000 chars max)

```
SokeriPet is a game. It turns the time a person's glucose stays inside their
target range into progress in a pixel-art idle RPG that lives in Chrome's side
panel, and it keeps that progress while the panel is closed.
```

**Permission justifications**

```
storage — Saves the game state, the settings and the last reading on the device
so progress survives restarts and the background worker can pick up where the
panel left off. Nothing leaves the device unless the player turns on the optional
progress sync, and then only progress (never a reading) is written to Chrome's own
synced storage under the player's account.

sidePanel — Displays the game in Chrome's side panel. The extension injects no
other surface.

alarms — Wakes the service worker every 30 seconds so in-range minutes keep
being credited while the panel is closed.

notifications — Sends one desktop notice when the daily goal, a badge, a level
or an Elder boss is reached, and only after the player turns it on in the
panel. It never contains a reading or any health advice.
```

**Are you using remote code?** — No. All code ships in the package; there is no
eval of downloaded scripts.

**Data collection** — No, the extension collects nothing. Answer "no" even
though progress sync exists: it is opt-in, goes through the player's own Chrome
account rather than the developer, and never carries a reading.

Supporting answer if the form asks for detail:

```
Glucose readings are written into chrome.storage.local by the user's own CGM
bridge (or produced by the built-in demo simulator). They are read on the device
to drive the game and are never transmitted: the extension requests no host
permissions, makes no network requests and has no analytics or accounts.

If the player turns progress sync on, only progress (level, XP, floor, badges and
totals) is written to chrome.storage.sync, which Chrome syncs through that
player's own account. No reading, streak, history or timestamp is included, the
setting is off by default, and the developer has no server and no way to read
it. Nothing is sold, shared with third parties or used for advertising.
```

**Certifications** — all three apply (not sold to third parties, not used for
unrelated purposes, not used to determine creditworthiness or lending).

**Privacy policy URL**

```
https://erdalbirinci.github.io/SokeriPet/privacy.html
```

---

## Before you press submit

- [ ] `bun run build && bun run zip` and load `.output/chrome-mv3` once by hand.
- [ ] Confirm the published build talks to no network (DevTools → Network while
      the panel runs, with progress sync off and on).
- [ ] Answer the data-usage form "No" and paste the synced-progress detail from
      above so the declaration and the panel's Chrome sync setting agree.
- [ ] Upload `docs/store/*.png` and paste the copy above.
- [ ] Add the privacy policy URL and fill the privacy practices tab.
- [ ] Developer account: verified email, $5 one-time registration fee.
- [ ] Review usually takes one to three business days; expect questions about
      the health wording, and keep the "not a medical device" line in the
      description.
