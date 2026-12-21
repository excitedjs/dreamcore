# Dreamcore Rust/WASM Engine — Architecture

This directory is the new engine core. The browser application is being
rebuilt from the ground up in Rust (compiled to `wasm32-unknown-unknown`) with
a thin JavaScript host. The previous implementation lived in `src/`
(JS world generation + Three.js/WebGL) and `src/render` (GLSL). We do **not**
preserve line-for-line parity; we redesign for a data-oriented, deterministic,
high-performance architecture.

## Goals

- Move all CPU-heavy logic — procedural generation, geometry compilation,
  navigation, simulation — into Rust/WASM.
- Own the WebGL2 renderer from Rust via `web-sys`; GLSL stays as the GPU shader
  source (shaders are data, not JS logic).
- Deterministic output from a 64-bit seed on both native tests and WASM.
- Zero-copy / transferable hand-off of packed vertex and index buffers.
- One codebase, two targets: native (`cargo test`/bench) and WASM (browser).
- Keep the rich visual quality of the existing town as the design target, but
  allow cleaner algorithms and better structure.

## Workspace layout

```
core/
  Cargo.toml                workspace + shared dependency versions
  crates/
    dc-math/                vectors/matrices (glam), deterministic RNG, noise
    dc-geo/                 Vertex/Mesh, primitives, packed GPU buffers
    dc-world/               generation: survey -> terrain -> roads -> zoning
                            -> blocks -> districts -> vegetation -> props
    dc-nav/                 walk graph, footpaths, routing (planned)
    dc-sim/                 residents, journeys, atmosphere/time (planned)
    dc-render/              Rust WebGL2 renderer, programs, passes, targets
    dc-assets/              asset/atlas loading & codec (planned)
    dc-app/                 cdylib + rlib: WASM entry, frame loop, camera, input
  web/                      index.html + bootstrap.js (thin host)
```

## Data flow

```
seed (u64)
  -> dc-world::generate / tile compiler
  -> dc-geo Mesh { vertices: [Vertex #[repr(C)]], indices: [u32] }
  -> dc-render upload (VAO/VBO/IBO)            [WASM memory -> GPU]
  -> GLSL passes (surface, lighting, shadow, reflection, AO, post)
  -> canvas
```

Streaming tiles are generated on demand (mirroring the proven tile model of
`src/world/v3`), but each tile is an independent, pure function of
`(seed, tile_i, tile_j)` so it can be computed on a worker and tested natively.

## ABI principles

- The JS host only loads WASM, calls `boot(canvas, seed)`, and forwards input.
- Large buffers cross as typed views into WASM memory or `Transferable`s; avoid
  per-vertex `serde`/JSON across the boundary.
- `wasm-bindgen` is used for the small control surface; bulk data uses the
  `#[repr(C)]` layouts in `dc-geo`.
- No panics across the ABI: entry points return `Result<_, JsValue>` and install
  `console_error_panic_hook`.

## Build & verify

```sh
# native unit + golden tests
cargo test --workspace

# browser bundle (needs wasm-bindgen-cli matching the wasm-bindgen version)
node tools/build-rust.mjs            # dev
node tools/build-rust.mjs --release  # optimized -> dist/rust

# headless browser verification + screenshot
node tools/verify-rust.mjs
```

CI builds the release bundle and deploys `dist/rust` to GitHub Pages from the
`rust-wasm` branch.

## Migration map (reference: legacy `src/`)

| Legacy module | New home | Notes |
| --- | --- | --- |
| `world/world-seed.js`, `v3/seed.js` | `dc-math` RNG + `dc-world::seed` | deterministic streams |
| `world/geometry.js` | `dc-geo` | TypedArray chunk builder -> `Mesh` |
| `world/v3/terrain.js`, `geology.js`, `watershed.js`, `county.js` | `dc-world::terrain` | height field + survey |
| `world/v3/roads.js`, `alignment.js`, `grade-joins.js`, `clip.js` | `dc-world::roads` | ribbons/bridges/clipping |
| `world/v3/zoning.js`, `block.js`, `block-proxy.js` | `dc-world::zoning` | compounds/pads |
| `world/v3/programs/*`, `districts/*` | `dc-world::programs` | building programs |
| `world/vegetation/*` | `dc-world::ecology` | trees/understory |
| `world/footpath.js`, `navigation.js` | `dc-nav` | walk graph/routing |
| `simulation/*`, `world/journeys.js`, `household.js` | `dc-sim` | agents/atmosphere |
| `render/renderer.js` + passes | `dc-render` | WebGL2 pipeline in Rust |
| `render/materials|lighting|post|.../*.glsl` | `dc-render/shaders` | GLSL preserved |
| `resources/*` | `dc-assets` | atlases/light volume/codec |
| `app/*` | `dc-app` + `core/web` | host, loop, input, UI |
