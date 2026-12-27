/**
 * photo-store.ts — R2-backed photo storage for the PHOTOS bucket binding.
 *
 * A thin, validated adapter over R2 with the call shape the app has always used:
 *   const store = photoStore(env.PHOTOS)      // R2Bucket
 *   await store.put(key, arrayBuffer, { httpMetadata: { contentType, cacheControl? } })
 *   const obj = await store.get(key)          // null | { arrayBuffer(): Promise<ArrayBuffer>, httpMetadata }
 *   await store.delete(keyOrKeyArray)
 *   const u = await store.usage()
 *
 * Guarantees:
 *  - Only JPEG / PNG / WebP are accepted; format is sniffed from magic bytes,
 *    never trusted from the claimed content type.
 *  - Metadata (JPEG APP1-APP15/COM, PNG eXIf/tEXt/zTXt/iTXt/tIME, WebP EXIF/XMP
 *    chunks + their VP8X flag bits) is stripped before storage.
 *  - Invalid, unsupported and oversized photos are rejected with PhotoStoreError.
 *  - A headroom budget stops photo writes before the R2 free-plan storage cap
 *    (10 GB). See usage().
 *  - No auto deletion — blobs are only removed by an explicit delete() call, so
 *    referenced keys (e.g. the booth logo) can never be pruned implicitly.
 */

// ---------------------------------------------------------------------------
// R2 surface (subset actually used; declared here so this module is standalone)
// ---------------------------------------------------------------------------

export interface R2PutHttpMetadata {
  contentType?: string
  cacheControl?: string
}

export interface R2PutOptions {
  httpMetadata?: R2PutHttpMetadata
}

export interface R2GetBody {
  arrayBuffer(): Promise<ArrayBuffer>
  httpMetadata?: R2PutHttpMetadata
}

export interface R2ListedObject {
  key: string
  size: number
}

export interface R2ListResult {
  objects: R2ListedObject[]
  truncated?: boolean
  cursor?: string
}

export interface R2BucketLike {
  put(key: string, value: ArrayBuffer | Uint8Array, options?: R2PutOptions): Promise<unknown>
  get(key: string): Promise<R2GetBody | null>
  delete(keys: string | string[]): Promise<void>
  list(options?: { limit?: number; cursor?: string }): Promise<R2ListResult>
}

// ---------------------------------------------------------------------------
// Constants and options
// ---------------------------------------------------------------------------

/** R2 storage included on the Workers Free plan (10 GB). */
export const FREE_MAX_R2_BYTES = 10_000_000_000

/** Bytes of the R2 free allowance kept as headroom: writes stop before this line. */
export const DEFAULT_HEADROOM_BYTES = 500_000_000

/** Per-photo byte cap, matching the app's photo upload cap (8 MB). */
export const DEFAULT_MAX_PHOTO_BYTES = 8 * 1024 * 1024

export interface PhotoStoreOptions {
  /** Reject any single photo whose input is larger than this. Default 8 MB. */
  maxPhotoBytes?: number
  /** Total stored-photo bytes allowed. Defaults to FREE_MAX_R2_BYTES - headroomBytes. */
  budgetBytes?: number
  /** Headroom reserved against the R2 free-plan max when deriving budgetBytes. Default 500 MB. */
  headroomBytes?: number
}

export interface PhotoUsage {
  /** Bytes currently stored in the bucket. */
  usedBytes: number
  /** Max total bytes this store accepts (free-plan max minus headroom). */
  budgetBytes: number
  /** budgetBytes - usedBytes (can be 0, never negative). */
  remainingBytes: number
  /** Reserved headroom against the R2 free-plan max. */
  headroomBytes: number
  /** True when remainingBytes is 0 — put() will refuse further writes. */
  atCapacity: boolean
}

export type PhotoStoreErrorCode =
  | 'bad_key'
  | 'bad_input'
  | 'too_large'
  | 'unsupported_type'
  | 'corrupt'
  | 'over_budget'

export class PhotoStoreError extends Error {
  code: PhotoStoreErrorCode
  constructor(code: PhotoStoreErrorCode, message: string) {
    super(message)
    this.name = 'PhotoStoreError'
    this.code = code
  }
}

export interface PhotoPutOptions {
  httpMetadata?: {
    contentType?: string
    cacheControl?: string
  }
}

