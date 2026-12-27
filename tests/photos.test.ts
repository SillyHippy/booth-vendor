/**
 * Photo store tests — R2-backed adapter on the PHOTOS bucket binding.
 *
 * Uses an in-memory R2Bucket shim (Map-backed, with list() pagination) so the
 * adapter runs against realistic storage semantics without any network. No
 * production data — fresh bucket per test.
 */
import { describe, test, expect, beforeEach } from 'bun:test'
import type { R2BucketLike, R2ListResult } from '../src/photo-store'

import {
  photoStore,
  PhotoStoreError,
  DEFAULT_MAX_PHOTO_BYTES,
  FREE_MAX_R2_BYTES,
  DEFAULT_HEADROOM_BYTES,
} from '../src/photo-store'

// ---------------------------------------------------------------------------
// Minimal R2Bucket shim (put/get/delete/list with cursor pagination).
// ---------------------------------------------------------------------------

class R2Shim implements R2BucketLike {
  private map = new Map<string, { bytes: Uint8Array; contentType?: string; cacheControl?: string }>()

  constructor(private pageSize = 1000) {}

  async put(key: string, value: ArrayBuffer | Uint8Array, options?: { httpMetadata?: { contentType?: string; cacheControl?: string } }) {
    const u8 = value instanceof Uint8Array ? new Uint8Array(value) : new Uint8Array(value)
    this.map.set(key, { bytes: u8, contentType: options?.httpMetadata?.contentType, cacheControl: options?.httpMetadata?.cacheControl })
    return { key }
  }

  async get(key: string) {
    const e = this.map.get(key)
    if (!e) return null
    const copy = new Uint8Array(e.bytes)
    return {
      arrayBuffer: async () => {
        const c = new Uint8Array(copy.byteLength)
        c.set(copy)
        return c.buffer
      },
      httpMetadata: e.contentType ? { contentType: e.contentType, cacheControl: e.cacheControl } : undefined,
    }
  }

  async delete(keys: string | string[]) {
    for (const k of Array.isArray(keys) ? keys : [keys]) this.map.delete(k)
  }

  async list(options?: { limit?: number; cursor?: string }): Promise<R2ListResult> {
    const limit = Math.min(options?.limit ?? 1000, this.pageSize)
    const keys = [...this.map.keys()]
    const start = options?.cursor ? Number(options.cursor) : 0
    const slice = keys.slice(start, start + limit)
    const objects = slice.map((k) => ({ key: k, size: this.map.get(k)!.bytes.byteLength }))
    const end = start + slice.length
    const truncated = end < keys.length
    return { objects, truncated, cursor: truncated ? String(end) : undefined }
  }
}

// ---------------------------------------------------------------------------
// Synthetic image builders (structural, no real photo data).
// ---------------------------------------------------------------------------

const te = new TextEncoder()

function crc32(bytes: Uint8Array): number {
  let c = ~0
  for (let i = 0; i < bytes.length; i++) {
    c ^= bytes[i]
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1))
  }
  return ~c >>> 0
}

function u32le(n: number): number[] {
  return [n & 0xff, (n >>> 8) & 0xff, (n >>> 16) & 0xff, (n >>> 24) & 0xff]
}

