import { Database } from 'bun:sqlite'
import { nanoid } from 'nanoid'
import { mkdirSync, existsSync, readFileSync } from 'fs'
import { join } from 'path'
import { config, dbPath } from './config'
import type { Counts, Item, ItemFilters, ItemImage, ItemInput, ItemStatus } from './types'
import { searchTokens } from './format'

let db: Database

function ensureDirs() {
  mkdirSync(config.dataDir, { recursive: true })
  mkdirSync(config.imagesDir, { recursive: true })
}

export function initDb() {
  ensureDirs()
  db = new Database(dbPath, { create: true })
  db.exec('PRAGMA journal_mode = WAL;')
  db.exec('PRAGMA synchronous = NORMAL;')
  db.exec('PRAGMA foreign_keys = ON;')
  const schema = readFileSync(join(config.root, 'schema.sql'), 'utf8')
  db.exec(schema)
  migrateLegacyImages()
  return db
}

function migrateLegacyImages() {
  const d = db
  const rows = d
    .query(
      `SELECT id, image_key FROM items
       WHERE image_key IS NOT NULL AND image_key != ''
       AND id NOT IN (SELECT DISTINCT item_id FROM item_images)`,
    )
    .all() as any[]
  const now = Date.now()
  const ins = d.query(
    `INSERT INTO item_images (id, item_id, image_key, sort_order, created_at) VALUES (?, ?, ?, 0, ?)`,
  )
  for (const r of rows) {
    ins.run(nanoid(12), r.id, r.image_key, now)
  }
}

export function checkpointDb() {
  try {
    getDb().exec('PRAGMA wal_checkpoint(TRUNCATE);')
  } catch {}
}

export function getDb() {
  if (!db) initDb()
  return db
}

export function listImages(itemId: string): ItemImage[] {
  const rows = getDb()
    .query(`SELECT * FROM item_images WHERE item_id = ? ORDER BY sort_order ASC, created_at ASC`)
    .all(itemId) as any[]
  return rows.map((r) => ({
    id: r.id,
    item_id: r.item_id,
    image_key: r.image_key,
    sort_order: r.sort_order,
    created_at: r.created_at,
  }))
}

function coverKey(itemId: string): string | null {
  const row = getDb()
    .query(`SELECT image_key FROM item_images WHERE item_id = ? ORDER BY sort_order ASC, created_at ASC LIMIT 1`)
    .get(itemId) as any
  return row?.image_key ?? null
}

function syncCover(itemId: string) {
  const key = coverKey(itemId)
  getDb().query(`UPDATE items SET image_key = ?, updated_at = ? WHERE id = ?`).run(key, Date.now(), itemId)
}

export function addImages(itemId: string, keys: string[]): ItemImage[] {
  if (!keys.length) return listImages(itemId)
  const d = getDb()
  const maxRow = d.query(`SELECT MAX(sort_order) as m FROM item_images WHERE item_id = ?`).get(itemId) as any
  let order = (maxRow?.m ?? -1) + 1
  const now = Date.now()
  const ins = d.query(
    `INSERT INTO item_images (id, item_id, image_key, sort_order, created_at) VALUES (?, ?, ?, ?, ?)`,
  )
  for (const key of keys) {
    ins.run(nanoid(12), itemId, key, order++, now)
  }
  syncCover(itemId)
  checkpointDb()
  return listImages(itemId)
}

export function removeImage(imageId: string): { itemId: string; image_key: string } | null {
  const d = getDb()
  const row = d.query(`SELECT * FROM item_images WHERE id = ?`).get(imageId) as any
  if (!row) return null
  d.query(`DELETE FROM item_images WHERE id = ?`).run(imageId)
  const left = d
    .query(`SELECT id FROM item_images WHERE item_id = ? ORDER BY sort_order ASC, created_at ASC`)
    .all(row.item_id) as any[]
  const upd = d.query(`UPDATE item_images SET sort_order = ? WHERE id = ?`)
  left.forEach((r, i) => upd.run(i, r.id))
  syncCover(row.item_id)
  checkpointDb()
  return { itemId: row.item_id, image_key: row.image_key }
}

