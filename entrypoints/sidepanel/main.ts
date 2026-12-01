import './style.css'
import { advance } from '../../lib/game/advance'
import {
  awaySummary,
  formatMinutes,
  formatSpan,
  type AwayMark,
} from '../../lib/game/away'
import { parseCgmReading, type CgmReading } from '../../lib/game/bridge'

import {
  BADGE_LABELS,
  DAILY_GOAL_MS,
  POWER_MAX,
  POWER_PER_MINUTE,
  createInitialState,
  xpForNext,
} from '../../lib/game/engine'
import {
  MINUTE_MS,
  formatGlucose,
  modeLabel,
  toMgdl,
  trendOf,
  unitLabel,
} from '../../lib/game/glucose'
import { createArenaRenderer, type Floater } from '../../lib/game/render'
import { isNewerGame, parseGameState, sanitizeSettings } from '../../lib/game/save'
import { openSession } from '../../lib/game/session'
import { simulatedSample } from '../../lib/game/simulator'
import {
  KEYS,
  claimPanel,
  readAwayMark,
  readFeed,
  readGame,
  readHealth,
  readReading,
  readSettings,
  releasePanel,
  writeAwayMark,
  writeGame,
  writeSettings,
} from '../../lib/game/store'
import type { GameEvent, GlucoseSample, Settings, Unit } from '../../lib/game/types'
import { DEFAULT_SETTINGS } from '../../lib/game/types'
import { onStorageChange } from '../../lib/platform'

const HERO_X = 58
const FOE_X = 148
const RANGE_MIN = 40
const RANGE_MAX = 300

function el<T extends Element>(id: string): T {
  const node = document.getElementById(id)
  if (!node) throw new Error(`Missing element #${id}`)
  return node as unknown as T
}

const arena = el<HTMLCanvasElement>('arena')
const renderer = createArenaRenderer(arena)

const valueEl = el<HTMLElement>('value')
const unitEl = el<HTMLElement>('unit')
const trendEl = el<HTMLElement>('trend')
const modeEl = el<HTMLElement>('mode')
const connEl = el<HTMLElement>('conn')
const rangeBand = el<HTMLElement>('range-band')
const rangeMarker = el<HTMLElement>('range-marker')
const rangeLow = el<HTMLElement>('range-low')
const rangeHigh = el<HTMLElement>('range-high')
const shieldFill = el<HTMLElement>('shield-fill')
const shieldLabel = el<HTMLElement>('shield-label')
const powerFill = el<HTMLElement>('power-fill')
const powerLabel = el<HTMLElement>('power-label')
const hintEl = el<HTMLElement>('hint')
const foeName = el<HTMLElement>('foe-name')
const foeFill = el<HTMLElement>('foe-fill')
const foeState = el<HTMLElement>('foe-state')
const statStreak = el<HTMLElement>('stat-streak')
const statBest = el<HTMLElement>('stat-best')
const statSlain = el<HTMLElement>('stat-slain')
const statTir = el<HTMLElement>('stat-tir')
const goalLabel = el<HTMLElement>('goal-label')
const goalFill = el<HTMLElement>('goal-fill')
const badgesEl = el<HTMLElement>('badges')
const historyEl = el<HTMLElement>('history')
const floorTag = el<HTMLElement>('floor-tag')
const levelTag = el<HTMLElement>('level-tag')
const bannerEl = el<HTMLElement>('banner')
const logList = el<HTMLUListElement>('log')
const settingsForm = el<HTMLFormElement>('settings')
const settingsToggle = el<HTMLButtonElement>('settings-toggle')
const formError = el<HTMLElement>('form-error')
const resetButton = el<HTMLButtonElement>('reset')
const targetLowInput = el<HTMLInputElement>('target-low')
const targetHighInput = el<HTMLInputElement>('target-high')
const speedSelect = el<HTMLSelectElement>('demo-speed')
const awayEl = el<HTMLElement>('away')
const awayText = el<HTMLElement>('away-text')
const awayClose = el<HTMLButtonElement>('away-close')

let settings: Settings = { ...DEFAULT_SETTINGS }
let game = createInitialState()
/** Current point of the game clock (accelerated in demo mode). */
let clock = Date.now()
let liveReading: CgmReading | null = null
/** Game time the resume cap dropped on this boot, for the greeting. */
let skippedMs = 0