function u32be(n: number): number[] {
  return [(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff]
}

/** JPEG marker segment: FF <marker> <len:2> <payload>. Length covers itself. */
function jpegSeg(marker: number, payload: Uint8Array): number[] {
  const len = payload.length + 2
  return [0xff, marker, len >> 8, len & 0xff, ...payload]
}

/** JPEG carrying EXIF (APP1) and a COM comment — both strippable. */
function jpegBytes(): Uint8Array<ArrayBuffer> {
  const jfif = new Uint8Array([
    0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
  ])
  const exif = new Uint8Array([...te.encode('Exif\0\0'), 0x4d, 0x4d, 0x00, 0x2a, 0x00, 0x00, 0x00, 0x08, 0xff, 0xff])
  const comment = te.encode('booth photo comment marker')
  const dqt = new Uint8Array(65).fill(7)
  const parts: number[] = [0xff, 0xd8]
  parts.push(...jpegSeg(0xe0, jfif))
  parts.push(...jpegSeg(0xe1, exif))
  parts.push(...jpegSeg(0xfe, comment))
  parts.push(...jpegSeg(0xdb, dqt))
  parts.push(0xff, 0xd9)
  return new Uint8Array(parts)
}

/** JPEG with no strippable metadata: stripping must leave it byte-identical. */
function jpegPlainBytes(): Uint8Array<ArrayBuffer> {
  const jfif = new Uint8Array([
    0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
  ])
  const dqt = new Uint8Array(65).fill(7)
  const parts: number[] = [0xff, 0xd8]
  parts.push(...jpegSeg(0xe0, jfif))
  parts.push(...jpegSeg(0xdb, dqt))
  parts.push(0xff, 0xd9)
  return new Uint8Array(parts)
}

function pngChunk(type: string, payload: Uint8Array): number[] {
  const body = [...te.encode(type), ...payload]
  // PNG chunk header and CRC are big-endian.
  return [...u32be(payload.length), ...body, ...u32be(crc32(new Uint8Array(body)))]
}

function pngBytes(extraChunks: Array<{ type: string; payload: Uint8Array }> = []): Uint8Array<ArrayBuffer> {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
  const ihdr = new Uint8Array([0, 0, 0, 8, 0, 0, 0, 8, 8, 6, 0, 0, 0])
  const idat = new Uint8Array([0x78, 0x9c, 0x63, 0x60, 0x00, 0x00, 0x00, 0x05, 0x00, 0x01])
  const parts: number[] = [...sig]
  parts.push(...pngChunk('IHDR', ihdr))
  for (const c of extraChunks) parts.push(...pngChunk(c.type, c.payload))
  parts.push(...pngChunk('IDAT', idat))
  parts.push(...pngChunk('IEND', new Uint8Array(0)))
  return new Uint8Array(parts)
}

function webpChunk(type: string, payload: Uint8Array): number[] {
  const parts = [...te.encode(type), ...u32le(payload.length), ...payload]
  if (payload.length % 2 === 1) parts.push(0x00) // RIFF odd-chunk padding
  return parts
}

/** Extended WebP with ICCP + EXIF + XMP flag bits and an odd-length EXIF chunk. */
function webpBytes(): Uint8Array<ArrayBuffer> {
  const vp8x = new Uint8Array([
    0x04 | 0x10 | 0x20, // flags: ICCP | EXIF | XMP
    0x00, 0x00, 0x00, // reserved
    0x07, 0x00, 0x00, // canvas width - 1 (LE24)
    0x07, 0x00, 0x00, // canvas height - 1 (LE24)
  ])
  const exif = new Uint8Array([0x4d, 0x4d, 0x00, 0x2a, 0x01]) // odd length → padding byte
  const xmp = te.encode('<x:xmpmeta>metadata</x:xmpmeta>')
  const iccp = new Uint8Array([0x00, 0x01, 0x02, 0x03])
  const vp8l = new Uint8Array([0x88, 0xff, 0x10, 0x00])
  const chunks: number[] = [
    ...webpChunk('VP8X', vp8x),
    ...webpChunk('ICCP', iccp),
    ...webpChunk('VP8L', vp8l),
    ...webpChunk('EXIF', exif),
    ...webpChunk('XMP ', xmp),
  ]
  const size = 4 + chunks.length
  return new Uint8Array([...te.encode('RIFF'), ...u32le(size), ...te.encode('WEBP'), ...chunks])
}

/** Simple lossy WebP (no VP8X, no metadata chunks). */
function webpSimpleBytes(): Uint8Array<ArrayBuffer> {
  const vp8 = new Uint8Array(12).fill(0x33)
  const chunks = webpChunk('VP8 ', vp8)
  const size = 4 + chunks.length
  return new Uint8Array([...te.encode('RIFF'), ...u32le(size), ...te.encode('WEBP'), ...chunks])
}

function gifBytes(): Uint8Array<ArrayBuffer> {
  return new Uint8Array([...te.encode('GIF89a'), 0x01, 0x00, 0x01, 0x00, 0x00, 0x00, 0x00])
}

function indexOfSeq(hay: Uint8Array, needle: number[] | string): number {
  const n = typeof needle === 'string' ? Array.from(te.encode(needle)) : needle
  outer: for (let i = 0; i <= hay.length - n.length; i++) {
    for (let j = 0; j < n.length; j++) if (hay[i + j] !== n[j]) continue outer
    return i
  }
  return -1
}

const ab = (u8: Uint8Array): ArrayBuffer => u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength) as ArrayBuffer

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

let r2: R2BucketLike

