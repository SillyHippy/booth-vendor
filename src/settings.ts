/** Vendor / booth settings stored in meta. Empty meta → clean standalone defaults (plain labels, no shop values). */

import { AsyncLocalStorage } from 'node:async_hooks'
import {
  type BoothThemeId,
  parseBoothThemeId,
  themeBackgroundColor,
  themeBrandColor,
} from './themes'
import {
  DEFAULT_BOOTHS,
  configuredBooths,
  parseBooths,
  serializeBooths,
  boothsFromFormFields,
  type BoothConfig,
} from './booths'

export type { BoothConfig } from './booths'

export type BoothSettings = {
  siteName: string
  tagline: string
  inquirePhone: string
  pickupNote: string
  boothCodes: string[]
  booths: BoothConfig[]
  gaShop: string
  gaDealerId: string
  gaPassword: string
  /** Second-booth GoAntiquing password (masked in forms; env GA2_PASSWORD wins when set). */
  secondGaPassword: string
  logoKey: string | null
  theme: BoothThemeId
  /** True once the standalone setup flow has been saved or explicitly skipped. */
  setupComplete: boolean
  /** Public gallery toggle (feature flag; default on to keep existing public behavior). */
  galleryEnabled: boolean
  /** Reporting start month, 'YYYY-MM'. '' = unset. */
  startMonth: string
  /** Monthly rent is deducted from payouts in reporting. */
  rentDeducted: boolean
  /** Linq messaging credentials — secret, masked in forms. */
  linqToken: string
  linqPhone: string
  linqSender: string
  linqChat: string
  /** Outbound Linq messaging preference; only offered when the credential set is complete. */
  linqEnabled: boolean
  /** GoAntiquing sold-sync toggle. */
  gaEnabled: boolean
}

export const boothSettingsStore = new AsyncLocalStorage<BoothSettings>()

export const SETTINGS_META_KEY = 'booth_vendor_settings'

/** Managed Seller/Consignor list (meta key `booth_sellers`) — same shape as the vendor template's settings meta. */
export const SELLERS_META_KEY = 'booth_sellers'
/** Owner is the primary seller chip: always first, never renamable or removable. */
export const DEFAULT_SELLERS = ['Owner']
export const PROTECTED_SELLERS = ['Owner']

/** OFF by default — prune is flipped in prod meta after staging verification. */
export const SOLD_PHOTO_PRUNE_ENABLED_META_KEY = 'sold_photo_prune_enabled'
export const PENDING_R2_DELETES_META_KEY = 'pending_r2_deletes'
export const SOLD_PHOTO_PRUNE_DELAY_MS = 30 * 24 * 60 * 60 * 1000
export const PENDING_R2_DELETES_CAP = 2000
export const R2_BULK_DELETE_CHUNK = 1000
export const PENDING_R2_DRAIN_PER_TICK = 40
export const SOLD_PHOTO_PRUNE_ITEMS_PER_TICK = 25

/** Cron sweep: sold >30d with any remaining photo references (item_images or cover key). */
export const SOLD_PHOTO_SWEEP_SQL = `SELECT id FROM items
WHERE status = 'sold'
  AND sold_at IS NOT NULL
  AND sold_at <= ?
  AND (
    (image_key IS NOT NULL AND image_key != '')
    OR EXISTS (SELECT 1 FROM item_images ii WHERE ii.item_id = items.id)
  )
LIMIT ${SOLD_PHOTO_PRUNE_ITEMS_PER_TICK}`

export function parseSoldPhotoPruneEnabled(raw: string | null | undefined): boolean {
  if (!raw) return false
  const v = raw.trim().toLowerCase()
  return v === '1' || v === 'true' || v === 'on' || v === 'yes'
}

export const DEFAULT_BOOTH_SETTINGS: BoothSettings = {
  siteName: 'My Booth',
  tagline: '',
  inquirePhone: '',
  pickupNote: '',
  boothCodes: [],
  booths: DEFAULT_BOOTHS.map((b) => ({ ...b })),
  gaShop: '',
  gaDealerId: '',
  gaPassword: '',
  secondGaPassword: '',
  logoKey: null,
  theme: 'default',
  setupComplete: false,
  galleryEnabled: false,
  startMonth: '',
  rentDeducted: false,
  linqToken: '',
  linqPhone: '',
  linqSender: '',
  linqChat: '',
  linqEnabled: false,
  gaEnabled: false,
}

