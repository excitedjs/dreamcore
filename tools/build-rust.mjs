#!/usr/bin/env node
// Build the Rust/WASM engine and stage a static browser bundle.
//
//   node tools/build-rust.mjs                       # dev  -> dist/rust
//   node tools/build-rust.mjs --release             # opt  -> dist/rust
//   node tools/build-rust.mjs --release --out dist/web
//
// The script bootstraps the wasm target and a matching wasm-bindgen CLI when
// they are missing (e.g. a fresh CI runner). The output directory is
// self-contained and can be served as-is.

import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, rmSync, copyFileSync, readdirSync, statSync, writeFileSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import os from 'node:os'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const coreDir = join(root, 'core')
const args = process.argv.slice(2)
const release = args.includes('--release')
const outIdx = args.indexOf('--out')
const outDir = resolve(root, outIdx !== -1 ? args[outIdx + 1] : join('dist', 'rust'))
const profile = release ? 'release' : 'debug'
const pkgDir = join(outDir, 'pkg')

function log(...a) { console.log('[build-rust]', ...a) }
function run(cmd, args, opts = {}) {
  console.log(`$ ${cmd} ${args.join(' ')}`)
  return execFileSync(cmd, args, { cwd: opts.cwd ?? coreDir, stdio: 'inherit', ...opts })
}
function tryRun(cmd, args) {
  try { execFileSync(cmd, args, { stdio: 'ignore' }); return true } catch { return false }
}

// --- Resolve the wasm-bindgen version pinned by Cargo.lock -----------------
function wasmBindgenVersion() {
  const lock = join(coreDir, 'Cargo.lock')
  const text = readFileSync(lock, 'utf8')
  const m = text.match(/name = "wasm-bindgen"\s*\nversion = "([^"]+)"/)
  return m ? m[1] : '0.2.130'
}
const WB_VERSION = wasmBindgenVersion()

// --- Ensure the wasm32 target is installed --------------------------------
function ensureWasmTarget() {
  const cargo = process.env.CARGO || 'cargo'
  // `cargo build --target` works if the std is present; ask rustup to add it.
  if (tryRun('rustup', ['target', 'list', '--installed']) === false) return
  let installed = ''
  try { installed = execFileSync('rustup', ['target', 'list', '--installed'], { encoding: 'utf8' }) } catch { return }
  if (!installed.includes('wasm32-unknown-unknown')) {
    log('installing wasm32-unknown-unknown target')
    tryRun('rustup', ['target', 'add', 'wasm32-unknown-unknown'])
  }
}

// --- Locate / install wasm-bindgen CLI ------------------------------------
function findWasmBindgen() {
  const candidates = [
    process.env.WASM_BINDGEN,
    join(os.homedir(), '.cargo', 'bin', process.platform === 'win32' ? 'wasm-bindgen.exe' : 'wasm-bindgen'),
    join(root, '.toolchain', 'bin', 'wasm-bindgen'),
    'wasm-bindgen',
  ].filter(Boolean)
  for (const c of candidates) {
    if (c === 'wasm-bindgen' || existsSync(c)) {
      try {
        const v = execFileSync(c, ['--version'], { encoding: 'utf8' }).trim()
        if (v.includes(WB_VERSION)) return c
        log(`found ${c} (${v}), want ${WB_VERSION}`)
      } catch { /* not usable */ }
    }
  }
  return null
}

