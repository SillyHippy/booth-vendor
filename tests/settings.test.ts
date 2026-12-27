import { describe, expect, test } from 'bun:test'
import {
  DEFAULT_BOOTH_SETTINGS,
  SETTINGS_META_KEY,
  applySetup,
  brandLogoUrl,
  commissionDefaultNote,
  labelCodesFromSettings,
  linqEligible,
  parseBoothSettings,
  settingsFromForm,
  type BoothSettings,
} from '../src/settings'
import {
  DEFAULT_BOOTHS,
  boothsFromFormFields,
  commissionForBooth,
  configuredBooths,
  parseBooths,
} from '../src/booths'
import { setupPage } from '../src/setup'

const base: BoothSettings = { ...DEFAULT_BOOTH_SETTINGS, booths: DEFAULT_BOOTHS.map((b) => ({ ...b })) }

function formOf(entries: Record<string, string>): FormData {
  const fd = new FormData()
  for (const [k, v] of Object.entries(entries)) fd.append(k, v)
  return fd
}

const OLD_SHOP_MARKERS = ['needful', '3195', '4538', 'Owasso', 'owasso', 'NEEDFUL THINGS']

describe('defaults', () => {
  test('first booth id is main with plain labels and no old-shop values', () => {
    expect(DEFAULT_BOOTHS[0]!.id).toBe('main')
    expect(DEFAULT_BOOTHS[0]!.labelTemplate).toBe('plain')
    expect(DEFAULT_BOOTH_SETTINGS.booths[0]!.id).toBe('main')
    expect(DEFAULT_BOOTH_SETTINGS.setupComplete).toBe(false)
    const dump = JSON.stringify(DEFAULT_BOOTH_SETTINGS) + JSON.stringify(DEFAULT_BOOTHS)
    for (const marker of OLD_SHOP_MARKERS) expect(dump).not.toContain(marker)
    expect(DEFAULT_BOOTHS).toHaveLength(1)
    const padded = parseBooths(DEFAULT_BOOTHS)
    expect(padded).toHaveLength(3)
    expect(padded[1]!.id).toBe('booth2')
    expect(padded[2]!.id).toBe('booth3')
  })

  test('primary booth id survives parse of legacy/partial stored JSON', () => {
    const s = parseBoothSettings(JSON.stringify({ booths: [{ id: 'main', name: 'My Booth' }] }))
    expect(s.booths[0]!.id).toBe('main')
    expect(s.booths).toHaveLength(3)
    expect(s.booths[1]!.id).toBe('booth2')
  })

  test('meta key preserved for persistence layer', () => {
    expect(SETTINGS_META_KEY).toBe('booth_vendor_settings')
  })
})

describe('unset vs explicit zero/fractional fee & rent', () => {
  test('unset values stay undefined; explicit zero and fractional survive', () => {
    const s = parseBoothSettings(
      JSON.stringify({
        booths: [
          { id: 'main', name: 'My Booth' },
          { id: 'booth2', name: 'Second', commissionPercent: 0, monthlyRentDollars: 0 },
          { id: 'booth3', name: 'Third', commissionPercent: 12.5, monthlyRentDollars: 40.5 },
        ],
      }),
    )
    expect(s.booths[0]!.commissionPercent).toBeUndefined()
    expect(s.booths[0]!.monthlyRentDollars).toBeUndefined()
    expect(s.booths[1]!.commissionPercent).toBe(0)
    expect(s.booths[1]!.monthlyRentDollars).toBe(0)
    expect(s.booths[2]!.commissionPercent).toBe(12.5)
    expect(s.booths[2]!.monthlyRentDollars).toBe(40.5)
  })

  test('commissionForBooth honors explicit zero before the fallback', () => {
    const zero = { id: 'b', name: 'B', commissionPercent: 0 }
    expect(commissionForBooth(zero as any, 10)).toBe(0)
    expect(commissionForBooth({ id: 'c', name: 'C' } as any, 10)).toBe(10)
    expect(commissionForBooth(null, 10)).toBe(10)
  })

  test('explicit zero set through the form survives a re-save', () => {
    const first = applySetup(base, formOf({ booth_1_name: 'Second', booth_1_commission: '0', booth_1_rent: '0' }))
    expect(first.booths[1]!.commissionPercent).toBe(0)
    expect(first.booths[1]!.monthlyRentDollars).toBe(0)
    const again = applySetup(first, formOf({}))
    expect(again.booths[1]!.commissionPercent).toBe(0)
    expect(again.booths[1]!.monthlyRentDollars).toBe(0)
  })
})

