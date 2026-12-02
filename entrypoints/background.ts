import { browser } from 'wxt/browser'
import { advance } from '../lib/game/advance'
import { BRIDGE_MESSAGE } from '../lib/game/bridge'
import { feedClockNow } from '../lib/game/clock'
import { formatGlucose, unitLabel, zoneColor } from '../lib/game/glucose'
import { ingestReading } from '../lib/game/ingest'
import {
  nightscoutEntriesUrl,
  nightscoutHeaders,
  parseNightscoutEntries,
} from '../lib/game/nightscout'
import { noticeFor } from '../lib/game/notify'
import { createQueue } from '../lib/game/queue'
import { simulatedSample } from '../lib/game/simulator'
import {
  KEYS,
  panelActive,
  readFeed,
  readGame,
  readHud,
  readReading,
  readSettings,
  adoptSyncedProgress,
  publishReading,
  writeGame,
  writeHealth,
  writeReading,
} from '../lib/game/store'
import type { GameEvent } from '../lib/game/types'

const TICK_ALARM = 'sokeripet:tick'
/** Chrome's minimum alarm period; feed messages also wake the loop. */
const TICK_MINUTES = 0.5
/** The player's own Nightscout site is polled once a minute while it is set. */
const POLL_ALARM = 'sokeripet:nightscout'
const POLL_MINUTES = 1

