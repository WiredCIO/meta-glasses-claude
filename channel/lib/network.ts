/**
 * Network helpers: find the LAN address for the phone and detect local requests.
 */

import { networkInterfaces } from 'os'
import { HTTP_DEFAULT_PORT } from './constants.ts'
import {
  CGNAT_100, IPV4, LAN_10, LAN_172, LAN_192, LINK_LOCAL, OVERLAY_IFACE, PORT_SUFFIX, VIRTUAL_IFACE, WIFI_IFACE,
} from './patterns.ts'

export interface LanIp {
  readonly address: string
  readonly iface: string
  readonly rank: number
}

/** Address ranges in descending priority: home network first, VPN last. */
const RANGE_PRIORITY: readonly RegExp[] = [LAN_192, LAN_10, LAN_172, CGNAT_100]
const IPV4_FAMILY = 'IPv4'
/** Gap between two ranges so the Wi-Fi bonus never skips a range. */
const RANK_STEP = 2

function rankAddress(address: string, iface: string): number {
  const rangeIndex = RANGE_PRIORITY.findIndex(r => r.test(address))
  const rangeRank = rangeIndex === -1 ? RANGE_PRIORITY.length : rangeIndex
  // Virtual adapters (WSL, Hyper-V, VMs) go last – the phone never reaches them
  const virtualPenalty = VIRTUAL_IFACE.test(iface) && !OVERLAY_IFACE.test(iface) ? RANGE_PRIORITY.length + 1 : 0
  const wifiBonus = WIFI_IFACE.test(iface) ? -1 : 0
  return (rangeRank + virtualPenalty) * RANK_STEP + wifiBonus
}

/** All IPv4 addresses of this PC, best candidates for the phone first. */
export function listLanIps(): readonly LanIp[] {
  return Object.entries(networkInterfaces())
    .flatMap(([iface, nets]) => (nets ?? []).map(net => ({ iface, net })))
    .filter(({ net }) => net.family === IPV4_FAMILY && !net.internal && !LINK_LOCAL.test(net.address))
    .map(({ iface, net }) => ({ address: net.address, iface, rank: rankAddress(net.address, iface) }))
    .sort((a, b) => a.rank - b.rank)
}

/**
 * VPN address of this PC (100.64.0.0/10), if an overlay VPN is connected. Through it
 * the iPhone can reach the PC on the go too, encrypted and without port forwarding.
 */
export function findOverlayIp(ips: readonly LanIp[] = listLanIps()): string | undefined {
  const byName = ips.find(ip => OVERLAY_IFACE.test(ip.iface) && CGNAT_100.test(ip.address))
  return (byName ?? ips.find(ip => CGNAT_100.test(ip.address)))?.address
}

// ── Source address allowlist ──────────────────────────────────────────────
const IPV4_MAPPED_PREFIX = '::ffff:'
const OVERLAY_CIDR = '100.64.0.0/10'
const LAN_CIDRS: readonly string[] = ['10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16']
const LAN_KEYWORD = 'lan'
const LOOPBACK_CIDR = '127.0.0.0/8'
const IPV4_BITS = 32
const OCTET_SIZE = 256

function ipv4ToNumber(address: string): number | undefined {
  if (!IPV4.test(address)) return undefined
  const octets = address.split('.').map(Number)
  if (octets.some(o => o >= OCTET_SIZE)) return undefined
  return octets.reduce((sum, o) => sum * OCTET_SIZE + o, 0)
}

/** True if the IPv4 address (plain or IPv4-mapped IPv6) lies inside the CIDR block. Bad input is false. */
export function matchesCidr(address: string, cidr: string): boolean {
  const plain = address.toLowerCase().startsWith(IPV4_MAPPED_PREFIX) ? address.slice(IPV4_MAPPED_PREFIX.length) : address
  const [base = '', prefix = '', ...rest] = cidr.split('/')
  const ip = ipv4ToNumber(plain)
  const net = ipv4ToNumber(base)
  const bits = prefix === '' ? Number.NaN : Number(prefix)
  if (ip === undefined || net === undefined || rest.length || !Number.isInteger(bits) || bits < 0 || bits > IPV4_BITS) return false
  const size = 2 ** (IPV4_BITS - bits)
  return Math.floor(ip / size) === Math.floor(net / size)
}

/**
 * Allowed source ranges from RAYBANCLAUDE_ALLOW_FROM. Unset: the VPN range only.
 * Set: replaces the list. `lan` adds the private ranges (alone, it keeps the VPN range too).
 */
export function parseAllowFrom(raw: string | undefined): readonly string[] {
  const entries = (raw ?? '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean)
  if (!entries.length) return [OVERLAY_CIDR]
  if (entries.every(e => e === LAN_KEYWORD)) return [OVERLAY_CIDR, ...LAN_CIDRS]
  return entries.flatMap(e => (e === LAN_KEYWORD ? LAN_CIDRS : [e]))
}

/** Loopback is always allowed, everything else must match the list. */
export function isAllowedSource(address: string, allow: readonly string[]): boolean {
  return address === '::1' || [LOOPBACK_CIDR, ...allow].some(cidr => matchesCidr(address, cidr))
}

/** True if the list lets home network (private range) addresses in. */
export function allowsLan(allow: readonly string[]): boolean {
  return allow.some(cidr => LAN_CIDRS.some(lan => {
    const [base = ''] = cidr.split('/')
    const [lanBase = ''] = lan.split('/')
    return matchesCidr(base, lan) || matchesCidr(lanBase, cidr)
  }))
}

/**
 * Addresses for the pairing link. Without LAN access the VPN address is the only host,
 * so no home network address is stored on the phone. Undefined: nothing reachable.
 */
export function pairingHosts(
  requested: string, overlay: string | undefined, lanAllowed: boolean,
): { readonly host: string; readonly remote?: string } | undefined {
  if (!lanAllowed) return overlay ? { host: overlay } : undefined
  return { host: requested, ...(overlay && overlay !== requested ? { remote: overlay } : {}) }
}

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1'])
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]'])
const IPV6_LOOPBACK = '::1'

function isLocalHostname(hostname: string): boolean {
  return LOCAL_HOSTS.has(hostname === IPV6_LOOPBACK ? '[::1]' : hostname)
}

/**
 * Only genuine requests from this PC: sender IP is loopback, Host header is
 * localhost (protection against DNS rebinding) and any Origin belongs to the dashboard.
 */
export function isLocalRequest(req: Request, remoteIp: string, port: number): boolean {
  if (!LOOPBACK.has(remoteIp)) return false
  const host = (req.headers.get('host') ?? '').toLowerCase().replace(PORT_SUFFIX, '')
  if (!isLocalHostname(host)) return false
  const origin = req.headers.get('origin')
  if (!origin) return true
  if (!URL.canParse(origin)) return false
  const o = new URL(origin)
  return isLocalHostname(o.hostname) && Number(o.port || HTTP_DEFAULT_PORT) === port
}
