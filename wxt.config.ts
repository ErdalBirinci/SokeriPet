import { defineConfig } from 'wxt'

export default defineConfig({
  manifestVersion: 3,
  manifest: ({ browser }) => ({
    name: 'SokeriPet — live CGM companion RPG',
    description:
      'A pixel-art idle RPG fed by your real-time glucose. Hold the target range, charge the knight, and auto-battle sugar monsters.',
    permissions:
      browser === 'firefox'
        ? ['storage', 'alarms', 'notifications']
        : ['storage', 'sidePanel', 'alarms', 'notifications'],
    icons: {
      16: 'icon/16.png',
      32: 'icon/32.png',
      48: 'icon/48.png',
      128: 'icon/128.png',
    },
    action: { default_title: 'SokeriPet' },
    // Declared broadly only because the player's Nightscout origin is their
    // own; the panel requests that one origin and Chrome prompts for it alone.
    optional_host_permissions: ['http://*/*', 'https://*/*'],
    // Chrome opens the page in its side panel; Firefox has no such API and
    // WXT maps the same entrypoint to `sidebar_action` for it.
    ...(browser === 'firefox'
      ? {
          browser_specific_settings: {
            gecko: {
              id: 'sokeripet@erdalbirinci.github.io',
              strict_min_version: '128.0',
              data_collection_permissions: { required: ['none'] },
            },
          },
          side_panel: undefined,
        }
      : { side_panel: { default_path: 'sidepanel.html' } }),
  }),
})
