/**
 * Real-browser E2E for SokeriPet, driven over CDP.
 *
 *   bun run build && bun run e2e
 *
 * Needs Chrome for Testing (or any Chromium that honours --load-extension):
 * the script looks for it in the usual places, or takes CHROME_PATH. It checks
 * that the extension loads, that the worker owns the loop while no panel is
 * open, that a fresh panel lease gates the worker, that the worker takes back
 * over once that lease expires, that the 30 s alarm is registered, and that the
 * popup's open button reaches the side panel API.
 */
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { simulatedValue } from '../lib/game/simulator'
import { findChrome } from './chrome'

const repo = join(import.meta.dir, '..')
const PORT = Number(process.env.E2E_PORT ?? 9334)

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

class Cdp {
  private ws: WebSocket
  private nextId = 0
  private pending = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>()

  private constructor(ws: WebSocket) {
    this.ws = ws
    ws.onmessage = (event) => {
      const message = JSON.parse(String(event.data))
      if (typeof message.id !== 'number') return
      const entry = this.pending.get(message.id)
      if (!entry) return
      this.pending.delete(message.id)
      if (message.error) entry.reject(new Error(String(message.error.message)))
      else entry.resolve(message.result)
    }
  }

  static async connect(url: string): Promise<Cdp> {
    const ws = new WebSocket(url)
    await new Promise<void>((resolve, reject) => {
      ws.onopen = () => resolve()
      ws.onerror = () => reject(new Error(`cannot open ${url}`))
    })
    return new Cdp(ws)
  }

  send(method: string, params: Record<string, unknown> = {}): Promise<any> {
    const id = ++this.nextId
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new Error(`${method} timed out`))
      }, 15_000)
      this.pending.set(id, {
        resolve: (value) => {
          clearTimeout(timer)
          resolve(value)
        },
        reject: (error) => {
          clearTimeout(timer)
          reject(error)
        },
      })
      this.ws.send(JSON.stringify({ id, method, params }))
    })
  }

  async eval<T = unknown>(expression: string): Promise<T> {
    const result = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    })
    if (result.exceptionDetails) {
      throw new Error(
        result.exceptionDetails.exception?.description ??
          result.exceptionDetails.text ??
          'evaluate failed',
      )
    }
    return result.result.value as T
  }

  close(): void {
    try {
      this.ws.close()
    } catch {
      // already gone
    }
  }
}

async function http(path: string, method = 'GET'): Promise<any> {
  const response = await fetch(`http://127.0.0.1:${PORT}${path}`, { method })
  const text = await response.text()
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}

async function waitFor(
  check: () => Promise<boolean>,
  label: string,
  timeoutMs: number,
): Promise<void> {
  const started = Date.now()
  while (Date.now() - started < timeoutMs) {
    try {
      if (await check()) return
    } catch {
      // keep polling
    }
    await sleep(400)
  }
  throw new Error(`timed out waiting for ${label}`)
}

const chromePath = await findChrome()
if (!chromePath) {
  console.error('No Chrome found. Set CHROME_PATH to a Chrome for Testing binary.')
  process.exit(1)
}
// CI runs in a container-ish sandbox where the default sandbox is unavailable.
const sandboxFlags = process.env.CI ? ['--no-sandbox', '--disable-dev-shm-usage'] : []

const extension = process.env.EXTENSION ?? join(repo, '.output/chrome-mv3')
if (!(await Bun.file(join(extension, 'manifest.json')).exists())) {
  console.error(`No built extension at ${extension}. Run \`bun run build\` first.`)
  process.exit(1)
}

const profile = await mkdtemp(join(tmpdir(), 'sokeri-e2e-'))
const chrome = Bun.spawn(
  [
    chromePath,
    '--headless=new',
    '--disable-gpu',
    ...sandboxFlags,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    `--user-data-dir=${join(profile, 'profile')}`,
    `--disable-extensions-except=${extension}`,
    `--load-extension=${extension}`,
    `--remote-debugging-port=${PORT}`,
    'about:blank',
  ],
  { stdout: 'ignore', stderr: 'ignore' },
)

