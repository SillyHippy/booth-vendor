-- Cloudflare D1 schema for booth (with image BLOB storage in same DB)

CREATE TABLE IF NOT EXISTS items (
  id               TEXT PRIMARY KEY,
  sku              INTEGER UNIQUE,
  name             TEXT NOT NULL,
  description      TEXT,
  item_type        TEXT,
  year             TEXT,
  condition_stars  INTEGER CHECK (condition_stars IS NULL OR (condition_stars BETWEEN 1 AND 5)),
  price_cents      INTEGER NOT NULL,
  cost_cents       INTEGER,
  in_booth         INTEGER NOT NULL DEFAULT 0,
  seller           TEXT,
  status           TEXT NOT NULL DEFAULT 'in_stock',
  image_key        TEXT,
  created_at       INTEGER NOT NULL,
  updated_at       INTEGER NOT NULL,
  sold_at          INTEGER,
  stripe_paid      INTEGER NOT NULL DEFAULT 0,
  notes            TEXT
);

CREATE INDEX IF NOT EXISTS idx_items_status ON items(status);
CREATE INDEX IF NOT EXISTS idx_items_in_booth ON items(in_booth);
CREATE INDEX IF NOT EXISTS idx_items_seller ON items(seller);
CREATE INDEX IF NOT EXISTS idx_items_type ON items(item_type);
CREATE INDEX IF NOT EXISTS idx_items_sku ON items(sku);
CREATE INDEX IF NOT EXISTS idx_items_name ON items(name);

CREATE TABLE IF NOT EXISTS item_images (
  id           TEXT PRIMARY KEY,
  item_id      TEXT NOT NULL,
  image_key    TEXT NOT NULL,
  sort_order   INTEGER NOT NULL DEFAULT 0,
  created_at   INTEGER NOT NULL,
  FOREIGN KEY (item_id) REFERENCES items(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_item_images_item ON item_images(item_id);

CREATE TABLE IF NOT EXISTS image_blobs (
  key   TEXT PRIMARY KEY,
  mime  TEXT NOT NULL,
  data  BLOB NOT NULL,
  size  INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS meta (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
