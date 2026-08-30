import { Hono } from 'hono'
import { existsSync, mkdtempSync, rmSync, readdirSync, statSync } from 'fs'
import { join } from 'path'
import { tmpdir } from 'os'
import {
  checkPassword,
  clearAuthCookie,
  isAuthed,
  setAuthCookie,
} from './auth'
import { config, dbPath } from './config'
import {
  addImages,
  createItem,
  centsToDollars,
  deleteItem,
  distinctSellers,
  distinctTypes,
  allTypeChips,
  renameItemType,
  clearItemType,
  pinType,
  unpinType,
  listPinnedTypes,
  dollarsToCents,
  getCounts,
  getDb,
  getItem,
  listItems,
  markInStock,
  markSold,
  markSoldBulk,
  searchSuggestNames,
  setBulkBooth,
  nextSku,
  removeImage,
  soldStats,
  updateItem,
  checkpointDb,
} from './db'
import { deleteImage, imagePath, saveImage } from './images'
import {
  adminHome,
  adminStockPage,
  itemFormPage,
  loginPage,
  morePage,
  payoutsPage,
  pnlPage,
  publicGallery,
  publicItem,
  qrPage,
  soldPage,
} from './ui'
import type { ItemInput } from './types'
import { buildMonthlyPnlPdf, buildConsignorSlipPdf } from './pnl-pdf'
import { buildPayoutRows, formatPayoutCsv, lastMonths, monthLabel, payoutTotals, normalizeSearchQuery, safeBackHref, computePnl, formatPnlCsv, buildConsignorSlip, formatConsignorSlipText, type MileageRateMode, type OverheadSplitMode } from './format'

type Vars = { flash?: { type: 'ok' | 'err' | 'info'; msg: string } }

export const app = new Hono<{ Variables: Vars }>()

