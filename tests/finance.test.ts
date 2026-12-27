import { describe, expect, test } from 'bun:test'
import {
  report,
  reportCsv,
  reportHtml,
  reportPdf,
  type FinanceExpense,
  type FinanceItem,
  type FinanceSettings,
} from '../src/owner-finance'

let seq = 0
const nid = () => `t${++seq}`

const item = (over: Partial<FinanceItem> = {}): FinanceItem => ({
  id: nid(),
  name: over.name ?? 'Widget',
  booth_id: over.booth_id !== undefined ? over.booth_id : 'b1',
  price_cents: over.price_cents ?? 1000,
  cost_cents: over.cost_cents !== undefined ? over.cost_cents : 0,
})

const expense = (over: Partial<FinanceExpense> = {}): FinanceExpense => ({
  id: nid(),
  description: over.description ?? 'Supplies',
  amount_cents: over.amount_cents ?? 0,
  hours: over.hours ?? 0,
  person: over.person ?? 'Owner',
  miles: over.miles ?? 0,
  spent_on: over.spent_on ?? '2026-03-02',
})

const settings = (over: Partial<FinanceSettings> = {}): FinanceSettings => ({
  siteName: over.siteName ?? 'Test Site',
  startMonth: over.startMonth,
  rentDeducted: over.rentDeducted ?? true,
  booths: over.booths ?? [{ id: 'b1', name: 'Booth One' }],
})

