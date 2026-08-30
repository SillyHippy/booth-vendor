import { mkdirSync, existsSync } from 'fs'
import { join } from 'path'
import { nanoid } from 'nanoid'
import { config } from './config'

export function ensureImagesDir() {
  mkdirSync(config.imagesDir, { recursive: true })
}

export function imagePath(key: string): string {
  return join(config.imagesDir, key)
}

export function imagePublicUrl(key: string | null | undefined): string | null {
  if (!key) return null
  return `/images/${key}`
}

/** Save uploaded File/Blob; returns storage key */
export async function saveImage(file: File): Promise<string> {
  ensureImagesDir()
  const ext = guessExt(file.type, file.name)
  const key = `${nanoid(14)}.${ext}`
  const buf = new Uint8Array(await file.arrayBuffer())
  await Bun.write(imagePath(key), buf)
  return key
}

export async function deleteImage(key: string | null | undefined) {
  if (!key) return
  const p = imagePath(key)
  if (existsSync(p)) {
    try {
      const { unlinkSync } = await import('fs')
      unlinkSync(p)
    } catch {}
  }
}

function guessExt(mime: string, name: string): string {
  if (mime.includes('png')) return 'png'
  if (mime.includes('webp')) return 'webp'
  if (mime.includes('gif')) return 'gif'
  if (mime.includes('jpeg') || mime.includes('jpg')) return 'jpg'
  const m = name.toLowerCase().match(/\.([a-z0-9]+)$/)
  if (m && ['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(m[1])) {
    return m[1] === 'jpeg' ? 'jpg' : m[1]
  }
  return 'jpg'
}
