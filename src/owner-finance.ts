import { PDFDocument, StandardFonts, rgb, type PDFFont } from 'pdf-lib'
/**
 * Single-owner booth finance report.
 *
 * Self-contained: structural item/expense/settings types (compatible with the
 * app's Item / BoothExpense / BoothSettings shapes) and all math local to this
 * module. Everything is tracked in cents; percentages may be decimal
 * (e.g. 12.5) and rent dollars may be decimal (e.g. 39.5).
 *
 * Semantics:
 * - `report` receives the sold items for the selected month and the expense
 *   rows already filtered to it — no internal month filtering.
 * - Mall fee is commissionPercent (0 when unset) of each booth's gross,
 *   rounded to the cent.
 * - Rent is charged once per month (not per item) from `startMonth`
 *   (YYYY-MM) onward; an unset or malformed startMonth never charges rent.
 * - `rentDeducted` controls whether rent comes out of the mall check (true)
 *   or is paid separately (false); profit always carries the rent.
 * - Mileage/hours are reference-only totals of what was actually logged on
 *   expense rows — no assumed trips or per-mile rates.
 */

export interface FinanceItem {
  id: string
  name: string
  booth_id: string | null
  price_cents: number
  cost_cents: number | null
}

export interface FinanceExpense {
  id: string
  description: string
  amount_cents: number
  hours: number
  person: string
  miles: number
  spent_on: string
}

export interface FinanceBooth {
  id: string
  name: string
  monthlyRentDollars?: number
  commissionPercent?: number
}

export interface FinanceSettings {
  siteName?: string
  /** YYYY-MM when rent becomes effective; unset/invalid = no rent. */
  startMonth?: string
  /** true = mall subtracts rent from the check; false = paid separately. */
  rentDeducted?: boolean
  booths?: FinanceBooth[]
}

export interface BoothLine {
  boothId: string
  boothName: string
  itemCount: number
  grossCents: number
  costCents: number
  mallFeeCents: number
  rentCents: number
}

export interface FinanceResult {
  month: string
  siteName: string
  startMonth: string
  rentDeducted: boolean
  itemsSold: number
  grossCents: number
  costCents: number
  mallFeeCents: number
  rentCents: number
  expensesCents: number
  miles: number
  hours: number
  mallCheckCents: number
  profitCents: number
  byBooth: BoothLine[]
}

const UNASSIGNED_ID = '__unassigned__'
const UNASSIGNED_NAME = 'Unassigned'

const isMonth = (s: string | undefined): s is string =>
  typeof s === 'string' && /^\d{4}-\d{2}$/.test(s)

const num = (v: unknown): number => {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}

const feeRate = (pct: unknown): number => {
  const n = Number(pct)
  return Number.isFinite(n) && n > 0 ? n : 0
}