describe('report', () => {
  test('computes gross, cost, fee, rent, expenses, miles, hours, mall check and profit for one booth', () => {
    const s = settings({
      startMonth: '2026-01',
      rentDeducted: true,
      booths: [{ id: 'b1', name: 'Booth One', monthlyRentDollars: 40, commissionPercent: 12.5 }],
    })
    const items = [
      item({ price_cents: 2000, cost_cents: 800 }),
      item({ price_cents: 1500, cost_cents: null }),
    ]
    const expenses = [
      expense({ amount_cents: 500, miles: 64, hours: 2 }),
      expense({ amount_cents: 250, hours: 0.5 }),
    ]
    const r = report(items, expenses, s, '2026-03')
    expect(r.month).toBe('2026-03')
    expect(r.siteName).toBe('Test Site')
    expect(r.itemsSold).toBe(2)
    expect(r.grossCents).toBe(3500)
    expect(r.costCents).toBe(800)
    expect(r.mallFeeCents).toBe(438) // round(3500 * 0.125) = 437.5 -> 438
    expect(r.rentCents).toBe(4000) // $40 once, not per item
    expect(r.expensesCents).toBe(750)
    expect(r.miles).toBe(64)
    expect(r.hours).toBe(2.5)
    expect(r.mallCheckCents).toBe(3500 - 438 - 4000) // -938
    expect(r.profitCents).toBe(3500 - 800 - 438 - 4000 - 750) // -2488
    expect(r.byBooth).toEqual([
      {
        boothId: 'b1',
        boothName: 'Booth One',
        itemCount: 2,
        grossCents: 3500,
        costCents: 800,
        mallFeeCents: 438,
        rentCents: 4000,
      },
    ])
  })
  test('rent applies only from startMonth onward', () => {
    const s = settings({
      startMonth: '2026-04',
      booths: [{ id: 'b1', name: 'Booth One', monthlyRentDollars: 40, commissionPercent: 10 }],
    })
    const r = report([item({ price_cents: 1000 })], [], s, '2026-03')
    expect(r.rentCents).toBe(0)
    expect(r.mallCheckCents).toBe(900)
    expect(r.profitCents).toBe(900)
  })

  test('unset or malformed startMonth never charges rent', () => {
    const booth = { id: 'b1', name: 'Booth One', monthlyRentDollars: 40, commissionPercent: 10 }
    const noStart = report([item({ price_cents: 1000 })], [], settings({ startMonth: undefined, booths: [booth] }), '2026-03')
    expect(noStart.rentCents).toBe(0)
    expect(noStart.mallCheckCents).toBe(900)
    const badStart = report([item({ price_cents: 1000 })], [], settings({ startMonth: 'April', booths: [booth] }), '2026-03')
    expect(badStart.rentCents).toBe(0)
  })

  test('missing commission and rent default to zero', () => {
    const r = report([item({ price_cents: 1000, cost_cents: 300 })], [], settings(), '2026-03')
    expect(r.mallFeeCents).toBe(0)
    expect(r.rentCents).toBe(0)
    expect(r.mallCheckCents).toBe(1000)
    expect(r.profitCents).toBe(700)
  })

  test('items from an unknown booth_id fall into an unassigned bucket with no fee', () => {
    const s = settings({ booths: [{ id: 'b1', name: 'Booth One', commissionPercent: 10 }] })
    const r = report([item({ booth_id: 'ghost', price_cents: 500 })], [], s, '2026-03')
    expect(r.itemsSold).toBe(1)
    expect(r.grossCents).toBe(500)
    expect(r.mallFeeCents).toBe(0)
    const ghost = r.byBooth.find((b) => b.boothId === '__unassigned__')
    expect(ghost?.itemCount).toBe(1)
    expect(ghost?.grossCents).toBe(500)
    expect(ghost?.mallFeeCents).toBe(0)
  })

  test('items with null booth_id are unassigned', () => {
    const r = report([item({ booth_id: null, price_cents: 500 })], [], settings(), '2026-03')
    expect(r.byBooth[0]?.boothId).toBe('__unassigned__')
    expect(r.byBooth[0]?.itemCount).toBe(1)
  })

  test('empty month yields clean zeros, no NaN', () => {
    const r = report([], [], settings({ startMonth: '2026-01', booths: [{ id: 'b1', name: 'Booth One', monthlyRentDollars: 40 }] }), '2026-03')
    expect(r.itemsSold).toBe(0)
    expect(r.grossCents).toBe(0)
    expect(r.costCents).toBe(0)
    expect(r.mallFeeCents).toBe(0)
    expect(r.rentCents).toBe(4000)
    expect(r.expensesCents).toBe(0)
    expect(r.miles).toBe(0)
    expect(r.hours).toBe(0)
    expect(r.mallCheckCents).toBe(-4000)
    expect(r.profitCents).toBe(-4000)
    expect(Number.isNaN(r.mallCheckCents)).toBe(false)
  })

  test('truly empty settings and inputs stay finite', () => {
    const r = report([], [], {}, '2026-03')
    expect(r.siteName).toBe('Booth')
    expect(r.rentDeducted).toBe(true)
    expect(r.profitCents).toBe(0)
    expect(r.byBooth).toEqual([])
  })

  test('loss month: expenses exceed gross', () => {
    const s = settings({ booths: [{ id: 'b1', name: 'Booth One', commissionPercent: 10 }] })
    const r = report([item({ price_cents: 1000, cost_cents: 400 })], [expense({ amount_cents: 1500 })], s, '2026-03')
    expect(r.mallFeeCents).toBe(100)
    expect(r.profitCents).toBe(1000 - 400 - 100 - 1500)
    expect(r.profitCents).toBeLessThan(0)
  })

  test('decimal rent dollars convert to cents', () => {
    const s = settings({ startMonth: '2026-01', booths: [{ id: 'b1', name: 'Booth One', monthlyRentDollars: 39.5 }] })
    const r = report([], [], s, '2026-03')
    expect(r.rentCents).toBe(3950)
  })

  test('multiple booths compute fees separately and sum', () => {
    const s = settings({
      booths: [
        { id: 'b1', name: 'One', commissionPercent: 10 },
        { id: 'b2', name: 'Two', commissionPercent: 20 },
      ],
    })
    const r = report(
      [item({ booth_id: 'b1', price_cents: 1000 }), item({ booth_id: 'b2', price_cents: 2000 })],
      [],
      s,
      '2026-03',
    )
    expect(r.mallFeeCents).toBe(500)
    const one = r.byBooth.find((b) => b.boothId === 'b1')
    const two = r.byBooth.find((b) => b.boothId === 'b2')
    expect(one?.mallFeeCents).toBe(100)
    expect(two?.mallFeeCents).toBe(400)
  })

  test('rentDeducted=false keeps rent out of the mall check but in profit', () => {
    const s = settings({
      rentDeducted: false,
      startMonth: '2026-01',
      booths: [{ id: 'b1', name: 'Booth One', monthlyRentDollars: 40, commissionPercent: 10 }],
    })
    const r = report([item({ price_cents: 1000, cost_cents: 200 })], [expense({ amount_cents: 100 })], s, '2026-03')
    expect(r.rentDeducted).toBe(false)
    expect(r.mallCheckCents).toBe(900)
    expect(r.profitCents).toBe(1000 - 200 - 100 - 4000 - 100)
  })
})

