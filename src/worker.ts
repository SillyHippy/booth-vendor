import { Hono } from 'hono'
import { getCookie, setCookie, deleteCookie } from 'hono/cookie'
import { nanoid } from 'nanoid'
import type { Counts, Item, ItemImage, ItemInput, ItemStatus, ItemFilters, SellerPayment, BoothExpense } from './types'
import { config } from './config'
import {formatMoney, dollarsToCents, imagePublicUrl, lastMonths, monthLabel, searchTokens, normalizeSearchQuery, safeBackHref, mallFee} from './format'
import {layout,esc,adminHome,adminStockPage,itemFormPage,loginPage,morePage,helpPage,expensesPage,publicGallery,publicItem,qrPage,soldPage} from './ui'
import {setupPage} from './setup'
import {applySetup} from './settings'
import {openSettings,sealSettings} from './secret-settings'
import {photoStore} from './photo-store'
import {checkLinq} from './linq'
import {report,reportHtml,reportCsv,reportPdf} from './owner-finance'
import {configuredBooths,DEFAULT_BOOTHS,syncBoothFields,gaSeenMetaKey,gaWatermarkMetaKey,boothCodeForItem} from './booths'
import {SETTINGS_META_KEY,SELLERS_META_KEY,DEFAULT_SELLERS,PROTECTED_SELLERS,boothSettingsStore,parseBoothSettings,pwaManifest,type BoothSettings} from './settings'
import {fetchGaSales,maxWatermark,parseGaMonthDay,type SyncResult,type SyncSaleIn} from './goantiquing'
import {zipSync,strToU8} from 'fflate'
import { buildLabelsPdf, itemsToLabelData } from './labels'
import { sendWebPush, type PushSubscriptionJSON } from './webpush'
interface Env {
  DB: D1Database
  PHOTOS:R2Bucket
  SETTINGS_KEY:string
  ADMIN_PASSWORD: string
  SESSION_SECRET: string
  ASSETS?: Fetcher
  VAPID_PUBLIC_KEY?: string
  VAPID_PRIVATE_KEY?: string
  VAPID_SUBJECT?: string
}
type PhotoStore=ReturnType<typeof photoStore>
const app=new Hono<{Bindings:Env}>()
async function readSettings(env:Env){
  const saved=await getMeta(env.DB,SETTINGS_META_KEY)
  return parseBoothSettings(saved ? await openSettings(saved,env.SETTINGS_KEY) : null)
}
function current():BoothSettings {const s=boothSettingsStore.getStore(); if(!s)throw new Error('Settings unavailable');return s}
app.use('*',async(c,next)=>{
  const path=c.req.path
  if (!secretsOk(c.env)) return c.text('Owner installation not configured.',503)
  if (c.req.method!=='GET' && c.req.header('origin') && c.req.header('origin')!==new URL(c.req.url).origin) return c.text('Invalid origin',403)
  if (path.startsWith('/admin') && path!='/admin/login') {const rejected=await guard(c,c.env);if(rejected)return rejected}
  const s=await readSettings(c.env)
  if (!s.setupComplete && path.startsWith('/admin') && !['/admin/settings','/admin/login','/admin/logout'].includes(path))return c.redirect('/admin/settings')
  if ((!s.setupComplete||!s.galleryEnabled) && (path==='/'||path.startsWith('/item/')))return c.html('<meta name="viewport" content="width=device-width"><p>Storefront closed.</p><a href="/admin">Owner sign in</a>')
  await boothSettingsStore.run(s,()=>next())
  if(path.startsWith('/admin')||path==='/'||path.startsWith('/item/'))c.header('Cache-Control','private, no-store')
})
app.onError((err,c)=>c.text('Could not complete that action. Please check configuration and try again.',500))
function rate(it:Item){return current().booths.find(b=>b.id===it.booth_id)?.commissionPercent??0}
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
    sameSite: 'Strict',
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
    in_booth: !!row.in_booth,
    booth_id: row.booth_id != null ? String(row.booth_id) : null,
    seller: row.seller ?? null,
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

async function removeImageRow(db: D1Database, bucket: PhotoStore, imageId: string, expectedItemId?: string): Promise<{ itemId: string; image_key: string } | null> {
  const row = await db.prepare(`SELECT * FROM item_images WHERE id = ?`).bind(imageId).first() as any
  if (!row) return null
  if (expectedItemId && row.item_id !== expectedItemId) return null
  await db.prepare(`DELETE FROM item_images WHERE id = ?`).bind(imageId).run()
  await deleteImageBlob(bucket, row.image_key)
  const { results } = await db.prepare(`SELECT id FROM item_images WHERE item_id = ? ORDER BY sort_order ASC, created_at ASC`).bind(row.item_id).all()
  const left = results as any[]
  for (let i = 0; i < left.length; i++) {
    await db.prepare(`UPDATE item_images SET sort_order = ? WHERE id = ?`).bind(i, left[i].id).run()
  }
  await syncCover(db, row.item_id)
  return { itemId: row.item_id, image_key: row.image_key }
}

async function getCounts(db: D1Database, settings?: BoothSettings): Promise<Counts> {
  const [in_stock, in_booth, sold, needs_photo, all] = await Promise.all([
    db.prepare(`SELECT COUNT(*) as c FROM items WHERE status='in_stock'`).first(),
    db.prepare(`SELECT COUNT(*) as c FROM items WHERE status='in_stock' AND in_booth=1`).first(),
    db.prepare(`SELECT COUNT(*) as c FROM items WHERE status='sold'`).first(),
    db.prepare(`SELECT COUNT(*) as c FROM items WHERE status='in_stock' AND (image_key IS NULL OR image_key = '')`).first(),
    db.prepare(`SELECT COUNT(*) as c FROM items`).first(),
  ])
  const s = settings || current()
  const booths = configuredBooths(s.booths)
  const primary = booths[0]?.id || DEFAULT_BOOTHS[0]!.id
  const by_booth =
    booths.length > 1
      ? await Promise.all(
          booths.map(async (b) => {
            const row = await db
              .prepare(
                `SELECT COUNT(*) as c FROM items WHERE status='in_stock' AND in_booth=1
                 AND (booth_id = ? OR (booth_id IS NULL AND ? = ?))`,
              )
              .bind(b.id, b.id, primary)
              .first()
            return { id: b.id, name: b.name, count: (row as any).c }
          }),
        )
      : undefined
  return {
    in_stock: (in_stock as any).c,
    in_booth: (in_booth as any).c,
    sold: (sold as any).c,
    needs_photo: (needs_photo as any).c,
    all: (all as any).c,
    by_booth,
  }
}

// List pages only need these columns (cards + CSV export). Full row via getItem().
const LIST_COLS = 'id, sku, name, item_type, year, condition_stars, price_cents, in_booth, booth_id, seller, status, image_key, created_at, updated_at, sold_at, paid_at'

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
  if (filters.booth_id) {
    const bid = String(filters.booth_id)
    const primary = DEFAULT_BOOTHS[0]!.id
    if (bid === primary) {
      where.push(`(booth_id = ? OR (booth_id IS NULL AND in_booth = 1))`)
      params.push(bid)
    } else {
      where.push('booth_id = ?')
      params.push(bid)
    }
  }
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

  const sql = `SELECT ${LIST_COLS} FROM items ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY CASE WHEN status='in_stock' THEN 0 WHEN status='sold' THEN 1 ELSE 2 END, ${orderExpr} LIMIT ? OFFSET ?`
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

