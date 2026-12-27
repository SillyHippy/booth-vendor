import { config } from './config'
import type { BoothSettings } from './settings'
import { DEFAULT_BOOTH_SETTINGS, DEFAULT_SELLERS, PROTECTED_SELLERS, brandLogoUrl, smsInquireHref, boothSettingsStore } from './settings'
import { boothForItem, configuredBooths, parseBooths } from './booths'
import { BOOTH_THEME_OPTIONS, adminThemeCssBlocks, themeBrandColor } from './themes'
import type { BoothExpense, Counts, Item } from './types'
import {formatMoney,formatSoldBadge,imagePublicUrl,monthLabel} from './format'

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
  --text: var(--ink);
  --sub: var(--muted);
  --border: var(--line);
  --card-bg: var(--card);
  --bg-subtle: #f8fafc;
  --danger-ink: #991b1b;
  --warn: #d97706;
  --pastel-pink: #fee2e2;
  --pastel-peach: #ffedd5;
  --pastel-lemon: #fef3c7;
  --pastel-mint: #dcfce7;
  --pastel-sky: #eff6ff;
  --pastel-lilac: #e0e7ff;
  --brand-wash: #ccfbf1;
  --booth-wash: #e0e7ff;
  --alert-ok-bg: #dcfce7;
  --alert-err-bg: #fee2e2;
  --alert-info-bg: #e0e7ff;
  --rainbow: none;
}
${adminThemeCssBlocks()}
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
.tile.primary { background: linear-gradient(145deg, var(--brand), var(--brand-dark)); color: #fff; border: none; }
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
  width: 96px; height: 96px; background: var(--line); object-fit: cover;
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
  padding: 3px 8px; font-size: .72rem; font-weight: 700; background: var(--booth-wash); color: var(--booth);
}
.badge.warn { background: var(--pastel-peach); color: var(--warn); }
.badge.ok { background: var(--pastel-mint); color: var(--ok); }
.badge.sold { background: var(--pastel-pink); color: var(--danger-ink); }
.stars { color: var(--warn); letter-spacing: 1px; font-size: .9rem; }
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
.btn-secondary { background: var(--line); color: var(--ink); }
.btn-danger { background: var(--pastel-pink); color: var(--danger); }
.btn-ghost { background: transparent; color: var(--muted); border: 1px solid var(--line); }
.btn-lg { min-height: 56px; font-size: 1.05rem; border-radius: 14px; }
.field { margin-bottom: 14px; }
.field label { display: block; font-weight: 700; font-size: .88rem; margin-bottom: 6px; }
.field .hint { color: var(--muted); font-size: .78rem; margin-top: 4px; }
.input, .select, .textarea {
  width: 100%; min-height: var(--tap); border-radius: 12px; border: 1px solid var(--line);
  padding: 12px 14px; background: var(--card);
}
.textarea { min-height: 96px; resize: vertical; }
.photo-box {
  width: 100%; aspect-ratio: 1; border-radius: var(--radius); border: 2px dashed var(--muted);
  background: var(--card); display: grid; place-items: center; overflow: hidden; position: relative; color: var(--muted);
  font-weight: 600; text-align: center; padding: 16px;
}
.photo-box img { width: 100%; height: 100%; object-fit: cover; position: absolute; inset: 0; }
.photo-box input { position: absolute; inset: 0; opacity: 0; cursor: pointer; }
.star-pick { display: grid; grid-template-columns: repeat(5, 1fr); gap: 8px; }
.star-pick label {
  min-height: var(--tap); border-radius: 12px; border: 1px solid var(--line); background: var(--card);
  display: grid; place-items: center; font-weight: 800; color: var(--muted); cursor: pointer;
}
.star-pick input { display: none; }
.star-pick input:checked + span,
.star-pick label:has(input:checked) { background: var(--pastel-lemon); border-color: var(--warn); color: var(--warn); }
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
  width: min(420px, 100%); background: var(--card); border-radius: 18px 18px 14px 14px;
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
.type-flash.ok { background: var(--pastel-mint); color: var(--ok); border: 1px solid var(--pastel-mint); }
.type-flash.err { background: var(--pastel-pink); color: var(--danger-ink); border: 1px solid var(--pastel-pink); }
/* Seller chips: same hold-to-manage treatment as Type chips */
.chip-pick label.seller-chip[data-seller] input {
  display: block; position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px;
  overflow: hidden; clip: rect(0,0,0,0); white-space: nowrap; border: 0;
}
.seller-chip[data-seller] {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
  touch-action: manipulation;
}
.seller-chip[data-seller] span { pointer-events: none; user-select: none; -webkit-user-select: none; }
.seller-chip[data-protected="1"] span::after { content: ' ⭐'; }
.seller-add-btn {
  border: 1px dashed var(--line); background: var(--card); border-radius: 999px; padding: 10px 14px;
  font-weight: 600; font-size: .88rem; cursor: pointer; color: var(--muted); font-family: inherit;
}
.card.selectable { grid-template-columns: 44px 96px 1fr; position: relative; }
.card .sel-check {
  display: flex; align-items: center; justify-content: center;
  width: 44px; min-height: 96px; background: var(--bg-subtle); border-right: 1px solid var(--line);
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
.nav-item.active { color: var(--brand); background: var(--brand-wash); }
.alert {
  padding: 12px 14px; border-radius: 12px; margin-bottom: 14px; font-weight: 600; font-size: .92rem;
}
.alert-ok { background: var(--alert-ok-bg); color: var(--ok); }
.alert-err { background: var(--alert-err-bg); color: var(--danger-ink); }
.alert-info { background: var(--alert-info-bg); color: var(--booth); }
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
.pg-card .img { aspect-ratio: 1; background: var(--line); object-fit: cover; width: 100%; }
.pg-card .img.ph { display: grid; place-items: center; color: var(--muted); font-size: .8rem; }
.pg-card .pad { padding: 10px 12px 14px; }
.pg-card .title { font-weight: 700; font-size: .92rem; line-height: 1.25; margin: 0 0 6px;
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; min-height: 2.4em; }
.detail-img { width: 100%; aspect-ratio: 1; object-fit: cover; background: var(--line); border-radius: var(--radius); }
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
  background: var(--line); border: 1px solid var(--line);
}
.photo-grid .ph-card img { width: 100%; height: 100%; object-fit: cover; }
.photo-grid .ph-card form { position: absolute; top: 4px; right: 4px; margin: 0; }
.photo-grid .ph-del {
  position: absolute; top: 6px; right: 6px;
  width: 40px; height: 40px; padding: 0; border: none; border-radius: 50%;
  background: var(--danger); color: var(--card); font-weight: 800; font-size: 1.1rem; line-height: 1;
  display: flex; align-items: center; justify-content: center;
  box-shadow: 0 2px 6px rgba(0,0,0,.4);
  cursor: pointer;
}
.photo-grid .ph-del:active { background: var(--danger-ink); transform: scale(.92); }
.photo-grid .ph-rot {
  position: absolute; top: 6px; left: 6px;
  width: 40px; height: 40px; padding: 0; border: none; border-radius: 50%;
  background: var(--brand); color: #fff; font-weight: 800; font-size: 1.1rem; line-height: 1;
  display: flex; align-items: center; justify-content: center;
  box-shadow: 0 2px 6px rgba(0,0,0,.4);
  cursor: pointer;
}
.photo-grid .ph-rot:active { background: var(--brand-dark); transform: scale(.92); }
.photo-grid .ph-crop {
  position: absolute; bottom: 6px; left: 6px;
  width: 40px; height: 40px; padding: 0; border: none; border-radius: 50%;
  background: var(--warn); color: #fff; font-weight: 800; font-size: 1.1rem; line-height: 1;
  display: flex; align-items: center; justify-content: center;
  box-shadow: 0 2px 6px rgba(0,0,0,.4);
  cursor: pointer;
}
.photo-grid .ph-crop:active { background: var(--warn); filter: brightness(0.85); transform: scale(.92); }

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
  background: var(--ink); color: var(--bg-subtle); border: 1px solid var(--ink); border-radius: 20px;
  padding: 6px 14px; font-size: 0.82rem; font-weight: 600; cursor: pointer;
}
.crop-ratios button.active { background: var(--brand); border-color: var(--accent); color: var(--card); }
.crop-actions { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.crop-actions button { min-height: 48px; border-radius: 14px; font-size: 1rem; font-weight: 700; }

.photo-grid .ph-card .ph-cover {
  position: absolute; bottom: 0; left: 0; right: 0;
  background: rgba(15,118,110,.92); color: var(--card); font-size: .65rem; font-weight: 700;
  text-align: center; padding: 3px 0; letter-spacing: .04em; text-transform: uppercase;
}
.gallery-wrap { position: relative; width: 100%; overflow: hidden; border-radius: var(--radius); background: var(--line); }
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
  background: rgba(0,0,0,.45); color: var(--card); font-size: 1.4rem; font-weight: 700;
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
  background: var(--line); cursor: pointer;
}
.gallery-dots button.active { background: var(--brand); transform: scale(1.2); }
.gallery-count {
  position: absolute; right: 10px; bottom: 10px; background: rgba(0,0,0,.55);
  color: var(--card); font-size: .75rem; font-weight: 700; padding: 4px 8px; border-radius: 999px;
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
  const surface = opts.admin || opts.hideNav ? 'admin' : 'public'
  const theme = s.theme || 'default'
  const themeAttr = theme !== 'default' ? ` data-theme="${theme}"` : ''
  const metaTheme = themeBrandColor(theme)
  const logo = brandLogoUrl(s)
  const flash = opts.flash
    ? `<div class="alert alert-${opts.flash.type === 'ok' ? 'ok' : opts.flash.type === 'err' ? 'err' : 'info'}">${esc(opts.flash.msg)}</div>`
    : ''
  const nav = opts.admin && !opts.hideNav ? bottomNav(opts.activeNav || 'home') : ''
  const topRight = opts.admin
    ? `<a class="chip" href="/">Storefront</a>`
    : `<a class="chip" href="/admin">Admin</a>`

  return `<!doctype html>
<html lang="en" data-surface="${surface}"${themeAttr}>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <meta name="theme-color" content="${metaTheme}" />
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
      <a class="brand" href="${opts.admin ? '/admin' : '/'}" style="display:flex;align-items:center;gap:10px">
        <img src="${esc(logo)}" alt="" width="36" height="36" style="width:36px;height:36px;border-radius:50%;object-fit:cover;flex-shrink:0" />
        <span style="display:flex;flex-direction:column">
          ${esc(s.siteName)}
          <small>${opts.admin ? 'Inventory admin' : esc(s.tagline)}</small>
        </span>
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
      ${
        counts.by_booth && counts.by_booth.length > 1
          ? counts.by_booth
              .map(
                (b) => `<a class="tile" href="/admin/stock?in_booth=1&booth_id=${esc(b.id)}">
        <div class="label">${esc(b.name)}</div>
        <div class="count">${b.count}</div>
        <div class="hint">In booth</div>
      </a>`,
              )
              .join('')
          : `<a class="tile" href="/admin/stock?in_booth=1">
        <div class="label">In booth</div>
        <div class="count">${counts.in_booth}</div>
        <div class="hint">At the booth</div>
      </a>`
      }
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

export function itemList(items: Item[], admin: boolean, selectable = false, backHref?: string, preselectAll = false): string {
  if (!items.length) {
    return `<div class="empty">No items here yet.${admin ? '<br/><a href="/admin/new">Add the first one</a>' : ''}</div>`
  }
  return `<div class="list">${items.map((it) => itemCard(it, admin, selectable, backHref, preselectAll)).join('')}</div>`
}

function itemCard(it: Item, admin: boolean, selectable = false, backHref?: string, checked = false): string {
  const base = admin ? `/admin/item/${it.id}` : `/item/${it.id}`
  const href = backHref ? `${base}?back=${encodeURIComponent(backHref)}` : base
  const img = imagePublicUrl(it.image_key)
  const nPhotos = it.images?.length || (it.image_key ? 1 : 0)
  const thumb = img
    ? `<div style="position:relative"><img class="thumb" src="${esc(img)}" alt="" loading="lazy" />${nPhotos > 1 ? `<span style="position:absolute;right:4px;bottom:4px;background:rgba(0,0,0,.55);color:var(--card);font-size:10px;font-weight:700;padding:2px 6px;border-radius:999px">${nPhotos}</span>` : ''}</div>`
    : `<div class="thumb ph">No photo</div>`
  const badges = [
    it.in_booth && it.status === 'in_stock'
      ? `<span class="badge">🏪 ${it.booth_code ? `Booth ${esc(it.booth_code)}` : 'In booth'}</span>`
      : '',
    admin && !it.in_booth && it.status === 'in_stock' ? `<span class="badge" style="background:var(--bg-subtle);color:var(--muted)">📦 Warehouse</span>` : '',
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
      <input type="checkbox" name="ids" value="${esc(it.id)}" class="bulk-check" ${checked ? 'checked' : ''} />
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
  booth_id?: string
  booth_code?: string
  needs_photo: boolean
  seller: string
  item_type: string
  sellers: string[]
  types: string[]
  suggestNames?: string[]
  settings?: BoothSettings
  flash?: any
  skuBanner?: string
  skuPasteBack?: string
  preselectAll?: boolean
}): string {
  const s = opts.settings || boothSettingsStore.getStore() || DEFAULT_BOOTH_SETTINGS
  const activeBooths = configuredBooths(s.booths)
  const boothCodes = s.boothCodes.length ? s.boothCodes : DEFAULT_BOOTH_SETTINGS.boothCodes
  const stockQs = (override: Record<string, string | undefined> = {}) => {
    const p = new URLSearchParams()
    const q = override.q !== undefined ? override.q : opts.q
    const booth = override.in_booth !== undefined ? override.in_booth : opts.in_booth
    const bid = override.booth_id !== undefined ? override.booth_id : (opts.booth_id || '')
    const bcode = override.booth_code !== undefined ? override.booth_code : (opts.booth_code || '')
    const needs = override.needs_photo !== undefined ? override.needs_photo : (opts.needs_photo ? '1' : '')
    const seller = override.seller !== undefined ? override.seller : opts.seller
    const type = override.item_type !== undefined ? override.item_type : opts.item_type
    if (q) p.set('q', q)
    if (booth) p.set('in_booth', booth)
    if (bid) p.set('booth_id', bid)
    if (bcode) p.set('booth_code', bcode)
    if (needs) p.set('needs_photo', needs)
    if (seller) p.set('seller', seller)
    if (type) p.set('item_type', type)
    const str = p.toString()
    return str ? `?${str}` : ''
  }
  const listBack = `/admin/stock${stockQs()}`

  const boothChips =
    activeBooths.length > 1
      ? activeBooths
          .map(
            (b) =>
              `<a class="chip ${opts.in_booth === '1' && opts.booth_id === b.id && !opts.needs_photo ? 'active' : ''}" href="/admin/stock${stockQs({ in_booth: '1', booth_id: b.id, booth_code: '', needs_photo: '' })}">${esc(b.name)}</a>`,
          )
          .join('')
      : boothCodes.length > 1
        ? boothCodes.map((c) => `<a class="chip ${opts.in_booth === '1' && opts.booth_code === c && !opts.needs_photo ? 'active' : ''}" href="/admin/stock${stockQs({ in_booth: '1', booth_code: c, needs_photo: '' })}">Booth ${esc(c)}</a>`).join('')
        : ''

  const body = `
    <h1 class="h1">Stock</h1>
    <p class="sub">${opts.counts.in_stock} in stock · ${opts.counts.in_booth} in booth</p>
    <form method="get" action="/admin/stock" id="stock-filter">
      <input class="search" type="search" name="q" value="${esc(opts.q)}" placeholder="Search name, SKU, seller…" enterkeyhint="search" list="stock-search-suggest" autocomplete="off" />
      <datalist id="stock-search-suggest">${(opts.suggestNames || []).map((n) => `<option value="${esc(n)}"></option>`).join('')}</datalist>
      <div class="chips" style="margin-top:12px">
        <a class="chip ${!opts.in_booth && !opts.booth_id && !opts.booth_code && !opts.needs_photo ? 'active' : ''}" href="/admin/stock${stockQs({ in_booth: '', booth_id: '', booth_code: '', needs_photo: '' })}">All stock</a>
        <a class="chip ${opts.in_booth === '1' && !opts.booth_id && !opts.booth_code && !opts.needs_photo ? 'active' : ''}" href="/admin/stock${stockQs({ in_booth: '1', booth_id: '', booth_code: '', needs_photo: '' })}">In booth</a>
        ${boothChips}
        <a class="chip ${opts.in_booth === '0' && !opts.needs_photo ? 'active' : ''}" href="/admin/stock${stockQs({ in_booth: '0', booth_code: '', needs_photo: '' })}">Warehouse</a>
        <a class="chip ${opts.needs_photo ? 'active' : ''}" href="/admin/stock${stockQs({ in_booth: '', booth_code: '', needs_photo: '1' })}">Needs photo</a>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:14px">
        <select class="select" name="seller" onchange="this.form.submit()">
          <option value="">All sellers</option>
          ${opts.sellers.map((sel) => `<option value="${esc(sel)}" ${opts.seller === sel ? 'selected' : ''}>${esc(sel)}</option>`).join('')}
        </select>
        <select class="select" name="item_type" onchange="this.form.submit()">
          <option value="">All types</option>
          ${opts.types.map((t) => `<option value="${esc(t)}" ${opts.item_type === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}
        </select>
      </div>
      ${opts.in_booth ? `<input type="hidden" name="in_booth" value="${esc(opts.in_booth)}" />` : ''}
      ${opts.booth_id ? `<input type="hidden" name="booth_id" value="${esc(opts.booth_id)}" />` : ''}
      ${opts.booth_code ? `<input type="hidden" name="booth_code" value="${esc(opts.booth_code)}" />` : ''}
      ${opts.needs_photo ? `<input type="hidden" name="needs_photo" value="1" />` : ''}
    </form>
    <details style="margin-bottom:14px;background:var(--card);border:1px solid var(--line);border-radius:12px;padding:12px 14px">
      <summary style="font-weight:800;cursor:pointer">🖨 Print by SKU</summary>
      <form method="post" action="/admin/stock/sku" style="margin-top:10px">
        <textarea class="input" name="skus" rows="3" placeholder="Paste or dictate SKU numbers — any order, spaces, commas or line breaks. Repeat a SKU for extra labels." style="width:100%;min-height:38px">${esc(opts.skuPasteBack || '')}</textarea>
        <button type="submit" class="btn btn-primary" style="margin-top:8px;padding:6px 14px;min-height:38px;font-weight:700">Find SKUs</button>
      </form>
    </details>
    ${opts.skuBanner || ''}
    <div class="select-toolbar" style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;background:var(--card);padding:12px;border-radius:12px;border:1px solid var(--line);margin-bottom:14px">
      <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
        <button type="button" class="btn btn-secondary" id="sel-all" style="padding:6px 12px;min-height:38px">Select all</button>
        <button type="button" class="btn btn-secondary" id="sel-next-50" style="padding:6px 12px;min-height:38px">Select first 50</button>
        <button type="button" class="btn btn-secondary" id="sel-leftover-sheet" style="display:none;padding:6px 12px;min-height:38px;background:var(--card);border-color:var(--booth);color:var(--booth);font-weight:700">🖨 <span id="leftover-sheet-count">0</span> left on this sheet</button>
        <button type="button" class="btn btn-ghost" id="sel-clear" style="padding:6px 12px;min-height:38px">Clear</button>
      </div>
      <span class="sub" id="sel-batch-hint" aria-live="polite" style="margin:0">50 labels = 1 page</span>
      <div style="display:flex;gap:6px;align-items:center;margin-left:auto;flex-wrap:wrap">
        <button type="button" class="btn btn-primary" id="top-print-btn" style="padding:6px 14px;min-height:38px;font-weight:700">🖨 Print labels (<span id="top-sel-count">0</span>)</button>
        <button type="button" class="btn btn-secondary" id="top-booth-in-btn" style="padding:6px 12px;min-height:38px">🏪 In booth</button>
        <button type="submit" class="btn btn-secondary" id="top-booth-out-btn" form="bulk-form" formaction="/admin/stock/bulk-booth" formtarget="_self" style="padding:6px 12px;min-height:38px">📦 Warehouse</button>
      </div>
    </div>
    <form method="post" action="/admin/labels.pdf" id="bulk-form" target="_blank">
      ${itemList(opts.items, true, true, listBack, !!opts.preselectAll)}
      <input type="hidden" name="in_booth" value="1" id="bulk-in-booth-input" />
      <input type="hidden" name="booth_id" value="" id="bulk-booth-id-input" />
      <input type="hidden" name="booth_code" value="" id="bulk-booth-code-input" />
      <input type="hidden" name="print_booth_id" value="" id="bulk-print-booth-input" />
      <input type="hidden" name="start_slot" value="1" id="bulk-start-slot-input" />
      <input type="hidden" name="custom_slots" value="" id="bulk-custom-slots-input" />
      <div class="sticky-bar" id="sticky-bar">
        <span class="count-label"><span id="sel-count">0</span> selected</span>
        <button type="button" class="btn btn-secondary" id="booth-in-btn">🏪 In booth</button>
        <button type="submit" class="btn btn-secondary" id="booth-out-btn" formaction="/admin/stock/bulk-booth" formtarget="_self">📦 Not in booth</button>
        <button type="submit" class="btn btn-danger" id="mark-sold-btn" formaction="/admin/stock/bulk-sold" formtarget="_self">✓ Mark sold</button>
        <button type="button" class="btn btn-primary" id="print-labels-btn">🖨 Print labels</button>
      </div>

      <!-- Quick Modal Chooser for Multi-Booth Move Actions -->
      <div id="booth-modal" style="display:none;position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,0.5);z-index:9999;align-items:center;justify-content:center;padding:16px" onclick="if(event.target===this)this.style.display='none'">
        <div style="background:var(--card);border-radius:16px;padding:24px;max-width:380px;width:100%;max-height:85vh;overflow-y:auto;box-shadow:0 20px 25px -5px rgba(0,0,0,0.1)">
          <h3 id="booth-modal-title" style="margin:0 0 12px;font-size:1.15rem;font-weight:800">Move to booth</h3>
          <p id="booth-modal-desc" class="sub" style="margin-bottom:16px">Select which booth to move selected items into:</p>
          <div id="booth-modal-buttons" style="display:flex;flex-direction:column;gap:10px"></div>
          <button type="button" class="btn btn-ghost btn-block" style="margin-top:12px" onclick="document.getElementById('booth-modal').style.display='none'">Cancel</button>
        </div>
      </div>

      <!-- Label Sheet Layout & Partial Sheet Modal -->
      <div id="label-sheet-modal" style="display:none;position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,0.55);z-index:9999;align-items:center;justify-content:center;padding:12px;backdrop-filter:blur(2px)" onclick="if(event.target===this)this.style.display='none'">
        <div style="background:var(--card);border:1px solid var(--line);border-radius:18px;padding:20px;max-width:440px;width:100%;max-height:90vh;overflow-y:auto;box-shadow:0 25px 50px -12px rgba(0,0,0,0.25)">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:8px">
            <div>
              <h3 style="margin:0;font-size:1.2rem;font-weight:800;color:var(--text)">🖨 Label Sheet Placement</h3>
              <p class="sub" style="margin:2px 0 0;font-size:0.85rem" id="sheet-modal-sub">Printing <strong id="sheet-sel-n">0</strong> item(s) · R004 50-label sheet</p>
              <p class="sub" style="margin:6px 0 0;font-size:0.78rem">Spartan R004 1.5&quot; × 1&quot; sheets · <a href="https://a.co/d/0heUkFCp" target="_blank" rel="noopener">order more</a></p>
            </div>
            <button type="button" class="btn btn-ghost" style="padding:4px 8px;min-height:30px;line-height:1;font-size:1.2rem;margin:-4px -4px 0 0" onclick="document.getElementById('label-sheet-modal').style.display='none'">✕</button>
          </div>

          <!-- Quick Presets -->
          <div style="background:rgba(0,0,0,0.03);border:1px solid var(--line);border-radius:12px;padding:12px;margin:12px 0">
            <div style="font-size:0.75rem;font-weight:800;text-transform:uppercase;letter-spacing:0.5px;color:var(--sub);margin-bottom:6px">Quick Sheet Presets</div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px" id="quick-presets-row">
              <button type="button" class="btn btn-secondary" id="preset-resume" style="display:none;padding:4px 10px;font-size:0.8rem;min-height:30px;font-weight:700;background:var(--pastel-sky);color:var(--booth);border-color:var(--pastel-sky)">⚡ Resume at #<span id="preset-resume-num">2</span></button>
              <button type="button" class="btn btn-secondary" id="preset-last" style="display:none;padding:4px 10px;font-size:0.8rem;min-height:30px;font-weight:700">Last: <span id="preset-last-label">Half Sheet</span></button>
              <button type="button" class="btn btn-secondary" id="preset-full" style="padding:4px 10px;font-size:0.8rem;min-height:30px;font-weight:700">📄 Full Sheet (#1)</button>
              <button type="button" class="btn btn-secondary" id="preset-half-bottom" style="padding:4px 10px;font-size:0.8rem;min-height:30px;font-weight:700">🌓 Half Sheet (Start #26)</button>
              <button type="button" class="btn btn-secondary" id="preset-row2" style="padding:4px 10px;font-size:0.8rem;min-height:30px">Row 2 (#6)</button>
              <button type="button" class="btn btn-secondary" id="preset-row3" style="padding:4px 10px;font-size:0.8rem;min-height:30px">Row 3 (#11)</button>
            </div>

            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding-top:8px;border-top:1px solid var(--line)">
              <label style="font-weight:700;font-size:0.85rem">Start position:</label>
              <div style="display:flex;align-items:center;gap:6px">
                <button type="button" class="btn btn-ghost" id="slot-dec-btn" style="padding:2px 8px;min-height:30px;font-size:1rem;font-weight:700;border:1px solid var(--line)">−</button>
                <input type="number" id="start-slot-num" min="1" max="50" value="1" style="width:52px;text-align:center;padding:3px 4px;border-radius:6px;border:1px solid var(--line);font-weight:700;font-size:0.9rem" />
                <button type="button" class="btn btn-ghost" id="slot-inc-btn" style="padding:2px 8px;min-height:30px;font-size:1rem;font-weight:700;border:1px solid var(--line)">+</button>
              </div>
              <button type="button" class="btn btn-ghost" id="custom-pick-toggle" style="padding:3px 8px;font-size:0.75rem;min-height:28px;border:1px solid var(--line);margin-left:auto">Mode: Start pos</button>
            </div>
          </div>

          <!-- Visual Legend -->
          <div style="display:flex;justify-content:center;gap:12px;margin:8px 0 6px;font-size:0.75rem;color:var(--sub)">
            <span style="display:inline-flex;align-items:center;gap:4px"><span style="display:inline-block;width:12px;height:12px;background:var(--bg-subtle);border:1px dashed var(--muted);border-radius:3px"></span> Used / Peeled</span>
            <span style="display:inline-flex;align-items:center;gap:4px"><span style="display:inline-block;width:12px;height:12px;background:var(--booth);border-radius:3px"></span> Will Print</span>
            <span style="display:inline-flex;align-items:center;gap:4px"><span style="display:inline-block;width:12px;height:12px;background:var(--card);border:1px solid var(--line);border-radius:3px"></span> Blank Sticker</span>
          </div>

          <div style="text-align:center;margin-bottom:4px">
            <span class="sub" id="sheet-mode-hint" style="font-size:0.72rem">Tap any cell to start there, or switch to Custom Slots to pick spots</span>
          </div>
          <div id="sheet-grid-container" style="display:grid;grid-template-columns:repeat(5, 1fr);gap:4px;background:rgba(0,0,0,0.03);padding:8px;border-radius:12px;border:1px solid var(--line);max-width:320px;margin:0 auto 12px"></div>

          <div id="sheet-preview-summary" style="font-size:0.82rem;color:var(--sub);margin-bottom:14px;text-align:center"></div>
          <p id="sheet-print-history" class="sub" style="display:none;margin:0 0 12px;font-size:0.78rem;text-align:center"></p>

          <div id="sheet-booth-select-wrap" style="margin-bottom:12px">
            <label for="sheet-booth-code-select">Print labels for:</label>
            <select id="sheet-booth-code-select" class="select" style="width:100%">
              <option value="">Each item’s booth (unassigned: ${esc(activeBooths[0]?.labelBoothCode || '')})</option>
              ${activeBooths.map((b) => `<option value="${esc(b.id)}">${esc(b.name)} · Booth ${esc(b.labelBoothCode)}</option>`).join('')}
            </select>
          </div>

          <div id="sheet-phone-print-wrap" style="display:none;margin-bottom:10px">
            <button type="button" class="btn btn-primary btn-block" id="sheet-phone-open-btn">Tap to open and print</button>
          </div>

          <div style="display:flex;gap:8px">
            <button type="button" class="btn btn-ghost" style="flex:1" onclick="document.getElementById('label-sheet-modal').style.display='none'">Cancel</button>
            <button type="button" class="btn btn-primary" id="confirm-print-sheet-btn" style="flex:2;font-weight:700">🖨 Print PDF</button>
          </div>
        </div>
      </div>
    </form>
    <iframe id="label-pdf-print-frame" title="Label PDF print frame" style="position:absolute;width:0;height:0;border:0;visibility:hidden"></iframe>
    <script>
    (function(){
      var form = document.getElementById('bulk-form');
      if (!form) return;
      var bar = document.getElementById('sticky-bar');
      var countEl = document.getElementById('sel-count');
      var wrap = document.querySelector('.wrap');
      var boothModal = document.getElementById('booth-modal');
      var modalTitle = document.getElementById('booth-modal-title');
      var modalDesc = document.getElementById('booth-modal-desc');
      var modalButtons = document.getElementById('booth-modal-buttons');
      var inBoothInput = document.getElementById('bulk-in-booth-input');
      var boothCodeInput = document.getElementById('bulk-booth-code-input');
      var boothIdInput = document.getElementById('bulk-booth-id-input');
      var printBoothInput = document.getElementById('bulk-print-booth-input');
      var boothCodes = ${JSON.stringify(boothCodes).replace(/</g, '\\u003c')};
      var boothChoices = ${JSON.stringify(activeBooths.map((b) => ({ id: b.id, name: b.name, code: b.labelBoothCode }))).replace(/</g, '\\u003c')};
      var batchBtn = document.getElementById('sel-next-50');
      var batchHint = document.getElementById('sel-batch-hint');
      var batchSize = 50;
      var nextBatchStart = 0;

      function boxes(){ return Array.prototype.slice.call(form.querySelectorAll('.bulk-check')); }
            function sync(){
        var checkedBoxes = boxes().filter(function(b){ return b.checked; });
        var n = checkedBoxes.length;
        if (countEl) countEl.textContent = String(n);
        var topCount = document.getElementById('top-sel-count');
        if (topCount) topCount.textContent = String(n);
        if (bar) bar.classList.toggle('show', n > 0);
        if (wrap) wrap.classList.toggle('has-sticky', n > 0);
      }
      form.addEventListener('change', function(e){
        if (e.target && e.target.classList && e.target.classList.contains('bulk-check')) sync();
      });
      var allBtn = document.getElementById('sel-all');
      var clearBtn = document.getElementById('sel-clear');
      if (allBtn) allBtn.addEventListener('click', function(){
        var all = boxes();
        all.forEach(function(b){ b.checked = true; });
        nextBatchStart = 0;
        if (batchBtn) batchBtn.textContent = 'Select first 50';
        if (batchHint) batchHint.textContent = 'Selected all ' + all.length + ' items';
        sync();
      });
      if (clearBtn) clearBtn.addEventListener('click', function(){
        var all = boxes();
        all.forEach(function(b){ b.checked = false; });
        if (batchBtn) batchBtn.textContent = 'Select first 50';
        if (batchHint) batchHint.textContent = all.length ? 'Ready for items 1–' + Math.min(batchSize, all.length) + ' · 50 labels = 1 page' : 'No items available';
        sync();
      });
      if (batchBtn) batchBtn.addEventListener('click', function(){
        var all = boxes();
        if (!all.length) {
          batchBtn.disabled = true;
          if (batchHint) batchHint.textContent = 'No items available';
          return;
        }
        var currentChecked = all.filter(function(b){ return b.checked; }).length;
        var nextCount = 0;
        if (currentChecked === 0 || currentChecked >= all.length) {
          nextCount = Math.min(batchSize, all.length);
        } else {
          nextCount = Math.min(currentChecked + batchSize, all.length);
        }

        all.forEach(function(b, idx){
          b.checked = idx < nextCount;
        });

        if (nextCount >= all.length) {
          batchBtn.textContent = 'Start over: first 50';
        } else {
          var nextTarget = Math.min(nextCount + batchSize, all.length);
          batchBtn.textContent = '+ Add next 50 (1–' + nextTarget + ')';
        }
        var p = Math.ceil(nextCount / batchSize);
        if (batchHint) {
          batchHint.textContent = 'Selected items 1–' + nextCount + ' of ' + all.length + ' · ' + nextCount + ' labels (' + p + (p === 1 ? ' page' : ' pages') + ')';
        }
        sync();
      });

      var inBtn = document.getElementById('booth-in-btn');
      if (inBtn) inBtn.addEventListener('click', function(){
        var n = boxes().filter(function(b){ return b.checked; }).length;
        if (!n) { alert('Select at least one item first.'); return; }
        var choices = boothChoices.length ? boothChoices : boothCodes.map(function(c){ return { id: c, name: 'Booth ' + c, code: c }; });
        if (choices.length <= 1) {
          var one = choices[0] || { id: '', code: boothCodes[0] || '' };
          if (confirm('Move ' + n + ' item(s) into ' + (one.name || 'booth') + '?')) {
            inBoothInput.value = '1';
            if (boothIdInput) boothIdInput.value = one.id || '';
            boothCodeInput.value = one.code || boothCodes[0] || '';
            form.action = '/admin/stock/bulk-booth';
            form.target = '_self';
            form.submit();
          }
          return;
        }
        modalTitle.textContent = 'Move ' + n + ' item(s) to booth';
        modalDesc.textContent = 'Choose which booth location to assign:';
        modalButtons.innerHTML = '';
        choices.forEach(function(b){
          var btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'btn btn-primary btn-block';
          btn.textContent = '🏪 ' + b.name;
          btn.onclick = function(){
            inBoothInput.value = '1';
            if (boothIdInput) boothIdInput.value = b.id || '';
            boothCodeInput.value = b.code || '';
            form.action = '/admin/stock/bulk-booth';
            form.target = '_self';
            form.submit();
          };
          modalButtons.appendChild(btn);
        });
        boothModal.style.display = 'flex';
      });

      var outBtn = document.getElementById('booth-out-btn');
      if (outBtn) outBtn.addEventListener('click', function(e){
        var n = boxes().filter(function(b){ return b.checked; }).length;
        if (!n) { e.preventDefault(); alert('Select at least one item first.'); return; }
        if (!confirm('Move ' + n + ' item(s) to warehouse?')) { e.preventDefault(); return; }
        inBoothInput.value = '0';
        if (boothIdInput) boothIdInput.value = '';
        boothCodeInput.value = '';
      });

            var topPrintBtn = document.getElementById('top-print-btn');
      if (topPrintBtn) topPrintBtn.addEventListener('click', function(){
        if (printBtn) printBtn.click();
      });
      var topBoothInBtn = document.getElementById('top-booth-in-btn');
      if (topBoothInBtn) topBoothInBtn.addEventListener('click', function(){
        if (inBtn) inBtn.click();
      });
      var printBtn = document.getElementById('print-labels-btn');
      var sheetModal = document.getElementById('label-sheet-modal');
      var sheetSelN = document.getElementById('sheet-sel-n');
      var sheetGrid = document.getElementById('sheet-grid-container');
      var startSlotInput = document.getElementById('bulk-start-slot-input');
      var customSlotsInput = document.getElementById('bulk-custom-slots-input');
      var startSlotNum = document.getElementById('start-slot-num');
      var sheetSummary = document.getElementById('sheet-preview-summary');
      var slotIncBtn = document.getElementById('slot-inc-btn');
      var slotDecBtn = document.getElementById('slot-dec-btn');
      var presetFull = document.getElementById('preset-full');
      var presetHalfBottom = document.getElementById('preset-half-bottom');
      var presetRow2 = document.getElementById('preset-row2');
      var presetRow3 = document.getElementById('preset-row3');
      var presetResume = document.getElementById('preset-resume');
      var presetResumeNum = document.getElementById('preset-resume-num');
      var presetLast = document.getElementById('preset-last');
      var presetLastLabel = document.getElementById('preset-last-label');
      var leftoverBtn = document.getElementById('sel-leftover-sheet');
      var leftoverCount = document.getElementById('leftover-sheet-count');
      var sheetModeHint = document.getElementById('sheet-mode-hint');
      var customToggleBtn = document.getElementById('custom-pick-toggle');
      var confirmPrintSheetBtn = document.getElementById('confirm-print-sheet-btn');

      function updateLeftoverChip() {
        if (!leftoverBtn) return;
        var savedLeft = 0;
        var savedNext = 1;
        try {
          savedLeft = parseInt(localStorage.getItem('booth_labels_left'), 10) || 0;
          savedNext = parseInt(localStorage.getItem('booth_next_label_slot'), 10) || 1;
        } catch(e) {}
        if (savedLeft > 0 && savedLeft < 50 && savedNext >= 2 && savedNext <= 50) {
          leftoverBtn.style.display = 'inline-flex';
          if (leftoverCount) leftoverCount.textContent = String(savedLeft);
          leftoverBtn.title = 'Select next ' + savedLeft + ' items to finish current sheet (starts at #' + savedNext + ')';
        } else {
          leftoverBtn.style.display = 'none';
        }
      }

      function updatePrintHistoryChip() {
        var el = document.getElementById('sheet-print-history');
        if (!el) return;
        var raw = null;
        try { raw = localStorage.getItem('booth_last_print'); } catch (e) {}
        if (!raw) { el.style.display = 'none'; el.textContent = ''; return; }
        var rec;
        try { rec = JSON.parse(raw); } catch (e) { el.style.display = 'none'; return; }
        if (!rec || rec.v !== 1 || typeof rec.count !== 'number' || typeof rec.at !== 'number') {
          el.style.display = 'none';
          return;
        }
        var when = new Date(rec.at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
        var slotPart = '';
        if (rec.custom && rec.slots && rec.slots.length) {
          slotPart = 'custom slots ' + rec.slots.join(', ');
        } else if (typeof rec.startSlot === 'number' && typeof rec.endSlot === 'number') {
          slotPart = 'slots ' + rec.startSlot + '\u2013' + rec.endSlot;
        } else {
          el.style.display = 'none';
          return;
        }
        var line = 'Last print: ' + rec.count + (rec.count === 1 ? ' label' : ' labels') + ' \u00b7 ' + when + ' \u00b7 ' + slotPart + ' \u00b7 ' + (rec.labelsLeft || 0) + ' left';
        if (rec.overflow > 0) line += ' \u00b7 plus ' + rec.overflow + ' on a second sheet';
        el.textContent = line;
        el.style.display = 'block';
      }

      function boothIsMobilePrint() {
        var ua = navigator.userAgent || '';
        return /Android|iPhone|iPad|iPod/i.test(ua);
      }

      function boothPdfFilename(res) {
        var cd = res.headers.get('content-disposition') || '';
        var m = /filename\*?=(?:UTF-8'')?["']?([^"';]+)/i.exec(cd);
        if (m && m[1]) {
          try { return decodeURIComponent(m[1].replace(/"/g, '')); } catch (e) { return m[1].replace(/"/g, ''); }
        }
        var d = new Date();
        function pad(n) { return n < 10 ? '0' + n : String(n); }
        return 'booth-labels-' + d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + '-' + pad(d.getHours()) + pad(d.getMinutes()) + pad(d.getSeconds()) + '.pdf';
      }

      function boothDownloadBlob(blob, filename) {
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = filename || 'booth-labels.pdf';
        a.rel = 'noopener';
        document.body.appendChild(a);
        a.click();
        a.remove();
        return url;
      }

      function boothPrintPdfBlob(blob, url, filename, onDone) {
        var done = false;
        var finish = function() {
          if (done) return;
          done = true;
          window.removeEventListener('afterprint', finish);
          setTimeout(function() {
            try { URL.revokeObjectURL(url); } catch (e) {}
            var wrap = document.getElementById('sheet-phone-print-wrap');
            if (wrap) wrap.style.display = 'none';
            var openBtn = document.getElementById('sheet-phone-open-btn');
            if (openBtn) openBtn.onclick = null;
            if (onDone) onDone();
          }, 0);
        };

        if (boothIsMobilePrint()) {
          var wrap = document.getElementById('sheet-phone-print-wrap');
          var openBtn = document.getElementById('sheet-phone-open-btn');
          if (wrap) wrap.style.display = 'block';
          if (openBtn) {
            openBtn.onclick = function() {
              var w = window.open(url, '_blank');
              if (!w) alert('PDF is in Downloads. Open it and tap Print.');
              finish();
            };
          }
          setTimeout(finish, 30000);
          return;
        }

        var frame = document.getElementById('label-pdf-print-frame');
        if (!frame) {
          window.open(url, '_blank');
          setTimeout(finish, 2000);
          return;
        }

        frame.onload = function() {
          try {
            var cw = frame.contentWindow;
            if (!cw) throw new Error('no frame');
            window.addEventListener('afterprint', finish);
            requestAnimationFrame(function() {
              try {
                cw.focus();
                cw.print();
              } catch (e) {
                window.open(url, '_blank');
              }
              setTimeout(finish, 30000);
            });
          } catch (e) {
            window.open(url, '_blank');
            setTimeout(finish, 2000);
          }
        };
        frame.src = url;
      }

      var currentStartSlot = 1;
      var customSlotSet = [];
      var isCustomPick = false;

      function renderSheetGrid(n) {
        if (!sheetGrid) return;
        sheetGrid.innerHTML = '';
        var totalLabels = 50;
        var endSlot = currentStartSlot + n - 1;

        for (var i = 1; i <= totalLabels; i++) {
          var cell = document.createElement('div');
          cell.setAttribute('data-slot', String(i));
          cell.style.aspectRatio = '1.35 / 1';
          cell.style.borderRadius = '6px';
          cell.style.display = 'flex';
          cell.style.flexDirection = 'column';
          cell.style.alignItems = 'center';
          cell.style.justifyContent = 'center';
          cell.style.fontSize = '10px';
          cell.style.fontWeight = '700';
          cell.style.cursor = 'pointer';
          cell.style.userSelect = 'none';
          cell.style.transition = 'all 0.12s ease';

          var isFilled = false;
          var itemNum = 0;
          if (isCustomPick) {
            var idx = customSlotSet.indexOf(i);
            if (idx !== -1) {
              isFilled = true;
              itemNum = idx + 1;
            }
          } else {
            if (i >= currentStartSlot && i <= endSlot) {
              isFilled = true;
              itemNum = (i - currentStartSlot + 1);
            }
          }

          if (isFilled) {
            cell.style.background = 'var(--brand)';
            cell.style.color = '#fff';
            cell.style.border = '1px solid var(--brand-dark)';
            cell.style.boxShadow = '0 1px 2px rgba(37,99,235,0.3)';
            cell.innerHTML = '<span style="font-size:11px;line-height:1;font-weight:800">#' + i + '</span><span style="font-size:7.5px;color:var(--pastel-sky);font-weight:700;line-height:1">#' + itemNum + '</span>';
          } else if (!isCustomPick && i < currentStartSlot) {
            cell.style.background = 'var(--bg-subtle)';
            cell.style.color = 'var(--muted)';
            cell.style.border = '1px dashed var(--line)';
            cell.innerHTML = '<span style="font-size:10px;line-height:1;font-weight:700">#' + i + '</span><span style="font-size:7px;color:var(--danger);font-weight:800;letter-spacing:0.3px;line-height:1">USED</span>';
          } else {
            cell.style.background = 'var(--card)';
            cell.style.color = 'var(--muted)';
            cell.style.border = '1px solid var(--line)';
            cell.innerHTML = '<span style="font-size:10px;line-height:1">#' + i + '</span><span style="font-size:7px;color:var(--ok);font-weight:700;line-height:1">BLANK</span>';
          }

          cell.onclick = (function(slotNum){
            return function(){
              if (isCustomPick) {
                var pos = customSlotSet.indexOf(slotNum);
                if (pos !== -1) {
                  customSlotSet.splice(pos, 1);
                } else {
                  if (customSlotSet.length < n) {
                    customSlotSet.push(slotNum);
                    customSlotSet.sort(function(a,b){ return a - b; });
                  } else {
                    alert('All ' + n + ' items are already assigned to slots. Click a blue slot to unassign it first.');
                  }
                }
              } else {
                currentStartSlot = slotNum;
                if (startSlotNum) startSlotNum.value = String(slotNum);
              }
              renderSheetGrid(n);
            };
          })(i);

          sheetGrid.appendChild(cell);
        }

        if (sheetSummary) {
          if (isCustomPick) {
            sheetSummary.textContent = 'Custom slots chosen: ' + customSlotSet.length + ' of ' + n + ' (' + (customSlotSet.length ? customSlotSet.join(', ') : 'none') + ')';
          } else {
            var onSheet1 = Math.min(n, Math.max(0, totalLabels - currentStartSlot + 1));
            var overflow = n - onSheet1;
            if (overflow > 0) {
              sheetSummary.textContent = 'Sheet 1: items 1–' + onSheet1 + ' (slots ' + currentStartSlot + '–50). Overflow: ' + overflow + ' item(s) on Sheet 2 starting at #1.';
            } else {
              sheetSummary.textContent = 'Page 1: items 1–' + n + ' will print in slots ' + currentStartSlot + '–' + endSlot + '. Slots 1–' + (currentStartSlot - 1) + ' left blank.';
            }
          }
        }
      }

      function openLabelSheetModal(opts) {
        var n = boxes().filter(function(b){ return b.checked; }).length;
        if (!n) { alert('Select at least one item first.'); return; }
        if (sheetSelN) sheetSelN.textContent = String(n);

        var savedNext = 1;
        var savedPreset = '';
        try {
          savedNext = parseInt(localStorage.getItem('booth_next_label_slot'), 10) || 1;
          savedPreset = localStorage.getItem('booth_last_preset') || '';
        } catch(e) {}

        if (presetResume) {
          if (savedNext >= 2 && savedNext <= 50) {
            presetResume.style.display = 'inline-flex';
            if (presetResumeNum) presetResumeNum.textContent = String(savedNext);
            presetResume.onclick = function() {
              currentStartSlot = savedNext;
              if (startSlotNum) startSlotNum.value = String(savedNext);
              isCustomPick = false;
              if (customToggleBtn) customToggleBtn.textContent = 'Mode: Start pos';
              if (sheetModeHint) sheetModeHint.textContent = 'Resumed: slots 1–' + (savedNext - 1) + ' used, starting at #' + savedNext;
              renderSheetGrid(n);
            };
          } else {
            presetResume.style.display = 'none';
          }
        }

        if (presetLast && savedPreset) {
          var pLabel = '';
          var pAction = null;
          if (savedPreset === 'half') {
            pLabel = 'Half Sheet (#26)';
            pAction = function() { if (presetHalfBottom) presetHalfBottom.click(); };
          } else if (savedPreset === 'row2') {
            pLabel = 'Row 2 (#6)';
            pAction = function() { if (presetRow2) presetRow2.click(); };
          } else if (savedPreset === 'row3') {
            pLabel = 'Row 3 (#11)';
            pAction = function() { if (presetRow3) presetRow3.click(); };
          } else if (savedPreset === 'resume' && savedNext >= 2 && savedNext <= 50) {
            pLabel = 'Resume (#' + savedNext + ')';
            pAction = function() { if (presetResume) presetResume.click(); };
          } else if (savedPreset === 'full') {
            pLabel = 'Full Sheet (#1)';
            pAction = function() { if (presetFull) presetFull.click(); };
          }
          if (pLabel && pAction) {
            presetLast.style.display = 'inline-flex';
            if (presetLastLabel) presetLastLabel.textContent = pLabel;
            presetLast.onclick = pAction;
          } else {
            presetLast.style.display = 'none';
          }
        } else if (presetLast) {
          presetLast.style.display = 'none';
        }

        if (opts && opts.autoResume === true && savedNext >= 2 && savedNext <= 50) {
          currentStartSlot = savedNext;
          if (startSlotNum) startSlotNum.value = String(savedNext);
          if (sheetModeHint) sheetModeHint.textContent = 'Auto-resumed: slots 1–' + (savedNext - 1) + ' used, starting at #' + savedNext;
        } else {
          currentStartSlot = 1;
          if (startSlotNum) startSlotNum.value = '1';
          if (sheetModeHint) sheetModeHint.textContent = 'Full sheet: printing starts at slot #1';
        }
        isCustomPick = false;
        customSlotSet = [];
        if (customToggleBtn) customToggleBtn.textContent = 'Mode: Start pos';
        renderSheetGrid(n);
        updatePrintHistoryChip();
        var phoneWrap = document.getElementById('sheet-phone-print-wrap');
        if (phoneWrap) phoneWrap.style.display = 'none';
        if (sheetModal) sheetModal.style.display = 'flex';
      }

      if (slotIncBtn) slotIncBtn.onclick = function(){
        var n = boxes().filter(function(b){ return b.checked; }).length;
        if (currentStartSlot < 50) {
          currentStartSlot++;
          if (startSlotNum) startSlotNum.value = String(currentStartSlot);
          isCustomPick = false;
          if (customToggleBtn) customToggleBtn.textContent = 'Mode: Start pos';
          renderSheetGrid(n);
        }
      };

      if (slotDecBtn) slotDecBtn.onclick = function(){
        var n = boxes().filter(function(b){ return b.checked; }).length;
        if (currentStartSlot > 1) {
          currentStartSlot--;
          if (startSlotNum) startSlotNum.value = String(currentStartSlot);
          isCustomPick = false;
          if (customToggleBtn) customToggleBtn.textContent = 'Mode: Start pos';
          renderSheetGrid(n);
        }
      };

      if (startSlotNum) startSlotNum.onchange = function(){
        var val = parseInt(startSlotNum.value, 10);
        if (isNaN(val) || val < 1) val = 1;
        if (val > 50) val = 50;
        currentStartSlot = val;
        startSlotNum.value = String(val);
        isCustomPick = false;
        if (customToggleBtn) customToggleBtn.textContent = 'Mode: Start pos';
        var n = boxes().filter(function(b){ return b.checked; }).length;
        renderSheetGrid(n);
      };

      if (presetFull) presetFull.onclick = function(){
        currentStartSlot = 1;
        if (startSlotNum) startSlotNum.value = '1';
        isCustomPick = false;
        if (customToggleBtn) customToggleBtn.textContent = 'Mode: Start pos';
        if (sheetModeHint) sheetModeHint.textContent = 'Full sheet: printing starts at slot #1';
        var n = boxes().filter(function(b){ return b.checked; }).length;
        renderSheetGrid(n);
      };

      if (presetHalfBottom) presetHalfBottom.onclick = function(){
        currentStartSlot = 26;
        if (startSlotNum) startSlotNum.value = '26';
        isCustomPick = false;
        if (customToggleBtn) customToggleBtn.textContent = 'Mode: Start pos';
        if (sheetModeHint) sheetModeHint.textContent = 'Half sheet preset: top half (1–25) used, printing on bottom half (26–50)';
        var n = boxes().filter(function(b){ return b.checked; }).length;
        renderSheetGrid(n);
      };

      if (presetRow2) presetRow2.onclick = function(){
        currentStartSlot = 6;
        if (startSlotNum) startSlotNum.value = '6';
        isCustomPick = false;
        if (customToggleBtn) customToggleBtn.textContent = 'Mode: Start pos';
        if (sheetModeHint) sheetModeHint.textContent = 'Row 2: slots 1–5 used, starting at #6';
        var n = boxes().filter(function(b){ return b.checked; }).length;
        renderSheetGrid(n);
      };

      if (presetRow3) presetRow3.onclick = function(){
        currentStartSlot = 11;
        if (startSlotNum) startSlotNum.value = '11';
        isCustomPick = false;
        if (customToggleBtn) customToggleBtn.textContent = 'Mode: Start pos';
        if (sheetModeHint) sheetModeHint.textContent = 'Row 3: slots 1–10 used, starting at #11';
        var n = boxes().filter(function(b){ return b.checked; }).length;
        renderSheetGrid(n);
      };

      if (customToggleBtn) customToggleBtn.onclick = function(){
        isCustomPick = !isCustomPick;
        customToggleBtn.textContent = isCustomPick ? 'Mode: Custom slots' : 'Mode: Start pos';
        var n = boxes().filter(function(b){ return b.checked; }).length;
        if (isCustomPick && !customSlotSet.length) {
          customSlotSet = [];
          for (var s = currentStartSlot; s <= Math.min(50, currentStartSlot + n - 1); s++) {
            customSlotSet.push(s);
          }
        }
        renderSheetGrid(n);
      };

      if (confirmPrintSheetBtn) confirmPrintSheetBtn.onclick = function(){
        var checkedBoxes = boxes().filter(function(b){ return b.checked; });
        if (!checkedBoxes.length) { alert('Select at least one item first.'); return; }
        if (form.dataset.printing === '1') return;
        var n = checkedBoxes.length;

        var nextSlot = 1;
        var labelsLeft = 0;
        var chosenPreset = 'full';
        var histStartSlot = currentStartSlot;
        var histEndSlot = currentStartSlot;
        var histOverflow = 0;
        var histCustom = false;
        var histSlots = null;
        var usedCustom = [];

        if (isCustomPick && customSlotSet.length) {
          usedCustom = customSlotSet.slice(0, n);
          var maxUsed = Math.max.apply(null, usedCustom);
          var minUsed = Math.min.apply(null, usedCustom);
          nextSlot = (maxUsed < 50) ? (maxUsed + 1) : 1;
          labelsLeft = (maxUsed < 50) ? (50 - maxUsed) : 0;
          chosenPreset = 'custom';
          histCustom = true;
          histStartSlot = minUsed;
          histEndSlot = maxUsed;
          histSlots = usedCustom;
        } else {
          var totalSlots = (currentStartSlot - 1) + n;
          var lastSlotOnFinalSheet = ((totalSlots - 1) % 50) + 1;
          nextSlot = (lastSlotOnFinalSheet < 50) ? (lastSlotOnFinalSheet + 1) : 1;
          labelsLeft = (lastSlotOnFinalSheet < 50) ? (50 - lastSlotOnFinalSheet) : 0;
          var onSheet1 = Math.min(n, Math.max(0, 50 - currentStartSlot + 1));
          histOverflow = n - onSheet1;
          histStartSlot = currentStartSlot;
          histEndSlot = Math.min(50, currentStartSlot + onSheet1 - 1);

          var savedNextPrev = 1;
          try { savedNextPrev = parseInt(localStorage.getItem('booth_next_label_slot'), 10) || 1; } catch(e) {}
          if (currentStartSlot === savedNextPrev && savedNextPrev > 1) {
            chosenPreset = 'resume';
          } else if (currentStartSlot === 1) {
            chosenPreset = 'full';
          } else if (currentStartSlot === 26) {
            chosenPreset = 'half';
          } else if (currentStartSlot === 6) {
            chosenPreset = 'row2';
          } else if (currentStartSlot === 11) {
            chosenPreset = 'row3';
          } else {
            chosenPreset = 'slot' + currentStartSlot;
          }
        }

        if (startSlotInput) startSlotInput.value = String(currentStartSlot);
        if (customSlotsInput) customSlotsInput.value = isCustomPick ? customSlotSet.join(',') : '';
        var boothSel = document.getElementById('sheet-booth-code-select');
        if (printBoothInput && boothSel) printBoothInput.value = boothSel.value;
        form.action = '/admin/labels.pdf';

        var btnLabel = confirmPrintSheetBtn.textContent || '\ud83d\udda8 Print PDF';
        form.dataset.printing = '1';
        confirmPrintSheetBtn.disabled = true;
        confirmPrintSheetBtn.textContent = 'Preparing\u2026';

        var fd = new FormData(form);
        fetch('/admin/labels.pdf', {
          method: 'POST',
          body: fd,
          credentials: 'same-origin',
          headers: { 'Accept': 'application/pdf' }
        }).then(function(res) {
          var ct = (res.headers.get('content-type') || '').toLowerCase();
          if (!res.ok || ct.indexOf('pdf') === -1) {
            throw new Error('print failed');
          }
          return res.blob().then(function(blob) {
            return { blob: blob, res: res };
          });
        }).then(function(data) {
          try {
            localStorage.setItem('booth_next_label_slot', String(nextSlot));
            localStorage.setItem('booth_labels_left', String(labelsLeft));
            localStorage.setItem('booth_last_preset', chosenPreset);
            var histRec = {
              v: 1,
              count: n,
              at: Date.now(),
              startSlot: histStartSlot,
              endSlot: histEndSlot,
              labelsLeft: labelsLeft,
              nextSlot: nextSlot,
              preset: chosenPreset,
              custom: histCustom,
              overflow: histOverflow
            };
            if (histCustom && histSlots) histRec.slots = histSlots;
            localStorage.setItem('booth_last_print', JSON.stringify(histRec));
          } catch (e) {}

          updateLeftoverChip();
          updatePrintHistoryChip();

          var filename = boothPdfFilename(data.res);
          var url = boothDownloadBlob(data.blob, filename);
          var unlock = function() {
            form.dataset.printing = '';
            confirmPrintSheetBtn.disabled = false;
            confirmPrintSheetBtn.textContent = btnLabel;
          };
          boothPrintPdfBlob(data.blob, url, filename, unlock);
          if (!boothIsMobilePrint() && sheetModal) sheetModal.style.display = 'none';
        }).catch(function() {
          form.dataset.printing = '';
          confirmPrintSheetBtn.disabled = false;
          confirmPrintSheetBtn.textContent = btnLabel;
          form.target = '_blank';
          form.submit();
          if (sheetModal) sheetModal.style.display = 'none';
        });
      };

      if (printBtn) printBtn.addEventListener('click', function(){ openLabelSheetModal(); });

      if (leftoverBtn) {
        leftoverBtn.addEventListener('click', function() {
          var savedLeft = 0;
          var savedNext = 1;
          try {
            savedLeft = parseInt(localStorage.getItem('booth_labels_left'), 10) || 0;
            savedNext = parseInt(localStorage.getItem('booth_next_label_slot'), 10) || 1;
          } catch(e) {}
          if (!savedLeft || savedLeft >= 50 || savedNext < 2) return;
          var all = boxes();
          if (!all.length) { alert('No items available in current stock view.'); return; }
          var countToSelect = Math.min(savedLeft, all.length);
          all.forEach(function(b, idx) {
            b.checked = idx < countToSelect;
          });
          sync();
          if (batchHint) {
            batchHint.textContent = 'Selected ' + countToSelect + ' item(s) to fill remaining ' + savedLeft + ' slots (resuming #' + savedNext + ')';
          }
          openLabelSheetModal({ autoResume: true });
        });
      }

      var soldBtn = document.getElementById('mark-sold-btn');
      if (soldBtn) soldBtn.addEventListener('click', function(e){
        var n = boxes().filter(function(b){ return b.checked; }).length;
        if (!n) { e.preventDefault(); alert('Select at least one item first.'); return; }
        if (!confirm('Mark ' + n + ' item(s) sold? They will leave the public site.')) { e.preventDefault(); return; }
      });

      var initialBoxes = boxes();
      if (batchBtn && !initialBoxes.length) batchBtn.disabled = true;
      if (batchHint) batchHint.textContent = initialBoxes.length ? 'Ready for items 1–' + Math.min(batchSize, initialBoxes.length) + ' · 50 labels = 1 page' : 'No items available';
      sync();
      updateLeftoverChip();
      updatePrintHistoryChip();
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
  protectedSellers?: string[]
  sellerCounts?: Record<string, number>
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
  const s = opts.settings || boothSettingsStore.getStore() || DEFAULT_BOOTH_SETTINGS
  const activeBooths = configuredBooths(s.booths)
  const boothCodes = s.boothCodes.length ? s.boothCodes : DEFAULT_BOOTH_SETTINGS.boothCodes
  const itemBoothId = it ? boothForItem(it) : null
  const defaultSellers: string[] = DEFAULT_SELLERS
  const protectedSellers = opts.protectedSellers && opts.protectedSellers.length ? opts.protectedSellers : PROTECTED_SELLERS
  const sellerCounts = opts.sellerCounts || {}
  const sellers = Array.from(new Set([...defaultSellers, ...opts.sellers])).sort()
  const defaultTypes = [
    'Toy: Plush',
    'Book: Paperback',
    'Book: Hardback',
    'Toy: Pez Dispenser',
    'Toy: Promotional',
    'Clothing: T-Shirt',
    'Home: Kitchen',
    'Home: Wall Decoration',
    'Movie: VHS Tape',
    'Hobbies & Crafts',
    'Toy: Game',
  ]
  const types = Array.from(new Set([...defaultTypes, ...opts.types])).sort()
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
            .map((s, i) => {
              const prot = protectedSellers.includes(s)
              const cnt = sellerCounts[s] ?? 0
              const sel = it ? it.seller === s : i === 0
              return `<label class="seller-chip" data-seller="${esc(s)}" data-protected="${prot ? '1' : '0'}" data-count="${cnt}"><input type="radio" name="seller_chip" value="${esc(s)}" ${sel ? 'checked' : ''} onchange="document.getElementById('seller').value=this.value"/><span>${esc(s)}</span></label>`
            })
            .join('')}
          <button type="button" class="seller-add-btn" id="seller-add-btn" aria-label="Add a new seller or consignor">+ Add</button>
        </div>
        <p class="type-hint">Tap a seller to select it · press &amp; hold a chip to manage · + to add one</p>
        <input class="input" id="seller" name="seller" list="seller-list" value="${esc(it?.seller || sellers[0] || '')}" placeholder="Select above or type seller name/code (e.g. Consignor-1)" />
        <datalist id="seller-list">${sellers.map((s) => `<option value="${esc(s)}"></option>`).join('')}</datalist>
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
        activeBooths.length > 1
          ? `<div class="field">
              <label>Location</label>
              <div class="chip-pick" style="margin-top:6px">
                <label>
                  <input type="radio" name="booth_loc" value="warehouse" ${!it?.in_booth ? 'checked' : ''} />
                  <span>📦 Warehouse</span>
                </label>
                ${activeBooths
                  .map((b) => {
                    const isChecked = !!it?.in_booth && (itemBoothId === b.id || (!itemBoothId && b.id === activeBooths[0]?.id))
                    return `
                  <label>
                    <input type="radio" name="booth_loc" value="${esc(b.id)}" ${isChecked ? 'checked' : ''} />
                    <span>🏪 ${esc(b.name)}</span>
                  </label>
                `
                  })
                  .join('')}
              </div>
            </div>`
          : `<div class="field">
              <div class="toggle-row">
                <div>
                  <strong>In the booth?</strong>
                  <div class="hint" style="margin:0">Show “In booth” badge on the public site</div>
                </div>
                <input type="checkbox" name="in_booth" value="1" ${it ? (it.in_booth ? 'checked' : '') : 'checked'} />
                <input type="hidden" name="booth_id" value="${esc(activeBooths[0]?.id || s.booths[0]?.id || 'main')}" />
              </div>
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
        ? `${
            it!.status === 'sold'
              ? `<p class="sub" style="margin-top:16px;text-align:center">This item is marked sold</p>`
              : `<form method="post" action="/admin/item/${it!.id}/sold" style="margin-top:16px" onsubmit="return confirm('Mark this item sold? It will leave the public site.')">
                  <button class="btn btn-secondary btn-block" type="submit">Mark sold</button>
                </form>`
          }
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

        // After a reassign-and-delete: items moved oldType → newType, old type gone.
        function applyChipReassign(oldType, newType) {
          let targetExists = false;
          let oldPinned = false;
          document.querySelectorAll('.type-chip').forEach((chip) => {
            const t = chip.getAttribute('data-type') || '';
            if (t === newType) targetExists = true;
            if (t === oldType) oldPinned = (chip.getAttribute('data-pinned') === '1');
          });
          if (targetExists) {
            // Merge case: a chip for the new type already exists — just drop the old chip.
            applyChipClear(oldType);
            if (typeField && typeField.value === oldType) typeField.value = newType;
          } else {
            // Reuse the old chip element as the new type's chip (items carry it now).
            applyChipRename(oldType, newType);
          }
          // Her renameItemType transfers the old pin to the new type — mirror it on the chip.
          if (oldPinned) {
            document.querySelectorAll('.type-chip').forEach((chip) => {
              if ((chip.getAttribute('data-type') || '') === newType) chip.setAttribute('data-pinned', '1');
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
              const e = new Error(err);
              e.data = data; // blocked responses carry { blocked: true, count: N }
              throw e;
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
                '<button type="button" class="btn btn-danger" id="tm-clear">🗑 Remove / delete type</button>' +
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
              '<div class="type-manage-rename" id="tm-inuse">' +
                '<p class="hint" style="margin:0 0 10px">This type is on <strong id="tm-inuse-count"></strong> items. Would you like these renamed to something else?</p>' +
                '<label for="tm-inuse-new" style="display:block;font-weight:700;margin-bottom:6px">Rename these items to</label>' +
                '<input class="input" id="tm-inuse-new" list="type-list" value="" />' +
                '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:10px">' +
                  '<button type="button" class="btn btn-ghost" id="tm-inuse-cancel">Cancel</button>' +
                  '<button type="button" class="btn btn-danger" id="tm-inuse-go">Rename items &amp; delete</button>' +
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
          // Type delete (block-warn-reassign):
          // 0 items → clean delete after the confirm. Items carrying the type →
          // the server blocks the delete and we show the "rename these items"
          // panel instead — never a silent clear.
          const showInUsePanel = (count) => {
            const panel = backdrop.querySelector('#tm-inuse');
            const cnt = backdrop.querySelector('#tm-inuse-count');
            if (cnt) cnt.textContent = String(count);
            const input = backdrop.querySelector('#tm-inuse-new');
            if (input && !input.value) {
              const others = [];
              document.querySelectorAll('.type-chip').forEach((chip) => {
                const t = chip.getAttribute('data-type') || '';
                if (t && t !== type) others.push(t);
              });
              others.sort();
              input.value = others[0] || '';
            }
            if (panel) panel.classList.add('open');
            if (input) { input.focus(); input.select(); }
          };
          backdrop.querySelector('#tm-inuse-cancel').addEventListener('click', () => {
            backdrop.querySelector('#tm-inuse').classList.remove('open');
          });
          backdrop.querySelector('#tm-inuse-go').addEventListener('click', () => {
            const newType = String(backdrop.querySelector('#tm-inuse-new').value || '').trim();
            if (!newType) { alert('Enter a Type to rename these items to (or Cancel to keep them as-is).'); return; }
            if (newType === type) { alert('Pick a different Type — these items already have this one.'); return; }
            const goBtn = backdrop.querySelector('#tm-inuse-go');
            goBtn.disabled = true; goBtn.textContent = 'Renaming…';
            postType('/admin/types/delete', 'type=' + encodeURIComponent(type) + '&new_type=' + encodeURIComponent(newType))
              .then((data) => {
                applyChipReassign(type, newType);
                closeSheet();
                showTypeFlash('Type removed — ' + data.n + ' item(s) renamed to “' + newType + '”.', 'ok');
              })
              .catch((err) => {
                goBtn.disabled = false; goBtn.textContent = 'Rename items & delete';
                alert('Could not remove Type: ' + (err && err.message ? err.message : 'network error'));
              });
          });
          backdrop.querySelector('#tm-clear').addEventListener('click', () => {
            if (!confirm('Remove “' + type + '”?\\n\\nItems are never deleted. A type that items still carry will ask you to rename those items first — nothing is cleared silently.')) return;
            const btn = backdrop.querySelector('#tm-clear');
            btn.disabled = true; btn.textContent = 'Removing…';
            postType('/admin/types/delete', 'type=' + encodeURIComponent(type))
              .then(() => {
                applyChipClear(type);
                closeSheet();
                showTypeFlash('Type removed. No items carried it.', 'ok');
              })
              .catch((err) => {
                btn.disabled = false; btn.textContent = '🗑 Remove / delete type';
                const d = err && err.data;
                if (d && d.blocked && typeof d.count === 'number') {
                  showInUsePanel(d.count);
                } else {
                  alert('Could not remove Type: ' + (err && err.message ? err.message : 'network error'));
                }
              });
          });
        }

        // Long-press / right-click a Type chip to rename or clear (no pencil button).
        document.querySelectorAll('.type-chip').forEach((chip) => {
          let timer = null;
          let longPressed = false;
          const type = chip.getAttribute('data-type') || '';
          const pinned = chip.getAttribute('data-pinned') === '1';
          const cancel = () => { if (timer) { clearTimeout(timer); timer = null; } };
          const startHold = () => {
            longPressed = false;
            cancel();
            timer = setTimeout(() => {
              longPressed = true;
              openSheet(type, pinned);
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
            openSheet(type, pinned);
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

      // Long-press a Seller/Consignor chip → sheet with Rename / Remove / Reassign / Cancel.
      // Protected chips (the owner in PROTECTED_SELLERS) render but never get manage behavior.
      (function() {
        const wrap = document.getElementById('seller-chips');
        if (!wrap) return;
        const sellerField = document.getElementById('seller');
        const field = wrap.closest('.field');
        const addBtn = document.getElementById('seller-add-btn');

        function showSellerFlash(msg, kind) {
          if (!field) { alert(msg); return; }
          let el = field.querySelector('.type-flash');
          if (!el) {
            el = document.createElement('div');
            field.insertBefore(el, wrap);
          }
          el.className = 'type-flash ' + (kind || 'ok');
          el.textContent = msg;
        }

        function closeSheet() {
          const existing = document.getElementById('seller-manage');
          if (existing) existing.remove();
        }

        function applySellerRename(oldSeller, newSeller) {
          wrap.querySelectorAll('label.seller-chip[data-seller]').forEach((chip) => {
            if ((chip.getAttribute('data-seller') || '') !== oldSeller) return;
            chip.setAttribute('data-seller', newSeller);
            const input = chip.querySelector('input');
            const span = chip.querySelector('span');
            if (input) input.value = newSeller;
            if (span) span.textContent = newSeller;
          });
          if (sellerField && sellerField.value === oldSeller) sellerField.value = newSeller;
          const list = document.getElementById('seller-list');
          if (list) {
            list.querySelectorAll('option').forEach((opt) => {
              if (opt.value === oldSeller) opt.value = newSeller;
            });
          }
        }

        function removeSellerChip(name) {
          wrap.querySelectorAll('label.seller-chip[data-seller]').forEach((chip) => {
            if ((chip.getAttribute('data-seller') || '') === name) chip.remove();
          });
          if (sellerField && sellerField.value === name) sellerField.value = '';
          const list = document.getElementById('seller-list');
          if (list) {
            list.querySelectorAll('option').forEach((opt) => {
              if (opt.value === name) opt.remove();
            });
          }
        }

        function postSeller(url, body) {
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

        function sheetShell(innerHtml) {
          closeSheet();
          const backdrop = document.createElement('div');
          backdrop.id = 'seller-manage';
          backdrop.className = 'type-manage-backdrop';
          const sheet = document.createElement('div');
          sheet.className = 'type-manage-sheet';
          sheet.setAttribute('role', 'dialog');
          sheet.setAttribute('aria-modal', 'true');
          sheet.innerHTML = innerHtml;
          backdrop.appendChild(sheet);
          document.body.appendChild(backdrop);
          backdrop.addEventListener('click', (e) => { if (e.target === backdrop) closeSheet(); });
          document.addEventListener('keydown', function onEsc(e) {
            if (e.key === 'Escape') { closeSheet(); document.removeEventListener('keydown', onEsc); }
          });
          return backdrop;
        }

        function reassignPanelHtml(seller) {
          const others = Array.prototype.filter.call(
            wrap.querySelectorAll('label.seller-chip[data-seller]'),
            (chip) => (chip.getAttribute('data-seller') || '') !== seller
          ).map((chip) => chip.getAttribute('data-seller') || '');
          if (!others.length) return '<p class="hint">No other seller to move these items to — add one with the + button first.</p>';
          return '<label for="sm-target" style="display:block;font-weight:700;margin-bottom:6px">Move items to</label>' +
            '<select class="input" id="sm-target">' +
              others.map((s) => '<option value="' + s.replace(/"/g,'&quot;') + '">' + s.replace(/</g,'&lt;') + '</option>').join('') +
            '</select>' +
            '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:10px">' +
              '<button type="button" class="btn btn-ghost" id="sm-reassign-cancel">Back</button>' +
              '<button type="button" class="btn btn-primary" id="sm-reassign-go">Move items</button>' +
            '</div>';
        }

        function wireReassignPanel(backdrop, seller) {
          const cancelBtn = backdrop.querySelector('#sm-reassign-cancel');
          if (cancelBtn) cancelBtn.addEventListener('click', () => {
            const panel = backdrop.querySelector('#sm-reassign-panel');
            if (panel) panel.classList.remove('open');
            const warn = backdrop.querySelector('#sm-warn');
            if (warn) warn.classList.add('open');
          });
          const goBtn = backdrop.querySelector('#sm-reassign-go');
          if (!goBtn) return;
          goBtn.addEventListener('click', () => {
            const target = String((backdrop.querySelector('#sm-target') || {}).value || '').trim();
            if (!target) { alert('Pick a seller to move the items to.'); return; }
            goBtn.disabled = true; goBtn.textContent = 'Moving…';
            postSeller('/admin/sellers/reassign', 'old_seller=' + encodeURIComponent(seller) + '&new_seller=' + encodeURIComponent(target))
              .then((data) => {
                removeSellerChip(seller);
                if (sellerField && !sellerField.value) sellerField.value = target;
                closeSheet();
                showSellerFlash('Moved ' + data.n + ' item(s) to ' + target + '. Seller "' + seller + '" removed.', 'ok');
              })
              .catch((err) => {
                goBtn.disabled = false; goBtn.textContent = 'Move items';
                alert('Could not reassign: ' + (err && err.message ? err.message : 'network error'));
              });
          });
        }

        function openSheet(seller, count) {
          const escName = seller.replace(/</g,'&lt;');
          const backdrop = sheetShell(
            '<h2 id="sm-title">Seller: ' + escName + '</h2>' +
            '<p class="hint">Items, photos, and prices stay. This only changes the seller label.</p>' +
            '<div class="actions">' +
              '<button type="button" class="btn btn-primary" id="sm-edit">✏️ Edit / rename</button>' +
              '<button type="button" class="btn btn-danger" id="sm-remove">🗑 Remove seller' + (count ? ' (' + count + ' item' + (count === 1 ? '' : 's') + ')' : '') + '</button>' +
              '<button type="button" class="btn btn-ghost" id="sm-reassign">⇄ Reassign items to…</button>' +
              '<button type="button" class="btn btn-ghost" id="sm-cancel">Cancel</button>' +
            '</div>' +
            '<div class="type-manage-rename" id="sm-warn"></div>' +
            '<div class="type-manage-rename" id="sm-rename">' +
              '<label for="sm-new" style="display:block;font-weight:700;margin-bottom:6px">Corrected name</label>' +
              '<input class="input" id="sm-new" value="' + seller.replace(/"/g,'&quot;') + '" />' +
              '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:10px">' +
                '<button type="button" class="btn btn-ghost" id="sm-rename-cancel">Back</button>' +
                '<button type="button" class="btn btn-primary" id="sm-rename-save">Save rename</button>' +
              '</div>' +
            '</div>' +
            '<div class="type-manage-rename" id="sm-reassign-panel"></div>'
          );
          backdrop.querySelector('#sm-cancel').addEventListener('click', closeSheet);
          backdrop.querySelector('#sm-edit').addEventListener('click', () => {
            backdrop.querySelector('#sm-rename').classList.add('open');
            const input = backdrop.querySelector('#sm-new');
            input.focus(); input.select();
          });
          backdrop.querySelector('#sm-rename-cancel').addEventListener('click', () => {
            backdrop.querySelector('#sm-rename').classList.remove('open');
          });
          backdrop.querySelector('#sm-rename-save').addEventListener('click', () => {
            const newSeller = String(backdrop.querySelector('#sm-new').value || '').trim();
            if (!newSeller) { alert('Enter a seller name.'); return; }
            if (newSeller === seller) { closeSheet(); return; }
            const btn = backdrop.querySelector('#sm-rename-save');
            btn.disabled = true; btn.textContent = 'Saving…';
            postSeller('/admin/sellers/rename', 'old_seller=' + encodeURIComponent(seller) + '&new_seller=' + encodeURIComponent(newSeller))
              .then((data) => {
                applySellerRename(seller, newSeller);
                closeSheet();
                showSellerFlash('Seller renamed on ' + data.n + ' item(s). Form kept open.', 'ok');
              })
              .catch((err) => {
                btn.disabled = false; btn.textContent = 'Save rename';
                alert('Could not rename seller: ' + (err && err.message ? err.message : 'network error'));
              });
          });
          backdrop.querySelector('#sm-reassign').addEventListener('click', () => {
            const panel = backdrop.querySelector('#sm-reassign-panel');
            panel.innerHTML = reassignPanelHtml(seller);
            panel.classList.add('open');
            wireReassignPanel(backdrop, seller);
          });
          backdrop.querySelector('#sm-remove').addEventListener('click', () => {
            if (count > 0) {
              // Blocked: items still carry this seller. Warn + offer the reassign flow.
              const warn = backdrop.querySelector('#sm-warn');
              warn.innerHTML = '<p class="hint" style="margin:0 0 10px;color:var(--danger)">Blocked — "' + escName + '" still has ' + count + ' item' + (count === 1 ? '' : 's') + '. Move them to another seller first, then remove.</p>' +
                '<button type="button" class="btn btn-primary" id="sm-warn-reassign">⇄ Reassign items to…</button>';
              warn.classList.add('open');
              backdrop.querySelector('#sm-warn-reassign').addEventListener('click', () => {
                warn.classList.remove('open');
                const panel = backdrop.querySelector('#sm-reassign-panel');
                panel.innerHTML = reassignPanelHtml(seller);
                panel.classList.add('open');
                wireReassignPanel(backdrop, seller);
              });
              return;
            }
            if (!confirm('Remove seller "' + seller + '" from your list? Items are not deleted — only the name stops showing as a chip.')) return;
            const btn = backdrop.querySelector('#sm-remove');
            btn.disabled = true; btn.textContent = 'Removing…';
            postSeller('/admin/sellers/delete', 'name=' + encodeURIComponent(seller))
              .then(() => {
                removeSellerChip(seller);
                closeSheet();
                showSellerFlash('Seller "' + seller + '" removed.', 'ok');
              })
              .catch((err) => {
                btn.disabled = false; btn.textContent = '🗑 Remove seller';
                alert('Could not remove seller: ' + (err && err.message ? err.message : 'network error'));
              });
          });
          const firstBtn = backdrop.querySelector('#sm-edit');
          if (firstBtn) firstBtn.focus();
        }

        function openAddSheet() {
          const backdrop = sheetShell(
            '<h2 id="sm-title">Add a seller / consignor</h2>' +
            '<p class="hint">The name joins your seller list right away and is usable on this item.</p>' +
            '<div class="type-manage-rename open" id="sm-add" style="display:block">' +
              '<label for="sm-name" style="display:block;font-weight:700;margin-bottom:6px">Name</label>' +
              '<input class="input" id="sm-name" placeholder="e.g. Consignor-1" />' +
              '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:10px">' +
                '<button type="button" class="btn btn-ghost" id="sm-cancel">Cancel</button>' +
                '<button type="button" class="btn btn-primary" id="sm-add-save">Add seller</button>' +
              '</div>' +
            '</div>'
          );
          backdrop.querySelector('#sm-cancel').addEventListener('click', closeSheet);
          const nameInput = backdrop.querySelector('#sm-name');
          nameInput.focus();
          const add = () => {
            const name = String(nameInput.value || '').trim();
            if (!name) { alert('Enter a seller name.'); return; }
            const btn = backdrop.querySelector('#sm-add-save');
            btn.disabled = true; btn.textContent = 'Adding…';
            postSeller('/admin/sellers/add', 'name=' + encodeURIComponent(name))
              .then((data) => {
                closeSheet();
                const chip = addSellerChip(data.seller);
                if (chip) selectChip(chip);
                if (data.dup) showSellerFlash('"' + data.seller + '" is already on your list — selected it.', 'ok');
                else showSellerFlash('Seller "' + data.seller + '" added to your list.', 'ok');
              })
              .catch((err) => {
                btn.disabled = false; btn.textContent = 'Add seller';
                alert('Could not add seller: ' + (err && err.message ? err.message : 'network error'));
              });
          };
          backdrop.querySelector('#sm-add-save').addEventListener('click', add);
          nameInput.addEventListener('keydown', (event) => {
            if (event.key === 'Enter') { event.preventDefault(); add(); }
          });
        }

        function selectChip(label) {
          const input = label && label.querySelector('input');
          if (!input) return;
          input.checked = true;
          if (sellerField) sellerField.value = input.value;
        }

        function addSellerChip(name) {
          const existing = Array.prototype.find.call(
            wrap.querySelectorAll('label.seller-chip[data-seller]'),
            (chip) => (chip.getAttribute('data-seller') || '') === name
          );
          if (existing) return existing;
          const label = document.createElement('label');
          label.className = 'seller-chip';
          label.setAttribute('data-seller', name);
          label.setAttribute('data-protected', '0');
          label.setAttribute('data-count', '0');
          const input = document.createElement('input');
          input.type = 'radio'; input.name = 'seller_chip'; input.value = name;
          input.addEventListener('change', () => { if (sellerField) sellerField.value = name; });
          const span = document.createElement('span');
          span.textContent = name;
          label.appendChild(input);
          label.appendChild(span);
          wrap.insertBefore(label, addBtn);
          wireHold(label);
          const list = document.getElementById('seller-list');
          if (list) { const opt = document.createElement('option'); opt.value = name; list.appendChild(opt); }
          return label;
        }

        function wireHold(chip) {
          let timer = null;
          let longPressed = false;
          const seller = chip.getAttribute('data-seller') || '';
          const count = Number(chip.getAttribute('data-count') || 0);
          const cancel = () => { if (timer) { clearTimeout(timer); timer = null; } };
          const startHold = () => {
            longPressed = false;
            cancel();
            timer = setTimeout(() => {
              longPressed = true;
              openSheet(seller, count);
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
            openSheet(seller, count);
          });
          chip.addEventListener('click', (event) => {
            if (longPressed) { event.preventDefault(); event.stopPropagation(); longPressed = false; }
          }, true);
          const radio = chip.querySelector('input');
          if (radio) {
            radio.addEventListener('keydown', (event) => {
              if (event.key === 'Enter' && event.shiftKey) {
                event.preventDefault();
                openSheet(seller, count);
              }
            });
          }
          chip.title = 'Tap to select · press & hold to manage';
          chip.setAttribute('aria-label', seller + ' (press and hold, or Shift+Enter when focused, to manage)');
        }

        // Owner chip (PROTECTED_SELLERS) renders but is never renamable/deletable — no manage behavior.
        wrap.querySelectorAll('label.seller-chip[data-seller]').forEach((chip) => {
          if (chip.getAttribute('data-protected') === '1') {
            chip.title = 'Tap to select';
            return;
          }
          wireHold(chip);
        });

        if (addBtn) addBtn.addEventListener('click', openAddSheet);
      })();

      const form = document.getElementById('item-form');
      let submitting = false;
      let submitTimer = null;

      function resetSubmitLatch() {
        submitting = false;
        if (submitTimer) { clearTimeout(submitTimer); submitTimer = null; }
        form?.querySelectorAll('button[type="submit"]').forEach((b) => {
          if (b.getAttribute('data-saving') === '1') {
            b.textContent = b.getAttribute('data-label') || b.textContent;
            b.removeAttribute('data-saving');
            b.removeAttribute('data-label');
          }
          b.disabled = false;
        });
      }

      // Stuck-latch self-heal: if a save never completes (frozen net stack,
      // Android freezing the tab mid-submit), re-enable after 12s...
      window.addEventListener('focus', resetSubmitLatch, { passive: true });
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') resetSubmitLatch();
      });

      function priceError(msg) {
        const priceField = document.getElementById('price');
        const existing = document.getElementById('price-err');
        if (existing) existing.remove();
        if (!msg || !priceField) return;
        const p = document.createElement('p');
        p.id = 'price-err';
        p.style.cssText = 'color:var(--danger);font-size:.82rem;font-weight:600;margin-top:6px';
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
        submitTimer = setTimeout(resetSubmitLatch, 12000);
        form.querySelectorAll('button[type="submit"]').forEach((b) => {
          if (b === e.submitter) {
            b.setAttribute('data-label', b.textContent);
            b.setAttribute('data-saving', '1');
            b.textContent = 'Saving…';
          }
          b.disabled = true;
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
  bySeller: Record<string, { count: number; gross: number; fee:number }>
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
          const comm = v.fee
          const net = gross - comm
          return `<a class="tile" href="/admin/payouts?month=${encodeURIComponent(month)}&seller=${encodeURIComponent(s)}" style="min-height:auto;padding:12px 14px;color:inherit;text-decoration:none">
            <div style="display:flex;justify-content:space-between;align-items:center">
              <div class="label" style="font-size:1.05rem;font-weight:700">Seller: ${esc(s)}</div>
              <span class="badge" style="background:var(--brand);color:var(--card)">${v.count} sold</span>
            </div>
            <div style="display:flex;justify-content:space-between;align-items:baseline;flex-wrap:wrap;gap:4px;margin-top:4px">
              <span style="font-size:.85rem;color:var(--muted)">Gross ${formatMoney(gross)} · Fee -${formatMoney(comm)}</span>
              <strong style="color:var(--brand)">Net ${formatMoney(net)} ➔</strong>
            </div>
            <div style="font-size:.75rem;color:var(--brand);margin-top:2px">Tap to view payout slip &amp; mark paid</div>
          </a>`
        })
        .join('')
    : '<div class="empty">No sales for this period</div>'

  const body = `
    <h1 class="h1">Sold</h1>
    <p class="sub">Fees use each booth’s saved commission.</p>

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
    <div style="background:var(--card-bg, var(--card));border:1px solid var(--border);border-radius:12px;padding:14px;margin-bottom:16px">
      <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:10px;flex-wrap:wrap;gap:4px">
        <h2 style="font-size:1.05rem;font-weight:700;margin:0">
          ${isAllTime ? '📊 All-Time Sales' : `📅 ${esc(periodLabel)} Payout`}
        </h2>
        <span style="font-size:.8rem;color:var(--muted)">After mall fees</span>
      </div>
      <div class="stat-row">
        <div class="stat"><div class="k">Items</div><div class="v">${monthStats.count}</div></div>
        <div class="stat"><div class="k">Gross</div><div class="v">${formatMoney(monthStats.gross)}</div></div>
        <div class="stat"><div class="k">Net</div><div class="v" style="color:var(--brand, var(--brand));font-weight:700">${formatMoney(monthStats.net)}</div></div>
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
        ? `<div style="background:var(--bg-subtle, var(--bg-subtle));border:1px dashed var(--border);border-radius:10px;padding:12px 14px;margin-bottom:16px">
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
              <div>
                <div style="font-size:.75rem;color:var(--muted);font-weight:700;letter-spacing:.05em">ALL-TIME GRAND TOTAL</div>
                <div style="font-size:1rem;font-weight:700">${totalStats.count} items · ${formatMoney(totalStats.gross)} gross</div>
              </div>
              <div style="text-align:right">
                <div style="font-size:.75rem;color:var(--muted);font-weight:700;letter-spacing:.05em">NET TOTAL</div>
                <div style="font-size:1rem;font-weight:700;color:var(--brand, var(--brand))">${formatMoney(totalStats.net)}</div>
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
      <a class="tile" href="/admin/settings" style="min-height:auto;border:2px solid var(--brand)"><div class="label">⚙️ Booth settings</div><div class="hint">Logo, booth numbers, GoAntiquing login, inquire phone, QR</div></a>
      <a class="tile" href="/" style="min-height:auto"><div class="label">Public storefront</div><div class="hint">What shoppers see</div></a>
      <a class="tile" href="/admin/expenses" style="min-height:auto;border:2px solid var(--brand);background:var(--pastel-mint)"><div class="label" style="color:var(--brand);font-weight:800">🧾 Booth expenses</div><div class="hint" style="color:var(--brand)">Paint, tubs, supplies and travel logs</div></a>
      <a class="tile" href="/admin/pnl" style="min-height:auto;border:2px solid var(--brand);background:var(--pastel-mint)"><div class="label" style="color:var(--brand);font-weight:800">📊 Profit &amp; Loss / Taxes</div><div class="hint" style="color:var(--brand)">Monthly cash flow · Booth expenses · Mileage log</div></a>
      <a class="tile" href="/admin/payouts" style="min-height:auto"><div class="label">💰 Seller payouts</div><div class="hint">Per-seller commission &amp; net by month</div></a>
      <a class="tile" href="/admin/export.csv" style="min-height:auto"><div class="label">Export CSV</div><div class="hint">All items as spreadsheet</div></a>
      <a class="tile" href="/admin/backups" style="min-height:auto"><div class="label">Download backups</div><div class="hint">Records and photo batches</div></a>
      <a class="tile" href="/admin/qr" style="min-height:auto"><div class="label">Booth QR code</div><div class="hint">Link shoppers to the site</div></a>
      <a class="tile" href="/admin/help" style="min-height:auto"><div class="label">❓ Help</div><div class="hint">How to add, print, mark sold + order labels</div></a>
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
export function helpPage(): string {
  const body = `
    <h1 class="h1">Help</h1>
    <div class="list">
      <div class="tile" style="min-height:auto">
        <div class="label">➕ Add an item</div>
        <div class="hint">Tap ➕ at the bottom → photo, name, price → Save. The item number (SKU) is automatic.</div>
      </div>
      <div class="tile" style="min-height:auto">
        <div class="label">🖨 Print labels</div>
        <div class="hint">Stock → pick items → Print labels. Use Spartan R004 sheets (1.5&quot; × 1&quot;, 50 per page) — <a href="https://a.co/d/0heUkFCp" target="_blank" rel="noopener">order sheets on Amazon</a>. Print at 100% / Actual Size.</div>
      </div>
      <div class="tile" style="min-height:auto">
        <div class="label">✓ Mark sold</div>
        <div class="hint">Tap the item → Mark sold. It leaves the public site but stays in your records for reports.</div>
      </div>
      <div class="tile" style="min-height:auto">
        <div class="label">🔔 Sold alerts</div>
        <div class="hint">More → Enable sold alerts → Send test. Do it once on your phone and you get a buzz when something sells.</div>
      </div>
      <div class="tile" style="min-height:auto">
        <div class="label">💾 Backups</div>
        <div class="hint">More → Download backups, every now and then. If it ever says photo storage is almost full, save a backup first.</div>
      </div>
      <div class="tile" style="min-height:auto">
        <div class="label">🔑 Forgot password?</div>
        <div class="hint">Ask Joe to reset it. Nothing is lost — items, photos and settings all stay put.</div>
      </div>
    </div>
  `
  return layout({ title: 'Help', body, admin: true, activeNav: 'more' })
}

export function loginPage(error?: string): string {
  const body = `
    <div class="login-card">
      <h1 class="h1">Admin login</h1>
      <p class="sub">Booth admin portal. Stays signed in 30 days.</p>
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
  const shop = boothSettingsStore.getStore() || DEFAULT_BOOTH_SETTINGS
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
      <img src="${esc(brandLogoUrl(shop))}" alt="Logo" style="width:84px;height:84px;border-radius:50%;object-fit:cover;flex-shrink:0;box-shadow:0 4px 14px rgba(0,0,0,0.1);" />
      <div>
        <h1 class="h1" style="margin:0 0 4px;font-size:1.75rem;">${esc(shop.siteName)}</h1>
        <p class="sub" style="margin:0;line-height:1.35;">${esc(shop.tagline || shop.siteName)}</p>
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
                ${img ? `<img class="img" src="${esc(img)}" alt="" loading="lazy" />` : `<div class="img ph">No photo yet</div>`}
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
    <p class="footer-note">${opts.items.length} items · Prices set by the vendor. In-booth purchases go through the mall.</p>
  `
  return layout({ title: 'Shop', body, admin: false, wide: true })
}

export function publicItem(item: Item, backHref: string = '/'): string {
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
            <a class="btn btn-primary btn-lg btn-block" href="${smsInquireHref((boothSettingsStore.getStore() || DEFAULT_BOOTH_SETTINGS).inquirePhone, `Hi! I'm interested in "${item.name}" (SKU ${item.sku ?? item.id}) listed at ${formatMoney(item.price_cents)}.`) }">Text to inquire</a>
      <p class="footer-note" style="margin-top:8px">${esc((boothSettingsStore.getStore() || DEFAULT_BOOTH_SETTINGS).pickupNote)}</p>
    </div>
  `
  return layout({ title: item.name, body, admin: false })
}

export function qrPage(publicUrl: string): string {
  const qr = `https://api.qrserver.com/v1/create-qr-code/?size=320x320&data=${encodeURIComponent(publicUrl)}`
  const body = `
    <h1 class="h1">Booth QR</h1>
    <p class="sub">Print this and put it on your booth sign.</p>
    <div style="background:var(--card);border-radius:16px;padding:24px;text-align:center;border:1px solid var(--line)">
      <img src="${esc(qr)}" alt="QR code" width="280" height="280" style="margin:0 auto" />
      <p style="margin-top:12px;word-break:break-all;font-weight:600">${esc(publicUrl)}</p>
    </div>
    <a class="btn btn-secondary btn-block" style="margin-top:16px" href="${esc(publicUrl)}" target="_blank">Open public site</a>
  `
  return layout({ title: 'QR code', body, admin: true, activeNav: 'more' })
}
export interface ExpensesPageOpts {
  expenses: BoothExpense[]
  months: string[]
  month: string
  sellers: string[]
  flash?: { type: 'ok' | 'err' | 'info'; msg: string } | null
  saved?: string
}

export function expensesPage(opts: ExpensesPageOpts): string {
  const { expenses, months, month, sellers } = opts
  const periodLabel = month ? monthLabel(month) : 'All-time'
  const totalCents = expenses.reduce((sum, e) => sum + e.amount_cents, 0)
  const totalHours = expenses.reduce((sum, e) => sum + (e.hours || 0), 0)
  const byPerson: Record<string, number> = {}
  for (const e of expenses) {
    if (e.hours > 0) {
      const who = e.person || 'Unlabeled'
      byPerson[who] = (byPerson[who] || 0) + e.hours
    }
  }
  const totalMiles = expenses.reduce((sum, e) => sum + (e.miles || 0), 0)
  const milesByPerson: Record<string, number> = {}
  for (const e of expenses) {
    if (e.miles > 0) {
      const who = e.person || 'Unlabeled'
      milesByPerson[who] = (milesByPerson[who] || 0) + e.miles
    }
  }
  const milesByLine = Object.entries(milesByPerson)
    .sort((a, b) => b[1] - a[1])
    .map(([who, mi]) => `${esc(who)}: ${mi % 1 ? mi.toFixed(1) : mi} mi`)
    .join(' · ')
  const hoursByLine = Object.entries(byPerson)
    .sort((a, b) => b[1] - a[1])
    .map(([who, hrs]) => `${esc(who)}: ${hrs % 1 ? hrs.toFixed(1) : hrs}h`)
    .join(' · ')
  const today = new Date().toISOString().slice(0, 10)
  const flashMsg = opts.saved === 'expense'
    ? { type: 'ok' as const, msg: 'Logged.' }
    : opts.saved === 'expense_del'
      ? { type: 'ok' as const, msg: 'Entry deleted.' }
      : opts.flash || null

  const rows = expenses.length
    ? expenses
        .map((e) => `
        <div class="tile" style="min-height:auto;padding:10px 12px;display:flex;justify-content:space-between;align-items:center;gap:10px">
          <div style="min-width:0">
            <div style="font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(e.description)}</div>
            <div class="hint">Bought ${esc(e.spent_on)}${e.person ? ' · ' + esc(e.person) : ''}</div>
          </div>
          <div style="display:flex;align-items:center;gap:10px;flex-shrink:0">
            ${e.amount_cents > 0 ? `<strong style="color:var(--brand)">${formatMoney(e.amount_cents)}</strong>` : ''}
            ${e.hours > 0 ? `<strong style="color:var(--ink)">${e.hours % 1 ? e.hours.toFixed(1) : e.hours}h</strong>` : ''}
            ${e.miles > 0 ? `<strong style="color:var(--ink)">${e.miles % 1 ? e.miles.toFixed(1) : e.miles} mi</strong>` : ''}
            <form method="post" action="/admin/expenses/delete" style="display:inline" onsubmit="return confirm('Delete this entry? This cannot be undone.')">
              <input type="hidden" name="id" value="${esc(e.id)}" />
              <input type="hidden" name="month" value="${esc(month)}" />
              <button class="btn btn-secondary" type="submit" style="padding:4px 10px;font-size:.8rem">✕</button>
            </form>
          </div>
        </div>`)
        .join('')
    : `<div class="tile" style="min-height:auto"><div class="hint">Nothing logged for ${esc(periodLabel)} yet. Shared costs (paint, tubs) split 50/50; hours and miles are tracked per person.</div></div>`

  const body = `
    <h1 class="h1">Booth Expenses &amp; Hours</h1>
    <p class="sub">Log expenses, hours and mileage for your business.</p>

    <form method="get" action="/admin/expenses" style="background:var(--card);border:1px solid var(--line);border-radius:var(--radius);padding:14px;margin-bottom:16px;box-shadow:var(--shadow);display:grid;grid-template-columns:2fr 1fr;gap:10px">
      <div>
        <label style="display:block;font-size:.78rem;font-weight:700;color:var(--muted);margin-bottom:4px">PERIOD</label>
        <select class="select" name="month" onchange="this.form.submit()" style="width:100%">
          <option value="" ${!month ? 'selected' : ''}>All-time</option>
          ${months.map((m) => `<option value="${esc(m)}" ${m === month ? 'selected' : ''}>${esc(monthLabel(m))}</option>`).join('')}
        </select>
      </div>
      <div style="display:flex;align-items:flex-end">
        <div style="width:100%;padding:10px 12px;background:var(--pastel-mint);border-radius:8px;font-weight:800;color:var(--brand);text-align:center">
          ${formatMoney(totalCents)}${totalHours ? ' · ' + (totalHours % 1 ? totalHours.toFixed(1) : totalHours) + 'h' : ''}${totalMiles ? ' · ' + (totalMiles % 1 ? totalMiles.toFixed(1) : totalMiles) + ' mi' : ''}
        </div>
      </div>
    </form>
    ${hoursByLine ? `<div class="hint" style="margin:-8px 0 6px 4px">Hours by person — ${hoursByLine}</div>` : ''}
    ${milesByLine ? `<div class="hint" style="margin:-8px 0 16px 4px">Miles by person — ${milesByLine}</div>` : ''}

    <form method="post" action="/admin/expenses/add" style="background:var(--card);border:2px solid var(--brand);border-radius:var(--radius);padding:14px;margin-bottom:16px;box-shadow:var(--shadow)">
      <h2 style="font-size:1rem;font-weight:800;margin:0 0 10px">＋ Log an expense or hours</h2>
      <input type="hidden" name="month" value="${esc(month)}" />
      <div style="display:grid;grid-template-columns:1fr 1.6fr;gap:8px;margin-bottom:8px">
        <div>
          <label style="display:block;font-size:.72rem;font-weight:700;color:var(--muted);margin-bottom:4px">DATE</label>
          <input class="input" type="date" name="spent_on" value="${today}" required style="min-height:38px;padding:6px 10px" />
        </div>
        <div>
          <label style="display:block;font-size:.72rem;font-weight:700;color:var(--muted);margin-bottom:4px">WHAT WAS IT?</label>
          <input class="input" type="text" name="description" placeholder="Paint, tubs, restocking session…" required maxlength="120" style="min-height:38px;padding:6px 10px" />
        </div>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px">
        <div>
          <label style="display:block;font-size:.72rem;font-weight:700;color:var(--muted);margin-bottom:4px">AMOUNT ($) — optional</label>
          <input class="input" type="number" name="amount" step="0.01" min="0" inputmode="decimal" placeholder="24.99" style="min-height:38px;padding:6px 10px" />
        </div>
        <div>
          <label style="display:block;font-size:.72rem;font-weight:700;color:var(--muted);margin-bottom:4px">HOURS — optional</label>
          <input class="input" type="number" name="hours" step="0.25" min="0" inputmode="decimal" placeholder="2.5" style="min-height:38px;padding:6px 10px" />
        </div>
        <div>
          <label style="display:block;font-size:.72rem;font-weight:700;color:var(--muted);margin-bottom:4px">MILES — optional</label>
          <input class="input" type="number" name="miles" step="0.1" min="0" inputmode="decimal" placeholder="64 (round trip)" style="min-height:38px;padding:6px 10px" />
        </div>
        <div style="grid-column:1/-1">
          <label style="display:block;font-size:.72rem;font-weight:700;color:var(--muted);margin-bottom:4px">WHO</label>
          <select class="select" name="person" onchange="document.getElementById('person-other-wrap').style.display=this.value==='__other'?'block':'none'" style="min-height:38px;width:100%">
            <option value="">— pick who —</option>
            ${sellers.map((sn) => `<option value="${esc(sn)}">${esc(sn)}</option>`).join('')}
            <option value="__other">Other…</option>
          </select>
          <div id="person-other-wrap" style="display:none;margin-top:6px">
            <input class="input" type="text" name="person_other" placeholder="Type the name" maxlength="40" style="min-height:38px;padding:6px 10px" />
          </div>
        </div>
      </div>
      <button class="btn btn-primary" type="submit" style="margin-top:10px;width:100%">Save (needs an amount, hours, or miles)</button>
    <p class="hint">Only cash expenses reduce profit. Hours and miles are tracked separately.</p>
    </form>

    <div class="list">${rows}</div>
  `
  return layout({ title: 'Booth expenses', body, admin: true, activeNav: 'more', flash: flashMsg })
}