describe('reportHtml', () => {
  const build = () => {
    const s = settings({
      siteName: 'My Antiques',
      startMonth: '2026-01',
      rentDeducted: true,
      booths: [{ id: 'b1', name: 'Corner Stall', monthlyRentDollars: 40, commissionPercent: 12.5 }],
    })
    return report(
      [item({ price_cents: 2000, cost_cents: 800 }), item({ price_cents: 1500, cost_cents: null })],
      [expense({ amount_cents: 500, miles: 64, hours: 2 }), expense({ amount_cents: 250, hours: 0.5 })],
      s,
      '2026-03',
    )
  }

  test('is an HTML fragment: no document shell', () => {
    const html = reportHtml(build())
    expect(html).not.toContain('<html')
    expect(html).not.toContain('<body')
    expect(html.trim().startsWith('<')).toBe(true)
  })

  test('carries site name, month and every headline number', () => {
    const html = reportHtml(build())
    expect(html).toContain('My Antiques')
    expect(html).toContain('2026-03')
    expect(html).toContain('$35.00')   // gross
    expect(html).toContain('$8.00')    // cost
    expect(html).toContain('$4.38')    // fee
    expect(html).toContain('$40.00')   // rent
    expect(html).toContain('$7.50')    // expenses
    expect(html).toContain('64 mi')
    expect(html).toContain('-$9.38')   // mall check
    expect(html).toContain('-$24.88')  // profit
  })

  test('renders a per-booth table row', () => {
    const html = reportHtml(build())
    expect(html).toContain('Corner Stall')
    expect(html).toContain('<table')
  })

  test('escapes site names and booth names', () => {
    const s = settings({ siteName: 'A & B <Shop>', booths: [{ id: 'b1', name: '<X>' }] })
    const r = report([item()], [], s, '2026-03')
    const html = reportHtml(r)
    expect(html).toContain('A &amp; B &lt;Shop&gt;')
    expect(html).not.toContain('<X>')
  })
})

describe('reportCsv', () => {
  const build = () => {
    const s = settings({
      siteName: 'My Antiques',
      startMonth: '2026-01',
      rentDeducted: true,
      booths: [{ id: 'b1', name: 'Corner Stall', monthlyRentDollars: 40, commissionPercent: 12.5 }],
    })
    return report(
      [item({ price_cents: 2000, cost_cents: 800 }), item({ price_cents: 1500, cost_cents: null })],
      [expense({ amount_cents: 500, miles: 64, hours: 2 }), expense({ amount_cents: 250, hours: 0.5 })],
      s,
      '2026-03',
    )
  }

  test('has a header row and summary lines with money values', () => {
    const csv = reportCsv(build())
    const lines = csv.trim().split('\n')
    expect(lines[0]).toBe('Section,Label,Value')
    expect(csv).toContain('Summary,Month,2026-03')
    expect(csv).toContain('Summary,Site,My Antiques')
    expect(csv).toContain('Summary,Items sold,2')
    expect(csv).toContain('Summary,Gross,$35.00')
    expect(csv).toContain('Summary,Cost of goods,$8.00')
    expect(csv).toContain('Summary,Mall fees,$4.38')
    expect(csv).toContain('Summary,Booth rent,$40.00')
    expect(csv).toContain('Summary,Expenses,$7.50')
    expect(csv).toContain('Summary,Mall check,-$9.38')
    expect(csv).toContain('Summary,Profit,-$24.88')
    expect(csv).toContain('Summary,Logged miles,64')
    expect(csv).toContain('Summary,Logged hours,2.5')
  })

  test('includes one line per active booth', () => {
    const csv = reportCsv(build())
    expect(csv).toContain('Booth,Corner Stall,Gross $35.00; fee $4.38; rent $40.00; 2 items')
  })

  test('escapes values containing commas or quotes', () => {
    const s = settings({ siteName: 'A, B "Shop"', booths: [{ id: 'b1', name: 'Corner' }] })
    const csv = reportCsv(report([item()], [], s, '2026-03'))
    expect(csv).toContain('"A, B ""Shop"""')
    expect(csv.split('\n')[2]).toBe('Summary,Site,"A, B ""Shop"""')
  })
})

describe('reportPdf', () => {
  const build = () => {
    const s = settings({
      siteName: 'My Antiques',
      startMonth: '2026-01',
      rentDeducted: true,
      booths: [{ id: 'b1', name: 'Corner Stall', monthlyRentDollars: 40, commissionPercent: 12.5 }],
    })
    return report(
      [item({ price_cents: 2000, cost_cents: 800 }), item({ price_cents: 1500, cost_cents: null })],
      [expense({ amount_cents: 500, miles: 64, hours: 2 }), expense({ amount_cents: 250, hours: 0.5 })],
      s,
      '2026-03',
    )
  }

  test('returns a non-empty PDF byte stream', async () => {
    const bytes = await reportPdf(build())
    expect(bytes).toBeInstanceOf(Uint8Array)
    expect(bytes.length).toBeGreaterThan(500)
    expect(String.fromCharCode(...bytes.slice(0, 5))).toBe('%PDF-')
  })

  test('survives non-latin1 site and booth names', async () => {
    const s = settings({ siteName: 'Café ☕ & Sons', booths: [{ id: 'b1', name: 'Stüble ☕' }] })
    const bytes = await reportPdf(report([item()], [], s, '2026-03'))
    expect(bytes.length).toBeGreaterThan(500)
  })
})
