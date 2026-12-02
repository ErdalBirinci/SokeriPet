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
  BOSS_TRAIT_LABELS,
  DAILY_GOAL_MS,
  DAY_MS,
  POWER_MAX,
  POWER_PER_MINUTE,
  WEEK_DAYS,
  bossTrait,
  createInitialState,
  dayTir,
  weekRecap,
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
  adoptSyncedProgress,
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
import { hasOrigin, onStorageChange, requestOrigin } from '../../lib/platform'
import { applyI18n, detectLocale, setLocale, t } from '../../lib/i18n'
import {
  nightscoutOrigin,
  normalizeNightscoutUrl,
} from '../../lib/game/nightscout'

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
const foeTrait = el<HTMLElement>('foe-trait')
const weekRecapLabel = el<HTMLElement>('week-recap')
const weekDays = el<HTMLElement>('week-days')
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
const notifyInput = el<HTMLInputElement>('notify')
const syncInput = el<HTMLInputElement>('sync')
const nightscoutUrlInput = el<HTMLInputElement>('nightscout-url')
const nightscoutTokenInput = el<HTMLInputElement>('nightscout-token')
const nightscoutConnect = el<HTMLButtonElement>('nightscout-connect')
const nightscoutStatus = el<HTMLElement>('nightscout-status')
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
let weekKey = ''
let lastSaveAt = 0
let lastSaveKey = ''
let awayTimer: ReturnType<typeof setTimeout> | undefined
/** A still arena for prefers-reduced-motion, decided once per page. */
const calm =
  globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

/* ------------------------------------------------------------------ helpers */

function banner(text: string): void {
  bannerEl.textContent = text
  bannerEl.hidden = false
  globalThis.clearTimeout(bannerTimer)
  bannerTimer = globalThis.setTimeout(() => {
    bannerEl.hidden = true
  }, 3200)
}

