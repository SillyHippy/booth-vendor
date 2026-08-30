import type { Counts, Item } from './types'
import { config } from './config'
import { esc } from './ui'

export function isDateOnlyTimestamp(ts: number): boolean {
  const d = new Date(ts)
  return (
    d.getUTCHours() === 0 &&
    d.getUTCMinutes() === 0 &&
    d.getUTCSeconds() === 0 &&
    d.getUTCMilliseconds() === 0
  )
}

function chicagoDateParts(ts: number): { month: number; day: number; year: number } {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Chicago',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
  })
  const parts = fmt.formatToParts(new Date(ts))
  let month = 0, day = 0, year = 0
  for (const p of parts) {
    if (p.type === 'month') month = Number(p.value)
    if (p.type === 'day') day = Number(p.value)
    if (p.type === 'year') year = Number(p.value)
  }
  return { month, day, year }
}

function chicagoDateKey(ts: number): string {
  const { month, day, year } = chicagoDateParts(ts)
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

function chicagoTime(ts: number): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Chicago',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(new Date(ts))
}

export function formatSoldBadge(soldAt: number | null | undefined, pulledAt?: number | null | undefined): string {
  if (!soldAt) return 'Sold'
  try {
    const { month, day } = chicagoDateParts(soldAt)
    const dateStr = `${month}/${day}`
    if (isDateOnlyTimestamp(soldAt)) {
      return `Sold ${dateStr}`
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

export function imagePublicUrl(key: string | null | undefined): string | null {
  if (!key) return null
  return `/images/${encodeURIComponent(key)}?v=5`
}

export function normalizeSearchQuery(q: string | null | undefined): string {
  return String(q || '').trim().replace(/\s+/g, ' ')
}

export function searchTokens(q: string | null | undefined): string[] {
  const norm = normalizeSearchQuery(q).toLowerCase()
  if (!norm) return []
  return norm.split(' ').filter(Boolean)
}

export function safeBackHref(raw: string | null | undefined, fallback = '/admin/stock'): string {
  if (!raw) return fallback
  if (!raw.startsWith('/admin')) return fallback
  if (raw.includes('//')) return fallback
  return raw
}

export function lastMonths(count = 24): string[] {
  const out: string[] = []
  const now = new Date()
  for (let i = 0; i < count; i++) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1))
    const y = d.getUTCFullYear()
    const m = String(d.getUTCMonth() + 1).padStart(2, '0')
    out.push(`${y}-${m}`)
  }
  return out
}

export function monthLabel(key: string): string {
  if (!key) return 'All-time'
  const [y, m] = key.split('-').map(Number)
  if (!y || !m) return key
  const d = new Date(Date.UTC(y, m - 1, 1))
  return d.toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })
}

export interface PayoutRow {
  seller: string
  count: number
  gross: number // cents
  commission: number // cents (store fee)
  mallFee: number // cents (store fee)
  net: number // cents (gross - commission)
  unpaidCents: number // cents (currently unpaid)
  paidCents: number // cents (settled)
  cost: number // cents
  profit: number // cents
  overheadShare?: number // cents
}

