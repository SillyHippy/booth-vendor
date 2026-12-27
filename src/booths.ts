/** Multi-booth registry — names/codes/credentials per booth, all editable via setup & settings. */

export type LabelTemplate = 'goantiquing' | 'plain'

export interface BoothConfig {
  id: string
  name: string
  labelVendorCode: string
  labelBoothCode: string
  gaShop: string
  gaDealerId: string
  labelTemplate?: LabelTemplate
  /** Mall commission percent for items sold at this booth. `undefined` = unset (app fallback applies); explicit 0 or fractional values are preserved. */
  commissionPercent?: number
  /** Monthly booth rent. `undefined` = unset; explicit 0 (no rent) or fractional values are preserved. Offline reporting only — not per-item math. */
  monthlyRentDollars?: number
}

export const DEFAULT_BOOTHS: BoothConfig[] = [
  {
    id: 'main',
    name: 'My Booth',
    labelVendorCode: '',
    labelBoothCode: '',
    gaShop: '',
    gaDealerId: '',
    labelTemplate: 'plain',
  },
]

const PRIMARY_BOOTH_ID = DEFAULT_BOOTHS[0]!.id

export const MAX_BOOTHS = 3

function slotId(i: number): string {
  return i === 0 ? PRIMARY_BOOTH_ID : `booth${i + 1}`
}

/** Normalized numeric money/fee field: `undefined` = unset; explicit 0 and fractional values kept. */
function parseMoneyField(raw: unknown, max: number | null): number | undefined {
  const n = Number(raw)
  if (!Number.isFinite(n) || n < 0 || (max !== null && n > max)) return undefined
  return n
}

export function parseBooths(raw: unknown): BoothConfig[] {
  if (!Array.isArray(raw)) return DEFAULT_BOOTHS.map((b) => ({ ...b }))
  const out: BoothConfig[] = []
  for (let i = 0; i < Math.min(MAX_BOOTHS, raw.length); i++) {
    const j = raw[i]
    if (!j || typeof j !== 'object') continue
    const o = j as Record<string, unknown>
    let id = String(o.id || slotId(i)).trim() || slotId(i)
    while (out.some((b) => b.id === id)) id = `${id}-${i + 1}`
    const name = String(o.name || '').trim()
    const labelVendorCode = String(o.labelVendorCode || o.label_vendor_code || '').trim()
    const labelBoothCode = String(o.labelBoothCode || o.label_booth_code || o.code || '').trim()
    const gaShop = String(o.gaShop || o.ga_shop || '').trim()
    const gaDealerId = String(o.gaDealerId || o.ga_dealer_id || '').trim()
    const tplRaw = String(o.labelTemplate || o.label_template || '').trim().toLowerCase()
    const labelTemplate: LabelTemplate = tplRaw === 'goantiquing' ? 'goantiquing' : 'plain'
    const commissionPercent = parseMoneyField(o.commissionPercent ?? o.commission_percent, 100)
    const monthlyRentDollars = parseMoneyField(o.monthlyRentDollars ?? o.monthly_rent_dollars, null)
    const base = DEFAULT_BOOTHS[i] || DEFAULT_BOOTHS[0]!
    out.push({
      id,
      name,
      labelVendorCode: labelVendorCode || base.labelVendorCode,
      labelBoothCode: labelBoothCode || base.labelBoothCode,
      gaShop: gaShop || base.gaShop,
      gaDealerId: gaDealerId || base.gaDealerId,
      labelTemplate,
      commissionPercent,
      monthlyRentDollars,
    })
  }
  while (out.length < MAX_BOOTHS) {
    const i = out.length
    const base = DEFAULT_BOOTHS[i] || DEFAULT_BOOTHS[0]!
    out.push({
      ...base,
      id: slotId(i),
      name: i === 0 ? base.name : '',
    })
  }
  return out
}

export function serializeBooths(booths: BoothConfig[]): BoothConfig[] {
  return parseBooths(booths)
}

/** Booths with a non-empty name are active for UI/sync. */
export function configuredBooths(booths: BoothConfig[]): BoothConfig[] {
  return booths.filter((b) => b.name.trim())
}

export function boothById(booths: BoothConfig[], id: string | null | undefined): BoothConfig | null {
  if (!id) return null
  return booths.find((b) => b.id === id) || null
}

/** Resolved booth id for an item row (legacy: in_booth without booth_id → first booth). */
export function boothForItem(
  item: { in_booth: boolean; booth_id?: string | null },
  firstBoothId: string = PRIMARY_BOOTH_ID,
): string | null {
  if (!item.in_booth) return null
  const id = item.booth_id != null ? String(item.booth_id).trim() : ''
  return id || firstBoothId
}

export function boothNameForItem(
  item: { in_booth: boolean; booth_id?: string | null },
  booths: BoothConfig[],
): string | null {
  const id = boothForItem(item)
  if (!id) return null
  const b = boothById(booths, id)
  return b?.name.trim() || b?.labelBoothCode || null
}

export function boothCodeForItem(
  item: { in_booth: boolean; booth_id?: string | null },
  booths: BoothConfig[],
): string | null {
  const id = boothForItem(item)
  if (!id) return null
  return boothById(booths, id)?.labelBoothCode || null
}