export interface PhotoObject {
  arrayBuffer(): Promise<ArrayBuffer>
  httpMetadata: {
    contentType: string
    cacheControl?: string
  }
}

export interface PhotoStoreBucket {
  put(
    key: string,
    data: ArrayBuffer | Uint8Array,
    options?: PhotoPutOptions,
  ): Promise<{ key: string }>
  get(key: string): Promise<PhotoObject | null>
  delete(keys: string | string[]): Promise<void>
  usage(): Promise<PhotoUsage>
}

// ---------------------------------------------------------------------------
// Image sniffing + metadata stripping (JPEG / PNG / WebP)
// ---------------------------------------------------------------------------

interface SniffResult {
  contentType: string
  bytes: Uint8Array
}

const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]

/** Strip JPEG APP1–APP15 and COM segments; keep APP0 (JFIF) and everything else. */
function stripJpeg(data: Uint8Array): SniffResult | null {
  if (data.length < 4 || data[0] !== 0xff || data[1] !== 0xd8) return null
  const out: number[] = [0xff, 0xd8]
  let i = 2
  while (i < data.length) {
    if (data[i] !== 0xff) return null
    const marker = data[i + 1]
    if (marker === undefined) return null
    if (marker === 0xd9) {
      // EOI
      out.push(0xff, 0xd9)
      i += 2
      // Tolerate (ignore) trailing bytes after EOI.
      i = data.length
      break
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0xd8) {
      // Standalone markers (TEM, RST, SOI): 2 bytes, no length.
      out.push(0xff, marker)
      i += 2
      continue
    }
    if (marker === 0xda) {
      // SOS: entropy data follows to end of scan. From here copy the rest
      // verbatim, requiring an EOI somewhere after (0xFF D9 cannot occur
      // inside entropy-coded data because of byte stuffing).
      const tail = data.subarray(i)
      if (tail.indexOf(0xff) === -1) return null
      // search for FFD9 from this point
      let eoi = -1
      for (let j = i; j < data.length - 1; j++) {
        if (data[j] === 0xff && data[j + 1] === 0xd9) {
          eoi = j
          break
        }
      }
      if (eoi === -1) return null
      for (let j = i; j <= eoi + 1; j++) out.push(data[j])
      i = data.length
      break
    }
    const segLen = (data[i + 2] << 8) | data[i + 3]
    if (segLen < 2 || i + 2 + segLen > data.length) return null
    const isAppn = marker >= 0xe0 && marker <= 0xef
    const isComment = marker === 0xfe
    if (isAppn && marker !== 0xe0) {
      // APP1–APP15: EXIF, ICC, XMP, thumbnails — stripped.
    } else if (isComment) {
      // COM comment — stripped.
    } else {
      out.push(0xff, marker, (segLen >> 8) & 0xff, segLen & 0xff)
      for (let j = i + 4; j < i + 2 + segLen; j++) out.push(data[j])
    }
    i += 2 + segLen
  }
  if (out.length < 4 || out[out.length - 2] !== 0xff || out[out.length - 1] !== 0xd9) return null
  return { contentType: 'image/jpeg', bytes: new Uint8Array(out) }
}

const PNG_METADATA_CHUNKS = new Set(['eXIf', 'tEXt', 'zTXt', 'iTXt', 'tIME'])

function stripPng(data: Uint8Array): SniffResult | null {
  if (data.length < 12 || !PNG_SIG.every((b, idx) => data[idx] === b)) return null
  let i = 8
  const out: number[] = [...PNG_SIG]
  let firstChunk = true
  let sawIend = false
  while (i + 8 <= data.length) {
    const len =
      (data[i] << 24) | (data[i + 1] << 16) | (data[i + 2] << 8) | data[i + 3]
    if (len < 0 || i + 12 + len > data.length) return null
    const type = String.fromCharCode(data[i + 4], data[i + 5], data[i + 6], data[i + 7])
    if (firstChunk) {
      if (type !== 'IHDR') return null
      firstChunk = false
    }
    if (type === 'IEND') sawIend = true
    if (!PNG_METADATA_CHUNKS.has(type)) {
      for (let j = i; j < i + 12 + len; j++) out.push(data[j])
    }
    i += 12 + len
    if (type === 'IEND') break
  }
  if (!sawIend) return null
  return { contentType: 'image/png', bytes: new Uint8Array(out) }
}