export function buildPayoutRows(
  items: Item[],
  commissionPercent = config.commissionPercent,
  sellerFilter = '',
  overheadTotalCents = 0,
  totalGrossCents = 0,
  splitMode: 'half' | 'prorated' | 'none' = 'none',
): PayoutRow[] {
  const bySeller: Record<string, { count: number; gross: number; cost: number; paidCents: number; unpaidCents: number }> = {}

  for (const it of items) {
    const k = it.seller || 'Default'
    if (sellerFilter && k !== sellerFilter) continue

    if (!bySeller[k]) {
      bySeller[k] = { count: 0, gross: 0, cost: 0, paidCents: 0, unpaidCents: 0 }
    }
    bySeller[k].count++
    bySeller[k].gross += it.price_cents
    bySeller[k].cost += it.cost_cents || 0

    const fee = Math.round((it.price_cents * commissionPercent) / 100)
    const netItem = it.price_cents - fee

    if (it.paid_at) {
      bySeller[k].paidCents += netItem
    } else {
      bySeller[k].unpaidCents += netItem
    }
  }

  const rows: PayoutRow[] = []
  for (const [k, v] of Object.entries(bySeller)) {
    const mallFee = Math.round((v.gross * commissionPercent) / 100)
    const net = Math.max(0, v.gross - mallFee)
    const cost = v.cost
    const profit = Math.max(0, net - cost)

    let overheadShare = 0
    if (overheadTotalCents > 0) {
      if (splitMode === 'prorated' && totalGrossCents > 0) {
        overheadShare = Math.round((v.gross / totalGrossCents) * overheadTotalCents)
      }
    }

    const row: PayoutRow = {
      seller: k,
      count: v.count,
      gross: v.gross,
      commission: mallFee,
      mallFee,
      net,
      unpaidCents: v.unpaidCents,
      paidCents: v.paidCents,
      cost,
      profit,
      overheadShare,
    }
    rows.push(row)
  }

  rows.sort((a, b) => a.seller.localeCompare(b.seller))
  return rows
}

export function payoutTotals(rows: PayoutRow[]): PayoutRow {
  return rows.reduce(
    (t, r) => ({
      seller: 'TOTAL',
      count: t.count + r.count,
      gross: t.gross + r.gross,
      commission: t.commission + r.commission,
      mallFee: t.mallFee + r.mallFee,
      net: t.net + r.net,
      unpaidCents: t.unpaidCents + r.unpaidCents,
      paidCents: t.paidCents + r.paidCents,
      cost: t.cost + r.cost,
      profit: t.profit + r.profit,
      overheadShare: (t.overheadShare || 0) + (r.overheadShare || 0),
    }),
    { seller: 'TOTAL', count: 0, gross: 0, commission: 0, mallFee: 0, net: 0, unpaidCents: 0, paidCents: 0, cost: 0, profit: 0, overheadShare: 0 } as PayoutRow,
  )
}

export function formatPayoutCsv(rows: PayoutRow[], totals: PayoutRow): string {
  const lines = [
    'Seller,Items,Gross,Store Fee,Net Payout,Item Cost,Net Profit,Paid,Unpaid',
    ...rows.map((r) => `${esc(r.seller)},${r.count},${(r.gross / 100).toFixed(2)},${(r.mallFee / 100).toFixed(2)},${(r.net / 100).toFixed(2)},${(r.cost / 100).toFixed(2)},${(r.profit / 100).toFixed(2)},${(r.paidCents / 100).toFixed(2)},${(r.unpaidCents / 100).toFixed(2)}`),
    `${esc(totals.seller)},${totals.count},${(totals.gross / 100).toFixed(2)},${(totals.mallFee / 100).toFixed(2)},${(totals.net / 100).toFixed(2)},${(totals.cost / 100).toFixed(2)},${(totals.profit / 100).toFixed(2)},${(totals.paidCents / 100).toFixed(2)},${(totals.unpaidCents / 100).toFixed(2)}`,
  ]
  return lines.join('\n')
}

export type MileageRateMode = 'fair' | 'gas' | 'irs' | 'none'
export type OverheadSplitMode = 'half' | 'prorated' | 'none'

export interface PnlOptions {
  monthKey?: string
  boothRentDollars?: number
  milesPerWeek?: number
  mileageMode?: MileageRateMode
  splitMode?: OverheadSplitMode
  commissionPercent?: number
}

