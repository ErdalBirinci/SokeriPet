import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'

/** Stable hex digest for the social-card freshness check. */
export function sha256(data: Uint8Array | string): string {
  return createHash('sha256').update(data).digest('hex')
}

const BINARY = /\.(png|jpe?g|gif|webp|avif|zip)$/i

/**
 * Hashes a file the way both the generator and the check see it: binary files
 * byte for byte, text files with CRLF folded to LF so a Windows checkout and a
 * Linux one agree.
 */
export async function hashFile(path: string): Promise<string> {
  const bytes = await readFile(path)
  if (BINARY.test(path)) return sha256(bytes)
  return sha256(bytes.toString('utf8').replace(/\r\n/g, '\n'))
}
