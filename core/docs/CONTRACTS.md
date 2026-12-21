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

## Roads / alignment (owner: tm-roads-port-neqga, landed)

```rust
dc_world::alignment::{Alignment, Pose, GradeLimit, AlignmentError, GradeViolation}
Alignment::from_plan(points: &[[f64;2]], radius: f64) -> Result<Self,_>
Alignment::from_control_points(points: &[[f64;3]], radius: f64) -> Result<Self,_>
Alignment::length(&self) -> f64
Alignment::pose_at(&self, station: f64) -> Option<Pose>
Alignment::sample(&self, spacing: f64) -> Result<Vec<Pose>,_>
Alignment::validate_grade(&self, GradeLimit::Trunk|Lane) -> Result<(),GradeViolation>

dc_world::roads::{RoadRibbon, RibbonOptions, RoadRibbonError, ROAD_LIFT, WALK_LIFT, SIDEWALK_W}
RibbonOptions { half_width: f64, spacing: f64, crossfall: f64, grade_limit: GradeLimit }
RoadRibbon::from_survey(&Alignment, RibbonOptions, &Survey) -> Result<RoadRibbon,_>
// RoadRibbon { vertices: Vec<[f64;3]> survey metres, indices: Vec<u32> upward }
```

- `Pose { station, position:[f64;3], normal:[f64;2], ... }`; normal is the
  horizontal side vector. Buildings/frontage should offset along `pose.normal`.
- Grade limits: Trunk 6%, Lane 8%; crossfall capped 2%; ROAD_LIFT 0.055 m.
- App integration maps ribbon survey vertices through `County.frame` and
  accumulates display-space normals (see `dc-app::append_ribbon`).

## Zoning / programs (owner: tm-zoning-port-dfaan, in progress)

Handoff API (may be refined before final):

```rust
dc_world::zoning::{FrontageRoad, plan_town_with_widths, plan_town}
struct FrontageRoad<'a> { pub alignment: &'a Alignment, pub half_width: f64 }
plan_town_with_widths(seed: u64, survey: &Survey, roads: &[FrontageRoad<'_>]) -> Vec<BuildingSpec>
plan_town(seed, survey, &[Alignment]) -> Vec<BuildingSpec>   // uses 4.0 m half-width
dc_world::programs::build_town_mesh(&[BuildingSpec]) -> dc_geo::Mesh
```

Integration frame transform (important):
- Forward-map each `spec.center` X/Z through the county Frame with
  `from_q(frame.point_to_display(to_q(x), to_q(z)))` componentwise; leave Y.
- Display rotation: `rotation_y = spec.rotation_y + frame.turn as f64 * FRAC_PI_2`.
- The spec local `+Z` faces the road.
- Supply `FrontageRoad { alignment, half_width }` in the same order as the
  successful ribbons; put trunk roads first so lot-conflict resolution is stable.

## Tile streaming (next architectural core — not yet implemented)

Faithful target from `src/world/v3/compile.js` + `town-stream.js`:

- `TileKey { i: i64, j: i64 }`, tile = 36 m (`limits::TILE_SIZE`), 12×12 cells.
- A tile compiler is a PURE function of `(world Seed, i, j)` (and a cached
  immutable `Survey`/macro fields). It must be runnable on native and wasm.
- Output `TilePacket` carries packed `Mesh`-compatible vertex/index buffers plus
  support/height/ray metadata later; bulk data crosses via typed views /
  Transferable, never per-vertex serde.
- Streaming policy: keep a 4×4 full-tile window around the walker plus a ring of
  proxy/LOD tiles; moving one tile shifts the local-origin Frame and re-bases
  positions so large coordinates stay f32-stable.
- dc-app currently builds one centered county patch; it will evolve to request
  tiles around a camera/walker and merge visible `TilePacket`s into GPU meshes.

## Renderer (owner: tm-render-port-1und8)

- Must preserve `dc_render::Renderer::{new,resize,size,upload_mesh,draw}` and
  `dc_render::MeshGpu` signatures used by `dc-app`.
- Shaders move under `core/crates/dc-render/shaders/` and are included with
  `include_str!`; GLSL source is data and stays version `#version 300 es`.