function rowToItem(row: any): Item {
  const images = listImages(row.id)
  const image_key = row.image_key || images[0]?.image_key || null
  return {
    id: row.id,
    sku: row.sku ?? null,
    name: row.name,
    description: row.description ?? null,
    item_type: row.item_type ?? null,
    year: row.year ?? null,
    condition_stars: row.condition_stars ?? null,
    price_cents: row.price_cents,
    cost_cents: row.cost_cents ?? null,
    in_booth: !!row.in_booth,
    seller: row.seller ?? null,
    status: row.status as ItemStatus,
    image_key,
    images,
    created_at: row.created_at,
    updated_at: row.updated_at,
    sold_at: row.sold_at ?? null,
    paid_at: row.paid_at ?? null,
    stripe_paid: !!row.stripe_paid,
    notes: row.notes ?? null,
  }
}

export function getCounts(): Counts {
  const d = getDb()
  const in_stock = (d.query(`SELECT COUNT(*) as c FROM items WHERE status='in_stock'`).get() as any).c
  const in_booth = (d.query(`SELECT COUNT(*) as c FROM items WHERE status='in_stock' AND in_booth=1`).get() as any).c
  const sold = (d.query(`SELECT COUNT(*) as c FROM items WHERE status='sold'`).get() as any).c
  const needs_photo = (
    d
      .query(
        `SELECT COUNT(*) as c FROM items WHERE status='in_stock'
         AND (image_key IS NULL OR image_key = '')`,
      )
      .get() as any
  ).c
  const all = (d.query(`SELECT COUNT(*) as c FROM items`).get() as any).c
  return { in_stock, in_booth, sold, needs_photo, all }
}

export function listItems(filters: ItemFilters = {}): Item[] {
  const d = getDb()
  const where: string[] = []
  const params: any[] = []

  const status = filters.status ?? 'in_stock'
  if (status !== 'all') {
    where.push('status = ?')
    params.push(status)
  }
  const tokens = searchTokens(filters.q)
  for (const token of tokens) {
    where.push('(name LIKE ? OR CAST(sku AS TEXT) LIKE ? OR IFNULL(seller,"") LIKE ? OR IFNULL(item_type,"") LIKE ?)')
    const p = `%${token}%`
    params.push(p, p, p, p)
  }
  if (filters.in_booth === true) where.push('in_booth = 1')
  else if (filters.in_booth === false) where.push('in_booth = 0')
  if (filters.seller) {
    where.push('seller = ?')
    params.push(filters.seller)
  }
  if (filters.item_type) {
    where.push('item_type = ?')
    params.push(filters.item_type)
  }
  if (filters.min_stars) {
    where.push('condition_stars >= ?')
    params.push(filters.min_stars)
  }
  if (filters.needs_photo) {
    where.push(`(image_key IS NULL OR image_key = '')`)
  }

  const sort = filters.sort || 'newest'
  const orderExpr =
    sort === 'oldest'
      ? 'created_at ASC, name COLLATE NOCASE ASC'
      : sort === 'price_asc'
        ? 'price_cents ASC, created_at DESC'
        : sort === 'price_desc'
          ? 'price_cents DESC, created_at DESC'
          : sort === 'name'
            ? 'name COLLATE NOCASE ASC, created_at DESC'
            : 'created_at DESC, updated_at DESC'

  const sql = `
    SELECT * FROM items
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY
      CASE WHEN status='in_stock' THEN 0 WHEN status='sold' THEN 1 ELSE 2 END,
      ${orderExpr}
    LIMIT ? OFFSET ?
  `
  params.push(filters.limit ?? 500, filters.offset ?? 0)
  return (d.query(sql).all(...params) as any[]).map(rowToItem)
}

