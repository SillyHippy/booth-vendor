import { config } from './config'
import type { Counts, Item } from './types'
import { formatMoney, formatSoldBadge, imagePublicUrl, monthLabel, type PayoutRow, type PnlSummary, type MileageRateMode, type OverheadSplitMode, buildConsignorSlip, formatConsignorSlipText, type ConsignorSlip } from './format'
import type { BoothSettings } from './settings'
import { DEFAULT_BOOTH_SETTINGS, brandLogoUrl, smsInquireHref, boothSettingsStore } from './settings'

export function esc(s: string | null | undefined): string {
  if (s == null) return ''
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function starsHtml(n: number | null | undefined): string {
  if (!n) return '<span class="stars muted">—</span>'
  const filled = '★'.repeat(Math.max(0, Math.min(5, n)))
  const empty = '☆'.repeat(5 - Math.max(0, Math.min(5, n)))
  return `<span class="stars" aria-label="${n} stars">${filled}${empty}</span>`
}

function baseStyles(): string {
  return `
:root {
  --bg: #f6f3ee;
  --card: #ffffff;
  --ink: #1c1917;
  --muted: #78716c;
  --line: #e7e5e4;
  --brand: #0f766e;
  --brand-dark: #115e59;
  --accent: #c2410c;
  --ok: #15803d;
  --danger: #b91c1c;
  --booth: #1d4ed8;
  --shadow: 0 1px 2px rgba(28,25,23,.06), 0 8px 24px rgba(28,25,23,.06);
  --radius: 16px;
  --tap: 48px;
  --safe-b: env(safe-area-inset-bottom, 0px);
  --nav-h: calc(64px + var(--safe-b));
  --font: ui-rounded, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
}
* { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
html, body { margin: 0; padding: 0; background: var(--bg); color: var(--ink); font-family: var(--font); }
body { min-height: 100dvh; }
a { color: var(--brand); text-decoration: none; }
img { max-width: 100%; display: block; }
button, input, select, textarea { font: inherit; }
.wrap { max-width: 720px; margin: 0 auto; padding: 16px 16px calc(var(--nav-h) + 24px); }
.wrap-wide { max-width: 1100px; }
.topbar {
  position: static;
  background: var(--bg);
  padding: 12px 16px;
}
.topbar-inner { max-width: 720px; margin: 0 auto; display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.brand { font-weight: 800; letter-spacing: -0.02em; font-size: 1.05rem; color: var(--ink); }
.brand small { display: block; font-weight: 500; color: var(--muted); font-size: .72rem; letter-spacing: 0; }
.h1 { font-size: 1.5rem; font-weight: 800; letter-spacing: -0.03em; margin: 0 0 4px; }
.sub { color: var(--muted); margin: 0 0 16px; font-size: .95rem; }
.grid-tiles { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin: 16px 0 20px; }
.tile {
  background: var(--card); border: 1px solid var(--line); border-radius: var(--radius);
  padding: 16px; min-height: 96px; box-shadow: var(--shadow);
  display: flex; flex-direction: column; justify-content: space-between; color: inherit;
}
.tile.primary { background: linear-gradient(145deg, #0f766e, #115e59); color: #fff; border: none; }
.tile.primary .label, .tile.primary .count { color: #fff; }
.tile .label { font-size: .85rem; color: var(--muted); font-weight: 600; }
.tile .count { font-size: 1.75rem; font-weight: 800; letter-spacing: -0.03em; }
.tile .hint { font-size: .78rem; opacity: .85; margin-top: 4px; }
.search {
  width: 100%; min-height: var(--tap); border-radius: 999px; border: 1px solid var(--line);
  padding: 0 18px; background: var(--card); box-shadow: var(--shadow);
}
.chips { display: flex; gap: 8px; overflow-x: auto; padding: 4px 0 12px; scrollbar-width: none; }
.chips::-webkit-scrollbar { display: none; }
.chip {
  flex: 0 0 auto; border: 1px solid var(--line); background: var(--card); color: var(--ink);
  border-radius: 999px; padding: 10px 14px; min-height: 40px; font-weight: 600; font-size: .88rem;
}
.chip.active { background: var(--ink); color: #fff; border-color: var(--ink); }
.list { display: flex; flex-direction: column; gap: 12px; }
.card {
  display: grid; grid-template-columns: 96px 1fr; gap: 12px; background: var(--card);
  border: 1px solid var(--line); border-radius: var(--radius); overflow: hidden; box-shadow: var(--shadow);
  color: inherit;
}
.card .thumb {
  width: 96px; height: 96px; background: #e7e5e4; object-fit: cover;
}
.card .thumb.ph {
  display: grid; place-items: center; color: var(--muted); font-size: .75rem; text-align: center; padding: 8px;
}
.card .body { padding: 10px 12px 10px 0; min-width: 0; }
.card .title { font-weight: 700; font-size: .98rem; line-height: 1.25; margin: 0 0 4px;
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.meta { color: var(--muted); font-size: .8rem; display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.price { font-weight: 800; font-size: 1.05rem; margin-top: 6px; }
.badge {
  display: inline-flex; align-items: center; gap: 4px; border-radius: 999px;
  padding: 3px 8px; font-size: .72rem; font-weight: 700; background: #e0e7ff; color: var(--booth);
}
.badge.warn { background: #ffedd5; color: #c2410c; }
.badge.ok { background: #dcfce7; color: #166534; }
.badge.sold { background: #fee2e2; color: #991b1b; }
.stars { color: #ca8a04; letter-spacing: 1px; font-size: .9rem; }
.stars.muted { color: var(--muted); letter-spacing: 0; }
.btnrow { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 10px; }
.btn {
  appearance: none; border: none; border-radius: 12px; min-height: var(--tap);
  padding: 0 16px; font-weight: 700; cursor: pointer; display: inline-flex; align-items: center; justify-content: center;
  gap: 8px; text-align: center;
}
.btn-block { width: 100%; }
.btn-primary { background: var(--brand); color: #fff; }
.btn-primary:active { background: var(--brand-dark); }
.btn-secondary { background: #e7e5e4; color: var(--ink); }
.btn-danger { background: #fee2e2; color: var(--danger); }
.btn-ghost { background: transparent; color: var(--muted); border: 1px solid var(--line); }
.btn-lg { min-height: 56px; font-size: 1.05rem; border-radius: 14px; }
.field { margin-bottom: 14px; }
.field label { display: block; font-weight: 700; font-size: .88rem; margin-bottom: 6px; }
.hint, .field .hint { color: var(--muted); font-size: .78rem; margin-top: 4px; }
.input, .select, .textarea {
  width: 100%; min-height: var(--tap); border-radius: 12px; border: 1px solid var(--line);
  padding: 12px 14px; background: var(--card);
}
.textarea { min-height: 96px; resize: vertical; }
.photo-box {
  width: 100%; aspect-ratio: 1; border-radius: var(--radius); border: 2px dashed #a8a29e;
  background: #fff; display: grid; place-items: center; overflow: hidden; position: relative; color: var(--muted);
  font-weight: 600; text-align: center; padding: 16px;
}
.photo-box img { width: 100%; height: 100%; object-fit: cover; position: absolute; inset: 0; }
.photo-box input { position: absolute; inset: 0; opacity: 0; cursor: pointer; }
.star-pick { display: grid; grid-template-columns: repeat(5, 1fr); gap: 8px; }
.star-pick label {
  min-height: var(--tap); border-radius: 12px; border: 1px solid var(--line); background: var(--card);
  display: grid; place-items: center; font-weight: 800; color: #a8a29e; cursor: pointer;
}
.star-pick input { display: none; }
.star-pick input:checked + span,
.star-pick label:has(input:checked) { background: #fef3c7; border-color: #f59e0b; color: #b45309; }
.star-pick span { pointer-events: none; }
.toggle-row {
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  background: var(--card); border: 1px solid var(--line); border-radius: 12px; padding: 12px 14px; min-height: var(--tap);
}
.toggle-row input { width: 22px; height: 22px; }
.chip-pick { display: flex; flex-wrap: wrap; gap: 8px; }
.chip-pick label {
  border: 1px solid var(--line); background: var(--card); border-radius: 999px; padding: 10px 14px;
  font-weight: 600; font-size: .88rem; cursor: pointer;
}
.chip-pick input { display: none; }
.chip-pick label:has(input:checked) { background: var(--ink); color: #fff; border-color: var(--ink); }
/* Type chips: keep radios keyboard-focusable (override display:none) */
.chip-pick label.type-chip input {
  display: block; position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px;
  overflow: hidden; clip: rect(0,0,0,0); white-space: nowrap; border: 0;
}
/* Type chips: kill Android/iOS long-press text selection so hold can open Edit/Clear */
.type-chip {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
  touch-action: manipulation;
}
.type-chip span { pointer-events: none; user-select: none; -webkit-user-select: none; }
.type-hint { margin: 8px 0 0; color: var(--muted); font-size: .8rem; font-weight: 600; }
.pin-badge { font-size: .8rem; }
.type-chip[data-pinned="1"] span::after { content: ' 📌'; }
.type-manage-backdrop {
  position: fixed; inset: 0; z-index: 900; background: rgba(28,25,23,.55);
  display: flex; align-items: flex-end; justify-content: center; padding: 16px;
}
.type-manage-sheet {
  width: min(420px, 100%); background: #fff; border-radius: 18px 18px 14px 14px;
  padding: 18px 16px 16px; box-shadow: 0 -8px 30px rgba(28,25,23,.2);
}
.type-manage-sheet h2 { margin: 0 0 6px; font-size: 1.05rem; }
.type-manage-sheet .hint { margin: 0 0 14px; color: var(--muted); font-size: .86rem; }
.type-manage-sheet .actions { display: grid; gap: 8px; }
.type-manage-sheet .actions .btn { width: 100%; }
.type-manage-rename { display: none; margin-top: 12px; }
.type-manage-rename.open { display: block; }
.type-flash {
  margin: 0 0 12px; padding: 10px 12px; border-radius: 12px; font-weight: 600; font-size: .9rem;
}
.type-flash.ok { background: #ecfdf5; color: #065f46; border: 1px solid #a7f3d0; }
.type-flash.err { background: #fef2f2; color: #991b1b; border: 1px solid #fecaca; }
.card.selectable { grid-template-columns: 44px 96px 1fr; position: relative; }
.card .sel-check {
  display: flex; align-items: center; justify-content: center;
  width: 44px; min-height: 96px; background: #fafaf9; border-right: 1px solid var(--line);
  cursor: pointer; margin: 0;
}
.card .sel-check input {
  width: 22px; height: 22px; accent-color: var(--brand); margin: 0;
}
.sticky-bar {
  position: fixed; left: 0; right: 0; bottom: var(--nav-h); z-index: 40;
  background: rgba(255,255,255,.98); backdrop-filter: blur(12px);
  border-top: 1px solid var(--line);
  padding: 10px 16px calc(10px + env(safe-area-inset-bottom, 0px));
  display: none; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px;
  box-shadow: 0 -4px 16px rgba(28,25,23,.08);
}
.sticky-bar.show { display: flex; }
.sticky-bar .count-label { font-weight: 800; font-size: .95rem; white-space: nowrap; width: 100%; }
.sticky-bar .btn { min-height: 44px; flex: 1 1 calc(50% - 4px); font-size: .82rem; padding: 0 8px; }
@media (min-width: 520px) {
  .sticky-bar .count-label { width: auto; }
  .sticky-bar .btn { flex: 1; font-size: .88rem; }
}
.wrap.has-sticky { padding-bottom: calc(var(--nav-h) + 140px); }
.select-toolbar {
  display: flex; flex-wrap: wrap; gap: 8px; align-items: center;
  margin: 0 0 12px; padding: 10px 12px; background: var(--card);
  border: 1px solid var(--line); border-radius: 12px;
}
.select-toolbar .btn { min-height: 40px; padding: 0 12px; font-size: .88rem; }
.bottom-nav {
  position: fixed; left: 0; right: 0; bottom: 0; z-index: 30;
  background: rgba(255,255,255,.96); backdrop-filter: blur(12px);
  border-top: 1px solid var(--line);
  padding: 6px 8px var(--safe-b);
  display: grid; grid-template-columns: repeat(5, 1fr); gap: 2px;
}
.nav-item {
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 2px; min-height: 56px; color: var(--muted); font-size: .68rem; font-weight: 700; border-radius: 12px;
}
.nav-item .ico { font-size: 1.25rem; line-height: 1; }
.nav-item.active { color: var(--brand); background: #ccfbf1; }
.alert {
  padding: 12px 14px; border-radius: 12px; margin-bottom: 14px; font-weight: 600; font-size: .92rem;
}
.alert-ok { background: #dcfce7; color: #166534; }
.alert-err { background: #fee2e2; color: #991b1b; }
.alert-info { background: #e0e7ff; color: #1e3a8a; }
.empty {
  text-align: center; padding: 40px 16px; color: var(--muted);
  background: var(--card); border: 1px dashed var(--line); border-radius: var(--radius);
}
.public-grid {
  display: grid; grid-template-columns: repeat(2, 1fr); gap: 12px;
}
@media (min-width: 720px) {
  .public-grid { grid-template-columns: repeat(3, 1fr); }
  .wrap-wide .public-grid { grid-template-columns: repeat(4, 1fr); }
}
.pg-card {
  background: var(--card); border: 1px solid var(--line); border-radius: var(--radius);
  overflow: hidden; box-shadow: var(--shadow); color: inherit; display: flex; flex-direction: column;
}
.pg-card .img { aspect-ratio: 1; background: #e7e5e4; object-fit: cover; width: 100%; }
.pg-card .img.ph { display: grid; place-items: center; color: var(--muted); font-size: .8rem; }
.pg-card .pad { padding: 10px 12px 14px; }
.pg-card .title { font-weight: 700; font-size: .92rem; line-height: 1.25; margin: 0 0 6px;
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; min-height: 2.4em; }
.detail-img { width: 100%; aspect-ratio: 1; object-fit: cover; background: #e7e5e4; border-radius: var(--radius); }
.detail-img.ph { display: grid; place-items: center; color: var(--muted); }
.login-card {
  max-width: 400px; margin: 48px auto; background: var(--card); border-radius: 20px;
  padding: 24px; border: 1px solid var(--line); box-shadow: var(--shadow);
}
.details-box { background: var(--card); border: 1px solid var(--line); border-radius: 12px; padding: 8px 12px; }
.details-box summary { font-weight: 700; cursor: pointer; padding: 8px 0; }
.stat-row { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 16px; }
.stat { background: var(--card); border: 1px solid var(--line); border-radius: 12px; padding: 14px; }
.stat .k { color: var(--muted); font-size: .8rem; font-weight: 600; }
.stat .v { font-size: 1.35rem; font-weight: 800; margin-top: 4px; }
.footer-note { text-align: center; color: var(--muted); font-size: .8rem; margin-top: 24px; }

.photo-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-top: 10px; }
.photo-grid .ph-card {
  position: relative; aspect-ratio: 1; border-radius: 12px; overflow: hidden;
  background: #e7e5e4; border: 1px solid var(--line);
}
.photo-grid .ph-card img { width: 100%; height: 100%; object-fit: cover; }
.photo-grid .ph-card form { position: absolute; top: 4px; right: 4px; margin: 0; }
.photo-grid .ph-del {
  position: absolute; top: 6px; right: 6px;
  width: 40px; height: 40px; padding: 0; border: none; border-radius: 50%;
  background: #dc2626; color: #fff; font-weight: 800; font-size: 1.1rem; line-height: 1;
  display: flex; align-items: center; justify-content: center;
  box-shadow: 0 2px 6px rgba(0,0,0,.4);
  cursor: pointer;
}
.photo-grid .ph-del:active { background: #b91c1c; transform: scale(.92); }
.photo-grid .ph-rot {
  position: absolute; top: 6px; left: 6px;
  width: 40px; height: 40px; padding: 0; border: none; border-radius: 50%;
  background: #0f766e; color: #fff; font-weight: 800; font-size: 1.1rem; line-height: 1;
  display: flex; align-items: center; justify-content: center;
  box-shadow: 0 2px 6px rgba(0,0,0,.4);
  cursor: pointer;
}
.photo-grid .ph-rot:active { background: #115e59; transform: scale(.92); }
.photo-grid .ph-crop {
  position: absolute; bottom: 6px; left: 6px;
  width: 40px; height: 40px; padding: 0; border: none; border-radius: 50%;
  background: #d97706; color: #fff; font-weight: 800; font-size: 1.1rem; line-height: 1;
  display: flex; align-items: center; justify-content: center;
  box-shadow: 0 2px 6px rgba(0,0,0,.4);
  cursor: pointer;
}
.photo-grid .ph-crop:active { background: #b45309; transform: scale(.92); }

/* Crop Modal */
.crop-modal-backdrop {
  position: fixed; inset: 0; z-index: 999; background: rgba(0,0,0,0.92);
  display: flex; flex-direction: column; justify-content: space-between; padding: 12px;
}
.crop-container { flex: 1; min-height: 0; display: flex; align-items: center; justify-content: center; overflow: hidden; }
.crop-container img { max-width: 100%; max-height: 100%; display: block; }
.crop-toolbar { display: flex; flex-direction: column; gap: 10px; margin-top: 10px; }
.crop-ratios { display: flex; gap: 8px; justify-content: center; overflow-x: auto; }
.crop-ratios button {
  background: #27272a; color: #f4f4f5; border: 1px solid #3f3f46; border-radius: 20px;
  padding: 6px 14px; font-size: 0.82rem; font-weight: 600; cursor: pointer;
}
.crop-ratios button.active { background: #0f766e; border-color: #14b8a6; color: #fff; }
.crop-actions { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.crop-actions button { min-height: 48px; border-radius: 14px; font-size: 1rem; font-weight: 700; }

.photo-grid .ph-card .ph-cover {
  position: absolute; bottom: 0; left: 0; right: 0;
  background: rgba(15,118,110,.92); color: #fff; font-size: .65rem; font-weight: 700;
  text-align: center; padding: 3px 0; letter-spacing: .04em; text-transform: uppercase;
}
.gallery-wrap { position: relative; width: 100%; overflow: hidden; border-radius: var(--radius); background: #e7e5e4; }
.gallery {
  display: flex; overflow-x: auto; overflow-y: hidden;
  scroll-snap-type: x mandatory; scroll-behavior: smooth;
  gap: 0; width: 100%; touch-action: pan-x pinch-zoom;
  -webkit-overflow-scrolling: touch; overscroll-behavior-x: contain;
  scrollbar-width: none;
}
.gallery::-webkit-scrollbar { display: none; }
.gallery img, .gallery .slide-ph {
  flex: 0 0 100%; width: 100%; min-width: 100%; max-width: 100%;
  aspect-ratio: 1; object-fit: cover; scroll-snap-align: start; scroll-snap-stop: always;
  display: block; pointer-events: none; user-select: none; -webkit-user-drag: none;
}
.gallery .slide-ph { display: grid; place-items: center; color: var(--muted); pointer-events: auto; }
.gallery-nav {
  position: absolute; top: 50%; transform: translateY(-50%);
  width: 44px; height: 44px; border: none; border-radius: 999px;
  background: rgba(0,0,0,.45); color: #fff; font-size: 1.4rem; font-weight: 700;
  display: flex; align-items: center; justify-content: center;
  cursor: pointer; z-index: 2; padding: 0; line-height: 1;
}
.gallery-nav:active { background: rgba(0,0,0,.65); }
.gallery-nav.prev { left: 8px; }
.gallery-nav.next { right: 8px; }
.gallery-dots {
  display: flex; justify-content: center; gap: 7px; margin-top: 10px; flex-wrap: wrap;
}
.gallery-dots button {
  width: 8px; height: 8px; padding: 0; border: none; border-radius: 999px;
  background: #d6d3d1; cursor: pointer;
}
.gallery-dots button.active { background: var(--brand); transform: scale(1.2); }
.gallery-count {
  position: absolute; right: 10px; bottom: 10px; background: rgba(0,0,0,.55);
  color: #fff; font-size: .75rem; font-weight: 700; padding: 4px 8px; border-radius: 999px;
  z-index: 2; pointer-events: none;
}

`
}

export function layout(opts: {
  title: string
  body: string
  admin?: boolean
  activeNav?: 'home' | 'add' | 'stock' | 'sold' | 'more' | 'public'
  flash?: { type: 'ok' | 'err' | 'info'; msg: string } | null
  wide?: boolean
  hideNav?: boolean
  cropper?: boolean
  settings?: BoothSettings
}): string {
  const s = opts.settings || boothSettingsStore.getStore() || DEFAULT_BOOTH_SETTINGS
  const logo = brandLogoUrl(s)
  const flash = opts.flash
    ? `<div class="alert alert-${opts.flash.type === 'ok' ? 'ok' : opts.flash.type === 'err' ? 'err' : 'info'}">${esc(opts.flash.msg)}</div>`
    : ''
  const nav = opts.admin && !opts.hideNav ? bottomNav(opts.activeNav || 'home') : ''
  const topRight = opts.admin
    ? `<a class="chip" href="/">View site</a>`
    : `<a class="chip" href="/admin">Admin</a>`

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <meta name="theme-color" content="#0f766e" />
  <meta name="apple-mobile-web-app-capable" content="yes" />
  <link rel="icon" href="${esc(logo)}" type="image/png" />
  <link rel="apple-touch-icon" href="${esc(logo)}" />
  <link rel="manifest" href="/manifest.webmanifest" />
  ${opts.cropper
    ? `<link rel="stylesheet" href="/vendor/cropper/cropper.min.css" />
  <script src="/vendor/cropper/cropper.min.js"></script>`
    : ''}
  <title>${esc(opts.title)} · ${esc(s.siteName)}</title>
  <style>${baseStyles()}</style>
</head>
<body>
  <header class="topbar">
    <div class="topbar-inner ${opts.wide ? 'wrap-wide' : ''}" style="max-width:${opts.wide ? '1100px' : '720px'}">
      <a class="brand" href="${opts.admin ? '/admin' : '/'}">
        ${esc(s.siteName)}
        <small>${opts.admin ? 'Inventory admin' : esc(s.tagline)}</small>
      </a>
      ${topRight}
    </div>
  </header>
  <main class="wrap ${opts.wide ? 'wrap-wide' : ''}">
    ${flash}
    ${opts.body}
  </main>
  ${nav}
  ${opts.admin && !opts.hideNav ? `<script>
  (function(){
    var key='booth-stock-filters';
    var saved=sessionStorage.getItem(key);
    if(!saved) return;
    var link=document.querySelector('.bottom-nav a.nav-item[href="/admin/stock"]');
    if(link) link.href='/admin/stock'+saved;
  })();
  </script>` : ''}
</body>
</html>`
}

function bottomNav(active: string): string {
  const items = [
    { id: 'home', href: '/admin', ico: '⌂', label: 'Home' },
    { id: 'add', href: '/admin/new', ico: '＋', label: 'Add' },
    { id: 'stock', href: '/admin/stock', ico: '▦', label: 'Stock' },
    { id: 'sold', href: '/admin/sold', ico: '✓', label: 'Sold' },
    { id: 'more', href: '/admin/more', ico: '⋯', label: 'More' },
  ]
  return `<nav class="bottom-nav" aria-label="Admin">
    ${items
      .map(
        (i) => `<a class="nav-item ${active === i.id ? 'active' : ''}" href="${i.href}">
      <span class="ico">${i.ico}</span><span>${i.label}</span>
    </a>`,
      )
      .join('')}
  </nav>`
}

export function adminHome(counts: Counts, recent: Item[], flash?: any): string {
  const body = `
    <h1 class="h1">Dashboard</h1>
    <p class="sub">Tap Add to photograph a new item. Sold items leave the public site automatically.</p>
    <div class="grid-tiles">
      <a class="tile primary" href="/admin/new">
        <div class="label">New item</div>
        <div class="count">＋ Add</div>
        <div class="hint">Camera-ready form</div>
      </a>
      <a class="tile" href="/admin/stock">
        <div class="label">In stock</div>
        <div class="count">${counts.in_stock}</div>
        <div class="hint">Everything not sold</div>
      </a>
      <a class="tile" href="/admin/stock?in_booth=1">
        <div class="label">In booth</div>
        <div class="count">${counts.in_booth}</div>
        <div class="hint">Currently on the floor</div>
      </a>
      <a class="tile" href="/admin/sold">
        <div class="label">Sold</div>
        <div class="count">${counts.sold}</div>
        <div class="hint">Sales log</div>
      </a>
    </div>
    ${
      counts.needs_photo
        ? `<a class="alert alert-info" href="/admin/stock?needs_photo=1" style="display:block">📷 ${counts.needs_photo} item${counts.needs_photo === 1 ? '' : 's'} still need a photo — tap to fix</a>`
        : ''
    }
    <div style="display:flex;align-items:baseline;justify-content:space-between;gap:12px;margin:8px 0 12px">
      <h2 style="margin:0;font-size:1.05rem">Newest items</h2>
      <a href="/admin/stock" style="font-weight:700;font-size:.9rem">View all ${counts.in_stock} →</a>
    </div>
    <p class="sub" style="margin-top:-4px">Home shows the latest 12 only. Tap <strong>Stock</strong> below or “View all” for the full list.</p>
    ${itemList(recent, true)}
    <a class="btn btn-secondary btn-block" href="/admin/stock" style="margin-top:16px">Browse all ${counts.in_stock} in stock</a>
  `
  return layout({ title: 'Admin', body, admin: true, activeNav: 'home', flash })
}

export function itemList(items: Item[], admin: boolean, selectable = false, backHref?: string): string {
  if (!items.length) {
    return `<div class="empty">No items here yet.${admin ? '<br/><a href="/admin/new">Add the first one</a>' : ''}</div>`
  }
  return `<div class="list">${items.map((it) => itemCard(it, admin, selectable, backHref)).join('')}</div>`
}

function itemCard(it: Item, admin: boolean, selectable = false, backHref?: string): string {
  const base = admin ? `/admin/item/${it.id}` : `/item/${it.id}`
  const href = backHref ? `${base}?back=${encodeURIComponent(backHref)}` : base
  const img = imagePublicUrl(it.image_key)
  const nPhotos = it.images?.length || (it.image_key ? 1 : 0)
  const thumb = img
    ? `<div style="position:relative"><img class="thumb" src="${esc(img)}" alt="" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('div'),{className:'thumb ph',textContent:'No photo'}))" />${nPhotos > 1 ? `<span style="position:absolute;right:4px;bottom:4px;background:rgba(0,0,0,.55);color:#fff;font-size:10px;font-weight:700;padding:2px 6px;border-radius:999px">${nPhotos}</span>` : ''}</div>`
    : `<div class="thumb ph">No photo</div>`
  const badges = [
    it.in_booth && it.status === 'in_stock' ? `<span class="badge">🏪 ${it.booth_code ? `Booth ${esc(it.booth_code)}` : 'In booth'}</span>` : '',
    it.status === 'sold' ? `<span class="badge sold">${esc(formatSoldBadge(it.sold_at, it.updated_at))}</span>` : '',
    !(it.images?.length || it.image_key) && it.status === 'in_stock' ? `<span class="badge warn">Needs photo</span>` : '',
  ]
    .filter(Boolean)
    .join(' ')
  const body = `
    ${thumb}
    <div class="body">
      <p class="title">${esc(it.name)}</p>
      <div class="meta">
        ${it.sku != null ? `<span>SKU ${it.sku}</span>` : ''}
        ${it.seller ? `<span>· ${esc(it.seller)}</span>` : ''}
        ${it.item_type ? `<span>· ${esc(it.item_type)}</span>` : ''}
        ${starsHtml(it.condition_stars)}
      </div>
      <div class="price">${formatMoney(it.price_cents)}</div>
      <div style="margin-top:6px">${badges}</div>
    </div>`
  if (selectable && admin) {
    return `<div class="card selectable" data-id="${esc(it.id)}">
    <label class="sel-check" onclick="event.stopPropagation()">
      <input type="checkbox" name="ids" value="${esc(it.id)}" class="bulk-check" />
    </label>
    <a href="${href}" class="card-body-link" style="display:contents;color:inherit;text-decoration:none">
      ${body}
    </a>
  </div>`
  }
  return `<a class="card" href="${href}">
    ${body}
  </a>`
}

