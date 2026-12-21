#!/usr/bin/env node
// Build the Rust/WASM engine and stage a static browser bundle in dist/rust.
//
//   node tools/build-rust.mjs            # dev (fast)
//   node tools/build-rust.mjs --release   # optimized
//
// The output directory is self-contained and can be served as-is.

import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, rmSync, copyFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import os from 'node:os'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const coreDir = join(root, 'core')
const release = process.argv.includes('--release')
const profile = release ? 'release' : 'debug'
const outDir = join(root, 'dist', 'rust')
const pkgDir = join(outDir, 'pkg')

const cargoBin = process.env.CARGO || 'cargo'
const wbCandidates = [
  process.env.WASM_BINDGEN,
  join(os.homedir(), '.cargo', 'bin', process.platform === 'win32' ? 'wasm-bindgen.exe' : 'wasm-bindgen'),
  'wasm-bindgen',
].filter(Boolean)

function findWasmBindgen() {
  for (const c of wbCandidates) {
    try {
      execFileSync(c, ['--version'], { stdio: 'ignore' })
      return c
    } catch {
      /* try next */
    }
  }
  throw new Error(
    'wasm-bindgen CLI not found. Install the matching version with:\n' +
      '  cargo install wasm-bindgen-cli --version 0.2.130',
  )
}

function run(cmd, args, opts = {}) {
  console.log(`$ ${cmd} ${args.join(' ')}`)
  execFileSync(cmd, args, { cwd: coreDir, stdio: 'inherit', ...opts })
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

console.log(`[build-rust] cargo build (${profile}) for wasm32-unknown-unknown`)
run(cargoBin, ['build', '-p', 'dc-app', '--target', 'wasm32-unknown-unknown', ...(release ? ['--release'] : [])])

const wasmPath = join(coreDir, 'target', 'wasm32-unknown-unknown', profile, 'dc_app.wasm')
if (!existsSync(wasmPath)) throw new Error(`expected wasm at ${wasmPath}`)

const wb = findWasmBindgen()
rmSync(outDir, { recursive: true, force: true })
mkdirSync(pkgDir, { recursive: true })
console.log(`[build-rust] wasm-bindgen -> ${pkgDir}`)
run(wb, ['--target', 'web', '--out-dir', pkgDir, wasmPath])

copyFileSync(join(coreDir, 'web', 'index.html'), join(outDir, 'index.html'))
copyFileSync(join(coreDir, 'web', 'bootstrap.js'), join(outDir, 'bootstrap.js'))

// Report total size.
let bytes = 0
for (const f of readdirSync(pkgDir)) bytes += statSync(join(pkgDir, f)).size
console.log(`[build-rust] staged at ${outDir} (pkg ${(bytes / 1024 / 1024).toFixed(2)} MiB)`)
