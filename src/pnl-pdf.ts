import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import type { PnlSummary, ConsignorSlip } from './format'
import { formatMoney } from './format'

const darkColor = rgb(0.11, 0.1, 0.09)
const mutedColor = rgb(0.47, 0.44, 0.42)
const brandColor = rgb(0.06, 0.46, 0.43)
const okColor = rgb(0.08, 0.5, 0.24)
const lineColor = rgb(0.91, 0.9, 0.89)

function sanitizePdfText(s: string): string {
  return s.replace(/[^\x20-\x7E]/g, ' ')
}

export async function buildConsignorSlipPdf(slip: ConsignorSlip): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  const page = doc.addPage([612, 792])
  const fontRegular = await doc.embedFont(StandardFonts.Helvetica)
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold)
  const MARGIN = 40
  let y = 792 - MARGIN

  page.drawText(sanitizePdfText('CONSIGNOR PAYOUT SLIP'), { x: MARGIN, y, size: 10, font: fontBold, color: brandColor })
  y -= 24
  page.drawText(sanitizePdfText(`Seller: ${slip.seller}`), { x: MARGIN, y, size: 20, font: fontBold, color: darkColor })
  y -= 14
  page.drawText(sanitizePdfText(`Period: ${slip.period}  |  ${slip.itemCount} items sold`), { x: MARGIN, y, size: 9, font: fontRegular, color: mutedColor })
  y -= 20

  page.drawLine({ start: { x: MARGIN, y }, end: { x: 612 - MARGIN, y }, thickness: 1, color: lineColor })
  y -= 20

  const stats = [
    { label: 'GROSS SALES', val: formatMoney(slip.grossCents) },
    { label: 'STORE FEE', val: `-${formatMoney(slip.mallFeeCents)}` },
    { label: 'NET PAYOUT', val: formatMoney(slip.netPayoutCents) },
    { label: 'STILL OWED', val: formatMoney(slip.unpaidCents) },
  ]
  const colW = (612 - MARGIN * 2) / stats.length
  stats.forEach((st, i) => {
    const cx = MARGIN + i * colW
    page.drawText(sanitizePdfText(st.label), { x: cx, y, size: 8, font: fontBold, color: mutedColor })
    page.drawText(sanitizePdfText(st.val), { x: cx, y: y - 14, size: 13, font: fontBold, color: i === 2 ? brandColor : darkColor })
  })
  y -= 44

  page.drawText(sanitizePdfText('ITEMIZED SALES'), { x: MARGIN, y, size: 10, font: fontBold, color: darkColor })
  y -= 14

  for (const it of slip.items.slice(0, 25)) {
    const comm = Math.round((it.price_cents * (slip.commissionPercent || 10)) / 100)
    const net = it.price_cents - comm
    const st = it.paid_at ? 'PAID' : 'UNPAID'
    page.drawText(sanitizePdfText(`SKU #${it.sku || '—'} ${it.name.slice(0, 45)}`), { x: MARGIN, y, size: 8.5, font: fontRegular, color: darkColor })
    page.drawText(sanitizePdfText(`Gross: ${formatMoney(it.price_cents)}  Net: ${formatMoney(net)}  [${st}]`), { x: 400, y, size: 8, font: fontRegular, color: it.paid_at ? okColor : brandColor })
    y -= 14
    if (y < MARGIN + 20) break
  }

  return await doc.save()
}

export async function buildMonthlyPnlPdf(pnl: PnlSummary): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  const page = doc.addPage([612, 792])
  const fontRegular = await doc.embedFont(StandardFonts.Helvetica)
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold)
  const MARGIN = 40
  let y = 792 - MARGIN

  page.drawText(sanitizePdfText('MONTHLY PROFIT & LOSS STATEMENT'), { x: MARGIN, y, size: 10, font: fontBold, color: brandColor })
  y -= 24
  page.drawText(sanitizePdfText(`Period: ${pnl.period}`), { x: MARGIN, y, size: 20, font: fontBold, color: darkColor })
  y -= 14
  page.drawText(sanitizePdfText(`${pnl.itemCount} items sold  |  Generated ${new Date().toLocaleDateString()}`), { x: MARGIN, y, size: 9, font: fontRegular, color: mutedColor })
  y -= 20

  page.drawLine({ start: { x: MARGIN, y }, end: { x: 612 - MARGIN, y }, thickness: 1, color: lineColor })
  y -= 20

  page.drawText(sanitizePdfText('FINANCIAL SUMMARY'), { x: MARGIN, y, size: 11, font: fontBold, color: darkColor })
  y -= 16

  const rows = [
    ['Gross Register Sales', `+${formatMoney(pnl.totalGrossCents)}`],
    ['Store Commission', `-${formatMoney(pnl.totalCommissionCents)}`],
    ['Net Store Settlement', formatMoney(pnl.totalNetRevenueCents)],
    ['Inventory Cost (COGS)', `-${formatMoney(pnl.totalItemCostCents)}`],
    ['Booth Rent', `-${formatMoney(pnl.boothRentCents)}`],
    ['Vehicle Expenses', `-${formatMoney(pnl.vehicleCostCents)}`],
    ['Net Pocket Profit', formatMoney(pnl.realPocketProfitCents)],
  ]

  for (const [k, v] of rows) {
    page.drawText(sanitizePdfText(k), { x: MARGIN, y, size: 9, font: k.includes('Net') ? fontBold : fontRegular, color: darkColor })
    page.drawText(sanitizePdfText(v), { x: 500, y, size: 9, font: fontBold, color: k === 'Net Pocket Profit' ? brandColor : darkColor })
    y -= 15
  }

  y -= 20
  page.drawLine({ start: { x: MARGIN, y }, end: { x: 612 - MARGIN, y }, thickness: 1, color: lineColor })
  y -= 20

  page.drawText(sanitizePdfText('IRS SCHEDULE C DEDUCTIONS'), { x: MARGIN, y, size: 11, font: fontBold, color: darkColor })
  y -= 16

  const irsRows = [
    ['1099-K Gross Receipts', formatMoney(pnl.irsGrossRevenueCents)],
    ['Store Commission Deduction', `-${formatMoney(pnl.totalCommissionCents)}`],
    ['COGS Deduction', `-${formatMoney(pnl.totalItemCostCents)}`],
    ['Booth Rent Deduction', `-${formatMoney(pnl.boothRentCents)}`],
    ['IRS Standard Mileage (76c/mi)', `-${formatMoney(pnl.irsMileageDeductionCents)}`],
    ['Schedule C Net Taxable Profit', formatMoney(pnl.irsTaxableProfitCents)],
    ['Estimated Self-Employment Tax', formatMoney(pnl.estimatedSeTaxCents)],
  ]

  for (const [k, v] of irsRows) {
    page.drawText(sanitizePdfText(k), { x: MARGIN, y, size: 9, font: k.includes('Taxable') ? fontBold : fontRegular, color: darkColor })
    page.drawText(sanitizePdfText(v), { x: 500, y, size: 9, font: fontBold, color: k.includes('Taxable') ? okColor : darkColor })
    y -= 15
  }

  return await doc.save()
}