/** Human-readable note about the app-level commission fallback (used in setup hints). */
export function commissionDefaultNote(): string {
  return 'An unset rate or rent is excluded from estimates. Enter 0 to confirm no charge.'
}

/** A Linq preference is only offerable once token, phone, and sender are all configured. */
export function linqEligible(
  s: Pick<BoothSettings, 'linqToken' | 'linqPhone' | 'linqSender'>,
): boolean {
  return !!(s.linqToken?.trim() && s.linqPhone?.trim() && s.linqSender?.trim())
}

function boolFlag(v: unknown, dflt: boolean): boolean {
  if (v === undefined || v === null) return dflt
  if (typeof v === 'boolean') return v
  const s = String(v).trim().toLowerCase()
  return s === '1' || s === 'true' || s === 'on' || s === 'yes'
}

function strField(v: unknown): string | undefined {
  return typeof v === 'string' ? v.trim() : undefined
}

const START_MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/

function parseStartMonth(raw: unknown): string {
  const s = typeof raw === 'string' ? raw.trim() : ''
  return START_MONTH_RE.test(s) ? s : ''
}

function syncLegacyGaAndCodes(out: BoothSettings): BoothSettings {
  const active = configuredBooths(out.booths)
  const codes = active.map((b) => b.labelBoothCode).filter(Boolean)
  out.boothCodes = Array.from(new Set(codes))
  const primary = out.booths[0]
  if (primary) {
    if (primary.gaShop) out.gaShop = primary.gaShop
    if (primary.gaDealerId) out.gaDealerId = primary.gaDealerId
  }
  return out
}

export function parseBoothSettings(raw: string | null | undefined): BoothSettings {
  const out: BoothSettings = {
    ...DEFAULT_BOOTH_SETTINGS,
    boothCodes: [...DEFAULT_BOOTH_SETTINGS.boothCodes],
    booths: DEFAULT_BOOTHS.map((b) => ({ ...b })),
  }
  if (!raw) return out
  try {
    const j = JSON.parse(raw)
    if (!j || typeof j !== 'object') return out
    if (typeof j.siteName === 'string' && j.siteName.trim()) out.siteName = j.siteName.trim()
    if (typeof j.tagline === 'string') out.tagline = j.tagline.trim()
    if (typeof j.inquirePhone === 'string') out.inquirePhone = j.inquirePhone.trim()
    if (typeof j.pickupNote === 'string' && j.pickupNote.trim()) out.pickupNote = j.pickupNote.trim()
    if (typeof j.gaShop === 'string') out.gaShop = j.gaShop.trim()
    if (typeof j.gaDealerId === 'string') out.gaDealerId = j.gaDealerId.trim()
    if (typeof j.gaPassword === 'string') out.gaPassword = j.gaPassword
    if (typeof j.secondGaPassword === 'string') out.secondGaPassword = j.secondGaPassword
    if (typeof j.linqToken === 'string') out.linqToken = j.linqToken.trim()
    if (typeof j.linqPhone === 'string') out.linqPhone = j.linqPhone.trim()
    if (typeof j.linqSender === 'string') out.linqSender = j.linqSender.trim()
    if (typeof j.linqChat === 'string') out.linqChat = j.linqChat.trim()
    if (typeof j.logoKey === 'string' && j.logoKey.trim()) out.logoKey = j.logoKey.trim()
    if ('theme' in j) out.theme = parseBoothThemeId(j.theme)
    out.setupComplete = boolFlag(j.setupComplete, false)
    out.galleryEnabled = boolFlag(j.galleryEnabled, false)
    out.rentDeducted = boolFlag(j.rentDeducted, false)
    out.linqEnabled = boolFlag(j.linqEnabled, false)
    out.gaEnabled = boolFlag(j.gaEnabled, false)
    out.startMonth = parseStartMonth(j.startMonth)
    if (Array.isArray(j.boothCodes)) {
      const codes = j.boothCodes.map((x: unknown) => String(x || '').trim()).filter(Boolean)
      if (codes.length) out.boothCodes = Array.from(new Set(codes))
    }
    if (Array.isArray(j.booths)) {
      out.booths = parseBooths(j.booths)
    } else {
      const b0 = out.booths[0]!
      if (out.gaShop) b0.gaShop = out.gaShop
      if (out.gaDealerId) b0.gaDealerId = out.gaDealerId
      if (out.boothCodes.length) b0.labelBoothCode = out.boothCodes[0]!
      if (out.boothCodes[1]) {
        out.booths[1] = {
          ...out.booths[1]!,
          labelBoothCode: out.boothCodes[1]!,
        }
      }
    }
  } catch {
    /* keep defaults */
  }
  return syncLegacyGaAndCodes(out)
}

