import { config } from './config'
import { initDb } from './db'
import { ensureImagesDir } from './images'
import { app } from './app'

// Load .env if present (Bun does this automatically for .env in cwd)
initDb()
ensureImagesDir()

console.log(`[booth] ${config.siteName}`)
console.log(`[booth] listening on http://0.0.0.0:${config.port}`)
console.log(`[booth] admin: http://127.0.0.1:${config.port}/admin`)
console.log(`[booth] public: http://127.0.0.1:${config.port}/`)

export default {
  port: config.port,
  hostname: '0.0.0.0',
  fetch: app.fetch,
}