// Staging-only: rewrite root-absolute URLs to include base path for reverse proxy
const B = config.basePath
if (B) {
  app.use('*', async (c, next) => {
    await next()
    const loc = c.res.headers.get('Location')
    if (loc && loc.startsWith('/')) {
      c.res.headers.set('Location', B + loc)
    }
    const ct = c.res.headers.get('Content-Type') || ''
    if (ct.includes('text/html')) {
      const body = await c.res.text()
      const rewritten = body
        .replace(/(href=")\/(?!\/)/g, `$1${B}/`)
        .replace(/(action=")\/(?!\/)/g, `$1${B}/`)
        .replace(/(src=")\/(?!\/)/g, `$1${B}/`)
      const headers = new Headers(c.res.headers)
      headers.delete('Content-Length')
      c.res = new Response(rewritten, { status: c.res.status, headers })
    }
  })
}

function html(c: any, body: string, status = 200) {
  return c.html(body, status)
}

function requireAdmin(c: any): boolean {
  return isAuthed(c)
}

function parseItemForm(form: FormData): { input: ItemInput; error?: string } {
  const name = String(form.get('name') || '').trim()
  if (!name) return { input: { name: '', price_cents: 0 }, error: 'Name is required' }

  const priceRaw = String(form.get('price') || '').trim()
  const price_cents = dollarsToCents(priceRaw)
  if (!priceRaw || price_cents <= 0) return { input: { name, price_cents: 0 }, error: 'Enter a valid price' }

  const costRaw = String(form.get('cost_cents') || form.get('cost') || '').trim()
  const cost_cents = costRaw ? dollarsToCents(costRaw) : null

  const starsRaw = form.get('condition_stars')
  const condition_stars = starsRaw != null && String(starsRaw) !== '' ? Number(starsRaw) : null

  const skuRaw = String(form.get('sku') || '').trim()
  const sku = skuRaw ? Number(skuRaw) : null

  const seller = String(form.get('seller') || '').trim() || null
  const item_type = String(form.get('item_type') || '').trim() || null
  const year = String(form.get('year') || '').trim() || null
  const description = String(form.get('description') || '').trim() || null
  const notes = String(form.get('notes') || '').trim() || null
  const in_booth = form.get('in_booth') === '1' || form.get('in_booth') === 'on'

  return {
    input: {
      name,
      price_cents,
      cost_cents,
      condition_stars: condition_stars && condition_stars >= 1 && condition_stars <= 5 ? condition_stars : null,
      sku: sku != null && !Number.isNaN(sku) ? sku : null,
      seller,
      item_type,
      year,
      description,
      notes,
      in_booth,
    },
  }
}


async function collectPhotoKeys(form: FormData): Promise<string[]> {
  const files: File[] = []
  // Collect ALL files under either "photo" or "photos" (HTML input[multiple] may use either)
  for (const val of form.getAll('photo')) {
    if (val instanceof File && val.size > 0) files.push(val)
  }
  for (const val of form.getAll('photos')) {
    if (val instanceof File && val.size > 0) files.push(val)
  }
  const keys: string[] = []
  for (const f of files) keys.push(await saveImage(f))
  return keys
}

// ---------- Public ----------
app.get('/', (c) => {
  const q = normalizeSearchQuery(c.req.query('q'))
  const in_booth = c.req.query('in_booth') || ''
  const item_type = c.req.query('item_type') || ''
  const sortRaw = c.req.query('sort') || 'newest'
  const sort = (['newest', 'oldest', 'price_asc', 'price_desc', 'name'] as const).includes(sortRaw as any)
    ? (sortRaw as 'newest' | 'oldest' | 'price_asc' | 'price_desc' | 'name')
    : 'newest'
  const items = listItems({
    status: 'in_stock',
    q: q || undefined,
    in_booth: in_booth === '1' ? true : in_booth === '0' ? false : null,
    item_type: item_type || null,
    sort,
    limit: 500,
  })
  return html(
    c,
    publicGallery({
      items,
      q,
      in_booth,
      item_type,
      sort,
      types: distinctTypes(),
    }),
  )
})

app.get('/item/:id', (c) => {
  const item = getItem(c.req.param('id'))
  if (!item || item.status !== 'in_stock') {
    return html(c, publicGallery({ items: [], q: '', in_booth: '', item_type: '', types: [] }).replace(
      'Nothing listed right now. Check back soon!',
      'That item is no longer available.',
    ), 404)
  }
  const back = safeBackHref(c.req.query('back'), '/')
  return html(c, publicItem(item, back))
})

app.get('/images/:key', async (c) => {
  const key = c.req.param('key').replace(/[^a-zA-Z0-9._-]/g, '')
  const path = imagePath(key)
  if (!existsSync(path)) return c.notFound()
  const file = Bun.file(path)
  const ext = key.split('.').pop()?.toLowerCase()
  const type =
    ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : ext === 'gif' ? 'image/gif' : 'image/jpeg'
  return new Response(file, {
    headers: {
      'Content-Type': type,
      'Cache-Control': 'public, max-age=31536000, immutable',
    },
  })
})

app.get('/health', (c) => c.json({ ok: true, service: 'booth', ts: Date.now() }))

// ---------- Admin auth ----------
app.get('/admin/login', (c) => {
  if (requireAdmin(c)) return c.redirect('/admin')
  return html(c, loginPage())
})

app.post('/admin/login', async (c) => {
  const form = await c.req.formData()
  const password = String(form.get('password') || '')
  if (!checkPassword(password)) {
    return html(c, loginPage('Wrong password'), 401)
  }
  setAuthCookie(c)
  return c.redirect('/admin')
})

app.post('/admin/logout', (c) => {
  clearAuthCookie(c)
  return c.redirect('/admin/login')
})

function guard(c: any) {
  if (!requireAdmin(c)) {
    return c.redirect('/admin/login')
  }
  return null
}
// ---------- Admin pages ----------
function flashFromQuery(c: any): { type: 'ok' | 'err' | 'info'; msg: string } | undefined {
  const saved = c.req.query('saved')
  if (!saved) return undefined
  const path = c.req.path || ''
  if (saved === 'sold') return { type: 'ok', msg: 'Marked sold — removed from public site.' }
  if (saved === 'type_renamed') return { type: 'ok', msg: `Type renamed on ${c.req.query('n') || '0'} item(s).` }
  if (saved === 'type_deleted') return { type: 'ok', msg: `Type cleared from ${c.req.query('n') || '0'} item(s). Items were not deleted.` }
  if (saved === 'type_bad') return { type: 'err', msg: 'Please provide a Type value.' }
  if (saved === 'type_same') return { type: 'info', msg: 'The Type is already named that.' }
  if (saved === 'bulk_sold') return { type: 'ok', msg: `Marked ${c.req.query('n') || '0'} item(s) sold — removed from public site.` }
  if (saved === 'bulk_booth') return { type: 'ok', msg: `${c.req.query('m') === 'in' ? 'Moved to' : 'Moved out of'} booth: ${c.req.query('n') || '0'} item(s).` }
  if (saved === 'bulk_empty') return { type: 'info', msg: 'Select at least one item first.' }
  if (saved === '1' && path.endsWith('/new')) return { type: 'ok', msg: 'Saved — add another.' }
  if (saved === '1' && path.includes('/stock')) return { type: 'ok', msg: 'Item added.' }
  if (saved === '1') return { type: 'ok', msg: 'Saved.' }
  return undefined
}

app.get('/admin', (c) => {
  const g = guard(c)
  if (g) return g
  const counts = getCounts()
  const recent = listItems({ status: 'all', limit: 12 })
  return html(c, adminHome(counts, recent, flashFromQuery(c)))
})
app.get('/admin/stock', (c) => {
  const g = guard(c)
  if (g) return g
  const q = normalizeSearchQuery(c.req.query('q'))
  const in_booth = c.req.query('in_booth') || ''
  const needs_photo = c.req.query('needs_photo') === '1'
  const seller = c.req.query('seller') || ''
  const item_type = c.req.query('item_type') || ''
  const items = listItems({
    status: 'in_stock',
    q: q || undefined,
    in_booth: in_booth === '1' ? true : in_booth === '0' ? false : null,
    needs_photo: needs_photo || undefined,
    seller: seller || null,
    item_type: item_type || null,
    limit: 500,
  })
  return html(
    c,
    adminStockPage({
      items,
      counts: getCounts(),
      q,
      in_booth,
      needs_photo,
      seller,
      item_type,
      sellers: distinctSellers(),
      types: allTypeChips(),
      pinnedTypes: listPinnedTypes(),
      suggestNames: searchSuggestNames(),
      flash: flashFromQuery(c),
    }),
  )
})

app.get('/admin/new', (c) => {
  const g = guard(c)
  if (g) return g
  return html(
    c,
    itemFormPage({
      mode: 'new',
      sellers: distinctSellers(),
      types: allTypeChips(),
      pinnedTypes: listPinnedTypes(),
      nextSku: nextSku(),
      flash: flashFromQuery(c),
    }),
  )
})

app.post('/admin/new', async (c) => {
  const g = guard(c)
  if (g) return g
  const form = await c.req.formData()
  const parsed = parseItemForm(form)
  if (parsed.error) {
    return html(
      c,
      itemFormPage({
        mode: 'new',
        sellers: distinctSellers(),
        types: allTypeChips(),
      pinnedTypes: listPinnedTypes(),
        nextSku: nextSku(),
        error: parsed.error,
      }),
      400,
    )
  }
  const keys = await collectPhotoKeys(form)
  const item = createItem({ ...parsed.input, image_key: keys[0] ?? null })
  // createItem already stores keys[0] in item_images; append any extras
  if (keys.length > 1) addImages(item.id, keys.slice(1))
  const intent = String(form.get('intent') || 'done')
  // "Save & add next" returns to a fresh Add form (the batch-photographing loop).
  // "Save & done" goes to the dashboard.
  if (intent === 'next') return c.redirect('/admin/new?saved=1')
  return c.redirect('/admin?saved=1')
})

app.get('/admin/item/:id', (c) => {
  const g = guard(c)
  if (g) return g
  const item = getItem(c.req.param('id'))
  if (!item) return c.redirect('/admin/stock')
  const backHref = safeBackHref(c.req.query('back'), '/admin/stock')
  return html(
    c,
    itemFormPage({
      mode: 'edit',
      item,
      sellers: distinctSellers(),
      types: allTypeChips(),
      pinnedTypes: listPinnedTypes(),
      nextSku: nextSku(),
      backHref,
      flash: flashFromQuery(c),
    }),
  )
})

app.post('/admin/item/:id', async (c) => {
  const g = guard(c)
  if (g) return g
  const id = c.req.param('id')
  const existing = getItem(id)
  if (!existing) return c.redirect('/admin/stock')

  const form = await c.req.formData()
  const parsed = parseItemForm(form)
  if (parsed.error) {
    return html(
      c,
      itemFormPage({
        mode: 'edit',
        item: existing,
        sellers: distinctSellers(),
        types: allTypeChips(),
      pinnedTypes: listPinnedTypes(),
        nextSku: nextSku(),
        error: parsed.error,
      }),
      400,
    )
  }

  const keys = await collectPhotoKeys(form)
  if (keys.length) addImages(id, keys)
  const updated = updateItem(id, { ...parsed.input })
  // After Save changes → dashboard so she sees it worked
  return c.redirect('/admin?saved=1')
})

app.post('/admin/item/:id/sold', async (c) => {
  const g = guard(c)
  if (g) return g
  markSold(c.req.param('id'))
  return c.redirect('/admin/sold?saved=sold')
})

app.post('/admin/item/:id/restock', async (c) => {
  const g = guard(c)
  if (g) return g
  markInStock(c.req.param('id'))
  return c.redirect(`/admin/item/${c.req.param('id')}`)
})

app.post('/admin/item/:id/delete', async (c) => {
  const g = guard(c)
  if (g) return g
  const result = deleteItem(c.req.param('id'))
  if (result) {
    for (const k of result.imageKeys) await deleteImage(k)
  }
  return c.redirect('/admin/stock')
})

// Rename a Type across every item that has it (merge; fixes misspellings).
// Items are NOT deleted — only the label changes.
app.post('/admin/types/rename', async (c) => {
  const g = guard(c)
  if (g) return g
  const form = await c.req.formData()
  const ajax = String(form.get('ajax') || '') === '1'
  const oldType = String(form.get('old_type') || '').trim()
  const newType = String(form.get('new_type') || '').trim()
  const fail = (code: string) =>
    ajax ? c.json({ ok: false, error: code }, 400) : c.redirect(`/admin/stock?saved=${code}`)
  if (!oldType || !newType) return fail('type_bad')
  if (oldType === newType) return fail('type_same')
  const n = renameItemType(oldType, newType)
  if (ajax) return c.json({ ok: true, action: 'renamed', n, oldType, newType })
  return c.redirect(`/admin/stock?saved=type_renamed&n=${n}`)
})

// Clear a Type from every item that has it (does NOT delete the items).
app.post('/admin/types/delete', async (c) => {
  const g = guard(c)
  if (g) return g
  const form = await c.req.formData()
  const ajax = String(form.get('ajax') || '') === '1'
  const type = String(form.get('type') || '').trim()
  if (!type) {
    return ajax ? c.json({ ok: false, error: 'type_bad' }, 400) : c.redirect('/admin/stock?saved=type_bad')
  }
  const n = clearItemType(type)
  if (ajax) return c.json({ ok: true, action: 'cleared', n, type })
  return c.redirect(`/admin/stock?saved=type_deleted&n=${n}`)
})

// Pin / unpin a Type so it stays as a chip even at 0 items.
app.post('/admin/types/pin', async (c) => {
  const g = guard(c)
  if (g) return g
  const form = await c.req.formData()
  const ajax = String(form.get('ajax') || '') === '1'
  const type = String(form.get('type') || '').trim()
  if (!type) return ajax ? c.json({ ok: false, error: 'type_bad' }, 400) : c.redirect('/admin/stock?saved=type_bad')
  const pinned = pinType(type)
  if (ajax) return c.json({ ok: true, action: 'pinned', type, pinned })
  return c.redirect('/admin/stock?saved=type_pinned')
})
app.post('/admin/types/unpin', async (c) => {
  const g = guard(c)
  if (g) return g
  const form = await c.req.formData()
  const ajax = String(form.get('ajax') || '') === '1'
  const type = String(form.get('type') || '').trim()
  if (!type) return ajax ? c.json({ ok: false, error: 'type_bad' }, 400) : c.redirect('/admin/stock?saved=type_bad')
  const pinned = unpinType(type)
  if (ajax) return c.json({ ok: true, action: 'unpinned', type, pinned })
  return c.redirect('/admin/stock?saved=type_unpinned')
})

// Bulk: mark multiple in-stock items sold.
app.post('/admin/stock/bulk-sold', async (c) => {
  const g = guard(c)
  if (g) return g
  const form = await c.req.formData()
  const ids = (form.getAll('ids') as string[]).map((s) => String(s).trim()).filter(Boolean)
  if (!ids.length) return c.redirect('/admin/stock?saved=bulk_empty')
  const n = markSoldBulk(ids)
  return c.redirect(`/admin/stock?saved=bulk_sold&n=${n}`)
})

// Bulk: set in_booth (1 or 0) for selected items.
app.post('/admin/stock/bulk-booth', async (c) => {
  const g = guard(c)
  if (g) return g
  const form = await c.req.formData()
  const ids = (form.getAll('ids') as string[]).map((s) => String(s).trim()).filter(Boolean)
  const inBooth = String(form.get('in_booth') || '') === '1'
  if (!ids.length) return c.redirect('/admin/stock?saved=bulk_empty')
  const n = setBulkBooth(ids, inBooth)
  return c.redirect(`/admin/stock?saved=bulk_booth&n=${n}&m=${inBooth ? 'in' : 'out'}`)
})

app.post('/admin/item/:id/photo/:imageId/delete', async (c) => {
  const g = guard(c)
  if (g) return g
  const itemId = c.req.param('id')
  const imageId = c.req.param('imageId')
  const removed = removeImage(imageId)
  if (removed) await deleteImage(removed.image_key)
  return c.redirect(`/admin/item/${itemId}?saved=1`)
})

app.get('/admin/sold', (c) => {
  const g = guard(c)
  if (g) return g
  const monthRaw = c.req.query('month')
  const months = lastMonths(24)
  const current = monthRaw === undefined
    ? (months[0] || '')
    : (monthRaw === '' ? '' : (months.includes(monthRaw) ? monthRaw : (months[0] || '')))

  const monthStats = soldStats(current || undefined)
  const totalStats = current ? soldStats(undefined) : monthStats

  return html(c, soldPage({
    monthStats,
    totalStats,
    months,
    month: current,
    commissionPercent: config.commissionPercent,
    flash: flashFromQuery(c),
  }))
})

app.get('/admin/more', (c) => {
  const g = guard(c)
  if (g) return g
  return html(c, morePage())
})

// Seller payouts page — per-seller gross/commission/net by month with paid tracking.
app.get('/admin/payouts', (c) => {
  const g = guard(c)
  if (g) return g
  const monthRaw = c.req.query('month')
  const seller = c.req.query('seller') || ''
  const months = lastMonths(24)
  const current = monthRaw === undefined || monthRaw === null
    ? (months[0] || '')
    : (monthRaw === '' ? '' : (months.includes(monthRaw) ? monthRaw : (months[0] || '')))
  const stats = soldStats(current || undefined)
  const summary = computePnl(stats.items, {
    monthKey: current,
    boothRentDollars: 68,
    milesPerWeek: 64,
    mileageMode: 'fair',
    splitMode: 'half',
    commissionPercent: config.commissionPercent,
  })
  const rows = buildPayoutRows(stats.items, config.commissionPercent, seller, summary.totalOverheadCents, summary.totalGrossCents, 'half')
  const totals = payoutTotals(rows)
  const sellers = Object.keys(stats.bySeller).sort()
  const slip = seller ? buildConsignorSlip(seller, stats.items, current || undefined) : null
  const todayDate = new Date().toISOString().slice(0, 10)

  return html(c, payoutsPage({
    rows,
    totals,
    months,
    month: current,
    sellers,
    seller,
    commissionPercent: config.commissionPercent,
    summary,
    slip,
    todayDate,
    flash: flashFromQuery(c),
  }))
})

// Mark items as paid.
app.post('/admin/payouts/mark-paid', async (c) => {
  const g = guard(c)
  if (g) return g
  const form = await c.req.formData()
  const seller = String(form.get('seller') || '')
  const month = String(form.get('month') || '')
  const paidDateRaw = String(form.get('paid_date') || '')
  const ids = form.getAll('ids').map((v) => String(v)).filter(Boolean)
  
  if (!ids.length) {
    return c.redirect(`/admin/payouts?month=${encodeURIComponent(month)}&seller=${encodeURIComponent(seller)}&saved=empty`)
  }

  let paidAt = Date.now()
  if (paidDateRaw && /^\d{4}-\d{2}-\d{2}$/.test(paidDateRaw)) {
    const [y, m, d] = paidDateRaw.split('-').map(Number)
    paidAt = Date.UTC(y, m - 1, d, 12, 0, 0)
  }

  const d = getDb()
  const ph = ids.map(() => '?').join(',')
  d.query(`UPDATE items SET paid_at = ?, updated_at = ? WHERE id IN (${ph})`).run(paidAt, Date.now(), ...ids)
  checkpointDb()

  return c.redirect(`/admin/payouts?month=${encodeURIComponent(month)}&seller=${encodeURIComponent(seller)}&saved=paid`)
})

// Unmark items as paid.
app.post('/admin/payouts/unmark-paid', async (c) => {
  const g = guard(c)
  if (g) return g
  const form = await c.req.formData()
  const seller = String(form.get('seller') || '')
  const month = String(form.get('month') || '')
  const ids = form.getAll('ids').map((v) => String(v)).filter(Boolean)
  if (ids.length) {
    const d = getDb()
    const ph = ids.map(() => '?').join(',')
    d.query(`UPDATE items SET paid_at = NULL, updated_at = ? WHERE id IN (${ph})`).run(Date.now(), ...ids)
    checkpointDb()
  }
  return c.redirect(`/admin/payouts?month=${encodeURIComponent(month)}&seller=${encodeURIComponent(seller)}`)
})

// Consignor Slip PDF.
app.get('/admin/payouts/slip.pdf', async (c) => {
  const g = guard(c)
  if (g) return g
  const seller = c.req.query('seller') || ''
  const month = c.req.query('month') || ''
  if (!seller) return c.text('Seller required', 400)
  const stats = soldStats(month || undefined)
  const slip = buildConsignorSlip(seller, stats.items, month || undefined)
  const pdfBytes = await buildConsignorSlipPdf(slip)
  const name = `slip-${seller}-${month || 'alltime'}.pdf`
  const ab = pdfBytes.buffer.slice(pdfBytes.byteOffset, pdfBytes.byteOffset + pdfBytes.byteLength) as ArrayBuffer
  return new Response(ab, {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${name}"`,
    },
  })
})

// Profit & Loss + Tax Shield page.
app.get('/admin/pnl', (c) => {
  const g = guard(c)
  if (g) return g
  const monthRaw = c.req.query('month')
  const modeRaw = (c.req.query('mode') || 'fair') as MileageRateMode
  const splitRaw = (c.req.query('split') || 'half') as OverheadSplitMode
  const rentRaw = Number(c.req.query('rent')) || 66
  const milesRaw = Number(c.req.query('miles')) || 64
  const months = lastMonths(24)
  const current = monthRaw === undefined || monthRaw === null
    ? (months[0] || '')
    : (monthRaw === '' ? '' : (months.includes(monthRaw) ? monthRaw : (months[0] || '')))
  
  const stats = soldStats(current || undefined)
  const summary = computePnl(stats.items, {
    monthKey: current,
    boothRentDollars: rentRaw,
    milesPerWeek: milesRaw,
    mileageMode: modeRaw,
    splitMode: splitRaw,
    commissionPercent: config.commissionPercent,
  })
  return html(c, pnlPage({
    summary,
    months,
    month: current,
    boothRentDollars: rentRaw,
    milesPerWeek: milesRaw,
    mileageMode: modeRaw,
    splitMode: splitRaw,
    flash: flashFromQuery(c),
  }))
})

// P&L CSV Download.
app.get('/admin/pnl/download', (c) => {
  const g = guard(c)
  if (g) return g
  const month = c.req.query('month') || ''
  const modeRaw = (c.req.query('mode') || 'fair') as MileageRateMode
  const splitRaw = (c.req.query('split') || 'half') as OverheadSplitMode
  const rentRaw = Number(c.req.query('rent')) || 66
  const milesRaw = Number(c.req.query('miles')) || 64
  const months = lastMonths(24)
  const current = month && months.includes(month) ? month : ''
  const stats = soldStats(current || undefined)
  const summary = computePnl(stats.items, {
    monthKey: current,
    boothRentDollars: rentRaw,
    milesPerWeek: milesRaw,
    mileageMode: modeRaw,
    splitMode: splitRaw,
    commissionPercent: config.commissionPercent,
  })
  const csv = formatPnlCsv(summary)
  const name = `pnl-${current || 'alltime'}.csv`
  return c.text(csv, 200, {
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename="${name}"`,
  })
})

// Monthly P&L Report PDF Download.
app.get('/admin/pnl/report.pdf', async (c) => {
  const g = guard(c)
  if (g) return g
  const month = c.req.query('month') || ''
  const modeRaw = (c.req.query('mode') || 'fair') as MileageRateMode
  const splitRaw = (c.req.query('split') || 'half') as OverheadSplitMode
  const rentRaw = Number(c.req.query('rent')) || 68
  const milesRaw = Number(c.req.query('miles')) || 64
  const months = lastMonths(24)
  const current = month && months.includes(month) ? month : ''
  const stats = soldStats(current || undefined)
  const summary = computePnl(stats.items, {
    monthKey: current,
    boothRentDollars: rentRaw,
    milesPerWeek: milesRaw,
    mileageMode: modeRaw,
    splitMode: splitRaw,
    commissionPercent: config.commissionPercent,
  })
  const pdfBytes = await buildMonthlyPnlPdf(summary)
  const name = `pnl-report-${current || 'alltime'}.pdf`
  const ab = pdfBytes.buffer.slice(pdfBytes.byteOffset, pdfBytes.byteOffset + pdfBytes.byteLength) as ArrayBuffer
  return new Response(ab, {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${name}"`,
    },
  })
})

// Payout CSV download.
app.get('/admin/payouts/download', (c) => {
  const g = guard(c)
  if (g) return g
  const month = c.req.query('month') || ''
  const seller = c.req.query('seller') || ''
  const months = lastMonths(24)
  const current = month && months.includes(month) ? month : ''
  const stats = soldStats(current || undefined)
  const rows = buildPayoutRows(stats.bySeller, config.commissionPercent, seller)
  const totals = payoutTotals(rows)
  const csv = formatPayoutCsv(rows, totals, monthLabel(current))
  const name = `payouts-${current || 'alltime'}${seller ? `-${seller.replace(/[^A-Za-z0-9_-]/g, '')}` : ''}.csv`
  return c.text(csv, 200, {
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename="${name}"`,
  })
})

app.get('/admin/qr', (c) => {
  const g = guard(c)
  if (g) return g
  const host = c.req.header('x-forwarded-host') || c.req.header('host') || `localhost:${config.port}`
  const proto = c.req.header('x-forwarded-proto') || 'http'
  const url = `${proto}://${host}/`
  return html(c, qrPage(url))
})


app.get('/admin/backup.zip', async (c) => {
  const g = guard(c)
  if (g) return g
  checkpointDb()
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
  const tmp = mkdtempSync(join(tmpdir(), 'booth-backup-'))
  const zipPath = join(tmp, `booth-backup-${stamp}.zip`)
  try {
    const args = ['-r', zipPath, 'booth.db']
    // Prefer WAL-checkpointed main db; include wal/shm if present
    const dataDir = config.dataDir
    const imagesDir = config.imagesDir
    const schemaPath = join(config.root, 'schema.sql')
    const files: string[] = []
    if (existsSync(dbPath)) files.push(dbPath)
    for (const extra of ['booth.db-wal', 'booth.db-shm']) {
      const p = join(dataDir, extra)
      if (existsSync(p)) files.push(p)
    }
    const proc = Bun.spawn({
      cmd: [
        'zip', '-q', '-j', zipPath,
        ...files,
        ...(existsSync(schemaPath) ? [schemaPath] : []),
      ],
      stdout: 'pipe',
      stderr: 'pipe',
    })
    await proc.exited
    // Add images folder preserving names under images/
    if (existsSync(imagesDir)) {
      const proc2 = Bun.spawn({
        cmd: ['zip', '-q', '-r', zipPath, 'images', '-x', 'images/.gitkeep'],
        cwd: config.root,
        stdout: 'pipe',
        stderr: 'pipe',
      })
      await proc2.exited
    }
    const bytes = await Bun.file(zipPath).arrayBuffer()
    return new Response(bytes, {
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="booth-backup-${stamp}.zip"`,
        'Cache-Control': 'no-store',
      },
    })
  } finally {
    try { rmSync(tmp, { recursive: true, force: true }) } catch {}
  }
})

app.get('/admin/export.csv', (c) => {
  const g = guard(c)
  if (g) return g
  const items = listItems({ status: 'all', limit: 10000 })
  const header = [
    'sku',
    'name',
    'item_type',
    'year',
    'condition_stars',
    'price',
    'cost',
    'in_booth',
    'seller',
    'status',
    'sold_at',
    'notes',
  ]
  const lines = [header.join(',')]
  for (const it of items) {
    const row = [
      it.sku ?? '',
      csv(it.name),
      csv(it.item_type || ''),
      csv(it.year || ''),
      it.condition_stars ?? '',
      centsToDollars(it.price_cents),
      it.cost_cents != null ? centsToDollars(it.cost_cents) : '',
      it.in_booth ? 'TRUE' : 'FALSE',
      csv(it.seller || ''),
      it.status,
      it.sold_at ? new Date(it.sold_at).toISOString().slice(0, 10) : '',
      csv(it.notes || ''),
    ]
    lines.push(row.join(','))
  }
  return new Response(lines.join('\n'), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="booth-inventory.csv"',
    },
  })
})

function csv(s: string): string {
  if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`
  return s
}