const floaters: Floater[] = []
let strikeAt = 0
let hitAt = 0
let bannerTimer: ReturnType<typeof setTimeout> | undefined
let resetArmed = 0
let lastHudAt = 0
let lastFrame = 0
let badgesKey = ''
let historyKey = ''
let lastSaveAt = 0
let lastSaveKey = ''
let awayTimer: ReturnType<typeof setTimeout> | undefined

/* ------------------------------------------------------------------ helpers */

function banner(text: string): void {
  bannerEl.textContent = text
  bannerEl.hidden = false
  globalThis.clearTimeout(bannerTimer)
  bannerTimer = globalThis.setTimeout(() => {
    bannerEl.hidden = true
  }, 3200)
}

function logLine(text: string): void {
  const item = document.createElement('li')
  item.textContent = text
  logList.prepend(item)
  while (logList.children.length > 14) logList.lastElementChild?.remove()
}

function addFloater(
  text: string,
  x: number,
  y: number,
  color: string,
  ts: number,
): void {
  floaters.push({ text, x, y, at: ts, color })
  if (floaters.length > 14) floaters.splice(0, floaters.length - 14)
}

function sampleAt(at: number): GlucoseSample | null {
  return settings.source === 'demo'
    ? simulatedSample(settings.demoSeed, at)
    : liveReading
}

/* ------------------------------------------------------- storage and lease */

async function save(): Promise<void> {
  const wallNow = Date.now()
  const key = `${game.level}|${game.defeated}|${game.totals.observedMs}|${game.totals.inRangeMs}|${game.badges.length}|${game.daily.day}`
  // Ticking alone changes `updatedAt` every frame; writing the whole state
  // every 5 s is wasted work. Progress changes write at once, otherwise a
  // heartbeat keeps the stored clock close to the live one.
  if (key !== lastSaveKey || wallNow - lastSaveAt >= 30_000) {
    lastSaveAt = wallNow
    lastSaveKey = key
    await writeGame(game, settings, wallNow)
    await writeAwayMark(game, wallNow)
  }
  await claimPanel()
}

/**
 * Adopts whatever the background loop produced while the panel was away.
 *
 * The loop only ever moves forward from the stored `updatedAt`, so the minutes
 * between the last save and the live clock are credited here rather than
 * skipped: reopening fills the gap before the panel greets the player.
 */
async function adoptStoredState(): Promise<void> {
  const wallNow = Date.now()
  const session = openSession({
    stored: await readGame(wallNow),
    settings,
    wallNow,
    feed: await readFeed(),
    sampleAt,
  })
  game = session.state
  clock = session.clock
  skippedMs = session.skippedMs
  liveReading = await readReading()
}

/* ------------------------------------------------------------ away summary */

function showAwaySummary(mark: AwayMark | null): void {
  if (!mark) return
  const text = awaySummary(mark, game, {
    wallNow: Date.now(),
    minutesPerMinute: settings.source === 'demo' ? settings.demoSpeed : 1,
    skippedMs,
  })
  if (!text) return
  // The strip clears itself after 20 s; the log keeps the greeting readable.
  logLine(text)
  awayText.textContent = text
  awayEl.hidden = false
  globalThis.clearTimeout(awayTimer)
  awayTimer = globalThis.setTimeout(() => {
    awayEl.hidden = true
  }, 20_000)
}

awayClose.addEventListener('click', () => {
  globalThis.clearTimeout(awayTimer)
  awayEl.hidden = true
})

/* --------------------------------------------------------------- rendering */