export function adminStockPage(opts: {
  items: Item[]
  counts: Counts
  q: string
  in_booth: string
  needs_photo: boolean
  seller: string
  item_type: string
  sellers: string[]
  types: string[]
  suggestNames?: string[]
  settings?: BoothSettings
  flash?: any
}): string {
  const boothCodes = (opts.settings || boothSettingsStore.getStore() || DEFAULT_BOOTH_SETTINGS).boothCodes || []
    const stockQs = (override: Record<string, string | undefined> = {}) => {
    const p = new URLSearchParams()
    const q = override.q !== undefined ? override.q : opts.q
    const booth = override.in_booth !== undefined ? override.in_booth : opts.in_booth
    const needs = override.needs_photo !== undefined ? override.needs_photo : (opts.needs_photo ? '1' : '')
    const seller = override.seller !== undefined ? override.seller : opts.seller
    const type = override.item_type !== undefined ? override.item_type : opts.item_type
    if (q) p.set('q', q)
    if (booth) p.set('in_booth', booth)
    if (needs) p.set('needs_photo', needs)
    if (seller) p.set('seller', seller)
    if (type) p.set('item_type', type)
    const str = p.toString()
    return str ? `?${str}` : ''
  }
  const listBack = `/admin/stock${stockQs()}`
const body = `
    <h1 class="h1">Stock</h1>
    <p class="sub">${opts.counts.in_stock} in stock · ${opts.counts.in_booth} in booth</p>
    <form method="get" action="/admin/stock" id="stock-filter">
      <input class="search" type="search" name="q" value="${esc(opts.q)}" placeholder="Search name, SKU, seller…" enterkeyhint="search" list="stock-search-suggest" autocomplete="off" />
      <datalist id="stock-search-suggest">${(opts.suggestNames || []).map((n) => `<option value="${esc(n)}"></option>`).join('')}</datalist>
      <div class="chips" style="margin-top:12px">
        <a class="chip ${!opts.in_booth && !opts.needs_photo ? 'active' : ''}" href="/admin/stock${stockQs({ in_booth: '', needs_photo: '' })}">All stock</a>
        <a class="chip ${opts.in_booth === '1' ? 'active' : ''}" href="/admin/stock${stockQs({ in_booth: '1', needs_photo: '' })}">In booth</a>
        <a class="chip ${opts.in_booth === '0' ? 'active' : ''}" href="/admin/stock${stockQs({ in_booth: '0', needs_photo: '' })}">Warehouse</a>
        <a class="chip ${opts.needs_photo ? 'active' : ''}" href="/admin/stock${stockQs({ in_booth: '', needs_photo: '1' })}">Needs photo</a>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:14px">
        <select class="select" name="seller" onchange="this.form.submit()">
          <option value="">All sellers</option>
          ${opts.sellers.map((s) => `<option value="${esc(s)}" ${opts.seller === s ? 'selected' : ''}>${esc(s)}</option>`).join('')}
        </select>
        <select class="select" name="item_type" onchange="this.form.submit()">
          <option value="">All types</option>
          ${opts.types.map((t) => `<option value="${esc(t)}" ${opts.item_type === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}
        </select>
      </div>
      ${opts.in_booth ? `<input type="hidden" name="in_booth" value="${esc(opts.in_booth)}" />` : ''}
      ${opts.needs_photo ? `<input type="hidden" name="needs_photo" value="1" />` : ''}
    </form>
    <div class="select-toolbar">
      <button type="button" class="btn btn-secondary" id="sel-all">Select all</button>
      <button type="button" class="btn btn-ghost" id="sel-clear">Clear</button>
      <span class="sub" style="margin:0;flex:1" id="sel-hint">Tap checkboxes, then an action</span>
    </div>
    <form method="post" action="/admin/labels.pdf" id="bulk-form" target="_blank">
      ${itemList(opts.items, true, true, listBack)}
      <div class="sticky-bar" id="sticky-bar">
        <span class="count-label"><span id="sel-count">0</span> selected</span>
        ${
          boothCodes.length > 1
            ? `<select class="select" name="booth_code" id="booth-code-sel" style="max-width:140px;padding:8px 10px;font-size:.85rem">
                ${boothCodes.map((code, i) => `<option value="${esc(code)}" ${i === 0 ? 'selected' : ''}>Booth ${esc(code)}</option>`).join('')}
              </select>`
            : boothCodes.length === 1
              ? `<input type="hidden" name="booth_code" value="${esc(boothCodes[0])}" />`
              : ''
        }
        <button type="submit" class="btn btn-secondary" id="booth-in-btn" formaction="/admin/stock/bulk-booth" formtarget="_self">🏪 In booth</button>
        <button type="submit" class="btn btn-secondary" id="booth-out-btn" formaction="/admin/stock/bulk-booth" formtarget="_self">📦 Not in booth</button>
        <button type="submit" class="btn btn-danger" id="mark-sold-btn" formaction="/admin/stock/bulk-sold" formtarget="_self">✓ Mark sold</button>
        <button type="submit" class="btn btn-primary" id="print-labels-btn">🖨 Print labels</button>
      </div>
    </form>
    <script>
    (function(){
      var form = document.getElementById('bulk-form');
      if (!form) return;
      var bar = document.getElementById('sticky-bar');
      var countEl = document.getElementById('sel-count');
      var wrap = document.querySelector('.wrap');
      function boxes(){ return Array.prototype.slice.call(form.querySelectorAll('.bulk-check')); }
      function sync(){
        var n = boxes().filter(function(b){ return b.checked; }).length;
        if (countEl) countEl.textContent = String(n);
        if (bar) bar.classList.toggle('show', n > 0);
        if (wrap) wrap.classList.toggle('has-sticky', n > 0);
      }
      form.addEventListener('change', function(e){
        if (e.target && e.target.classList && e.target.classList.contains('bulk-check')) sync();
      });
      var allBtn = document.getElementById('sel-all');
      var clearBtn = document.getElementById('sel-clear');
      if (allBtn) allBtn.addEventListener('click', function(){
        boxes().forEach(function(b){ b.checked = true; });
        sync();
      });
      if (clearBtn) clearBtn.addEventListener('click', function(){
        boxes().forEach(function(b){ b.checked = false; });
        sync();
      });
      // Force hidden in_booth marker so /bulk-booth knows which way to move.
      var boothMarker = document.createElement('input');
      boothMarker.type = 'hidden';
      boothMarker.name = 'in_booth';
      boothMarker.value = '1';
      boothMarker.id = 'booth-marker';
      form.appendChild(boothMarker);
      form.addEventListener('submit', function(e){
        var submitter = e.submitter;
        var n = boxes().filter(function(b){ return b.checked; }).length;
        if (!n) {
          e.preventDefault();
          alert('Select at least one item first.');
          return;
        }
        var isMarkSold = submitter && submitter.id === 'mark-sold-btn';
        var isBooth = submitter && (submitter.id === 'booth-in-btn' || submitter.id === 'booth-out-btn');
        if (isBooth) {
          boothMarker.value = submitter.id === 'booth-in-btn' ? '1' : '0';
          if (!confirm((boothMarker.value === '1' ? 'Move ' : 'Take ') + n + ' item(s) ' + (boothMarker.value === '1' ? 'into the booth?' : 'out of the booth?'))) { e.preventDefault(); return; }
          submitter.disabled = true;
          submitter.textContent = 'Moving…';
          return;
        }
        if (isMarkSold) {
          if (!confirm('Mark ' + n + ' item(s) sold? They will leave the public site.')) { e.preventDefault(); return; }
          submitter.disabled = true;
          submitter.textContent = 'Marking…';
          return;
        }
        var btn = document.getElementById('print-labels-btn');
        if (btn) {
          btn.disabled = true;
          btn.textContent = 'Preparing…';
          setTimeout(function(){ btn.disabled = false; btn.textContent = '🖨 Print labels'; }, 2500);
        }
      });
      sync();
    })();
    (function(){
      var key='booth-stock-filters';
      var filter=document.getElementById('stock-filter');
      function save(){
        var p=new URLSearchParams(new FormData(filter));
        var str=p.toString();
        sessionStorage.setItem(key, str ? ('?'+str) : '');
      }
      if(filter){
        filter.addEventListener('change', save);
        filter.addEventListener('submit', save);
        var q=filter.querySelector('input[name="q"]');
        if(q) q.addEventListener('input', function(){ clearTimeout(q._t); q._t=setTimeout(save, 400); });
      }
      if(window.location.search) sessionStorage.setItem(key, window.location.search);
    })();
    </script>
  `
  return layout({ title: 'Stock', body, admin: true, activeNav: 'stock', flash: opts.flash })
}

export function itemFormPage(opts: {
  mode: 'new' | 'edit'
  item?: Item | null
  sellers: string[]
  types: string[]
  pinnedTypes?: string[]
  nextSku: number
  settings?: BoothSettings
  flash?: any
  error?: string
  backHref?: string
}): string {
  const it = opts.item
  const pinnedTypes = opts.pinnedTypes || []
  const backHref = opts.backHref || '/admin/stock'
  const isEdit = opts.mode === 'edit'
  const action = isEdit ? `/admin/item/${it!.id}` : '/admin/new'
  const img = it ? imagePublicUrl(it.image_key) : null
  const sellers = Array.from(new Set((opts.sellers || []).map((s) => String(s || '').trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }))
  const types = Array.from(new Set(opts.types || [])).sort()
  const stars = it?.condition_stars ?? 5
  const priceVal = it ? (it.price_cents / 100).toFixed(2) : ''
  const costVal = it?.cost_cents != null ? (it.cost_cents / 100).toFixed(2) : ''

  // Existing photos MUST sit outside the main form — nested <form> tags break
  // HTML parsing and orphan the Save button so "Save changes" appears to do nothing.
  const existingPhotos =
    isEdit && it?.images?.length
      ? `<div class="field">
          <label>Current photos (${it.images.length})</label>
          <div class="photo-grid">
            ${it.images
              .map((im, idx) => {
                const u = imagePublicUrl(im.image_key)
                return `<div class="ph-card">
                  ${u ? `<img src="${esc(u)}" alt="" />` : ''}
                  ${idx === 0 ? `<span class="ph-cover">Cover</span>` : ''}
                  <form method="post" action="/admin/item/${it.id}/photo/${im.id}/delete" onsubmit="return confirm('Remove this photo?')" style="position:absolute;top:6px;right:6px;margin:0">
                    <button class="ph-del" type="submit" aria-label="Delete photo ${idx + 1}">✕</button>
                  </form>
                </div>`
              })
              .join('')}
          </div>
        </div>`
      : ''

  const body = `
    ${isEdit ? `<a href="${esc(backHref)}" class="chip" style="margin-bottom:12px;display:inline-flex">← Back to stock</a>` : ''}
    <h1 class="h1">${isEdit ? 'Edit item' : 'Add item'}</h1>
    <p class="sub">${isEdit ? 'Update details or photo.' : 'Photo first, then the basics. Under 30 seconds.'}</p>
    ${opts.error ? `<div class="alert alert-err">${esc(opts.error)}</div>` : ''}
    ${existingPhotos}
    <form method="post" action="${action}" enctype="multipart/form-data" id="item-form">
      <div class="field">
        <label>Add photos <span id="photo-count" style="font-weight:500;color:var(--muted)"></span></label>
        <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap;align-items:center">
          <button type="button" id="cam-start" class="btn btn-primary btn-lg" style="flex:1;min-width:200px">📸 Take photo</button>
          <button type="button" id="gallery-btn" class="btn btn-secondary" style="flex:0;min-width:120px">📁 Gallery</button>
        </div>
        <div id="photo-status" class="alert alert-info" style="margin-top:8px;display:block">📷 Tap “Take photo” — one tap per photo · up to 5</div>
        <div id="photo-pending" class="photo-grid" style="display:none;margin-top:10px"></div>
        <input type="file" name="photos" accept="image/*" id="photo-input" multiple style="display:none" />
      </div>

      <div class="field">
        <label for="name">Name *</label>
        <input class="input" id="name" name="name" required maxlength="200" value="${esc(it?.name || '')}" placeholder="Alvin & the Chipmunks plush" autocomplete="off" />
      </div>

      <div class="field">
        <label for="price">Price *</label>
        <input class="input" id="price" name="price" required inputmode="decimal" placeholder="12.50" value="${esc(priceVal)}" />
      </div>

      <div class="field">
        <label>Condition</label>
        <div class="star-pick">
          ${[1, 2, 3, 4, 5]
            .map(
              (n) => `<label><input type="radio" name="condition_stars" value="${n}" ${stars === n ? 'checked' : ''}/><span>${'★'.repeat(n)}</span></label>`,
            )
            .join('')}
        </div>
      </div>

      <div class="field">
        <label>Seller / Consignor</label>
        <div class="chip-pick" id="seller-chips" style="margin-bottom:8px">
          ${sellers
            .map(
              (s) =>
                `<label class="seller-chip"><input type="radio" name="seller_chip" value="${esc(s)}" ${it?.seller === s ? 'checked' : ''} onchange="document.getElementById('seller').value=this.value"/><span>${esc(s)}</span></label>`,
            )
            .join('')}
          <label class="seller-chip"><input type="radio" name="seller_chip" value="" ${!it?.seller ? 'checked' : ''} onchange="document.getElementById('seller').value=''"/><span>None</span></label>
        </div>
        <input class="input" id="seller" name="seller" list="seller-list" value="${esc(it?.seller || '')}" placeholder="Select a chip or type a new seller name" />
        <datalist id="seller-list">${sellers.map((s) => `<option value="${esc(s)}"></option>`).join('')}</datalist>
        <p class="hint" style="margin-top:6px">Add or remove frequent sellers under More → Settings. Typing a new name here also saves it on this item.</p>
        <script>
        (function(){
          var inp = document.getElementById('seller');
          if (!inp) return;
          function sync(){
            var v = (inp.value || '').trim();
            document.querySelectorAll('input[name="seller_chip"]').forEach(function(r){
              r.checked = r.value === v;
            });
          }
          inp.addEventListener('input', sync);
          inp.addEventListener('change', sync);
        })();
        </script>
      </div>

      <div class="field">
        <label>Type</label>
        <div class="chip-pick" id="type-chips">
          ${types
            .map(
              (t) =>
                `<label class="type-chip" data-type="${esc(t)}" data-pinned="${pinnedTypes.includes(t) ? '1' : '0'}"><input type="radio" name="item_type_chip" value="${esc(t)}" ${it?.item_type === t ? 'checked' : ''} onchange="document.getElementById('item_type').value=this.value"/><span>${esc(t)}</span></label>`,
            )
            .join('')}
        </div>
        <p class="type-hint">Tap a type to select it · press &amp; hold a chip to manage · Shift+Enter on a focused chip</p>
        <input class="input" style="margin-top:8px" id="item_type" name="item_type" list="type-list" value="${esc(it?.item_type || '')}" placeholder="Or type a custom type" />
        <datalist id="type-list">${types.map((t) => `<option value="${esc(t)}"></option>`).join('')}</datalist>
      </div>

      ${
        ((opts.settings || boothSettingsStore.getStore() || DEFAULT_BOOTH_SETTINGS).boothCodes || []).length > 1
          ? `<div class="field">
              <label>Location</label>
              <div class="chip-pick" style="margin-top:6px">
                <label>
                  <input type="radio" name="booth_loc" value="warehouse" ${!it?.in_booth ? 'checked' : ''} />
                  <span>📦 Warehouse</span>
                </label>
                ${(opts.settings || boothSettingsStore.getStore() || DEFAULT_BOOTH_SETTINGS).boothCodes
                  .map(
                    (code, idx) => {
                      const isChecked = !!it?.in_booth && (it.booth_code === code || (!it.booth_code && idx === 0))
                      return `
                  <label>
                    <input type="radio" name="booth_loc" value="${esc(code)}" ${isChecked ? 'checked' : ''} />
                    <span>🏪 Booth ${esc(code)}</span>
                  </label>
                `
                    },
                  )
                  .join('')}
              </div>
            </div>`
          : `<div class="field">
              <div class="toggle-row">
                <div>
                  <strong>In the booth?</strong>
                  <div class="hint" style="margin:0">Show “In booth” badge on the public site</div>
                </div>
                <input type="checkbox" name="in_booth" value="1" ${it ? (it.in_booth ? 'checked' : '') : ''} />
              </div>
              ${
                ((opts.settings || boothSettingsStore.getStore() || DEFAULT_BOOTH_SETTINGS).boothCodes || []).length === 1
                  ? `<input type="hidden" name="booth_code" value="${esc((opts.settings || boothSettingsStore.getStore() || DEFAULT_BOOTH_SETTINGS).boothCodes[0])}" />`
                  : ''
              }
            </div>`
      }

      <div class="field">
        <label for="year">Year <span style="font-weight:500;color:var(--muted)">(optional)</span></label>
        <input class="input" id="year" name="year" value="${esc(it?.year || '')}" placeholder="1995 or —" />
      </div>

      <div class="field">
        <label for="sku">SKU</label>
        <input class="input" id="sku" name="sku" inputmode="numeric" value="${esc(String(it?.sku ?? opts.nextSku))}" />
        <p class="hint">${isEdit ? 'Keep existing SKU unless correcting.' : `Next free SKU suggested: ${opts.nextSku}`}</p>
      </div>

      <div class="field">
        <label for="description">Description <span style="font-weight:500;color:var(--muted)">(optional)</span></label>
        <textarea class="textarea" id="description" name="description" placeholder="Notes shoppers can see">${esc(it?.description || '')}</textarea>
      </div>

      <details class="details-box field">
        <summary>Cost & internal notes</summary>
        <div style="padding:8px 0 4px">
          <label for="cost">What you paid</label>
          <input class="input" id="cost" name="cost_cents" inputmode="decimal" value="${esc(costVal)}" placeholder="0.00" />
          <label for="notes" style="margin-top:12px;display:block">Internal notes (not public)</label>
          <textarea class="textarea" id="notes" name="notes">${esc(it?.notes || '')}</textarea>
        </div>
      </details>

      ${
        isEdit
          ? `<div class="btnrow">
              <button class="btn btn-primary btn-lg btn-block" type="submit">Save changes</button>
            </div>`
          : `<input type="hidden" name="intent" id="intent-field" value="done" />
            <div class="btnrow">
              <button class="btn btn-primary btn-lg btn-block" type="submit" data-intent="next">Save & add next</button>
              <button class="btn btn-secondary btn-block" type="submit" data-intent="done">Save & done</button>
            </div>`
      }
    </form>
    ${
      isEdit
        ? `<form method="post" action="/admin/item/${it!.id}/sold" style="margin-top:16px" onsubmit="return confirm('Mark this item sold? It will leave the public site.')">
            <button class="btn btn-secondary btn-block" type="submit">Mark sold</button>
          </form>
          <form method="post" action="/admin/item/${it!.id}/delete" style="margin-top:8px" onsubmit="return confirm('Delete forever? This cannot be undone.')">
            <button class="btn btn-danger btn-block" type="submit">Delete item</button>
          </form>
          ${
            it!.status === 'sold'
              ? `<form method="post" action="/admin/item/${it!.id}/restock" style="margin-top:8px">
                  <button class="btn btn-ghost btn-block" type="submit">Undo sold (back in stock)</button>
                </form>`
              : ''
          }`
        : ''
    }
    <script>
      const input = document.getElementById('photo-input');
      const ph = document.getElementById('photo-status');
      const pending = document.getElementById('photo-pending');
      const countLabel = document.getElementById('photo-count');
      let compressedFiles = [];
      const MAX_PHOTOS = 5;

      function updateCount() {
        if (countLabel) countLabel.textContent = compressedFiles.length ? '(' + compressedFiles.length + ' of 5 added)' : '';
      }

      // Hidden camera-only input (capture=environment opens rear camera directly, single shot)
      let camInput = document.createElement('input');
      camInput.type = 'file';
      camInput.accept = 'image/*';
      camInput.capture = 'environment';
      camInput.style.display = 'none';
      document.body.appendChild(camInput);

      const camStart = document.getElementById('cam-start');
      const galleryBtn = document.getElementById('gallery-btn');

      function updateCamButton() {
        if (!camStart) return;
        const n = compressedFiles.length;
        if (n >= MAX_PHOTOS) {
          camStart.textContent = '✓ 5 photos taken (max)';
          camStart.disabled = true;
        } else if (n === 0) {
          camStart.textContent = '📸 Take photo';
          camStart.disabled = false;
        } else {
          camStart.textContent = '📸 Take photo ' + (n + 1) + ' of 5 (' + n + ' done)';
          camStart.disabled = false;
        }
      }

      function updatePlaceholder() {
        if (!ph) return;
        if (compressedFiles.length) {
          ph.className = 'alert alert-ok';
          ph.innerHTML = '✓ ' + compressedFiles.length + ' photo' + (compressedFiles.length === 1 ? '' : 's') + ' ready — tap “Take photo” for another, or save.';
        } else {
          ph.className = 'alert alert-info';
          ph.innerHTML = '📷 Tap “Take photo” — one tap per photo · up to 5';
        }
        updateCount();
      }

      async function compress(file) {
        try {
          const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => { URL.revokeObjectURL(i.src); res(i); }; i.onerror = rej; i.src = URL.createObjectURL(file); });
          let { width, height } = img;
          const max = 1200;
          if (width > height && width > max) { height = Math.round(height * max / width); width = max; }
          else if (height > max) { width = Math.round(width * max / height); height = max; }
          const c = document.createElement('canvas');
          c.width = width; c.height = height;
          c.getContext('2d').drawImage(img, 0, 0, width, height);
          const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.8));
          if (!blob) return file;
          return new File([blob], (file.name || 'photo').replace(/\.[^.]+$/, '.jpg'), { type: 'image/jpeg' });
        } catch(e) { console.warn('Photo compress failed, using original', e); return file; }
      }

      async function rotateFile(file) {
        try {
          const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => { URL.revokeObjectURL(i.src); res(i); }; i.onerror = rej; i.src = URL.createObjectURL(file); });
          const c = document.createElement('canvas');
          c.width = img.height;
          c.height = img.width;
          const ctx = c.getContext('2d');
          ctx.translate(c.width / 2, c.height / 2);
          ctx.rotate(90 * Math.PI / 180);
          ctx.drawImage(img, -img.width / 2, -img.height / 2);
          const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.8));
          if (!blob) return file;
          return new File([blob], (file.name || 'photo').replace(/\.[^.]+$/, '.jpg'), { type: 'image/jpeg' });
        } catch(e) { console.warn('Photo rotate failed', e); return file; }
      }

      function syncInput() {
        const dt = new DataTransfer();
        compressedFiles.forEach(f => dt.items.add(f));
        input.files = dt.files;
        if (pending) {
          if (!compressedFiles.length) { pending.style.display = 'none'; pending.innerHTML = ''; }
          else {
            pending.style.display = 'grid';
            pending.innerHTML = compressedFiles.map((f, i) => {
              const url = URL.createObjectURL(f);
              const coverTag = i === 0 ? '<span class="ph-cover">Cover</span>' : '';
              return '<div class="ph-card"><img src="'+url+'" alt="" />'+coverTag+'<button type="button" class="ph-rot" data-i="'+i+'" aria-label="Rotate photo '+(i+1)+'">🔄</button><button type="button" class="ph-crop" data-i="'+i+'" aria-label="Crop photo '+(i+1)+'">✂️</button><button type="button" class="ph-del" data-i="'+i+'" aria-label="Delete photo '+(i+1)+'">✕</button></div>';
            }).join('');
            pending.querySelectorAll('.ph-del').forEach(btn => btn.addEventListener('click', () => {
              compressedFiles.splice(Number(btn.getAttribute('data-i')), 1);
              syncInput();
              updateCamButton();
              updatePlaceholder();
            }));
            pending.querySelectorAll('.ph-rot').forEach(btn => btn.addEventListener('click', async () => {
              const idx = Number(btn.getAttribute('data-i'));
              btn.disabled = true;
              compressedFiles[idx] = await rotateFile(compressedFiles[idx]);
              syncInput();
            }));
            pending.querySelectorAll('.ph-crop').forEach(btn => btn.addEventListener('click', () => {
              const idx = Number(btn.getAttribute('data-i'));
              openCropModal(compressedFiles[idx], (newFile) => {
                compressedFiles[idx] = newFile;
                syncInput();
              });
            }));
          }
        }
        updateCount();
      }

      let cropperInstance = null;

      function openCropModal(file, onSave, onRetake) {
        const url = URL.createObjectURL(file);
        const modal = document.createElement('div');
        modal.className = 'crop-modal-backdrop';
        modal.innerHTML = '' +
          '<div class="crop-container">' +
            '<img id="crop-target" src="' + url + '" alt="Crop image" />' +
          '</div>' +
          '<div class="crop-toolbar">' +
            '<div class="crop-ratios">' +
              '<button type="button" class="crop-ratio active" data-ratio="NaN">Freeform</button>' +
              '<button type="button" class="crop-ratio" data-ratio="1">1:1 Square</button>' +
              '<button type="button" class="crop-ratio" data-ratio="1.3333333333">4:3</button>' +
              '<button type="button" class="crop-ratio" data-ratio="0.75">3:4</button>' +
            '</div>' +
            '<div class="crop-actions">' +
              (onRetake ? '<button type="button" class="btn btn-secondary" id="crop-retake">🔄 Retake</button>' : '<button type="button" class="btn btn-secondary" id="crop-cancel">Cancel</button>') +
              '<button type="button" class="btn btn-primary" id="crop-save">✅ Save Crop</button>' +
            '</div>' +
          '</div>';
        document.body.appendChild(modal);

        const imgEl = modal.querySelector('#crop-target');
        cropperInstance = new Cropper(imgEl, {
          viewMode: 1,
          autoCropArea: 0.9,
          responsive: true,
          restore: false,
        });

        modal.querySelectorAll('.crop-ratio').forEach(btn => {
          btn.addEventListener('click', () => {
            modal.querySelectorAll('.crop-ratio').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            const ratio = parseFloat(btn.getAttribute('data-ratio'));
            cropperInstance.setAspectRatio(isNaN(ratio) ? NaN : ratio);
          });
        });

        const close = () => {
          if (cropperInstance) { cropperInstance.destroy(); cropperInstance = null; }
          URL.revokeObjectURL(url);
          modal.remove();
        };

        if (onRetake) {
          modal.querySelector('#crop-retake')?.addEventListener('click', () => {
            close();
            onRetake();
          });
        } else {
          modal.querySelector('#crop-cancel')?.addEventListener('click', close);
        }

        modal.querySelector('#crop-save')?.addEventListener('click', async () => {
          const canvas = cropperInstance.getCroppedCanvas({
            maxWidth: 1200,
            maxHeight: 1200,
            imageSmoothingEnabled: true,
            imageSmoothingQuality: 'high',
          });
          const blob = await new Promise(r => canvas.toBlob(r, 'image/jpeg', 0.8));
          close();
          if (blob) {
            const croppedFile = new File([blob], (file.name || 'photo').replace(/\.[^.]+$/, '.jpg'), { type: 'image/jpeg' });
            onSave(croppedFile);
          }
        });
      }

      async function handleFiles(list, isCameraSnap = false) {
        if (!list || !list.length) { updatePlaceholder(); return; }
        const room = MAX_PHOTOS - compressedFiles.length;
        const toAdd = list.slice(0, room);

        if (isCameraSnap && toAdd.length === 1) {
          const rawFile = toAdd[0];
          openCropModal(rawFile, async (croppedFile) => {
            const compressed = await compress(croppedFile);
            compressedFiles.push(compressed);
            syncInput();
            updateCamButton();
            updatePlaceholder();
          }, () => {
            camInput.click();
          });
          return;
        }

        const compressed = await Promise.all(toAdd.map(compress));
        for (const f of compressed) compressedFiles.push(f);
        syncInput();
        updateCamButton();
        updatePlaceholder();
      }

      camStart?.addEventListener('click', () => {
        if (compressedFiles.length >= MAX_PHOTOS) { alert('Max 5 photos. Remove one to add more.'); return; }
        camInput.click();
      });

      camInput.addEventListener('change', () => {
        const list = Array.from(camInput.files || []);
        camInput.value = '';
        handleFiles(list, true);
      });

      galleryBtn?.addEventListener('click', () => {
        if (input.capture) input.removeAttribute('capture');
        input.click();
      });

      input?.addEventListener('change', async () => {
        const list = Array.from(input.files || []);
        input.value = '';
        if (!list.length) return;
        await handleFiles(list);
      });

      // Long-press a Type chip → sheet with Edit / Clear / Cancel.
      // Never maps Cancel to destructive clear. Keeps the Add/Edit form data (no full reload).
      (function() {
        const wrap = document.getElementById('type-chips');
        if (!wrap) return;
        const typeField = document.getElementById('item_type');
        const field = wrap.closest('.field');

        function showTypeFlash(msg, kind) {
          if (!field) { alert(msg); return; }
          let el = field.querySelector('.type-flash');
          if (!el) {
            el = document.createElement('div');
            el.className = 'type-flash';
            field.insertBefore(el, wrap);
          }
          el.className = 'type-flash ' + (kind || 'ok');
          el.textContent = msg;
        }

        function closeSheet() {
          const existing = document.getElementById('type-manage');
          if (existing) existing.remove();
        }

        function applyChipRename(oldType, newType) {
          document.querySelectorAll('.type-chip').forEach((chip) => {
            if ((chip.getAttribute('data-type') || '') !== oldType) return;
            chip.setAttribute('data-type', newType);
            // Keep pin state on the same chip element after rename.
            const input = chip.querySelector('input');
            const span = chip.querySelector('span');
            if (input) input.value = newType;
            if (span) span.textContent = newType;
          });
          if (typeField && typeField.value === oldType) typeField.value = newType;
          const list = document.getElementById('type-list');
          if (list) {
            list.querySelectorAll('option').forEach((opt) => {
              if (opt.value === oldType) opt.value = newType;
            });
          }
        }

        function applyChipClear(type) {
          document.querySelectorAll('.type-chip').forEach((chip) => {
            if ((chip.getAttribute('data-type') || '') === type) chip.remove();
          });
          if (typeField && typeField.value === type) typeField.value = '';
          const list = document.getElementById('type-list');
          if (list) {
            list.querySelectorAll('option').forEach((opt) => {
              if (opt.value === type) opt.remove();
            });
          }
        }

        function postType(url, body) {
          return fetch(url, {
            method: 'POST',
            headers: {'Content-Type': 'application/x-www-form-urlencoded'},
            body: body + '&ajax=1'
          }).then(async (res) => {
            let data = null;
            try { data = await res.json(); } catch (e) { data = null; }
            if (!res.ok || !data || !data.ok) {
              const err = (data && data.error) || ('HTTP ' + res.status);
              throw new Error(err);
            }
            return data;
          });
        }

        function openSheet(type, pinned) {
          closeSheet();
          const backdrop = document.createElement('div');
          backdrop.id = 'type-manage';
          backdrop.className = 'type-manage-backdrop';
          backdrop.innerHTML =
            '<div class="type-manage-sheet" role="dialog" aria-modal="true" aria-labelledby="tm-title">' +
              '<h2 id="tm-title">Type: ' + type.replace(/</g,'&lt;') + (pinned ? ' <span class="pin-badge">📌</span>' : '') + '</h2>' +
              '<p class="hint">Items, photos, and prices stay. This only changes the Type label.</p>' +
              '<div class="actions">' +
                '<button type="button" class="btn btn-ghost" id="tm-pin">' + (pinned ? '📌 Unpin (hide when empty)' : '📌 Pin as permanent') + '</button>' +
                '<button type="button" class="btn btn-primary" id="tm-edit">✏️ Edit / rename</button>' +
                '<button type="button" class="btn btn-danger" id="tm-clear">🗑 Clear type label</button>' +
                '<button type="button" class="btn btn-ghost" id="tm-cancel">Cancel</button>' +
              '</div>' +
              '<div class="type-manage-rename" id="tm-rename">' +
                '<label for="tm-new" style="display:block;font-weight:700;margin-bottom:6px">Corrected name</label>' +
                '<input class="input" id="tm-new" value="' + type.replace(/"/g,'&quot;') + '" />' +
                '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:10px">' +
                  '<button type="button" class="btn btn-ghost" id="tm-rename-cancel">Back</button>' +
                  '<button type="button" class="btn btn-primary" id="tm-rename-save">Save rename</button>' +
                '</div>' +
              '</div>' +
            '</div>';
          document.body.appendChild(backdrop);
          backdrop.addEventListener('click', (e) => { if (e.target === backdrop) closeSheet(); });
          backdrop.querySelector('#tm-cancel').addEventListener('click', closeSheet);
          backdrop.querySelector('#tm-pin').addEventListener('click', () => {
            const pinBtn = backdrop.querySelector('#tm-pin');
            pinBtn.disabled = true;
            const url = pinned ? '/admin/types/unpin' : '/admin/types/pin';
            const nextPinned = !pinned;
            pinBtn.textContent = pinned ? 'Unpinning…' : 'Pinning…';
            postType(url, 'type=' + encodeURIComponent(type))
              .then(() => {
                document.querySelectorAll('.type-chip').forEach((chip) => {
                  if ((chip.getAttribute('data-type') || '') === type) chip.setAttribute('data-pinned', nextPinned ? '1' : '0');
                });
                closeSheet();
                showTypeFlash((nextPinned ? 'Pinned. ' : 'Unpinned. ') + 'It will ' + (nextPinned ? 'stay as a chip even at 0 items' : 'only show while items use it') + '.', 'ok');
              })
              .catch((err) => {
                pinBtn.disabled = false; pinBtn.textContent = pinned ? '📌 Unpin (hide when empty)' : '📌 Pin as permanent';
                alert('Could not ' + (pinned ? 'unpin' : 'pin') + ' Type: ' + (err && err.message ? err.message : 'network error'));
              });
          });
          document.addEventListener('keydown', function onEsc(e) {
            if (e.key === 'Escape') { closeSheet(); document.removeEventListener('keydown', onEsc); }
          });
          const firstBtn = backdrop.querySelector('#tm-pin');
          if (firstBtn) firstBtn.focus();
          backdrop.querySelector('#tm-edit').addEventListener('click', () => {
            backdrop.querySelector('#tm-rename').classList.add('open');
            const input = backdrop.querySelector('#tm-new');
            input.focus(); input.select();
          });
          backdrop.querySelector('#tm-rename-cancel').addEventListener('click', () => {
            backdrop.querySelector('#tm-rename').classList.remove('open');
          });
          backdrop.querySelector('#tm-rename-save').addEventListener('click', () => {
            const newType = String(backdrop.querySelector('#tm-new').value || '').trim();
            if (!newType) { alert('Enter a Type name.'); return; }
            if (newType === type) { closeSheet(); return; }
            const btn = backdrop.querySelector('#tm-rename-save');
            btn.disabled = true; btn.textContent = 'Saving…';
            postType('/admin/types/rename', 'old_type=' + encodeURIComponent(type) + '&new_type=' + encodeURIComponent(newType))
              .then((data) => {
                applyChipRename(type, newType);
                closeSheet();
                showTypeFlash('Renamed on ' + data.n + ' item(s). Form kept open.', 'ok');
              })
              .catch((err) => {
                btn.disabled = false; btn.textContent = 'Save rename';
                alert('Could not rename Type: ' + (err && err.message ? err.message : 'network error'));
              });
          });
          backdrop.querySelector('#tm-clear').addEventListener('click', () => {
            if (!confirm('Clear “' + type + '” from all items?\\n\\nThis does NOT delete the items. It only removes their Type label.')) return;
            const btn = backdrop.querySelector('#tm-clear');
            btn.disabled = true; btn.textContent = 'Clearing…';
            postType('/admin/types/delete', 'type=' + encodeURIComponent(type))
              .then((data) => {
                applyChipClear(type);
                closeSheet();
                showTypeFlash('Cleared from ' + data.n + ' item(s). Items were not deleted.', 'ok');
              })
              .catch((err) => {
                btn.disabled = false; btn.textContent = '🗑 Clear type label';
                alert('Could not clear Type: ' + (err && err.message ? err.message : 'network error'));
              });
          });
        }

        // Long-press / right-click a Type chip to rename or clear (no pencil button).
        document.querySelectorAll('.type-chip').forEach((chip) => {
          let timer = null;
          let longPressed = false;
          const type = chip.getAttribute('data-type') || '';
          const cancel = () => { if (timer) { clearTimeout(timer); timer = null; } };
          const startHold = () => {
            longPressed = false;
            cancel();
            timer = setTimeout(() => {
              longPressed = true;
              openSheet(type, chip.getAttribute('data-pinned') === '1');
            }, 650);
          };
          chip.addEventListener('pointerdown', (event) => {
            if (event.pointerType === 'mouse' && event.button !== 0) return;
            startHold();
            try { chip.setPointerCapture(event.pointerId); } catch (e) {}
          });
          // Do NOT cancel on pointerleave — iOS fingers drift slightly and kill the hold.
          ['pointerup', 'pointercancel'].forEach((eventName) => chip.addEventListener(eventName, cancel));
          chip.addEventListener('contextmenu', (event) => {
            event.preventDefault();
            cancel();
            longPressed = true;
            openSheet(type, chip.getAttribute('data-pinned') === '1');
          });
          chip.addEventListener('click', (event) => {
            if (longPressed) { event.preventDefault(); event.stopPropagation(); longPressed = false; }
          }, true);
          const radio = chip.querySelector('input');
          if (radio) {
            radio.addEventListener('keydown', (event) => {
              if (event.key === 'Enter' && event.shiftKey) {
                event.preventDefault();
                openSheet(type, chip.getAttribute('data-pinned') === '1');
              }
            });
          }
          chip.title = 'Tap to select · press & hold to manage';
          chip.setAttribute('aria-label', type + ' (press and hold, or Shift+Enter when focused, to manage)');
        });
      })();

      const form = document.getElementById('item-form');
      let submitting = false;

      function priceError(msg) {
        const priceField = document.getElementById('price');
        const existing = document.getElementById('price-err');
        if (existing) existing.remove();
        if (!msg || !priceField) return;
        const p = document.createElement('p');
        p.id = 'price-err';
        p.style.cssText = 'color:#b91c1c;font-size:.82rem;font-weight:600;margin-top:6px';
        p.textContent = msg;
        const wrap = priceField.closest('.field');
        if (wrap) wrap.appendChild(p);
      }

      // Set hidden intent field from the clicked button BEFORE disabling it
      // (disabled buttons don't submit their name/value)
      form.querySelectorAll('button[type="submit"][data-intent]').forEach((b) => {
        b.addEventListener('click', () => {
          const f = document.getElementById('intent-field');
          if (f) f.value = b.getAttribute('data-intent') || 'done';
        });
      });
      form?.addEventListener('submit', (e) => {
        // Client-side guard so a bad price NEVER submits (which would wipe the
        // photos the admin just took via a server 400 re-render).
        const priceField = document.getElementById('price');
        const pv = parseFloat(String((priceField && priceField.value) || '').replace(/[^0-9.]/g, ''));
        if (!isFinite(pv) || pv <= 0) {
          e.preventDefault();
          priceError('Please add a price — like 12.50');
          return false;
        }
        priceError('');
        if (submitting) { e.preventDefault(); return false; }
        submitting = true;
        form.querySelectorAll('button[type="submit"]').forEach((b) => {
          b.disabled = true;
          if (b === e.submitter) b.textContent = 'Saving…';
        });
      });

      updateCamButton();

      updateCount();
    </script>
  `
  return layout({
    title: isEdit ? 'Edit item' : 'Add item',
    body,
    admin: true,
    activeNav: isEdit ? 'stock' : 'add',
    flash: opts.flash,
    cropper: true,
  })
}

export function adminItemDetail(item: Item, flash?: any): string {
  // redirect style — we use form page for edit; this is quick actions view
  return itemFormPage({
    mode: 'edit',
    item,
    sellers: [],
    types: [],
    nextSku: item.sku ?? 0,
    flash,
  })
}

export interface SoldStats {
  items: any[]
  gross: number
  net: number
  count: number
  bySeller: Record<string, { count: number; gross: number }>
}

export interface SoldPageOpts {
  monthStats: SoldStats
  totalStats: SoldStats
  months: string[]
  month: string
  commissionPercent: number
  flash?: any
}

export function soldPage(statsOrOpts: SoldStats | SoldPageOpts, flash?: any): string {
  let monthStats: SoldStats
  let totalStats: SoldStats
  let months: string[] = []
  let month = ''
  let pct = config.commissionPercent
  let actualFlash = flash

  if ('monthStats' in statsOrOpts) {
    monthStats = statsOrOpts.monthStats
    totalStats = statsOrOpts.totalStats
    months = statsOrOpts.months || []
    month = statsOrOpts.month || ''
    pct = statsOrOpts.commissionPercent ?? config.commissionPercent
    actualFlash = statsOrOpts.flash ?? flash
  } else {
    monthStats = statsOrOpts
    totalStats = statsOrOpts
  }

  const periodLabel = monthLabel(month)
  const isAllTime = !month

  const sellerEntries = Object.entries(monthStats.bySeller || {})
  const sellerRows = sellerEntries.length
    ? sellerEntries
        .map(([s, v]) => {
          const gross = v.gross
          const comm = Math.round((gross * pct) / 100)
          const net = gross - comm
          return `<a class="tile" href="/admin/payouts?month=${encodeURIComponent(month)}&seller=${encodeURIComponent(s)}" style="min-height:auto;padding:12px 14px;color:inherit;text-decoration:none">
            <div style="display:flex;justify-content:space-between;align-items:center">
              <div class="label" style="font-size:1.05rem;font-weight:700">${esc(s)}</div>
              <span class="badge" style="background:#0f766e;color:#fff">${pct}% fee</span>
            </div>
            <div style="display:flex;justify-content:space-between;align-items:baseline;flex-wrap:wrap;gap:4px;margin-top:4px">
              <span style="font-size:.85rem;color:var(--muted)">${v.count} sold · gross ${formatMoney(gross)}</span>
              <strong style="color:var(--brand)">Payout ${formatMoney(net)} ➔</strong>
            </div>
            <div style="font-size:.75rem;color:var(--brand);margin-top:2px">Tap to view payout slip &amp; mark paid</div>
          </a>`
        })
        .join('')
    : '<div class="empty">No sales for this period</div>'

  const body = `
    <h1 class="h1">Sold</h1>
    <p class="sub">${esc((boothSettingsStore.getStore() || DEFAULT_BOOTH_SETTINGS).siteName)} · ${pct}% booth commission</p>

    ${
      months.length
        ? `<form method="get" action="/admin/sold" style="margin-bottom:14px">
            <select class="select" name="month" onchange="this.form.submit()" style="font-weight:600">
              <option value="" ${isAllTime ? 'selected' : ''}>📊 All-Time (Total)</option>
              ${months
                .map(
                  (m) =>
                    `<option value="${esc(m)}" ${m === month ? 'selected' : ''}>📅 ${esc(monthLabel(m))}</option>`,
                )
                .join('')}
            </select>
          </form>`
        : ''
    }

    <!-- Monthly Payout / Selected Period Layout -->
    <div style="background:var(--card-bg, #fff);border:1px solid var(--border);border-radius:12px;padding:14px;margin-bottom:16px">
      <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:10px;flex-wrap:wrap;gap:4px">
        <h2 style="font-size:1.05rem;font-weight:700;margin:0">
          ${isAllTime ? '📊 All-Time Sales' : `📅 ${esc(periodLabel)} Payout`}
        </h2>
        <span style="font-size:.8rem;color:var(--muted)">Net payout = ${100 - pct}%</span>
      </div>
      <div class="stat-row">
        <div class="stat"><div class="k">Items</div><div class="v">${monthStats.count}</div></div>
        <div class="stat"><div class="k">Gross</div><div class="v">${formatMoney(monthStats.gross)}</div></div>
        <div class="stat"><div class="k">Net</div><div class="v" style="color:var(--brand, #0f766e);font-weight:700">${formatMoney(monthStats.net)}</div></div>
        <div class="stat"><div class="k">Avg sale</div><div class="v">${monthStats.count ? formatMoney(Math.round(monthStats.gross / monthStats.count)) : '$0.00'}</div></div>
      </div>

      <h3 style="font-size:.85rem;color:var(--muted);text-transform:uppercase;letter-spacing:.05em;margin:12px 0 6px 0">By Seller (${esc(periodLabel)})</h3>
      <div class="list">
        ${sellerRows}
      </div>
    </div>

    <!-- Total (All-Time) Summary Card (Shown when a specific month is selected) -->
    ${
      !isAllTime
        ? `<div style="background:var(--bg-subtle, #f8fafc);border:1px dashed var(--border);border-radius:10px;padding:12px 14px;margin-bottom:16px">
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
              <div>
                <div style="font-size:.75rem;color:var(--muted);font-weight:700;letter-spacing:.05em">ALL-TIME GRAND TOTAL</div>
                <div style="font-size:1rem;font-weight:700">${totalStats.count} items · ${formatMoney(totalStats.gross)} gross</div>
              </div>
              <div style="text-align:right">
                <div style="font-size:.75rem;color:var(--muted);font-weight:700;letter-spacing:.05em">NET TOTAL</div>
                <div style="font-size:1rem;font-weight:700;color:var(--brand, #0f766e)">${formatMoney(totalStats.net)}</div>
              </div>
            </div>
          </div>`
        : ''
    }

    <h2 style="font-size:1rem;margin:12px 0 8px 0">${isAllTime ? 'All Sales Log' : `Sales Log · ${esc(periodLabel)}`}</h2>
    ${itemList(monthStats.items, true)}

    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:16px">
      <a class="btn btn-secondary" href="/admin/payouts/download?month=${encodeURIComponent(month)}">⬇️ Payout CSV</a>
      <a class="btn btn-secondary" href="/admin/export.csv">⬇️ All Items CSV</a>
    </div>
  `
  return layout({
    title: `Sold${month ? ` · ${monthLabel(month)}` : ''}`,
    body,
    admin: true,
    activeNav: 'sold',
    flash: actualFlash,
  })
}

export function morePage(opts?: {
  flash?: any
  pushConfigured?: boolean
  pushCount?: number
  gaWatermark?: string | null
}): string {
  const flash = opts && 'type' in (opts as any) ? opts : opts?.flash
  const pushConfigured = !!(opts && 'pushConfigured' in opts ? opts.pushConfigured : false)
  const pushCount = opts?.pushCount ?? 0
  const gaWatermark = opts?.gaWatermark || ''
  const pushHint = !pushConfigured
    ? 'Push is not configured on this host yet.'
    : pushCount
      ? `This phone can get sold alerts (${pushCount} device${pushCount === 1 ? '' : 's'} saved).`
      : 'Tap Enable sold alerts on this Android Chrome phone.'
  const body = `
    <h1 class="h1">More</h1>
    <div class="list">
      <a class="tile" href="/" style="min-height:auto"><div class="label">Public storefront</div><div class="hint">What shoppers see</div></a>
      <a class="tile" href="/admin/settings" style="min-height:auto;border:2px solid var(--brand);background:#f0fdfa"><div class="label" style="color:var(--brand);font-weight:800">⚙️ Booth settings</div><div class="hint" style="color:#0f766e">Logo, booth numbers, sellers, inquire phone</div></a>
      <a class="tile" href="/admin/pnl" style="min-height:auto"><div class="label">📊 Profit &amp; Loss / Taxes</div><div class="hint">Real pocket cash · IRS Schedule C tax shield</div></a>
      <a class="tile" href="/admin/payouts" style="min-height:auto"><div class="label">💰 Seller payouts</div><div class="hint">Per-seller commission &amp; net by month</div></a>
      <a class="tile" href="/admin/export.csv" style="min-height:auto"><div class="label">Export CSV</div><div class="hint">All items as spreadsheet</div></a>
      <a class="tile" href="/admin/backup.zip" style="min-height:auto"><div class="label">Download backup ZIP</div><div class="hint">Database + photos + schema — full manual backup</div></a>
      <a class="tile" href="/admin/qr" style="min-height:auto"><div class="label">Booth QR code</div><div class="hint">Link shoppers to the site</div></a>
      <div class="tile" style="min-height:auto">
        <div class="label">🔔 Sold alerts (Android Chrome)</div>
        <div class="hint" id="push-hint">${esc(pushHint)}</div>
        <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap">
          <button type="button" class="btn" id="push-enable">Enable sold alerts</button>
          <button type="button" class="btn btn-secondary" id="push-test">Send test</button>
          <button type="button" class="btn btn-secondary" id="sync-backlog-btn">Sync register backlog</button>
        </div>
        ${gaWatermark ? `<div class="hint" style="margin-top:8px">GoAntiquing sync watermark: ${esc(gaWatermark)}</div>` : ''}
      </div>
      <form method="post" action="/admin/logout"><button class="tile" style="width:100%;text-align:left;cursor:pointer;font:inherit" type="submit"><div class="label">Log out</div></button></form>
    </div>
    <p class="footer-note">Photos: shoot → optional Canva BG remove → upload here.<br/>Marking sold removes the item from the public site.</p>
    <script>
    (function(){
      var hint=document.getElementById('push-hint');
      var en=document.getElementById('push-enable');
      var test=document.getElementById('push-test');
      function say(t){ if(hint) hint.textContent=t; }
      function b64urlToUint8(s){
        s=s.replace(/-/g,'+').replace(/_/g,'/');
        var pad=s.length%4; if(pad) s+= '===='.slice(0,4-pad);
        var bin=atob(s); var out=new Uint8Array(bin.length);
        for(var i=0;i<bin.length;i++) out[i]=bin.charCodeAt(i);
        return out;
      }
      if(en) en.addEventListener('click', async function(){
        try{
          if(!('serviceWorker' in navigator) || !('PushManager' in window)){ say('This browser cannot do push.'); return; }
          say('Asking Chrome…');
          await navigator.serviceWorker.register('/sw.js');
          var perm=await Notification.requestPermission();
          if(perm!=='granted'){ say('Notifications blocked. Enable them in Chrome site settings.'); return; }
          var vk=await fetch('/admin/push/vapid-public',{credentials:'same-origin'});
          var vj=await vk.json();
          if(!vj.ok){ say('Push is not configured on the server.'); return; }
          var reg=await navigator.serviceWorker.ready;
          var sub=await reg.pushManager.subscribe({userVisibleOnly:true, applicationServerKey:b64urlToUint8(vj.publicKey)});
          var sj=sub.toJSON();
          var res=await fetch('/admin/push/subscribe',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(sj)});
          var rj=await res.json();
          say(rj.ok ? 'Sold alerts on. You can close Chrome.' : ('Save failed: '+(rj.error||res.status)));
        }catch(e){ say('Enable failed: '+(e && e.message ? e.message : e)); }
      });
      if(test) test.addEventListener('click', async function(){
        try{
          var res=await fetch('/admin/push/test',{method:'POST',credentials:'same-origin'});
          var rj=await res.json();
          say(rj.ok ? ('Test sent to '+(rj.notify && rj.notify.sent || 0)+' device(s).') : 'Test failed.');
        }catch(e){ say('Test failed.'); }
      });
      var backlog=document.getElementById('sync-backlog-btn');
      if(backlog) backlog.addEventListener('click', async function(){
        try{
          say('Checking GoAntiquing register for unsynced sales…');
          var res=await fetch('/admin/sync-backlog',{method:'POST',credentials:'same-origin'});
          var rj=await res.json();
          if(rj.ok){
            var n = rj.applied ? rj.applied.length : 0;
            say('Backlog sync complete! Marked ' + n + ' item(s) sold.');
          } else {
            say('Backlog sync failed: ' + (rj.error || res.status));
          }
        }catch(e){ say('Backlog sync failed.'); }
      });
    })();
    </script>
  `
  return layout({ title: 'More', body, admin: true, activeNav: 'more', flash: flash as any })
}

export interface PayoutsPageOpts {
  rows: PayoutRow[]
  totals: PayoutRow
  months: string[]
  month: string
  sellers: string[]
  seller: string
  commissionPercent: number
  summary?: PnlSummary
  slip?: ConsignorSlip | null
  todayDate: string
  flash?: any
}

export function payoutsPage(opts: PayoutsPageOpts): string {
  const { rows, totals, months, month, sellers, seller, slip, todayDate, commissionPercent } = opts
  const feePct = Number.isFinite(commissionPercent) ? commissionPercent : 10
  const periodLabel = monthLabel(month)
  const downloadUrl = `/admin/payouts/download?month=${encodeURIComponent(month)}${seller ? `&seller=${encodeURIComponent(seller)}` : ''}`

  const slipText = slip ? formatConsignorSlipText(slip) : ''

  const body = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:8px">
      <h1 class="h1" style="margin:0">Seller payouts</h1>
      <a class="btn btn-secondary" href="/admin/pnl?month=${encodeURIComponent(month)}" style="padding:6px 12px;font-size:.85rem">📊 View P&amp;L &amp; Taxes</a>
    </div>
    <p class="sub">Gross per seller · Store commission · Net payout &amp; settlement</p>

    <!-- Top Filter Form (Month & Person Dropdown) -->
    <form method="get" action="/admin/payouts">
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:14px">
        <select class="select" name="month" onchange="this.form.submit()">
          <option value="" ${!month ? 'selected' : ''}>All-time</option>
          ${months.map((m) => `<option value="${esc(m)}" ${m === month ? 'selected' : ''}>${esc(monthLabel(m))}</option>`).join('')}
        </select>
        <select class="select" name="seller" onchange="this.form.submit()">
          <option value="">👤 All sellers (Overview)</option>
          ${sellers.map((sn) => `<option value="${esc(sn)}" ${seller === sn ? 'selected' : ''}>Seller: ${esc(sn)}</option>`).join('')}
        </select>
      </div>
    </form>

    ${
      seller && slip
        ? `<!-- Consignor Payout Slip Card -->
          <div style="background:var(--card);border:1px solid var(--line);border-radius:var(--radius);padding:16px;margin-bottom:16px;box-shadow:var(--shadow)">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;flex-wrap:wrap;gap:8px">
              <div>
                <h2 style="font-size:1.2rem;font-weight:800;margin:0">Seller: ${esc(seller)}</h2>
                <span style="font-size:.82rem;color:var(--muted)">Period: ${esc(periodLabel)} · ${slip.itemCount} items sold</span>
              </div>
              <div style="display:flex;gap:6px">
                <a class="btn btn-secondary" href="/admin/payouts/slip.pdf?seller=${encodeURIComponent(seller)}&month=${encodeURIComponent(month)}" target="_blank" style="padding:6px 12px;font-size:.85rem">📄 Print Slip PDF</a>
                <button type="button" class="btn btn-secondary" onclick="copySlipText()" style="padding:6px 12px;font-size:.85rem">📋 Copy Text</button>
              </div>
            </div>

            <!-- Financial Summary Box -->
            <div class="stat-row" style="margin-bottom:14px">
              <div class="stat"><div class="k">Gross Sales</div><div class="v">${formatMoney(slip.grossCents)}</div></div>
              <div class="stat"><div class="k">Store Fee</div><div class="v">-${formatMoney(slip.mallFeeCents)}</div></div>
              <div class="stat"><div class="k">Net Payout</div><div class="v" style="font-weight:800;color:var(--brand)">${formatMoney(slip.netPayoutCents)}</div></div>
            </div>

            <!-- Owed / Paid Balance Tile -->
            <div style="background:${slip.unpaidCents > 0 ? '#fef2f2' : '#f0fdf4'};border:2px solid ${slip.unpaidCents > 0 ? '#b91c1c' : '#0f766e'};border-radius:10px;padding:12px 14px;margin-bottom:16px">
              <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
                <div>
                  <div style="font-size:.78rem;font-weight:700;color:${slip.unpaidCents > 0 ? '#991b1b' : '#115e59'};letter-spacing:.05em">
                    ${slip.unpaidCents > 0 ? '🔴 UNPAID BALANCE (CURRENTLY OWED)' : '🟢 ALL PAID IN FULL'}
                  </div>
                  <div style="font-size:1.3rem;font-weight:800;color:${slip.unpaidCents > 0 ? '#b91c1c' : '#0f766e'};margin-top:2px">
                    ${formatMoney(slip.unpaidCents > 0 ? slip.unpaidCents : slip.paidCents)}
                  </div>
                </div>
                <div style="text-align:right;font-size:.82rem;color:var(--muted)">
                  ${slip.unpaidItems.length} unpaid · ${slip.paidItems.length} paid
                </div>
              </div>
            </div>

            <!-- Unpaid Items (Form to Mark as Paid) -->
            ${
              slip.unpaidItems.length > 0
                ? `<form method="post" action="/admin/payouts/mark-paid">
                    <input type="hidden" name="seller" value="${esc(seller)}" />
                    <input type="hidden" name="month" value="${esc(month)}" />
                    <h3 style="font-size:.95rem;font-weight:700;margin:0 0 8px">Unpaid Items to Settle (${slip.unpaidItems.length})</h3>
                    <div class="list" style="margin-bottom:12px">
                      ${slip.unpaidItems
                        .map((it) => {
                          const mall = Math.round((it.price_cents * feePct) / 100)
                          const net = it.price_cents - mall
                          return `<label class="tile" style="min-height:auto;padding:10px 12px;cursor:pointer;display:flex;flex-direction:row;align-items:center;gap:10px">
                            <input type="checkbox" name="ids" value="${esc(it.id)}" checked style="width:18px;height:18px;accent-color:var(--brand);flex-shrink:0" />
                            <div style="flex:1">
                              <div style="display:flex;justify-content:space-between;align-items:baseline">
                                <span style="font-weight:700;font-size:.9rem">SKU #${it.sku || '—'} ${esc(it.name)}</span>
                                <strong style="color:var(--brand)">${formatMoney(net)}</strong>
                              </div>
                              <div style="font-size:.78rem;color:var(--muted);margin-top:2px">
                                Gross ${formatMoney(it.price_cents)} · Sold ${it.sold_at ? new Date(it.sold_at).toLocaleDateString() : '—'}
                              </div>
                            </div>
                          </label>`
                        })
                        .join('')}
                    </div>

                    <div style="background:var(--bg-subtle, #f8fafc);border:1px solid var(--line);border-radius:10px;padding:12px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px">
                      <div style="display:flex;align-items:center;gap:8px">
                        <label style="font-size:.85rem;font-weight:700">Payment Date:</label>
                        <input type="date" name="paid_date" value="${esc(todayDate)}" class="input" style="min-height:36px;padding:4px 8px;width:150px" required />
                      </div>
                      <button type="submit" class="btn btn-primary" style="padding:8px 16px">✓ Mark Selected as Paid</button>
                    </div>
                  </form>`
                : '<div class="alert alert-ok" style="margin-bottom:12px">🎉 All items for this seller have been marked as paid!</div>'
            }

            <!-- Paid Items History Accordion -->
            ${
              slip.paidItems.length > 0
                ? `<details style="background:var(--bg-subtle, #f8fafc);border:1px dashed var(--line);border-radius:10px;padding:10px 14px;margin-top:14px">
                    <summary style="font-weight:700;font-size:.88rem;cursor:pointer;color:var(--muted)">
                      🟢 Paid History (${slip.paidItems.length} items settled · ${formatMoney(slip.paidCents)})
                    </summary>
                    <form method="post" action="/admin/payouts/unmark-paid" style="margin-top:10px">
                      <input type="hidden" name="seller" value="${esc(seller)}" />
                      <input type="hidden" name="month" value="${esc(month)}" />
                      <div class="list" style="margin-bottom:10px">
                        ${slip.paidItems
                          .map((it) => {
                            const mall = Math.round((it.price_cents * feePct) / 100)
                            const net = it.price_cents - mall
                            return `<div class="tile" style="min-height:auto;padding:8px 10px;font-size:.85rem">
                              <div style="display:flex;justify-content:space-between;align-items:center">
                                <span>SKU #${it.sku || '—'} ${esc(it.name)}</span>
                                <strong>${formatMoney(net)}</strong>
                              </div>
                              <div style="display:flex;justify-content:space-between;color:var(--muted);font-size:.78rem;margin-top:2px">
                                <span>Paid: ${it.paid_at ? new Date(it.paid_at).toLocaleDateString() : '—'}</span>
                                <button type="submit" name="ids" value="${esc(it.id)}" style="background:none;border:none;color:#b91c1c;font-size:.75rem;cursor:pointer;padding:0;text-decoration:underline">Unmark paid</button>
                              </div>
                            </div>`
                          })
                          .join('')}
                      </div>
                    </form>
                  </details>`
                : ''
            }
          </div>
          <textarea id="slip-text-area" style="display:none">${esc(slipText)}</textarea>
          <script>
            function copySlipText() {
              var el = document.getElementById('slip-text-area');
              if (!el) return;
              navigator.clipboard.writeText(el.value).then(function() {
                alert('Copied Consignor Slip to clipboard!');
              }).catch(function() {
                alert('Could not auto-copy. Please select and copy manually.');
              });
            }
          </script>`
        : `<!-- Overview Table of All Sellers -->
          <div class="stat-row" style="margin-bottom:16px">
            <div class="stat"><div class="k">Gross Sales</div><div class="v">${formatMoney(totals.gross)}</div></div>
            <div class="stat"><div class="k">Store Fee</div><div class="v">-${formatMoney(totals.mallFee)}</div></div>
            <div class="stat"><div class="k">Net Payouts</div><div class="v" style="font-weight:800">${formatMoney(totals.net)}</div></div>
            <div class="stat"><div class="k">Still Owed</div><div class="v" style="color:#b91c1c;font-weight:700">${formatMoney(totals.unpaidCents)}</div></div>
          </div>

          <div class="list" style="margin-bottom:16px">
            ${rows
              .map((r) => {
                return `<a class="tile" href="/admin/payouts?month=${encodeURIComponent(month)}&seller=${encodeURIComponent(r.seller)}" style="min-height:auto;padding:12px 14px">
                  <div style="display:flex;justify-content:space-between;align-items:center">
                    <div>
                      <strong style="font-size:1rem">Seller: ${esc(r.seller)}</strong>
                      <span style="font-size:.8rem;color:var(--muted);margin-left:6px">(${r.count} item${r.count === 1 ? '' : 's'})</span>
                    </div>
                    <div style="text-align:right">
                      <div style="font-size:1.05rem;font-weight:800;color:var(--brand)">${formatMoney(r.net)}</div>
                      <div style="font-size:.78rem;color:${r.unpaidCents > 0 ? '#b91c1c' : '#0f766e'};font-weight:600">
                        ${r.unpaidCents > 0 ? `Owed ${formatMoney(r.unpaidCents)}` : '✓ All Paid'}
                      </div>
                    </div>
                  </div>
                </a>`
              })
              .join('')}
          </div>

          <a class="btn btn-secondary btn-block btn-lg" href="${downloadUrl}">⬇️ Download Payouts CSV</a>`
    }
  `
  return layout({ title: 'Seller payouts', body, admin: true, activeNav: 'more', flash: opts.flash })
}