describe('range validation', () => {
  test('negative commission/rent rejected by applySetup', () => {
    expect(() => applySetup(base, formOf({ booth_0_commission: '-5' }))).toThrow()
    expect(() => applySetup(base, formOf({ booth_0_rent: '-1' }))).toThrow()
  })

  test('commission over 100 rejected', () => {
    expect(() => applySetup(base, formOf({ booth_0_commission: '150' }))).toThrow()
    expect(() => applySetup(base, formOf({ booth_0_commission: '100' }))).not.toThrow()
  })

  test('non-numeric money rejected', () => {
    expect(() => applySetup(base, formOf({ booth_0_rent: 'abc' }))).toThrow()
  })

  test('bad startMonth rejected; YYYY-MM and blank accepted', () => {
    expect(() => applySetup(base, formOf({ startMonth: '2026-13' }))).toThrow()
    expect(() => applySetup(base, formOf({ startMonth: 'junk' }))).toThrow()
    expect(applySetup(base, formOf({ startMonth: '2026-01' })).startMonth).toBe('2026-01')
    expect(applySetup({ ...base, startMonth: '2026-01' }, formOf({ startMonth: '' })).startMonth).toBe('')
  })
})

describe('partial form preserves existing values', () => {
  test('absent fields keep the previous settings', () => {
    const prev: BoothSettings = {
      ...base,
      siteName: 'My Booth',
      tagline: 'Antiques & finds',
      inquirePhone: '9185551234',
      pickupNote: 'Pickup on Saturdays',
      theme: 'cotton-candy',
      logoKey: 'img/123.png',
      startMonth: '2025-06',
      rentDeducted: true,
      galleryEnabled: false,
      linqPhone: '9185551234',
      gaEnabled: true,
      booths: parseBooths([
        { id: 'main', name: 'My Booth', commissionPercent: 12.5, monthlyRentDollars: 40 },
        { id: 'booth2', name: 'Annex', labelBoothCode: 'B2' },
      ]),
    }
    const next = applySetup(prev, formOf({}))
    expect(next.siteName).toBe('My Booth')
    expect(next.tagline).toBe('Antiques & finds')
    expect(next.inquirePhone).toBe('9185551234')
    expect(next.pickupNote).toBe('Pickup on Saturdays')
    expect(next.theme).toBe('cotton-candy')
    expect(next.logoKey).toBe('img/123.png')
    expect(next.startMonth).toBe('2025-06')
    expect(next.rentDeducted).toBe(true)
    expect(next.galleryEnabled).toBe(false)
    expect(next.linqPhone).toBe('9185551234')
    expect(next.gaEnabled).toBe(true)
    expect(next.booths[0]!.name).toBe('My Booth')
    expect(next.booths[0]!.commissionPercent).toBe(12.5)
    expect(next.booths[1]!.labelBoothCode).toBe('B2')
  })

  test('blank password keeps saved secret; clear flag wipes it', () => {
    const withPw = { ...base, gaPassword: 's3cret', secondGaPassword: 'two', linqToken: 'tok' }
    const kept = applySetup(withPw, formOf({}))
    expect(kept.gaPassword).toBe('s3cret')
    expect(kept.secondGaPassword).toBe('two')
    expect(kept.linqToken).toBe('tok')
    const cleared = applySetup(withPw, formOf({ clearGaPassword: '1', clearSecondGaPassword: '1', clearLinqToken: '1' }))
    expect(cleared.gaPassword).toBe('')
    expect(cleared.secondGaPassword).toBe('')
    expect(cleared.linqToken).toBe('')
  })

  test('new password value replaces saved one', () => {
    const next = applySetup({ ...base, gaPassword: 'old' }, formOf({ gaPassword: ' newpw ' }))
    expect(next.gaPassword).toBe('newpw')
  })

  test('clearLogo removes logo key', () => {
    const next = applySetup({ ...base, logoKey: 'img/x.png' }, formOf({ clearLogo: '1' }))
    expect(next.logoKey).toBeNull()
  })

  test('stable booth ids across partial re-saves', () => {
    const first = applySetup(base, formOf({
      booth_0_name: 'My Booth',
      booth_1_name: 'Annex',
      booth_2_name: 'Overflow',
    }))
    expect(first.booths.map((b) => b.id)).toEqual(['main', 'booth2', 'booth3'])
    const second = applySetup(first, formOf({ booth_1_name: 'Annex renamed' }))
    expect(second.booths[1]!.id).toBe('booth2')
    expect(second.booths[1]!.name).toBe('Annex renamed')
    expect(second.booths[2]!.name).toBe('Overflow')
    expect(configuredBooths(second.booths)).toHaveLength(3)
  })

  test('duplicate booth ids are deduped, still 3 slots', () => {
    const s = parseBooths([
      { id: 'main', name: 'A' },
      { id: 'main', name: 'B' },
      { id: 'booth2', name: 'C' },
    ])
    expect(s).toHaveLength(3)
    expect(new Set(s.map((b) => b.id)).size).toBe(3)
  })
})

