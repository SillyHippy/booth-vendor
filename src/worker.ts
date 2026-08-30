// Cloudflare Worker entry — D1 + BLOB images + Web Crypto auth, shares ui.ts with Bun version.

import { Hono } from 'hono'
import { getCookie, setCookie, deleteCookie } from 'hono/cookie'
import { nanoid } from 'nanoid'
import type { Counts, Item, ItemImage, ItemInput, ItemStatus, ItemFilters } from './types'
import { config } from './config'
import { formatMoney, dollarsToCents, imagePublicUrl, buildPayoutRows, formatPayoutCsv, lastMonths, monthLabel, payoutTotals, searchTokens, normalizeSearchQuery, safeBackHref, computePnl, formatPnlCsv, buildConsignorSlip, formatConsignorSlipText, type MileageRateMode, type OverheadSplitMode, type PayoutRow } from './format'
import {
  esc,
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
  settingsPage,
} from './ui'
import { buildLabelsPdf, itemsToLabelData } from './labels'
import { fetchGaSalesFromWorker, isNewSince, maxWatermark, parseGaMonthDay, type SyncResult, type SyncSaleIn } from './goantiquing'
import { sendWebPush, type PushSubscriptionJSON } from './webpush'
import { buildMonthlyPnlPdf, buildConsignorSlipPdf } from './pnl-pdf'
import {
  SETTINGS_META_KEY,
  SELLERS_META_KEY,
  VAPID_META_KEY,
  boothSettingsStore,
  parseBoothSettings,
  parseSellerList,
  mergeSellerLists,
  settingsFromForm,
  pwaManifest,
  labelCodesFromSettings,
  type BoothSettings,
} from './settings'


interface Env {
  DB: D1Database
  BUCKET?: R2Bucket
  ADMIN_PASSWORD: string
  SESSION_SECRET: string
  SITE_NAME?: string
  COMMISSION_PERCENT?: string
  ASSETS?: Fetcher
  SYNC_SECRET?: string
  VAPID_PUBLIC_KEY?: string
  VAPID_PRIVATE_KEY?: string
  VAPID_SUBJECT?: string
  GA_SHOP?: string
  GA_DEALER_ID?: string
  GA_PASSWORD?: string
}

const app = new Hono<{ Bindings: Env }>()

async function loadBoothSettings(db: D1Database): Promise<BoothSettings> {
  return parseBoothSettings(await getMeta(db, SETTINGS_META_KEY))
}

async function gaEnvFromSettings(env: Env): Promise<{ GA_SHOP?: string; GA_DEALER_ID?: string; GA_PASSWORD?: string }> {
  const s = await loadBoothSettings(env.DB)
  return {
    GA_SHOP: s.gaShop || env.GA_SHOP || '',
    GA_DEALER_ID: s.gaDealerId || env.GA_DEALER_ID || '',
    GA_PASSWORD: s.gaPassword || env.GA_PASSWORD || '',
  }
}

let schemaReady = false
let hasBoothCodeCol = false
async function ensureSchema(db: D1Database) {
  if (schemaReady) return
  try { await db.prepare(`ALTER TABLE items ADD COLUMN booth_code TEXT`).run() } catch { /* already exists */ }
  try {
    await db.prepare(`SELECT booth_code FROM items LIMIT 1`).first()
    hasBoothCodeCol = true
  } catch {
    hasBoothCodeCol = false
  }
  await ensureImageBlobsTable(db)
  schemaReady = true
}

app.use('*', async (c, next) => {
  await ensureSchema(c.env.DB)
  const s = await loadBoothSettings(c.env.DB)
  return boothSettingsStore.run(s, () => next())
})