export interface PnlPageOpts {
  summary: PnlSummary
  months: string[]
  month: string
  boothRentDollars: number
  milesPerWeek: number
  mileageMode: MileageRateMode
  splitMode: OverheadSplitMode
  flash?: string
}

export function pnlPage(opts: PnlPageOpts): string {
  const { summary: s, months, month, boothRentDollars, milesPerWeek, mileageMode, splitMode } = opts
  const periodLabel = monthLabel(month)
  const isPocketProfitable = s.realPocketProfitCents >= 0
  const downloadPnlUrl = `/admin/pnl/download?month=${encodeURIComponent(month)}&rent=${boothRentDollars}&miles=${milesPerWeek}&mode=${mileageMode}&split=${splitMode}`

  const body = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;flex-wrap:wrap;gap:8px">
      <h1 class="h1" style="margin:0">Profit &amp; Loss / Taxes</h1>
      <a class="btn btn-secondary" href="/admin/payouts?month=${encodeURIComponent(month)}" style="padding:6px 12px;font-size:.85rem">💰 Seller payouts</a>
    </div>
    <p class="sub">Monthly cash flow · Operating overhead · IRS Schedule C tax shield</p>

    <!-- Filter & Configuration Form -->
    <form method="get" action="/admin/pnl" style="background:var(--card);border:1px solid var(--line);border-radius:var(--radius);padding:14px;margin-bottom:16px;box-shadow:var(--shadow)">
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:10px">
        <div>
          <label style="display:block;font-size:.78rem;font-weight:700;color:var(--muted);margin-bottom:4px">PERIOD</label>
          <select class="select" name="month" onchange="this.form.submit()" style="width:100%">
            <option value="" ${!month ? 'selected' : ''}>All-time</option>
            ${months.map((m) => `<option value="${esc(m)}" ${m === month ? 'selected' : ''}>${esc(monthLabel(m))}</option>`).join('')}
          </select>
        </div>
        <div>
          <label style="display:block;font-size:.78rem;font-weight:700;color:var(--muted);margin-bottom:4px">VEHICLE RATE</label>
          <select class="select" name="mode" onchange="this.form.submit()" style="width:100%">
            <option value="fair" ${mileageMode === 'fair' ? 'selected' : ''}>Fair (36¢/mi)</option>
            <option value="gas" ${mileageMode === 'gas' ? 'selected' : ''}>Gas (10.81¢/mi)</option>
            <option value="irs" ${mileageMode === 'irs' ? 'selected' : ''}>IRS (76¢/mi)</option>
            <option value="none" ${mileageMode === 'none' ? 'selected' : ''}>None</option>
          </select>
        </div>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
        <div>
          <label style="display:block;font-size:.78rem;font-weight:700;color:var(--muted);margin-bottom:4px">RENT ($/mo)</label>
          <input class="input" type="number" step="1" name="rent" value="${boothRentDollars}" onchange="this.form.submit()" style="min-height:38px;padding:6px 10px" />
        </div>
        <div>
          <label style="display:block;font-size:.78rem;font-weight:700;color:var(--muted);margin-bottom:4px">MILES/WK</label>
          <input class="input" type="number" step="1" name="miles" value="${milesPerWeek}" onchange="this.form.submit()" style="min-height:38px;padding:6px 10px" />
        </div>
      </div>
    </form>

    <!-- Top Hero Card: Net Pocket Profit -->
    <div style="display:grid;grid-template-columns:1fr;gap:12px;margin-bottom:16px">
      <div class="tile" style="background:${isPocketProfitable ? 'linear-gradient(145deg, #0f766e, #115e59)' : 'linear-gradient(145deg, #991b1b, #7f1d1d)'};color:#fff;border:none">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <div class="label" style="color:#fff;opacity:.9">💵 NET POCKET PROFIT</div>
          <span class="badge" style="background:rgba(255,255,255,.2);color:#fff">${esc(periodLabel)}</span>
        </div>
        <div class="count" style="color:#fff;font-size:2.2rem;margin:8px 0">${formatMoney(s.realPocketProfitCents)}</div>
        <div class="hint" style="color:#fff;opacity:.9">Net take-home profit after store fees, COGS, $${(s.boothRentCents/100).toFixed(2)} rent, &amp; vehicle expenses.</div>
      </div>

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
        <div class="tile" style="background:var(--card);border:2px solid #0f766e">
          <div class="label" style="color:#0f766e;font-weight:700">💰 GROSS SALES</div>
          <div class="count" style="color:#0f766e;font-size:1.6rem;margin:6px 0">${formatMoney(s.totalGrossCents)}</div>
          <div class="hint">${s.itemCount} item${s.itemCount === 1 ? '' : 's'} sold in this period.</div>
        </div>

        <div class="tile" style="background:var(--card)">
          <div class="label" style="color:var(--muted);font-weight:700">🏪 NET STORE PAYOUT</div>
          <div class="count" style="font-size:1.6rem;margin:6px 0">${formatMoney(s.totalNetRevenueCents)}</div>
          <div class="hint">After -$${(s.totalCommissionCents/100).toFixed(2)} store commission.</div>
        </div>
      </div>
    </div>

    <!-- Section 1: Detailed Real Cash Flow -->
    <div style="background:var(--card);border:1px solid var(--line);border-radius:var(--radius);padding:16px;margin-bottom:16px;box-shadow:var(--shadow)">
      <h2 style="font-size:1.1rem;font-weight:800;margin:0 0 12px;display:flex;align-items:center;gap:6px">
        <span>💵</span> Monthly Cash Flow &amp; Operating Math
      </h2>
      <div style="display:flex;flex-direction:column;gap:8px;font-size:.92rem">
        <div style="display:flex;justify-content:space-between;padding-bottom:6px;border-bottom:1px solid var(--line)">
          <span>Register Gross Sales (${s.itemCount} items)</span>
          <strong>+${formatMoney(s.totalGrossCents)}</strong>
        </div>
        <div style="display:flex;justify-content:space-between;color:var(--muted)">
          <span>- Store Commission</span>
          <span>-${formatMoney(s.totalCommissionCents)}</span>
        </div>
        <div style="display:flex;justify-content:space-between;padding:4px 0;background:#f0fdf4;padding:6px 8px;border-radius:6px;font-weight:700;color:#166534">
          <span>= Net Store Check / Settlement</span>
          <span>${formatMoney(s.totalNetRevenueCents)}</span>
        </div>
        <div style="display:flex;justify-content:space-between;color:var(--muted)">
          <span>- Inventory Acquisition Costs (COGS)</span>
          <span>-${formatMoney(s.totalItemCostCents)}</span>
        </div>
        <div style="display:flex;justify-content:space-between;color:var(--muted)">
          <span>- Booth Rent (${esc(periodLabel)})</span>
          <span>-${formatMoney(s.boothRentCents)}</span>
        </div>
        <div style="display:flex;justify-content:space-between;color:var(--muted)">
          <span>- Vehicle Expenses (${s.monthlyMiles} mi @ ${(s.mileageRateCents/100).toFixed(2)}/mi)</span>
          <span>-${formatMoney(s.vehicleCostCents)}</span>
        </div>
        <div style="display:flex;justify-content:space-between;padding:10px 8px;background:${isPocketProfitable ? '#f0fdfa' : '#fef2f2'};border:2px solid ${isPocketProfitable ? '#0f766e' : '#b91c1c'};border-radius:8px;font-size:1.05rem;font-weight:800;color:${isPocketProfitable ? '#0f766e' : '#b91c1c'};margin-top:6px">
          <span>= Net Operating Pocket Profit</span>
          <span>${formatMoney(s.realPocketProfitCents)}</span>
        </div>
      </div>
    </div>

    <!-- Section 2: Seller Sales Overview -->
    <div style="background:var(--card);border:1px solid var(--line);border-radius:var(--radius);padding:16px;margin-bottom:16px;box-shadow:var(--shadow)">
      <h2 style="font-size:1.1rem;font-weight:800;margin:0 0 12px;display:flex;align-items:center;gap:6px">
        <span>👥</span> Seller Breakdown
      </h2>
      <div class="list">
        ${s.sellerRows
          .map((r) => {
            return `<div class="tile" style="min-height:auto;padding:10px 12px;display:flex;justify-content:space-between;align-items:center">
              <div>
                <strong style="font-size:.95rem">Seller: ${esc(r.seller)}</strong>
                <div style="font-size:.78rem;color:var(--muted);margin-top:2px">${r.count} sold · Gross ${formatMoney(r.gross)} · Fee -${formatMoney(r.mallFee)}</div>
              </div>
              <strong style="font-size:1.05rem;color:var(--brand)">${formatMoney(r.net)}</strong>
            </div>`
          })
          .join('')}
      </div>
    </div>

    <!-- Section 3: IRS Schedule C & Tax Shield Explanation -->
    <div style="background:var(--card);border:1px solid var(--line);border-radius:var(--radius);padding:16px;margin-bottom:16px;box-shadow:var(--shadow)">
      <h2 style="font-size:1.1rem;font-weight:800;margin:0 0 10px;display:flex;align-items:center;gap:6px">
        <span>🛡️</span> IRS Schedule C &amp; Self-Employment Tax Shield
      </h2>
      <p style="font-size:.88rem;color:var(--muted);line-height:1.45;margin-bottom:12px">
        Self-Employment tax (15.3%) is only calculated on <strong>Schedule C Net Profit</strong>, NOT your gross sales or cash in hand. Because the IRS standard mileage rate allows <strong>76¢/mile</strong>, your legal paper write-offs maximize taxable deductions!
      </p>

      <div style="background:#f8fafc;border:1px dashed var(--line);border-radius:8px;padding:12px;font-size:.88rem;display:flex;flex-direction:column;gap:6px;margin-bottom:12px">
        <div style="display:flex;justify-content:space-between">
          <span>Gross 1099-K Receipts</span>
          <strong>${formatMoney(s.irsGrossRevenueCents)}</strong>
        </div>
        <div style="display:flex;justify-content:space-between;color:var(--muted)">
          <span>- Store Commission (Line 10)</span>
          <span>-${formatMoney(s.totalCommissionCents)}</span>
        </div>
        <div style="display:flex;justify-content:space-between;color:var(--muted)">
          <span>- Cost of Goods Sold (COGS)</span>
          <span>-${formatMoney(s.totalItemCostCents)}</span>
        </div>
        <div style="display:flex;justify-content:space-between;color:var(--muted)">
          <span>- Booth Rent ($${(s.boothRentCents/100).toFixed(2)}/mo — Line 20b)</span>
          <span>-${formatMoney(s.boothRentCents)}</span>
        </div>
        <div style="display:flex;justify-content:space-between;color:#0f766e;font-weight:700">
          <span>- IRS Standard Mileage (${s.monthlyMiles} mi @ 76¢/mi — Line 9)</span>
          <span>-${formatMoney(s.irsMileageDeductionCents)}</span>
        </div>
        <div style="display:flex;justify-content:space-between;padding-top:6px;border-top:1px solid var(--line);font-weight:700">
          <span>Schedule C Net Taxable Profit</span>
          <span style="color:#0f766e">${formatMoney(s.irsTaxableProfitCents)}</span>
        </div>
      </div>

      <div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px;padding:10px 12px;font-size:.85rem;color:#166534">
        <strong>💡 Tax Summary:</strong> Est. Self-Employment Tax is <strong>${formatMoney(s.estimatedSeTaxCents)}</strong>. The 76¢/mile write-off legally created <strong>${formatMoney(s.taxShieldSavingsCents)}</strong> in tax deductions!
      </div>
    </div>

    <!-- Download Buttons -->
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
      <a class="btn btn-secondary btn-block btn-lg" href="${downloadPnlUrl}">⬇️ Download P&amp;L CSV</a>
      <a class="btn btn-primary btn-block btn-lg" href="/admin/pnl/report.pdf?month=${encodeURIComponent(month)}&rent=${boothRentDollars}&miles=${milesPerWeek}&mode=${mileageMode}&split=${splitMode}" target="_blank">📄 Download P&amp;L PDF</a>
    </div>
  `
  return layout({ title: 'Profit & Loss', body, admin: true, activeNav: 'more', flash: opts.flash })
}


export function loginPage(error?: string): string {
  const body = `
    <div class="login-card">
      <h1 class="h1">Admin login</h1>
      <p class="sub">One password for booth admins. Stays signed in 30 days.</p>
      ${error ? `<div class="alert alert-err">${esc(error)}</div>` : ''}
      <form method="post" action="/admin/login">
        <div class="field">
          <label for="password">Password</label>
          <input class="input" type="password" id="password" name="password" required autocomplete="current-password" />
        </div>
        <button class="btn btn-primary btn-lg btn-block" type="submit">Sign in</button>
      </form>
    </div>
  `
  return layout({ title: 'Login', body, admin: false, hideNav: true })
}

export function publicGallery(opts: {
  items: Item[]
  q: string
  in_booth: string
  item_type: string
  sort?: string
  types: string[]
}): string {
  const s = boothSettingsStore.getStore() || DEFAULT_BOOTH_SETTINGS
  const sort = opts.sort || 'newest'
  const buildQs = (override: Record<string, string | undefined> = {}) => {
    const p = new URLSearchParams()
    const q = override.q !== undefined ? override.q : opts.q
    const booth = override.in_booth !== undefined ? override.in_booth : opts.in_booth
    const type = override.item_type !== undefined ? override.item_type : opts.item_type
    const s = override.sort !== undefined ? override.sort : sort
    if (q) p.set('q', q)
    if (booth) p.set('in_booth', booth)
    if (type) p.set('item_type', type)
    if (s && s !== 'newest') p.set('sort', s)
    const str = p.toString()
    return str ? `?${str}` : ''
  }
  const body = `
    <div style="display:flex;align-items:center;gap:16px;margin-bottom:20px;">
      <img src="${esc(brandLogoUrl(s))}" alt="Logo" style="width:84px;height:84px;border-radius:50%;object-fit:cover;flex-shrink:0;box-shadow:0 4px 14px rgba(0,0,0,0.1);" />
      <div>
        <h1 class="h1" style="margin:0 0 4px;font-size:1.75rem;">Shop the booth</h1>
        <p class="sub" style="margin:0;line-height:1.35;">${esc(s.tagline || s.siteName)}. Browse what’s available — pickup at the booth or message us to meet.</p>
      </div>
    </div>
    <form method="get" action="/">
      <input class="search" type="search" name="q" value="${esc(opts.q)}" placeholder="Search items…" />
      <div class="chips" style="margin-top:12px">
        <a class="chip ${!opts.in_booth ? 'active' : ''}" href="/${buildQs({ in_booth: '' })}">All</a>
        <a class="chip ${opts.in_booth === '1' ? 'active' : ''}" href="/${buildQs({ in_booth: '1' })}">In booth</a>
        <a class="chip ${opts.in_booth === '0' ? 'active' : ''}" href="/${buildQs({ in_booth: '0' })}">Not in booth</a>
      </div>
      <div class="chips" style="margin-top:0">
        <a class="chip ${sort === 'newest' ? 'active' : ''}" href="/${buildQs({ sort: 'newest' })}">Newest</a>
        <a class="chip ${sort === 'oldest' ? 'active' : ''}" href="/${buildQs({ sort: 'oldest' })}">Oldest</a>
        <a class="chip ${sort === 'price_asc' ? 'active' : ''}" href="/${buildQs({ sort: 'price_asc' })}">$ low</a>
        <a class="chip ${sort === 'price_desc' ? 'active' : ''}" href="/${buildQs({ sort: 'price_desc' })}">$ high</a>
        <a class="chip ${sort === 'name' ? 'active' : ''}" href="/${buildQs({ sort: 'name' })}">A–Z</a>
      </div>
      <select class="select" name="item_type" onchange="this.form.submit()" style="margin-bottom:14px">
        <option value="">All types</option>
        ${opts.types.map((t) => `<option value="${esc(t)}" ${opts.item_type === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}
      </select>
      ${opts.in_booth === '1' || opts.in_booth === '0' ? `<input type="hidden" name="in_booth" value="${esc(opts.in_booth)}" />` : ''}
      ${sort && sort !== 'newest' ? `<input type="hidden" name="sort" value="${esc(sort)}" />` : ''}
    </form>
    ${
      opts.items.length
        ? `<div class="public-grid">${opts.items
            .map((it) => {
              const img = imagePublicUrl(it.image_key)
              const n = it.images?.length || (it.image_key ? 1 : 0)
              const qs = buildQs()
              const back = qs ? `/${qs}` : '/'
              return `<a class="pg-card" href="/item/${it.id}?back=${encodeURIComponent(back)}">
                <div style="position:relative">
                ${img ? `<img class="img" src="${esc(img)}" alt="" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('div'),{className:'img ph',textContent:'No photo yet'}))" />` : `<div class="img ph">No photo yet</div>`}
                ${n > 1 ? `<span style="position:absolute;right:8px;bottom:8px;background:rgba(0,0,0,.55);color:#fff;font-size:11px;font-weight:700;padding:3px 8px;border-radius:999px">${n} photos</span>` : ''}
                </div>
                <div class="pad">
                  <p class="title">${esc(it.name)}</p>
                  <div class="meta">${starsHtml(it.condition_stars)} ${it.in_booth ? '<span class="badge">In booth</span>' : ''}</div>
                  <div class="price">${formatMoney(it.price_cents)}</div>
                </div>
              </a>`
            })
            .join('')}</div>`
        : `<div class="empty">Nothing listed right now. Check back soon!</div>`
    }
    <p class="footer-note">${opts.items.length} items · Prices set by the vendor. In-booth purchases go through ${esc(s.siteName)}.</p>
  `
  return layout({ title: 'Shop', body, admin: false, wide: true })
}

export function publicItem(item: Item, backHref: string = '/'): string {
  const s = boothSettingsStore.getStore() || DEFAULT_BOOTH_SETTINGS
  const imgs = (item.images && item.images.length
    ? item.images.map((i) => imagePublicUrl(i.image_key)).filter(Boolean)
    : [imagePublicUrl(item.image_key)].filter(Boolean)) as string[]
  const multi = imgs.length > 1
  const gallery = imgs.length
    ? `<div class="gallery-wrap" id="gallery-wrap">
        <div class="gallery" id="g" role="region" aria-label="Item photos">
          ${imgs.map((u, i) => `<img src="${esc(u)}" alt="${esc(item.name)} photo ${i + 1}" loading="${i === 0 ? 'eager' : 'lazy'}" decoding="async" draggable="false" />`).join('')}
        </div>
        ${multi ? `
          <button type="button" class="gallery-nav prev" id="g-prev" aria-label="Previous photo">‹</button>
          <button type="button" class="gallery-nav next" id="g-next" aria-label="Next photo">›</button>
          <div class="gallery-count" id="g-count">1 / ${imgs.length}</div>
        ` : ''}
      </div>
      ${multi ? `<div class="gallery-dots" id="g-dots">${imgs.map((_, i) => `<button type="button" data-i="${i}" aria-label="Photo ${i + 1}"${i === 0 ? ' class="active"' : ''}></button>`).join('')}</div>` : ''}
      ${multi ? `<script>
(function(){
  var g = document.getElementById('g');
  if (!g) return;
  var dots = document.querySelectorAll('#g-dots button');
  var countEl = document.getElementById('g-count');
  var n = g.children.length;
  function idx(){
    var w = g.clientWidth || 1;
    return Math.max(0, Math.min(n - 1, Math.round(g.scrollLeft / w)));
  }
  function paint(){
    var i = idx();
    for (var d = 0; d < dots.length; d++) dots[d].classList.toggle('active', d === i);
    if (countEl) countEl.textContent = (i + 1) + ' / ' + n;
  }
  function go(i){
    i = Math.max(0, Math.min(n - 1, i));
    g.scrollTo({ left: i * g.clientWidth, behavior: 'smooth' });
  }
  g.addEventListener('scroll', function(){ window.requestAnimationFrame(paint); }, { passive: true });
  document.getElementById('g-prev')?.addEventListener('click', function(){ go(idx() - 1); });
  document.getElementById('g-next')?.addEventListener('click', function(){ go(idx() + 1); });
  for (var d = 0; d < dots.length; d++) {
    (function(btn){ btn.addEventListener('click', function(){ go(Number(btn.getAttribute('data-i') || 0)); }); })(dots[d]);
  }
  window.addEventListener('resize', function(){ go(idx()); });
  paint();
})();
</script>` : ''}`
    : `<div class="detail-img ph">No photo yet</div>`
  const body = `
    <a href="${esc(backHref)}" class="chip" style="margin-bottom:12px;display:inline-flex">${backHref === '/' || backHref.startsWith('/?') ? '← Back to results' : '← Back'}</a>
    ${gallery}
    <h1 class="h1" style="margin-top:16px">${esc(item.name)}</h1>
    <div class="price" style="font-size:1.5rem;margin-bottom:8px">${formatMoney(item.price_cents)}</div>
    <div class="meta" style="margin-bottom:16px">
      ${starsHtml(item.condition_stars)}
      ${item.in_booth ? '<span class="badge">🏪 In booth now</span>' : '<span class="badge warn">Ask about pickup</span>'}
      ${item.item_type ? `<span>· ${esc(item.item_type)}</span>` : ''}
      ${item.year ? `<span>· ${esc(item.year)}</span>` : ''}
      ${item.sku != null ? `<span>· SKU ${item.sku}</span>` : ''}
    </div>
    ${item.description ? `<p style="line-height:1.5">${esc(item.description)}</p>` : ''}
    <div class="btnrow" style="flex-direction:column;margin-top:20px">
      <a class="btn btn-primary btn-lg btn-block" href="${esc(smsInquireHref(s.inquirePhone, `Hi! I'm interested in "${item.name}" (SKU ${item.sku ?? item.id}) listed at ${formatMoney(item.price_cents)}.`))}">Text to inquire</a>
      <p class="footer-note" style="margin-top:8px">${esc(s.pickupNote)}</p>
    </div>
  `
  return layout({ title: item.name, body, admin: false })
}

export function qrPage(publicUrl: string): string {
  const qr = `https://api.qrserver.com/v1/create-qr-code/?size=320x320&data=${encodeURIComponent(publicUrl)}`
  const body = `
    <h1 class="h1">Booth QR</h1>
    <p class="sub">Print this and put it on your booth sign.</p>
    <div style="background:#fff;border-radius:16px;padding:24px;text-align:center;border:1px solid var(--line)">
      <img src="${esc(qr)}" alt="QR code" width="280" height="280" style="margin:0 auto" />
      <p style="margin-top:12px;word-break:break-all;font-weight:600">${esc(publicUrl)}</p>
    </div>
    <a class="btn btn-secondary btn-block" style="margin-top:16px" href="${esc(publicUrl)}" target="_blank">Open public site</a>
  `
  return layout({ title: 'QR code', body, admin: true, activeNav: 'more' })
}

export function settingsPage(s: BoothSettings, flash?: { type: 'ok' | 'err' | 'info'; msg: string }, sellers: string[] = []): string {
  const logo = brandLogoUrl(s)
  const sellerChips = sellers.length
    ? `<div class="chip-pick" style="margin:8px 0 12px">${sellers
        .map(
          (name) => `<form method="post" action="/admin/sellers/delete" style="display:inline;margin:0" onsubmit="return confirm('Remove ${esc(name)} from the seller list? Items keep this name until you edit them.')">
            <input type="hidden" name="seller" value="${esc(name)}" />
            <button type="submit" class="chip" style="cursor:pointer">${esc(name)} ✕</button>
          </form>`,
        )
        .join('')}</div>`
    : `<p class="hint">No sellers yet. Add one below, or type a name when you add an item.</p>`
  const body = `
    <h1 class="h1">Booth settings</h1>
    <p class="sub">Logo, booth numbers, sellers, inquire phone. Does not change inventory.</p>
    <h2 style="font-size:1rem;margin:4px 0 8px">Sellers / Consignors</h2>
    <p class="hint">These chips show on Add / Edit item. Add names here, or type a new one on an item.</p>
    ${sellerChips}
    <form method="post" action="/admin/sellers/add" style="display:flex;gap:8px;margin-bottom:12px;flex-wrap:wrap">
      <input class="input" name="seller" required maxlength="80" placeholder="e.g. Joe, Booth, Consignor-1" style="flex:1;min-width:180px" />
      <button class="btn btn-secondary" type="submit">Add seller</button>
    </form>
    ${
      sellers.length
        ? `<form method="post" action="/admin/sellers/rename" style="display:flex;gap:8px;margin-bottom:18px;flex-wrap:wrap;align-items:center">
            <select class="select" name="old" required style="flex:1;min-width:140px">
              ${sellers.map((name) => `<option value="${esc(name)}">${esc(name)}</option>`).join('')}
            </select>
            <input class="input" name="new" required maxlength="80" placeholder="New name" style="flex:1;min-width:140px" />
            <button class="btn btn-secondary" type="submit">Rename</button>
          </form>
          <p class="hint" style="margin-top:-10px;margin-bottom:18px">Rename updates the chip and every item with that seller.</p>`
        : ''
    }
    <form method="post" action="/admin/settings" enctype="multipart/form-data">
      <label class="field"><span>Booth / site name</span>
        <input class="input" name="siteName" value="${esc(s.siteName)}" required />
      </label>
      <label class="field"><span>Tagline (public header)</span>
        <input class="input" name="tagline" value="${esc(s.tagline)}" />
      </label>
      <label class="field"><span>Inquire phone (Text to inquire)</span>
        <input class="input" name="inquirePhone" inputmode="tel" placeholder="9185551234" value="${esc(s.inquirePhone)}" />
      </label>
      <label class="field"><span>Pickup note under inquire button</span>
        <input class="input" name="pickupNote" value="${esc(s.pickupNote)}" />
      </label>
      <div class="field">
        <span>Booth numbers</span>
        <p class="hint" style="margin:4px 0 8px">Used for sticker top-right and “In booth” location. Add one for a single booth, or several if you have more than one.</p>
        <div class="chip-pick" id="booth-code-chips" style="margin-bottom:8px">${s.boothCodes.map((code) => `
          <button type="button" class="chip booth-code-chip" data-code="${esc(code)}">${esc(code)} ✕</button>`).join('')}
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <input class="input" id="booth-code-add" maxlength="24" placeholder="e.g. 1234" style="flex:1;min-width:140px" />
          <button class="btn btn-secondary" type="button" id="booth-code-add-btn">Add booth</button>
        </div>
        <input type="hidden" name="boothCodes" id="booth-codes-hidden" value="${esc(s.boothCodes.join(', '))}" />
      </div>
      <script>
      (function(){
        var chips = document.getElementById('booth-code-chips');
        var hidden = document.getElementById('booth-codes-hidden');
        var inp = document.getElementById('booth-code-add');
        var addBtn = document.getElementById('booth-code-add-btn');
        var form = hidden ? hidden.closest('form') : null;
        if (!chips || !hidden) return;
        function codes(){
          return Array.prototype.slice.call(chips.querySelectorAll('[data-code]')).map(function(el){ return el.getAttribute('data-code'); }).filter(Boolean);
        }
        function sync(){
          if (inp && inp.value && inp.value.trim()) {
            add(inp.value.trim());
          }
          hidden.value = codes().join(', ');
        }
        function add(code){
          code = String(code || '').trim();
          if (!code) return;
          var parts = code.split(/[,;\s]+/);
          parts.forEach(function(p){
            p = p.trim();
            if (!p) return;
            if (codes().some(function(c){ return c.toLowerCase() === p.toLowerCase(); })) return;
            var btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'chip booth-code-chip';
            btn.setAttribute('data-code', p);
            btn.textContent = p + ' ✕';
            chips.appendChild(btn);
          });
          hidden.value = codes().join(', ');
          if (inp) inp.value = '';
        }
        chips.addEventListener('click', function(e){
          var t = e.target;
          if (t && t.getAttribute && t.getAttribute('data-code')) { t.remove(); sync(); }
        });
        if (addBtn) addBtn.addEventListener('click', function(e){ e.preventDefault(); add(inp && inp.value); });
        if (inp) inp.addEventListener('keydown', function(e){ if (e.key === 'Enter') { e.preventDefault(); add(inp.value); } });
        if (form) form.addEventListener('submit', function(){ sync(); });
      })();
      </script>
      <h2 style="font-size:1rem;margin:16px 0 8px">GoAntiquing login &amp; Dealer ID</h2>
      <label class="field"><span>Dealer ID (prints top-left of price stickers)</span>
        <input class="input" name="gaDealerId" value="${esc(s.gaDealerId)}" />
      </label>
      <label class="field"><span>Shop name (exact)</span>
        <input class="input" name="gaShop" value="${esc(s.gaShop)}" />
      </label>
      <label class="field"><span>Password (leave blank to keep current${s.gaPassword ? ' — saved' : ''})</span>
        <input class="input" type="password" name="gaPassword" value="" autocomplete="new-password" />
      </label>
      <label class="field" style="flex-direction:row;align-items:center;gap:8px">
        <input type="checkbox" name="clearGaPassword" value="1" />
        <span>Clear saved password</span>
      </label>
      <h2 style="font-size:1rem;margin:16px 0 8px">Logo / PWA icon</h2>
      <div style="display:flex;align-items:center;gap:12px;margin-bottom:10px">
        <img id="logo-preview" src="${esc(logo)}" alt="Logo" width="64" height="64" style="width:64px;height:64px;border-radius:50%;object-fit:cover;border:1px solid var(--line)" />
        <div>
          <strong style="font-size:.9rem;display:block">Current Icon</strong>
          <span class="hint">Updates navbar, favicon, and home-screen PWA icon. Auto-compressed on upload.</span>
        </div>
      </div>
      <label class="field"><span>Upload new logo / icon (any size image)</span>
        <input class="input" type="file" id="logo-file-input" name="logo" accept="image/*" />
      </label>
      <script>
      (function(){
        var inp = document.getElementById('logo-file-input');
        if (!inp) return;
        inp.addEventListener('change', async function(e){
          var file = e.target.files[0];
          if (!file) return;
          try {
            var img = new Image();
            img.src = URL.createObjectURL(file);
            await new Promise(function(res, rej){ img.onload = res; img.onerror = rej; });
            var max = 512;
            var w = img.width, h = img.height;
            if (w > h && w > max) { h = Math.round(h * max / w); w = max; }
            else if (h > max) { w = Math.round(w * max / h); h = max; }
            var c = document.createElement('canvas');
            c.width = w; c.height = h;
            var ctx = c.getContext('2d');
            ctx.drawImage(img, 0, 0, w, h);
            var prev = document.getElementById('logo-preview');
            if (prev) prev.src = c.toDataURL('image/png');
            var blob = await new Promise(function(r){ c.toBlob(r, 'image/png', 0.9); });
            if (blob) {
              var dt = new DataTransfer();
              dt.items.add(new File([blob], 'logo.png', { type: 'image/png' }));
              inp.files = dt.files;
            }
          } catch(err) {
            console.warn('Logo preview/compress fallback', err);
          }
        });
      })();
      </script>
      <button class="btn btn-primary btn-lg btn-block" type="submit">Save settings</button>
    </form>
    <a class="btn btn-secondary btn-block" style="margin-top:12px" href="/admin/qr">Print booth QR</a>
  `
  return layout({ title: 'Booth settings', body, admin: true, activeNav: 'more', flash, settings: s })
}