export function report(
  items: readonly FinanceItem[],
  expenses: readonly FinanceExpense[],
  settings: FinanceSettings,
  month: string,
): FinanceResult {
  const booths = Array.isArray(settings.booths) ? settings.booths : []
  const rentDeducted = settings.rentDeducted !== false
  const siteName = (settings.siteName || '').trim() || 'Booth'
  const startMonth = isMonth(settings.startMonth) ? settings.startMonth : ''
  const rentEffective = isMonth(month) && startMonth !== '' && month >= startMonth

  const lines = new Map<string, BoothLine>()
  const lineFor = (id: string, name: string): BoothLine => {
    let l = lines.get(id)
    if (!l) {
      l = { boothId: id, boothName: name, itemCount: 0, grossCents: 0, costCents: 0, mallFeeCents: 0, rentCents: 0 }
      lines.set(id, l)
    }
    return l
  }
  for (const b of booths) lineFor(b.id, (b.name || '').trim() || b.id)

  let grossCents = 0
  let costCents = 0
  let itemsSold = 0
  for (const it of items) {
    const price = num(it?.price_cents)
    const cost = num(it?.cost_cents)
    grossCents += price
    costCents += cost
    itemsSold += 1
    const conf = booths.find((b) => b.id === it?.booth_id)
    const l = conf
      ? lineFor(conf.id, (conf.name || '').trim() || conf.id)
      : lineFor(UNASSIGNED_ID, UNASSIGNED_NAME)
    l.itemCount += 1
    l.mallFeeCents += Math.round(price * feeRate(conf?.commissionPercent) / 100)
    l.grossCents += price
    l.costCents += cost
  }

  let mallFeeCents = 0
  let rentCents = 0
  for (const b of booths) {
    const l = lineFor(b.id, (b.name || '').trim() || b.id)
    mallFeeCents += l.mallFeeCents
    const dollars = num(b.monthlyRentDollars)
    l.rentCents = dollars > 0 && rentEffective ? Math.round(dollars * 100) : 0
    rentCents += l.rentCents
  }

  let expensesCents = 0
  let miles = 0
  let hours = 0
  for (const ex of expenses) {
    expensesCents += num(ex?.amount_cents)
    miles += num(ex?.miles)
    hours += num(ex?.hours)
  }

  const mallCheckCents = grossCents - mallFeeCents - (rentDeducted ? rentCents : 0)
  const profitCents = grossCents - costCents - mallFeeCents - rentCents - expensesCents

  return {
    month,
    siteName,
    startMonth,
    rentDeducted,
    itemsSold,
    grossCents,
    costCents,
    mallFeeCents,
    rentCents,
    expensesCents,
    miles,
    hours,
    mallCheckCents,
    profitCents,
    byBooth: [...lines.values()].filter(
      (l) => l.itemCount > 0 || l.mallFeeCents !== 0 || l.rentCents !== 0,
    ),
  }
}

/* ---------- formatting ---------- */

