/** GoAntiquing! sold-sync helpers shared by Worker + Bun. */

export type GaSale = {
  date: string
  booth: string
  sku: number
  description: string
  qty: number
  sellPrice: string
  net: string
}

export type SyncSaleIn = {
  sku: number
  date?: string
  description?: string
  sellPrice?: string
  qty?: number
}

export type SyncResult = {
  ok: true
  applied: Array<{ sku: number; id: string; name: string; sellPrice?: string; date?: string }>
  alreadySold: number[]
  missing: number[]
  skippedBacklog: number
  watermark: string
  firstRun: boolean
}

export function saleKey(sale: { date?: string; sku: number; description?: string }): string {
  return `${sale.date || ''}|${sale.sku}|${(sale.description || '').slice(0, 40)}`
}

export function parseGaWelcomeHtml(html: string): GaSale[] {
  const sales: GaSale[] = []
  const seen = new Set<string>()
  const re = /<tr[^>]*>\s*(?:<td[^>]*>\s*)?(\d{2}\/\d{2})\s*<\/td>\s*<td[^>]*>\s*(\d+)\s*<\/td>\s*<td[^>]*>\s*(\d+)\s*<\/td>\s*<td[^>]*>\s*([\s\S]*?)\s*<\/td>\s*<td[^>]*>\s*([^<]*?)\s*<\/td>\s*<td[^>]*>[\s\S]*?<\/td>\s*<td[^>]*>[\s\S]*?<\/td>\s*<td[^>]*>\s*([^<]*?)\s*<\/td>\s*<td[^>]*>[\s\S]*?<\/td>\s*<td[^>]*>\s*([^<]*?)\s*<\/td>/gi
  let m: RegExpExecArray | null
  while ((m = re.exec(html))) {
    const date = m[1]
    const booth = m[2]
    const sku = Number(m[3])
    const description = stripTags(m[4]).replace(/\s+/g, ' ').trim()
    if (!sku || description.includes('(from TID:')) continue
    const qtyRaw = stripTags(m[5]).trim()
    const qty = qtyRaw === '-1' ? -1 : Number(qtyRaw) || 1
    if (qty < 0) continue
    const key = saleKey({ date, sku, description })
    if (seen.has(key)) continue
    seen.add(key)
    sales.push({
      date,
      booth,
      sku,
      description,
      qty,
      sellPrice: stripTags(m[6]).trim(),
      net: stripTags(m[7]).trim(),
    })
  }
  return sales
}

function stripTags(s: string): string {
  return s.replace(/<[^>]+>/g, '').replace(/&nbsp;/gi, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim()
}

export function parseGaMonthDay(date: string | undefined, now = new Date()): number | null {
  if (!date || !/^\d{2}\/\d{2}$/.test(date)) return null
  const mm = Number(date.slice(0, 2))
  const dd = Number(date.slice(3, 5))
  if (mm < 1 || mm > 12 || dd < 1 || dd > 31) return null
  const y = now.getUTCFullYear()
  const candidate = Date.UTC(y, mm - 1, dd, 18, 0, 0)
  // If the parsed date is more than ~2 days in the future, it belongs to last year.
  if (candidate - now.getTime() > 2 * 24 * 60 * 60 * 1000) {
    return Date.UTC(y - 1, mm - 1, dd, 18, 0, 0)
  }
  return candidate
}

export function maxWatermark(sales: Array<{ date?: string }>): string {
  let max = ''
  for (const s of sales) {
    const d = s.date || ''
    if (d > max) max = d
  }
  return max
}

export function isNewSince(date: string | undefined, watermark: string | null): boolean {
  if (!date || !watermark) return false
  const a = parseGaMonthDay(date)
  const b = parseGaMonthDay(watermark)
  if (a == null || b == null) return date > watermark
  return a > b
}

export async function fetchGaSalesFromWorker(env: { GA_SHOP?: string; GA_DEALER_ID?: string; GA_PASSWORD?: string }): Promise<GaSale[]> {
  const shop = String(env.GA_SHOP || '').trim()
  const dealerId = String(env.GA_DEALER_ID || '').trim()
  const password = String(env.GA_PASSWORD || '').trim()
  if (!shop || !dealerId || !password) return []

  const payload = `ShopName=${encodeURIComponent(shop)}&ShopName2=&DealerID=${encodeURIComponent(dealerId)}&Password=${encodeURIComponent(password)}&LoginButton=Login`

  // Step 1: Post login with redirect: 'manual' to extract session cookies
  const loginRes = await fetch('https://goantiquing.net/dealervalidate.asp', {
    method: 'POST',
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      'Content-Type': 'application/x-www-form-urlencoded',
      'Referer': 'https://goantiquing.net/dealerlogin.asp?shopname=',
    },
    body: payload,
    redirect: 'manual',
  })

  const setCookies = typeof loginRes.headers.getSetCookie === 'function'
    ? loginRes.headers.getSetCookie()
    : [loginRes.headers.get('set-cookie') || '']
  const cookieHeader = setCookies.map((c) => (c || '').split(';')[0]).filter(Boolean).join('; ')

  // Step 2: Fetch dealerwelcome.asp using session cookie
  const welcomeRes = await fetch('https://goantiquing.net/dealerwelcome.asp', {
    method: 'GET',
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      'Cookie': cookieHeader,
      'Referer': 'https://goantiquing.net/dealerlogin.asp?shopname=',
    },
  })

  const html = await welcomeRes.text()
  if (!html.includes('Welcome') && !html.includes('ItemID')) return []
  return parseGaWelcomeHtml(html)
}
