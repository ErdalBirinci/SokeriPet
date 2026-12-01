/**
 * Locates a Chromium binary for the headless helpers (`bun run og`,
 * `bun run e2e`). `CHROME_PATH` wins, so CI can point at its downloaded
 * Chrome for Testing.
 */
export function chromeCandidates(): string[] {
  return [
    process.env.CHROME_PATH,
    process.env.LOCALAPPDATA &&
      `${process.env.LOCALAPPDATA}/Google/Chrome/Application/chrome.exe`,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files/Google/Chrome for Testing/chrome.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter((path): path is string => Boolean(path))
}

export async function findChrome(): Promise<string | null> {
  for (const candidate of chromeCandidates()) {
    if (await Bun.file(candidate).exists()) return candidate
  }
  return null
}
