import './style.css'
import { formatMinutes } from '../../lib/game/away'
import { formatGlucose, modeLabel, trendOf, unitLabel } from '../../lib/game/glucose'
import { readHud, readSettings } from '../../lib/game/store'
import { applyI18n, detectLocale, setLocale, t } from '../../lib/i18n'
import { onStorageChange, openPanel } from '../../lib/platform'

const RANGE_MIN = 40
const RANGE_MAX = 300
const STALE_MS = 3 * 60_000

function el<T extends Element>(id: string): T {
  const node = document.getElementById(id)
  if (!node) throw new Error(`Missing element #${id}`)
  return node as unknown as T
}

const valueEl = el<HTMLElement>('value')
const unitEl = el<HTMLElement>('unit')
const trendEl = el<HTMLElement>('trend')
const modeEl = el<HTMLElement>('mode')
const sourceEl = el<HTMLElement>('source')
const bandEl = el<HTMLElement>('band')
const markerEl = el<HTMLElement>('marker')
const levelEl = el<HTMLElement>('level')
const streakEl = el<HTMLElement>('streak')
const slainEl = el<HTMLElement>('slain')
const tirEl = el<HTMLElement>('tir')
const foeEl = el<HTMLElement>('foe')
const statusEl = el<HTMLElement>('status')
const openButton = el<HTMLButtonElement>('open')

/** Position on the 40–300 mg/dL bar, as a percentage. */
function percent(valueMgdl: number): number {
  const share = ((valueMgdl - RANGE_MIN) / (RANGE_MAX - RANGE_MIN)) * 100
  return Math.max(0, Math.min(100, share))
}

async function render(): Promise<void> {
  const settings = await readSettings()
  const hud = await readHud()

  bandEl.style.left = `${percent(settings.targetLow)}%`
  bandEl.style.width = `${percent(settings.targetHigh) - percent(settings.targetLow)}%`

  if (!hud) {
    valueEl.textContent = '--'
    unitEl.textContent = unitLabel(settings.unit)
    trendEl.textContent = '→'
    modeEl.textContent = t('popup.noData')
    modeEl.className = 'pill'
    sourceEl.textContent = t('popup.new')
    sourceEl.className = 'chip'
    markerEl.hidden = true
    foeEl.textContent = t('popup.idle')
    statusEl.textContent = ''
    return
  }

  const stale = Date.now() - hud.at > STALE_MS
  valueEl.textContent =
    hud.value !== null ? formatGlucose(hud.value, hud.unit) : '--'
  unitEl.textContent = unitLabel(hud.unit)
  trendEl.textContent = trendOf(hud.slope)
  modeEl.textContent = modeLabel(hud.mode)
  modeEl.className = `pill ${hud.mode}`

  sourceEl.textContent = stale
    ? t('popup.paused')
    : hud.source === 'demo'
      ? t('popup.demo')
      : t('popup.live')
  sourceEl.className = stale ? 'chip stale' : hud.source === 'demo' ? 'chip' : 'chip live'

  markerEl.hidden = hud.value === null
  if (hud.value !== null) markerEl.style.left = `${percent(hud.value)}%`

  levelEl.textContent = String(hud.level)
  streakEl.textContent = formatMinutes(hud.streak)
  slainEl.textContent = String(hud.defeated)
  tirEl.textContent = `${hud.tir}%`
  foeEl.textContent = t('popup.foe', {
    floor: hud.floor,
    monster: hud.monster,
    hp: hud.monsterHp,
  })
  statusEl.textContent = stale
    ? t('popup.stale')
    : t('popup.target', {
        low: formatGlucose(settings.targetLow, hud.unit),
        high: formatGlucose(settings.targetHigh, hud.unit),
        unit: unitLabel(hud.unit),
      })
}

openButton.addEventListener('click', () => {
  void (async () => {
    openButton.disabled = true
    const result = await openPanel()
    if (result === 'panel') {
      statusEl.textContent = t('popup.opening')
      window.close()
    } else if (result === 'tab') {
      statusEl.textContent = t('popup.openedTab')
    } else {
      statusEl.textContent = t('popup.noPanel')
    }
    openButton.disabled = false
  })()
})

onStorageChange(() => {
  void render()
})

setLocale(detectLocale())
applyI18n()

void render().catch(() => {
  statusEl.textContent = t('popup.loadError')
})
