import { defineConfig } from 'wxt'

export default defineConfig({
  manifestVersion: 3,
  manifest: {
    name: 'SokeriPet — live CGM companion RPG',
    description:
      'A pixel-art idle RPG fed by your real-time glucose. Hold the target range, charge the knight, and auto-battle sugar monsters.',
    permissions: ['storage', 'sidePanel', 'alarms'],
    icons: {
      16: 'icon/16.png',
      32: 'icon/32.png',
      48: 'icon/48.png',
      128: 'icon/128.png',
    },
    action: { default_title: 'SokeriPet' },
    side_panel: { default_path: 'sidepanel.html' },
  },
})