describe('first-run skip semantics', () => {
  test('save marks setup complete', () => {
    const next = applySetup(base, formOf({ siteName: 'My Booth' }))
    expect(next.setupComplete).toBe(true)
  })

  test('skip keeps business fields and marks complete', () => {
    const prev: BoothSettings = { ...base, siteName: 'My Booth', inquirePhone: '9185551234', setupComplete: false }
    const next = applySetup(prev, formOf({ action: 'skip', siteName: 'overwritten?' }))
    expect(next.setupComplete).toBe(true)
    expect(next.siteName).toBe('My Booth')
    expect(next.inquirePhone).toBe('9185551234')
  })

  test('re-save after skip does not reset business fields', () => {
    const skipped = applySetup({ ...base, siteName: 'My Booth' }, formOf({ action: 'skip' }))
    const next = applySetup(skipped, formOf({}))
    expect(next.siteName).toBe('My Booth')
  })
})

describe('linq preference gating', () => {
  test('ineligible until token, phone and sender are present', () => {
    expect(linqEligible({ ...base })).toBe(false)
    expect(linqEligible({ ...base, linqToken: 't', linqPhone: 'p' })).toBe(false)
    expect(linqEligible({ ...base, linqToken: 't', linqPhone: 'p', linqSender: 's' })).toBe(true)
  })

  test('linqEnabled defaults off and persists through the form', () => {
    expect(DEFAULT_BOOTH_SETTINGS.linqEnabled).toBe(false)
    const off = applySetup(base, formOf({ linqToken: 't', linqPhone: 'p', linqSender: 's' }))
    expect(off.linqEnabled).toBe(false)
    const on = applySetup(base, formOf({
      linqToken: 't', linqPhone: 'p', linqSender: 's', linqChat: 'chat-1', linqEnabled: '1',
    }))
    expect(on.linqEnabled).toBe(true)
    expect(on.linqChat).toBe('chat-1')
  })
})

describe('setupPage HTML', () => {
  const html = setupPage(base, 'Saved.')

  test('returns body-only HTML with multipart form to /admin/settings', () => {
    expect(html).not.toMatch(/<html/i)
    expect(html).not.toMatch(/<body/i)
    expect(html).toContain('action="/admin/settings"')
    expect(html).toContain('enctype="multipart/form-data"')
    expect(html).toContain('method="post"')
  })

  test('renders notice and first-run hint', () => {
    expect(html).toContain('Saved.')
    const firstRun = setupPage({ ...base, setupComplete: false })
    expect(firstRun.toLowerCase()).toContain('skip')
  })

  test('includes logo upload named logo, theme options and contact fields', () => {
    expect(html).toContain('name="logo"')
    expect(html).toContain('type="file"')
    expect(html).toContain('name="siteName"')
    expect(html).toContain('name="inquirePhone"')
    expect(html).toContain('name="theme"')
    for (const theme of ['default', 'cotton-candy', 'minty-funfair', 'lavender-ferris', 'peach-ribbon', 'carousel']) {
      expect(html).toContain(`data-theme-id="${theme}"`)
    }
  })

  test('advanced section is collapsed and holds GA + Linq credentials', () => {
    const start = html.indexOf('<details class="adv"')
    const details = html.slice(start, html.indexOf('</details>', start))
    expect(start).toBeGreaterThan(-1)
    expect(details).not.toContain('open')
    expect(details).toContain('name="gaShop"')
    expect(details).toContain('name="gaDealerId"')
    expect(details).toContain('name="gaPassword"')
    expect(details).toContain('name="linqToken"')
    expect(details).toContain('name="linqPhone"')
    expect(details).toContain('name="linqSender"')
    expect(details).toContain('name="linqChat"')
    expect(details).toContain('name="gaEnabled"')
  })

  test('linq checkbox gated until eligible', () => {
    expect(setupPage(base)).toMatch(/name="linqEnabled"[^>]*disabled/)
    const eligible = setupPage({ ...base, linqToken: 't', linqPhone: 'p', linqSender: 's', linqEnabled: true })
    expect(eligible).not.toMatch(/name="linqEnabled"[^>]*disabled/)
    expect(eligible).toMatch(/name="linqEnabled"[^>]*checked/)
  })

  test('secrets masked with no echo', () => {
    const withSecrets = setupPage({ ...base, gaPassword: 'hunter2', linqToken: 'tok123' })
    expect(withSecrets).not.toContain('hunter2')
    expect(withSecrets).not.toContain('tok123')
    for (const name of ['gaPassword', 'secondGaPassword', 'linqToken']) {
      const idx = withSecrets.indexOf(`name="${name}"`)
      const tag = withSecrets.slice(Math.max(0, idx - 120), idx)
      expect(tag).toContain('type="password"')
    }
  })

  test('links to push settings and backup download', () => {
    expect(html).toContain('href="/admin/more"')
    expect(html).toContain('href="/admin/backups"')
  })

  test('offers skip along with save', () => {
    expect(html).toContain('value="skip"')
    expect(html).toContain('value="save"')
  })

  test('renders three booths with stable hidden ids', () => {
    expect(html).toContain('name="booth_0_id"')
    expect(html).toContain('name="booth_2_id"')
    expect(html).toContain('value="main"')
  })

  test('escapes user values and leaks no old-shop defaults', () => {
    const nasty = setupPage({ ...base, siteName: 'A"B & <script>' }, 'ok')
    expect(nasty).not.toContain('A"B & <script>')
    expect(nasty).toContain('&lt;script&gt;')
    const dump = setupPage({ ...base, setupComplete: true })
    for (const marker of OLD_SHOP_MARKERS) expect(dump).not.toContain(marker)
  })
})