export default defineBackground(() => {
  // A reading and a tick arrive through different Chrome events, and both write
  // the same state. The queue runs them one at a time, in arrival order, so a
  // slow write can never rewind the other and no minute is credited twice.
  const enqueue = createQueue()
  /** Progress from another profile is adopted once per worker boot. */
  let adoptedSync = false

  /**
   * One desktop notice per milestone, only when the player opted in. It never
   * carries a reading or advice; a goal, a badge, a level or an Elder falls.
   */
  async function notify(events: GameEvent[]): Promise<void> {
    const notice = noticeFor(events)
    if (!notice || !browser.notifications?.create) return
    try {
      await browser.notifications.create({
        type: 'basic',
        iconUrl: browser.runtime.getURL('/icon/128.png'),
        title: notice.title,
        message: notice.message,
      })
    } catch (error) {
      console.error('SokeriPet could not show its notice.', error)
    }
  }

  async function updateBadge(): Promise<void> {
    const hud = await readHud()
    if (!hud || hud.value === null) {
      await browser.action.setBadgeText({ text: '' })
      await browser.action.setTitle({
        title: 'SokeriPet — waiting for a glucose reading',
      })
      return
    }
    const text = formatGlucose(hud.value, hud.unit).slice(0, 4)
    await browser.action.setBadgeText({ text })
    await browser.action.setBadgeBackgroundColor({ color: zoneColor(hud.zone) })
    await browser.action.setTitle({
      title: `SokeriPet — ${text} ${unitLabel(hud.unit)} · Lv ${hud.level}`,
    })
  }

  /**
   * The service worker owns the loop whenever the side panel is closed. While
   * the panel is open it holds a short lease and ticks the same state at frame
   * rate, so the game stays smooth and no minute is counted twice.
   */
  async function tickNow(): Promise<void> {
    try {
      if (await panelActive()) return
      const wallNow = Date.now()
      const settings = await readSettings()
      let state = await readGame(wallNow)
      if (settings.sync && !adoptedSync) {
        adoptedSync = true
        state = await adoptSyncedProgress(state)
      }
      const reading = settings.source === 'bridge' ? await readReading() : null
      const now =
        settings.source === 'demo'
          ? feedClockNow(await readFeed(), wallNow, settings.demoSpeed)
          : wallNow

      const { state: next, events } = advance(state, {
        now,
        wallNow,
        settings,
        sampleAt:
          settings.source === 'demo'
            ? (at) => simulatedSample(settings.demoSeed, at)
            : () => reading,
      })

      await writeGame(next, settings, wallNow)
      if (settings.notifications) await notify(events)
    } catch (error) {
      console.error('SokeriPet could not advance the game.', error)
      void writeHealth(error instanceof Error ? error.message : String(error))
    }
  }

  /** Queued so a tick can never interleave with an ingestion. */
  const tick = (): Promise<void> => enqueue(tickNow)

  async function ingestNow(raw: unknown): Promise<void> {
    const now = Date.now()
    const settings = await readSettings()
    const result = ingestReading({
      raw,
      now,
      settings,
      state: await readGame(now),
      previous: await readReading(),
      live: await panelActive(),
    })
    if (!result) return
    // Settle the minutes before this reading with the value that was live then,
    // store the new one, and let the tick carry on from its timestamp.
    if (result.settled) await writeGame(result.settled, settings, now)
    await writeReading(result.reading)
    await tickNow()
  }

  const ingest = (raw: unknown): Promise<void> =>
    enqueue(() => ingestNow(raw)).catch((error) => {
      console.error('SokeriPet could not ingest the reading.', error)
      void writeHealth(error instanceof Error ? error.message : String(error))
    })

  async function ensureAlarm(): Promise<void> {
    try {
      const existing = await browser.alarms.get(TICK_ALARM)
      if (!existing) {
        browser.alarms.create(TICK_ALARM, { periodInMinutes: TICK_MINUTES })
      }
    } catch (error) {
      console.error('SokeriPet could not schedule its tick alarm.', error)
      void writeHealth(error instanceof Error ? error.message : String(error))
    }
  }

  /**
   * Polls the site the player entered. Only that origin was granted, and the
   * result is written into the same contract any other feed uses, so the worker
   * settles the gap and ticks exactly as it does for a pushed reading.
   */
  async function pollNightscout(): Promise<void> {
    try {
      const settings = await readSettings()
      const target = nightscoutEntriesUrl(settings.nightscoutUrl)
      if (!target) return
      const response = await fetch(target, {
        headers: await nightscoutHeaders(settings.nightscoutToken),
        cache: 'no-store',
      })
      if (!response.ok) throw new Error(`Nightscout replied ${response.status}`)
      const sample = parseNightscoutEntries(await response.json(), Date.now())
      if (!sample) return
      await publishReading(sample)
    } catch (error) {
      // An unreachable site is not a worker failure: the last reading simply
      // ages out and the knight waits, which is the documented behaviour.
      console.warn('SokeriPet could not reach Nightscout.', error)
    }
  }

  /** Starts or stops the poll alarm to match the saved settings. */
  async function ensurePoll(): Promise<void> {
    try {
      const settings = await readSettings()
      const wanted = Boolean(nightscoutEntriesUrl(settings.nightscoutUrl))
      const existing = await browser.alarms.get(POLL_ALARM)
      if (!wanted) {
        if (existing) await browser.alarms.clear(POLL_ALARM)
        return
      }
      if (!existing) {
        browser.alarms.create(POLL_ALARM, { periodInMinutes: POLL_MINUTES })
      }
      void pollNightscout()
    } catch (error) {
      console.error('SokeriPet could not schedule Nightscout.', error)
    }
  }

  browser.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === TICK_ALARM) void tick()
    if (alarm.name === POLL_ALARM) void pollNightscout()
  })

  browser.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return
    if (changes[KEYS.hud]) void updateBadge().catch(() => {})
    if (changes[KEYS.reading]) void ingest(changes[KEYS.reading]?.newValue)
    if (changes[KEYS.settings]) {
      void ensurePoll()
      void tick()
    }
  })

  browser.runtime.onMessage.addListener((message) => {
    if (!message || typeof message !== 'object') return
    if ((message as Record<string, unknown>).type !== BRIDGE_MESSAGE) return
    void ingest(message)
  })

  browser.runtime.onInstalled.addListener(() => {
    void ensureAlarm()
    void ensurePoll()
    void tick()
  })

  browser.runtime.onStartup.addListener(() => {
    void ensureAlarm()
    void ensurePoll()
    void tick()
  })

  void ensureAlarm()
  void ensurePoll()
  void updateBadge().catch(() => {})
  void tick()
})
