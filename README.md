# Booth Vendor — Standalone Booth Inventory & Storefront Template

A fast, mobile-first inventory, photo-cropping, label-printing, and optional storefront PWA for antique mall, thrift, vintage, and consignment booth owners. Runs **$0/month on Cloudflare's Free Tier** (Workers + D1 SQLite + R2 object storage).

> **Starting a new booth app?** Click **Use this template** on GitHub (or clone this repo) and follow the [Step-by-Step Cloudflare Free Tier Deployment Guide](#step-by-step-cloudflare-free-tier-deployment) below. Zero personal data, zero hardcoded mall defaults, and zero paid services required.

---

## Table of Contents

1. [What's Included](#whats-included)
2. [Photo Compression, EXIF Stripping & R2 Storage Settings](#photo-compression-exif-stripping--r2-storage-settings)
3. [Cloudflare Free Tier Breakdown ($0/month)](#cloudflare-free-tier-breakdown-0month)
4. [Step-by-Step Cloudflare Free Tier Deployment](#step-by-step-cloudflare-free-tier-deployment)
5. [First-Run Setup Checklist (`/admin/settings`)](#first-run-setup-checklist-adminsettings)
6. [Custom Domain & Private Admin Options (Optional)](#custom-domain--private-admin-options-optional)
7. [Optional: Phone Web Push Sold Alerts (VAPID)](#optional-phone-web-push-sold-alerts-vapid)
8. [Tuning Compression & Storage Defaults](#tuning-compression--storage-defaults)
9. [Local Development & Testing](#local-development--testing)
10. [License](#license)

---

## What's Included

- **Mobile-first inventory intake (`/admin/new`):** Take photos with the phone camera or pick from gallery (up to **5 photos per item**), built-in **Cropper.js** crop/rotate modal, automatic client-side compression, auto-incrementing SKUs, and a **12-second submit-recovery latch** (`focus` + `visibilitychange` self-heal) so spotty antique-mall cell service never leaves Save buttons stuck disabled.
- **Multi-booth support (up to 3 booths):** Per-booth name, vendor #, booth #, commission % (blank = unset, `0` = zero, decimals supported), monthly rent $, and label layout.
- **Printable R004 50-up price/barcode labels:** US Letter 1.5" × 1" sticker sheets generated directly in the Worker (`pdf-lib`) with **Plain** (default) or **GoAntiquing** layouts, plus **Resume at slot #** / **Half Sheet (#26)** presets so partially used label sheets are never wasted.
- **Seller / consignor & item-type management:** Owner chip plus custom sellers (add, rename, reassign, remove) and item types (add, rename across existing items, block delete while items still use a type).
- **Single-owner P&L, expenses, hours & mileage:** Monthly and yearly HTML, CSV, and PDF reports.
- **Opt-in public storefront:** Closed by default until you turn it on in Settings; includes search, filters, item detail pages, and a printable booth QR code.
- **GoAntiquing sold sync (optional):** 15-minute Cloudflare Cron syncs sold items automatically using your own per-booth mall credentials (encrypted with AES-GCM at rest in D1).
- **Paged ZIP backups & storage meter (`/admin/backups`):** Exports database JSON + photos in 10-photo chunks so backups stay well inside Worker CPU/memory limits.
- **Built-in Help page (`/admin/help`):** Quick phone walkthrough right inside the app.

---

## Photo Compression, EXIF Stripping & R2 Storage Settings

Photos are **never stored in D1 SQLite**. Every photo is compressed on the phone before upload, scrubbed of all metadata on the server, and stored in Cloudflare R2 with a built-in free-tier guardrail.

| Setting | Default Value | Where It Lives | Why It Matters |
| :--- | :--- | :--- | :--- |
| **Item photo resize (client)** | Max **1200 × 1200 px** (longest side capped, aspect ratio kept) | `src/ui.ts` (`compress()`, `openCropModal()`) | Shrinks 12 MP–48 MP phone photos down to fast-loading web size before they leave the phone. |
| **Item photo quality (client)** | **JPEG `0.80`** (`image/jpeg`, `0.8`) | `src/ui.ts` (`compress()`, `rotateFile()`, `openCropModal()`) | Typical uploaded photo is **80–250 KB** instead of 4–12 MB — fast on mall cell data and tiny in R2. |
| **Max photos per item** | **5** | `src/ui.ts` (`MAX_PHOTOS`), `src/worker.ts` (`MAX_PHOTOS_PER_ITEM`) | Keeps item pages snappy and storage predictable. |
| **Logo upload resize (client)** | Max **512 × 512 px**, **PNG (`0.9`)** | `src/setup.ts` | Clean crisp navbar, favicon, and home-screen icon. |
| **Allowed formats (server)** | **JPEG, PNG, WebP** (magic-byte sniffed) | `src/photo-store.ts` | Rejects corrupt or spoofed files regardless of filename or `Content-Type`. |
| **EXIF / metadata stripping (server)** | **100% stripped before R2 write** | `src/photo-store.ts` | Strips JPEG `APP1–APP15`/`COM`, PNG `eXIf`/`tEXt`/`zTXt`/`iTXt`/`tIME`, and WebP `EXIF`/`XMP` + `VP8X` flags (removes GPS location, camera info, and timestamps). |
| **Per-photo hard cap (server)** | **8 MB** | `src/photo-store.ts` (`DEFAULT_MAX_PHOTO_BYTES`), `src/worker.ts` (`MAX_PHOTO_BYTES`) | Fallback cap if a browser ever skips client-side compression. |
| **R2 free-tier budget ceiling** | **9.5 GB** (`10 GB` free allowance − `500 MB` headroom) | `src/photo-store.ts` (`FREE_MAX_R2_BYTES`, `DEFAULT_HEADROOM_BYTES`) | Refuses new photo writes before crossing R2's 10 GB/month free tier. At ~150 KB/photo, **9.5 GB holds ~60,000+ photos** at $0/month. |
| **Sold-photo auto-prune** | **OFF** by default (`30 days` after sale when enabled) | `src/settings.ts` (`SOLD_PHOTO_PRUNE_ENABLED_META_KEY`, `SOLD_PHOTO_PRUNE_DELAY_MS`) | Optional cron sweep (25 items/tick) to reclaim space from old sold items. |
| **Backup ZIP paging** | **10 photos per ZIP part** | `src/worker.ts` | Prevents Cloudflare Worker memory/CPU timeouts on large inventories. |

---

## Cloudflare Free Tier Breakdown ($0/month)

| Cloudflare Service | Free Plan Allowance | How This App Uses It |
| :--- | :--- | :--- |
| **Workers** | 100,000 requests/day · 10 ms CPU/request · Cron triggers included · Free `*.workers.dev` URL | Serves the app, admin UI, label PDFs, and 15-min background cron. |
| **D1 (SQLite)** | 500 MB per database (5 GB total) · 5M reads/day · 100k writes/day | Stores items, SKUs, sales, expenses, encrypted settings, and push subscriptions. |
| **R2 (Object Storage)** | 10 GB/month storage · 1M writes (Class A)/mo · 10M reads (Class B)/mo · **$0 egress** | Stores EXIF-stripped item photos and booth logo (capped at 9.5 GB by code). |
| **Custom Domain** *(optional)* | Free SSL/DNS on Cloudflare if you own a domain (~$10–$12/yr registrar) | Not required — `https://<name>.<subdomain>.workers.dev` is free forever. |

> **Important R2 note:** Cloudflare requires a payment method on file to activate R2 on a free account, even though usage under 10 GB/month is **$0.00**. Because this app caps R2 usage at **9.5 GB** (`DEFAULT_HEADROOM_BYTES = 500 MB`) and compresses photos to ~80–250 KB each, a single booth owner stays comfortably in the free tier.

---

## Step-by-Step Cloudflare Free Tier Deployment

Takes about **10 minutes** from a fresh Cloudflare account.

### Prerequisites

- A free [Cloudflare account](https://dash.cloudflare.com/sign-up) with **R2 enabled** (Dashboard → **R2 Object Storage** → enable free tier).
- [Bun](https://bun.sh/) (recommended) or Node.js 20+.
- `openssl` (included on macOS/Linux; Git Bash on Windows) for generating secrets.

### Step 1: Create Your Own Repo From This Template

1. Click **Use this template → Create a new repository** on GitHub (choose **Private** if you plan to keep your `wrangler.jsonc` database ID in the repo).
2. Clone your new repo and install dependencies:

```bash
git clone https://github.com/<your-username>/<your-repo>.git
cd <your-repo>
bun install   # or: npm install
```

### Step 2: Log In to Cloudflare (`wrangler`)

```bash
npx wrangler login
```

Approve the browser prompt using the booth owner's Cloudflare account.

### Step 3: Create the D1 Database & Apply the Schema

```bash
npx wrangler d1 create booth-db
```

Wrangler prints a `database_id` UUID (for example `xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx`). Open `wrangler.jsonc` and update:
- `"name"`: pick your Worker URL slug (e.g. `"my-booth"` → `https://my-booth.<your-subdomain>.workers.dev`)
- `"database_id"`: replace `"REPLACE_WITH_YOUR_D1_DATABASE_ID"` with the UUID Wrangler just printed.

Now initialize the remote D1 tables:

```bash
npx wrangler d1 execute booth-db --remote --file schema-d1.sql
```

### Step 4: Create the R2 Photo Bucket

```bash
npx wrangler r2 bucket create booth-photos
```

*(If you pick a different bucket name, update `"bucket_name"` in `wrangler.jsonc` to match — keep `"binding": "PHOTOS"` unchanged.)*

### Step 5: Set the 3 Required Worker Secrets

The app **refuses to serve admin or public pages (HTTP 503)** until all three secrets are set and meet minimum length checks (`secretsOk()` in `src/worker.ts`):

- `ADMIN_PASSWORD` — **at least 12 characters** (the password the booth owner uses to sign in at `/admin/login`)
- `SESSION_SECRET` — **at least 32 characters** (signs the 30-day `HttpOnly` login cookie with HMAC-SHA256)
- `SETTINGS_KEY` — **at least 32 characters** (encrypts mall/Linq passwords stored in D1 with AES-GCM)

Generate strong random keys and upload them directly to Cloudflare (never put real secrets in `wrangler.jsonc` or git):

```bash
# 1. Choose a strong admin login password (12+ chars) when prompted:
npx wrangler secret put ADMIN_PASSWORD

# 2. Generate and upload a random 32+ char SESSION_SECRET:
openssl rand -base64 32 | npx wrangler secret put SESSION_SECRET

# 3. Generate and upload a random 32+ char SETTINGS_KEY:
openssl rand -base64 32 | npx wrangler secret put SETTINGS_KEY
```

### Step 6: Deploy to Cloudflare

```bash
npx wrangler deploy
```

Wrangler prints your live URL:
`https://<your-worker-name>.<your-subdomain>.workers.dev`

### Step 7: Quick Live Smoke Check

Verify the worker and static assets are live (every URL should return `200`):

```bash
BASE="https://<your-worker-name>.<your-subdomain>.workers.dev"
for p in /admin/login /vendor/cropper/cropper.min.js /vendor/cropper/cropper.min.css /badge-monochrome.png /favicon.ico /apple-touch-icon.png; do
  echo "$p -> $(curl -s -o /dev/null -w '%{http_code}' "$BASE$p")"
done
```

---

## First-Run Setup Checklist (`/admin/settings`)

Open `https://<your-worker-name>.<your-subdomain>.workers.dev/admin/login` on your phone, sign in with `ADMIN_PASSWORD`, and the app redirects straight to First-Run Setup:

1. **Shop identity:** Enter your **Shop / Booth Name**, optional tagline, inquiry phone, pickup note, color theme, and upload your **Logo** (any image — automatically resized to 512×512 PNG).
2. **Reporting options:** Set your **Reporting start month** (`YYYY-MM`) and whether booth rent is deducted from payout checks.
3. **Booth 1 (and optional Booth 2–3):** Enter Booth Name, **Vendor #** (left label code), **Booth #** (right label code), **Commission %** (leave blank if unknown, enter `0` for no commission), **Monthly Rent $**, and choose **Plain labels** (default) or **GoAntiquing labels**.
4. **Public gallery:** Stays **OFF** by default so nothing is public while you stock items. Check the box whenever you want shoppers to browse your storefront.
5. **Save settings.**
6. **Install on your phone home screen (PWA):**
   - **Android (Chrome):** Menu `⋮` → **Add to Home screen** / **Install app**
   - **iPhone (Safari):** Share button → **Add to Home Screen**
   - Login stays active for **30 days** (`cookieMaxAgeDays: 30` in `src/config.ts`).

---

## Custom Domain & Private Admin Options (Optional)

Everything works at **$0/month** on your free `*.workers.dev` URL, where `/admin` is always password-protected (`ADMIN_PASSWORD` + 30-day `HttpOnly` HMAC-signed cookie) and the public storefront (`/`) stays **closed by default** until you explicitly turn it on in Settings.

If you decide to pay for your own domain (~$10–$12/year via Cloudflare Registrar or any registrar pointed at Cloudflare DNS), you have two clean ways to set up your admin access:

1. **Private `/admin` page on your main domain (simplest):**
   - In Cloudflare Dashboard → **Workers & Pages → `<your-worker>` → Settings → Domains & Routes → Add Custom Domain**, attach e.g. `mybooth.com` or `shop.mybooth.com`.
   - Shoppers (if you enable the storefront) visit `https://mybooth.com`.
   - Your password-protected owner dashboard lives privately at `https://mybooth.com/admin` (not linked from the storefront header, gated by `ADMIN_PASSWORD`).
2. **Dedicated admin subdomain (e.g. `admin.mybooth.com`):**
   - Attach a separate subdomain such as `admin.mybooth.com` (or `booth.mybooth.com`) as a Custom Domain on the Worker — useful if you already run a separate main website on `mybooth.com` or want a clean private URL just for managing inventory.
   - Keep **Public gallery** unchecked in `/admin/settings` so visiting the root URL only shows a closed-storefront stub and a sign-in link, or add a free **Cloudflare Redirect Rule** forwarding `https://admin.mybooth.com/` → `https://admin.mybooth.com/admin`.
   - **Optional extra lock ($0/month):** Because the domain is on Cloudflare, you can also wrap `/admin*` or `admin.mybooth.com` in **Cloudflare Access (Zero Trust Free — up to 50 users)** for an extra email one-time-code gate on top of the app's built-in password login.

---

## Optional: Phone Web Push Sold Alerts (VAPID)

To receive push notifications on your phone when GoAntiquing sync detects a sale, generate a **P-256 VAPID keypair** once and upload the three optional secrets:

```bash
node -e '
const crypto = require("crypto");
const { publicKey, privateKey } = crypto.generateKeyPairSync("ec", { namedCurve: "prime256v1" });
const pubJwk = publicKey.export({ format: "jwk" });
const privJwk = privateKey.export({ format: "jwk" });
const pubRaw = Buffer.concat([Buffer.from([0x04]), Buffer.from(pubJwk.x, "base64url"), Buffer.from(pubJwk.y, "base64url")]);
console.log("VAPID_PUBLIC_KEY=" + pubRaw.toString("base64url"));
console.log("VAPID_PRIVATE_KEY=" + privJwk.d);
'
```

Upload those values as Worker secrets:

```bash
npx wrangler secret put VAPID_PUBLIC_KEY
npx wrangler secret put VAPID_PRIVATE_KEY
printf 'mailto:you@example.com' | npx wrangler secret put VAPID_SUBJECT
```

> **Warning:** Save your generated VAPID keypair somewhere safe and **never overwrite it** once phones have subscribed — existing browser push subscriptions are cryptographically pinned to the original public key.

---

## Tuning Compression & Storage Defaults

Want tighter compression (more photos per GB) or sharper photos? Edit these constants, run `bun test`, and redeploy with `npx wrangler deploy`:

- **Max photo dimensions & JPEG quality:** `src/ui.ts`
  - `compress()`: `const max = 1200;` and `c.toBlob(r, 'image/jpeg', 0.8)`
  - `openCropModal()`: `maxWidth: 1200, maxHeight: 1200` and `canvas.toBlob(r, 'image/jpeg', 0.8)`
  - `rotateFile()`: `c.toBlob(r, 'image/jpeg', 0.8)`
- **Max photos per item:** `MAX_PHOTOS = 5` (`src/ui.ts`) and `MAX_PHOTOS_PER_ITEM = 5` (`src/worker.ts`)
- **Logo upload size:** `var max = 512;` (`src/setup.ts`)
- **R2 storage budget & per-photo byte cap:** `FREE_MAX_R2_BYTES`, `DEFAULT_HEADROOM_BYTES`, and `DEFAULT_MAX_PHOTO_BYTES` (`src/photo-store.ts`)
- **Default owner seller name:** `DEFAULT_SELLERS` / `PROTECTED_SELLERS` (`src/settings.ts`) — defaults to `['Owner']`
- **Enable 30-day sold-photo auto-prune:** set `sold_photo_prune_enabled` = `1` in D1 `meta`:
  ```bash
  npx wrangler d1 execute booth-db --remote --command "INSERT OR REPLACE INTO meta (key, value) VALUES ('sold_photo_prune_enabled', '1');"
  ```

---

## Local Development & Testing

```bash
# 1. Copy example local secrets (never committed)
cp .dev.vars.example .dev.vars

# 2. Initialize local D1 SQLite database
bun run init:local

# 3. Start local Worker + local D1 + local R2
npx wrangler dev --local --port 8795 --ip 127.0.0.1

# 4. Run unit tests & TypeScript typecheck
bun test
bunx tsc --noEmit
```

---

## License

MIT License — free for antique, vintage, thrift, and consignment booth owners to use and adapt.