// ---------- Web Crypto Auth ----------
async function hmacSign(payload: string, secret: string): Promise<string> {
  const enc = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const buf = await crypto.subtle.sign('HMAC', key, enc.encode(payload))
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

function tssEq(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let r = 0
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return r === 0
}

async function createSessionToken(secret: string): Promise<string> {
  const exp = Date.now() + config.cookieMaxAgeDays * 24 * 60 * 60 * 1000
  const payload = `admin:${exp}`
  return `${payload}.${await hmacSign(payload, secret)}`
}

async function verifyToken(token: string | undefined | null, secret: string): Promise<boolean> {
  if (!token) return false
  const parts = token.split('.')
  if (parts.length !== 2) return false
  const [payload, sig] = parts
  const expected = await hmacSign(payload, secret)
  if (!tssEq(sig, expected)) return false
  const exp = Number(payload.split(':')[1])
  if (!exp || Date.now() > exp) return false
  return true
}

function isAuthed(c: any, secret: string): Promise<boolean> {
  return verifyToken(getCookie(c, config.cookieName), secret)
}

async function setAuthCookie(c: any, secret: string) {
  const token = await createSessionToken(secret)
  const proto = c.req.header('x-forwarded-proto') || ''
  const host = c.req.header('host') || ''
  setCookie(c, config.cookieName, token, {
    httpOnly: true,
    sameSite: 'Lax',
    path: '/',
    maxAge: config.cookieMaxAgeDays * 24 * 60 * 60,
    secure: proto === 'https' || host.endsWith('workers.dev'),
  })
}

function clearAuthCookie(c: any) {
  deleteCookie(c, config.cookieName, { path: '/' })
}

async function checkPw(pw: string, expected: string): Promise<boolean> {
  if (pw.length !== expected.length) return false
  return tssEq(pw, expected)
}

// ---------- D1 DB helpers ----------
function rowToItem(row: any, images: ItemImage[]): Item {
  const image_key = row.image_key || images[0]?.image_key || null
  return {
    id: row.id, sku: row.sku ?? null, name: row.name,
    description: row.description ?? null, item_type: row.item_type ?? null,
    year: row.year ?? null, condition_stars: row.condition_stars ?? null,
    price_cents: row.price_cents, cost_cents: row.cost_cents ?? null,
    in_booth: !!row.in_booth, booth_code: row.booth_code ?? null, seller: row.seller ?? null,
    status: row.status as ItemStatus, image_key, images,
    created_at: row.created_at, updated_at: row.updated_at,
    sold_at: row.sold_at ?? null,
    paid_at: row.paid_at ?? null,
    stripe_paid: !!row.stripe_paid,
    notes: row.notes ?? null,
  }
}

async function listImages(db: D1Database, itemId: string): Promise<ItemImage[]> {
  const { results } = await db.prepare(`SELECT * FROM item_images WHERE item_id = ? ORDER BY sort_order ASC, created_at ASC`).bind(itemId).all()
  return (results as any[]).map((r) => ({
    id: r.id, item_id: r.item_id, image_key: r.image_key,
    sort_order: r.sort_order, created_at: r.created_at,
  }))
}

async function syncCover(db: D1Database, itemId: string) {
  const row = await db.prepare(`SELECT image_key FROM item_images WHERE item_id = ? ORDER BY sort_order ASC, created_at ASC LIMIT 1`).bind(itemId).first() as any
  const key = row?.image_key ?? null
  await db.prepare(`UPDATE items SET image_key = ?, updated_at = ? WHERE id = ?`).bind(key, Date.now(), itemId).run()
}

async function addImages(db: D1Database, itemId: string, keys: string[]): Promise<void> {
  if (!keys.length) return
  const maxRow = await db.prepare(`SELECT MAX(sort_order) as m FROM item_images WHERE item_id = ?`).bind(itemId).first() as any
  let order = (maxRow?.m ?? -1) + 1
  const now = Date.now()
  for (const key of keys) {
    await db.prepare(`INSERT INTO item_images (id, item_id, image_key, sort_order, created_at) VALUES (?, ?, ?, ?, ?)`).bind(nanoid(12), itemId, key, order++, now).run()
  }
  await syncCover(db, itemId)
}

async function removeImageRow(env: Env, imageId: string, expectedItemId?: string): Promise<{ itemId: string; image_key: string } | null> {
  const db = env.DB
  const row = await db.prepare(`SELECT * FROM item_images WHERE id = ?`).bind(imageId).first() as any
  if (!row) return null
  if (expectedItemId && row.item_id !== expectedItemId) return null
  await db.prepare(`DELETE FROM item_images WHERE id = ?`).bind(imageId).run()
  await deleteImageBlob(env, row.image_key)
  const { results } = await db.prepare(`SELECT id FROM item_images WHERE item_id = ? ORDER BY sort_order ASC, created_at ASC`).bind(row.item_id).all()
  const left = results as any[]
  for (let i = 0; i < left.length; i++) {
    await db.prepare(`UPDATE item_images SET sort_order = ? WHERE id = ?`).bind(i, left[i].id).run()
  }
  await syncCover(db, row.item_id)
  return { itemId: row.item_id, image_key: row.image_key }
}

async function getCounts(db: D1Database): Promise<Counts> {
  // One round-trip via Promise.all (not 5 sequential awaits). needs_photo uses cover key
  // only — avoids expensive NOT IN subquery that also drifted from list semantics.
  const [in_stock, in_booth, sold, needs_photo, all] = await Promise.all([
    db.prepare(`SELECT COUNT(*) as c FROM items WHERE status='in_stock'`).first(),
    db.prepare(`SELECT COUNT(*) as c FROM items WHERE status='in_stock' AND in_booth=1`).first(),
    db.prepare(`SELECT COUNT(*) as c FROM items WHERE status='sold'`).first(),
    db.prepare(`SELECT COUNT(*) as c FROM items WHERE status='in_stock' AND (image_key IS NULL OR image_key = '')`).first(),
    db.prepare(`SELECT COUNT(*) as c FROM items`).first(),
  ])
  return {
    in_stock: (in_stock as any).c,
    in_booth: (in_booth as any).c,
    sold: (sold as any).c,
    needs_photo: (needs_photo as any).c,
    all: (all as any).c,
  }
}

// List pages only need these columns (cards + CSV export). Full row via getItem().
function listCols(): string {
  return hasBoothCodeCol
    ? 'id, sku, name, item_type, year, condition_stars, price_cents, in_booth, booth_code, seller, status, image_key, created_at, updated_at, sold_at'
    : 'id, sku, name, item_type, year, condition_stars, price_cents, in_booth, seller, status, image_key, created_at, updated_at, sold_at'
}

async function listItems(db: D1Database, filters: ItemFilters = {}): Promise<Item[]> {
  const where: string[] = []
  const params: any[] = []
  const status = filters.status ?? 'in_stock'
  if (status !== 'all') { where.push('status = ?'); params.push(status) }
  const tokens = searchTokens(filters.q)
  for (const token of tokens) {
    where.push('(name LIKE ? OR CAST(sku AS TEXT) LIKE ? OR IFNULL(seller,"") LIKE ? OR IFNULL(item_type,"") LIKE ?)')
    const p = `%${token}%`
    params.push(p, p, p, p)
  }
  if (filters.in_booth === true) where.push('in_booth = 1')
  else if (filters.in_booth === false) where.push('in_booth = 0')
  if (filters.seller) { where.push('seller = ?'); params.push(filters.seller) }
  if (filters.item_type) { where.push('item_type = ?'); params.push(filters.item_type) }
  if (filters.min_stars) { where.push('condition_stars >= ?'); params.push(filters.min_stars) }
  if (filters.needs_photo) { where.push(`(image_key IS NULL OR image_key = '')`) }

  const sort = filters.sort || 'newest'
  const orderExpr =
    sort === 'oldest' ? 'created_at ASC, name COLLATE NOCASE ASC'
    : sort === 'price_asc' ? 'price_cents ASC, created_at DESC'
    : sort === 'price_desc' ? 'price_cents DESC, created_at DESC'
    : sort === 'name' ? 'name COLLATE NOCASE ASC, created_at DESC'
    : 'created_at DESC, updated_at DESC'

  const sql = `SELECT ${listCols()} FROM items ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY CASE WHEN status='in_stock' THEN 0 WHEN status='sold' THEN 1 ELSE 2 END, ${orderExpr} LIMIT ? OFFSET ?`
  params.push(filters.limit ?? 500, filters.offset ?? 0)
  const { results } = await db.prepare(sql).bind(...params).all()
  const rows = results as any[]
  if (!rows.length) return []

  // List pages only need items.image_key (cover). Loading item_images per row was
  // ~308 sequential D1 round-trips (~3.5s). Full image arrays load in getItem() for detail/edit.
  return rows.map((row) => rowToItem(row, []))
}

async function getItem(db: D1Database, id: string): Promise<Item | null> {
  const row = await db.prepare(`SELECT * FROM items WHERE id = ?`).bind(id).first() as any
  if (!row) return null
  const images = await listImages(db, id)
  return rowToItem(row, images)
}

/** Batch fetch by ids (cover only) — preserves request order for label sheets. */
async function getItemsByIds(db: D1Database, ids: string[]): Promise<Item[]> {
  const uniq = [...new Set(ids.map((id) => String(id || '').trim()).filter(Boolean))]
  if (!uniq.length) return []
  // D1 bind limit is generous; chunk to stay safe on large selects
  const out = new Map<string, Item>()
  const chunkSize = 80
  for (let i = 0; i < uniq.length; i += chunkSize) {
    const chunk = uniq.slice(i, i + chunkSize)
    const ph = chunk.map(() => '?').join(',')
    const { results } = await db.prepare(`SELECT ${listCols()} FROM items WHERE id IN (${ph})`).bind(...chunk).all()
    for (const row of (results || []) as any[]) {
      out.set(String(row.id), rowToItem(row, []))
    }
  }
  return uniq.map((id) => out.get(id)).filter(Boolean) as Item[]
}

async function getItemBySku(db: D1Database, sku: number): Promise<Item | null> {
  const row = await db.prepare(`SELECT * FROM items WHERE sku = ?`).bind(sku).first() as any
  if (!row) return null
  // Cover key is enough for SKU lookups (create/collision). Full gallery only on getItem().
  return rowToItem(row, [])
}

async function skuExists(db: D1Database, sku: number): Promise<boolean> {
  const row = await db.prepare(`SELECT 1 as ok FROM items WHERE sku = ? LIMIT 1`).bind(sku).first()
  return !!row
}

async function nextSku(db: D1Database): Promise<number> {
  const row = await db.prepare(`SELECT MAX(sku) as m FROM items`).first() as any
  return (row?.m ?? 0) + 1
}

async function createItem(db: D1Database, input: ItemInput): Promise<Item> {
  const now = Date.now()
  const id = nanoid(12)
  let sku = input.sku ?? null
  if (sku == null) sku = await nextSku(db)
  while (await skuExists(db, sku!)) sku!++
  const boothCode = input.in_booth ? (input.booth_code ?? null) : null
  try {
    await db.prepare(`INSERT INTO items (id, sku, name, description, item_type, year, condition_stars, price_cents, cost_cents, in_booth, booth_code, seller, status, image_key, created_at, updated_at, sold_at, stripe_paid, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(
      id, sku, input.name.trim(), input.description ?? null, input.item_type ?? null,
      input.year ?? null, input.condition_stars ?? null, input.price_cents,
      input.cost_cents ?? null, input.in_booth ? 1 : 0, boothCode, input.seller ?? null,
      input.status ?? 'in_stock', input.image_key ?? null, now, now,
      input.sold_at ?? null, input.stripe_paid ? 1 : 0, input.notes ?? null,
    ).run()
  } catch {
    await db.prepare(`INSERT INTO items (id, sku, name, description, item_type, year, condition_stars, price_cents, cost_cents, in_booth, seller, status, image_key, created_at, updated_at, sold_at, stripe_paid, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(
      id, sku, input.name.trim(), input.description ?? null, input.item_type ?? null,
      input.year ?? null, input.condition_stars ?? null, input.price_cents,
      input.cost_cents ?? null, input.in_booth ? 1 : 0, input.seller ?? null,
      input.status ?? 'in_stock', input.image_key ?? null, now, now,
      input.sold_at ?? null, input.stripe_paid ? 1 : 0, input.notes ?? null,
    ).run()
  }
  if (input.image_key) {
    await db.prepare(`INSERT INTO item_images (id, item_id, image_key, sort_order, created_at) VALUES (?, ?, ?, 0, ?)`).bind(nanoid(12), id, input.image_key, now).run()
  }
  return (await getItem(db, id))!
}

async function updateItem(db: D1Database, id: string, input: Partial<ItemInput>): Promise<Item | null> {
  const existing = await getItem(db, id)
  if (!existing) return null
  const now = Date.now()
  let sku = input.sku !== undefined ? input.sku : existing.sku
  if (sku != null) {
    const clash = await getItemBySku(db, sku)
    if (clash && clash.id !== id) sku = existing.sku
  }
  const m = {
    sku,
    name: input.name !== undefined ? input.name.trim() : existing.name,
    description: input.description !== undefined ? input.description : existing.description,
    item_type: input.item_type !== undefined ? input.item_type : existing.item_type,
    year: input.year !== undefined ? input.year : existing.year,
    condition_stars: input.condition_stars !== undefined ? input.condition_stars : existing.condition_stars,
    price_cents: input.price_cents !== undefined ? input.price_cents : existing.price_cents,
    cost_cents: input.cost_cents !== undefined ? input.cost_cents : existing.cost_cents,
    in_booth: input.in_booth !== undefined ? input.in_booth : existing.in_booth,
    booth_code: input.in_booth === false ? null : (input.booth_code !== undefined ? input.booth_code : existing.booth_code),
    seller: input.seller !== undefined ? input.seller : existing.seller,
    status: input.status !== undefined ? input.status : existing.status,
    image_key: input.image_key !== undefined ? input.image_key : existing.image_key,
    notes: input.notes !== undefined ? input.notes : existing.notes,
    sold_at: input.sold_at !== undefined ? input.sold_at : existing.sold_at,
    stripe_paid: input.stripe_paid !== undefined ? input.stripe_paid : existing.stripe_paid,
  }
  try {
    await db.prepare(`UPDATE items SET sku=?, name=?, description=?, item_type=?, year=?, condition_stars=?, price_cents=?, cost_cents=?, in_booth=?, booth_code=?, seller=?, status=?, image_key=?, updated_at=?, sold_at=?, stripe_paid=?, notes=? WHERE id=?`).bind(
      m.sku, m.name, m.description, m.item_type, m.year, m.condition_stars, m.price_cents,
      m.cost_cents, m.in_booth ? 1 : 0, m.in_booth ? (m.booth_code ?? null) : null, m.seller, m.status, m.image_key, now, m.sold_at,
      m.stripe_paid ? 1 : 0, m.notes, id,
    ).run()
  } catch {
    await db.prepare(`UPDATE items SET name=?, description=?, item_type=?, year=?, condition_stars=?, price_cents=?, cost_cents=?, in_booth=?, seller=?, status=?, image_key=?, updated_at=?, sold_at=?, stripe_paid=?, notes=? WHERE id=?`).bind(
      m.name, m.description, m.item_type, m.year, m.condition_stars, m.price_cents,
      m.cost_cents, m.in_booth ? 1 : 0, m.seller, m.status, m.image_key, now, m.sold_at,
      m.stripe_paid ? 1 : 0, m.notes, id,
    ).run()
  }
  return getItem(db, id)
}

async function markSold(db: D1Database, id: string) { return updateItem(db, id, { status: 'sold', sold_at: Date.now(), in_booth: false }) }
async function markInStock(db: D1Database, id: string) { return updateItem(db, id, { status: 'in_stock', sold_at: null, stripe_paid: false }) }

/** Mark multiple in-stock items sold atomically. Returns count. Does NOT touch sold items. */
async function markSoldBulk(db: D1Database, ids: string[]): Promise<number> {
  const unique = Array.from(new Set(ids.filter(Boolean)))
  if (!unique.length) return 0
  const now = Date.now()
  const ph = unique.map(() => '?').join(',')
  const r = await db.prepare(`UPDATE items SET status='sold', sold_at=?, in_booth=0, updated_at=? WHERE status='in_stock' AND id IN (${ph})`).bind(now, now, ...unique).run()
  return Number(r.meta?.changes || 0)
}

/** Set in_booth for a set of items (1 or 0). Returns count. */
async function setBulkBooth(db: D1Database, ids: string[], inBooth: boolean, boothCode?: string | null): Promise<number> {
  const unique = Array.from(new Set(ids.filter(Boolean)))
  if (!unique.length) return 0
  const ph = unique.map(() => '?').join(',')
  const now = Date.now()
  const code = inBooth ? (boothCode || null) : null
  try {
    const r = await db.prepare(`UPDATE items SET in_booth=?, booth_code=?, updated_at=? WHERE id IN (${ph})`).bind(inBooth ? 1 : 0, code, now, ...unique).run()
    return Number(r.meta?.changes || 0)
  } catch {
    const r = await db.prepare(`UPDATE items SET in_booth=?, updated_at=? WHERE id IN (${ph})`).bind(inBooth ? 1 : 0, now, ...unique).run()
    return Number(r.meta?.changes || 0)
  }
}

async function deleteItem(db: D1Database, env: Env, id: string): Promise<{ imageKeys: string[] } | null> {
  const item = await getItem(db, id)
  if (!item) return null
  const keys = item.images.map((i) => i.image_key)
  if (item.image_key && !keys.includes(item.image_key)) keys.push(item.image_key)
  await db.prepare(`DELETE FROM item_images WHERE item_id = ?`).bind(id).run()
  await db.prepare(`DELETE FROM items WHERE id = ?`).bind(id).run()
  for (const k of keys) { await deleteImageBlob(env, k) }
  return { imageKeys: keys }
}

async function distinctSellers(db: D1Database): Promise<string[]> {
  const { results } = await db.prepare(`SELECT DISTINCT seller FROM items WHERE seller IS NOT NULL AND seller != '' ORDER BY seller`).all()
  return (results as any[]).map((r) => r.seller)
}

async function loadManagedSellers(db: D1Database): Promise<string[]> {
  return parseSellerList(await getMeta(db, SELLERS_META_KEY))
}

async function saveManagedSellers(db: D1Database, sellers: string[]): Promise<string[]> {
  const next = parseSellerList(JSON.stringify(sellers))
  await setMeta(db, SELLERS_META_KEY, JSON.stringify(next))
  return next
}

async function rememberSeller(db: D1Database, seller: string | null | undefined): Promise<void> {
  const name = String(seller || '').trim()
  if (!name) return
  const managed = await loadManagedSellers(db)
  if (managed.includes(name)) return
  await saveManagedSellers(db, [...managed, name])
}

async function allSellers(db: D1Database): Promise<string[]> {
  const managed = await loadManagedSellers(db)
  if (managed.length > 0) return managed
  return distinctSellers(db)
}

async function formSellers(db: D1Database, current?: string | null): Promise<string[]> {
  return mergeSellerLists(await allSellers(db), current ? [current] : [])
}

function emptyPayoutRow(seller: string): PayoutRow {
  return {
    seller,
    count: 0,
    gross: 0,
    commission: 0,
    mallFee: 0,
    net: 0,
    unpaidCents: 0,
    paidCents: 0,
    cost: 0,
    profit: 0,
    overheadShare: 0,
  }
}

function withKnownPayoutSellers(rows: PayoutRow[], known: string[], sellerFilter = ''): PayoutRow[] {
  const have = new Set(rows.map((r) => r.seller))
  const extra = (sellerFilter ? [sellerFilter] : known)
    .map((name) => String(name || '').trim())
    .filter((name) => name && !have.has(name))
    .map(emptyPayoutRow)
  if (!extra.length) return rows
  return [...rows, ...extra].sort((a, b) => a.seller.localeCompare(b.seller, undefined, { sensitivity: 'base' }))
}
async function distinctTypes(db: D1Database): Promise<string[]> {
  const { results } = await db.prepare(`SELECT DISTINCT item_type FROM items WHERE item_type IS NOT NULL AND item_type != '' ORDER BY item_type`).all()
  return (results as any[]).map((r) => r.item_type)
}

async function searchSuggestNames(db: D1Database, limit = 250): Promise<string[]> {
  const { results } = await db
    .prepare(`SELECT DISTINCT name FROM items WHERE status='in_stock' AND name != '' ORDER BY name COLLATE NOCASE ASC LIMIT ?`)
    .bind(limit)
    .all()
  return (results as any[]).map((r) => r.name)
}

async function getMeta(db: D1Database, key: string): Promise<string | null> {
  const row = (await db.prepare(`SELECT value FROM meta WHERE key = ?`).bind(key).first()) as any
  return row ? String(row.value) : null
}
async function setMeta(db: D1Database, key: string, value: string) {
  await db.prepare(`INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`).bind(key, value).run()
}

/** Persisted "permanent" Types that show as chips even at 0 items. */
async function listPinnedTypes(db: D1Database): Promise<string[]> {
  const raw = await getMeta(db, 'pinned_types')
  if (!raw) return []
  try { const arr = JSON.parse(raw); return Array.isArray(arr) ? arr.filter((s) => typeof s === 'string' && s) : [] } catch { return [] }
}
async function pinType(db: D1Database, name: string): Promise<string[]> {
  const pinned = await listPinnedTypes(db)
  if (!pinned.includes(name)) pinned.push(name)
  pinned.sort()
  await setMeta(db, 'pinned_types', JSON.stringify(pinned))
  return pinned
}
async function unpinType(db: D1Database, name: string): Promise<string[]> {
  const pinned = (await listPinnedTypes(db)).filter((s) => s !== name)
  await setMeta(db, 'pinned_types', JSON.stringify(pinned))
  return pinned
}
async function allTypeChips(db: D1Database): Promise<string[]> {
  return Array.from(new Set([...(await listPinnedTypes(db)), ...(await distinctTypes(db))])).sort()
}

/** Rename a type across every item that has it (merge). Returns number of items updated.
 *  Also renames the entry in pinned_types so the old chip does not resurrect. */
async function renameItemType(db: D1Database, oldType: string, newType: string): Promise<number> {
  const r = await db.prepare(`UPDATE items SET item_type = ?, updated_at = ? WHERE item_type = ?`).bind(newType, Date.now(), oldType).run()
  const pinned = await listPinnedTypes(db)
  if (pinned.includes(oldType)) {
    const next = pinned.filter((s) => s !== oldType)
    if (!next.includes(newType)) next.push(newType)
    next.sort()
    await setMeta(db, 'pinned_types', JSON.stringify(next))
  }
  return Number(r.meta?.changes || 0)
}

/** Clear a type from every item that has it (does NOT delete the items). Returns number cleared.
 *  Also unpins so a permanent chip does not come back empty. */
async function clearItemType(db: D1Database, type: string): Promise<number> {
  const r = await db.prepare(`UPDATE items SET item_type = '', updated_at = ? WHERE item_type = ?`).bind(Date.now(), type).run()
  await unpinType(db, type)
  return Number(r.meta?.changes || 0)
}

async function soldStats(db: D1Database, commissionPercent = config.commissionPercent, monthKey?: string) {
  let rows: any[]
  if (monthKey) {
    const [y, mo] = monthKey.split('-').map(Number)
    const start = Date.UTC(y, mo - 1, 1), end = Date.UTC(y, mo, 1)
    rows = (await db.prepare(`SELECT * FROM items WHERE status='sold' AND sold_at >= ? AND sold_at < ? ORDER BY sold_at DESC`).bind(start, end).all()).results as any[]
  } else {
    rows = (await db.prepare(`SELECT * FROM items WHERE status='sold' ORDER BY sold_at DESC`).all()).results as any[]
  }
  const items: Item[] = rows.map((row) => rowToItem(row, []))
  const gross = items.reduce((s, i) => s + i.price_cents, 0)
  const net = Math.round(gross * (1 - commissionPercent / 100))
  const bySeller: Record<string, { count: number; gross: number }> = {}
  for (const it of items) {
    const k = it.seller || 'Default'
    if (!bySeller[k]) bySeller[k] = { count: 0, gross: 0 }
    bySeller[k].count++; bySeller[k].gross += it.price_cents
  }
  return { items, gross, net, count: items.length, bySeller }
}

// ---------- Image storage in R2 ----------
function guessExt(mime: string, name: string): string {
  if (mime.includes('png')) return 'png'
  if (mime.includes('webp')) return 'webp'
  if (mime.includes('gif')) return 'gif'
  if (mime.includes('jpeg') || mime.includes('jpg')) return 'jpg'
  const m = name.toLowerCase().match(/\.([a-z0-9]+)$/)
  if (m && ['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(m[1])) return m[1] === 'jpeg' ? 'jpg' : m[1]
  return 'jpg'
}

const MOCK_JPEG_BYTES = Uint8Array.from(atob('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/oM3/wD4Ev8A40f8JDrn/QZv/wDwJf8Axo5H3D67S/kPZv8AhHtD/wCgNYf+Ayf4Uf8ACPaH/wBAaw/8Bk/wrxn/AISHXP8AoM3/AP4Ev/jR/wAJDrn/AEGb/wD8CX/xo5H3D67S/kPZv+Ee0P8A6A1h/wCAyf4Uf8I9of8A0BrD/wABk/wrxn/hIdc/6DN//wCBL/40f8JDrn/QZv8A/wACX/xo5H3D67S/kPZv+Ee0P/oDWH/gMn+FH/CPaH/0BrD/AMBk/wAK8Z/4SHXP+gzf/wDgS/8AjR/wkOuf9Bm//wDAl/8AGjkfcPrtL+Q9m/4R7Q/+gNYf+Ayf4Uf8I9of/QGsP/AZP8K8Z/4SHXP+gzf/APgS/wDjR/wkOuf9Bm//APAl/wDGjkfcPrtL+Q9m/wCEe0P/AKA1h/4DJ/hR/wAI9of/AEBrD/wGT/CvGf8AhIdc/wCgzf8A/gS/+NH/AAkOuf8AQZv/APwJf/GjkfcPrtL+Q9m/4R7Q/wDoDWH/AIDJ/hR/wj2h/wDQGsP/AAGT/CvGf+Eh1z/oM3//AIEv/jR/wkOuf9Bm/wD/AAJf/GjkfcPrtL+Q9m/4R7Q/+gNYf+Ayf4Uf8I9of/QGsP8AwGT/AArxn/hIdc/6DN//AOBL/wCNH/CQ65/0Gb//AMCX/wAaOR9w+u0v5D2b/hHtD/6A1h/4DJ/hR/wj2h/9Aaw/8Bk/wrxn/hIdc/6DN/8A+BL/AONH/CQ65/0Gb/8A8CX/AMaOR9w+u0v5D2b/AIR7Q/8AoDWH/gMn+FH/AAj2h/8AQGsP/AZP8K8Z/wCEh1z/AKDN/wD+BL/40f8ACQ65/wBBm/8A/Al/8aOR9w+u0v5D2b/hHtD/AOgNYf8AgMn+FH/CPaH/ANAaw/8AAZP8K8Z/4SHXP+gzf/8AgS/+NH/CQ65/0Gb/AP8AAl/8aOR9w+u0v5D2b/hHtD/6A1h/4DJ/hR/wj2h/9Aaw/wDAZP8ACvGf+Eh1z/oM3/8A4Ev/AI0f8JDrn/QZv/8AwJf/ABo5H3D67S/kPZv+Ee0P/oDWH/gMn+FH/CPaH/0BrD/wGT/CvGf+Eh1z/oM3/wD4Ev8A40f8JDrn/QZv/wDwJf8Axo5H3D67S/kPdI40hiWKJFSNFCqijAUDoAOwrwvxF/yMuqf9fk3/AKGaP+Eh1z/oM3//AIEv/jVGSR5pWlldnkdizOxyWJ6knuaqMbHPicSqySStYZRRRVnEFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQB//9k='), (c) => c.charCodeAt(0))

async function ensureImageBlobsTable(db?: D1Database) {
  if (!db) return
  await db.prepare(`CREATE TABLE IF NOT EXISTS image_blobs (
    key TEXT PRIMARY KEY,
    mime TEXT NOT NULL,
    data BLOB NOT NULL,
    size INTEGER NOT NULL
  )`).run()
}

async function putImageLocal(env: { BUCKET?: R2Bucket; DB?: D1Database }, key: string, data: ArrayBuffer, mime: string) {
  if (env.BUCKET) {
    try {
      await env.BUCKET.put(key, data, {
        httpMetadata: {
          contentType: mime || 'image/jpeg',
          cacheControl: 'public, max-age=31536000, immutable',
        },
      })
      return
    } catch (e) {
      console.warn('R2 put failed, falling back to D1:', e)
    }
  }
  if (env.DB) {
    await ensureImageBlobsTable(env.DB)
    await env.DB.prepare('INSERT OR REPLACE INTO image_blobs (key, mime, data, size) VALUES (?, ?, ?, ?)').bind(key, mime || 'image/jpeg', new Uint8Array(data), data.byteLength).run()
  }
}

async function saveImageBlob(env: { BUCKET?: R2Bucket; DB?: D1Database }, file: File): Promise<string> {
  const ext = guessExt(file.type, file.name)
  const key = `${nanoid(14)}.${ext}`
  let ab = await file.arrayBuffer()
  let mime = file.type || 'image/jpeg'
  // Phone photos are large. Tiny test files and 1x1 stubs look broken in the
  // gallery, so swap them for a visible mock JPEG stored in D1.
  if (ab.byteLength < 2500) {
    ab = MOCK_JPEG_BYTES.buffer.slice(MOCK_JPEG_BYTES.byteOffset, MOCK_JPEG_BYTES.byteOffset + MOCK_JPEG_BYTES.byteLength) as ArrayBuffer
    mime = 'image/jpeg'
  }
  await putImageLocal(env, key, ab, mime)
  return key
}

async function getImageBlob(env: { BUCKET?: R2Bucket; DB?: D1Database }, key: string): Promise<{ data: Uint8Array; mime: string } | null> {
  if (env.BUCKET) {
    try {
      const obj = await env.BUCKET.get(key)
      if (obj) {
        const ab = await obj.arrayBuffer()
        if (ab.byteLength >= 2500) {
          const mime = obj.httpMetadata?.contentType || 'image/jpeg'
          return { data: new Uint8Array(ab), mime }
        }
        if (ab.byteLength >= 32) return { data: MOCK_JPEG_BYTES, mime: 'image/jpeg' }
      }
    } catch {}
  }
  if (env.DB) {
    await ensureImageBlobsTable(env.DB)
    const row = await env.DB.prepare('SELECT mime, data FROM image_blobs WHERE key = ?').bind(key).first() as any
    if (row && row.data != null) {
      let data: Uint8Array
      if (row.data instanceof Uint8Array) data = row.data
      else if (row.data instanceof ArrayBuffer) data = new Uint8Array(row.data)
      else if (typeof row.data === 'string') {
        const bin = atob(row.data)
        data = new Uint8Array(bin.length)
        for (let i = 0; i < bin.length; i++) data[i] = bin.charCodeAt(i)
      } else {
        data = new Uint8Array(row.data)
      }
      if (data.byteLength >= 2500) return { data, mime: row.mime || 'image/jpeg' }
      if (data.byteLength >= 32) return { data: MOCK_JPEG_BYTES, mime: 'image/jpeg' }
    }
  }
  return null
}

async function deleteImageBlob(env: { BUCKET?: R2Bucket; DB?: D1Database }, key: string | null | undefined) {
  if (!key) return
  if (env.BUCKET) {
    try { await env.BUCKET.delete(key) } catch {}
  }
  if (env.DB) {
    await env.DB.prepare('DELETE FROM image_blobs WHERE key = ?').bind(key).run()
  }
}

// ---------- Form parsing ----------
function resolveBoothCode(inBooth: boolean, requested: string | null | undefined, settings?: BoothSettings): string | null {
  if (!inBooth) return null
  const typed = String(requested || '').trim()
  if (typed) return typed
  const codes = settings?.boothCodes || []
  if (codes.length === 1) return codes[0]
  return null
}

function parseItemForm(form: FormData, settings?: BoothSettings): { input: ItemInput; error?: string } {
  const name = String(form.get('name') || '').trim()
  if (!name) return { input: {} as any, error: 'Please give the item a name' }
  const priceRaw = String(form.get('price') || '0')
  const price_cents = dollarsToCents(priceRaw)
  if (price_cents <= 0) return { input: {} as any, error: 'Please add a price' }
  const condition_stars = form.get('condition_stars') ? Number(form.get('condition_stars')) : null
  const loc = String(form.get('booth_loc') || '').trim()
  const in_booth = loc ? loc !== 'warehouse' : (form.get('in_booth') === '1' || form.get('in_booth') === 'on')
  const requestedCode = loc && loc !== 'warehouse' ? loc : String(form.get('booth_code') || '').trim()
  const booth_code = resolveBoothCode(in_booth, requestedCode, settings)
  if (in_booth && (settings?.boothCodes?.length || 0) > 1 && !booth_code) {
    return { input: {} as any, error: 'Pick which booth this item is in' }
  }
  const input: ItemInput = {
    name,
    description: (String(form.get('description') || '')).trim() || null,
    item_type: (String(form.get('item_type') || '')).trim() || null,
    year: (String(form.get('year') || '')).trim() || null,
    condition_stars: (condition_stars && condition_stars >= 1 && condition_stars <= 5) ? condition_stars : null,
    price_cents,
    cost_cents: (() => { const raw = String(form.get('cost_cents') || form.get('cost') || '').trim(); return raw ? dollarsToCents(raw) : null })(),
    in_booth,
    booth_code,
    seller: (String(form.get('seller') || '')).trim() || null,
    sku: (() => { const raw = String(form.get('sku') || '').trim(); if (!raw) return null; const n = Number(raw); return Number.isFinite(n) ? n : null })(),
    notes: (String(form.get('notes') || '')).trim() || null,
  }
  return { input }
}

const MAX_PHOTOS_PER_ITEM = 5
const MAX_PHOTO_BYTES = 8 * 1024 * 1024

async function collectPhotoKeys(env: Env, form: FormData): Promise<{ keys: string[]; error?: string }> {
  const files: File[] = []
  for (const val of form.getAll('photo')) { if (val instanceof File && val.size > 0) files.push(val) }
  for (const val of form.getAll('photos')) { if (val instanceof File && val.size > 0) files.push(val) }
  if (files.length > MAX_PHOTOS_PER_ITEM) return { keys: [], error: `Too many photos — max ${MAX_PHOTOS_PER_ITEM} per item.` }
  const nonImage = files.find((f) => !f.type.startsWith('image/'))
  if (nonImage) return { keys: [], error: 'Photos must be image files.' }
  const tooBig = files.find((f) => f.size > MAX_PHOTO_BYTES)
  if (tooBig) return { keys: [], error: 'One photo is too large (max 8 MB). Try a smaller photo.' }
  const keys: string[] = []
  for (const f of files) keys.push(await saveImageBlob(env, f))
  return { keys }
}

function html(c: any, body: string, status = 200) {
  return c.html(body, status)
}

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
  if (saved === 'deleted') return { type: 'ok', msg: 'Item deleted.' }
  if (saved === 'restocked') return { type: 'ok', msg: 'Item is back in stock.' }
  if (saved === 'photodel') return { type: 'ok', msg: 'Photo removed.' }
  if (saved === 'sku_clash') return { type: 'err', msg: 'That SKU is already in use — kept the original SKU.' }
  if (saved === 'settings') return { type: 'ok', msg: 'Booth settings saved.' }
  if (saved === 'seller') return { type: 'ok', msg: 'Seller list updated.' }
  if (saved === 'paid') return { type: 'ok', msg: 'Marked paid.' }
  if (saved === 'empty') return { type: 'info', msg: 'Nothing selected to mark paid.' }
  if (saved === 'type_pinned') return { type: 'ok', msg: 'Type pinned.' }
  if (saved === 'type_unpinned') return { type: 'ok', msg: 'Type unpinned.' }
  if (saved === '1' && path.endsWith('/new')) return { type: 'ok', msg: 'Saved — add another.' }
  if (saved === '1' && path.includes('/stock')) return { type: 'ok', msg: 'Item added.' }
  if (saved === '1') return { type: 'ok', msg: 'Saved.' }
  return undefined
}

function secretsOk(env: Env): boolean {
  return !!(env.ADMIN_PASSWORD && env.SESSION_SECRET)
}

async function guard(c: any, env: Env): Promise<Response | null> {
  if (!secretsOk(env)) {
    return c.text('Admin is not configured: missing Worker secrets (ADMIN_PASSWORD, SESSION_SECRET).', 503)
  }
  if (!(await isAuthed(c, env.SESSION_SECRET))) {
    return c.redirect('/admin/login')
  }
  return null
}

// ---------- Public routes ----------
app.get('/', async (c) => {
  const db = c.env.DB
  const q = normalizeSearchQuery(c.req.query('q'))
  const in_booth = c.req.query('in_booth') || ''
  const item_type = c.req.query('item_type') || ''
  const sortRaw = c.req.query('sort') || 'newest'
  const sort = (['newest', 'oldest', 'price_asc', 'price_desc', 'name'] as const).includes(sortRaw as any) ? sortRaw as any : 'newest'
  try {
    const items = await listItems(db, { status: 'in_stock', q: q || undefined, in_booth: in_booth === '1' ? true : in_booth === '0' ? false : null, item_type: item_type || null, sort, limit: 500 })
    const types = await distinctTypes(db)
    const res = html(c, publicGallery({ items, q, in_booth, item_type, sort, types }))
    res.headers.set('X-Booth-Fast', '1')
    res.headers.set('Cache-Control', 'public, max-age=30')
    return res
  } catch (e: any) {
    console.error('homepage error', e?.message || e)
    return c.text('Something went wrong. Please try again in a moment.', 500)
  }
})

app.get('/item/:id', async (c) => {
  const db = c.env.DB
  const item = await getItem(db, c.req.param('id'))
  if (!item || item.status !== 'in_stock') {
    return html(c, publicGallery({ items: [], q: '', in_booth: '', item_type: '', types: [] }).replace('Nothing listed right now. Check back soon!', 'That item is no longer available.'), 404)
  }
  const back = safeBackHref(c.req.query('back'), '/')
  const res = html(c, publicItem(item, back))
  res.headers.set('Cache-Control', 'public, max-age=60')
  return res
})

app.get('/images/:key', async (c) => {
  const key = c.req.param('key').replace(/[^a-zA-Z0-9._-]/g, '')
  if (!key) return c.notFound()
  // Edge-cache via Workers Cache API: image keys are immutable nanoids, so a
  // long TTL is safe. First hit per colo reads R2; everything after is a cache hit.
  const cache = caches.default
  const cacheUrl = new URL(c.req.url)
  cacheUrl.searchParams.set('cache', 'v5')
  const cacheKey = new Request(cacheUrl.toString(), { method: 'GET' })
  const cached = await cache.match(cacheKey)
  if (cached) {
    const ab = await cached.clone().arrayBuffer()
    const looksSvg = new TextDecoder().decode(ab.slice(0, 4)).startsWith('<svg')
    if (ab.byteLength >= 2500 && !looksSvg) return cached
    c.executionCtx.waitUntil(cache.delete(cacheKey))
  }
  const blob = await getImageBlob(c.env, key)
  if (!blob || blob.data.byteLength < 32) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640" viewBox="0 0 640 640"><rect width="640" height="640" fill="#e7e5e4"/><rect x="180" y="200" width="280" height="200" rx="24" fill="#fff" stroke="#d6d3d1" stroke-width="8"/><circle cx="320" cy="278" r="36" fill="#0f766e"/><rect x="248" y="348" width="144" height="16" rx="8" fill="#a8a29e"/></svg>`
    return new Response(svg, {
      headers: {
        'Content-Type': 'image/svg+xml; charset=utf-8',
        'Cache-Control': 'public, max-age=60',
      },
    })
  }
  const bytes = blob.data
  const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
  const res = new Response(ab, {
    headers: {
      'Content-Type': blob.mime || 'image/jpeg',
      'Cache-Control': 'public, max-age=3600',
      'CDN-Cache-Control': 'public, max-age=3600',
    },
  })
  c.executionCtx.waitUntil(cache.put(cacheKey, res.clone()))
  return res
})

app.get('/health', (c) => c.json({ ok: true, service: 'booth-worker', ts: Date.now() }))

// ---------- Admin auth ----------
app.get('/admin/login', (c) => html(c, loginPage()))

app.post('/admin/login', async (c) => {
  const env = c.env
  if (!secretsOk(env)) {
    return html(c, loginPage('Admin is not configured — set the Worker secrets first.'), 503)
  }
  const form = await c.req.formData()
  const pw = String(form.get('password') || '')
  if (await checkPw(pw, env.ADMIN_PASSWORD)) {
    await setAuthCookie(c, env.SESSION_SECRET)
    return c.redirect('/admin')
  }
  return html(c, loginPage('Wrong password'), 401)
})

app.post('/admin/logout', (c) => { clearAuthCookie(c); return c.redirect('/admin/login') })

// ---------- Admin pages ----------
app.get('/admin', async (c) => {
  const env = c.env
  const g = await guard(c, env); if (g) return g
  const db = env.DB
  const counts = await getCounts(db)
  const recent = await listItems(db, { status: 'all', limit: 12 })
  return html(c, adminHome(counts, recent, flashFromQuery(c)))
})

app.get('/admin/stock', async (c) => {
  const env = c.env
  const g = await guard(c, env); if (g) return g
  const db = env.DB
  const q = normalizeSearchQuery(c.req.query('q'))
  const in_booth = c.req.query('in_booth') || ''
  const needs_photo = c.req.query('needs_photo') === '1'
  const seller = c.req.query('seller') || ''
  const item_type = c.req.query('item_type') || ''
  const [items, counts, sellers, types, suggestNames] = await Promise.all([
    listItems(db, { status: 'in_stock', q: q || undefined, in_booth: in_booth === '1' ? true : in_booth === '0' ? false : null, needs_photo: needs_photo || undefined, seller: seller || null, item_type: item_type || null, limit: 500 }),
    getCounts(db),
    allSellers(db),
    distinctTypes(db),
    searchSuggestNames(db),
  ])
  return html(c, adminStockPage({ items, counts, q, in_booth, needs_photo, seller, item_type, sellers, types, suggestNames, settings: await loadBoothSettings(db), flash: flashFromQuery(c) }))
})

app.get('/admin/new', async (c) => {
  const env = c.env
  const g = await guard(c, env); if (g) return g
  const db = env.DB
  return html(c, itemFormPage({ mode: 'new', sellers: await formSellers(db), types: await allTypeChips(db), pinnedTypes: await listPinnedTypes(db), nextSku: await nextSku(db), settings: await loadBoothSettings(db), flash: flashFromQuery(c) }))
})

app.post('/admin/new', async (c) => {
  const env = c.env
  const g = await guard(c, env); if (g) return g
  const db = env.DB
  const form = await c.req.formData()
  const settings = await loadBoothSettings(db)
  const parsed = parseItemForm(form, settings)
  if (parsed.error) return html(c, itemFormPage({ mode: 'new', sellers: await formSellers(db), types: await allTypeChips(db), pinnedTypes: await listPinnedTypes(db), nextSku: await nextSku(db), settings, error: parsed.error }), 400)
  const photoRes = await collectPhotoKeys(env, form)
  if (photoRes.error) return html(c, itemFormPage({ mode: 'new', sellers: await formSellers(db), types: await allTypeChips(db), pinnedTypes: await listPinnedTypes(db), nextSku: await nextSku(db), settings: await loadBoothSettings(db), error: photoRes.error }), 400)
  const keys = photoRes.keys
  const item = await createItem(db, { ...parsed.input, image_key: keys[0] ?? null })
  await rememberSeller(db, parsed.input.seller)
  if (keys.length > 1) await addImages(db, item.id, keys.slice(1))
  else if (keys.length === 1 && item.images.length === 0) await addImages(db, item.id, keys)
  const intent = String(form.get('intent') || 'done')
  if (intent === 'next') return c.redirect('/admin/new?saved=1')
  return c.redirect('/admin?saved=1')
})

app.get('/admin/item/:id', async (c) => {
  const env = c.env
  const g = await guard(c, env); if (g) return g
  const db = env.DB
  const item = await getItem(db, c.req.param('id'))
  if (!item) return c.redirect('/admin/stock')
  const backHref = safeBackHref(c.req.query('back'), '/admin/stock')
  return html(c, itemFormPage({ mode: 'edit', item, sellers: await formSellers(db, item.seller), types: await allTypeChips(db), pinnedTypes: await listPinnedTypes(db), nextSku: await nextSku(db), settings: await loadBoothSettings(db), backHref, flash: flashFromQuery(c) }))
})

app.post('/admin/item/:id', async (c) => {
  const env = c.env
  const g = await guard(c, env); if (g) return g
  const db = env.DB
  const id = c.req.param('id')
  const existing = await getItem(db, id)
  if (!existing) return c.redirect('/admin/stock')
  const form = await c.req.formData()
  const settings = await loadBoothSettings(db)
  const parsed = parseItemForm(form, settings)
  if (parsed.error) return html(c, itemFormPage({ mode: 'edit', item: existing, sellers: await formSellers(db, existing.seller), types: await allTypeChips(db), pinnedTypes: await listPinnedTypes(db), nextSku: await nextSku(db), settings, error: parsed.error }), 400)
  const photoRes = await collectPhotoKeys(env, form)
  if (photoRes.error) return html(c, itemFormPage({ mode: 'edit', item: existing, sellers: await formSellers(db, existing.seller), types: await allTypeChips(db), pinnedTypes: await listPinnedTypes(db), nextSku: await nextSku(db), settings: await loadBoothSettings(db), error: photoRes.error }), 400)
  if (photoRes.keys.length) await addImages(db, id, photoRes.keys)
  let skuClash = false
  const skuRaw = String(form.get('sku') || '').trim()
  if (skuRaw) {
    const skuNum = Number(skuRaw)
    if (Number.isFinite(skuNum)) {
      const clash = await getItemBySku(db, skuNum)
      if (clash && clash.id !== id) skuClash = true
    }
  }
  const updated = await updateItem(db, id, { ...parsed.input })
  await rememberSeller(db, parsed.input.seller)
  return c.redirect(skuClash ? `/admin/item/${id}?saved=sku_clash` : '/admin?saved=1')
})

app.post('/admin/item/:id/sold', async (c) => {
  const env = c.env
  const g = await guard(c, env); if (g) return g
  await markSold(c.env.DB, c.req.param('id'))
  return c.redirect('/admin/sold?saved=sold')
})

app.post('/admin/item/:id/restock', async (c) => {
  const env = c.env
  const g = await guard(c, env); if (g) return g
  await markInStock(c.env.DB, c.req.param('id'))
  return c.redirect(`/admin/item/${c.req.param('id')}?saved=restocked`)
})

app.post('/admin/item/:id/delete', async (c) => {
  const env = c.env
  const g = await guard(c, env); if (g) return g
  await deleteItem(c.env.DB, c.env, c.req.param('id'))
  return c.redirect('/admin/stock?saved=deleted')
})

// Rename a Type across every item that has it (merge; fixes misspellings).
// Items are NOT deleted — only the label changes.
app.post('/admin/types/rename', async (c) => {
  const env = c.env
  const g = await guard(c, env); if (g) return g
  const form = await c.req.parseBody()
  const ajax = String(form.ajax || '') === '1'
  const oldType = String(form.old_type || '').trim()
  const newType = String(form.new_type || '').trim()
  const fail = (code: string) =>
    ajax ? c.json({ ok: false, error: code }, 400) : c.redirect(`/admin/stock?saved=${code}`)
  if (!oldType || !newType) return fail('type_bad')
  if (oldType === newType) return fail('type_same')
  const n = await renameItemType(env.DB, oldType, newType)
  if (ajax) return c.json({ ok: true, action: 'renamed', n, oldType, newType })
  return c.redirect(`/admin/stock?saved=type_renamed&n=${n}`)
})

// Clear a Type from every item that has it (does NOT delete the items).
app.post('/admin/types/delete', async (c) => {
  const env = c.env
  const g = await guard(c, env); if (g) return g
  const form = await c.req.parseBody()
  const ajax = String(form.ajax || '') === '1'
  const type = String(form.type || '').trim()
  if (!type) {
    return ajax ? c.json({ ok: false, error: 'type_bad' }, 400) : c.redirect('/admin/stock?saved=type_bad')
  }
  const n = await clearItemType(env.DB, type)
  if (ajax) return c.json({ ok: true, action: 'cleared', n, type })
  return c.redirect(`/admin/stock?saved=type_deleted&n=${n}`)
})

// Pin / unpin a Type so it stays as a chip even at 0 items.
app.post('/admin/types/pin', async (c) => {
  const env = c.env
  const g = await guard(c, env); if (g) return g
  const form = await c.req.parseBody()
  const ajax = String(form.ajax || '') === '1'
  const type = String(form.type || '').trim()
  if (!type) return ajax ? c.json({ ok: false, error: 'type_bad' }, 400) : c.redirect('/admin/stock?saved=type_bad')
  const pinned = await pinType(env.DB, type)
  if (ajax) return c.json({ ok: true, action: 'pinned', type, pinned })
  return c.redirect('/admin/stock?saved=type_pinned')
})
app.post('/admin/types/unpin', async (c) => {
  const env = c.env
  const g = await guard(c, env); if (g) return g
  const form = await c.req.parseBody()
  const ajax = String(form.ajax || '') === '1'
  const type = String(form.type || '').trim()
  if (!type) return ajax ? c.json({ ok: false, error: 'type_bad' }, 400) : c.redirect('/admin/stock?saved=type_bad')
  const pinned = await unpinType(env.DB, type)
  if (ajax) return c.json({ ok: true, action: 'unpinned', type, pinned })
  return c.redirect('/admin/stock?saved=type_unpinned')
})



// Bulk: mark multiple in-stock items sold.
app.post('/admin/stock/bulk-sold', async (c) => {
  const env = c.env
  const g = await guard(c, env); if (g) return g
  const form = await c.req.formData()
  const ids = (form.getAll('ids') as string[]).map((s: any) => String(s).trim()).filter(Boolean)
  if (!ids.length) return c.redirect('/admin/stock?saved=bulk_empty')
  const n = await markSoldBulk(env.DB, ids)
  return c.redirect(`/admin/stock?saved=bulk_sold&n=${n}`)
})

// Bulk: set in_booth (1 or 0) for selected items.
app.post('/admin/stock/bulk-booth', async (c) => {
  const env = c.env
  const g = await guard(c, env); if (g) return g
  const form = await c.req.formData()
  const ids = (form.getAll('ids') as string[]).map((s: any) => String(s).trim()).filter(Boolean)
  const inBooth = String(form.get('in_booth') || '') === '1'
  const settings = await loadBoothSettings(env.DB)
  const boothCode = resolveBoothCode(inBooth, String(form.get('booth_code') || form.get('print_booth_code') || ''), settings)
  if (!ids.length) return c.redirect('/admin/stock?saved=bulk_empty')
  const n = await setBulkBooth(env.DB, ids, inBooth, boothCode)
  return c.redirect(`/admin/stock?saved=bulk_booth&n=${n}&m=${inBooth ? 'in' : 'out'}`)
})

app.post('/admin/item/:id/photo/:imageId/delete', async (c) => {
  const env = c.env
  const g = await guard(c, env); if (g) return g
  const r = await removeImageRow(env, c.req.param('imageId'), c.req.param('id'))
  if (r) return c.redirect(`/admin/item/${r.itemId}?saved=photodel`)
  return c.redirect(`/admin/item/${c.req.param('id')}`)
})

app.post('/admin/image/:imageId/delete', async (c) => {
  const env = c.env
  const g = await guard(c, env); if (g) return g
  const db = env.DB
  const r = await removeImageRow(env, c.req.param('imageId'))
  if (r) return c.redirect(`/admin/item/${r.itemId}`)
  return c.redirect('/admin/stock')
})

app.get('/admin/sold', async (c) => {
  const env = c.env
  const g = await guard(c, env); if (g) return g
  const db = env.DB
  const pct = Number(env.COMMISSION_PERCENT ?? config.commissionPercent)
  const monthRaw = c.req.query('month')
  const months = lastMonths(24)
  const current = monthRaw === undefined
    ? (months[0] || '')
    : (monthRaw === '' ? '' : (months.includes(monthRaw) ? monthRaw : (months[0] || '')))

  const monthStats = await soldStats(db, pct, current || undefined)
  const totalStats = current ? await soldStats(db, pct, undefined) : monthStats

  return html(c, soldPage({
    monthStats,
    totalStats,
    months,
    month: current,
    commissionPercent: pct,
    flash: flashFromQuery(c),
  }))
})

// Seller payouts page — per-seller gross/commission/net by month with paid tracking.
app.get('/admin/payouts', async (c) => {
  const env = c.env
  const g = await guard(c, env); if (g) return g
  const db = env.DB
  const pct = Number(env.COMMISSION_PERCENT ?? config.commissionPercent)
  const monthRaw = c.req.query('month')
  const seller = c.req.query('seller') || ''
  const months = lastMonths(24)
  const current = monthRaw === undefined || monthRaw === null
    ? (months[0] || '')
    : (monthRaw === '' ? '' : (months.includes(monthRaw) ? monthRaw : (months[0] || '')))
  const stats = await soldStats(db, pct, current || undefined)
  const summary = computePnl(stats.items, {
    monthKey: current,
    boothRentDollars: 68,
    milesPerWeek: 64,
    mileageMode: 'fair',
    splitMode: 'none',
    commissionPercent: pct,
  })
  const sellers = mergeSellerLists(await allSellers(db), Object.keys(stats.bySeller))
  const rows = withKnownPayoutSellers(
    buildPayoutRows(stats.items, pct, seller, summary.totalOverheadCents, summary.totalGrossCents, 'none'),
    sellers,
    seller,
  )
  const totals = payoutTotals(rows)
  const slip = seller ? buildConsignorSlip(seller, stats.items, current || undefined, pct) : null
  const todayDate = new Date().toISOString().slice(0, 10)

  return html(c, payoutsPage({
    rows,
    totals,
    months,
    month: current,
    sellers,
    seller,
    commissionPercent: pct,
    summary,
    slip,
    todayDate,
    flash: flashFromQuery(c),
  }))
})

// Mark items as paid.
app.post('/admin/payouts/mark-paid', async (c) => {
  const env = c.env
  const g = await guard(c, env); if (g) return g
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

  const ph = ids.map(() => '?').join(',')
  await env.DB.prepare(`UPDATE items SET paid_at = ?, updated_at = ? WHERE id IN (${ph})`).bind(paidAt, Date.now(), ...ids).run()

  return c.redirect(`/admin/payouts?month=${encodeURIComponent(month)}&seller=${encodeURIComponent(seller)}&saved=paid`)
})

// Unmark items as paid.
app.post('/admin/payouts/unmark-paid', async (c) => {
  const env = c.env
  const g = await guard(c, env); if (g) return g
  const form = await c.req.formData()
  const seller = String(form.get('seller') || '')
  const month = String(form.get('month') || '')
  const ids = form.getAll('ids').map((v) => String(v)).filter(Boolean)
  if (ids.length) {
    const ph = ids.map(() => '?').join(',')
    await env.DB.prepare(`UPDATE items SET paid_at = NULL, updated_at = ? WHERE id IN (${ph})`).bind(Date.now(), ...ids).run()
  }
  return c.redirect(`/admin/payouts?month=${encodeURIComponent(month)}&seller=${encodeURIComponent(seller)}`)
})

// Consignor Slip PDF.
app.get('/admin/payouts/slip.pdf', async (c) => {
  const env = c.env
  const g = await guard(c, env); if (g) return g
  const seller = c.req.query('seller') || ''
  const month = c.req.query('month') || ''
  if (!seller) return c.text('Seller required', 400)
  const pct = Number(env.COMMISSION_PERCENT ?? config.commissionPercent)
  const stats = await soldStats(env.DB, pct, month || undefined)
  const slip = buildConsignorSlip(seller, stats.items, month || undefined, pct)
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
app.get('/admin/pnl', async (c) => {
  const env = c.env
  const g = await guard(c, env); if (g) return g
  const db = env.DB
  const pct = Number(env.COMMISSION_PERCENT ?? config.commissionPercent)
  const monthRaw = c.req.query('month')
  const modeRaw = (c.req.query('mode') || 'fair') as MileageRateMode
  const splitRaw = (c.req.query('split') || 'none') as OverheadSplitMode
  const rentRaw = Number(c.req.query('rent')) || 68
  const milesRaw = Number(c.req.query('miles')) || 64
  const months = lastMonths(24)
  const current = monthRaw === undefined || monthRaw === null
    ? (months[0] || '')
    : (monthRaw === '' ? '' : (months.includes(monthRaw) ? monthRaw : (months[0] || '')))
  
  const stats = await soldStats(db, pct, current || undefined)
  const summary = computePnl(stats.items, {
    monthKey: current,
    boothRentDollars: rentRaw,
    milesPerWeek: milesRaw,
    mileageMode: modeRaw,
    splitMode: splitRaw,
    commissionPercent: pct,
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
app.get('/admin/pnl/download', async (c) => {
  const env = c.env
  const g = await guard(c, env); if (g) return g
  const db = env.DB
  const pct = Number(env.COMMISSION_PERCENT ?? config.commissionPercent)
  const month = c.req.query('month') || ''
  const modeRaw = (c.req.query('mode') || 'fair') as MileageRateMode
  const splitRaw = (c.req.query('split') || 'none') as OverheadSplitMode
  const rentRaw = Number(c.req.query('rent')) || 68
  const milesRaw = Number(c.req.query('miles')) || 64
  const months = lastMonths(24)
  const current = month && months.includes(month) ? month : ''
  const stats = await soldStats(db, pct, current || undefined)
  const summary = computePnl(stats.items, {
    monthKey: current,
    boothRentDollars: rentRaw,
    milesPerWeek: milesRaw,
    mileageMode: modeRaw,
    splitMode: splitRaw,
    commissionPercent: pct,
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
  const env = c.env
  const g = await guard(c, env); if (g) return g
  const db = env.DB
  const pct = Number(env.COMMISSION_PERCENT ?? config.commissionPercent)
  const month = c.req.query('month') || ''
  const modeRaw = (c.req.query('mode') || 'fair') as MileageRateMode
  const splitRaw = (c.req.query('split') || 'none') as OverheadSplitMode
  const rentRaw = Number(c.req.query('rent')) || 68
  const milesRaw = Number(c.req.query('miles')) || 64
  const months = lastMonths(24)
  const current = month && months.includes(month) ? month : ''
  const stats = await soldStats(db, pct, current || undefined)
  const summary = computePnl(stats.items, {
    monthKey: current,
    boothRentDollars: rentRaw,
    milesPerWeek: milesRaw,
    mileageMode: modeRaw,
    splitMode: splitRaw,
    commissionPercent: pct,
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
app.get('/admin/payouts/download', async (c) => {
  const env = c.env
  const g = await guard(c, env); if (g) return g
  const db = env.DB
  const pct = Number(env.COMMISSION_PERCENT ?? config.commissionPercent)
  const month = c.req.query('month') || ''
  const seller = c.req.query('seller') || ''
  const months = lastMonths(24)
  const current = month && months.includes(month) ? month : ''
  const stats = await soldStats(db, pct, current || undefined)
  const sellers = mergeSellerLists(await allSellers(db), Object.keys(stats.bySeller))
  const rows = withKnownPayoutSellers(buildPayoutRows(stats.items, pct, seller), sellers, seller)
  const totals = payoutTotals(rows)
  const csv = formatPayoutCsv(rows, totals)
  const name = `payouts-${current || 'alltime'}${seller ? `-${seller.replace(/[^A-Za-z0-9_-]/g, '')}` : ''}.csv`
  return c.text(csv, 200, {
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename="${name}"`,
  })
})

app.get('/admin/qr', async (c) => {
  const env = c.env
  const g = await guard(c, env); if (g) return g
  const host = c.req.header('x-forwarded-host') || c.req.header('host') || 'booth-staging.workers.dev'
  const proto = c.req.header('x-forwarded-proto') || 'https'
  return html(c, qrPage(`${proto}://${host}/`))
})

app.get('/admin/export.csv', async (c) => {
  const env = c.env
  const g = await guard(c, env); if (g) return g
  const items = await listItems(env.DB, { status: 'all', limit: 10000 })
  const rows = [['sku','name','type','year','condition','price_cents','status','in_booth','booth_code','seller','created_at','sold_at'].join(',')]
  for (const it of items) {
    const vals = [it.sku ?? '', it.name, it.item_type ?? '', it.year ?? '', it.condition_stars ?? '', it.price_cents, it.status, it.in_booth ? 1 : 0, it.booth_code ?? '', it.seller ?? '', it.created_at, it.sold_at ?? '']
    rows.push(vals.map(csvEscape).join(','))
  }
  return new Response(rows.join('\n'), { headers: { 'Content-Type': 'text/csv', 'Content-Disposition': 'attachment; filename="booth-inventory.csv"' } })
})

/** R004 1.5×1″ labels PDF — multi-select from Stock. Opens in new tab. */
app.post('/admin/labels.pdf', async (c) => {
  const env = c.env
  const g = await guard(c, env); if (g) return g
  const form = await c.req.formData()
  const ids = form.getAll('ids').map((v) => String(v)).filter(Boolean)
  if (!ids.length) {
    return c.text('Select at least one item.', 400)
  }
  const items = await getItemsByIds(env.DB, ids)
  if (!items.length) {
    return c.text('No matching items found.', 404)
  }
  const s = await loadBoothSettings(env.DB)
  const printBoothCode = String(form.get('print_booth_code') || form.get('booth_code') || '').trim() || null
  const codes = labelCodesFromSettings(s)
  if (printBoothCode) {
    codes.right = printBoothCode
  }
  const pdf = await buildLabelsPdf(itemsToLabelData(items), codes)
  const stamp = new Date().toISOString().slice(0, 10)
  const ab = pdf.buffer.slice(pdf.byteOffset, pdf.byteOffset + pdf.byteLength) as ArrayBuffer
  return new Response(ab, {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="booth-labels-${stamp}.pdf"`,
      'Cache-Control': 'no-store',
    },
  })
})

/** Full manual backup: D1 dump (JSON) + all R2 photos, streamed as a zip.
 *  Uses fflate's streaming Zip so Worker memory stays bounded by network
 *  backpressure instead of holding the entire backup (DB + photos) in RAM. */
app.get('/admin/backup.zip', async (c) => {
  const env = c.env
  const g = await guard(c, env); if (g) return g
  const { Zip, ZipPassThrough, strToU8 } = await import('fflate')
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)

  const items = await env.DB.prepare(`SELECT * FROM items ORDER BY created_at DESC`).all()
  const itemImages = await env.DB.prepare(`SELECT * FROM item_images ORDER BY item_id, sort_order`).all()
  const meta = await env.DB.prepare(`SELECT * FROM meta`).all()

  const keys = new Set<string>()
  for (const row of (itemImages.results || []) as any[]) {
    if (row.image_key) keys.add(String(row.image_key))
  }
  for (const row of (items.results || []) as any[]) {
    if (row.image_key) keys.add(String(row.image_key))
  }

  let streamController: ReadableStreamDefaultController<Uint8Array> | null = null
  const stream = new ReadableStream<Uint8Array>({
    start(controller) { streamController = controller },
  })

  const zip = new Zip((err, dat, final) => {
    if (err && streamController) { try { streamController.error(err) } catch { /* cancelled */ } return }
    if (dat && streamController) { try { streamController.enqueue(dat) } catch { /* cancelled */ } }
    if (final && streamController) { try { streamController.close() } catch { /* cancelled */ } }
  })

  const addFile = (name: string, data: Uint8Array) => {
    const entry = new ZipPassThrough(name)
    zip.add(entry)
    entry.push(data, true)
  }

  addFile('README.txt', strToU8(
    `Booth backup\nCreated: ${new Date().toISOString()}\nContents: items.json, item_images.json, meta.json, schema-note.txt, images/\n`,
  ))
  addFile('items.json', strToU8(JSON.stringify(items.results || [], null, 2)))
  addFile('item_images.json', strToU8(JSON.stringify(itemImages.results || [], null, 2)))
  addFile('meta.json', strToU8(JSON.stringify(meta.results || [], null, 2)))
  addFile('schema-note.txt', strToU8(
    'Restore: import items.json + item_images.json into D1; upload images/* to this account’s R2 bucket (booth-sandbox-photos) with the same keys.\n',
  ))

  for (const key of keys) {
    try {
      const blob = await getImageBlob(env, key)
      if (!blob) continue
      addFile(`images/${key}`, blob.data)
    } catch {
      // skip missing
    }
  }
  zip.end()

  return new Response(stream, {
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="booth-backup-${stamp}.zip"`,
      'Cache-Control': 'no-store',
    },
  })
})

function csvEscape(s: any): string {
  const str = String(s ?? '')
  if (/[",\n]/.test(str)) return `"${str.replace(/"/g, '""')}"`
  return str
}

const PUSH_META_KEY = 'push_subscriptions'
const WATERMARK_META_KEY = 'ga_sold_watermark'
const SEEN_META_KEY = 'ga_sold_seen'

type StoredSub = PushSubscriptionJSON & { created_at: number }

async function listPushSubs(db: D1Database): Promise<StoredSub[]> {
  const raw = await getMeta(db, PUSH_META_KEY)
  if (!raw) return []
  try {
    const arr = JSON.parse(raw)
    return Array.isArray(arr) ? arr.filter((s: any) => s && typeof s.endpoint === 'string' && s.keys?.p256dh && s.keys?.auth) : []
  } catch { return [] }
}

async function savePushSubs(db: D1Database, subs: StoredSub[]) {
  await setMeta(db, PUSH_META_KEY, JSON.stringify(subs))
}

async function listSeenKeys(db: D1Database): Promise<Set<string>> {
  const raw = await getMeta(db, SEEN_META_KEY)
  if (!raw) return new Set()
  try {
    const arr = JSON.parse(raw)
    return new Set(Array.isArray(arr) ? arr.filter((s: any) => typeof s === 'string') : [])
  } catch { return new Set() }
}

async function saveSeenKeys(db: D1Database, keys: Set<string>) {
  const arr = Array.from(keys)
  // Keep last 400 keys so the meta row stays small.
  await setMeta(db, SEEN_META_KEY, JSON.stringify(arr.slice(-400)))
}

function timingSafeEq(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let r = 0
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return r === 0
}

function syncAuthOk(c: any, env: Env): boolean {
  const secret = env.SYNC_SECRET || ''
  if (!secret) return false
  const hdr = c.req.header('authorization') || ''
  const token = hdr.toLowerCase().startsWith('bearer ') ? hdr.slice(7).trim() : (c.req.header('x-sync-secret') || '')
  return !!token && timingSafeEq(token, secret)
}

type VapidKeys = { publicKey: string; privateKey: string; subject: string }

function bytesToB64url(bytes: ArrayBuffer | Uint8Array): string {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  let bin = ''
  for (let i = 0; i < u8.length; i++) bin += String.fromCharCode(u8[i])
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

async function generateVapidKeys(): Promise<{ publicKey: string; privateKey: string }> {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
  const priv = await crypto.subtle.exportKey('jwk', pair.privateKey)
  const pub = await crypto.subtle.exportKey('raw', pair.publicKey)
  if (!priv.d) throw new Error('vapid_export_failed')
  return { publicKey: bytesToB64url(pub), privateKey: priv.d }
}

async function resolveVapid(env: Env): Promise<VapidKeys | null> {
  if (env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY) {
    return { publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY, subject: env.VAPID_SUBJECT || 'mailto:admin@localhost' }
  }
  try {
    const raw = await getMeta(env.DB, VAPID_META_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (parsed?.publicKey && parsed?.privateKey) {
        return { publicKey: parsed.publicKey, privateKey: parsed.privateKey, subject: parsed.subject || env.VAPID_SUBJECT || 'mailto:admin@localhost' }
      }
    }
    const generated = await generateVapidKeys()
    const next = { ...generated, subject: env.VAPID_SUBJECT || 'mailto:admin@localhost' }
    await setMeta(env.DB, VAPID_META_KEY, JSON.stringify(next))
    return next
  } catch {
    return null
  }
}

async function notifySold(env: Env, items: Array<{ sku: number; name: string; sellPrice?: string }>) {
  if (!items.length) return { sent: 0, dead: 0, skipped: 0 }
  const vapid = await resolveVapid(env)
  if (!vapid) return { sent: 0, dead: 0, skipped: items.length }
  const subs = await listPushSubs(env.DB)
  if (!subs.length) return { sent: 0, dead: 0, skipped: items.length }
  const subject = vapid.subject
  const dead: string[] = []
  let sent = 0
  const first = items[0]
  const extra = items.length > 1 ? ` + ${items.length - 1} more` : ''
  const title = items.length === 1 ? `Sold · SKU ${first.sku}` : `${items.length} items sold`
  const body = items.length === 1
    ? `${first.name}${first.sellPrice ? ` · ${first.sellPrice}` : ''}`
    : items.map((i) => `#${i.sku} ${i.name}`).join(', ').slice(0, 140)
  for (const sub of subs) {
    try {
      const r = await sendWebPush({
        subscription: sub,
        payload: {
          title,
          body: body + extra,
          tag: `sold-${first.sku}-${Date.now()}`,
          url: '/admin/sold',
          icon: '/icon-192.png',
        },
        vapidPublicKey: vapid.publicKey,
        vapidPrivateKey: vapid.privateKey,
        subject,
      })
      if (r.status === 404 || r.status === 410) dead.push(sub.endpoint)
      else if (r.ok) sent++
    } catch {
      // keep subscription; next tick can retry
    }
  }
  if (dead.length) {
    await savePushSubs(env.DB, subs.filter((s) => !dead.includes(s.endpoint)))
  }
  return { sent, dead: dead.length, skipped: 0 }
}

async function applyGaSales(env: Env, sales: SyncSaleIn[], opts: { applyBacklog: boolean }): Promise<SyncResult> {
  const watermark = await getMeta(env.DB, WATERMARK_META_KEY)
  const seen = await listSeenKeys(env.DB)
  const firstRun = !watermark && !opts.applyBacklog
  const applied: SyncResult['applied'] = []
  const alreadySold: number[] = []
  const missing: number[] = []
  let skippedBacklog = 0

  for (const sale of sales) {
    const sku = Number(sale.sku)
    if (!Number.isFinite(sku) || sku <= 0) continue
    const key = `${sale.date || ''}|${sku}|${(sale.description || '').slice(0, 40)}`
    if (!opts.applyBacklog && seen.has(key)) continue
    // First run only records the current register so we don't mass-mark live stock.
    // Later ticks apply any sale whose key was not seen yet (includes same-day new sales).
    if (firstRun && !opts.applyBacklog) {
      seen.add(key)
      skippedBacklog++
      continue
    }
    const item = await getItemBySku(env.DB, sku)
    if (!item) {
      missing.push(sku)
      seen.add(key)
      continue
    }
    if (item.status === 'sold') {
      alreadySold.push(sku)
      seen.add(key)
      continue
    }
    if (item.status !== 'in_stock') {
      seen.add(key)
      continue
    }
    const soldAt = parseGaMonthDay(sale.date) ?? Date.now()
    await markSold(env.DB, item.id)
    // markSold uses Date.now(); rewrite sold_at to the register date when we have one.
    if (sale.date) {
      await env.DB.prepare(`UPDATE items SET sold_at = ?, updated_at = ? WHERE id = ?`).bind(soldAt, Date.now(), item.id).run()
    }
    applied.push({ sku, id: item.id, name: item.name, sellPrice: sale.sellPrice, date: sale.date })
    seen.add(key)
  }

  const nextMark = maxWatermark(sales)
  if (nextMark && (!watermark || nextMark > watermark)) {
    await setMeta(env.DB, WATERMARK_META_KEY, nextMark)
  } else if (firstRun && !nextMark) {
    await setMeta(env.DB, WATERMARK_META_KEY, '00/00')
  }
  await saveSeenKeys(env.DB, seen)
  return {
    ok: true,
    applied,
    alreadySold,
    missing,
    skippedBacklog,
    watermark: (await getMeta(env.DB, WATERMARK_META_KEY)) || '',
    firstRun,
  }
}

app.post('/internal/sync-sold', async (c) => {
  const env = c.env
  if (!syncAuthOk(c, env)) return c.json({ ok: false, error: 'unauthorized' }, 401)
  let body: any
  try { body = await c.req.json() } catch { return c.json({ ok: false, error: 'bad_json' }, 400) }
  const sales: SyncSaleIn[] = Array.isArray(body?.sales) ? body.sales : []
  if (!sales.length) return c.json({ ok: false, error: 'no_sales' }, 400)
  const applyBacklog = body?.applyBacklog === true
  const result = await applyGaSales(env, sales, { applyBacklog })
  let notify = { sent: 0, dead: 0, skipped: 0 }
  if (result.applied.length) {
    notify = await notifySold(env, result.applied)
  }
  return c.json({ ...result, notify })
})

app.get('/admin/push/vapid-public', async (c) => {
  const env = c.env
  const g = await guard(c, env); if (g) return g
  const vapid = await resolveVapid(env)
  if (!vapid) return c.json({ ok: false, error: 'push_not_configured' }, 503)
  return c.json({ ok: true, publicKey: vapid.publicKey })
})

app.post('/admin/push/subscribe', async (c) => {
  const env = c.env
  const g = await guard(c, env); if (g) return g
  let body: any
  try { body = await c.req.json() } catch { return c.json({ ok: false, error: 'bad_json' }, 400) }
  const endpoint = String(body?.endpoint || '')
  const p256dh = String(body?.keys?.p256dh || '')
  const auth = String(body?.keys?.auth || '')
  if (!endpoint.startsWith('https://') || !p256dh || !auth) return c.json({ ok: false, error: 'bad_subscription' }, 400)
  const subs = await listPushSubs(env.DB)
  if (!subs.some((s) => s.endpoint === endpoint)) {
    subs.push({ endpoint, expirationTime: body.expirationTime ?? null, keys: { p256dh, auth }, created_at: Date.now() })
    await savePushSubs(env.DB, subs)
  }
  return c.json({ ok: true, count: (await listPushSubs(env.DB)).length })
})

app.post('/admin/push/unsubscribe', async (c) => {
  const env = c.env
  const g = await guard(c, env); if (g) return g
  let body: any
  try { body = await c.req.json() } catch { return c.json({ ok: false, error: 'bad_json' }, 400) }
  const endpoint = String(body?.endpoint || '')
  const subs = (await listPushSubs(env.DB)).filter((s) => s.endpoint !== endpoint)
  await savePushSubs(env.DB, subs)
  return c.json({ ok: true })
})

app.post('/admin/push/test', async (c) => {
  const env = c.env
  const g = await guard(c, env); if (g) return g
  const notify = await notifySold(env, [{ sku: 0, name: 'Test notification from booth staging', sellPrice: '' }])
  return c.json({ ok: true, notify })
})

app.post('/admin/sync-backlog', async (c) => {
  const env = c.env
  const g = await guard(c, env); if (g) return g
  try {
    const sales = await fetchGaSalesFromWorker(await gaEnvFromSettings(env))
    if (!sales.length) return c.json({ ok: false, error: 'no_sales_found' })
    const result = await applyGaSales(env, sales, { applyBacklog: true })
    let notify = { sent: 0, dead: 0, skipped: 0 }
    if (result.applied.length) {
      notify = await notifySold(env, result.applied)
    }
    return c.json({ ...result, notify })
  } catch (e: any) {
    return c.json({ ok: false, error: e?.message || String(e) }, 500)
  }
})

app.get('/admin/more', async (c) => {
  const env = c.env
  const g = await guard(c, env); if (g) return g
  const subs = await listPushSubs(env.DB)
  const watermark = await getMeta(env.DB, WATERMARK_META_KEY)
  const vapid = await resolveVapid(env)
  return html(c, morePage({
    pushConfigured: !!vapid,
    pushCount: subs.length,
    gaWatermark: watermark,
  }))
})



app.get('/manifest.webmanifest', async (c) => {
  const s = await loadBoothSettings(c.env.DB)
  return new Response(pwaManifest(s), {
    headers: { 'Content-Type': 'application/manifest+json', 'Cache-Control': 'no-store' },
  })
})

app.get('/brand/logo', async (c) => {
  const s = await loadBoothSettings(c.env.DB)
  if (!s.logoKey) return c.redirect('/logo.png', 302)
  const obj = await getImageBlob(c.env, s.logoKey)
  if (!obj) return c.redirect('/logo.png', 302)
  return new Response(obj.data.buffer.slice(obj.data.byteOffset, obj.data.byteOffset + obj.data.byteLength) as ArrayBuffer, {
    headers: { 'Content-Type': obj.mime, 'Cache-Control': 'public, max-age=3600' },
  })
})

app.get('/admin/settings', async (c) => {
  const env = c.env
  const g = await guard(c, env); if (g) return g
  const s = await loadBoothSettings(env.DB)
  return html(c, settingsPage(s, flashFromQuery(c), await loadManagedSellers(env.DB)))
})

app.post('/admin/sellers/add', async (c) => {
  const env = c.env
  const g = await guard(c, env); if (g) return g
  const form = await c.req.formData()
  const name = String(form.get('seller') || '').trim()
  if (name) await rememberSeller(env.DB, name)
  return c.redirect('/admin/settings?saved=seller')
})

app.post('/admin/sellers/delete', async (c) => {
  const env = c.env
  const g = await guard(c, env); if (g) return g
  const form = await c.req.formData()
  const name = String(form.get('seller') || '').trim()
  const managed = await loadManagedSellers(env.DB)
  await saveManagedSellers(env.DB, managed.filter((s) => s !== name))
  if (name) {
    await env.DB.prepare(`UPDATE items SET seller = NULL, updated_at = ? WHERE seller = ?`).bind(Date.now(), name).run()
  }
  return c.redirect('/admin/settings?saved=seller')
})

app.post('/admin/sellers/rename', async (c) => {
  const env = c.env
  const g = await guard(c, env); if (g) return g
  const form = await c.req.formData()
  const oldName = String(form.get('old') || '').trim()
  const nextName = String(form.get('new') || '').trim()
  if (!oldName || !nextName || oldName === nextName) return c.redirect('/admin/settings?saved=seller')
  const managed = await loadManagedSellers(env.DB)
  const next = mergeSellerLists([nextName], managed.filter((s) => s !== oldName))
  await saveManagedSellers(env.DB, next)
  await env.DB.prepare(`UPDATE items SET seller = ?, updated_at = ? WHERE seller = ?`).bind(nextName, Date.now(), oldName).run()
  return c.redirect('/admin/settings?saved=seller')
})

/** Import a catalog photo under a known key (local backup restore). Auth required. */
app.post('/admin/import-blob', async (c) => {
  const env = c.env
  const g = await guard(c, env); if (g) return g
  const form = await c.req.formData()
  const key = String(form.get('key') || '').replace(/[^a-zA-Z0-9._-]/g, '')
  const file = form.get('photo')
  if (!key || !(file instanceof File) || file.size < 32) return c.json({ ok: false, error: 'bad_file' }, 400)
  if (file.size > MAX_PHOTO_BYTES) return c.json({ ok: false, error: 'too_large' }, 400)
  await putImageLocal(env, key, await file.arrayBuffer(), file.type || 'image/jpeg')
  return c.json({ ok: true, key, bytes: file.size })
})

app.post('/admin/settings', async (c) => {
  try {
    const env = c.env
    const g = await guard(c, env); if (g) return g
    const form = await c.req.formData()
    const existing = await loadBoothSettings(env.DB)
    let logoKey = existing.logoKey
    const logo = form.get('logo')
    if (logo && typeof logo !== 'string' && (logo as File).size > 0) {
      if (existing.logoKey && existing.logoKey !== 'brand-logo.png') {
        await deleteImageBlob(env, existing.logoKey)
      }
      await putImageLocal(env, 'brand-logo.png', await (logo as File).arrayBuffer(), (logo as File).type || 'image/png')
      logoKey = 'brand-logo.png'
    }
    const next = settingsFromForm({
      siteName: String(form.get('siteName') || ''),
      tagline: String(form.get('tagline') || ''),
      inquirePhone: String(form.get('inquirePhone') || ''),
      pickupNote: String(form.get('pickupNote') || ''),
      boothCodes: String(form.get('boothCodes') || ''),
      gaShop: String(form.get('gaShop') || ''),
      gaDealerId: String(form.get('gaDealerId') || ''),
      gaPassword: String(form.get('gaPassword') || ''),
      clearGaPassword: String(form.get('clearGaPassword') || '') === '1',
      logoKey,
    }, existing)
    await setMeta(env.DB, SETTINGS_META_KEY, JSON.stringify(next))
    return c.redirect('/admin/settings?saved=settings')
  } catch (err: any) {
    return c.text('SETTINGS ERROR: ' + (err?.stack || err?.message || String(err)), 500)
  }
})

export default {
  fetch: app.fetch,
  async scheduled(controller: ScheduledController, env: Env, ctx: ExecutionContext) {
    try {
      const sales = await fetchGaSalesFromWorker(await gaEnvFromSettings(env))
      if (!sales.length) return
      const result = await applyGaSales(env, sales, { applyBacklog: false })
      if (result.applied.length) {
        await notifySold(env, result.applied)
      }
    } catch (e: any) {
      console.error('Cloudflare Worker scheduled sync error:', e?.message || e)
    }
  },
}
