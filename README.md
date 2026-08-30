# Thrift & Antique Booth Inventory Platform

A fast, lightweight, mobile-first inventory and storefront app built for antique mall and consignment booth vendors. Runs 100% on Cloudflare's generous free tier (Worker + D1 SQLite database + Assets).

[![Deploy to Cloudflare Workers](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/SillyHippy/booth-vendor)

---

## Features

- **Mobile First Inventory:** Fast photo uploads with automatic compression, bulk stock tagging, and quick search.
- **Multi-Booth Support:** Tag items by specific booth number (e.g. Booth 1234 / Booth 3195) or warehouse floor.
- **R004 Label Generation:** 1-click printable 1.5"×1" barcode/price labels (50-up on US Letter) formatted with Dealer ID, SKU, Price, and Booth #.
- **GoAntiquing Integration:** Automatic sync with GoAntiquing sales watermarks and real-time push notifications.
- **Seller Payouts & Tax Reports:** Track consignment commission splits, monthly gross/net payouts, and IRS Schedule C mileage & rent deductions.
- **Zero Cost Hosting:** Uses standard Cloudflare Free tier (100,000 requests/day, 1 D1 database, free custom subdomain).

---

## 1-Click Deployment (Zero Coding Required)

1. Sign up for a free [Cloudflare Account](https://dash.cloudflare.com/sign-up) if you don't have one.
2. Click the **Deploy to Cloudflare** button above.
3. Authorize GitHub to fork this repository into your account.
4. Cloudflare will automatically provision your Worker, D1 SQLite database, and configure scheduled background sync.
5. Once deployed, open your live `https://<your-worker-name>.<your-subdomain>.workers.dev/admin/login` URL!

---

## Initial Setup After Deploy

1. Log in to `/admin/login` using your configured admin password.
2. Navigate to **More → ⚙️ Booth settings**:
   - **Shop / Booth Name & Tagline:** Set your public storefront name.
   - **Booth Numbers:** Add your active booth numbers (e.g. `1234`, `3195`).
   - **Dealer ID:** Enter your antique mall dealer ID to print on price stickers.
   - **Logo / Icons:** Upload your custom booth logo.
3. Start adding items under the **Add** tab!

---

## License

MIT License. Open for all antique, vintage, and consignment booth vendors.