function updateHud(): void {
  const reading = game.reading
  valueEl.textContent = reading ? formatGlucose(reading.value, settings.unit) : '--'
  unitEl.textContent = unitLabel(settings.unit)
  trendEl.textContent = reading ? trendOf(reading.slope) : '→'
  modeEl.textContent = modeLabel(game.mode)
  modeEl.className = `mode-pill ${game.mode}`
  if (game.connection === 'stale') modeEl.classList.add('stale')

  connEl.textContent =
    settings.source === 'demo'
      ? `demo ${settings.demoSpeed}×`
      : game.connection === 'stale'
        ? 'waiting for cgm'
        : 'live cgm'
  connEl.dataset.state = settings.source === 'demo' ? 'demo' : game.connection

  const bandLeft =
    ((settings.targetLow - RANGE_MIN) / (RANGE_MAX - RANGE_MIN)) * 100
  const bandWidth =
    ((settings.targetHigh - settings.targetLow) / (RANGE_MAX - RANGE_MIN)) * 100
  rangeBand.style.left = `${Math.max(0, Math.min(100, bandLeft))}%`
  rangeBand.style.width = `${Math.max(0, Math.min(100, bandWidth))}%`
  rangeLow.textContent = formatGlucose(settings.targetLow, settings.unit)
  rangeHigh.textContent = formatGlucose(settings.targetHigh, settings.unit)

  if (reading) {
    const position = ((reading.value - RANGE_MIN) / (RANGE_MAX - RANGE_MIN)) * 100
    rangeMarker.style.left = `${Math.max(0, Math.min(100, position))}%`
    rangeMarker.hidden = false
  } else {
    rangeMarker.hidden = true
  }

  const shieldShare = game.maxShield ? (game.shield / game.maxShield) * 100 : 0
  shieldFill.style.width = `${Math.max(0, Math.min(100, shieldShare))}%`
  shieldLabel.textContent = `${Math.round(game.shield)} / ${game.maxShield}`
  powerFill.style.width = `${Math.max(0, Math.min(100, game.power))}%`
  powerLabel.textContent = `${Math.round(game.power)}%`

  const minutesToStrike = Math.max(
    1,
    Math.ceil((POWER_MAX - game.power) / POWER_PER_MINUTE),
  )
  if (game.connection === 'stale' && settings.source === 'bridge') {
    hintEl.textContent = liveReading
      ? `No reading for ${formatSpan(Math.max(0, clock - liveReading.at))} — the knight waits; no progress is lost.`
      : 'Waiting for a CGM reading. The knight is idle — no progress is lost.'
  } else if (!game.engaged) {
    hintEl.textContent =
      'Shield broken, so the knight stepped back. In-range minutes rebuild it — nothing is lost.'
  } else if (game.mode === 'hypo') {
    hintEl.textContent =
      'Hypo Sleep: the knight rests and cannot attack. Wake-ups are rewarded, never punished.'
  } else if (game.mode === 'hyper') {
    hintEl.textContent =
      'Hyper Warrior: fast but wild — only 40% of strikes land. Steady wins the fight.'
  } else if (game.zone !== 'in-range') {
    hintEl.textContent =
      'Outside the target range: no charge, no penalty. Return to focus for a comeback bonus.'
  } else {
    hintEl.textContent = `Next strike in ${formatMinutes(minutesToStrike)} · +1 charge for every in-range minute`
  }

  foeName.textContent = game.monster.name
  const hpShare = game.monster.maxHp
    ? (game.monster.hp / game.monster.maxHp) * 100
    : 0
  foeFill.style.width = `${Math.max(0, Math.min(100, hpShare))}%`
  foeState.textContent = game.engaged ? 'fighting' : 'regrouping'

  statStreak.textContent = formatMinutes(game.streakMinutes)
  statBest.textContent = formatMinutes(game.bestStreakMinutes)
  statSlain.textContent = String(game.defeated)

  const goalShare = Math.min(100, (game.daily.inRangeMs / DAILY_GOAL_MS) * 100)
  goalLabel.textContent = `${Math.floor(game.daily.inRangeMs / MINUTE_MS)} / ${DAILY_GOAL_MS / MINUTE_MS} min in range`
  goalFill.style.width = `${goalShare}%`

  const nextBadges = game.badges.join(',')
  if (nextBadges !== badgesKey) {
    badgesKey = nextBadges
    badgesEl.replaceChildren(
      ...game.badges.map((id) => {
        const chip = document.createElement('span')
        chip.className = 'badge'
        chip.textContent = BADGE_LABELS[id] ?? id
        return chip
      }),
    )
  }

  const nextHistory = game.history.join(',')
  if (nextHistory !== historyKey) {
    historyKey = nextHistory
    historyEl.replaceChildren(
      ...game.history.map((tir) => {
        const bar = document.createElement('i')
        bar.style.height = `${Math.max(6, tir)}%`
        bar.title = `${tir}% in range`
        return bar
      }),
    )
  }
  const observed = game.totals.observedMs
  statTir.textContent =
    observed > 0
      ? `${Math.round((game.totals.inRangeMs / observed) * 100)}%`
      : '0%'

  floorTag.textContent = `floor ${game.floor}`
  levelTag.textContent = `lv ${game.level} · ${Math.round(game.xp)}/${xpForNext(game.level)} xp`
}

