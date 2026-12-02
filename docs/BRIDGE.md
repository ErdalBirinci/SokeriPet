# Connecting a real CGM feed

SokeriPet has two ways in. There is a **built-in Nightscout feed** you turn on
from the panel, and a small **validated contract** any other pipeline can write
to — a bridge you run, xDrip+, your own script, or the DevTools console.

> **Data note, for both ways:** readings stay in `chrome.storage.local` on your
> device and nothing is ever written back to your CGM source. The extension has
> no host permission until you connect a Nightscout site, and then it has
> permission for **that origin alone**. There is no server of ours, no analytics
> and no third party.

## 1. Nightscout, built in

No build, no patch, no helper extension.

1. Open **Settings → Nightscout**.
2. Paste the full address of your site, for example `https://ns.example.com`.
3. If your site protects the API, paste the API secret too. It is stored in
   `chrome.storage.local` on this device and only its SHA-1 is sent, in the
   `api-secret` header Nightscout expects.
4. Press **Connect**. Chrome shows a permission prompt **for your site only**
   ("Read and change your data on ns.example.com"). Grant it.
5. The feed switches to the bridge, and the panel starts showing your own value.

What happens after that:

| Step | Behaviour |
| --- | --- |
| Poll | `sokeripet:nightscout` alarm, once a minute, `GET {site}/api/v1/entries.json?count=2` |
| Value | Nightscout's `sgv` is already mg/dL, so nothing is converted |
| Trend | the slope comes from the newest two entries, the same way Nightscout draws it |
| Filtering | entries outside 20–600 mg/dL, older than an hour, or more than a minute in the future are ignored |
| Delivery | the reading is written to `sokeri.reading`, so the worker settles the elapsed minutes and ticks exactly as it does for any other feed |
| Staleness | a site that stops answering simply ages out after twelve minutes; the knight waits, and no progress is lost |

To stop it: clear the address in Settings and save, or remove the site's
permission in `chrome://extensions`. Either way no further request is made and
the alarm is cleared.

The extension declares an optional `http(s)` pattern because every Nightscout
site has a different address. Nothing is granted up front: the permission is
requested from the Connect button, and Chrome's prompt names the one origin you
typed.

## 2. The contract, for anything else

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

Chrome gives every extension its own private `chrome.storage.local`, and
SokeriPet does not accept messages from other extensions. A **separate helper
extension cannot write `sokeri.reading`** — its write lands in its own storage.
Use the built-in Nightscout feed to read a site from outside, or send the runtime
message from your own build of this package.

## 3. xDrip+ / SokeriExtension: push over the runtime message

If your CGM pipeline lives inside the same SokeriPet package, push each new
reading instead of polling. This is the cheapest bridge: no polling, no host
permission, no fetch.

```js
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
- Readings older than 12 minutes stop counting, so a stalled pipeline shows as a
  waiting knight, never as invented progress.

## 4. Test from the console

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
| Nightscout shows nothing | The address is missing or not `https://`, permission was denied, or the site needs an API secret. Press **Connect** again and check the status line under the field. |
| Nightscout worked, then stopped | The site stopped answering, so the last reading aged out after twelve minutes; or the permission was removed in `chrome://extensions`. |
| Reading appears, then freezes | No new reading for 12 minutes — the knight waits by design. |
| Everything works but no progress | The reading is outside your target range in Settings; out-of-range is safe, not broken. |

SokeriPet is a game and not a medical device: it does not alert you about your
glucose and must not be used to make treatment decisions.