export interface PnlSummary {
  period: string
  itemCount: number
  totalGrossCents: number
  totalCommissionCents: number
  totalNetRevenueCents: number
  totalItemCostCents: number
  boothRentCents: number
  milesPerWeek: number
  monthlyMiles: number
  mileageMode: MileageRateMode
  mileageRateCents: number
  vehicleCostCents: number
  actualGasCostCents: number
  splitMode: OverheadSplitMode
  totalOverheadCents: number
  sellerRows: PayoutRow[]
  totalUnpaidConsignorCents: number
  totalPaidConsignorCents: number
  realPocketProfitCents: number
  irsGrossRevenueCents: number
  irsTotalDeductionsCents: number
  irsMileageDeductionCents: number
  irsTaxableProfitCents: number
  estimatedSeTaxCents: number
  taxShieldSavingsCents: number
}

export function computePnl(items: Item[], opts: PnlOptions = {}): PnlSummary {
  const commissionPercent = opts.commissionPercent ?? config.commissionPercent
  const boothRentCents = (opts.boothRentDollars ?? 68) * 100
  const milesPerWeek = opts.milesPerWeek ?? 64
  const monthlyMiles = Math.round(milesPerWeek * 4.333)
  const mileageMode: MileageRateMode = opts.mileageMode || 'fair'
  const splitMode: OverheadSplitMode = opts.splitMode || 'none'

  let mileageRateCents = 36
  if (mileageMode === 'irs') mileageRateCents = 76
  else if (mileageMode === 'gas') mileageRateCents = 10.81
  else if (mileageMode === 'none') mileageRateCents = 0

  const vehicleCostCents = Math.round((monthlyMiles * mileageRateCents) / 1)
  const actualGasCostCents = Math.round((monthlyMiles * 10.81) / 1)
  const totalOverheadCents = boothRentCents + vehicleCostCents

  let totalGrossCents = 0
  let totalItemCostCents = 0
  for (const it of items) {
    totalGrossCents += it.price_cents
    totalItemCostCents += (it.cost_cents || 0)
  }

  const totalCommissionCents = Math.round((totalGrossCents * commissionPercent) / 100)
  const totalNetRevenueCents = totalGrossCents - totalCommissionCents
  const sellerRows = buildPayoutRows(items, commissionPercent, '', totalOverheadCents, totalGrossCents, splitMode)

  let totalUnpaidConsignorCents = 0
  let totalPaidConsignorCents = 0
  for (const row of sellerRows) {
    totalUnpaidConsignorCents += row.unpaidCents
    totalPaidConsignorCents += row.paidCents
  }

  const realPocketProfitCents = totalNetRevenueCents - totalItemCostCents - boothRentCents - vehicleCostCents

  const irsGrossRevenueCents = totalGrossCents
  const irsMileageDeductionCents = Math.round((monthlyMiles * 76) / 1)
  const irsTotalDeductionsCents = totalCommissionCents + totalItemCostCents + boothRentCents + irsMileageDeductionCents
  const irsTaxableProfitCents = Math.max(0, irsGrossRevenueCents - irsTotalDeductionsCents)
  const estimatedSeTaxCents = Math.round(irsTaxableProfitCents * 0.9235 * 0.153)
  const taxShieldSavingsCents = Math.max(0, Math.round((irsMileageDeductionCents - actualGasCostCents) * 0.153))

  return {
    period: monthLabel(opts.monthKey || ''),
    itemCount: items.length,
    totalGrossCents,
    totalCommissionCents,
    totalNetRevenueCents,
    totalItemCostCents,
    boothRentCents,
    milesPerWeek,
    monthlyMiles,
    mileageMode,
    mileageRateCents,
    vehicleCostCents,
    actualGasCostCents,
    splitMode,
    totalOverheadCents,
    sellerRows,
    totalUnpaidConsignorCents,
    totalPaidConsignorCents,
    realPocketProfitCents,
    irsGrossRevenueCents,
    irsTotalDeductionsCents,
    irsMileageDeductionCents,
    irsTaxableProfitCents,
    estimatedSeTaxCents,
    taxShieldSavingsCents,
  }
}

