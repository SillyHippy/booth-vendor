import {test,expect} from 'bun:test'
import {existsSync,readFileSync,statSync} from 'fs'
import {join} from 'path'
import {layout, itemFormPage} from '../src/ui'

const root = join(import.meta.dir, '..')

// The worker serves /vendor/* from ./public. The item form loads the cropper library
// on /admin/new; a 404 there leaves window.Cropper undefined and the crop modal's
// "Save Crop" button dead (it opens, then throws before listeners attach).
test('cropper library ships with the worker assets',()=>{
  const js = join(root, 'public/vendor/cropper/cropper.min.js')
  const css = join(root, 'public/vendor/cropper/cropper.min.css')
  expect(existsSync(js)).toBe(true)
  expect(existsSync(css)).toBe(true)
  expect(statSync(js).size).toBeGreaterThan(30000)
  expect(statSync(css).size).toBeGreaterThan(3000)
  expect(readFileSync(js, 'utf8')).toContain('Cropper.js')
  const head = layout({title:'Add item', body:'', admin:true, cropper:true})
  expect(head).toContain('/vendor/cropper/cropper.min.js')
  expect(head).toContain('/vendor/cropper/cropper.min.css')
})

// Every static asset path ui.ts points at must exist in ./public, so a stripped
// copy or a newly added <script src="/vendor/..."> cannot 404 in production again.
test('every /vendor and /templates path referenced by ui.ts exists in public',()=>{
  const src = readFileSync(join(root, 'src/ui.ts'), 'utf8')
  const refs = [...new Set([...src.matchAll(/["'](\/(?:vendor|templates)\/[^"']+)["']/g)].map(m=>m[1]))]
  expect(refs.length).toBeGreaterThan(0)
  for (const r of refs) expect(existsSync(join(root, 'public', r)) ? r : `MISSING ${r}`).toBe(r)
})

// Root icons & push notification monochrome badge referenced by browsers and public/sw.js.
test('root icons and service-worker push badge ship in public',()=>{
  const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47])
  const icoMagic = Buffer.from([0x00, 0x00, 0x01, 0x00])

  const badge = join(root, 'public/badge-monochrome.png')
  const touch = join(root, 'public/apple-touch-icon.png')
  const fav = join(root, 'public/favicon.ico')

  for (const f of [badge, touch, fav]) {
    expect(existsSync(f)).toBe(true)
    expect(statSync(f).size).toBeGreaterThan(100)
  }
  expect(readFileSync(badge).subarray(0, 4).equals(pngMagic)).toBe(true)
  expect(readFileSync(touch).subarray(0, 4).equals(pngMagic)).toBe(true)
  expect(readFileSync(fav).subarray(0, 4).equals(icoMagic)).toBe(true)

  const sw = readFileSync(join(root, 'public/sw.js'), 'utf8')
  const swAssets = [...new Set([...sw.matchAll(/['"](\/[a-zA-Z0-9._-]+\.(?:png|ico|svg|webp))['"]/g)].map(m=>m[1]))]
  expect(swAssets).toContain('/badge-monochrome.png')
  for (const r of swAssets) expect(existsSync(join(root, 'public', r)) ? r : `MISSING ${r}`).toBe(r)
})

// 12s submit-recovery latch so stalled mobile uploads re-enable Save buttons.
test('item form includes 12s submit-recovery latch and visibility/focus reset',()=>{
  const html = itemFormPage({
    mode: 'new',
    nextSku: 1,
    types: ['Decor'],
    sellers: ['Owner'],
  })
  expect(html).toContain('function resetSubmitLatch()')
  expect(html).toContain('setTimeout(resetSubmitLatch, 12000)')
  expect(html).toContain("window.addEventListener('focus', resetSubmitLatch")
  expect(html).toContain("document.addEventListener('visibilitychange'")
  expect(html).toContain("b.setAttribute('data-saving', '1')")
  expect(html).toContain("b.setAttribute('data-label', b.textContent)")
})

// Public template hygiene: no private owner names, emails, or Cloudflare IDs in template files.
test('public template contains no private owner identifiers',()=>{
  const forbidden = ['DiRhonda', 'Bullybudshr', '2e663e55', '0074d1b4', 'red-beard-booth', 'red-beard-owner']
  const files = [
    'package.json',
    'wrangler.jsonc',
    'README.md',
    'src/settings.ts',
    'src/booths.ts',
    'src/labels.ts',
    'src/setup.ts',
    'src/ui.ts',
    'src/worker.ts',
  ]
  for (const rel of files) {
    const content = readFileSync(join(root, rel), 'utf8')
    for (const marker of forbidden) {
      expect(content.toLowerCase()).not.toContain(marker.toLowerCase())
    }
  }
})
