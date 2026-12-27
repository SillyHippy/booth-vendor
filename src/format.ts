// Pure formatting helpers — no runtime deps, safe on Bun and Workers

import type { Item, SellerPayment } from './types'

export function centsToDollars(cents: number): string {
  return (cents / 100).toFixed(2)
}

function isDateOnlyTimestamp(ms: number): boolean {
  const d = new Date(ms)
  return (
    (d.getUTCHours() === 0 && d.getUTCMinutes() === 0 && d.getUTCSeconds() === 0 && d.getUTCMilliseconds() === 0) ||
    (d.getUTCHours() === 18 && d.getUTCMinutes() === 0 && d.getUTCSeconds() === 0 && d.getUTCMilliseconds() === 0)
  )
}

function chicagoDateKey(ms: number): string {
  return new Date(ms).toLocaleDateString('en-CA', { timeZone: 'America/Chicago' })
}

function chicagoTime(ms: number): string {
  return new Date(ms).toLocaleTimeString('en-US', {
    timeZone: 'America/Chicago',
    hour: 'numeric',
    minute: '2-digit',
  })
}

/** Date from sold_at. Time from sold_at when it's a real clock, else same-day updated_at (register pull / notify). */
export function formatSoldBadge(soldAt?: number | null, pulledAt?: number | null): string {
  if (!soldAt) return 'Sold'
  try {
    const d = new Date(soldAt)
    if (isNaN(d.getTime())) return 'Sold'

    const dateStr = d.toLocaleDateString('en-US', {
      timeZone: 'America/Chicago',
      month: 'numeric',
      day: 'numeric',
      year: '2-digit',
    })

    if (!isDateOnlyTimestamp(soldAt)) {
      return `Sold ${dateStr} · ${chicagoTime(soldAt)}`
    }

    if (
      pulledAt &&
      !isNaN(new Date(pulledAt).getTime()) &&
      !isDateOnlyTimestamp(pulledAt) &&
      chicagoDateKey(pulledAt) === chicagoDateKey(soldAt)
    ) {
      return `Sold ${dateStr} · ${chicagoTime(pulledAt)}`
    }

    return `Sold ${dateStr}`
  } catch {
    return 'Sold'
  }
}

export function formatMoney(cents: number): string {
  if (cents < 0) {
    return `-$${(Math.abs(cents) / 100).toFixed(2)}`
  }
  return `$${(cents / 100).toFixed(2)}`
}

export function dollarsToCents(input: string | number): number {
  if (typeof input === 'number') return Math.round(input * 100)
  const cleaned = String(input).replace(/[^0-9.]/g, '')
  if (!cleaned) return 0
  return Math.round(parseFloat(cleaned) * 100)
}

// ---------- Search helpers (shared Bun + Worker) ----------

/** Trim + collapse whitespace so trailing/leading spaces don't break matches. */
export function normalizeSearchQuery(q: string | null | undefined): string {
  return String(q || '').trim().replace(/\s+/g, ' ')
}

/** Split a query into AND-tokens for wildcard matching (order-independent). */
export function searchTokens(q: string | null | undefined): string[] {
  const n = normalizeSearchQuery(q)
  if (!n) return []
  return n.split(' ').filter(Boolean)
}

/** Only allow relative list URLs back to stock or the public gallery. */
export function safeBackHref(raw: string | null | undefined, fallback: string): string {
  const s = String(raw || '').trim()
  if (!s) return fallback
  if (!s.startsWith('/') || s.startsWith('//') || s.includes('://')) return fallback
  if (s === '/' || s.startsWith('/?') || s.startsWith('/admin/stock') || s.startsWith('/admin/pnl')) return s
  return fallback
}
export function monthLabel(monthKey: string): string {
  if (!monthKey) return 'All-time'
  const [y, m] = monthKey.split('-').map(Number)
  const d = new Date(y, m - 1, 1)
  return d.toLocaleString('en-US', { month: 'long', year: 'numeric' })
}

export function lastMonths(n = 24): string[] {
  const out: string[] = []
  const now = new Date()
  for (let i = 0; i < n; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
    out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`)
  }
  return out
}


export function imagePublicUrl(key?:string|null){return key ? '/images/'+encodeURIComponent(key) : null}
export function mallFee(price:number,pct:number){return Math.round(price * pct / 100)}
