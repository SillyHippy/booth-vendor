/** Admin theme registry — public `:root` in ui.ts stays prod teal/cream; themes override admin only. */

export const BOOTH_THEME_IDS = ['default', 'cotton-candy', 'minty-funfair', 'lavender-ferris', 'peach-ribbon', 'carousel'] as const
export type BoothThemeId = (typeof BOOTH_THEME_IDS)[number]

export type BoothThemeOption = {
  id: BoothThemeId
  name: string
  /** Swatch dots: bg, brand, accent */
  dots: [string, string, string]
}

export const BOOTH_THEME_OPTIONS: BoothThemeOption[] = [
  { id: 'default', name: 'Classic teal', dots: ['#f6f3ee', '#0f766e', '#c2410c'] },
  { id: 'cotton-candy', name: 'Cotton candy', dots: ['#FFF3F0', '#C1175A', '#FF8A65'] },
  { id: 'minty-funfair', name: 'Minty funfair', dots: ['#F0FBF4', '#0E7A4E', '#FF6F61'] },
  { id: 'lavender-ferris', name: 'Lavender ferris', dots: ['#F6F3FF', '#6D28D9', '#FF8A65'] },
  { id: 'peach-ribbon', name: 'Peach ribbon', dots: ['#FFF6EC', '#B53617', '#9333EA'] },
  { id: 'carousel', name: 'Carousel', dots: ['#FFF9F2', '#D433B4', '#5B21B6'] },
]

export function parseBoothThemeId(raw: unknown): BoothThemeId {
  const s = String(raw || '').trim() as BoothThemeId
  return (BOOTH_THEME_IDS as readonly string[]).includes(s) ? s : 'default'
}

export function themeBrandColor(id: BoothThemeId): string {
  switch (id) {
    case 'cotton-candy':
      return '#C1175A'
    case 'minty-funfair':
      return '#0E7A4E'
    case 'lavender-ferris':
      return '#6D28D9'
    case 'peach-ribbon':
      return '#B53617'
    case 'carousel':
      return '#D433B4'
    default:
      return '#0f766e'
  }
}

export function themeBackgroundColor(id: BoothThemeId): string {
  switch (id) {
    case 'cotton-candy':
      return '#FFF3F0'
    case 'minty-funfair':
      return '#F0FBF4'
    case 'lavender-ferris':
      return '#F6F3FF'
    case 'peach-ribbon':
      return '#FFF6EC'
    case 'carousel':
      return '#FFF9F2'
    default:
      return '#f6f3ee'
  }
}

/** Pastel carousel on inventory rows (admin lists + public grid); default has no data-theme attr. */
function inventoryCardPastelCss(): string {
  const rows = [1, 2, 3, 4, 5, 6].map(
    (k) => {
      const v = `var(--pastel-${['pink', 'peach', 'lemon', 'mint', 'sky', 'lilac'][k - 1]})`
      return `
html[data-theme] .list > a.card:nth-child(6n+${k}),
html[data-theme] .list > .card.selectable:nth-child(6n+${k}) {
  background: ${v};
  border-color: color-mix(in srgb, ${v} 72%, var(--ink) 12%);
}
html[data-theme] .list > .card.selectable:nth-child(6n+${k}) .sel-check {
  background: color-mix(in srgb, ${v} 88%, var(--card) 12%);
  border-right-color: color-mix(in srgb, ${v} 60%, var(--ink) 10%);
}
html[data-theme] .public-grid > a.pg-card:nth-child(6n+${k}) {
  background: ${v};
  border-color: color-mix(in srgb, ${v} 72%, var(--ink) 12%);
}`
    },
  )
  return `
html[data-theme] .list > a.card,
html[data-theme] .list > .card.selectable,
html[data-theme] .public-grid > a.pg-card {
  color: var(--ink);
}
html[data-theme] .list > a.card .title,
html[data-theme] .list > .card.selectable .title,
html[data-theme] .public-grid > a.pg-card .title { color: var(--ink); }
html[data-theme] .list > a.card .meta,
html[data-theme] .list > .card.selectable .meta,
html[data-theme] .public-grid > a.pg-card .meta { color: var(--muted); }
html[data-theme] .list > a.card .price,
html[data-theme] .list > .card.selectable .price,
html[data-theme] .public-grid > a.pg-card .price { color: var(--ink); }
${rows.join('')}
`
}