describe('settingsFromForm (worker legacy shape)', () => {
  test('applies posted fields over existing', () => {
    const next = settingsFromForm({
      siteName: 'Vintage Corner Antiques',
      theme: 'minty-funfair',
      booth_0_id: '',
      booth_0_name: 'My Booth',
      booth_0_commission: '12.5',
      booth_0_rent: '40',
      booth_0_plainLabel: '1',
    }, base)
    expect(next.siteName).toBe('Vintage Corner Antiques')
    expect(next.theme).toBe('minty-funfair')
    expect(next.booths[0]!.id).toBe('main')
    expect(next.booths[0]!.labelTemplate).toBe('plain')
    expect(next.booths[0]!.commissionPercent).toBe(12.5)
    expect(next.booths[0]!.monthlyRentDollars).toBe(40)
  })

  test('absent fields preserve existing (no reset to defaults)', () => {
    const prev: BoothSettings = { ...base, siteName: 'Keep me', logoKey: 'img/1.png', startMonth: '2026-02' }
    const next = settingsFromForm({}, prev)
    expect(next.siteName).toBe('Keep me')
    expect(next.logoKey).toBe('img/1.png')
    expect(next.startMonth).toBe('2026-02')
  })

  test('top-level gaShop/gaDealerId still flow into the primary booth', () => {
    const next = settingsFromForm({ gaShop: 'MAIN SHOP', gaDealerId: '77' }, base)
    expect(next.booths[0]!.gaShop).toBe('MAIN SHOP')
    expect(next.booths[0]!.gaDealerId).toBe('77')
  })
})

describe('misc preserved helpers', () => {
  test('labelCodesFromSettings has no old-shop fallbacks', () => {
    expect(labelCodesFromSettings(base)).toEqual({ left: '', right: '' })
    expect(labelCodesFromSettings({ ...base, gaDealerId: '77', boothCodes: ['77', '88'] })).toEqual({ left: '77', right: '88' })
  })

  test('brandLogoUrl falls back to static logo', () => {
    expect(brandLogoUrl({ ...base, logoKey: null })).toBe('/logo.png')
    expect(brandLogoUrl({ ...base, logoKey: 'img/1.png' })).toBe('/brand/logo')
  })

  test('boothsFromFormFields keeps ids for all three slots', () => {
    const slots = boothsFromFormFields({ booth_1_name: 'Annex' }, { booths: DEFAULT_BOOTHS })
    expect(slots.map((b) => b.id)).toEqual(['main', 'booth2', 'booth3'])
    expect(slots[1]!.name).toBe('Annex')
  })

  test('commissionDefaultNote documents fallback', () => {
    expect(commissionDefaultNote()).toContain('unset')
    expect(commissionForBooth(null)).toBe(0)
  })
})