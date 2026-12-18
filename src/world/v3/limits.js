// v3 World Generator canonical constants, fixed-point quantization and safety/budget limits.
export const ALGO_ID='worldgen-v3'
export const SCHEMA_VERSION=5
export const CONTENT_VERSION=1

// Fixed-point ticks: 1024 ticks per metre (exact powers of two for Float32 conversion at window scale).
export const Q=1024
export const TILE_SIZE=36
export const TILE_TICKS=TILE_SIZE*Q // 36864
export const CELL_SIZE=3
export const CELL_TICKS=CELL_SIZE*Q // 3072
export const CELLS_PER_TILE=TILE_SIZE/CELL_SIZE // 12

// Domain guard: leave 512 tiles of headroom inside JS safe integer arithmetic.
export const MAX_SAFE_TILE=Math.floor(Number.MAX_SAFE_INTEGER/TILE_TICKS)-512

// L0 macro pitches (metres).
export const REGION_PITCH=4608
export const BASIN_PITCH=1152
export const COUNTY_PITCH=1152

// Walker & transition engineering limits (must match src/simulation/navigation.js).
export const WALKER_RADIUS=0.26
export const WALKER_EYE=1.58
export const WALKER_STEP_UP=0.345
export const WALKER_DROP_MAX=0.44
export const WALKER_SUBSTEP=0.092
export const HEADROOM_MIN=2.1

export const STAIR_MAX_RISE=0.17
export const STAIR_MIN_TREAD=0.30
export const STAIR_MAX_RISES_PER_FLIGHT=10
export const LANDING_MIN_LEN=1.2
export const PATH_MIN_WIDTH=1.5
export const GATE_MIN_WIDTH=1.8
export const RAMP_MAX_GRADE=1/12
export const NATURAL_WALK_MAX_GRADE=0.35

export const TRUNK_MAX_GRADE=0.06
export const LANE_MAX_GRADE=0.08
export const CROSSFALL_MAX=0.02

// Hard budgets per tile.
export const MAX_SEGMENTS_PER_CELL=32
export const MAX_BIN_TRIS=64
export const MAX_PROXY_TRIS=3500
export const MAX_FULL_TRIS=250000
export const MAX_RAY_PRIMS_PER_TILE=42000

// 15-level semantic seed hierarchy registry (L01..L15).
export const SEED_LEVELS=Object.freeze([
  'world',      // L01: Root world survey frame, year, orientation
  'region',     // L02: Macro biome / timber & tile supply / naming stems
  'geoClimate', // L03: Regional geology & rainfall knots
  'basin',      // L04: Watershed, river channel, lakes, passes
  'county',     // L05: Town seat, employers, public programme, housing cohorts
  'sector',     // L06: 老街 / 新城区 / 文教区 / 工业区 / 城郊村落 / 山野
  'district',   // L07: 街区 street section, trees, utilities, trade rhythm
  'compound',   // L08: 小区 / 商区 / 学校 / 医院 / 公园 / 影院 / 厂区 / 菜场 / 村落
  'zone',       // L09: 操场 / 跑道 / 球场 / 前场 / 庭院 / 后勤 / 菜园 / 车棚
  'building',   // L10: Building archetype, footprint, floors, threshold
  'wing',       // L11: Wing, stairwell, corridor, through-bay, wet stack
  'floor',      // L12: Ground lobby/shop, regular floor, top parapet
  'unit',       // L13: Household, classroom, office, shop tenancy
  'fixture',    // L14: Window, grille, balcony, hood, AC, enamel sign, door
  'detail',     // L15: Clothesline, basin, pot, bicycle, creeper, plaster wear
])