const WEBP_METADATA_CHUNKS = new Set(['EXIF', 'XMP '])
// VP8X flags byte (MSB-0 order Rsv,I,L,E,X,A,R → mask bits): ICCP=0x04,
// Alpha=0x08, EXIF=0x10, XMP=0x20, Animation=0x40.
const WEBP_FLAG_EXIF = 0x10
const WEBP_FLAG_XMP = 0x20

function stripWebp(data: Uint8Array): SniffResult | null {
  if (data.length < 16) return null
  const fourcc = (o: number) => String.fromCharCode(data[o], data[o + 1], data[o + 2], data[o + 3])
  if (fourcc(0) !== 'RIFF' || fourcc(8) !== 'WEBP') return null
  const riffSize =
    (data[4] | (data[5] << 8) | (data[6] << 16) | (data[7] << 24)) >>> 0
  const end = Math.min(8 + riffSize, data.length)
  if (riffSize < 4) return null
  const out: number[] = []
  let i = 12
  let sawImageChunk = false
  let sawVp8x = false
  let sawExifOrXmp = false
  let vp8xOutOffset = -1
  let vp8xFlagsIdx = -1
  while (i + 8 <= end) {
    const type = fourcc(i)
    const size =
      ((data[i + 4] | (data[i + 5] << 8) | (data[i + 6] << 16) | (data[i + 7] << 24)) >>> 0)
    if (i + 8 + size > end) return null
    if (type === 'VP8X') {
      if (size < 10) return null
      sawVp8x = true
      vp8xOutOffset = out.length + 8 // index of flags byte within `out`
      vp8xFlagsIdx = i + 8
    } else if (type === 'VP8 ' || type === 'VP8L') {
      sawImageChunk = true
    } else if (WEBP_METADATA_CHUNKS.has(type)) {
      sawExifOrXmp = true
      i += 8 + size + (size % 2)
      continue
    }
    out.push(...data.subarray(i, i + 8 + size + (size % 2)))
    i += 8 + size + (size % 2)
  }
  if (!sawImageChunk) return null
  if (sawVp8x && sawExifOrXmp && vp8xOutOffset >= 0 && vp8xFlagsIdx >= 0) {
    // Clear EXIF/XMP flag bits so the container matches the stripped chunks.
    const cleared = data[vp8xFlagsIdx] & ~(WEBP_FLAG_EXIF | WEBP_FLAG_XMP)
    out[vp8xOutOffset] = cleared
  }
  const riff = [...teEncode('RIFF'), 0, 0, 0, 0, ...teEncode('WEBP'), ...out]
  const total = 4 + out.length
  riff[4] = total & 0xff
  riff[5] = (total >>> 8) & 0xff
  riff[6] = (total >>> 16) & 0xff
  riff[7] = (total >>> 24) & 0xff
  return { contentType: 'image/webp', bytes: new Uint8Array(riff) }
}

function teEncode(s: string): number[] {
  return Array.from(new TextEncoder().encode(s))
}

function sniffAndStrip(data: Uint8Array): SniffResult | null {
  if (data.length < 4) return null
  const magic3 = (data[0] << 16) | (data[1] << 8) | data[2]
  if (magic3 === 0xffd8ff) return stripJpeg(data)
  if (PNG_SIG.every((b, idx) => data[idx] === b)) return stripPng(data)
  if (data.length >= 12 && String.fromCharCode(data[0], data[1], data[2], data[3]) === 'RIFF') {
    return stripWebp(data)
  }
  return null
}

// ---------------------------------------------------------------------------
// Store implementation
// ---------------------------------------------------------------------------

const KEY_RE = /^[A-Za-z0-9._-]{1,255}$/

/** list() page size when summing usage. */
const USAGE_PAGE_LIMIT = 1000
/** Hard cap on usage() pagination: 50 pages = 50k objects. */
const USAGE_MAX_PAGES = 50