const findings: Record<string, any> = {}
const checks: { name: string; pass: boolean; detail?: string }[] = []
const check = (name: string, pass: boolean, detail?: string) => {
  checks.push({ name, pass, detail })
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`)
}

let page: Cdp | null = null

try {
  await waitFor(async () => Boolean((await http('/json/version'))?.Browser), 'CDP', 30_000)
  findings.browser = (await http('/json/version')).Browser
  check('Chrome is up', true, findings.browser)

  // A cold profile on a busy disk can take a while to start the extension's
  // service worker, so this waits for the target instead of assuming a delay.
  await waitFor(async () => {
    const targets = (await http('/json/list')) as any[]
    return targets.some((t) => String(t.url).startsWith('chrome-extension://'))
  }, 'extension targets', 60_000)

  const extensionIds = [
    ...new Set(
      ((await http('/json/list')) as any[])
        .filter((t) => String(t.url).startsWith('chrome-extension://'))
        .map((t) => new URL(t.url).host as string),
    ),
  ]

  let extensionId = ''
  for (const candidate of extensionIds) {
    const target = await http(
      `/json/new?${encodeURIComponent(`chrome-extension://${candidate}/popup.html`)}`,
      'PUT',
    )
    const client = await Cdp.connect(target.webSocketDebuggerUrl)
    await waitFor(
      async () =>
        (await client
          .eval<string>('document.readyState')
          .catch(() => '')) === 'complete',
      'popup load',
      20_000,
    )
    const info = await client
      .eval<{ id?: string; name?: string; version?: string; error?: string }>(
        '(() => { try { return { id: chrome.runtime.id, name: chrome.runtime.getManifest().name, version: chrome.runtime.getManifest().version } } catch (error) { return { error: String(error) } } })()',
      )
      .catch((error) => ({ id: undefined, error: String(error.message) }))
    if (info.id === candidate) {
      extensionId = candidate
      page = client
      findings.manifest = info
      break
    }
    client.close()
    await http(`/json/close/${target.id}`)
  }
  if (!page) throw new Error('SokeriPet extension page not found')
  findings.extensionId = extensionId
  check('Extension loads unpacked', true, `${findings.manifest.name} v${findings.manifest.version}`)

  const storage = (key: string): Promise<any> =>
    page!.eval(
      `(async () => (await chrome.storage.local.get(${JSON.stringify(key)}))[${JSON.stringify(key)}])()`,
    )

  /**
   * Fires the tick alarm and waits for the worker to write.
   *
   * A fired alarm can land a little late on a loaded machine, so the wait is a
   * poll with a bounded deadline and the alarm is re-fired if the first one did
   * not land. The assertion itself never changes: the stored game must move.
   */
  const fireTick = async () => {
    await page!.eval(
      '(async () => { await chrome.alarms.clear("sokeripet:tick"); chrome.alarms.create("sokeripet:tick", { when: Date.now() + 300 }) })()',
    )
  }

  const tickLanded = async (baseline: number): Promise<boolean> => {
    for (let attempt = 0; attempt < 3; attempt++) {
      await fireTick()
      const landed = await waitFor(
        async () =>
          Number((await storage('sokeri.game'))?.updatedAt ?? 0) > baseline,
        'worker tick',
        8_000,
      )
        .then(() => true)
        .catch(() => false)
      if (landed) return true
    }
    return false
  }

  // 1. The periodic tick alarm is registered.
  findings.alarm = await page.eval(
    '(async () => (await chrome.alarms.getAll()).map((a) => ({ name: a.name, period: a.periodInMinutes })))()',
  )
  const tickAlarm = (findings.alarm as any[]).find((a) => a.name === 'sokeripet:tick')
  check('Tick alarm registered', tickAlarm?.period === 0.5, `period ${tickAlarm?.period} min`)

  // 2. With no panel, a firing alarm moves the game forward.
  // The demo curve is a pure function of the wall clock, so the epoch decides
  // whether the sample sits inside the target band and in-range credit accrues.
  // Pick a seed whose curve is in band right now: the check is about the worker
  // crediting a tick, not about where the simulated day happens to be.
  const inBandSeed = (at: number): number => {
    for (let seed = 1; seed < 4096; seed++) {
      const value = simulatedValue(seed, at)
      const later = simulatedValue(seed, at + 20_000)
      if (value > 95 && value < 150 && later > 90 && later < 160) return seed
    }
    throw new Error('no demo seed puts the sample inside the target band')
  }
  const seed = inBandSeed(Date.now())
  await page.eval(
    `(async () => { const key = "sokeri.settings"; const current = (await chrome.storage.local.get(key))[key]; await chrome.storage.local.set({ [key]: { ...current, demoSeed: ${seed} } }) })()`,
  )
  findings.inBandSeed = seed
  await sleep(1_500)
  await page.eval('(async () => chrome.storage.local.set({ "sokeri.panel": { at: 0 } }))()')
  const before = await storage('sokeri.game')
  const beforeAt = Number(before?.updatedAt ?? 0)
  findings.tickLanded = await tickLanded(beforeAt)
  const afterTick = await storage('sokeri.game')
  findings.workerTick = { before, after: afterTick }
  const advanced =
    Number(afterTick?.updatedAt ?? 0) > beforeAt &&
    Number(afterTick?.totals?.inRangeMs ?? 0) > Number(before?.totals?.inRangeMs ?? 0)
  check(
    'Worker advances the game with no panel',
    advanced,
    `updatedAt ${before?.updatedAt} -> ${afterTick?.updatedAt}`,
  )
  findings.health = await storage('sokeri.health')
  check('No worker error recorded', !findings.health, findings.health ? String(findings.health.message) : '')

  // 3. A fresh lease gates the worker.
  await page.eval('(async () => chrome.storage.local.set({ "sokeri.panel": { at: Date.now() } }))()')
  const leasedBefore = await storage('sokeri.game')
  await fireTick()
  await sleep(5_000)
  const leasedAfter = await storage('sokeri.game')
  findings.leaseGate = { before: leasedBefore?.updatedAt, after: leasedAfter?.updatedAt }
  check(
    'Fresh lease keeps the worker out',
    Number(leasedAfter?.updatedAt ?? 0) === Number(leasedBefore?.updatedAt ?? 0),
    `updatedAt stayed ${leasedAfter?.updatedAt}`,
  )

  // 4. The real panel claims the lease and writes the game itself.
  await page.eval('(async () => chrome.storage.local.set({ "sokeri.panel": { at: 0 } }))()')
  const panelTarget = await http(
    `/json/new?${encodeURIComponent(`chrome-extension://${extensionId}/sidepanel.html`)}`,
    'PUT',
  )
  const panel = await Cdp.connect(panelTarget.webSocketDebuggerUrl)
  await waitFor(
    async () => (await panel.eval<string>('document.readyState')) === 'complete',
    'panel load',
    20_000,
  )
  await waitFor(
    async () =>
      Number((await storage('sokeri.game'))?.updatedAt ?? 0) >
      Number(afterTick?.updatedAt ?? 0),
    'panel tick',
    25_000,
  )
  const lease = await storage('sokeri.panel')
  const panelState = await storage('sokeri.game')
  findings.panelLease = { lease, updatedAt: panelState?.updatedAt }
  check(
    'Panel claims a fresh lease',
    typeof lease?.at === 'number' && Date.now() - lease.at < 20_000,
    `age ${typeof lease?.at === 'number' ? Date.now() - lease.at : '?'} ms`,
  )
  check(
    'Panel drives the clock',
    Number(panelState?.updatedAt ?? 0) > Number(afterTick?.updatedAt ?? 0),
    `updatedAt ${panelState?.updatedAt}`,
  )

  // 5. After the panel goes away the worker takes over once the lease expires.
  await http(`/json/close/${panelTarget.id}`)
  panel.close()
  await waitFor(async () => {
    const targets = (await http('/json/list')) as any[]
    return !targets.some((t) => t.id === panelTarget.id)
  }, 'panel close', 15_000).catch(() => {
    // A panel that is slow to close still loses its lease; expiry covers it.
  })
  const leaseAtClose = await storage('sokeri.panel')
  findings.leaseAtClose = leaseAtClose
  findings.leaseReleasedOnClose = Number(leaseAtClose?.at ?? -1) === 0
  const expiryStarted = Date.now()
  let leaseAgeWhenWorkerCanTick: number | null = null
  while (Date.now() - expiryStarted < 26_000) {
    const current = await storage('sokeri.panel')
    const wall = await page.eval<number>('Date.now()')
    const age =
      typeof current?.at === 'number' ? wall - current.at : Number.POSITIVE_INFINITY
    if (age >= 20_000) {
      leaseAgeWhenWorkerCanTick = age
      break
    }
    await sleep(1_000)
  }
  findings.leaseAgeWhenWorkerCanTick = leaseAgeWhenWorkerCanTick
  const releasedBefore = await storage('sokeri.game')
  findings.workerResumed = await tickLanded(
    Number(releasedBefore?.updatedAt ?? 0),
  )
  const releasedAfter = await storage('sokeri.game')
  findings.workerResumed =
    findings.workerResumed &&
    Number(releasedAfter?.updatedAt ?? 0) > Number(releasedBefore?.updatedAt ?? 0)
  check(
    'Worker takes over after the lease expires',
    findings.workerResumed,
    `lease ${findings.leaseReleasedOnClose ? 'released' : 'expired'} at ${leaseAgeWhenWorkerCanTick} ms`,
  )

  // 6. Side panel API wiring and the popup's open button.
  findings.sidePanel = await page.eval(
    '(async () => { const out = { hasApi: typeof chrome.sidePanel === "object", hasOpen: typeof chrome.sidePanel?.open === "function" }; try { out.options = await chrome.sidePanel.getOptions({}) } catch (error) { out.optionsError = String(error) } return out })()',
  )
  check(
    'Side panel is configured',
    findings.sidePanel.hasApi && findings.sidePanel.hasOpen && findings.sidePanel.options?.enabled === true,
    `path ${findings.sidePanel.options?.path}`,
  )

  await page.send('Page.bringToFront')
  await page.eval('document.getElementById("open").scrollIntoView({ block: "center" })')
  const box = await page.eval<{ x: number; y: number }>(
    '(() => { const r = document.getElementById("open").getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } })()',
  )
  for (const type of ['mousePressed', 'mouseReleased']) {
    await page.send('Input.dispatchMouseEvent', {
      type,
      x: box.x,
      y: box.y,
      button: 'left',
      clickCount: 1,
    })
  }
  // Poll for the outcome rather than sleeping a fixed time: the popup has to
  // close and a second side-panel target has to appear.
  let targetsAfterClick: any[] = []
  await waitFor(
    async () => {
      targetsAfterClick = (await http('/json/list')) as any[]
      return (
        targetsAfterClick.some(
          (t) => String(t.url).includes('sidepanel.html') && t.id !== panelTarget.id,
        ) &&
        !targetsAfterClick.some((t) => String(t.url).endsWith('/popup.html'))
      )
    },
    'popup opens the side panel',
    20_000,
  ).catch(() => {
    // Leave the findings empty so the check below still reports the failure.
  })
  findings.popupStillOpen = targetsAfterClick.some((t) =>
    String(t.url).endsWith('/popup.html'),
  )
  const openedPanel = targetsAfterClick.find(
    (t) => String(t.url).includes('sidepanel.html') && t.id !== panelTarget.id,
  )
  findings.openedPanel = openedPanel ? { type: openedPanel.type } : null
  if (openedPanel) {
    const opened = await Cdp.connect(openedPanel.webSocketDebuggerUrl)
    findings.openedPanel.readyState = await waitFor(
      async () =>
        (await opened
          .eval<string>('document.readyState')
          .catch(() => '')) === 'complete',
      'opened panel load',
      20_000,
    )
      .then(() => 'complete')
      .catch(() => 'incomplete')
    findings.openedPanel.lease = await opened
      .eval('(async () => (await chrome.storage.local.get("sokeri.panel"))["sokeri.panel"])()')
      .catch((error) => `unavailable: ${error.message}`)
    opened.close()
  }
  check(
    'Popup button opens the side panel',
    findings.openedPanel?.readyState === 'complete' && findings.popupStillOpen === false,
    `panel ${findings.openedPanel?.type ?? 'missing'}, popup closed ${findings.popupStillOpen === false}`,
  )
} catch (error) {
  check('E2E run completed', false, String(error))
  console.error(error)
} finally {
  page?.close()
  chrome.kill()
  await sleep(1_500)
  await rm(profile, { recursive: true, force: true }).catch(() => {})
}

console.log(`\n${JSON.stringify(findings, null, 2)}`)
const failed = checks.filter((entry) => !entry.pass)
console.log(`\n${checks.length - failed.length}/${checks.length} checks passed`)
if (failed.length > 0) process.exitCode = 1