function handleEvents(events: GameEvent[], ts: number): void {
  for (const event of events) {
    switch (event.kind) {
      case 'strike':
        strikeAt = ts
        addFloater(
          event.crit ? `${event.damage}!` : String(event.damage),
          FOE_X,
          58,
          event.crit ? '#ffd166' : '#ffffff',
          ts,
        )
        logLine(
          `${event.crit ? 'Critical' : 'Hit'} — ${event.damage} damage to ${game.monster.name}`,
        )
        break
      case 'miss':
        strikeAt = ts
        addFloater('MISS', FOE_X, 60, '#ff7aa8', ts)
        break
      case 'slain':
        hitAt = ts
        addFloater(`+${event.xp}`, FOE_X, 44, '#7ce3c0', ts)
        logLine(`Slew ${event.name} · +${event.xp} XP`)
        break
      case 'spawn':
        logLine(`${event.name} blocks the way`)
        break
      case 'level':
        banner(`Level ${event.level}! Max shield grew to ${game.maxShield}.`)
        logLine(`Level up → ${event.level}`)
        break
      case 'recovery':
        banner(`Back in range — comeback bonus +${event.xp} XP`)
        addFloater(`+${event.xp}`, HERO_X, 52, '#7ce3c0', ts)
        logLine(`Back in focus · +${event.xp} XP comeback bonus`)
        break
      case 'mode':
        if (event.mode === 'hyper') {
          banner('Hyper Warrior — rapid rise. Powerful, but only 40% accurate.')
          logLine('Hyper Warrior mode')
        } else if (event.mode === 'hypo') {
          banner('Hypo Sleep — the knight lies down. Rest is safe.')
          logLine('Hypo Sleep mode')
        } else {
          logLine('Back to Focus')
        }
        break
      case 'retreat':
        banner('Shield broke — the knight steps back to regroup.')
        logLine('Shield broke · regrouping (no progress lost)')
        break
      case 'engage':
        logLine('Shield restored · re-engaged')
        break
      case 'goal':
        banner(`Daily goal met — +${event.xp} XP`)
        logLine(`Daily goal · +${event.xp} XP`)
        break
      case 'badge':
        banner(`Badge unlocked: ${BADGE_LABELS[event.id] ?? event.id}`)
        logLine(`Badge unlocked · ${BADGE_LABELS[event.id] ?? event.id}`)
        break
      case 'minutes':
        break
    }
  }
}

/* -------------------------------------------------------------------- loop */

function tick(ts: number): void {
  const dt = lastFrame ? Math.min(400, Math.max(0, ts - lastFrame)) : 0
  lastFrame = ts
  clock =
    settings.source === 'demo' ? clock + dt * settings.demoSpeed : Date.now()

  const shieldBefore = game.shield
  const result = advance(game, {
    now: clock,
    wallNow: Date.now(),
    settings,
    sampleAt,
  })
  game = result.state
  if (game.shield < shieldBefore) hitAt = ts

  handleEvents(result.events, ts)
  renderer.draw({ state: game, now: ts, floaters, strikeAt, hitAt })

  if (ts - lastHudAt > 180) {
    updateHud()
    lastHudAt = ts
  }

  for (let i = floaters.length - 1; i >= 0; i--) {
    if (ts - floaters[i]!.at > 1200) floaters.splice(i, 1)
  }
}

function loop(ts: number): void {
  tick(ts)
  requestAnimationFrame(loop)
}

/* ---------------------------------------------------------------- settings */

function fillSettingsForm(): void {
  for (const input of settingsForm.querySelectorAll<HTMLInputElement>(
    'input[name="source"]',
  )) {
    input.checked = input.value === settings.source
  }
  for (const input of settingsForm.querySelectorAll<HTMLInputElement>(
    'input[name="unit"]',
  )) {
    input.checked = input.value === settings.unit
  }
  targetLowInput.value = formatGlucose(settings.targetLow, settings.unit)
  targetHighInput.value = formatGlucose(settings.targetHigh, settings.unit)
  const step = settings.unit === 'mmol' ? '0.1' : '1'
  targetLowInput.step = step
  targetHighInput.step = step
  speedSelect.value = String(settings.demoSpeed)
  formError.hidden = true
}

function applySettings(next: Settings): void {
  const sourceChanged = next.source !== settings.source
  settings = next
  void writeSettings(settings)

  if (sourceChanged) {
    const now = Date.now()
    clock = now
    game = {
      ...game,
      updatedAt: now,
      lastStrikeAt: now,
      lastMonsterHitAt: now,
      inRangeCarryMs: 0,
      awayMs: 0,
      outOfFocusMs: 0,
      connection: 'stale',
    }
    liveReading = null
  }

  void save()
  updateHud()
}