beforeEach(() => {
  r2 = new R2Shim()
})

describe('photoStore.put / get roundtrip', () => {
  test('stores and returns a JPEG with sniffed content type', async () => {
    const store = photoStore(r2)
    await store.put('abc123.jpg', ab(jpegPlainBytes()), {
      httpMetadata: { contentType: 'image/jpeg', cacheControl: 'public, max-age=3600' },
    })
    const obj = await store.get('abc123.jpg')
    expect(obj).not.toBeNull()
    expect(obj!.httpMetadata.contentType).toBe('image/jpeg')
    expect(obj!.httpMetadata.cacheControl).toBe('public, max-age=3600')
    const out = await obj!.arrayBuffer()
    expect(out).toBeInstanceOf(ArrayBuffer)
    expect(new Uint8Array(out)).toEqual(jpegPlainBytes())
  })

  test('returns null for a missing key', async () => {
    const store = photoStore(r2)
    expect(await store.get('nope.jpg')).toBeNull()
  })

  test('roundtrips PNG and simple WebP', async () => {
    const store = photoStore(r2)
    await store.put('p1.png', ab(pngBytes()), { httpMetadata: { contentType: 'image/png' } })
    await store.put('p2.webp', ab(webpSimpleBytes()), { httpMetadata: { contentType: 'image/webp' } })
    const png = await store.get('p1.png')
    const webp = await store.get('p2.webp')
    expect(png!.httpMetadata.contentType).toBe('image/png')
    expect(webp!.httpMetadata.contentType).toBe('image/webp')
    expect(new Uint8Array(await png!.arrayBuffer())).toEqual(pngBytes())
    expect(new Uint8Array(await webp!.arrayBuffer())).toEqual(webpSimpleBytes())
  })

  test('sniffed type wins over a spoofed claimed content type', async () => {
    const store = photoStore(r2)
    await store.put('spoof.jpg', ab(jpegBytes()), {
      httpMetadata: { contentType: 'image/gif' },
    })
    const obj = await store.get('spoof.jpg')
    expect(obj!.httpMetadata.contentType).toBe('image/jpeg')
  })
})

describe('photoStore metadata stripping', () => {
  test('strips JPEG EXIF (APP1) and comments, keeps JFIF APP0 and DQT', async () => {
    const store = photoStore(r2)
    await store.put('meta.jpg', ab(jpegBytes()), { httpMetadata: { contentType: 'image/jpeg' } })
    const out = new Uint8Array(await (await store.get('meta.jpg'))!.arrayBuffer())
    expect(indexOfSeq(out, 'Exif')).toBe(-1)
    expect(indexOfSeq(out, [0xff, 0xe1])).toBe(-1)
    expect(indexOfSeq(out, 'booth photo comment')).toBe(-1)
    expect(indexOfSeq(out, [0xff, 0xe0])).toBe(2) // JFIF APP0 survives
    expect(indexOfSeq(out, [0xff, 0xdb])).toBeGreaterThan(-1) // DQT survives
    expect(out[0]).toBe(0xff)
    expect(out[1]).toBe(0xd8)
    expect(out[out.length - 2]).toBe(0xff)
    expect(out[out.length - 1]).toBe(0xd9)
    expect(out.length).toBeLessThan(jpegBytes().length)
  })

  test('strips PNG eXIf and tEXt chunks, keeps IHDR/IDAT/IEND', async () => {
    const png = pngBytes([
      { type: 'eXIf', payload: new Uint8Array([0x4d, 0x4d, 0x00, 0x2a]) },
      { type: 'tEXt', payload: new Uint8Array([...te.encode('Author\0someone'), 0x00]) },
    ])
    const store = photoStore(r2)
    await store.put('meta.png', ab(png), { httpMetadata: { contentType: 'image/png' } })
    const out = new Uint8Array(await (await store.get('meta.png'))!.arrayBuffer())
    expect(indexOfSeq(out, 'eXIf')).toBe(-1)
    expect(indexOfSeq(out, 'tEXt')).toBe(-1)
    expect(indexOfSeq(out, 'someone')).toBe(-1)
    for (const type of ['IHDR', 'IDAT', 'IEND']) expect(indexOfSeq(out, type)).toBeGreaterThan(-1)
    expect(out.length).toBeLessThan(png.length)
  })

  test('strips WebP EXIF/XMP chunks and clears their VP8X flag bits, keeps ICCP', async () => {
    const store = photoStore(r2)
    await store.put('meta.webp', ab(webpBytes()), { httpMetadata: { contentType: 'image/webp' } })
    const out = new Uint8Array(await (await store.get('meta.webp'))!.arrayBuffer())
    expect(indexOfSeq(out, 'EXIF')).toBe(-1)
    expect(indexOfSeq(out, 'XMP ')).toBe(-1)
    expect(indexOfSeq(out, 'ICCP')).toBeGreaterThan(-1)
    expect(indexOfSeq(out, 'VP8L')).toBeGreaterThan(-1)
    const flags = out[indexOfSeq(out, 'VP8X') + 8]
    expect(flags & 0x10).toBe(0) // EXIF bit cleared
    expect(flags & 0x20).toBe(0) // XMP bit cleared
    expect(flags & 0x04).toBe(0x04) // ICCP bit preserved
    // No leftover RIFF padding bytes: file length stays even and RIFF size matches.
    const riffSize = out[4] | (out[5] << 8) | (out[6] << 16) | (out[7] << 24)
    expect(out.length - 8).toBe(riffSize)
    expect(out.length % 2).toBe(0)
  })
})

