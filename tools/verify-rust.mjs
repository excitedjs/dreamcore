// Verify the Rust/WASM build in a real browser: serve dist/rust, boot the
// engine, collect errors and assert the canvas is actually rendering.
//
//   node tools/verify-rust.mjs

import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { existsSync, mkdirSync } from 'node:fs'
import { dirname, join, extname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import sharp from 'sharp'
import { homedir } from 'node:os'
import { readdirSync } from 'node:fs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const dist = join(root, 'dist', 'rust')
const work = join(root, 'work')
mkdirSync(work, { recursive: true })

if (!existsSync(join(dist, 'index.html'))) {
  console.error('dist/rust missing — run: node tools/build-rust.mjs')
  process.exit(2)
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.wasm': 'application/wasm',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.webp': 'image/webp',
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x')
    let rel = decodeURIComponent(url.pathname.replace(/^\/+/, '')) || 'index.html'
    const file = join(dist, rel)
    if (!file.startsWith(dist)) {
      res.writeHead(403); res.end('forbidden'); return
    }
    const data = await readFile(file)
    res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream' })
    res.end(data)
  } catch {
    res.writeHead(404); res.end('not found')
  }
})

await new Promise(r => server.listen(0, '127.0.0.1', r))
const port = server.address().port
const base = `http://127.0.0.1:${port}/`
console.log('serving', dist, 'at', base)

const errors = []
const logs = []
let browser
try {
  const candidates = []
  if (process.env.CHROME_PATH) candidates.push(process.env.CHROME_PATH)
  try {
    const root = join(homedir(), '.cache', 'ms-playwright')
    for (const d of readdirSync(root).filter(x => x.startsWith('chromium-'))) {
      candidates.push(join(root, d, 'chrome-linux64', 'chrome'))
      candidates.push(join(root, d, 'chrome-linux', 'chrome'))
    }
  } catch { /* no cache */ }
  const executablePath = candidates.find(p => existsSync(p))
  browser = await chromium.launch({
    headless: true,
    ...(executablePath ? { executablePath } : {}),
    args: [
      '--enable-webgl',
      '--ignore-gpu-blocklist',
      '--enable-unsafe-swiftshader',
      '--use-gl=angle',
      '--use-angle=swiftshader',
    ],
  })
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  page.on('console', m => {
    const t = m.text()
    if (m.type() === 'error' || /WebGL: INVALID|GL_INVALID|panicked/i.test(t)) errors.push(t)
    else logs.push(t)
  })
  page.on('pageerror', e => errors.push('pageerror: ' + e.message))

  await page.goto(base, { waitUntil: 'load', timeout: 30000 })
  await page.waitForFunction(() => document.getElementById('hud')?.textContent?.includes('WebGL2'), null, { timeout: 30000 })
  await page.waitForTimeout(1200)

  const glInfo = await page.evaluate(() => {
    const c = document.getElementById('gl')
    const gl = c.getContext('webgl2')
    const dbg = gl?.getExtension('WEBGL_debug_renderer_info')
    return {
      w: c.width, h: c.height,
      renderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : null,
      glError: gl?.getError(),
    }
  })
  console.log('canvas/gl:', JSON.stringify(glInfo))

  const shot = join(work, 'rust-slice.png')
  await page.screenshot({ path: shot })
  const stats = await sharp(shot).stats()
  const channels = stats.channels.map(c => ({ mean: +c.mean.toFixed(1), std: +c.stdev.toFixed(1) }))
  console.log('screenshot stats:', JSON.stringify(channels))
  const totalStd = channels.reduce((a, c) => a + c.std, 0)
  if (totalStd < 2) throw new Error('screenshot appears blank/uniform')

  console.log('--- engine logs ---')
  for (const l of logs.filter(x => x.includes('dreamcore-rust') || x.includes('dreamcore'))) console.log(l)

  if (errors.length) throw new Error('browser errors:\n' + errors.join('\n'))
  console.log('VERIFY_OK', shot)
} finally {
  await browser?.close()
  server.close()
}