/** Extra CSS injected in layout for non-default admin themes. */
export function adminThemeCssBlocks(): string {
  return `
html[data-theme="cotton-candy"] {
  --bg: #FFF3F0; --card: #FFFFFF; --ink: #1C1917; --muted: #5C4A46; --line: #F3D4CE;
  --brand: #C1175A; --brand-dark: #9B1249; --accent: #FF8A65;
  --ok: #15803D; --danger: #B91C1C; --danger-ink: #991b1b; --booth: #6D28D9; --warn: #d97706;
  --bg-subtle: #FFF8F6; --brand-wash: #FAD0E0; --booth-wash: #EDE9FE;
  --pastel-pink: #FFD6E8; --pastel-peach: #FFE3C7; --pastel-lemon: #FFF6B8;
  --pastel-mint: #C9F5DD; --pastel-sky: #CFE8FF; --pastel-lilac: #E5D9FF;
  --shadow: 0 1px 2px rgba(28,25,23,.06), 0 8px 24px rgba(193,23,90,.10);
  --rainbow: linear-gradient(90deg,#ffd6e8,#ffe3c7,#fff6b8,#c9f5dd,#cfe8ff,#e5d9ff);
  --alert-ok-bg: var(--pastel-mint); --alert-err-bg: var(--pastel-pink); --alert-info-bg: var(--pastel-sky);
}
html[data-theme="minty-funfair"] {
  --bg: #F0FBF4; --card: #FFFFFF; --ink: #1C1917; --muted: #3D5248; --line: #C8E6D4;
  --brand: #0E7A4E; --brand-dark: #0A5C3A; --accent: #FF6F61;
  --ok: #0E7A4E; --danger: #B91C1C; --danger-ink: #991b1b; --booth: #2563EB; --warn: #d97706;
  --bg-subtle: #E8F8EE; --brand-wash: #C9F5DD; --booth-wash: #DBEAFE;
  --pastel-pink: #FFE4E1; --pastel-peach: #FFEDD5; --pastel-lemon: #FEF9C3;
  --pastel-mint: #BBF7D0; --pastel-sky: #BAE6FD; --pastel-lilac: #E9D5FF;
  --shadow: 0 1px 2px rgba(14,122,78,.06), 0 8px 24px rgba(14,122,78,.10);
  --rainbow: linear-gradient(90deg,#bbf7d0,#fef9c3,#ffedd5,#bae6fd,#ffe4e1);
  --alert-ok-bg: var(--pastel-mint); --alert-err-bg: var(--pastel-pink); --alert-info-bg: var(--pastel-sky);
}
html[data-theme="lavender-ferris"] {
  --bg: #F6F3FF; --card: #FFFFFF; --ink: #1C1917; --muted: #5C4A6B; --line: #E4D9F3;
  --brand: #6D28D9; --brand-dark: #5B21B6; --accent: #FF8A65;
  --ok: #15803D; --danger: #B91C1C; --danger-ink: #991b1b; --booth: #2563EB; --warn: #d97706;
  --bg-subtle: #F3EEFF; --brand-wash: #EDE9FE; --booth-wash: #DBEAFE;
  --pastel-pink: #FBCFE8; --pastel-peach: #FFEDD5; --pastel-lemon: #FEF3C7;
  --pastel-mint: #D1FAE5; --pastel-sky: #DBEAFE; --pastel-lilac: #DDD6FE;
  --shadow: 0 1px 2px rgba(109,40,217,.06), 0 8px 24px rgba(109,40,217,.10);
  --rainbow: linear-gradient(90deg,#fbcfe8,#ffedd5,#fef3c7,#ddd6fe,#ff8a65);
  --alert-ok-bg: var(--pastel-mint); --alert-err-bg: var(--pastel-pink); --alert-info-bg: var(--pastel-sky);
}
html[data-theme="peach-ribbon"] {
  --bg: #FFF6EC; --card: #FFFFFF; --ink: #1C1917; --muted: #6B4A3D; --line: #F3DBC8;
  --brand: #B53617; --brand-dark: #8F2A12; --accent: #9333EA;
  --ok: #15803D; --danger: #B91C1C; --danger-ink: #991b1b; --booth: #9333EA; --warn: #d97706;
  --bg-subtle: #FFF0E3; --brand-wash: #FFEDD5; --booth-wash: #F3E8FF;
  --pastel-pink: #FFE4E1; --pastel-peach: #FFEDD5; --pastel-lemon: #FEF3C7;
  --pastel-mint: #DCFCE7; --pastel-sky: #E0E7FF; --pastel-lilac: #F3E8FF;
  --shadow: 0 1px 2px rgba(181,54,23,.06), 0 8px 24px rgba(147,51,234,.08);
  --rainbow: linear-gradient(90deg,#ffedd5,#fef3c7,#f3e8ff,#9333ea,#ff8a65);
  --alert-ok-bg: var(--pastel-mint); --alert-err-bg: var(--pastel-pink); --alert-info-bg: var(--pastel-sky);
}
html[data-theme="carousel"] {
  --bg: #FFF9F2; --card: #FFFFFF; --ink: #231A10; --muted: #5C4F42; --line: #F0E0D0;
  --brand: #D433B4; --brand-dark: #A3188A; --accent: #5B21B6; --card-2: #FFF3D6;
  --ok: #0E7A4E; --danger: #B91C1C; --danger-ink: #991b1b; --booth: #2563EB; --warn: #d97706;
  --bg-subtle: #FFF4E5; --brand-wash: #FCE7F3; --booth-wash: #DBEAFE;
  /* Carousel pastels: slightly richer stops for ink text on list cards (AA on every band). */
  --pastel-pink: #FFC9D9; --pastel-peach: #FFDCC4; --pastel-lemon: #FFF0A8;
  --pastel-mint: #B8F0CE; --pastel-sky: #B3E3FA; --pastel-lilac: #DCC9FF;
  --shadow: 0 1px 2px rgba(35,26,16,.06), 0 8px 24px rgba(212,51,180,.10);
  --rainbow: linear-gradient(90deg,#FF9AA2,#FFB7B2,#FFDAC1,#FFE9A8,#B5EAD7,#9AD1D4,#C7CEEA);
  --alert-ok-bg: var(--pastel-mint); --alert-err-bg: var(--pastel-pink); --alert-info-bg: var(--pastel-sky);
}
html[data-theme="carousel"] .bottom-nav {
  background: #FFFFFF;
  border-top: none;
}
html[data-theme="carousel"] .bottom-nav::before {
  content: "";
  position: absolute; top: 0; left: 0; right: 0; height: 5px;
  background: var(--rainbow);
  pointer-events: none;
  z-index: 1;
}
html[data-theme="carousel"] .topbar {
  background: var(--rainbow);
  color: #FFFFFF;
  text-shadow: 0 1px 2px rgba(35,26,16,.45);
}
html[data-theme="carousel"] .topbar .chip,
html[data-theme="carousel"] .topbar a,
html[data-theme="carousel"] .topbar button {
  text-shadow: none;
}
html[data-theme="carousel"] .tile:nth-child(6n+1) { background: var(--pastel-pink); }
html[data-theme="carousel"] .tile:nth-child(6n+2) { background: var(--pastel-peach); }
html[data-theme="carousel"] .tile:nth-child(6n+3) { background: var(--pastel-lemon); }
html[data-theme="carousel"] .tile:nth-child(6n+4) { background: var(--pastel-mint); }
html[data-theme="carousel"] .tile:nth-child(6n+5) { background: var(--pastel-sky); }
html[data-theme="carousel"] .tile:nth-child(6n+6) { background: var(--pastel-lilac); }
html[data-theme="carousel"] .alert {
  border-left: 5px solid transparent; border-image: var(--rainbow) 1;
}
html[data-theme="carousel"] .tile.primary {
  background: linear-gradient(135deg,#FF9AA2,#FFB7B2,#FFDAC1);
  color: var(--ink);
}
html[data-theme="carousel"] .tile.primary .label,
html[data-theme="carousel"] .tile.primary .count,
html[data-theme="carousel"] .tile.primary .hint {
  color: var(--ink);
}
html[data-theme="carousel"] .nav-item.active {
  background: var(--brand-wash); color: var(--brand-dark);
}
html[data-surface="admin"][data-theme]:not([data-theme="default"]) .topbar {
  border-bottom: 4px solid transparent; border-image: var(--rainbow) 1;
}
html[data-surface="admin"][data-theme]:not([data-theme="default"]) .bottom-nav {
  border-top: 4px solid transparent; border-image: var(--rainbow) 1;
}
html[data-surface="admin"][data-theme]:not([data-theme="default"]) .btn-secondary {
  background: var(--pastel-lilac); color: var(--ink);
}
html[data-surface="admin"][data-theme]:not([data-theme="default"]) .nav-item.active {
  background: var(--brand-wash, var(--pastel-mint)); color: var(--brand-dark);
}
${inventoryCardPastelCss()}
`
}

/** Exported for tests — assert inventory card rules ship in admin theme CSS. */
export function inventoryCardThemeCss(): string {
  return inventoryCardPastelCss()
}