describe('photoStore validation and rejection', () => {
  test('rejects unsupported types (GIF)', async () => {
    const store = photoStore(r2)
    await expect(
      store.put('nope.gif', ab(gifBytes()), { httpMetadata: { contentType: 'image/gif' } }),
    ).rejects.toMatchObject({ code: 'unsupported_type' })
    expect(await store.get('nope.gif')).toBeNull()
  })

  test('rejects random bytes and truncated JPEG as corrupt', async () => {
    const store = photoStore(r2)
    const junk = new Uint8Array(64).fill(0x42)
    await expect(store.put('junk.jpg', ab(junk), { httpMetadata: { contentType: 'image/jpeg' } })).rejects.toBeInstanceOf(
      PhotoStoreError,
    )
    const truncated = jpegBytes().slice(0, jpegBytes().length - 3) // EOI cut off
    await expect(store.put('cut.jpg', ab(truncated), { httpMetadata: { contentType: 'image/jpeg' } })).rejects.toBeInstanceOf(
      PhotoStoreError,
    )
    expect(await store.get('junk.jpg')).toBeNull()
    expect(await store.get('cut.jpg')).toBeNull()
  })

  test('rejects PNG missing IEND', async () => {
    const store = photoStore(r2)
    const png = pngBytes()
    const cut = png.slice(0, png.length - 8) // IEND chunk removed
    await expect(store.put('cut.png', ab(cut), { httpMetadata: { contentType: 'image/png' } })).rejects.toBeInstanceOf(
      PhotoStoreError,
    )
  })

  test('rejects photos over the per-photo byte limit', async () => {
    const store = photoStore(r2, { maxPhotoBytes: 100 })
    await expect(
      store.put('big.jpg', ab(jpegBytes()), { httpMetadata: { contentType: 'image/jpeg' } }),
    ).rejects.toMatchObject({ code: 'too_large' })
    expect(await store.get('big.jpg')).toBeNull()
  })

  test('default per-photo limit matches the worker cap (8 MB)', () => {
    expect(DEFAULT_MAX_PHOTO_BYTES).toBe(8 * 1024 * 1024)
  })

  test('rejects empty and non-byte data', async () => {
    const store = photoStore(r2)
    await expect(store.put('empty.jpg', new ArrayBuffer(0), { httpMetadata: { contentType: 'image/jpeg' } })).rejects.toBeInstanceOf(
      PhotoStoreError,
    )
    await expect(store.put('str.jpg', 'not bytes' as unknown as ArrayBuffer, { httpMetadata: { contentType: 'image/jpeg' } })).rejects.toBeInstanceOf(
      PhotoStoreError,
    )
  })

  test('rejects unsafe or malformed keys', async () => {
    const store = photoStore(r2)
    for (const key of ['', '../etc/passwd', 'sub/dir/k.jpg', 'a b.jpg', 'kéy.jpg', 'x'.repeat(300)]) {
      await expect(
        store.put(key, ab(jpegBytes()), { httpMetadata: { contentType: 'image/jpeg' } }),
      ).rejects.toMatchObject({ code: 'bad_key' })
      // Reads are equally guarded: an invalid key can never hit the bucket.
      await expect(store.get(key)).rejects.toMatchObject({ code: 'bad_key' })
    }
  })
})