function badgeName(id: string): string {
  const key = `badge.${id}`
  const label = t(key)
  return label === key ? (BADGE_LABELS[id] ?? id) : label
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
      ? t('conn.demo', { speed: settings.demoSpeed })
      : game.connection === 'stale'
        ? t('conn.waiting')
        : t('conn.live')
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
      ? t('hint.stale', {
          span: formatSpan(Math.max(0, clock - liveReading.at)),
        })
      : t('hint.staleLive')
  } else if (!game.engaged) {
    hintEl.textContent = t('hint.retreat')
  } else if (game.mode === 'hypo') {
    hintEl.textContent = t('hint.hypo')
  } else if (game.mode === 'hyper') {
    hintEl.textContent = t('hint.hyper')
  } else if (game.zone !== 'in-range') {
    hintEl.textContent = t('hint.out')
  } else {
    hintEl.textContent = t('hint.next', {
      minutes: formatMinutes(minutesToStrike),
    })
  }

  foeName.textContent = game.monster.name
  const hpShare = game.monster.maxHp
    ? (game.monster.hp / game.monster.maxHp) * 100
    : 0
  foeFill.style.width = `${Math.max(0, Math.min(100, hpShare))}%`
  foeState.textContent = game.engaged ? t('foe.fighting') : t('foe.regrouping')
  // The arena is canvas only, so its label carries the fight for screen
  // readers and for anyone who cannot see the sprites.
  arena.setAttribute(
    'aria-label',
    `${t('canvas.label')} · ${t('label.level')} ${game.level} · ${game.monster.name} · ${Math.round(Math.max(0, Math.min(100, hpShare)))}%`,
  )
  const trait = bossTrait(game.floor)
  foeTrait.hidden = !trait
  if (trait) {
    foeTrait.textContent = t(`trait.${trait}`)
    foeTrait.dataset.trait = trait
  }

  statStreak.textContent = formatMinutes(game.streakMinutes)
  statBest.textContent = formatMinutes(game.bestStreakMinutes)
  statSlain.textContent = String(game.defeated)

  const goalShare = Math.min(100, (game.daily.inRangeMs / DAILY_GOAL_MS) * 100)
  goalLabel.textContent = t('goal.progress', {
    done: Math.floor(game.daily.inRangeMs / MINUTE_MS),
    goal: DAILY_GOAL_MS / MINUTE_MS,
  })
  goalFill.style.width = `${goalShare}%`

  const nextBadges = game.badges.join(',')
  if (nextBadges !== badgesKey) {
    badgesKey = nextBadges
    badgesEl.replaceChildren(
      ...game.badges.map((id) => {
        const chip = document.createElement('span')
        chip.className = 'badge'
        chip.textContent = badgeName(id)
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
        bar.title = `${tir}% ${t('stat.tir')}`
        return bar
      }),
    )
  }
  const week = weekRecap(game)
  weekRecapLabel.textContent =
    week.tir === null || !week.best
      ? t('week.empty')
      : t('week.recap', { tir: week.tir, best: dayTir(week.best) ?? 0 })

  const finished = game.week.slice(-(WEEK_DAYS - 1)).map((record) => ({
    day: record.day as number | null,
    tir: dayTir(record),
    done: record.inRangeMs >= DAILY_GOAL_MS,
    today: false,
  }))
  // A new player still sees a seven-day grid, so the calendar never
  // stretches one day across the whole row.
  const empty = Array.from(
    { length: Math.max(0, WEEK_DAYS - 1 - finished.length) },
    () => ({ day: null, tir: null, done: false, today: false }),
  )
  const days = [
    ...empty,
    ...finished,
    {
      day: game.daily.day,
      tir:
        game.daily.observedMs > 0
          ? Math.round((game.daily.inRangeMs / game.daily.observedMs) * 100)
          : null,
      done: game.daily.inRangeMs >= DAILY_GOAL_MS,
      today: true,
    },
  ]
  const nextWeekKey = days
    .map((entry) => `${entry.day}:${entry.tir}:${entry.done}`)
    .join(',')
  if (nextWeekKey !== weekKey) {
    weekKey = nextWeekKey
    weekDays.replaceChildren(
      ...days.map((entry) => {
        const dot = document.createElement('span')
        const empty = entry.day === null
        dot.className = `week-dot${entry.done ? ' met' : ''}${entry.today ? ' today' : ''}${empty ? ' empty' : ''}`
        dot.dataset.tir = String(entry.tir ?? -1)
        const name = empty
          ? ''
          : new Date((entry.day as number) * DAY_MS).toLocaleDateString(
              undefined,
              { weekday: 'narrow' },
            )
        dot.title = empty
          ? t('week.noReading')
          : entry.today
            ? t('week.today', {
                state:
                  entry.tir === null
                    ? t('week.waiting')
                    : `${entry.tir}% ${t('stat.tir')}`,
              })
            : `${t('week.day', {
                day: name,
                tir: entry.tir === null ? t('week.noReading') : entry.tir,
              })}${entry.done ? t('week.goalMet') : ''}`
        dot.textContent = name
        return dot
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
          t('log.damage', {
            kind: t(event.crit ? 'log.critical' : 'log.hit'),
            damage: event.damage,
            name: game.monster.name,
          }),
        )
        break
      case 'miss':
        strikeAt = ts
        addFloater(t('float.miss'), FOE_X, 60, '#ff7aa8', ts)
        break
      case 'slain':
        hitAt = ts
        addFloater(`+${event.xp}`, FOE_X, 44, '#7ce3c0', ts)
        logLine(t('log.slain', { name: event.name, xp: event.xp }))
        break
      case 'spawn':
        logLine(t('log.spawn', { name: event.name }))
        break
      case 'level':
        banner(t('banner.level', { level: event.level, shield: game.maxShield }))
        logLine(t('log.level', { level: event.level }))
        break
      case 'recovery':
        banner(t('banner.recovery', { xp: event.xp }))
        addFloater(`+${event.xp}`, HERO_X, 52, '#7ce3c0', ts)
        logLine(t('log.recovery', { xp: event.xp }))
        break
      case 'mode':
        if (event.mode === 'hyper') {
          banner(t('banner.hyper'))
          logLine(t('log.modeHyper'))
        } else if (event.mode === 'hypo') {
          banner(t('banner.hypo'))
          logLine(t('log.modeHypo'))
        } else {
          logLine(t('log.modeFocus'))
        }
        break
      case 'retreat':
        banner(t('banner.retreat'))
        logLine(t('log.retreat'))
        break
      case 'engage':
        logLine(t('log.engage'))
        break
      case 'goal':
        banner(t('banner.goal', { xp: event.xp }))
        logLine(t('log.goal', { xp: event.xp }))
        break
      case 'badge':
        banner(t('banner.badge', { badge: badgeName(event.id) }))
        logLine(t('log.badge', { badge: badgeName(event.id) }))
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
  renderer.draw({ state: game, now: ts, floaters, strikeAt, hitAt, calm })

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
  notifyInput.checked = settings.notifications
  syncInput.checked = settings.sync
  nightscoutUrlInput.value = settings.nightscoutUrl
  nightscoutTokenInput.value = settings.nightscoutToken
  void refreshNightscoutStatus()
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

/** Says whether the saved site is usable and whether its permission exists. */
async function refreshNightscoutStatus(): Promise<void> {
  const origin = nightscoutOrigin(settings.nightscoutUrl)
  if (!origin) {
    nightscoutStatus.textContent = t('settings.nightscoutIdle')
    return
  }
  const granted = await hasOrigin(origin)
  nightscoutStatus.textContent = t(
    granted ? 'settings.nightscoutGranted' : 'settings.nightscoutDenied',
  )
}

// The permission prompt is only allowed from a real click, so connecting is
// its own button rather than something the save handler does silently.
nightscoutConnect.addEventListener('click', () => {
  void (async () => {
    const url = normalizeNightscoutUrl(nightscoutUrlInput.value)
    const origin = url ? nightscoutOrigin(url) : null
    if (!url || !origin) {
      nightscoutStatus.textContent = t('settings.nightscoutInvalid')
      return
    }
    nightscoutConnect.disabled = true
    const permission = await requestOrigin(origin)
    nightscoutConnect.disabled = false
    if (permission === 'unavailable') {
      nightscoutStatus.textContent = t('settings.nightscoutUnavailable')
      return
    }
    if (permission !== 'granted') {
      nightscoutStatus.textContent = t('settings.nightscoutDenied')
      return
    }
    nightscoutUrlInput.value = url
    // A connected site is a live feed, so the game switches to the bridge.
    applySettings(
      sanitizeSettings({
        ...settings,
        source: 'bridge',
        nightscoutUrl: url,
        nightscoutToken: nightscoutTokenInput.value,
      }),
    )
    fillSettingsForm()
    nightscoutStatus.textContent = t('settings.nightscoutGranted')
  })()
})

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
    formError.textContent = t('settings.error.range')
    formError.hidden = false
    return
  }
  const lowMgdl = toMgdl(low, unit)
  const highMgdl = toMgdl(high, unit)
  if (highMgdl - lowMgdl < 20) {
    formError.textContent = t('settings.error.width')
    formError.hidden = false
    return
  }
  if (lowMgdl < 50 || highMgdl > 300) {
    formError.textContent = t('settings.error.bounds')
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
      notifications: data.get('notify') === 'on',
      sync: data.get('sync') === 'on',
      nightscoutUrl: String(data.get('nightscoutUrl') ?? ''),
      nightscoutToken: String(data.get('nightscoutToken') ?? ''),
    }),
  )
  formError.hidden = true
  fillSettingsForm()
  banner(t('settings.saved'))
})

