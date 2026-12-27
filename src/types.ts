export type ItemStatus = 'in_stock' | 'sold' | 'removed'

export interface ItemImage {
  id: string
  item_id: string
  image_key: string
  sort_order: number
  created_at: number
}

export interface Item {
  id: string
  sku: number | null
  name: string
  description: string | null
  item_type: string | null
  year: string | null
  condition_stars: number | null
  price_cents: number
  cost_cents: number | null
  in_booth: boolean
  booth_id: string | null
  /** Resolved display code (from booth config), not persisted. */
  booth_code?: string | null
  seller: string | null
  status: ItemStatus
  /** Cover photo key (first image). Kept for list cards. */
  image_key: string | null
  /** All photos, ordered. Empty if none. */
  images: ItemImage[]
  created_at: number
  updated_at: number
  sold_at: number | null
  paid_at?: number | null
  stripe_paid: boolean
  notes: string | null
}

export interface ItemInput {
  sku?: number | null
  name: string
  description?: string | null
  item_type?: string | null
  year?: string | null
  condition_stars?: number | null
  price_cents: number
  cost_cents?: number | null
  in_booth?: boolean
  booth_id?: string | null
  seller?: string | null
  status?: ItemStatus
  image_key?: string | null
  notes?: string | null
  sold_at?: number | null
  paid_at?: number | null
  stripe_paid?: boolean
}

export interface ItemFilters {
  status?: ItemStatus | 'all'
  q?: string
  in_booth?: boolean | null
  booth_id?: string | null
  seller?: string | null
  item_type?: string | null
  min_stars?: number | null
  needs_photo?: boolean
  sort?: 'newest' | 'oldest' | 'price_asc' | 'price_desc' | 'name'
  limit?: number
  offset?: number
}

export interface BoothCount {
  id: string
  name: string
  count: number
}

export interface Counts {
  in_stock: number
  in_booth: number
  sold: number
  needs_photo: number
  all: number
  by_booth?: BoothCount[]
}

/** Free-form cash payout to a kid/consignor (not item-checkbox settlement). */
export interface SellerPayment {
  id: string
  seller: string
  amount_cents: number
  paid_at: number
  /** YYYY-MM of the sales period this payment settles. Empty = unscoped. */
  applies_to_month: string
  method: string | null
  note: string | null
  /** JSON string array of item ids auto-stamped when this payment cleared the balance. */
  item_ids: string | null
  nonce: string | null
  voided_at: number | null
  created_at: number
}

export interface BoothExpense {
  id: string
  /** YYYY-MM-DD the item was bought / hours were worked. */
  spent_on: string
  description: string
  amount_cents: number
  /** Hours worked (display-only tracking, never money math). 0 for pure $ expenses. */
  hours: number
  person: string
  created_at: number
  miles: number
}