describe('photoStore.delete', () => {
  test('deletes a single key and a batch of keys', async () => {
    const store = photoStore(r2)
    await store.put('a.jpg', ab(jpegBytes()), { httpMetadata: { contentType: 'image/jpeg' } })
    await store.put('b.jpg', ab(pngBytes()), { httpMetadata: { contentType: 'image/png' } })
    await store.put('c.jpg', ab(webpSimpleBytes()), { httpMetadata: { contentType: 'image/webp' } })
    await store.delete('a.jpg')
    expect(await store.get('a.jpg')).toBeNull()
    await store.delete(['b.jpg', 'c.jpg', 'missing.jpg'])
    expect(await store.get('b.jpg')).toBeNull()
    expect(await store.get('c.jpg')).toBeNull()
    expect(await store.get('missing.jpg')).toBeNull()
  })

  test('never auto-deletes: an untouched logo key survives other deletes', async () => {
    const store = photoStore(r2)
    await store.put('logo.png', ab(pngBytes()), { httpMetadata: { contentType: 'image/png' } })
    await store.put('photo.jpg', ab(jpegBytes()), { httpMetadata: { contentType: 'image/jpeg' } })
    await store.delete('photo.jpg')
    const logo = await store.get('logo.png')
    expect(logo).not.toBeNull()
    expect(new Uint8Array(await logo!.arrayBuffer())).toEqual(pngBytes())
    const usage = await store.usage()
    expect(usage.usedBytes).toBe(pngBytes().length)
  })
})

describe('photoStore.usage and headroom budget', () => {
  test('reports used, budget, remaining and headroom', async () => {
    const store = photoStore(r2)
    const usage = await store.usage()
    expect(usage.usedBytes).toBe(0)
    // R2 free-plan storage (10 GB) minus headroom (500 MB).
    expect(usage.budgetBytes).toBe(FREE_MAX_R2_BYTES - DEFAULT_HEADROOM_BYTES)
    expect(usage.headroomBytes).toBe(DEFAULT_HEADROOM_BYTES)
    expect(usage.remainingBytes).toBe(usage.budgetBytes)
    expect(usage.atCapacity).toBe(false)
    await store.put('a.jpg', ab(jpegPlainBytes()), { httpMetadata: { contentType: 'image/jpeg' } })
    const after = await store.usage()
    expect(after.usedBytes).toBe(jpegPlainBytes().length) // metadata-free JPEG: strip is identity
    expect(after.remainingBytes).toBe(after.budgetBytes - after.usedBytes)
  })

  test('stops photo writes before the budget, storing nothing on overflow', async () => {
    const store = photoStore(r2, { budgetBytes: 100 })
    await store.put('small.png', ab(pngBytes()), { httpMetadata: { contentType: 'image/png' } })
    const first = await store.usage()
    expect(first.atCapacity).toBe(false)
    await expect(
      store.put('toobig.jpg', ab(jpegBytes()), { httpMetadata: { contentType: 'image/jpeg' } }),
    ).rejects.toMatchObject({ code: 'over_budget' })
    expect(await store.get('toobig.jpg')).toBeNull()
    const after = await store.usage()
    expect(after.usedBytes).toBe(first.usedBytes)
  })

  test('usage sums across multiple list() pages', async () => {
    // Shim pages at 2 objects per list() call; 3 photos force multi-page summing.
    const bucket = new R2Shim(2)
    const store = photoStore(bucket)
    await store.put('a.jpg', ab(jpegPlainBytes()), { httpMetadata: { contentType: 'image/jpeg' } })
    await store.put('b.png', ab(pngBytes()), { httpMetadata: { contentType: 'image/png' } })
    await store.put('c.webp', ab(webpSimpleBytes()), { httpMetadata: { contentType: 'image/webp' } })
    const usage = await store.usage()
    const want = jpegPlainBytes().length + pngBytes().length + webpSimpleBytes().length
    expect(usage.usedBytes).toBe(want)
  })

  test('flags atCapacity once the budget is fully consumed', async () => {
    const store = photoStore(r2, { budgetBytes: 400 })
    await store.put('a.png', ab(pngBytes()), { httpMetadata: { contentType: 'image/png' } })
    const u = await store.usage()
    if (u.remainingBytes === 0) expect(u.atCapacity).toBe(true)
    else expect(u.atCapacity).toBe(false)
  })
})
