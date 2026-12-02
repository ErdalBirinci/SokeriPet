import { browser } from 'wxt/browser'

type ExtApi = typeof browser

const PREFIX = 'sokeripet:'

function api(): ExtApi | null {
  try {
    const candidate = browser as ExtApi | undefined
    if (!candidate) return null
    const runtime = (candidate as unknown as { runtime?: { id?: string } }).runtime
    return runtime && runtime.id ? candidate : null
  } catch {
    return null
  }
}

/** Storage works in the extension and falls back to localStorage in a tab. */
export async function get(key: string): Promise<unknown> {
  const ext = api()
  if (!ext) {
    try {
      const raw = globalThis.localStorage?.getItem(PREFIX + key)
      return raw ? JSON.parse(raw) : undefined
    } catch {
      return undefined
    }
  }
  try {
    return (await ext.storage.local.get(key))[key]
  } catch {
    return undefined
  }
}

export async function set(values: Record<string, unknown>): Promise<void> {
  const ext = api()
  if (!ext) {
    try {
      for (const [key, value] of Object.entries(values)) {
        globalThis.localStorage?.setItem(PREFIX + key, JSON.stringify(value))
      }
    } catch {
      // Storage may be unavailable (private mode); the game still runs.
    }
    return
  }
  try {
    await ext.storage.local.set(values)
  } catch {
    // Ignore quota or permission errors rather than interrupting play.
  }
}

/**
 * The synced area, used only for progress: readings never leave the device.
 * Profiles with sync turned off simply get `undefined` / `false`.
 */
export async function getSync(key: string): Promise<unknown> {
  const ext = api()
  const sync = (ext as unknown as {
    storage?: { sync?: { get(key: string): Promise<Record<string, unknown>> } }
  })?.storage?.sync
  if (!sync) return undefined
  try {
    return (await sync.get(key))[key]
  } catch {
    return undefined
  }
}

export async function setSync(
  values: Record<string, unknown>,
): Promise<boolean> {
  const ext = api()
  const sync = (ext as unknown as {
    storage?: { sync?: { set(values: Record<string, unknown>): Promise<void> } }
  })?.storage?.sync
  if (!sync) return false
  try {
    await sync.set(values)
    return true
  } catch {
    // Over quota or sync turned off: local progress stays authoritative.
    return false
  }
}

/** Whether the player already granted the Nightscout origin permission. */
export async function hasOrigin(origin: string): Promise<boolean> {
  const ext = api()
  const permissions = (ext as unknown as {
    permissions?: { contains?: (value: { origins: string[] }) => Promise<boolean> }
  })?.permissions
  if (!permissions?.contains) return false
  try {
    return await permissions.contains({ origins: [origin] })
  } catch {
    return false
  }
}

/**
 * Asks for the single origin the player typed. Chrome only prompts from a
 * user gesture, so the panel calls this from a click and nowhere else.
 */
export async function requestOrigin(
  origin: string,
): Promise<'granted' | 'denied' | 'unavailable'> {
  const ext = api()
  const permissions = (ext as unknown as {
    permissions?: { request?: (value: { origins: string[] }) => Promise<boolean> }
  })?.permissions
  if (!permissions?.request) return 'unavailable'
  try {
    return (await permissions.request({ origins: [origin] }))
      ? 'granted'
      : 'denied'
  } catch {
    return 'denied'
  }
}

export type StorageListener = (key: string, value: unknown) => void

export function onStorageChange(listener: StorageListener): () => void {
  const ext = api()
  if (!ext) return () => {}
  const handler = (
    changes: Record<string, { newValue?: unknown }>,
    area: string,
  ) => {
    if (area !== 'local') return
    for (const [key, change] of Object.entries(changes)) {
      listener(key, change.newValue)
    }
  }
  ext.storage.onChanged.addListener(handler)
  return () => ext.storage.onChanged.removeListener(handler)
}


export async function openPanel(): Promise<'panel' | 'tab' | 'none'> {
  const ext = api()
  if (!ext) return 'none'
  const sidePanel = (ext as unknown as {
    sidePanel?: { open(options: { windowId?: number }): Promise<void> }
  }).sidePanel
  if (sidePanel?.open) {
    try {
      const win = await ext.windows.getCurrent()
      if (typeof win.id === 'number') {
        await sidePanel.open({ windowId: win.id })
        return 'panel'
      }
    } catch {
      // Fall through to opening the panel as a tab.
    }
  }
  // Firefox has no `sidePanel`; its sidebar opens the same page.
  const sidebar = (
    ext as unknown as { sidebarAction?: { open?: () => Promise<void> } }
  ).sidebarAction
  if (sidebar?.open) {
    try {
      await sidebar.open()
      return 'panel'
    } catch {
      // Fall through to opening the panel as a tab.
    }
  }
  try {
    await ext.tabs.create({ url: ext.runtime.getURL('/sidepanel.html') })
    return 'tab'
  } catch {
    return 'none'
  }
}