function installWasmBindgenPrebuilt() {
  const binDir = join(root, '.toolchain', 'bin')
  mkdirSync(binDir, { recursive: true })
  const platform = process.platform
  const arch = process.arch
  const triple =
    platform === 'linux' && arch === 'x64' ? 'x86_64-unknown-linux-musl'
    : platform === 'linux' && arch === 'arm64' ? 'aarch64-unknown-linux-musl'
    : platform === 'darwin' && arch === 'arm64' ? 'aarch64-apple-darwin'
    : platform === 'darwin' && arch === 'x64' ? 'x86_64-apple-darwin'
    : null
  if (!triple) return null
  const url = `https://github.com/rustwasm/wasm-bindgen/releases/download/${WB_VERSION}/wasm-bindgen-${WB_VERSION}-${triple}.tar.gz`
  const tar = join(root, '.toolchain', 'wb.tar.gz')
  log('downloading prebuilt wasm-bindgen', WB_VERSION)
  try {
    execFileSync('curl', ['-fL', '--retry', '3', '--connect-timeout', '20', '-o', tar, url], { stdio: 'inherit' })
    execFileSync('tar', ['xzf', tar, '-C', join(root, '.toolchain')], { stdio: 'inherit' })
    // The archive contains a top-level dir with the binary.
    const extracted = join(root, '.toolchain', `wasm-bindgen-${WB_VERSION}-${triple}`, 'wasm-bindgen')
    if (existsSync(extracted)) {
      copyFileSync(extracted, join(binDir, 'wasm-bindgen'))
      tryRun('chmod', ['+x', join(binDir, 'wasm-bindgen')])
      return join(binDir, 'wasm-bindgen')
    }
  } catch (e) {
    log('prebuilt download failed:', e.message)
  }
  return null
}

function ensureWasmBindgen() {
  const found = findWasmBindgen()
  if (found) return found
  if (process.platform === 'linux' || process.platform === 'darwin') {
    const pre = installWasmBindgenPrebuilt()
    if (pre) return pre
  }
  log('installing wasm-bindgen-cli via cargo (this can take a few minutes)')
  run(process.env.CARGO || 'cargo', ['install', 'wasm-bindgen-cli', '--version', WB_VERSION])
  const home = join(os.homedir(), '.cargo', 'bin', 'wasm-bindgen')
  if (existsSync(home)) return home
  return 'wasm-bindgen'
}

function copyDir(src, dst) {
  mkdirSync(dst, { recursive: true })
  for (const entry of readdirSync(src)) {
    const s = join(src, entry)
    const d = join(dst, entry)
    if (statSync(s).isDirectory()) copyDir(s, d)
    else copyFileSync(s, d)
  }
}

// --- Build -----------------------------------------------------------------
ensureWasmTarget()
log(`cargo build (${profile}) for wasm32-unknown-unknown`)
run(process.env.CARGO || 'cargo', [
  'build', '-p', 'dc-app', '--target', 'wasm32-unknown-unknown',
  ...(release ? ['--release'] : []),
])

const wasmPath = join(coreDir, 'target', 'wasm32-unknown-unknown', profile, 'dc_app.wasm')
if (!existsSync(wasmPath)) throw new Error(`expected wasm at ${wasmPath}`)

const wb = ensureWasmBindgen()
rmSync(outDir, { recursive: true, force: true })
mkdirSync(pkgDir, { recursive: true })
log('wasm-bindgen ->', pkgDir)
run(wb, ['--target', 'web', '--out-dir', pkgDir, wasmPath])

copyFileSync(join(coreDir, 'web', 'index.html'), join(outDir, 'index.html'))
copyFileSync(join(coreDir, 'web', 'bootstrap.js'), join(outDir, 'bootstrap.js'))

// Ship the original art/lighting assets (texture atlas, glyph outlines,
// contact/irradiance data) so the Rust renderer can reuse the real art.
const assetsSrc = join(root, 'assets')
if (existsSync(assetsSrc)) {
  copyDir(assetsSrc, join(outDir, 'assets'))
}

let bytes = 0
for (const f of readdirSync(pkgDir)) bytes += statSync(join(pkgDir, f)).size
log(`staged at ${outDir} (pkg ${(bytes / 1024 / 1024).toFixed(2)} MiB)`)

// Marker used by CI/browser checks.
writeFileSync(join(outDir, 'build-info.json'), JSON.stringify({
  engine: 'dreamcore-rust',
  profile,
  wasmBindgen: WB_VERSION,
  builtAt: new Date().toISOString(),
}, null, 2))