export function getItem(id: string): Item | null {
  const row = getDb().query(`SELECT * FROM items WHERE id = ?`).get(id) as any
  return row ? rowToItem(row) : null
}

export function getItemBySku(sku: number): Item | null {
  const row = getDb().query(`SELECT * FROM items WHERE sku = ?`).get(sku) as any
  return row ? rowToItem(row) : null
}

export function nextSku(): number {
  const row = getDb().query(`SELECT MAX(sku) as m FROM items`).get() as any
  return (row?.m ?? 0) + 1
}

export function createItem(input: ItemInput): Item {
  const d = getDb()
  const now = Date.now()
  const id = nanoid(12)
  let sku = input.sku ?? null
  if (sku == null) sku = nextSku()
  while (getItemBySku(sku!)) sku!++

  d.query(`
    INSERT INTO items (
      id, sku, name, description, item_type, year, condition_stars,
      price_cents, cost_cents, in_booth, seller, status, image_key,
      created_at, updated_at, sold_at, stripe_paid, notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id, sku, input.name.trim(), input.description ?? null, input.item_type ?? null,
    input.year ?? null, input.condition_stars ?? null, input.price_cents,
    input.cost_cents ?? null, input.in_booth ? 1 : 0, input.seller ?? null,
    input.status ?? 'in_stock', input.image_key ?? null, now, now,
    input.sold_at ?? null, input.stripe_paid ? 1 : 0, input.notes ?? null,
  )

  if (input.image_key) {
    d.query(`INSERT INTO item_images (id, item_id, image_key, sort_order, created_at) VALUES (?, ?, ?, 0, ?)`)
      .run(nanoid(12), id, input.image_key, now)
  }
  checkpointDb()
  return getItem(id)!
}

export function updateItem(id: string, input: Partial<ItemInput>): Item | null {
  const existing = getItem(id)
  if (!existing) return null
  const d = getDb()
  const now = Date.now()

  // Keep existing SKU unless a different free SKU was requested.
  // Never crash Save on UNIQUE(sku) — that made "Save changes" look broken.
  let sku = input.sku !== undefined ? input.sku : existing.sku
  if (sku != null) {
    const clash = getItemBySku(sku)
    if (clash && clash.id !== id) sku = existing.sku
  }

  const merged = {
    sku,
    name: input.name !== undefined ? input.name.trim() : existing.name,
    description: input.description !== undefined ? input.description : existing.description,
    item_type: input.item_type !== undefined ? input.item_type : existing.item_type,
    year: input.year !== undefined ? input.year : existing.year,
    condition_stars: input.condition_stars !== undefined ? input.condition_stars : existing.condition_stars,
    price_cents: input.price_cents !== undefined ? input.price_cents : existing.price_cents,
    cost_cents: input.cost_cents !== undefined ? input.cost_cents : existing.cost_cents,
    in_booth: input.in_booth !== undefined ? input.in_booth : existing.in_booth,
    seller: input.seller !== undefined ? input.seller : existing.seller,
    status: input.status !== undefined ? input.status : existing.status,
    image_key: input.image_key !== undefined ? input.image_key : existing.image_key,
    notes: input.notes !== undefined ? input.notes : existing.notes,
    sold_at: input.sold_at !== undefined ? input.sold_at : existing.sold_at,
    stripe_paid: input.stripe_paid !== undefined ? input.stripe_paid : existing.stripe_paid,
  }
  try {
    d.query(`
      UPDATE items SET
        sku=?, name=?, description=?, item_type=?, year=?, condition_stars=?,
        price_cents=?, cost_cents=?, in_booth=?, seller=?, status=?, image_key=?,
        updated_at=?, sold_at=?, stripe_paid=?, notes=?
      WHERE id=?
    `).run(
      merged.sku, merged.name, merged.description, merged.item_type, merged.year,
      merged.condition_stars, merged.price_cents, merged.cost_cents, merged.in_booth ? 1 : 0,
      merged.seller, merged.status, merged.image_key, now, merged.sold_at,
      merged.stripe_paid ? 1 : 0, merged.notes, id,
    )
  } catch (e: any) {
    // Last-resort: save without touching SKU if constraint still fires
    d.query(`
      UPDATE items SET
        name=?, description=?, item_type=?, year=?, condition_stars=?,
        price_cents=?, cost_cents=?, in_booth=?, seller=?, status=?, image_key=?,
        updated_at=?, sold_at=?, stripe_paid=?, notes=?
      WHERE id=?
    `).run(
      merged.name, merged.description, merged.item_type, merged.year,
      merged.condition_stars, merged.price_cents, merged.cost_cents, merged.in_booth ? 1 : 0,
      merged.seller, merged.status, merged.image_key, now, merged.sold_at,
      merged.stripe_paid ? 1 : 0, merged.notes, id,
    )
  }
  checkpointDb()
  return getItem(id)
}

export function markSold(id: string, soldAt?: number): Item | null {
  return updateItem(id, { status: 'sold', sold_at: soldAt ?? Date.now(), in_booth: false })
}

export function markInStock(id: string): Item | null {
  return updateItem(id, { status: 'in_stock', sold_at: null, stripe_paid: false })
}

/** Mark multiple in-stock items sold atomically. Returns count. Does NOT touch sold items. */
export function markSoldBulk(ids: string[]): number {
  const unique = Array.from(new Set(ids.filter(Boolean)))
  if (!unique.length) return 0
  const now = Date.now()
  const ph = unique.map(() => '?').join(',')
  const r = getDb().query(
    `UPDATE items SET status='sold', sold_at=?, in_booth=0, updated_at=? WHERE status='in_stock' AND id IN (${ph})`,
  ).run(now, now, ...unique)
  checkpointDb()
  return Number(r.changes || 0)
}

/** Set in_booth for a set of items (1 or 0). Returns count. */
export function setBulkBooth(ids: string[], inBooth: boolean): number {
  const unique = Array.from(new Set(ids.filter(Boolean)))
  if (!unique.length) return 0
  const ph = unique.map(() => '?').join(',')
  const r = getDb().query(
    `UPDATE items SET in_booth=?, updated_at=? WHERE id IN (${ph})`,
  ).run(inBooth ? 1 : 0, Date.now(), ...unique)
  checkpointDb()
  return Number(r.changes || 0)
}

export function deleteItem(id: string): { imageKeys: string[] } | null {
  const item = getItem(id)
  if (!item) return null
  const keys = item.images.map((i) => i.image_key)
  if (item.image_key && !keys.includes(item.image_key)) keys.push(item.image_key)
  getDb().query(`DELETE FROM item_images WHERE item_id = ?`).run(id)
  getDb().query(`DELETE FROM items WHERE id = ?`).run(id)
  checkpointDb()
  return { imageKeys: keys }
}

export function distinctSellers(): string[] {
  return (getDb().query(`SELECT DISTINCT seller FROM items WHERE seller IS NOT NULL AND seller != '' ORDER BY seller`).all() as any[]).map((r) => r.seller)
}

export function distinctTypes(): string[] {
  return (getDb().query(`SELECT DISTINCT item_type FROM items WHERE item_type IS NOT NULL AND item_type != '' ORDER BY item_type`).all() as any[]).map((r) => r.item_type)
}

/** Distinct in-stock names for search datalist suggestions. */
export function searchSuggestNames(limit = 250): string[] {
  return (
    getDb()
      .query(`SELECT DISTINCT name FROM items WHERE status='in_stock' AND name != '' ORDER BY name COLLATE NOCASE ASC LIMIT ?`)
      .all(limit) as any[]
  ).map((r) => r.name)
}

function getMeta(key: string): string | null {
  const row = getDb().query(`SELECT value FROM meta WHERE key = ?`).get(key) as any
  return row ? String(row.value) : null
}
function setMeta(key: string, value: string) {
  const d = getDb()
  d.query(`INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`).run(key, value)
  checkpointDb()
}

/** Persisted "permanent" Types that show as chips even at 0 items. */
export function listPinnedTypes(): string[] {
  const raw = getMeta('pinned_types')
  if (!raw) return []
  try { const arr = JSON.parse(raw); return Array.isArray(arr) ? arr.filter((s) => typeof s === 'string' && s) : [] } catch { return [] }
}
export function pinType(name: string): string[] {
  const pinned = listPinnedTypes()
  if (!pinned.includes(name)) pinned.push(name)
  pinned.sort()
  setMeta('pinned_types', JSON.stringify(pinned))
  return pinned
}
export function unpinType(name: string): string[] {
  const pinned = listPinnedTypes().filter((s) => s !== name)
  setMeta('pinned_types', JSON.stringify(pinned))
  return pinned
}

/** All chips: pinned (permanent) + every distinct type in use. Deduped + sorted. */
export function allTypeChips(): string[] {
  return Array.from(new Set([...listPinnedTypes(), ...distinctTypes()])).sort()
}

/** Rename a type across every item that has it (merge). Returns number of items updated.
 *  Also renames the entry in pinned_types so the old chip does not resurrect. */
export function renameItemType(oldType: string, newType: string): number {
  const d = getDb()
  const now = Date.now()
  const r = d.query(`UPDATE items SET item_type = ?, updated_at = ? WHERE item_type = ?`).run(newType, now, oldType)
  const pinned = listPinnedTypes()
  if (pinned.includes(oldType)) {
    const next = pinned.filter((s) => s !== oldType)
    if (!next.includes(newType)) next.push(newType)
    next.sort()
    setMeta('pinned_types', JSON.stringify(next))
  }
  checkpointDb()
  return Number(r.changes || 0)
}

/** Clear a type from every item that has it (does NOT delete the items). Returns number cleared.
 *  Also unpins so a permanent chip does not come back empty. */
export function clearItemType(type: string): number {
  const d = getDb()
  const now = Date.now()
  const r = d.query(`UPDATE items SET item_type = '', updated_at = ? WHERE item_type = ?`).run(now, type)
  unpinType(type)
  checkpointDb()
  return Number(r.changes || 0)
}

export function soldStats(monthKey?: string) {
  const d = getDb()
  let rows: any[]
  if (monthKey) {
    const [y, m] = monthKey.split('-').map(Number)
    const start = Date.UTC(y, m - 1, 1)
    const end = Date.UTC(y, m, 1)
    rows = d.query(`SELECT * FROM items WHERE status='sold' AND sold_at >= ? AND sold_at < ? ORDER BY sold_at DESC`).all(start, end) as any[]
  } else {
    rows = d.query(`SELECT * FROM items WHERE status='sold' ORDER BY sold_at DESC`).all() as any[]
  }
  const items = rows.map(rowToItem)
  const gross = items.reduce((s, i) => s + i.price_cents, 0)
  const net = Math.round(gross * (1 - config.commissionPercent / 100))
  const bySeller: Record<string, { count: number; gross: number }> = {}
  for (const it of items) {
    const k = it.seller || '—'
    if (!bySeller[k]) bySeller[k] = { count: 0, gross: 0 }
    bySeller[k].count++
    bySeller[k].gross += it.price_cents
  }
  return { items, gross, net, count: items.length, bySeller }
}

export function dollarsToCents(input: string | number): number {
  if (typeof input === 'number') return Math.round(input * 100)
  const cleaned = String(input).replace(/[^0-9.]/g, '')
  if (!cleaned) return 0
  return Math.round(parseFloat(cleaned) * 100)
}

export function centsToDollars(cents: number): string {
  return (cents / 100).toFixed(2)
}

export function formatMoney(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`
}