settingsToggle.addEventListener('click', () => {
  const open = settingsForm.hidden
  settingsForm.hidden = !open
  settingsToggle.setAttribute('aria-expanded', String(open))
  settingsToggle.setAttribute(
    'aria-label',
    open ? 'Close settings' : 'Open settings',
  )
  if (open) {
    fillSettingsForm()
    settingsForm.scrollIntoView({ block: 'nearest' })
  }
})

settingsForm.addEventListener('submit', (event) => {
  event.preventDefault()
  const data = new FormData(settingsForm)
  const unit: Unit = data.get('unit') === 'mmol' ? 'mmol' : 'mgdl'
  const low = Number(data.get('low'))
  const high = Number(data.get('high'))
  if (!Number.isFinite(low) || !Number.isFinite(high)) {
    formError.textContent = 'Enter both ends of the target range.'
    formError.hidden = false
    return
  }
  const lowMgdl = toMgdl(low, unit)
  const highMgdl = toMgdl(high, unit)
  if (highMgdl - lowMgdl < 20) {
    formError.textContent =
      'The range needs to be at least 20 mg/dL (1.1 mmol/L) wide.'
    formError.hidden = false
    return
  }
  if (lowMgdl < 50 || highMgdl > 300) {
    formError.textContent = 'Keep the range between 50 and 300 mg/dL.'
    formError.hidden = false
    return
  }

  applySettings(
    sanitizeSettings({
      ...settings,
      source: data.get('source') === 'bridge' ? 'bridge' : 'demo',
      unit,
      targetLow: lowMgdl,
      targetHigh: highMgdl,
      demoSpeed: Number(data.get('speed')) || settings.demoSpeed,
    }),
  )
  formError.hidden = true
  fillSettingsForm()
  banner('Settings saved.')
})

resetButton.addEventListener('click', () => {
  if (Date.now() - resetArmed > 4000) {
    resetArmed = Date.now()
    resetButton.textContent = 'Tap again to reset'
    globalThis.setTimeout(() => {
      resetButton.textContent = 'Reset pet'
    }, 4200)
    return
  }
  resetButton.textContent = 'Reset pet'
  resetArmed = 0
  clock = Date.now()
  game = createInitialState(clock)
  liveReading = null
  logList.replaceChildren()
  logLine('A new knight awakens in the Sugar Cavern.')
  void save()
  updateHud()
  banner('Pet reset. Fresh start.')
})

/* -------------------------------------------------------------------- boot */

async function boot(): Promise<void> {
  // Claim before reading so the background cannot tick between load and lease.
  await claimPanel()
  settings = await readSettings()
  const mark = await readAwayMark()
  await adoptStoredState()

  fillSettingsForm()
  updateHud()
  showAwaySummary(mark)

  const health = await readHealth()
  if (health && Date.now() - health.at < 10 * MINUTE_MS) {
    banner('The background loop reported a problem; the panel keeps playing.')
    logLine(`Background problem: ${health.message}`)
  }
  // The player has seen this state now, so the next absence starts here.
  void writeAwayMark(game)

  logLine(
    game.defeated === 0
      ? settings.source === 'demo'
        ? 'Demo feed online. Hold the range to charge the knight.'
        : 'Waiting for the first reading from the SokeriExtension bridge.'
      : `Welcome back — level ${game.level}, ${game.defeated} monsters slain.`,
  )

  onStorageChange((key, value) => {
    if (key === KEYS.lastReading) {
      const parsed = parseCgmReading(value)
      if (parsed) liveReading = parsed
      return
    }
    // A second panel or the worker can write the same game; adopting only a
    // newer state keeps two open panels from rewinding each other.
    if (key === KEYS.game) {
      const stored = parseGameState(value, Date.now())
      if (stored && isNewerGame(stored, game)) {
        game = stored
        clock = Math.max(clock, stored.updatedAt)
        updateHud()
      }
    }
  })

  globalThis.setInterval(() => void save(), 5000)
  // The panel is throttled when it is not in front; this keeps time flowing.
  globalThis.setInterval(() => tick(performance.now()), 1000)

  globalThis.addEventListener('pagehide', () => {
    void (async () => {
      await writeGame(game, settings, Date.now())
      await releasePanel()
    })()
  })

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      void (async () => {
        await save()
        await releasePanel()
      })()
      return
    }
    void (async () => {
      await claimPanel()
      await adoptStoredState()
      updateHud()
    })()
  })

  requestAnimationFrame(loop)
}

void boot().catch((error) => {
  console.error('SokeriPet failed to start', error)
  logLine('Something went wrong while starting. Reopen the panel to retry.')
})