export function photoStore(bucket: R2BucketLike, options: PhotoStoreOptions = {}): PhotoStoreBucket {
  const maxPhotoBytes = options.maxPhotoBytes ?? DEFAULT_MAX_PHOTO_BYTES
  const headroomBytes = options.headroomBytes ?? DEFAULT_HEADROOM_BYTES
  const budgetBytes =
    options.budgetBytes ?? Math.max(0, FREE_MAX_R2_BYTES - headroomBytes)

  // Usage is memoized per isolate: R2 has no size counter, so it is summed via
  // list() pages once, then kept in sync by put()/delete() in this isolate.
  let cachedUsed: number | null = null

  function checkKey(key: string): void {
    if (typeof key !== 'string' || key === '.' || key === '..' || !KEY_RE.test(key)) {
      throw new PhotoStoreError(
        'bad_key',
        'Photo key must be 1-255 letters, digits, dots, dashes or underscores.',
      )
    }
  }

  function toBytes(data: unknown): Uint8Array {
    if (data instanceof ArrayBuffer) {
      if (data.byteLength === 0) throw new PhotoStoreError('bad_input', 'Photo file is empty.')
      return new Uint8Array(data)
    }
    if (ArrayBuffer.isView(data) && !(data instanceof DataView)) {
      const u8 = new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
      if (u8.byteLength === 0) throw new PhotoStoreError('bad_input', 'Photo file is empty.')
      return u8
    }
    throw new PhotoStoreError('bad_input', 'Photo must be binary data (ArrayBuffer).')
  }

  async function scanUsedBytes(): Promise<number> {
    let used = 0
    let cursor: string | undefined
    for (let page = 0; page < USAGE_MAX_PAGES; page++) {
      const res = await bucket.list({ limit: USAGE_PAGE_LIMIT, cursor })
      for (const o of res.objects) used += Number(o.size) || 0
      if (!res.truncated || !res.cursor) break
      cursor = res.cursor
    }
    return used
  }

  return {
    async put(key, data, putOptions): Promise<{ key: string }> {
      checkKey(key)
      const input = toBytes(data)
      if (input.byteLength > maxPhotoBytes) {
        throw new PhotoStoreError(
          'too_large',
          `Photo is too large (max ${Math.floor(maxPhotoBytes / (1024 * 1024))} MB).`,
        )
      }
      const sniffed = sniffAndStrip(input)
      if (!sniffed) {
        throw new PhotoStoreError(
          'unsupported_type',
          'Photo must be a valid JPEG, PNG or WebP image.',
        )
      }
      // Detect structurally-parsed-but-rejected cases as corrupt for clearer errors:
      if (sniffed.bytes.byteLength < 4) {
        throw new PhotoStoreError('corrupt', 'Photo data is corrupt.')
      }
      if (cachedUsed === null) cachedUsed = await scanUsedBytes()
      if (cachedUsed + sniffed.bytes.byteLength > budgetBytes) {
        throw new PhotoStoreError(
          'over_budget',
          'Photo storage is full — remove old photos before adding new ones.',
        )
      }
      const contentType = sniffed.contentType
      const httpMetadata: R2PutHttpMetadata = { contentType }
      const cacheControl = putOptions?.httpMetadata?.cacheControl
      if (cacheControl) httpMetadata.cacheControl = cacheControl
      await bucket.put(key, sniffed.bytes, { httpMetadata })
      cachedUsed += sniffed.bytes.byteLength
      return { key }
    },

    async get(key): Promise<PhotoObject | null> {
      checkKey(key)
      const obj = await bucket.get(key)
      if (!obj) return null
      const contentType = obj.httpMetadata?.contentType || 'application/octet-stream'
      const cacheControl = obj.httpMetadata?.cacheControl
      const stored = new Uint8Array(await obj.arrayBuffer())
      return {
        arrayBuffer(): Promise<ArrayBuffer> {
          const copy = new Uint8Array(stored.byteLength)
          copy.set(stored)
          return Promise.resolve(copy.buffer)
        },
        httpMetadata: cacheControl ? { contentType, cacheControl } : { contentType },
      }
    },

    async delete(keys): Promise<void> {
      const list = (Array.isArray(keys) ? keys : [keys]).filter(
        (k) => typeof k === 'string' && k.length > 0 && KEY_RE.test(k),
      )
      if (!list.length) return
      cachedUsed = null
      await bucket.delete(list)
    },

    async usage(): Promise<PhotoUsage> {
      const used = cachedUsed !== null ? cachedUsed : await scanUsedBytes()
      cachedUsed = used
      const remaining = Math.max(0, budgetBytes - used)
      return {
        usedBytes: used,
        budgetBytes,
        remainingBytes: remaining,
        headroomBytes,
        atCapacity: remaining <= 0,
      }
    },
  }
}