export { parseBooths, serializeBooths } from './booths'

export type SetupFormFields = {
  siteName?: string
  tagline?: string
  inquirePhone?: string
  pickupNote?: string
  boothCodes?: string
  gaShop?: string
  gaDealerId?: string
  gaPassword?: string
  secondGaPassword?: string
  clearGaPassword?: boolean
  clearSecondGaPassword?: boolean
  clearLinqToken?: boolean
  logoKey?: string | null
  clearLogo?: boolean
  theme?: string
  setupComplete?: boolean
  galleryEnabled?: boolean
  startMonth?: string
  rentDeducted?: boolean
  linqToken?: string
  linqPhone?: string
  linqSender?: string
  linqChat?: string
  linqEnabled?: boolean
  gaEnabled?: boolean
  action?: string
} & Record<`booth_${number}_${string}`, string | undefined>

function maybeSet(
  v: unknown,
  whenValid: (s: string) => string,
): string | undefined {
  if (v === undefined) return undefined
  return whenValid(String(v))
}

function applySetupFields(prev: BoothSettings, fields: SetupFormFields, strict: boolean): BoothSettings {
  const prevDefaults = prev || DEFAULT_BOOTH_SETTINGS
  const codes = String(fields.boothCodes ?? '')
    .split(/[,;\n]+/)
    .map((s) => s.trim())
    .filter(Boolean)
  const typed = String(fields.gaPassword ?? '').trim()
  const gaPassword = fields.clearGaPassword ? '' : typed || prevDefaults.gaPassword || ''
  const typed2 = String(fields.secondGaPassword ?? '').trim()
  const secondGaPassword = fields.clearSecondGaPassword ? '' : typed2 || prevDefaults.secondGaPassword || ''
  const typedTok = String(fields.linqToken ?? '').trim()
  const linqToken = fields.clearLinqToken ? '' : typedTok || prevDefaults.linqToken || ''

  const startMonthRaw = fields.startMonth
  let startMonth = prevDefaults.startMonth || ''
  if (startMonthRaw !== undefined) {
    const s = String(startMonthRaw).trim()
    if (s === '') startMonth = ''
    else if (START_MONTH_RE.test(s)) startMonth = s
    else if (strict) throw new Error(`Invalid start month: ${s} (use YYYY-MM)`)
  }

  const boothFields = boothsFromFormFields(
    fields as Record<string, string | undefined | boolean>,
    prevDefaults,
    { strict },
  )
  if (fields.gaShop !== undefined || fields.gaDealerId !== undefined) {
    const b0 = boothFields[0]!
    if (fields.gaShop !== undefined) b0.gaShop = String(fields.gaShop).trim()
    if (fields.gaDealerId !== undefined) b0.gaDealerId = String(fields.gaDealerId).trim()
  }

  const payload = {
    siteName: fields.siteName !== undefined ? String(fields.siteName).trim() || prevDefaults.siteName : prevDefaults.siteName,
    tagline: fields.tagline !== undefined ? String(fields.tagline).trim() : prevDefaults.tagline,
    inquirePhone: fields.inquirePhone !== undefined ? String(fields.inquirePhone).trim() : prevDefaults.inquirePhone,
    pickupNote: fields.pickupNote !== undefined ? String(fields.pickupNote).trim() : prevDefaults.pickupNote,
    boothCodes: codes.length ? codes : prevDefaults.boothCodes,
    booths: serializeBooths(boothFields),
    gaShop: fields.gaShop !== undefined ? String(fields.gaShop).trim() : prevDefaults.gaShop,
    gaDealerId: fields.gaDealerId !== undefined ? String(fields.gaDealerId).trim() : prevDefaults.gaDealerId,
    gaPassword,
    secondGaPassword,
    linqToken,
    linqPhone: maybeSet(fields.linqPhone, (s) => s.trim()) ?? prevDefaults.linqPhone,
    linqSender: maybeSet(fields.linqSender, (s) => s.trim()) ?? prevDefaults.linqSender,
    linqChat: maybeSet(fields.linqChat, (s) => s.trim()) ?? prevDefaults.linqChat,
    logoKey: fields.clearLogo
      ? null
      : fields.logoKey !== undefined
        ? (String(fields.logoKey).trim() || null)
        : (prevDefaults.logoKey ?? null),
    theme: fields.theme !== undefined ? parseBoothThemeId(fields.theme) : prevDefaults.theme || 'default',
    setupComplete: boolFlag(fields.setupComplete, prevDefaults.setupComplete),
    galleryEnabled: fields.galleryEnabled !== undefined
      ? boolFlag(fields.galleryEnabled, prevDefaults.galleryEnabled)
      : prevDefaults.galleryEnabled,
    startMonth,
    rentDeducted: fields.rentDeducted !== undefined
      ? boolFlag(fields.rentDeducted, prevDefaults.rentDeducted)
      : prevDefaults.rentDeducted,
    linqEnabled: fields.linqEnabled !== undefined
      ? boolFlag(fields.linqEnabled, prevDefaults.linqEnabled)
      : prevDefaults.linqEnabled,
    gaEnabled: fields.gaEnabled !== undefined
      ? boolFlag(fields.gaEnabled, prevDefaults.gaEnabled)
      : prevDefaults.gaEnabled,
  }
  return parseBoothSettings(JSON.stringify(payload))
}

