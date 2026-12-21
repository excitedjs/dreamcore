# Cross-crate contracts (integration notes)

This file records stable-ish APIs that parallel workers agree on, so downstream
modules can build against them before every crate is finished. Update it when an
API lands in code. The TeamLeader owns final integration.

## Coordinate conventions

- Internal world/terrain math is in **survey metres (f64)**.
- Fixed-point ticks (`Q = 1024` ticks/m) and quarter-turn frames live in
  `dc_world::limits` and `dc_world::frame::Frame`.
- Conversion to display space must go through `Survey::home_frame()` /
  `Frame::point_to_display`; never assume survey == display axes.
- `dc-geo` consumes f32 at the mesh boundary; domain math stays f64.

## Terrain / survey (owner: tm-terrain-port-alq7k)

Planned public API (from the terrain worker):

```rust
Survey::new(seed: dc_world::seed::Seed) -> Survey

survey.region(column: i64, row: i64) -> Region
survey.county(column: i64, row: i64) -> County
survey.basin(column: i64, row: i64) -> Basin
survey.pass(column: i64, lower_row: i64) -> Pass
survey.home_frame() -> dc_world::frame::Frame

dc_world::terrain::height_at(x: f64, z: f64, survey: &Survey) -> f64
dc_world::terrain::sample_at(x: f64, z: f64, survey: &Survey) -> TerrainSample
```

Landed field details (all scalars `f64`, survey metres):

- `TerrainSample { elevation, water_surface: Option<f64>, flood_elevation }`
- `Pass { position: SurveyPoint, elevation }`; `SurveyPoint { x, z }`
- `County { column, row, seed, seat, seat_elevation, frame, basin, north_pass, south_pass }`
- `Basin::{channel_at(x) -> ChannelSample, river_arms() -> [Vec<ChannelSample>; 2], lake() -> LakeBasin}`
- `ChannelSample { center: SurveyPoint, surface_elevation, half_width, depth }`
- `LakeBasin { center: SurveyPoint, surface_elevation, half_length, half_width }`
- 13 dc-world tests enforce determinism, bounds, continuity at divides
  (<0.01 m), saddle geometry and dry/flood-cleared county seats (grade < 0.06).

- Terrain evaluation (`height_at`/`sample_at`) is a pure function of
  `(x, z, survey)` and MUST NOT depend on county placement or mutable state, so
  roads and buildings can query height independently of seat placement.
- Determinism is required: same `Seed` + coordinates => identical results on
  native and wasm.

### Downstream consumers

- `roads.rs` / `alignment.rs`: query `height_at` for ribbon grading, saddles and
  bridges; use `county(...).north_pass/south_pass` for macro passes.
- `zoning.rs` / `programs.rs`: pad/grade building lots via `sample_at`.
- `dc-nav`: consumes finished surface heights/grades (later), not raw survey.

## Renderer (owner: tm-render-port-1und8)

- Must preserve `dc_render::Renderer::{new,resize,size,upload_mesh,draw}` and
  `dc_render::MeshGpu` signatures used by `dc-app`.
- Shaders move under `core/crates/dc-render/shaders/` and are included with
  `include_str!`; GLSL source is data and stays version `#version 300 es`.
