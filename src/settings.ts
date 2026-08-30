/** Vendor / booth Settings stored in D1 meta. */

import { AsyncLocalStorage } from 'node:async_hooks'

export type BoothSettings = {
  siteName: string
  tagline: string
  inquirePhone: string
  pickupNote: string
  boothCodes: string[]
  gaShop: string
  gaDealerId: string
  gaPassword: string
  logoKey: string | null
}

export const boothSettingsStore = new AsyncLocalStorage<BoothSettings>()

export const SETTINGS_META_KEY = 'booth_vendor_settings'
export const SELLERS_META_KEY = 'booth_sellers'
export const VAPID_META_KEY = 'booth_vapid'

export function parseSellerList(raw: string | null | undefined): string[] {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return Array.from(new Set(parsed.map((s) => String(s || '').trim()).filter(Boolean)))
      .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }))
  } catch {
    return []
  }
}

export function mergeSellerLists(...lists: string[][]): string[] {
  const out = new Set<string>()
  for (const list of lists) {
    for (const s of list) {
      const t = String(s || '').trim()
      if (t) out.add(t)
    }
  }
  return Array.from(out).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }))
}

export const DEFAULT_BOOTH_SETTINGS: BoothSettings = {
  siteName: 'My Booth',
  tagline: '',
  inquirePhone: '',
  pickupNote: '',
  boothCodes: [],
  gaShop: '',
  gaDealerId: '',
  gaPassword: '',
  logoKey: null,
}

export function parseBoothSettings(raw: string | null | undefined): BoothSettings {
  const out: BoothSettings = { ...DEFAULT_BOOTH_SETTINGS, boothCodes: [...DEFAULT_BOOTH_SETTINGS.boothCodes] }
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
    if (typeof j.logoKey === 'string' && j.logoKey.trim()) out.logoKey = j.logoKey.trim()
    if (Array.isArray(j.boothCodes)) {
      const codes = j.boothCodes.map((x: unknown) => String(x || '').trim()).filter(Boolean)
      out.boothCodes = Array.from(new Set(codes))
    }
  } catch {}
  return out
}

export function settingsFromForm(form: {
  siteName?: string
  tagline?: string
  inquirePhone?: string
  pickupNote?: string
  boothCodes?: string
  gaShop?: string
  gaDealerId?: string
  gaPassword?: string
  clearGaPassword?: boolean
  logoKey?: string | null
}, existing?: BoothSettings): BoothSettings {
  const codes = String(form.boothCodes || '')
    .split(/[,;\n]+/)
    .map((s) => s.trim())
    .filter(Boolean)
  const typed = String(form.gaPassword || '').trim()
  const gaPassword = form.clearGaPassword
    ? ''
    : typed || existing?.gaPassword || ''
  return parseBoothSettings(
    JSON.stringify({
      siteName: form.siteName,
      tagline: form.tagline,
      inquirePhone: form.inquirePhone,
      pickupNote: form.pickupNote,
      boothCodes: codes,
      gaShop: form.gaShop,
      gaDealerId: form.gaDealerId,
      gaPassword,
      logoKey: form.logoKey ?? null,
    }),
  )
}

export function smsInquireHref(phone: string, body: string): string {
  const digits = String(phone || '').replace(/[^\d+]/g, '')
  const q = `body=${encodeURIComponent(body)}`
  if (digits.length >= 10) return `sms:${digits}?&${q}`
  return `sms:?&${q}`
}

export function labelCodesFromSettings(s: BoothSettings): { left: string; right: string } {
  const codes = s.boothCodes.length ? s.boothCodes : []
  const dealerId = s.gaDealerId?.trim()
  if (dealerId) {
    const left = dealerId
    const right = codes[0] === dealerId ? (codes[1] || codes[0] || '') : (codes[0] || codes[1] || '')
    return { left, right }
  }
  const left = codes[0] || ''
  const right = codes[1] || ''
  return { left, right }
}

export function brandLogoUrl(s: BoothSettings): string {
  return s.logoKey ? `/brand/logo` : `/logo.png`
}

export function pwaManifest(s: BoothSettings): string {
  return JSON.stringify({
    background_color: '#f6f3ee',
    description: s.tagline || s.siteName,
    display: 'standalone',
    icons: [
      { purpose: 'any', sizes: '192x192', src: brandLogoUrl(s), type: 'image/png' },
      { purpose: 'maskable', sizes: '192x192', src: brandLogoUrl(s), type: 'image/png' },
      { purpose: 'any', sizes: '512x512', src: brandLogoUrl(s), type: 'image/png' },
      { purpose: 'maskable', sizes: '512x512', src: brandLogoUrl(s), type: 'image/png' },
    ],
    name: s.siteName,
    short_name: s.siteName.slice(0, 16),
    start_url: '/',
    theme_color: '#0f766e',
  })
}