/**
 * Apply a posted setup/settings form (multipart FormData) onto the previous settings.
 * Throws on invalid input (bad money values, out-of-range commission, malformed month).
 * `action=skip` keeps every business field and only marks setup complete. The `logo`
 * file upload itself is handled by the caller — pass the stored key via `logoKey`.
 */
export function applySetup(prev: BoothSettings, form: FormData): BoothSettings {
  const action = String(form.get('action') || '').trim()
  const fields: SetupFormFields = {}
  for (const [key, value] of form.entries()) {
    if (typeof value !== 'string') continue // file uploads handled by the caller
    ;(fields as Record<string, string>)[key] = value
  }
  if (action === 'skip') {
    return { ...prev, setupComplete: true }
  }
  if(form.has('profileForm')) {
    for (const k of ['galleryEnabled','rentDeducted','linqEnabled','gaEnabled'] as const) fields[k]=form.has(k)
  }
  const next = applySetupFields(prev, fields, true)
  if(!linqEligible(next))next.linqEnabled=false
  next.setupComplete = true
  return next
}

export function settingsFromForm(
  form: SetupFormFields,
  existing?: BoothSettings,
): BoothSettings {
  return applySetupFields(existing || DEFAULT_BOOTH_SETTINGS, form, false)
}

export function smsInquireHref(phone: string, body: string): string {
  const digits = String(phone || '').replace(/[^\d+]/g, '')
  const q = `body=${encodeURIComponent(body)}`
  if (digits.length >= 10) return `sms:${digits}?&${q}`
  return `sms:?&${q}`
}

export function labelCodesFromSettings(s: BoothSettings): { left: string; right: string } {
  const codes = s.boothCodes
  const dealerId = s.gaDealerId?.trim()
  if (dealerId) {
    const left = dealerId
    const right = codes[0] === dealerId ? (codes[1] || codes[0]) : (codes[0] || dealerId)
    return { left, right }
  }
  const left = codes[0] || ''
  const right = codes[1] || codes[0] || ''
  return { left, right }
}

export function brandLogoUrl(s: BoothSettings): string {
  return s.logoKey ? '/brand/logo' : '/logo.png'
}

export function pwaManifest(s: BoothSettings): string {
  const theme = s.theme || 'default'
  return JSON.stringify({
    background_color: themeBackgroundColor(theme),
    description: s.tagline || s.siteName,
    display: 'standalone',
    icons: [
      { purpose: 'any', sizes: '192x192', src: brandLogoUrl(s), type: 'image/png' },
      { purpose: 'maskable', sizes: '192x192', src: brandLogoUrl(s), type: 'image/png' },
      { purpose: 'any', sizes: '512x512', src: brandLogoUrl(s), type: 'image/png' },
      { purpose: 'maskable', sizes: '512x512', src: brandLogoUrl(s), type: 'image/png' },
    ],
    name: s.siteName,
    short_name: s.siteName.length > 12 ? 'Booth' : s.siteName,
    start_url: '/admin',
    theme_color: themeBrandColor(theme),
  })
}