export function syncBoothFields(input: {
  booth_id?: string | null
  in_booth?: boolean
}): { booth_id: string | null; in_booth: boolean } {
  const booth_id =
    input.booth_id != null && String(input.booth_id).trim() ? String(input.booth_id).trim() : null
  if (booth_id) return { booth_id, in_booth: true }
  const in_booth = !!input.in_booth
  return { booth_id: in_booth ? PRIMARY_BOOTH_ID : null, in_booth }
}

export function gaWatermarkMetaKey(boothId: string): string {
  return boothId === PRIMARY_BOOTH_ID ? 'ga_sold_watermark' : `ga_sold_watermark:${boothId}`
}

export function gaSeenMetaKey(boothId: string): string {
  return boothId === PRIMARY_BOOTH_ID ? 'ga_sold_seen' : `ga_sold_seen:${boothId}`
}

export function labelCodesForBooth(booth: BoothConfig): { left: string; right: string } {
  return { left: booth.labelVendorCode, right: booth.labelBoothCode }
}

export type BoothMoneyInput = Record<string, string | undefined | boolean>

function boothMoney(
  form: BoothMoneyInput,
  key: string,
  existing: number | undefined,
  max: number | null,
  strict: boolean,
  label: string,
): number | undefined {
  const raw = form[key]
  if (raw === undefined || raw === true) return existing
  const s = String(raw).trim()
  if (s === '') return undefined
  const n = Number(s)
  if (!Number.isFinite(n) || n < 0 || (max !== null && n > max)) {
    if (strict) throw new Error(`Invalid ${label}: ${s}`)
    return existing
  }
  return n
}

/**
 * Rebuild the 3 booth slots from posted form fields. Absent fields keep the existing
 * value; blank fields clear to unset; explicit 0 / fractional values are preserved.
 */
export function boothsFromFormFields(
  form: BoothMoneyInput,
  existing?: { booths?: BoothConfig[] },
  opts?: { strict?: boolean },
): BoothConfig[] {
  const strict = !!opts?.strict
  const prev = parseBooths(existing?.booths || DEFAULT_BOOTHS)
  const slots: BoothConfig[] = []
  for (let i = 0; i < MAX_BOOTHS; i++) {
    const ex = prev[i] || DEFAULT_BOOTHS[i] || DEFAULT_BOOTHS[0]!
    const nameRaw = form[`booth_${i}_name`]
    // Row 0 is the primary booth: a blank name (absent or cleared) keeps the existing name — never orphan the app.
    const name = nameRaw === undefined || (i === 0 && !String(nameRaw).trim()) ? ex.name : String(nameRaw).trim()
    const idRaw = form[`booth_${i}_id`]
    const id =
      idRaw === undefined || !String(idRaw).trim() ? ex.id : String(idRaw).trim()
    const plainFlag = form[`booth_${i}_plainLabel`]
    const plain = plainFlag === '1' || plainFlag === true || plainFlag === 'on'
    // Template is only recomputed when the form actually sent a template choice
    // (checkbox value, or the hidden sentinel the setup page always renders);
    // otherwise a partial save keeps the existing template.
    const templateSent = form[`booth_${i}_labelSentinel`]
    const explicitTemplate = plainFlag !== undefined || templateSent !== undefined
    const labelTemplate: LabelTemplate = !explicitTemplate && ex.labelTemplate === 'plain'
      ? 'plain'
      : plain
        ? 'plain'
        : 'goantiquing'
    slots.push({
      id,
      name,
      labelVendorCode: String(form[`booth_${i}_vendor`] ?? ex.labelVendorCode).trim(),
      labelBoothCode: String(form[`booth_${i}_code`] ?? ex.labelBoothCode).trim(),
      gaShop: String(form[`booth_${i}_gaShop`] ?? ex.gaShop).trim(),
      gaDealerId: String(form[`booth_${i}_gaDealer`] ?? ex.gaDealerId).trim(),
      labelTemplate,
      commissionPercent: boothMoney(form, `booth_${i}_commission`, ex.commissionPercent, 100, strict, `commission percent for booth ${i + 1}`),
      monthlyRentDollars: boothMoney(form, `booth_${i}_rent`, ex.monthlyRentDollars, null, strict, `rent for booth ${i + 1}`),
    })
  }
  return parseBooths(slots)
}

/**
 * Commission % for a sold item's booth. A booth override (including an explicit 0%)
 * wins; otherwise the app default applies.
 */
export function commissionForBooth(booth: BoothConfig | null, fallbackPercent = 0): number {
  const pct = booth?.commissionPercent
  if (typeof pct === 'number' && Number.isFinite(pct) && pct >= 0 && pct <= 100) return pct
  return fallbackPercent
}

/** Explicit monthly rent for a booth (unset → undefined; explicit 0 kept). */
export function monthlyRentForBooth(booth: BoothConfig | null | undefined): number | undefined {
  const rent = booth?.monthlyRentDollars
  if (typeof rent === 'number' && Number.isFinite(rent) && rent >= 0) return rent
  return undefined
}

export function resolveGaPasswordForBooth(
  boothIndex: number,
  settings: { gaPassword?: string; secondGaPassword?: string },
  env: { GA_PASSWORD?: string; GA2_PASSWORD?: string },
): string {
  if (boothIndex === 0) return env.GA_PASSWORD || settings.gaPassword || ''
  if (boothIndex === 1 && env.GA2_PASSWORD) return env.GA2_PASSWORD
  return settings.secondGaPassword || ''
}