resetButton.addEventListener('click', () => {
  if (Date.now() - resetArmed > 4000) {
    resetArmed = Date.now()
    resetButton.textContent = t('settings.resetArmed')
    globalThis.setTimeout(() => {
      resetButton.textContent = t('settings.reset')
    }, 4200)
    return
  }
  resetButton.textContent = t('settings.reset')
  resetArmed = 0
  clock = Date.now()
  game = createInitialState(clock)
  liveReading = null
  logList.replaceChildren()
  logLine(t('log.newKnight'))
  void save()
  updateHud()
  banner(t('banner.reset'))
})

/* -------------------------------------------------------------------- boot */

async function boot(): Promise<void> {
  // The browser's own language decides the panel's copy, before anything paints.
  setLocale(detectLocale())
  applyI18n()
  // Claim before reading so the background cannot tick between load and lease.
  await claimPanel()
  settings = await readSettings()
  const mark = await readAwayMark()
  await adoptStoredState()
  // Progress from another profile can only move the game forward, so it is
  // adopted once at boot and written back right away.
  if (settings.sync) {
    const synced = await adoptSyncedProgress(game)
    if (synced !== game) {
      game = synced
      void writeGame(game, settings)
    }
  }

  fillSettingsForm()
  updateHud()
  showAwaySummary(mark)

  const health = await readHealth()
  if (health && Date.now() - health.at < 10 * MINUTE_MS) {
    banner(t('banner.background'))
    logLine(t('log.background', { message: health.message }))
  }
  // The player has seen this state now, so the next absence starts here.
  void writeAwayMark(game)

  logLine(
    game.defeated === 0
      ? t(settings.source === 'demo' ? 'log.startDemo' : 'log.startBridge')
      : t('log.startWelcome', {
          level: game.level,
          defeated: game.defeated,
        }),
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
  logLine(t('log.startError'))
})
