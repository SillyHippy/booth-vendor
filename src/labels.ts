// R004 1.5" x 1" label PDF — 5 cols x 10 rows on US Letter
// Pure text output aligned to physical R004 label grid (50-up).
// No printed background boxes or borders.

import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib'
import type { Item } from './types'
import { formatMoney } from './format'
import type { BoothConfig, LabelTemplate } from './booths'
import { boothForItem, boothById, configuredBooths, DEFAULT_BOOTHS, labelCodesForBooth } from './booths'

export const LABEL_CODE_LEFT = ''
export const LABEL_CODE_RIGHT = ''

const PAGE_W = 612
const PAGE_H = 792
const COLS = 5
const ROWS = 10
const LABELS_PER_PAGE = COLS * ROWS // 50

// PHYSICAL PRINT CALIBRATION (Calibrated for clean text-only print onto physical R004 sheets):
const CELL_W = 108.5
const CELL_H = 72.7
const ORIGIN_X = 36.9
const ORIGIN_Y_TOP = 28.0

/** Left edge of each label column (points, top-left page origin). */
const COL_LEFT = [0, 1, 2, 3, 4].map((c) => ORIGIN_X + c * CELL_W)
/** Top edge of each label row. */
const ROW_TOP = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((r) => ORIGIN_Y_TOP + r * CELL_H)
/** Width of each label column. */
const COL_W = Array.from({ length: COLS }, () => CELL_W)
/** Height of each label row. */
const ROW_H = Array.from({ length: ROWS }, () => CELL_H)

// Safety padding to ensure text sits safely inside die-cut edges
const PAD_X = 7
const PAD_Y = 6

const PRINTER_OFFSET_X = 0
const PRINTER_OFFSET_Y = 0

export type LabelItem = {
  id?: string
  name: string
  sku: number | null
  price_cents: number
  booth_code?: string | null
  dealer_id?: string | null
  labelTemplate?: LabelTemplate
}

function wrapTitle(font: PDFFont, text: string, size: number, maxWidth: number, maxLines: number): string[] {
  const clean = (text || '').replace(/\s+/g, ' ').trim() || 'Untitled'
  const words = clean.split(' ')
  const lines: string[] = []
  let cur = ''
  for (const w of words) {
    const trial = cur ? `${cur} ${w}` : w
    if (font.widthOfTextAtSize(trial, size) <= maxWidth) {
      cur = trial
    } else {
      if (cur) lines.push(cur)
      cur = w
      if (lines.length >= maxLines) break
    }
  }
  if (cur && lines.length < maxLines) lines.push(cur)
  return lines.map((line) => {
    if (font.widthOfTextAtSize(line, size) <= maxWidth) return line
    let t = line
    while (t.length > 1 && font.widthOfTextAtSize(t + '…', size) > maxWidth) t = t.slice(0, -1)
    return t + '…'
  })
}

function drawLabelGoantiquing(
  page: PDFPage,
  font: PDFFont,
  fontBold: PDFFont,
  col: number,
  row: number,
  item: LabelItem,
  codes?: { left: string; right: string },
) {
  const leftCode = (item.dealer_id || codes?.left || LABEL_CODE_LEFT).slice(0, 12)
  const rightCode = (item.booth_code || codes?.right || LABEL_CODE_RIGHT).slice(0, 12)
  const cellW = COL_W[col]
  const cellH = ROW_H[row]
  const x0 = COL_LEFT[col] + PRINTER_OFFSET_X
  const yTop = ROW_TOP[row] + PRINTER_OFFSET_Y
  const yBottom = PAGE_H - (yTop + cellH)
  const innerX = x0 + PAD_X
  const innerW = cellW - PAD_X * 2
  const ink = rgb(0.1, 0.09, 0.08)

  const topSize = 7.5
  const titleSize = 8.0
  const bottomSize = 8.0

  const topY = yBottom + cellH - PAD_Y - topSize
  page.drawText(leftCode, {
    x: innerX,
    y: topY,
    size: topSize,
    font: fontBold,
    color: ink,
  })
  const rightW = fontBold.widthOfTextAtSize(rightCode, topSize)
  page.drawText(rightCode, {
    x: innerX + innerW - rightW,
    y: topY,
    size: topSize,
    font: fontBold,
    color: ink,
  })

  // Center title (up to 2 lines)
  const lines = wrapTitle(fontBold, item.name, titleSize, innerW, 2)
  const lineH = titleSize + 1.2
  const blockH = lines.length * lineH
  const bottomRowY = yBottom + PAD_Y + 1
  const topCodesBottom = topY - 2
  const midCenter = (bottomRowY + bottomSize + topCodesBottom) / 2
  let titleY = midCenter + blockH / 2 - titleSize
  for (const line of lines) {
    const tw = fontBold.widthOfTextAtSize(line, titleSize)
    page.drawText(line, {
      x: innerX + Math.max(0, (innerW - tw) / 2),
      y: titleY,
      size: titleSize,
      font: fontBold,
      color: ink,
    })
    titleY -= lineH
  }

  // Bottom row: #SKU left · $price right
  const skuText = item.sku != null ? `#${item.sku}` : '#—'
  const priceText = formatMoney(item.price_cents)
  page.drawText(skuText, {
    x: innerX,
    y: bottomRowY,
    size: bottomSize,
    font: fontBold,
    color: ink,
  })
  const pw = fontBold.widthOfTextAtSize(priceText, bottomSize)
  page.drawText(priceText, {
    x: innerX + innerW - pw,
    y: bottomRowY,
    size: bottomSize,
    font: fontBold,
    color: ink,
  })
}

