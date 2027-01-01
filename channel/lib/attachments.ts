/**
 * Which files the reply tool may attach. Pure path checks, no filesystem access:
 * the caller resolves symlinks (realpath) between the two checks.
 */

import { posix, win32 } from 'path'
import { UNC_OR_DEVICE_PATH, WIN_DRIVE_PATH } from './patterns.ts'

/** True for an absolute local path. UNC, device and relative paths are refused. */
export function isLocalAbsolutePath(path: string, windows: boolean): boolean {
  if (UNC_OR_DEVICE_PATH.test(path)) return false
  return windows ? WIN_DRIVE_PATH.test(path) : posix.isAbsolute(path)
}

/** True if the path lies inside one of the roots (`..` resolved, case ignored on Windows). */
export function isInsideRoots(path: string, roots: readonly string[], windows: boolean): boolean {
  if (!isLocalAbsolutePath(path, windows)) return false
  const api = windows ? win32 : posix
  const normalize = (p: string): string => (windows ? api.resolve(p).toLowerCase() : api.resolve(p))
  const target = normalize(path)
  return roots.some(root => {
    const base = normalize(root)
    return target.startsWith(base.endsWith(api.sep) ? base : base + api.sep)
  })
}

/** Extra roots from RAYBANCLAUDE_ATTACH_ROOTS (semicolon-separated). Unusable entries are dropped. */
export function parseAttachRoots(raw: string | undefined, windows: boolean): readonly string[] {
  return (raw ?? '').split(';').map(s => s.trim()).filter(s => isLocalAbsolutePath(s, windows))
}
