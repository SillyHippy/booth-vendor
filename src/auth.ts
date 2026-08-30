import { createHmac, timingSafeEqual } from 'crypto'
import { config } from './config'
import type { Context } from 'hono'
import { getCookie, setCookie, deleteCookie } from 'hono/cookie'

function sign(payload: string): string {
  return createHmac('sha256', config.sessionSecret).update(payload).digest('hex')
}

export function createSessionToken(): string {
  const exp = Date.now() + config.cookieMaxAgeDays * 24 * 60 * 60 * 1000
  const payload = `admin:${exp}`
  return `${payload}.${sign(payload)}`
}

export function verifySessionToken(token: string | undefined | null): boolean {
  if (!token) return false
  const parts = token.split('.')
  if (parts.length !== 2) return false
  const [payload, sig] = parts
  const expected = sign(payload)
  try {
    const a = Buffer.from(sig)
    const b = Buffer.from(expected)
    if (a.length !== b.length || !timingSafeEqual(a, b)) return false
  } catch {
    return false
  }
  const exp = Number(payload.split(':')[1])
  if (!exp || Date.now() > exp) return false
  return true
}

export function isAuthed(c: Context): boolean {
  return verifySessionToken(getCookie(c, config.cookieName))
}

export function setAuthCookie(c: Context) {
  const token = createSessionToken()
  // Secure cookies on HTTPS public host (Zo HTTP service / custom domain)
  const proto = c.req.header('x-forwarded-proto') || ''
  const host = c.req.header('host') || ''
  setCookie(c, config.cookieName, token, {
    httpOnly: true,
    sameSite: 'Lax',
    path: '/',
    maxAge: config.cookieMaxAgeDays * 24 * 60 * 60,
    secure: proto === 'https' || host.endsWith('zocomputer.io'),
  })
}

export function clearAuthCookie(c: Context) {
  deleteCookie(c, config.cookieName, { path: '/' })
}

export function checkPassword(pw: string): boolean {
  const a = Buffer.from(pw)
  const b = Buffer.from(config.adminPassword)
  if (a.length !== b.length) {
    // still do a compare to reduce timing leak shape
    timingSafeEqual(Buffer.alloc(b.length), b)
    return false
  }
  return timingSafeEqual(a, b)
}