function drawLabelPlain(
  page: PDFPage,
  font: PDFFont,
  fontBold: PDFFont,
  col: number,
  row: number,
  item: LabelItem,
  codes?: { left: string; right: string },
) {
  const vendorCode = (item.dealer_id || codes?.left || LABEL_CODE_LEFT).slice(0, 12)
  const cellW = COL_W[col]
  const cellH = ROW_H[row]
  const x0 = COL_LEFT[col] + PRINTER_OFFSET_X
  const yTop = ROW_TOP[row] + PRINTER_OFFSET_Y
  const yBottom = PAGE_H - (yTop + cellH)
  const innerX = x0 + PAD_X
  const innerW = cellW - PAD_X * 2
  const ink = rgb(0.1, 0.09, 0.08)

  const topSize = 7.5
  const titleSize = 8.0
  const bottomSize = 8.0

  const topY = yBottom + cellH - PAD_Y - topSize
  page.drawText(vendorCode, {
    x: innerX,
    y: topY,
    size: topSize,
    font: fontBold,
    color: ink,
  })

  const lines = wrapTitle(fontBold, item.name, titleSize, innerW, 2)
  const lineH = titleSize + 1.2
  const blockH = lines.length * lineH
  const bottomRowY = yBottom + PAD_Y + 1
  const topCodesBottom = topY - 2
  const midCenter = (bottomRowY + bottomSize + topCodesBottom) / 2
  let titleY = midCenter + blockH / 2 - titleSize
  for (const line of lines) {
    const tw = fontBold.widthOfTextAtSize(line, titleSize)
    page.drawText(line, {
      x: innerX + Math.max(0, (innerW - tw) / 2),
      y: titleY,
      size: titleSize,
      font: fontBold,
      color: ink,
    })
    titleY -= lineH
  }

  const priceText = formatMoney(item.price_cents)
  page.drawText(priceText, {
    x: innerX,
    y: bottomRowY,
    size: bottomSize,
    font: fontBold,
    color: ink,
  })
}

function drawLabel(
  page: PDFPage,
  font: PDFFont,
  fontBold: PDFFont,
  col: number,
  row: number,
  item: LabelItem,
  codes?: { left: string; right: string },
) {
  if (item.labelTemplate === 'plain') {
    drawLabelPlain(page, font, fontBold, col, row, item, codes)
    return
  }
  drawLabelGoantiquing(page, font, fontBold, col, row, item, codes)
}

export type LabelPdfOptions = {
  /** 1-indexed starting position on sheet 1 (1–50). Default is 1. */
  startSlot?: number
  /** Explicit 1-indexed slot numbers to populate (1–50). */
  customSlots?: number[]
}

export async function buildLabelsPdf(
  items: LabelItem[],
  codes?: { left: string; right: string },
  opts?: LabelPdfOptions,
): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold)

  if (!items.length) {
    const page = doc.addPage([PAGE_W, PAGE_H])
    page.drawText('No items selected.', {
      x: 72,
      y: PAGE_H - 72,
      size: 14,
      font: fontBold,
      color: rgb(0.2, 0.2, 0.2),
    })
    return doc.save()
  }

  const custom = (opts?.customSlots || []).filter((s) => s >= 1 && s <= LABELS_PER_PAGE)
  const startSlot = Math.max(1, Math.min(LABELS_PER_PAGE, opts?.startSlot || 1))

  for (let i = 0; i < items.length; i++) {
    let globalSlot: number
    if (custom.length > 0 && i < custom.length) {
      // Direct placement into specified custom slots (1-indexed converted to 0-indexed)
      globalSlot = custom[i] - 1
    } else if (custom.length > 0) {
      // If items exceed custom slot list, continue sequentially after highest chosen slot
      const maxCustom = Math.max(...custom)
      globalSlot = (maxCustom - 1) + (i - custom.length + 1)
    } else {
      // Offset starting from startSlot on sheet 1
      globalSlot = (startSlot - 1) + i
    }

    const pageIndex = Math.floor(globalSlot / LABELS_PER_PAGE)
    const slot = globalSlot % LABELS_PER_PAGE
    const col = slot % COLS
    const row = Math.floor(slot / COLS)
    while (doc.getPageCount() <= pageIndex) {
      doc.addPage([PAGE_W, PAGE_H])
    }
    const page = doc.getPage(pageIndex)
    drawLabel(page, font, fontBold, col, row, items[i], codes)
  }

  return doc.save()
}

export function itemsToLabelData(
  items: Item[],
  booths: BoothConfig[] = DEFAULT_BOOTHS,
  printBoothId?: string | null,
): LabelItem[] {
  const list = configuredBooths(booths)
  const primary = list[0] || DEFAULT_BOOTHS[0]!
  const selected = boothById(list, printBoothId)
  if (printBoothId && !selected) throw new Error("Unknown print booth")
  return items.map((it) => {
    const booth = selected || boothById(list, boothForItem(it, primary.id)) || primary
    const codes = labelCodesForBooth(booth)
    return {
      id: it.id,
      name: it.name,
      sku: it.sku,
      price_cents: it.price_cents,
      booth_code: codes.right,
      dealer_id: codes.left,
      labelTemplate: booth?.labelTemplate === 'plain' ? 'plain' : 'goantiquing',
    }
  })
}