export function formatPnlCsv(pnl: PnlSummary): string {
  const lines = [
    `Month/Period,${esc(pnl.period)}`,
    `Total Items Sold,${pnl.itemCount}`,
    `Total Gross Sales,$${(pnl.totalGrossCents / 100).toFixed(2)}`,
    `Store Commission,$${(pnl.totalCommissionCents / 100).toFixed(2)}`,
    `Net Store Revenue,$${(pnl.totalNetRevenueCents / 100).toFixed(2)}`,
    `Inventory Item Cost,$${(pnl.totalItemCostCents / 100).toFixed(2)}`,
    `Booth Rent,$${(pnl.boothRentCents / 100).toFixed(2)}`,
    `Vehicle Expenses,$${(pnl.vehicleCostCents / 100).toFixed(2)}`,
    `Net Pocket Profit,$${(pnl.realPocketProfitCents / 100).toFixed(2)}`,
    `IRS Gross 1099-K,$${(pnl.irsGrossRevenueCents / 100).toFixed(2)}`,
    `IRS Standard Mileage (76c/mi),$${(pnl.irsMileageDeductionCents / 100).toFixed(2)}`,
    `IRS Schedule C Taxable Profit,$${(pnl.irsTaxableProfitCents / 100).toFixed(2)}`,
    `Estimated Self-Employment Tax,$${(pnl.estimatedSeTaxCents / 100).toFixed(2)}`,
  ]
  return lines.join('\n')
}

export interface ConsignorSlip {
  seller: string
  period: string
  itemCount: number
  grossCents: number
  mallFeeCents: number
  netPayoutCents: number
  unpaidCents: number
  paidCents: number
  unpaidItems: Item[]
  paidItems: Item[]
  items: Item[]
  commissionPercent: number
}

export function buildConsignorSlip(seller: string, items: Item[], monthKey = '', commissionPercent = config.commissionPercent): ConsignorSlip {
  const sellerItems = items.filter((it) => (it.seller || 'Default') === seller)
  let grossCents = 0
  let mallFeeCents = 0
  let unpaidCents = 0
  let paidCents = 0
  const unpaidItems: Item[] = []
  const paidItems: Item[] = []

  for (const it of sellerItems) {
    grossCents += it.price_cents
    const mall = Math.round((it.price_cents * commissionPercent) / 100)
    mallFeeCents += mall
    const net = it.price_cents - mall

    if (it.paid_at) {
      paidCents += net
      paidItems.push(it)
    } else {
      unpaidCents += net
      unpaidItems.push(it)
    }
  }

  const netPayoutCents = grossCents - mallFeeCents
  return {
    seller,
    period: monthLabel(monthKey),
    itemCount: sellerItems.length,
    grossCents,
    mallFeeCents,
    netPayoutCents,
    unpaidCents,
    paidCents,
    unpaidItems,
    paidItems,
    items: sellerItems,
    commissionPercent,
  }
}

export function formatConsignorSlipText(slip: ConsignorSlip): string {
  const lines = [
    `========================================`,
    `CONSIGNOR PAYOUT SLIP: ${slip.seller}`,
    `Period: ${slip.period}`,
    `========================================`,
    `Total Items Sold: ${slip.itemCount}`,
    `Gross Sales:      ${formatMoney(slip.grossCents)}`,
    `Store Commission: -${formatMoney(slip.mallFeeCents)}`,
    `----------------------------------------`,
    `NET PAYOUT:       ${formatMoney(slip.netPayoutCents)}`,
    `Currently Owed:   ${formatMoney(slip.unpaidCents)}`,
    `Already Paid:     ${formatMoney(slip.paidCents)}`,
    `========================================`,
    `ITEMIZED SALES:`,
    ...slip.items.map((it) => {
      const mall = Math.round((it.price_cents * slip.commissionPercent) / 100)
      const net = it.price_cents - mall
      const status = it.paid_at ? '[PAID]' : '[UNPAID]'
      return `- SKU #${it.sku || '—'} ${it.name} | Gross: ${formatMoney(it.price_cents)} -> Net: ${formatMoney(net)} ${status}`
    }),
    `========================================`,
  ]
  return lines.join('\n')
}