/** Cents -> "$1,234.56" / "-$12.34". */
export function fmtMoney(cents: number): string {
  const n = num(cents) / 100
  const sign = n < 0 ? '-' : ''
  return `${sign}$${Math.abs(n).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
}

const escapeHtml = (s: string): string =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

const csvCell = (s: string): string => {
  const v = String(s)
  return /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v
}

/* ---------- HTML fragment ---------- */

export function reportHtml(r: FinanceResult): string {
  const rows: Array<[string, string]> = [
    ['Items sold', String(r.itemsSold)],
    ['Gross sales', fmtMoney(r.grossCents)],
    ['Cost of goods', fmtMoney(r.costCents)],
    ['Mall fees', fmtMoney(r.mallFeeCents)],
    ['Booth rent', fmtMoney(r.rentCents)],
    ['Expenses', fmtMoney(r.expensesCents)],
    ['Logged mileage & hours', `${r.miles} mi · ${r.hours} h`],
    ['Mall check', fmtMoney(r.mallCheckCents)],
    ['Profit', fmtMoney(r.profitCents)],
  ]
  const boothRows = r.byBooth
    .map(
      (b) =>
        `      <tr><td>${escapeHtml(b.boothName)}</td><td>${b.itemCount}</td><td>${fmtMoney(b.grossCents)}</td><td>${fmtMoney(b.costCents)}</td><td>${fmtMoney(b.mallFeeCents)}</td><td>${fmtMoney(b.rentCents)}</td></tr>`,
    )
    .join('\n')
  const summaryRows = rows
    .map(
      ([label, value]) =>
        `      <tr${label === 'Mall check' || label === 'Profit' ? ' class="finance-total"' : ''}><th scope="row">${label}</th><td>${value}</td></tr>`,
    )
    .join('\n')
  return [
    '<section class="finance-report">',
    `  <h2>${escapeHtml(r.siteName)} &mdash; ${escapeHtml(r.month)}</h2>`,
    '  <table class="finance-summary">',
    '    <tbody>',
    summaryRows,
    '    </tbody>',
    '  </table>',
    '  <h3>By booth</h3>',
    '  <table class="finance-booths">',
    '    <thead><tr><th>Booth</th><th>Items</th><th>Gross</th><th>Cost</th><th>Mall fee</th><th>Rent</th></tr></thead>',
    '    <tbody>',
    boothRows || '      <tr><td colspan="6">No booth activity</td></tr>',
    '    </tbody>',
    '  </table>',
    '</section>',
  ]
    .filter((l) => l !== '')
    .join('\n')
}

/* ---------- CSV ---------- */

export function reportCsv(r: FinanceResult): string {
  const lines: string[] = ['Section,Label,Value']
  const add = (section: string, label: string, value: string) =>
    lines.push(`${csvCell(section)},${csvCell(label)},${csvCell(value)}`)
  add('Summary', 'Month', r.month)
  add('Summary', 'Site', r.siteName)
  add('Summary', 'Items sold', String(r.itemsSold))
  add('Summary', 'Gross', fmtMoney(r.grossCents))
  add('Summary', 'Cost of goods', fmtMoney(r.costCents))
  add('Summary', 'Mall fees', fmtMoney(r.mallFeeCents))
  add('Summary', 'Booth rent', fmtMoney(r.rentCents))
  add('Summary', 'Expenses', fmtMoney(r.expensesCents))
  add('Summary', 'Logged miles', String(r.miles))
  add('Summary', 'Logged hours', String(r.hours))
  add('Summary', 'Mall check', fmtMoney(r.mallCheckCents))
  add('Summary', 'Profit', fmtMoney(r.profitCents))
  for (const b of r.byBooth) {
    add(
      'Booth',
      b.boothName,
      `Gross ${fmtMoney(b.grossCents)}; fee ${fmtMoney(b.mallFeeCents)}; rent ${fmtMoney(b.rentCents)}; ${b.itemCount} items`,
    )
  }
  return lines.join('\n') + '\n'
}

/* ---------- PDF ---------- */

/** Keep only Latin-1 text (pdf-lib standard fonts are WinAnsi-encoded). */
const sanitizePdfText = (s: string): string =>
  String(s)
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u00B7/g, '·')
    .replace(/[^\u0000-\u00FF]/g, '?')

const PAGE_W = 612
const PAGE_H = 792
const MARGIN = 48
const LINE_GAP = 5

export async function reportPdf(r: FinanceResult): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  doc.setTitle(`${r.siteName} ${r.month}`)
  doc.setProducer('owner-finance')
  const regular = await doc.embedFont(StandardFonts.Helvetica)
  const bold = await doc.embedFont(StandardFonts.HelveticaBold)

  let page = doc.addPage([PAGE_W, PAGE_H])
  let y = PAGE_H - MARGIN

  const draw = (text: string, size: number, font: PDFFont, x: number) => {
    if (y - size < MARGIN) {
      page = doc.addPage([PAGE_W, PAGE_H])
      y = PAGE_H - MARGIN
    }
    page.drawText(sanitizePdfText(text), { x, y, size, font, color: rgb(0.12, 0.12, 0.12) })
    y -= size + LINE_GAP
  }

  draw(`${r.siteName} - ${r.month}`, 18, bold, MARGIN)
  y -= 8

  const row = (label: string, value: string, strong = false) => {
    const size = 11
    const font = strong ? bold : regular
    if (y - size < MARGIN) {
      page = doc.addPage([PAGE_W, PAGE_H])
      y = PAGE_H - MARGIN
    }
    const width = PAGE_W - MARGIN * 2
    page.drawText(sanitizePdfText(label), { x: MARGIN, y, size, font: regular, color: rgb(0.25, 0.25, 0.25) })
    page.drawText(sanitizePdfText(value), { x: MARGIN + width - (value.length * size * 0.52), y, size, font, color: rgb(0.12, 0.12, 0.12) })
    y -= size + LINE_GAP
  }

  row('Items sold', String(r.itemsSold))
  row('Gross sales', fmtMoney(r.grossCents))
  row('Cost of goods', fmtMoney(r.costCents))
  row('Mall fees', fmtMoney(r.mallFeeCents))
  row('Booth rent', fmtMoney(r.rentCents))
  row('Expenses', fmtMoney(r.expensesCents))
  row('Logged mileage & hours', `${r.miles} mi · ${r.hours} h`)
  y -= 6
  row('Mall check', fmtMoney(r.mallCheckCents), true)
  row('Profit', fmtMoney(r.profitCents), true)

  y -= 10
  draw('By booth', 13, bold, MARGIN)
  for (const b of r.byBooth) {
    row(
      `${b.boothName} (${b.itemCount} items)`,
      `gross ${fmtMoney(b.grossCents)} · fee ${fmtMoney(b.mallFeeCents)} · rent ${fmtMoney(b.rentCents)}`,
    )
  }

  return doc.save()
}