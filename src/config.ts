/** Shared config — safe on Bun (Zo) and Cloudflare Workers. */

function env(key: string, fallback = ''): string {
  try {
    if (typeof process !== 'undefined' && process.env && process.env[key] != null) {
      return String(process.env[key]).trim()
    }
  } catch {
    /* ignore */
  }
  return fallback
}

/** Absolute-ish project root for Bun; Workers only need cookie/site constants. */
function projectRoot(): string {
  const dir = (import.meta as { dir?: string }).dir
  if (!dir) return '.'
  // parent of src/
  if (dir.endsWith('/src')) return dir.slice(0, -4)
  if (dir.endsWith('src')) return dir.slice(0, -3) || '.'
  return `${dir}/..`
}

const root = projectRoot()
const dataDir = env('DATA_DIR', root === '.' ? './data' : `${root}/data`)
const imagesDir = env('IMAGES_DIR', root === '.' ? './images' : `${root}/images`)

export const config = {
  port: Number(env('PORT', '3090')),
  adminPassword: env('ADMIN_PASSWORD', 'booth-sandbox-2026'),
  sessionSecret: env('SESSION_SECRET', 'dev-secret-change-me'),
  dataDir,
  imagesDir,
  siteName: env('SITE_NAME', 'My Booth'),
  commissionPercent: Number(env('COMMISSION_PERCENT', '10')),
  cookieName: 'booth_session',
  cookieMaxAgeDays: 30,
  root,
}

export const dbPath = `${dataDir.replace(/\/$/, '')}/booth.db`