/** Batch fetch by ids (cover only) — preserves request order and repeats for label sheets. */
async function getItemsByIds(db: D1Database, ids: string[]): Promise<Item[]> {
  const clean = ids.map((id) => String(id || '').trim()).filter(Boolean)
  if (!clean.length) return []
  // D1 bind limit is generous; chunk to stay safe on large selects
  const byId = new Map<string, Item>()
  const chunkSize = 80
  for (let i = 0; i < clean.length; i += chunkSize) {
    const chunk = [...new Set(clean.slice(i, i + chunkSize))]
    const ph = chunk.map(() => '?').join(',')
    const { results } = await db.prepare(`SELECT ${LIST_COLS} FROM items WHERE id IN (${ph})`).bind(...chunk).all()
    for (const row of (results || []) as any[]) {
      byId.set(String(row.id), rowToItem(row, []))
    }
  }
  return clean.map((id) => byId.get(id)).filter(Boolean) as Item[]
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
  const loc = syncBoothFields({ booth_id: input.booth_id, in_booth: input.in_booth })
  await db.prepare(`INSERT INTO items (id, sku, name, description, item_type, year, condition_stars, price_cents, cost_cents, in_booth, booth_id, seller, status, image_key, created_at, updated_at, sold_at, stripe_paid, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(
    id, sku, input.name.trim(), input.description ?? null, input.item_type ?? null,
    input.year ?? null, input.condition_stars ?? null, input.price_cents,
    input.cost_cents ?? null, loc.in_booth ? 1 : 0, loc.booth_id, input.seller ?? null,
    input.status ?? 'in_stock', input.image_key ?? null, now, now,
    input.sold_at ?? null, input.stripe_paid ? 1 : 0, input.notes ?? null,
  ).run()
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
  const loc = syncBoothFields({
    booth_id: input.booth_id !== undefined ? input.booth_id : existing.booth_id,
    in_booth: input.in_booth !== undefined ? input.in_booth : existing.in_booth,
  })
  const m = {
    sku,
    name: input.name !== undefined ? input.name.trim() : existing.name,
    description: input.description !== undefined ? input.description : existing.description,
    item_type: input.item_type !== undefined ? input.item_type : existing.item_type,
    year: input.year !== undefined ? input.year : existing.year,
    condition_stars: input.condition_stars !== undefined ? input.condition_stars : existing.condition_stars,
    price_cents: input.price_cents !== undefined ? input.price_cents : existing.price_cents,
    cost_cents: input.cost_cents !== undefined ? input.cost_cents : existing.cost_cents,
    in_booth: loc.in_booth,
    booth_id: input.status==='sold' ? existing.booth_id : loc.booth_id,
    seller: input.seller !== undefined ? input.seller : existing.seller,
    status: input.status !== undefined ? input.status : existing.status,
    image_key: input.image_key !== undefined ? input.image_key : existing.image_key,
    notes: input.notes !== undefined ? input.notes : existing.notes,
    sold_at: input.sold_at !== undefined ? input.sold_at : existing.sold_at,
    stripe_paid: input.stripe_paid !== undefined ? input.stripe_paid : existing.stripe_paid,
  }
  try {
    await db.prepare(`UPDATE items SET sku=?, name=?, description=?, item_type=?, year=?, condition_stars=?, price_cents=?, cost_cents=?, in_booth=?, booth_id=?, seller=?, status=?, image_key=?, updated_at=?, sold_at=?, stripe_paid=?, notes=? WHERE id=?`).bind(
      m.sku, m.name, m.description, m.item_type, m.year, m.condition_stars, m.price_cents,
      m.cost_cents, m.in_booth ? 1 : 0, m.booth_id, m.seller, m.status, m.image_key, now, m.sold_at,
      m.stripe_paid ? 1 : 0, m.notes, id,
    ).run()
  } catch {
    await db.prepare(`UPDATE items SET name=?, description=?, item_type=?, year=?, condition_stars=?, price_cents=?, cost_cents=?, in_booth=?, booth_id=?, seller=?, status=?, image_key=?, updated_at=?, sold_at=?, stripe_paid=?, notes=? WHERE id=?`).bind(
      m.name, m.description, m.item_type, m.year, m.condition_stars, m.price_cents,
      m.cost_cents, m.in_booth ? 1 : 0, m.booth_id, m.seller, m.status, m.image_key, now, m.sold_at,
      m.stripe_paid ? 1 : 0, m.notes, id,
    ).run()
  }
  return getItem(db, id)
}

async function markSold(db: D1Database, id: string) {
  const existing = await getItem(db, id)
  if (!existing) return null
  if (existing.status === 'sold') return existing
  return updateItem(db, id, { status: 'sold', sold_at: Date.now(), in_booth: false /* booth_id preserved — records where it sold */ })
}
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
async function setBulkBooth(db: D1Database, ids: string[], inBooth: boolean, boothId?: string | null): Promise<number> {
  const unique = Array.from(new Set(ids.filter(Boolean)))
  if (!unique.length) return 0
  const ph = unique.map(() => '?').join(',')
  const bid = inBooth ? (boothId || DEFAULT_BOOTHS[0]!.id) : null
  const r = await db.prepare(`UPDATE items SET in_booth=?, booth_id=?, updated_at=? WHERE id IN (${ph})`).bind(inBooth ? 1 : 0, bid, Date.now(), ...unique).run()
  return Number(r.meta?.changes || 0)
}

async function setBulkBoothId(db: D1Database, ids: string[], boothId: string | null): Promise<number> {
  const unique = Array.from(new Set(ids.filter(Boolean)))
  if (!unique.length) return 0
  const ph = unique.map(() => '?').join(',')
  const r = await db.prepare(`UPDATE items SET in_booth=?, booth_id=?, updated_at=? WHERE id IN (${ph})`).bind(boothId ? 1 : 0, boothId, Date.now(), ...unique).run()
  return Number(r.meta?.changes || 0)
}

async function deleteItem(db: D1Database, bucket: PhotoStore, id: string): Promise<{ imageKeys: string[] } | null> {
  const item = await getItem(db, id)
  if (!item) return null
  const keys = item.images.map((i) => i.image_key)
  if (item.image_key && !keys.includes(item.image_key)) keys.push(item.image_key)
  await db.prepare(`DELETE FROM item_images WHERE item_id = ?`).bind(id).run()
  await db.prepare(`DELETE FROM items WHERE id = ?`).bind(id).run()
  for (const k of keys) { await deleteImageBlob(bucket, k) }
  return { imageKeys: keys }
}

async function distinctSellers(db: D1Database): Promise<string[]> {
  const { results } = await db.prepare(`SELECT DISTINCT seller FROM items WHERE seller IS NOT NULL AND seller != '' ORDER BY seller`).all()
  return (results as any[]).map((r) => r.seller)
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

/** How many items currently carry a type (type-delete block guard). */
async function countItemsOfType(db: D1Database, type: string): Promise<number> {
  const row = await db.prepare(`SELECT COUNT(*) AS n FROM items WHERE item_type = ?`).bind(type).first() as any
  return Number(row?.n || 0)
}

// ---------- Seller / Consignor management (meta key `booth_sellers`) ----------

/** Managed seller list. Always includes DEFAULT_SELLERS (Owner) even before first save. */
async function listManagedSellers(db: D1Database): Promise<string[]> {
  const raw = await getMeta(db, SELLERS_META_KEY)
  let arr: string[] = []
  if (raw) {
    try { const parsed = JSON.parse(raw); if (Array.isArray(parsed)) arr = parsed.filter((s: any) => typeof s === 'string' && s) } catch {}
  }
  return Array.from(new Set([...DEFAULT_SELLERS, ...arr]))
}

/** Save the managed list. DEFAULT_SELLERS are always kept — the owner is never removable from the list itself. */
async function saveManagedSellers(db: D1Database, sellers: string[]): Promise<string[]> {
  const next = Array.from(new Set([...DEFAULT_SELLERS, ...sellers.filter(Boolean)])).sort()
  await setMeta(db, SELLERS_META_KEY, JSON.stringify(next))
  return next
}

/** Add a seller name (trimmed, deduped case-insensitively). Returns the canonical name + dup flag. */
async function addManagedSeller(db: D1Database, name: string): Promise<{ sellers: string[]; seller: string; dup: boolean }> {
  const list = await listManagedSellers(db)
  const dup = list.find((s) => s.toLowerCase() === name.toLowerCase())
  if (dup) return { sellers: list, seller: dup, dup: true }
  list.push(name)
  const sellers = await saveManagedSellers(db, list)
  return { sellers, seller: name, dup: false }
}

/** Remove a name from the managed list. */
async function removeManagedSeller(db: D1Database, name: string): Promise<string[]> {
  const list = (await listManagedSellers(db)).filter((s) => s !== name)
  return saveManagedSellers(db, list)
}

/** All seller chips: managed list + any seller already on items. */
async function allSellerChips(db: D1Database): Promise<string[]> {
  return Array.from(new Set([...(await listManagedSellers(db)), ...(await distinctSellers(db))])).sort()
}

/** How many items (any status) carry this seller name. */
async function countSellerItems(db: D1Database, seller: string): Promise<number> {
  const row = (await db.prepare(`SELECT COUNT(*) AS n FROM items WHERE seller = ?`).bind(seller).first()) as any
  return Number(row?.n || 0)
}

/** Rename a seller across every item that has it (merge). Returns number of items updated.
 *  Also renames the entry in the managed list so the old chip does not resurrect. */
async function renameItemSeller(db: D1Database, oldSeller: string, newSeller: string): Promise<number> {
  const r = await db.prepare(`UPDATE items SET seller = ?, updated_at = ? WHERE seller = ?`).bind(newSeller, Date.now(), oldSeller).run()
  const managed = await listManagedSellers(db)
  if (managed.includes(oldSeller)) {
    const next = managed.filter((s) => s !== oldSeller)
    if (!next.includes(newSeller)) next.push(newSeller)
    await saveManagedSellers(db, next)
  }
  return Number(r.meta?.changes || 0)
}

/** Move every item from one seller to another, then drop the old name from the managed list.
 *  Returns number of items moved. */
async function reassignItemSeller(db: D1Database, oldSeller: string, newSeller: string): Promise<number> {
  const r = await db.prepare(`UPDATE items SET seller = ?, updated_at = ? WHERE seller = ?`).bind(newSeller, Date.now(), oldSeller).run()
  await removeManagedSeller(db, oldSeller)
  return Number(r.meta?.changes || 0)
}

/** Item-form context: chips + per-seller item counts + protected names, in one round trip. */
async function sellerChipsForForm(db: D1Database): Promise<{ sellers: string[]; protectedSellers: string[]; sellerCounts: Record<string, number> }> {
  const sellers = await allSellerChips(db)
  const { results } = await db.prepare(`SELECT seller, COUNT(*) AS n FROM items WHERE seller IS NOT NULL AND seller != '' GROUP BY seller`).all()
  const sellerCounts: Record<string, number> = Object.create(null)
  for (const r of (results || []) as any[]) sellerCounts[r.seller] = Number(r.n) || 0
  return { sellers, protectedSellers: PROTECTED_SELLERS, sellerCounts }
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
  const net=items.reduce((n,it)=>n+it.price_cents-mallFee(it.price_cents,rate(it)),0)
  const bySeller:Record<string,{count:number;gross:number;fee:number}>=Object.create(null)
  for(const it of items){const k=it.seller||'—'; const r=bySeller[k]??={count:0,gross:0,fee:0}; r.count++;r.gross+=it.price_cents;r.fee+=mallFee(it.price_cents,rate(it))}
  return {items,gross,net,count:items.length,bySeller}
}
function rowToPayment(row: any): SellerPayment {
  return {
    id: row.id,
    seller: row.seller,
    amount_cents: row.amount_cents,
    paid_at: row.paid_at,
    applies_to_month: row.applies_to_month || '',
    method: row.method ?? null,
    note: row.note ?? null,
    item_ids: row.item_ids ?? null,
    nonce: row.nonce ?? null,
    voided_at: row.voided_at ?? null,
    created_at: row.created_at,
  }
}

async function listPayments(db: D1Database, seller?: string, monthKey?: string): Promise<SellerPayment[]> {
  let sql = `SELECT * FROM seller_payments WHERE voided_at IS NULL`
  const params: any[] = []
  if (seller) { sql += ` AND seller = ?`; params.push(seller) }
  if (monthKey) { sql += ` AND applies_to_month = ?`; params.push(monthKey) }
  sql += ` ORDER BY paid_at DESC, created_at DESC`
  const { results } = await db.prepare(sql).bind(...params).all()
  return ((results || []) as any[]).map(rowToPayment)
}

async function getPaymentByNonce(db: D1Database, nonce: string): Promise<SellerPayment | null> {
  if (!nonce) return null
  const row = await db.prepare(`SELECT * FROM seller_payments WHERE nonce = ?`).bind(nonce).first() as any
  return row ? rowToPayment(row) : null
}

async function insertPayment(db: D1Database, input: {
  seller: string
  amount_cents: number
  paid_at: number
  applies_to_month: string
  method?: string | null
  note?: string | null
  item_ids?: string | null
  nonce: string
}): Promise<void> {
  await db.prepare(`
    INSERT INTO seller_payments (
      id, seller, amount_cents, paid_at, applies_to_month, method, note, item_ids, nonce, voided_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)
  `).bind(
    nanoid(12), input.seller, input.amount_cents, input.paid_at, input.applies_to_month,
    input.method || null, input.note || null, input.item_ids || null, input.nonce, Date.now(),
  ).run()
}

function rowToExpense(row: any): BoothExpense {
  return {
    id: row.id,
    spent_on: String(row.spent_on || '').slice(0, 10),
    description: String(row.description || ''),
    amount_cents: Number(row.amount_cents) || 0,
    hours: Number(row.hours) || 0,
    person: String(row.person || ''),
    miles: Number(row.miles) || 0,
    created_at: Number(row.created_at) || 0,
  }
}

async function listExpenses(db: D1Database, monthKey?: string): Promise<BoothExpense[]> {
  let sql = `SELECT * FROM booth_expenses`
  const params: any[] = []
  if (monthKey) {
    sql += ` WHERE substr(spent_on, 1, 7) = ?`
    params.push(monthKey)
  }
  sql += ` ORDER BY spent_on DESC, created_at DESC`
  const { results } = await db.prepare(sql).bind(...params).all()
  return ((results || []) as any[]).map(rowToExpense)
}

async function insertExpense(db: D1Database, input: { spent_on: string; description: string; amount_cents: number; hours: number; person: string; miles: number }): Promise<void> {
  await db.prepare(`
    INSERT INTO booth_expenses (id, spent_on, description, amount_cents, hours, person, miles, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(nanoid(12), input.spent_on, input.description, input.amount_cents, input.hours, input.person, input.miles, Date.now()).run()
}

async function deleteExpenseRow(db: D1Database, id: string): Promise<void> {
  await db.prepare(`DELETE FROM booth_expenses WHERE id = ?`).bind(id).run()
}

// ---------- Local image storage ----------
function guessExt(mime: string, name: string): string {
  if (mime.includes('png')) return 'png'
  if (mime.includes('webp')) return 'webp'
  if (mime.includes('gif')) return 'gif'
  if (mime.includes('jpeg') || mime.includes('jpg')) return 'jpg'
  const m = name.toLowerCase().match(/\.([a-z0-9]+)$/)
  if (m && ['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(m[1])) return m[1] === 'jpeg' ? 'jpg' : m[1]
  return 'jpg'
}

async function saveImageBlob(bucket: PhotoStore, file: File): Promise<string> {
  const ext = guessExt(file.type, file.name)
  const key = `${nanoid(14)}.${ext}`
  const ab = await file.arrayBuffer()
  await bucket.put(key, ab, {
    httpMetadata: {
      contentType: file.type || 'image/jpeg',
      cacheControl: 'public, max-age=3600',
    },
  })
  return key
}

async function getImageBlob(bucket: PhotoStore, key: string): Promise<{ data: Uint8Array; mime: string } | null> {
  const obj = await bucket.get(key)
  if (!obj) return null
  const ab = await obj.arrayBuffer()
  const mime = obj.httpMetadata?.contentType || 'image/jpeg'
  return { data: new Uint8Array(ab), mime }
}

async function deleteImageBlob(bucket: PhotoStore, key: string | null | undefined) {
  if (!key) return
  await bucket.delete(key)
}

// ---------- Form parsing ----------
function parseItemForm(
  form: FormData,
  validBoothIds: Set<string> = new Set(configuredBooths(DEFAULT_BOOTHS).map((b) => b.id)),
): { input: ItemInput; error?: string } {
  const name = String(form.get('name') || '').trim()
  if (!name) return { input: {} as any, error: 'Please give the item a name' }
  const priceRaw = String(form.get('price') || '0')
  const price_cents = dollarsToCents(priceRaw)
  if (price_cents <= 0) return { input: {} as any, error: 'Please add a price' }
  const condition_stars = form.get('condition_stars') ? Number(form.get('condition_stars')) : null
  const boothLoc = String(form.get('booth_loc') || '').trim()
  let in_booth = form.get('in_booth') === '1' || form.get('in_booth') === 'on'
  let booth_id: string | null = String(form.get('booth_id') || '').trim() || null
  if (boothLoc === 'warehouse') {
    in_booth = false
    booth_id = null
  } else if (boothLoc && validBoothIds.has(boothLoc)) {
    in_booth = true
    booth_id = boothLoc
  } else if (in_booth) {
    if (!booth_id || !validBoothIds.has(booth_id)) booth_id = DEFAULT_BOOTHS[0]!.id
  } else {
    booth_id = null
  }
  const loc = syncBoothFields({ booth_id, in_booth })
  const input: ItemInput = {
    name,
    description: (String(form.get('description') || '')).trim() || null,
    item_type: (String(form.get('item_type') || '')).trim() || null,
    year: (String(form.get('year') || '')).trim() || null,
    condition_stars: (condition_stars && condition_stars >= 1 && condition_stars <= 5) ? condition_stars : null,
    price_cents,
    cost_cents: (() => { const raw = String(form.get('cost_cents') || form.get('cost') || '').trim(); return raw ? dollarsToCents(raw) : null })(),
    in_booth: loc.in_booth,
    booth_id: loc.booth_id,
    seller: (String(form.get('seller') || '')).trim() || null,
    sku: (() => { const raw = String(form.get('sku') || '').trim(); if (!raw) return null; const n = Number(raw); return Number.isFinite(n) ? n : null })(),
    notes: (String(form.get('notes') || '')).trim() || null,
  }
  return { input }
}

const MAX_PHOTOS_PER_ITEM = 5
const MAX_PHOTO_BYTES = 8 * 1024 * 1024

async function collectPhotoKeys(bucket: PhotoStore, form: FormData): Promise<{ keys: string[]; error?: string }> {
  const files: File[] = []
  for (const val of form.getAll('photo')) { if (val instanceof File && val.size > 0) files.push(val) }
  for (const val of form.getAll('photos')) { if (val instanceof File && val.size > 0) files.push(val) }
  if (files.length > MAX_PHOTOS_PER_ITEM) return { keys: [], error: `Too many photos — max ${MAX_PHOTOS_PER_ITEM} per item.` }
  const nonImage = files.find((f) => !f.type.startsWith('image/'))
  if (nonImage) return { keys: [], error: 'Photos must be image files.' }
  const tooBig = files.find((f) => f.size > MAX_PHOTO_BYTES)
  if (tooBig) return { keys: [], error: 'One photo is too large (max 8 MB). Try a smaller photo.' }
  const keys: string[] = []
  try { for (const f of files) keys.push(await saveImageBlob(bucket,f)) }
  catch (e:any) {console.error('photo save failed:', e?.code || '', e?.message || e);if(keys.length)await bucket.delete(keys);return {keys:[],error:'Photo could not be saved ('+(e?.code||e?.message||'unknown')+'). Try a smaller JPEG, PNG or WebP.'}}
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
  if (saved === 'type_deleted') return { type: 'ok', msg: 'Type removed. No items carried it.' }
  if (saved === 'type_in_use') return { type: 'err', msg: `That Type is still on ${c.req.query('n') || '?'} item(s) — rename those items to another type first, then delete.` }
  if (saved === 'type_reassigned') return { type: 'ok', msg: `Type removed — ${c.req.query('n') || '0'} item(s) renamed to a different type.` }
  if (saved === 'type_bad') return { type: 'err', msg: 'Please provide a Type value.' }
  if (saved === 'type_same') return { type: 'info', msg: 'The Type is already named that.' }
  if (saved === 'seller_added') return { type: 'ok', msg: `Seller added: ${c.req.query('s') || ''}` }
  if (saved === 'seller_dup') return { type: 'info', msg: `${c.req.query('s') || 'That seller'} is already in your seller list.` }
  if (saved === 'seller_renamed') return { type: 'ok', msg: `Seller renamed on ${c.req.query('n') || '0'} item(s).` }
  if (saved === 'seller_deleted') return { type: 'ok', msg: `Seller removed: ${c.req.query('s') || ''}` }
  if (saved === 'seller_in_use') return { type: 'err', msg: `${c.req.query('s') || 'That seller'} still has ${c.req.query('n') || '0'} item(s). Reassign them to another seller first, then remove.` }
  if (saved === 'seller_reassigned') return { type: 'ok', msg: `Moved ${c.req.query('n') || '0'} item(s) to ${c.req.query('s') || 'another seller'}.` }
  if (saved === 'seller_bad') return { type: 'err', msg: 'Please provide a seller name.' }
  if (saved === 'seller_same') return { type: 'info', msg: 'That seller is already named that.' }
  if (saved === 'seller_protected') return { type: 'err', msg: `${PROTECTED_SELLERS.join(', ')} is you — this seller cannot be renamed or removed.` }
  if (saved === 'bulk_sold') return { type: 'ok', msg: `Marked ${c.req.query('n') || '0'} item(s) sold — removed from public site.` }
  if (saved === 'bulk_booth') return { type: 'ok', msg: `${c.req.query('m') === 'in' ? 'Moved to' : 'Moved out of'} booth: ${c.req.query('n') || '0'} item(s).` }
  if (saved === 'bulk_empty') return { type: 'info', msg: 'Select at least one item first.' }
  if (saved === 'paid') return { type: 'ok', msg: 'Marked selected item(s) as paid.' }
  if (saved === 'empty') return { type: 'info', msg: 'Select at least one item first.' }
  if (saved === 'payment') return { type: 'ok', msg: `Recorded ${c.req.query('amt') || 'a'} payment.` }
  if (saved === 'overpay') return { type: 'err', msg: `That amount is more than remaining (${c.req.query('max') || '$0.00'}).` }
  if (saved === 'pay_bad') return { type: 'err', msg: 'Enter a valid dollar amount greater than zero.' }
  if (saved === 'pay_dup') return { type: 'info', msg: 'Already recorded — double-tap ignored.' }
  if (saved === 'pay_void') return { type: 'ok', msg: 'Payment voided.' }
  if (saved === 'deleted') return { type: 'ok', msg: 'Item deleted.' }
  if (saved === 'restocked') return { type: 'ok', msg: 'Item is back in stock.' }
  if (saved === 'photodel') return { type: 'ok', msg: 'Photo removed.' }
  if (saved === 'settings') return { type: 'ok', msg: 'Booth settings saved.' }
  if (saved === 'expense') return { type: 'ok', msg: 'Expense logged.' }
  if (saved === 'expense_bad') return { type: 'err', msg: 'Enter a description and a dollar amount greater than zero.' }
  if (saved === 'expense_del') return { type: 'ok', msg: 'Expense deleted.' }
  if (saved === 'sku_clash') return { type: 'err', msg: 'That SKU is already in use — kept the original SKU.' }
  if (saved === '1' && path.endsWith('/new')) return { type: 'ok', msg: 'Saved — add another.' }
  if (saved === '1' && path.includes('/stock')) return { type: 'ok', msg: 'Item added.' }
  if (saved === '1') return { type: 'ok', msg: 'Saved.' }
  return undefined
}

function secretsOk(env: Env): boolean {
  return !!(env.ADMIN_PASSWORD?.length>=12 && env.SESSION_SECRET?.length>=32 && env.SETTINGS_KEY?.length>=32)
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
  if(!await isAuthed(c,c.env.SESSION_SECRET)){
    if(!current().galleryEnabled)return c.notFound()
    const listed=await c.env.DB.prepare("SELECT 1 FROM items i LEFT JOIN item_images m ON i.id=m.item_id WHERE i.status='in_stock' AND (i.image_key=? OR m.image_key=?) LIMIT 1").bind(key,key).first()
    if(!listed)return c.notFound()
  }
  const blob=await getImageBlob(photoStore(c.env.PHOTOS),key)
  if(!blob)return c.notFound()
  return new Response(blob.data as BodyInit,{headers:{'Content-Type':blob.mime,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}})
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
  const s = current()
  const counts = await getCounts(db, s)
  const recent = await listItems(db, { status: 'all', limit: 12 })
  recent.forEach((it) => { it.booth_code = boothCodeForItem(it, s.booths) })
  return html(c, adminHome(counts, recent, flashFromQuery(c)))
})

app.get('/admin/stock', async (c) => {
  const env = c.env
  const g = await guard(c, env); if (g) return g
  const db = env.DB
  const q = normalizeSearchQuery(c.req.query('q'))
  const in_booth = c.req.query('in_booth') || ''
  const booth_id = c.req.query('booth_id') || c.req.query('booth_code') || ''
  const needs_photo = c.req.query('needs_photo') === '1'
  const seller = c.req.query('seller') || ''
  const item_type = c.req.query('item_type') || ''
  const s = current()
  const boothFilter = booth_id || undefined
  const [items, counts, sellers, types, suggestNames] = await Promise.all([
    listItems(db, {
      status: 'in_stock',
      q: q || undefined,
      in_booth: in_booth === '1' ? true : in_booth === '0' ? false : null,
      booth_id: boothFilter || null,
      needs_photo: needs_photo || undefined,
      seller: seller || null,
      item_type: item_type || null,
      limit: 5000,
    }),
    getCounts(db, s),
    distinctSellers(db),
    distinctTypes(db),
    searchSuggestNames(db),
  ])
  items.forEach((it) => { it.booth_code = boothCodeForItem(it, s.booths) })
  return html(c, adminStockPage({ items, counts, q, in_booth, booth_id: boothFilter, needs_photo, seller, item_type, sellers, types, suggestNames, settings: s, flash: flashFromQuery(c) }))
})

// Print by SKU: paste/dictate SKU numbers, resolve to items, preselect them for the normal print flow.
app.post('/admin/stock/sku', async (c) => {
  const env = c.env
  const g = await guard(c, env); if (g) return g
  const db = env.DB
  const form = await c.req.formData()
  const raw = String(form.get('skus') || '')
  const nums = (raw.match(/\d+/g) || []).map((n) => parseInt(n, 10)).filter((n) => Number.isFinite(n) && n > 0)
  const s = current()
  const baseOpts = async (banner: string, preselectAll: boolean, items: Item[]) => {
    const [counts, sellers, types, suggestNames] = await Promise.all([getCounts(db, s), distinctSellers(db), distinctTypes(db), searchSuggestNames(db)])
    return html(c, adminStockPage({
      items, counts, q: '', in_booth: '', needs_photo: false, seller: '', item_type: '',
      sellers, types, suggestNames, settings: s, flash: '',
      skuBanner: banner, skuPasteBack: raw, preselectAll,
    }))
  }
  if (!nums.length) {
    return baseOpts('<div style="background:var(--card);border:1px solid #c86a2b;border-radius:12px;padding:12px 14px;margin-bottom:14px;font-weight:700">No SKU numbers found in that text. Paste or dictate numbers, then tap Find SKUs.</div>', false, await listItems(db, { status: 'in_stock', limit: 5000 }))
  }
  const uniqSkus = [...new Set(nums)]
  const bySku = new Map<number, any>()
  for (let i = 0; i < uniqSkus.length; i += 80) {
    const chunk = uniqSkus.slice(i, i + 80)
    const ph = chunk.map(() => '?').join(',')
    const { results } = await db.prepare(`SELECT ${LIST_COLS} FROM items WHERE sku IN (${ph})`).bind(...chunk).all()
    for (const row of (results || []) as any[]) bySku.set(Number(row.sku), rowToItem(row, []))
  }
  const selected: Item[] = []
  const problems: string[] = []
  const repeatCount = new Map<number, number>()
  for (const sku of nums) {
    const it = bySku.get(sku)
    if (!it) { problems.push(`SKU ${sku} — not found`); continue }
    if (it.status !== 'in_stock') { problems.push(`SKU ${sku} — ${it.status === 'sold' ? 'sold' : 'deleted'}, skipped`); continue }
    repeatCount.set(sku, (repeatCount.get(sku) || 0) + 1)
    selected.push(it)
  }
  for (const [sku, n] of repeatCount) if (n > 1) problems.push(`SKU ${sku} listed ${n}× — printing ${n} labels`)
  const lines: string[] = []
  if (selected.length) lines.push(`<strong>${selected.length} label${selected.length === 1 ? '' : 's'} selected below — tap Print labels.</strong>`)
  for (const p of problems) lines.push(`<span style="color:#c86a2b;font-weight:700">${esc(p)}</span>`)
  const banner = lines.length
    ? `<div style="background:var(--card);border:1px solid var(--line);border-radius:12px;padding:12px 14px;margin-bottom:14px">${lines.join('<br/>')}</div>`
    : ''
  if (!selected.length) {
    const items = await listItems(db, { status: 'in_stock', limit: 5000 })
    const noMatch = `<div style="background:var(--card);border:1px solid #c86a2b;border-radius:12px;padding:12px 14px;margin-bottom:14px">${lines.join('<br/>')}</div>`
    return baseOpts(noMatch, false, items)
  }
  return baseOpts(banner, true, selected)
})

app.get('/admin/new', async (c) => {
  const env = c.env
  const g = await guard(c, env); if (g) return g
  const db = env.DB
  const s = current()
  return html(c, itemFormPage({ mode: 'new', ...(await sellerChipsForForm(db)), types: await allTypeChips(db), pinnedTypes: await listPinnedTypes(db), nextSku: await nextSku(db), settings: s, flash: flashFromQuery(c) }))
})

app.post('/admin/new', async (c) => {
  const env = c.env
  const g = await guard(c, env); if (g) return g
  const db = env.DB
  const form = await c.req.formData()
  const s = current()
  const validBooths = new Set(configuredBooths(s.booths).map((b) => b.id))
  const parsed = parseItemForm(form, validBooths)
  if (parsed.error) return html(c, itemFormPage({ mode: 'new', ...(await sellerChipsForForm(db)), types: await allTypeChips(db), pinnedTypes: await listPinnedTypes(db), nextSku: await nextSku(db), settings: s, error: parsed.error }), 400)
  const photoRes = await collectPhotoKeys(photoStore(env.PHOTOS), form)
  if (photoRes.error) return html(c, itemFormPage({ mode: 'new', ...(await sellerChipsForForm(db)), types: await allTypeChips(db), pinnedTypes: await listPinnedTypes(db), nextSku: await nextSku(db), error: photoRes.error }), 400)
  const keys = photoRes.keys
  const item = await createItem(db, { ...parsed.input, image_key: keys[0] ?? null })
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
  const s = current()
  return html(c, itemFormPage({ mode: 'edit', item, ...(await sellerChipsForForm(db)), types: await allTypeChips(db), pinnedTypes: await listPinnedTypes(db), nextSku: await nextSku(db), settings: s, backHref, flash: flashFromQuery(c) }))
})

app.post('/admin/item/:id', async (c) => {
  const env = c.env
  const g = await guard(c, env); if (g) return g
  const db = env.DB
  const id = c.req.param('id')
  const existing = await getItem(db, id)
  if (!existing) return c.redirect('/admin/stock')
  const form = await c.req.formData()
  const s = current()
  const validBooths = new Set(configuredBooths(s.booths).map((b) => b.id))
  const parsed = parseItemForm(form, validBooths)
  if (parsed.error) return html(c, itemFormPage({ mode: 'edit', item: existing, ...(await sellerChipsForForm(db)), types: await allTypeChips(db), pinnedTypes: await listPinnedTypes(db), nextSku: await nextSku(db), settings: s, error: parsed.error }), 400)
  const photoRes = await collectPhotoKeys(photoStore(env.PHOTOS), form)
  if (photoRes.error) return html(c, itemFormPage({ mode: 'edit', item: existing, ...(await sellerChipsForForm(db)), types: await allTypeChips(db), pinnedTypes: await listPinnedTypes(db), nextSku: await nextSku(db), error: photoRes.error }), 400)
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
  return c.redirect(skuClash ? `/admin/item/${id}?saved=sku_clash` : '/admin?saved=1')
})

app.post('/admin/item/:id/sold', async (c) => {
  const env = c.env
  const g = await guard(c, env); if (g) return g
  const id = c.req.param('id')
  const existing = await getItem(c.env.DB, id)
  if (existing?.status === 'sold') return c.redirect('/admin/sold?saved=sold')
  await markSold(c.env.DB, id)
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
  await deleteItem(c.env.DB, photoStore(c.env.PHOTOS), c.req.param('id'))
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

// Delete a Type. A type with 0 items deletes clean (pinned types included).
// When items still carry the type the delete is BLOCKED (block-warn-reassign)
// unless the request also carries new_type — then those items are renamed to
// the new type first and the old type is dropped. Items are NEVER deleted or
// silently cleared by this route.
app.post('/admin/types/delete', async (c) => {
  const env = c.env
  const g = await guard(c, env); if (g) return g
  const form = await c.req.parseBody()
  const ajax = String(form.ajax || '') === '1'
  const type = String(form.type || '').trim()
  const newType = String(form.new_type || '').trim()
  if (!type) {
    return ajax ? c.json({ ok: false, error: 'type_bad' }, 400) : c.redirect('/admin/stock?saved=type_bad')
  }
  if (newType === type) {
    return ajax ? c.json({ ok: false, error: 'type_same' }, 400) : c.redirect('/admin/stock?saved=type_same')
  }
  const count = await countItemsOfType(env.DB, type)
  if (count === 0) {
    const n = await clearItemType(env.DB, type)
    if (ajax) return c.json({ ok: true, action: 'deleted', n, type })
    return c.redirect(`/admin/stock?saved=type_deleted&n=${n}`)
  }
  if (!newType) {
    if (ajax) return c.json({ ok: false, blocked: true, count, error: 'type_in_use' }, 400)
    return c.redirect(`/admin/stock?saved=type_in_use&n=${count}`)
  }
  const n = await renameItemType(env.DB, type, newType)
  if (ajax) return c.json({ ok: true, action: 'reassigned', n, oldType: type, newType })
  return c.redirect(`/admin/stock?saved=type_reassigned&n=${n}`)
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


// ---------- Seller / Consignor management routes ----------
// Owner (PROTECTED_SELLERS) renders as a chip but is never renamable or removable.

// Add a seller to the managed list (trim; dedupe case-insensitively).
app.post('/admin/sellers/add', async (c) => {
  const env = c.env
  const g = await guard(c, env); if (g) return g
  const form = await c.req.parseBody()
  const ajax = String(form.ajax || '') === '1'
  const name = String(form.name || '').trim()
  const fail = (code: string) =>
    ajax ? c.json({ ok: false, error: code }, 400) : c.redirect(`/admin/stock?saved=${code}`)
  if (!name) return fail('seller_bad')
  const res = await addManagedSeller(env.DB, name)
  if (ajax) return c.json({ ok: true, action: 'added', seller: res.seller, dup: res.dup, sellers: res.sellers })
  return c.redirect(`/admin/stock?saved=${res.dup ? 'seller_dup' : 'seller_added'}&s=${encodeURIComponent(res.seller)}`)
})

// Rename a seller across every item that has it (merge; fixes misspellings).
app.post('/admin/sellers/rename', async (c) => {
  const env = c.env
  const g = await guard(c, env); if (g) return g
  const form = await c.req.parseBody()
  const ajax = String(form.ajax || '') === '1'
  const oldSeller = String(form.old_seller || '').trim()
  const newSeller = String(form.new_seller || '').trim()
  const fail = (code: string) =>
    ajax ? c.json({ ok: false, error: code }, 400) : c.redirect(`/admin/stock?saved=${code}`)
  if (!oldSeller || !newSeller) return fail('seller_bad')
  if (oldSeller === newSeller) return fail('seller_same')
  if (PROTECTED_SELLERS.includes(oldSeller)) return fail('seller_protected')
  const n = await renameItemSeller(env.DB, oldSeller, newSeller)
  if (ajax) return c.json({ ok: true, action: 'renamed', n, oldSeller, newSeller })
  return c.redirect(`/admin/stock?saved=seller_renamed&n=${n}`)
})

// Remove a seller from the managed list. BLOCKED with a warning when items still carry
// the name — reassign those items first (POST /admin/sellers/reassign), then delete.
app.post('/admin/sellers/delete', async (c) => {
  const env = c.env
  const g = await guard(c, env); if (g) return g
  const form = await c.req.parseBody()
  const ajax = String(form.ajax || '') === '1'
  const name = String(form.name || '').trim()
  const fail = (code: string) =>
    ajax ? c.json({ ok: false, error: code }, 400) : c.redirect(`/admin/stock?saved=${code}`)
  if (!name) return fail('seller_bad')
  if (PROTECTED_SELLERS.includes(name)) return fail('seller_protected')
  const count = await countSellerItems(env.DB, name)
  if (count > 0) {
    if (ajax) return c.json({ ok: false, error: 'seller_in_use', count, seller: name }, 400)
    return c.redirect(`/admin/stock?saved=seller_in_use&n=${count}&s=${encodeURIComponent(name)}`)
  }
  const sellers = await removeManagedSeller(env.DB, name)
  if (ajax) return c.json({ ok: true, action: 'deleted', seller: name, sellers })
  return c.redirect(`/admin/stock?saved=seller_deleted&s=${encodeURIComponent(name)}`)
})

// Move every item from one seller to another, then drop the old name from the managed list.
app.post('/admin/sellers/reassign', async (c) => {
  const env = c.env
  const g = await guard(c, env); if (g) return g
  const form = await c.req.parseBody()
  const ajax = String(form.ajax || '') === '1'
  const oldSeller = String(form.old_seller || '').trim()
  const newSeller = String(form.new_seller || '').trim()
  const fail = (code: string) =>
    ajax ? c.json({ ok: false, error: code }, 400) : c.redirect(`/admin/stock?saved=${code}`)
  if (!oldSeller || !newSeller) return fail('seller_bad')
  if (oldSeller === newSeller) return fail('seller_same')
  if (PROTECTED_SELLERS.includes(oldSeller)) return fail('seller_protected')
  const n = await reassignItemSeller(env.DB, oldSeller, newSeller)
  if (ajax) return c.json({ ok: true, action: 'reassigned', n, oldSeller, newSeller })
  return c.redirect(`/admin/stock?saved=seller_reassigned&n=${n}&s=${encodeURIComponent(newSeller)}`)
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
  const boothId = String(form.get('booth_id') || form.get('booth_code') || '').trim() || null
  if (!ids.length) return c.redirect('/admin/stock?saved=bulk_empty')
  const n = await setBulkBooth(env.DB, ids, inBooth, boothId)
  return c.redirect(`/admin/stock?saved=bulk_booth&n=${n}&m=${inBooth ? 'in' : 'out'}`)
})

app.post('/admin/bulk-booth', async (c) => {
  const env = c.env
  const g = await guard(c, env); if (g) return g
  const form = await c.req.formData()
  const ids = (form.getAll('ids') as string[]).map((s: any) => String(s).trim()).filter(Boolean)
  const boothRaw = String(form.get('booth_id') || '').trim()
  const settings = current()
  const valid = new Set(configuredBooths(settings.booths).map((b) => b.id))
  if (!ids.length) return c.redirect('/admin/stock?saved=bulk_empty')
  const boothId = boothRaw && valid.has(boothRaw) ? boothRaw : null
  const n = await setBulkBoothId(env.DB, ids, boothId)
  return c.redirect(`/admin/stock?saved=bulk_booth&n=${n}&m=${boothId ? 'in' : 'out'}`)
})

app.post('/admin/item/:id/photo/:imageId/delete', async (c) => {
  const env = c.env
  const g = await guard(c, env); if (g) return g
  const r = await removeImageRow(env.DB, photoStore(env.PHOTOS), c.req.param('imageId'), c.req.param('id'))
  if (r) return c.redirect(`/admin/item/${r.itemId}?saved=photodel`)
  return c.redirect(`/admin/item/${c.req.param('id')}`)
})

app.post('/admin/image/:imageId/delete', async (c) => {
  const env = c.env
  const g = await guard(c, env); if (g) return g
  const db = env.DB
  const r = await removeImageRow(db, photoStore(env.PHOTOS), c.req.param('imageId'))
  if (r) return c.redirect(`/admin/item/${r.itemId}`)
  return c.redirect('/admin/stock')
})

app.get('/admin/sold', async (c) => {
  const env = c.env
  const g = await guard(c, env); if (g) return g
  const db = env.DB
  const pct = 0 // displayed net uses item-level rates, not a blended percentage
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
// Expenses
app.get('/admin/expenses', async (c) => {
  const env = c.env
  const g = await guard(c, env); if (g) return g
  const db = env.DB

  const monthRaw = c.req.query('month')
  const months = lastMonths(24)
  const current = monthRaw === undefined || monthRaw === null
    ? (months[0] || '')
    : (monthRaw === '' ? '' : (months.includes(monthRaw) ? monthRaw : (months[0] || '')))
  const expenses = await listExpenses(db, current || undefined)
  const known = await distinctSellers(db)
  return html(c, expensesPage({
    expenses,
    months,
    month: current,
    sellers: Array.from(new Set(['Owner', ...known])).sort(),
    flash: flashFromQuery(c),
  }))
})

app.post('/admin/expenses/add', async (c) => {
  const env = c.env
  const g = await guard(c, env); if (g) return g
  const db = env.DB

  const form = await c.req.formData()
  const month = String(form.get('month') || '')
  const spentOn = String(form.get('spent_on') || '').trim()
  const description = String(form.get('description') || '').trim()
  const amountCents = dollarsToCents(String(form.get('amount') || ''))
  const hoursRaw = Number(String(form.get('hours') || '').trim())
  const hours = Number.isFinite(hoursRaw) && hoursRaw > 0 ? Math.round(hoursRaw * 100) / 100 : 0
  let person = String(form.get('person') || '').trim().slice(0, 40)
  if (person === '__other') person = String(form.get('person_other') || '').trim().slice(0, 40)
  const milesRaw = Number(String(form.get('miles') || '').trim())
  const miles = Number.isFinite(milesRaw) && milesRaw > 0 ? Math.round(milesRaw * 10) / 10 : 0
  const validAmount = amountCents >= 1
  const validMiles = miles > 0 && miles < 5000
  if (Number(form.get('amount'))<0 || !description || (!validAmount && !hours && !validMiles) || hours > 1000 || !/^\d{4}-\d{2}-\d{2}$/.test(spentOn)) {
    return c.redirect(`/admin/expenses?month=${encodeURIComponent(month)}&saved=expense_bad`)
  }
  await insertExpense(db, { spent_on: spentOn, description: description.slice(0, 120), amount_cents: validAmount ? amountCents : 0, hours, person, miles })
  return c.redirect(`/admin/expenses?month=${encodeURIComponent(month)}&saved=expense`)
})

app.post('/admin/expenses/delete', async (c) => {
  const env = c.env
  const g = await guard(c, env); if (g) return g
  const db = env.DB

  const form = await c.req.formData()
  const id = String(form.get('id') || '')
  const month = String(form.get('month') || '')
  if (id) await deleteExpenseRow(db, id)
  return c.redirect(`/admin/expenses?month=${encodeURIComponent(month)}&saved=expense_del`)
})

app.get('/admin/qr', async (c) => {
  const env = c.env
  const g = await guard(c, env); if (g) return g
  const host = c.req.header('x-forwarded-host') || c.req.header('host') || 'booth-staging.workers.dev'
  const proto = c.req.header('x-forwarded-proto') || 'https'
  return html(c, qrPage(`${proto}://${host}/`))
})

app.get('/admin/help', async (c) => {
  const env = c.env
  const g = await guard(c, env); if (g) return g
  return html(c, helpPage())
})

app.get('/admin/export.csv', async (c) => {
  const env = c.env
  const g = await guard(c, env); if (g) return g
  const items = await listItems(env.DB, { status: 'all', limit: 10000 })
  const rows = [['sku','name','type','year','condition','price_cents','status','in_booth','seller','created_at','sold_at'].join(',')]
  for (const it of items) {
    const vals = [it.sku ?? '', it.name, it.item_type ?? '', it.year ?? '', it.condition_stars ?? '', it.price_cents, it.status, it.in_booth ? 1 : 0, it.seller ?? '', it.created_at, it.sold_at ?? '']
    rows.push(vals.map(csvEscape).join(','))
  }
  return new Response(rows.join('\n'), { headers: { 'Content-Type': 'text/csv', 'Content-Disposition': 'attachment; filename="booth-inventory.csv"', 'Cache-Control': 'private, no-store' } })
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
  // Generate labels for all selected items
  const items = await getItemsByIds(env.DB, ids)
  if (items.length!==ids.length || ids.length>50 || items.some(i=>i.status!=='in_stock')) {
    return c.text('Choose up to 50 available items.', 400)
  }
  const s = current()
  const selected = String(form.get("print_booth_id") || "").trim()
  if (selected && !configuredBooths(s.booths).some(b => b.id === selected)) return c.text("Booth no longer available. Refresh and select again.", 400)
  const labelData = itemsToLabelData(items, s.booths, selected)

  const startSlotRaw = form.get('start_slot')
  const startSlot = startSlotRaw ? parseInt(String(startSlotRaw), 10) : undefined
  const customSlotsRaw = form.get('custom_slots')
  let customSlots: number[] | undefined
  if (customSlotsRaw) {
    customSlots = String(customSlotsRaw)
      .split(',')
      .map((s) => parseInt(s.trim(), 10))
      .filter((n) => !isNaN(n) && n >= 1 && n <= 50)
  }

  const pdf = await buildLabelsPdf(labelData, undefined, { startSlot, customSlots })
  const stamp = new Date().toISOString().slice(0, 10)
  // Copy into a tight ArrayBuffer — pdf.buffer may be a larger pooled buffer
  const ab = pdf.buffer.slice(pdf.byteOffset, pdf.byteOffset + pdf.byteLength) as ArrayBuffer
  return new Response(ab, {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="booth-labels-${stamp}.pdf"`,
      'Cache-Control': 'no-store',
    },
  })
})



function csvEscape(s: any): string {
  const raw=String(s??''); const str=/^\s*[=+@-]/.test(raw)?"'"+raw:raw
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

async function listSeenKeysFor(db: D1Database, metaKey: string): Promise<Set<string>> {
  const raw = await getMeta(db, metaKey)
  if (!raw) return new Set()
  try {
    const arr = JSON.parse(raw)
    return new Set(Array.isArray(arr) ? arr.filter((s: any) => typeof s === 'string') : [])
  } catch { return new Set() }
}

async function saveSeenKeysFor(db: D1Database, metaKey: string, keys: Set<string>) {
  const arr = Array.from(keys)
  await setMeta(db, metaKey, JSON.stringify(arr.slice(-400)))
}
async function notifySold(env: Env, items: Array<{ sku: number; name: string; sellPrice?: string }>) {
  if (!items.length) return { sent: 0, dead: 0, skipped: 0 }
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) return { sent: 0, dead: 0, skipped: items.length }
  const subs = await listPushSubs(env.DB)
  if (!subs.length) return { sent: 0, dead: 0, skipped: items.length }
  const subject=env.VAPID_SUBJECT
  if(!subject)return {sent:0,dead:0,skipped:items.length}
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
        vapidPublicKey: env.VAPID_PUBLIC_KEY,
        vapidPrivateKey: env.VAPID_PRIVATE_KEY,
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

async function applyGaSales(
  env: Env,
  sales: SyncSaleIn[],
  opts: { applyBacklog: boolean; boothId?: string },
): Promise<SyncResult> {
  const boothId = opts.boothId || DEFAULT_BOOTHS[0]!.id
  const wmKey = gaWatermarkMetaKey(boothId)
  const seenKey = gaSeenMetaKey(boothId)
  const watermark = await getMeta(env.DB, wmKey)
  const seen = await listSeenKeysFor(env.DB, seenKey)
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
    if((item.booth_id || DEFAULT_BOOTHS[0]!.id)!==boothId){missing.push(sku);continue}
    const sold=await env.DB.prepare("UPDATE items SET status='sold',in_booth=0,sold_at=?,updated_at=? WHERE id=? AND status='in_stock' AND COALESCE(booth_id,?)=?").bind(soldAt,Date.now(),item.id,DEFAULT_BOOTHS[0]!.id,boothId).run()
    if(!sold.meta.changes)continue
    applied.push({ sku, id: item.id, name: item.name, sellPrice: sale.sellPrice, date: sale.date })
    seen.add(key)
  }

  const nextMark = maxWatermark(sales)
  if (nextMark && (!watermark || nextMark > watermark)) {
    await setMeta(env.DB, wmKey, nextMark)
  } else if (firstRun && !nextMark) {
    await setMeta(env.DB, wmKey, '00/00')
  }
  await saveSeenKeysFor(env.DB, seenKey, seen)
  return {
    ok: true,
    applied,
    alreadySold,
    missing,
    skippedBacklog,
    watermark: (await getMeta(env.DB, wmKey)) || '',
    firstRun,
  }
}

async function syncGaBooth(
  env: Env,
  booth: import('./booths').BoothConfig,
  boothIndex: number,
  settings: BoothSettings,
  applyBacklog: boolean,
): Promise<SyncResult | null> {
  if(!settings.gaEnabled||!booth.gaShop||!booth.gaDealerId)return null
  const password=boothIndex===0 ? settings.gaPassword : boothIndex===1 ? settings.secondGaPassword : ''
  if(!password)return null
  const sales=await fetchGaSales({gaShop:booth.gaShop,gaDealerId:booth.gaDealerId,password})
  await setMeta(env.DB,'last_sync',new Date().toISOString())
  if (!sales.length) return null
  return applyGaSales(env, sales, { applyBacklog, boothId: booth.id })
}

app.get('/admin/push/vapid-public', async (c) => {
  const env = c.env
  const g = await guard(c, env); if (g) return g
  if (!env.VAPID_PUBLIC_KEY) return c.json({ ok: false, error: 'push_not_configured' }, 503)
  return c.json({ ok: true, publicKey: env.VAPID_PUBLIC_KEY })
})

app.post('/admin/push/subscribe', async (c) => {
  const env = c.env
  const g = await guard(c, env); if (g) return g
  let body: any
  try { body = await c.req.json() } catch { return c.json({ ok: false, error: 'bad_json' }, 400) }
  const endpoint = String(body?.endpoint || '')
  const p256dh = String(body?.keys?.p256dh || '')
  const auth = String(body?.keys?.auth || '')
  if (!/^https:\/\/(?:fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com)\//.test(endpoint) || !p256dh || !auth) return c.json({ ok: false, error: 'bad_subscription' }, 400)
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
  const notify = await notifySold(env, [{ sku: 0, name: 'Test notification from your booth', sellPrice: '' }])
  return c.json({ ok: true, notify })
})

app.post('/admin/sync-backlog', async (c) => {
  const env = c.env
  const g = await guard(c, env); if (g) return g
  try {
    const settings = current()
    const booths = configuredBooths(settings.booths)
    const boothId = String(c.req.query('booth') || booths[0]?.id || DEFAULT_BOOTHS[0]!.id)
    const boothIndex = Math.max(0, booths.findIndex((b) => b.id === boothId))
    const booth = booths[boothIndex] || booths[0]
    if (!booth) return c.json({ ok: false, error: 'no_booth' }, 400)
    const result = await syncGaBooth(env, booth, boothIndex, settings, true)
    if (!result) return c.json({ ok: false, error: 'no_sales_found' })
    let notify = { sent: 0, dead: 0, skipped: 0 }
    return c.json({ ...result, notify })
  } catch (e: any) {
    return c.json({ok:false,error:'sync_failed'},500)
  }
})

app.get('/admin/more', async (c) => {
  const env = c.env
  const g = await guard(c, env); if (g) return g
  const subs = await listPushSubs(env.DB)
  const watermark = await getMeta(env.DB, WATERMARK_META_KEY)
  return html(c, morePage({
    pushConfigured: !!(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY),
    pushCount: subs.length,
    gaWatermark: watermark,
  }))
})

app.get('/manifest.webmanifest', async (c) => {
  const s = current()
  return new Response(pwaManifest(s), {
    headers: { 'Content-Type': 'application/manifest+json', 'Cache-Control': 'no-store' },
  })
})

app.get('/brand/logo', async (c) => {
  const s = current()
  if (!s.logoKey) return c.redirect('/logo.png', 302)
  const obj = await getImageBlob(photoStore(c.env.PHOTOS), s.logoKey)
  if (!obj) return c.redirect('/logo.png', 302)
  return new Response(obj.data.buffer.slice(obj.data.byteOffset, obj.data.byteOffset + obj.data.byteLength) as ArrayBuffer, {
    headers: { 'Content-Type': obj.mime, 'Cache-Control': 'public, max-age=3600' },
  })
})

function ownerPage(title:string,body:string){return layout({title,body,admin:true,activeNav:'more'})}
app.get('/admin/settings',async c=>{
 const s=current(), last=await getMeta(c.env.DB,'last_sync')
 const u=await photoStore(c.env.PHOTOS).usage()
 const details=`<p>Photo storage: ${(u.usedBytes/1e6).toFixed(2)} / ${u.budgetBytes/1e6} MB. ${u.remainingBytes<0.1*u.budgetBytes?'Almost full. Save a backup. Items can still be added without photos.':''}</p><p class="hint">Register: ${s.gaEnabled?'enabled':'off'} · Last successful read: ${esc(last||'none')}<br>Text delivery is off. Checking an account does not send messages.</p>
 <a href="/admin/backups">Backup records and photos</a>
 ${s.linqToken?'<form method="post" action="/admin/linq/check"><button class="btn">Check Linq sender (no text)</button></form>':''}`
 const setup=setupPage(s,c.req.query('saved')==='settings'?'Saved.':undefined).replaceAll('/admin/backup.zip','/admin/backups')
 return c.html(ownerPage('Booth settings',setup+`<details><summary>Connection status and backups</summary>${details}</details>`))
})
app.post('/admin/settings',async c=>{
 const s=current(), env=c.env, form=await c.req.formData()
 let next:BoothSettings
 try{next=applySetup(s,form as unknown as FormData)}catch(e){return c.html(ownerPage('Check settings',setupPage(s,e instanceof Error?e.message:'Check settings')),400)}
 for(const b of s.booths){
   if(!next.booths.some(n=>n.id===b.id)&&await env.DB.prepare('SELECT 1 FROM items WHERE booth_id=? LIMIT 1').bind(b.id).first())return c.text('This booth has item history. Keep its original row.',409)
 }
 const file=form.get('logo')
 if(form.get('action')!=='skip' && !form.has('clearLogo') && file instanceof File && file.size){
   try{next.logoKey=await saveImageBlob(photoStore(env.PHOTOS),file)}catch{return c.text('Logo not saved. Try a smaller JPEG, PNG or WebP.',400)}
 }
 const value=await sealSettings(JSON.stringify(next),env.SETTINGS_KEY)
 await setMeta(env.DB,SETTINGS_META_KEY,value)
 if(s.logoKey&&next.logoKey!==s.logoKey)await photoStore(env.PHOTOS).delete(s.logoKey)
 return c.redirect('/admin/settings?saved=settings',303)
})
app.post('/admin/linq/check',async c=>{
 const result=await checkLinq(current())
 return c.html(ownerPage('Linq',`<p>${esc(JSON.stringify(result))}</p><p>No text was sent. Sending is off.</p><a href="/admin/settings">Back to settings</a>`))
})
function download(data:BodyInit,file:string,type:string){return new Response(data,{headers:{'Content-Type':type,'Content-Disposition':`attachment; filename="${file}"`,'Cache-Control':'private, no-store'}})}
const period=(m?:string)=>m&&/^\d{4}-(0[1-9]|1[0-2])$/.test(m)?m:lastMonths(1)[0]
const selectMonth=(month:string)=>`<form method="get"><label>Sales month <input class="input" type="month" name="month" value="${month}"></label><button class="btn">View</button></form>`
for(const suffix of ['', '/download','/report.pdf'])app.get('/admin/pnl'+suffix,async c=>{
 const db=c.env.DB, month=period(c.req.query('month')), s=current()
 const sales=await soldStats(db,0,month), costs=await listExpenses(db,month)
 const result=report(sales.items,costs,{...s,booths:configuredBooths(s.booths)},month)
 if(suffix==='/report.pdf')return download(await reportPdf(result) as BodyInit,`report-${month}.pdf`,'application/pdf')
 if(suffix==='/download')return download(reportCsv(result),`report-${month}.csv`,'text/csv')
 return c.html(ownerPage('Profit and loss',selectMonth(month)+`<div style="overflow:auto">${reportHtml(result)}</div><div class="list"><a class="btn" href="/admin/pnl/download?month=${month}">CSV</a><a class="btn" href="/admin/pnl/report.pdf?month=${month}">Print PDF</a></div>`))
})
async function ledger(db:D1Database,month:string){
 const {items}=await soldStats(db,0,month||undefined), payments=await listPayments(db,undefined,month||undefined)
 const sellers=[...new Set(items.map(i=>i.seller).filter((x):x is string=>!!x))]
 return sellers.map(seller=>{
  const rows=items.filter(i=>i.seller===seller), gross=rows.reduce((v,i)=>v+i.price_cents,0), fee=rows.reduce((v,i)=>v+mallFee(i.price_cents,rate(i)),0)
  const paid=payments.filter(p=>p.seller===seller), total=paid.reduce((v,p)=>v+p.amount_cents,0)
  return {seller,rows,gross,fee,paid,total,due:gross-fee-total}
 })
}
for(const suffix of ['', '/download','/slip.pdf'])app.get('/admin/payouts'+suffix,async c=>{
 const month=c.req.query('month')===''?'':period(c.req.query('month')), rows=await ledger(c.env.DB,month), seller=c.req.query('seller')
 if(suffix==='/download')return download(['Seller,Gross cents,Fee cents,Paid cents,Balance cents',...rows.map(r=>[csvEscape(r.seller),r.gross,r.fee,r.total,r.due].join(','))].join('\r\n'),'payments.csv','text/csv')
 if(suffix==='/slip.pdf'){
   const r=rows.find(r=>r.seller===seller); if(!r)return c.notFound()
   const {PDFDocument}=await import('pdf-lib'), doc=await PDFDocument.create();let page=doc.addPage([612,792]),y=740
   for(const line of [current().siteName,`Seller: ${r.seller} / ${month||'All time'}`,...r.rows.map(i=>`#${i.sku} ${i.name.slice(0,50)}  ${formatMoney(i.price_cents)}`),`Gross ${formatMoney(r.gross)}  Mall fee ${formatMoney(r.fee)}  Paid ${formatMoney(r.total)}  Balance ${formatMoney(r.due)}`]){
     if(y<52){page=doc.addPage([612,792]);y=740} page.drawText(line.replace(/[^ -~]/g,'?'),{x:42,y,size:11,maxWidth:524});y-=30
   }
   return download(await doc.save() as BodyInit,'seller.pdf','application/pdf')
 }
 const cards=rows.filter(r=>!seller||seller===r.seller).map(r=>`<section class="tile"><h2>${esc(r.seller)}</h2><p>Gross ${formatMoney(r.gross)} · Mall fee ${formatMoney(r.fee)} · Paid ${formatMoney(r.total)}</p><strong>Balance ${formatMoney(r.due)}</strong><p><a href="/admin/payouts/slip.pdf?month=${month}&seller=${encodeURIComponent(r.seller)}">Download slip</a></p>
 ${month&&r.due>0?`<form method="post" action="/admin/payouts/pay"><input type="hidden" name="seller" value="${esc(r.seller)}"><input type="hidden" name="month" value="${month}"><input type="hidden" name="nonce" value="${nanoid()}"><label>Amount paid <input class="input" name="amount" type="number" min="0.01" step="0.01" value="${(r.due/100).toFixed(2)}" required></label><button class="btn">Record payment</button></form>`:''}
 ${r.paid.map(p=>`<form method="post" action="/admin/payouts/void"><input type="hidden" name="id" value="${esc(p.id)}"><button class="btn btn-secondary">Void ${formatMoney(p.amount_cents)} paid ${new Date(p.paid_at).toISOString().slice(0,10)}</button></form>`).join('')}</section>`).join('')
 return c.html(ownerPage('Seller payouts',`<h1>Seller payouts</h1>${selectMonth(month)}<p>Leave Seller blank for owner stock. Choose a month to record payments.</p><a href="/admin/payouts/download?month=${month}">Download CSV</a><div class="list">${cards||'No named sellers for this period.'}</div>`))
})
app.post('/admin/payouts/pay',async c=>{
 const form=await c.req.formData(),seller=String(form.get('seller')),month=period(String(form.get('month'))),nonce=String(form.get('nonce')||''),raw=String(form.get('amount')||'')
 const db=c.env.DB, amount=dollarsToCents(raw),r=(await ledger(db,month)).find(r=>r.seller===seller)
 if(!r||!nonce||!/^\d+(\.\d{1,2})?$/.test(raw)||amount<=0||amount>r.due)return c.text('Check amount and balance.',400)
 if(!await getPaymentByNonce(db,nonce))await insertPayment(db,{seller,nonce,amount_cents:amount,paid_at:Date.now(),applies_to_month:month})
 return c.redirect('/admin/payouts?month='+month,303)
})
app.post('/admin/payouts/void',async c=>{
 const id=String((await c.req.formData()).get('id'))
 await c.env.DB.prepare('UPDATE seller_payments SET voided_at=? WHERE id=? AND voided_at IS NULL').bind(Date.now(),id).run()
 return c.redirect('/admin/payouts?month=',303)
})

const photoPage=10
async function photoList(env:Env){
 const keys=await env.DB.prepare("SELECT image_key FROM item_images UNION SELECT image_key FROM items WHERE image_key IS NOT NULL ORDER BY image_key").all<{image_key:string}>()
 return Array.from(new Set([...keys.results.map(r=>r.image_key),current().logoKey].filter((k):k is string=>!!k)))
}
app.get('/admin/backups',async c=>{
 const keys=await photoList(c.env),pages=Math.ceil(keys.length/photoPage)
 const links=Array.from({length:pages},(_,i)=>`<a class="btn btn-secondary" href="/admin/backup.zip?part=${i+1}">Photos ${i+1} of ${pages}</a>`).join('')
 return c.html(ownerPage('Backup',`<h1>Backup</h1><p>Save records and all ${pages} photo batches before editing anything. For disaster recovery also export both databases from Cloudflare. Keep your recovery keys separately.</p><div class="list"><a class="btn" href="/admin/backup.zip">Records</a>${links}</div>`))
})
app.get('/admin/backup.zip',async c=>{
 const files: Record<string,Uint8Array>={}, keys=await photoList(c.env)
 const part=Number(c.req.query('part')||0)
 if(!Number.isInteger(part)||part<0||part>Math.ceil(keys.length/photoPage))return c.text('Invalid part',400)
 if(part){
  for(const key of keys.slice((part-1)*photoPage,part*photoPage)){
   const photo=await photoStore(c.env.PHOTOS).get(key)
   if(!photo)return c.text('A photo could not be retrieved. Backup incomplete.',409)
   files['images/'+key]=new Uint8Array(await photo.arrayBuffer())
  }
 }else{
  for(const table of ['items','item_images','booth_expenses','seller_payments'])files[table+'.json']=strToU8(JSON.stringify((await c.env.DB.prepare('SELECT * FROM '+table).all()).results))
  const s=current()
  const clean={siteName:s.siteName,tagline:s.tagline,inquirePhone:s.inquirePhone,pickupNote:s.pickupNote,theme:s.theme,logoKey:s.logoKey,booths:s.booths.map(({id,name,labelVendorCode,labelBoothCode,labelTemplate,commissionPercent,monthlyRentDollars})=>({id,name,labelVendorCode,labelBoothCode,labelTemplate,commissionPercent,monthlyRentDollars})),rentDeducted:s.rentDeducted,startMonth:s.startMonth}
  files['settings.json']=strToU8(JSON.stringify(clean))
  files['pinned_types.json']=strToU8(JSON.stringify(await listPinnedTypes(c.env.DB)))
  files['photos.json']=strToU8(JSON.stringify({keys,photoPage}))
 }
 return download(zipSync(files,{level:0}) as BodyInit,part?`photos-${part}.zip`:'records.zip','application/zip')
})
export default {
 fetch:app.fetch,
 async scheduled(_controller:ScheduledController,env:Env){
   if(!secretsOk(env))return
   const settings=await readSettings(env)
   if(!settings.setupComplete||!settings.gaEnabled)return
   for(const [i,b] of configuredBooths(settings.booths).entries()){
    try{
     const result=await syncGaBooth(env,b,i,settings,false)
     if(result?.applied.length)await notifySold(env,result.applied)
    }catch{console.error('Register sync unsuccessful')}
   }
 }
}