# Connecting a real CGM feed

SokeriPet never talks to a sensor and never makes a network request. It reads a
small, validated contract from its own extension storage, and anything that can
write that contract — the demo simulator, a bridge you run, your own test in the
DevTools console — drives the same game.

This page has three recipes:

1. **Nightscout** — poll your own server and write `sokeri.reading`
   ([build-time patch](#1-nightscout-poll-your-own-server)).
2. **xDrip+ / SokeriExtension** — push a reading over the runtime message
   ([recipe](#2-xdrip--sokeriextension-push-over-the-runtime-message)).
3. **Test it from the console** — no code at all, useful in thirty seconds
   ([recipe](#3-test-the-bridge-from-the-console)).

> **Data note, for every recipe:** readings stay in `chrome.storage.local` on
> your device and nothing is ever written back to your CGM source. The build you
> install from the store makes no network request and asks for no host
> permissions; the Nightscout patch below adds exactly one host permission — your
> own server — and nothing else. Recipes 2 and 3 add no permission at all.

## The contract

Both entry points are free to use and produce the same result.

**Storage key** — `sokeri.reading`:

```js
await chrome.storage.local.set({
  'sokeri.reading': { value: 112, unit: 'mgdl', at: Date.now() },
})
```

**Runtime message** — `sokeripet:reading`:

```js
await chrome.runtime.sendMessage({
  type: 'sokeripet:reading',
  value: 6.2,
  unit: 'mmol',
  at: Date.now(),
})
```

Accepted shapes: `{ value, unit }`, `{ valueMgdl }`, `{ mgdl }`, a bare number,
or any of those nested under `reading`, `sample` or `data`.

How a payload becomes a reading (`lib/game/bridge.ts`, `lib/game/ingest.ts`):

| Step | Behaviour |
| --- | --- |
| Unit | `unit` starting with `mmol` is mmol/L, `mg` is mg/dL. Without a declared unit, `valueMgdl`/`mgdl` means mg/dL, a number under 30 means mmol/L, otherwise the unit chosen in Settings is used. |
| Conversion | mmol/L is multiplied by 18.0182 and stored as mg/dL, rounded to one decimal. |
| Clamp | Anything outside **20–600 mg/dL** is dropped, not clamped. A broken feed cannot move the game. |
| Timestamp | Optional. Missing, non-finite or more than a minute in the future becomes "now"; a timestamp older than 60 minutes also becomes "now". |
| Staleness | A reading older than **12 minutes** stops counting: the knight waits and no progress is lost. |
| Trend | The slope is derived from the previous point and smoothed, so one noisy sample cannot flip the knight into Hyper Warrior. |
| Settling | Before the new value is stored, the worker advances the stored state to the reading's timestamp using the reading that was live during that gap, in one-minute slices. A jump from 110 to 250 mg/dL therefore cannot rewrite the minutes that came before it. |

The worker ticks every 30 seconds (`chrome.alarms` minimum is 0.5 minutes) and
on every new reading, so a feed that writes once a minute is plenty.

### One thing to know before choosing a recipe

Chrome gives every extension its own private `chrome.storage.local`, and
SokeriPet does not accept messages from other extensions. That means a **separate
"helper extension" cannot write `sokeri.reading`** — its write lands in its own
storage and nothing happens. The storage key and the runtime message are only
reachable from inside the SokeriPet package itself.

So the Nightscout recipe below is a small patch to your own build of SokeriPet.
It is still "no code to write" — you paste one file and flip one line — but it
does need `bun run build` once. Making it a setting with an optional host
permission is the natural follow-up; until then, this is the honest shape.

## 1. Nightscout: poll your own server

Nightscout exposes the last entry of your site at
`/api/v1/entries.json?count=1`. Reading it from inside SokeriPet means the game
gets a real reading every minute without any other extension.

### 1a. Add the poller

Create `lib/game/nightscout.ts`:

```ts
/**
 * Optional Nightscout bridge: reads the last entry from your own site and
 * writes it in SokeriPet's own storage contract.
 *
 * Set NIGHTSCOUT_URL (and, if your site protects the API, API_SECRET) below,
 * add the matching host permission in wxt.config.ts, and call
 * `startNightscoutPolling()` from the background worker.
 */
import { browser } from 'wxt/browser'

/** Your Nightscout site, without a trailing slash. */
const NIGHTSCOUT_URL = 'https://ns.example.com'
/** The API secret from Nightscout, if the site requires one. */
const API_SECRET = ''

const ALARM = 'sokeripet:nightscout'

async function sha1Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(text))
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
}

let secretHash: string | null = null

async function poll(): Promise<void> {
  try {
    if (API_SECRET && secretHash === null) secretHash = await sha1Hex(API_SECRET)
    const response = await fetch(`${NIGHTSCOUT_URL}/api/v1/entries.json?count=1`, {
      // Nightscout expects the SHA-1 of your API secret in this header.
      headers: secretHash ? { 'api-secret': secretHash } : {},
      cache: 'no-store',
    })
    if (!response.ok) throw new Error(`Nightscout replied ${response.status}`)
    const entries = (await response.json()) as { sgv?: number; date?: number }[]
    const entry = Array.isArray(entries) ? entries[0] : undefined
    const value = Number(entry?.sgv)
    if (!Number.isFinite(value) || value <= 0) return
    await browser.storage.local.set({
      // `date` is the sensor's own timestamp in milliseconds; without it the
      // worker stamps the reading with "now".
      'sokeri.reading': { value, unit: 'mgdl', at: Number(entry?.date) || Date.now() },
    })
  } catch (error) {
    // A failed poll is not a game event: the last reading simply ages out.
    console.warn('SokeriPet Nightscout bridge:', error)
  }
}

export function startNightscoutPolling(): void {
  browser.alarms.create(ALARM, { periodInMinutes: 1 })
  browser.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === ALARM) void poll()
  })
  void poll()
}
```

`sgv` is Nightscout's mg/dL value, which is exactly the unit the contract
accepts, so no conversion happens in the bridge.

### 1b. Allow the request

SokeriPet ships with no host permissions, so the build has to declare yours. In
`wxt.config.ts`, add it to `manifest.permissions`' neighbour:

```ts
manifest: {
  // …
  host_permissions: ['https://ns.example.com/*'],
},
```

Use your real site, and keep it as narrow as that.

### 1c. Start it in the worker

In `entrypoints/background.ts`:

```ts
import { startNightscoutPolling } from '../lib/game/nightscout'

export default defineBackground(() => {
  // …existing setup…
  startNightscoutPolling()
})
```

Then build and reload:

```sh
bun run build   # .output/chrome-mv3
```

Open `chrome://extensions`, press Reload on SokeriPet, and set **Settings → Glucose
feed → SokeriExtension** so the game reads the bridge instead of the simulator.
Within a minute the panel's reading should match your Nightscout site, and the
toolbar badge should follow it.

Reloading the unpacked build reinstalls the extension, so the declared host
permission is granted without a reinstatement prompt. If Chrome refuses, check
that the URL in `host_permissions` is the exact origin your `fetch` uses.

## 2. xDrip+ / SokeriExtension: push over the runtime message

If your existing CGM pipeline lives inside the same SokeriPet package (the
`SokeriExtension` feed), push each new reading over the runtime message. This is
the cheapest bridge: no polling, no host permission, no extra fetch.

```js
// Runs inside the SokeriPet extension (background worker or side panel).
async function pushReading(sgv, at) {
  await chrome.runtime.sendMessage({
    type: 'sokeripet:reading',
    value: sgv,      // mg/dL from xDrip+
    unit: 'mgdl',
    at,              // sensor timestamp in ms, optional
  })
}
```

If the pipeline knows mmol/L instead, send `{ value: 6.2, unit: 'mmol' }` and
SokeriPet converts it.

Worth knowing:

- Send the **sensor's** timestamp, not the moment your code happened to run. The
  worker settles the minutes between the last state and that timestamp with the
  reading that was live, which is what keeps time in range honest around a jump.
- One message per reading is enough. Duplicate values are harmless, but each
  message costs a storage write.
- A message from a *different* extension does not arrive: SokeriPet does not
  declare `externally_connectable`, and its `onMessage` listener only serves its
  own package. Recipe 1 is the shape to use from outside.
- Readings older than 12 minutes stop counting, so a stalled pipeline shows as a
  waiting knight, never as invented progress.

## 3. Test the bridge from the console

The fastest way to prove the contract works — no code, no server:

1. Open the side panel, open **Settings**, switch the feed to **SokeriExtension**,
   and save.
2. Right-click the panel and choose **Inspect** (or open
   `chrome://extensions` → SokeriPet → *Inspect views: side panel*).
3. In the Console, run:

   ```js
   await chrome.storage.local.set({
     'sokeri.reading': { value: 118, unit: 'mgdl', at: Date.now() },
   })
   ```

4. Within a second or two the panel shows `118 mg/dL`, the connection chip says
   `live cgm`, and in-range minutes start adding to the daily goal. The toolbar
   badge follows along.

Try the other shapes too — `{ value: 6.5, unit: 'mmol' }`, `{ valueMgdl: 105 }`,
or `105` — and then a bad one:

```js
await chrome.storage.local.set({ 'sokeri.reading': { value: 9000, unit: 'mgdl' } })
```

Nothing moves: 9000 mg/dL is outside 20–600, so the payload is dropped and the
previous reading ages out after twelve minutes.

## Troubleshooting

| Symptom | Likely cause |
| --- | --- |
| Chip stays `waiting for cgm` | The feed is set to **Demo**, not **SokeriExtension**; or the value was dropped as impossible. |
| Reading appears, then freezes | No new reading for 12 minutes — the knight waits by design. |
| Nightscout build shows nothing | Wrong origin in `host_permissions`, wrong `NIGHTSCOUT_URL`, or the site needs an API secret (set `API_SECRET`; the code hashes it for you). |
| Everything works but no progress | The reading is outside your target range in Settings; out-of-range is safe, not broken. |

SokeriPet is a game and not a medical device: it does not alert you about your
glucose and must not be used to make treatment decisions.
