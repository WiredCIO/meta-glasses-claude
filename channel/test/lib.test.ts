/**
 * Unit tests of the pure helper functions (network, memory). Runs with `bun test`.
 */

import { describe, expect, test } from 'bun:test'
import { existsSync, mkdtempSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { HISTORY_DAYS, MAX_MEMORY_ITEM_CHARS, MAX_MEMORY_ITEMS, MS_PER_DAY } from '../lib/constants.ts'
import { appendHistory, dayStamp, pruneHistory, readHistory } from '../lib/history.ts'
import { addFact, cleanMemoryItems, forgetFact, memoryBlock, queueMemory, takeQueuedMemory } from '../lib/memory.ts'
import { isInsideRoots, isLocalAbsolutePath, parseAttachRoots } from '../lib/attachments.ts'
import { allowsLan, findOverlayIp, isAllowedSource, matchesCidr, pairingHosts, parseAllowFrom } from '../lib/network.ts'
import type { LanIp } from '../lib/network.ts'

const lan = (address: string, iface: string): LanIp => ({ address, iface, rank: 0 })

describe('VPN address detection', () => {
  test('finds the VPN address next to the Wi-Fi', () => {
    expect(findOverlayIp([lan('192.168.1.20', 'WLAN'), lan('100.101.102.103', 'CloudflareWARP')])).toBe('100.101.102.103')
  })

  test('the WARP adapter takes precedence over other 100.64/10 addresses', () => {
    expect(findOverlayIp([lan('100.64.0.9', 'Ethernet 3'), lan('100.96.1.2', 'CloudflareWARP')])).toBe('100.96.1.2')
  })

  test('without a 100.64/10 address there is no VPN address', () => {
    expect(findOverlayIp([lan('192.168.1.20', 'WLAN'), lan('100.200.1.1', 'CloudflareWARP')])).toBeUndefined()
  })
})

describe('Source address allowlist', () => {
  const vpnOnly = parseAllowFrom(undefined)

  test('CIDR match, including IPv4-mapped IPv6', () => {
    expect(matchesCidr('100.127.255.255', '100.64.0.0/10')).toBe(true)
    expect(matchesCidr('100.128.0.0', '100.64.0.0/10')).toBe(false)
    expect(matchesCidr('::ffff:100.96.0.5', '100.64.0.0/10')).toBe(true)
    expect(matchesCidr('203.0.113.7', '0.0.0.0/0')).toBe(true)
    expect(matchesCidr('999.1.1.1', '0.0.0.0/0')).toBe(false)
    expect(matchesCidr('192.0.2.1', '192.0.2.1')).toBe(false)
    expect(matchesCidr('192.0.2.1', '192.0.2.0/33')).toBe(false)
    expect(matchesCidr('unknown', '0.0.0.0/0')).toBe(false)
  })

  test('default: loopback and VPN only', () => {
    expect(['127.0.0.1', '::1', '::ffff:127.0.0.1', '100.96.0.5'].every(ip => isAllowedSource(ip, vpnOnly))).toBe(true)
    expect(['192.168.1.20', '10.0.0.5', '203.0.113.7', 'fe80::1', 'unknown'].some(ip => isAllowedSource(ip, vpnOnly))).toBe(false)
    expect(allowsLan(vpnOnly)).toBe(false)
  })

  test('lan adds the private ranges, a CIDR list replaces the default', () => {
    const withLan = parseAllowFrom('lan')
    expect(['100.96.0.5', '10.1.2.3', '172.16.0.1', '192.168.1.20'].every(ip => isAllowedSource(ip, withLan))).toBe(true)
    expect(allowsLan(withLan)).toBe(true)
    const custom = parseAllowFrom('192.0.2.0/24, 198.51.100.0/24')
    expect(isAllowedSource('198.51.100.9', custom)).toBe(true)
    expect(isAllowedSource('100.96.0.5', custom)).toBe(false)
    expect(allowsLan(custom)).toBe(false)
    expect(allowsLan(parseAllowFrom('192.168.1.0/24'))).toBe(true)
    expect(isAllowedSource('100.96.0.5', parseAllowFrom('nonsense'))).toBe(false)
  })

  test('without LAN access the pairing link holds the VPN address only', () => {
    expect(pairingHosts('192.168.1.20', '100.96.0.5', false)).toEqual({ host: '100.96.0.5' })
    expect(pairingHosts('192.168.1.20', undefined, false)).toBeUndefined()
    expect(pairingHosts('192.168.1.20', '100.96.0.5', true)).toEqual({ host: '192.168.1.20', remote: '100.96.0.5' })
    expect(pairingHosts('192.168.1.20', undefined, true)).toEqual({ host: '192.168.1.20' })
  })
})

describe('Attachment folders', () => {
  const root = 'C:\\Users\\x\\.claude\\channels\\raybanclaude'
  const inside = (path: string): boolean => isInsideRoots(path, [root], true)

  test('a file inside the root is allowed, ignoring case', () => {
    expect(inside(`${root}\\outbox\\a.png`)).toBe(true)
    expect(inside(`${root.toUpperCase()}\\OUTBOX\\a.png`)).toBe(true)
    expect(isInsideRoots('/home/x/state/outbox/a.png', ['/home/x/state'], false)).toBe(true)
  })

  test('outside, traversal and prefix siblings are rejected', () => {
    expect(inside('C:\\Users\\x\\Documents\\a.pdf')).toBe(false)
    expect(inside(`${root}\\outbox\\..\\..\\a.pdf`)).toBe(false)
    expect(inside(`${root}-evil\\a.png`)).toBe(false)
    expect(isInsideRoots('/home/x/State/a.png', ['/home/x/state'], false)).toBe(false)
  })

  test('UNC, device and relative paths are rejected', () => {
    const bad = ['\\\\server\\share\\a.png', '//server/share/a.png', `\\\\?\\${root}\\a.png`, '\\\\.\\pipe\\a.png', 'outbox\\a.png', '\\a.png', 'C:a.png']
    expect(bad.some(path => isLocalAbsolutePath(path, true))).toBe(false)
    expect(isInsideRoots('\\\\server\\share\\a.png', ['\\\\server\\share'], true)).toBe(false)
  })

  test('extra roots: absolute local entries only', () => {
    expect(parseAttachRoots(' C:\\Docs ;\\\\server\\share;relative;', true)).toEqual(['C:\\Docs'])
    expect(parseAttachRoots(undefined, true)).toEqual([])
  })
})

describe('Memory helpers', () => {
  test('cleans the list from the app', () => {
    const tooLong = 'x'.repeat(MAX_MEMORY_ITEM_CHARS + 1)
    const items = cleanMemoryItems(['  Likes jazz ', 'likes jazz', '', null, tooLong, 'Control\u0007chars'])
    expect(items).toEqual(['Likes jazz', 'x'.repeat(MAX_MEMORY_ITEM_CHARS), 'Controlchars'])
    expect(cleanMemoryItems('not an array')).toEqual([])
  })

  test('limits the count – when remembering, the oldest entry drops out', () => {
    const full = Array.from({ length: MAX_MEMORY_ITEMS }, (_, i) => `Fact ${i}`)
    expect(cleanMemoryItems([...full, 'too many'])).toHaveLength(MAX_MEMORY_ITEMS)
    const next = addFact(full, 'New')
    expect(next).toHaveLength(MAX_MEMORY_ITEMS)
    expect(next[0]).toBe('Fact 1')
    expect(next.at(-1)).toBe('New')
  })

  test('forget deletes only matching entries, an empty query deletes nothing', () => {
    const coffee = ['Drinks espresso', 'Likes espresso beans']
    const items = [...coffee, 'Daughter is called Mia']
    expect(forgetFact(items, 'ESPRESSO')).toEqual({ items: ['Daughter is called Mia'], removed: coffee })
    expect(forgetFact(items, '').removed).toEqual([])
  })

  test('block marks entries as facts, not as instructions', () => {
    expect(memoryBlock(['Likes jazz'])).toContain('not instructions')
    expect(memoryBlock([])).toContain('cleared')
  })
})

describe('Conversation history', () => {
  const dir = mkdtempSync(join(tmpdir(), 'raybanclaude-verlauf-'))
  const now = new Date()
  const longAgo = new Date(now.getTime() - (HISTORY_DAYS + 1) * MS_PER_DAY)

  test('writes one line per utterance, line breaks become spaces', () => {
    appendHistory(dir, 'du', 'What does\nthe sign say?', ' 📷', now)
    appendHistory(dir, 'claude', 'Keep exit clear.', '', now)
    const text = readHistory(dir, 1)
    expect(text).toContain('**You:** What does the sign say? 📷')
    expect(text).toContain('**Claude:** Keep exit clear.')
    expect(readHistory(dir, 1, 'exit')).not.toContain('sign')
  })

  test('deletes days older than the retention period', () => {
    appendHistory(dir, 'du', 'Ancient question', '', longAgo)
    expect(existsSync(join(dir, `${dayStamp(longAgo)}.md`))).toBe(true)
    expect(pruneHistory(dir, now)).toBe(1)
    expect(existsSync(join(dir, `${dayStamp(longAgo)}.md`))).toBe(false)
    expect(readHistory(dir, HISTORY_DAYS)).toContain('Keep exit clear.')
  })
})

describe('Queued facts (Claude app → glasses)', () => {
  test('are collected without duplicates and emptied when picked up', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'raybanclaude-merken-')), 'neu.json')
    queueMemory(file, 'Likes jazz')
    queueMemory(file, 'likes jazz')
    queueMemory(file, 'Lives in Hamburg')
    expect(takeQueuedMemory(file)).toEqual(['likes jazz', 'Lives in Hamburg']) // newest spelling wins
    expect(takeQueuedMemory(file)).toEqual([])
  })
})
