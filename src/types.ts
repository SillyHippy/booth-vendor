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
  /** Physical booth number when on the floor. Null in warehouse. */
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
  booth_code?: string | null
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
  seller?: string | null
  item_type?: string | null
  min_stars?: number | null
  needs_photo?: boolean
  sort?: 'newest' | 'oldest' | 'price_asc' | 'price_desc' | 'name'
  limit?: number
  offset?: number
}

export interface Counts {
  in_stock: number
  in_booth: number
  sold: number
  needs_photo: number
  all: number
}
