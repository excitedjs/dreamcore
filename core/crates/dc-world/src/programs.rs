//! Housing patterns and façade geometry for planned frontage lots.

use dc_geo::{Mesh, Vertex};
use dc_math::{hash_seed_str, Rng, Vec3};

use crate::zoning::{BuildingSpec, BuildingStyle, FOUNDATION_DEPTH};

// Body, eaves, flat roof and parapet (100), glazed and framed openings
// (384), two bands (32), and two balconies (72).
const SHELL_VERTEX_BUDGET: usize = 588;
const SHELL_INDEX_BUDGET: usize = 882;
const MAX_DETAIL_FLOORS: u32 = 6;
const WINDOW_HEIGHT: f64 = 1.648;
const GLASS_OFFSET: f64 = 0.030;

#[derive(Clone, Copy)]
enum Roof {
    Concrete,
    RedTile,
    GrayTile,
}

impl Roof {
    fn rise(self) -> f64 {
        match self {
            Self::Concrete => 0.36,
            Self::RedTile => 0.95,
            Self::GrayTile => 0.61,
        }
    }
}

#[derive(Clone, Copy)]
enum BalconyLayout {
    Pair,
    Ends,
    Inner,
    Paired,
    Alternating,
    Outer,
}

impl BalconyLayout {
    fn includes(self, edge: usize, bays: usize) -> bool {
        // These smaller buildings have at most two mirrored pairs of bays.
        // Round an even row's inner pair toward the two central bays.
        let inner = (bays - 2) / 2;
        match self {
            Self::Pair => edge == 1,
            Self::Ends => edge == 0,
            Self::Inner => edge == inner,
            Self::Paired => edge == inner || edge + 1 == inner,
            Self::Alternating => edge % 2 == 0,
            Self::Outer => edge < 2,
        }
    }
}

struct HousingPattern {
    name: &'static str,
    wall: u32,
    roof: Roof,
    roof_color: u32,
    storeys: u32,
    frame: u32,
    trim: u32,
    rail_paint: u32,
    balconies: BalconyLayout,
    window_width: f64,
}

// The six standard housing drawings in src/world/architecture.js. Roof
// finish colors come from estateRoof in src/world/districts/houses.js.
const BRICK_PATTERNS: [HousingPattern; 3] = [
    HousingPattern {
        name: "红砖工房",
        wall: 0xa35941,
        roof: Roof::GrayTile,
        roof_color: 0x606662,
        storeys: 3,
        frame: 0x3e5d53,
        trim: 0xc0b292,
        rail_paint: 0x4b695a,
        balconies: BalconyLayout::Pair,
        window_width: 1.77,
    },
    HousingPattern {
        name: "青砖里院",
        wall: 0x8c928b,
        roof: Roof::GrayTile,
        roof_color: 0x606662,
        storeys: 3,
        frame: 0x605349,
        trim: 0xb2aa95,
        rail_paint: 0x526157,
        balconies: BalconyLayout::Inner,
        window_width: 1.69,
    },
    HousingPattern {
        name: "褐砖住宅",
        wall: 0xa67e64,
        roof: Roof::RedTile,
        roof_color: 0x855d4e,
        storeys: 4,
        frame: 0x6a6051,
        trim: 0xc6bca4,
        rail_paint: 0xa79981,
        balconies: BalconyLayout::Outer,
        window_width: 1.96,
    },
];

const PLASTER_PATTERNS: [HousingPattern; 2] = [
    HousingPattern {
        name: "红瓦粉墙",
        wall: 0xd6c8a9,
        roof: Roof::RedTile,
        roof_color: 0x855d4e,
        storeys: 4,
        frame: 0x5c6e5b,
        trim: 0xa47962,
        rail_paint: 0x948370,
        balconies: BalconyLayout::Ends,
        window_width: 1.85,
    },
    HousingPattern {
        name: "黄墙板楼",
        wall: 0xceae7a,
        roof: Roof::Concrete,
        roof_color: 0x85887d,
        storeys: 5,
        frame: 0x685c51,
        trim: 0x91644d,
        rail_paint: 0xbd9b79,
        balconies: BalconyLayout::Alternating,
        window_width: 2.01,
    },
];

const CONCRETE_PATTERNS: [HousingPattern; 1] = [HousingPattern {
    name: "白瓷砖新村",
    wall: 0xdddcd0,
    roof: Roof::Concrete,
    roof_color: 0x85887d,
    storeys: 5,
    frame: 0x426867,
    trim: 0x547975,
    rail_paint: 0x80a19c,
    balconies: BalconyLayout::Paired,
    window_width: 2.09,
}];

fn style_patterns(style: BuildingStyle) -> &'static [HousingPattern] {
    match style {
        BuildingStyle::BrickResidential => &BRICK_PATTERNS,
        BuildingStyle::PlasterResidential => &PLASTER_PATTERNS,
        BuildingStyle::ConcreteCommercial => &CONCRETE_PATTERNS,
    }
}

pub(crate) fn planned_housing(style: BuildingStyle, rng: &mut Rng) -> (u32, [f32; 3]) {
    let patterns = style_patterns(style);
    let pattern = &patterns[rng.range_i32(0, patterns.len() as i32 - 1) as usize];
    let floors = pattern.storeys + u32::from(rng.range_i32(0, 3) == 0);
    // Apply masonry batch and building finish to the full color. These four
    // draws preserve the frontage RNG sequence for existing seed layouts.
    let batch = rng.range_f32(0.925, 1.042);
    let finish = rng.range_f32(0.963, 1.037);
    let wall = shade(rgb(pattern.wall), batch * finish);
    (floors, wall)
}

fn pattern_for(spec: &BuildingSpec) -> &'static HousingPattern {
    // The planner applies one brightness factor to the whole palette color.
    // Recover that family from chromaticity, which survives the brightness
    // variation and the app's survey-to-display transform.
    let chromaticity = |color: [f32; 3]| {
        let total = color.iter().sum::<f32>().max(f32::EPSILON);
        color.map(|channel| channel / total)
    };
    let chroma = chromaticity(spec.tone);
    let distance = |pattern: &HousingPattern| {
        let color = chromaticity(rgb(pattern.wall));
        chroma
            .iter()
            .zip(color)
            .map(|(a, b)| (a - b).powi(2))
            .sum::<f32>()
    };
    style_patterns(spec.style)
        .iter()
        .min_by(|a, b| distance(a).total_cmp(&distance(b)))
        .expect("each building style has a housing pattern")
}

fn rgb(color: u32) -> [f32; 3] {
    [16, 8, 0].map(|shift| ((color >> shift) & 0xff) as f32 / 255.0)
}

fn shade(color: [f32; 3], factor: f32) -> [f32; 3] {
    color.map(|channel| (channel * factor).min(1.0))
}

/// Build a mesh in the coordinate space of `specs` (survey metres for the
/// output of `plan_town`). The body extends below the pad to meet the terrain.
pub fn build_town_mesh(specs: &[BuildingSpec]) -> Mesh {
    build_town_mesh_with_shops(specs, |_| false)
}

/// Reserve space above selected street entrances for shop fascia and signs.
pub fn build_town_mesh_with_shops(
    specs: &[BuildingSpec],
    has_shop: impl Fn(&BuildingSpec) -> bool,
) -> Mesh {
    let mut mesh = Mesh::with_capacity(
        specs.len() * SHELL_VERTEX_BUDGET,
        specs.len() * SHELL_INDEX_BUDGET,
    );
    for spec in specs {
        let mut building = BuildingMesh {
            mesh: &mut mesh,
            center: spec.center,
            rotation: spec.rotation_y.sin_cos(),
        };
        let pattern = pattern_for(spec);
        let half_width = spec.width * 0.5;
        let half_depth = spec.depth * 0.5;
        let facades = [
            Facade {
                outward: [0.0, 1.0],
                distance: half_depth,
                half_span: half_width,
            },
            Facade {
                outward: [1.0, 0.0],
                distance: half_width,
                half_span: half_depth,
            },
            Facade {
                outward: [0.0, -1.0],
                distance: half_depth,
                half_span: half_width,
            },
            Facade {
                outward: [-1.0, 0.0],
                distance: half_width,
                half_span: half_depth,
            },
        ];

        let eaves = spec.height - pattern.roof.rise().min(spec.height * 0.25);
        let wall_top = eaves - 0.18_f64.min(spec.height * 0.08);
        let trim = rgb(pattern.trim);
        building.add_box(
            [-half_width, -FOUNDATION_DEPTH, -half_depth],
            [half_width, wall_top, half_depth],
            spec.tone,
        );
        building.add_box(
            [-half_width - 0.06, wall_top, -half_depth - 0.06],
            [half_width + 0.06, eaves, half_depth + 0.06],
            trim,
        );
        append_roof(&mut building, &facades, spec, pattern, eaves);
        append_facades(
            &mut building,
            &facades,
            spec,
            pattern,
            wall_top,
            has_shop(spec),
        );
    }
    mesh
}

fn append_roof(
    building: &mut BuildingMesh<'_>,
    facades: &[Facade; 4],
    spec: &BuildingSpec,
    pattern: &HousingPattern,
    eaves: f64,
) {
    let roof_color = rgb(pattern.roof_color);
    match pattern.roof {
        Roof::Concrete => {
            for facade in facades {
                let outer = facade.half_span;
                let rim = 0.16_f64.min(outer * 0.3).min(facade.distance * 0.3);
                let inner = outer - rim;
                let p = |u, y, offset| facade.point(u, y, offset);
                let y = spec.height;
                facade.panel(building, [-outer, outer], [eaves, y], 0.0, spec.tone);
                building.face(
                    [
                        p(-outer, y, 0.0),
                        p(outer, y, 0.0),
                        p(inner, y, -rim),
                        p(-inner, y, -rim),
                    ],
                    [0.0, 1.0, 0.0],
                    roof_color,
                );
                building.face(
                    [
                        p(inner, eaves, -rim),
                        p(-inner, eaves, -rim),
                        p(-inner, y, -rim),
                        p(inner, y, -rim),
                    ],
                    facade.normal(-1.0, 0.0),
                    roof_color,
                );
            }
            let [hx, hz] = [spec.width * 0.5, spec.depth * 0.5];
            let deck = eaves + ((spec.height - eaves) * 0.1).min(0.02);
            building.face(
                [
                    [-hx, deck, hz],
                    [hx, deck, hz],
                    [hx, deck, -hz],
                    [-hx, deck, -hz],
                ],
                [0.0, 1.0, 0.0],
                roof_color,
            );
        }
        Roof::RedTile | Roof::GrayTile => {
            let rise = spec.height - eaves;
            for facade in [facades[0], facades[2]] {
                let half = facade.half_span;
                let run = facade.distance;
                let length = run.hypot(rise);
                building.face(
                    [
                        facade.point(-half, eaves, 0.0),
                        facade.point(half, eaves, 0.0),
                        facade.point(half, spec.height, -run),
                        facade.point(-half, spec.height, -run),
                    ],
                    facade.normal(rise / length, run / length),
                    roof_color,
                );
            }
            for facade in [facades[1], facades[3]] {
                building.face(
                    [
                        facade.point(-facade.half_span, eaves, 0.0),
                        facade.point(facade.half_span, eaves, 0.0),
                        facade.point(0.0, spec.height, 0.0),
                    ],
                    facade.normal(1.0, 0.0),
                    spec.tone,
                );
            }
        }
    }
}

fn append_facades(
    building: &mut BuildingMesh<'_>,
    facades: &[Facade; 4],
    spec: &BuildingSpec,
    pattern: &HousingPattern,
    wall_top: f64,
    has_shop: bool,
) {
    // Tone retains the lot's seeded finish after the app moves it to display
    // space. Use it for small changes to the standard drawing and balcony row.
    let finish_key = spec
        .tone
        .iter()
        .fold(hash_seed_str(pattern.name), |key, channel| {
            key.rotate_left(21) ^ u64::from(channel.to_bits())
        });
    let mut rng = Rng::new(finish_key);
    let window_width = pattern.window_width * (0.97 + 0.06 * rng.next_f64());
    let floors = spec.floors.min(MAX_DETAIL_FLOORS);
    let pitch = wall_top / f64::from(floors.max(1));
    let balcony_floor = rng.range_i32(1, (floors as i32 - 1).max(1)) as u32;
    let balcony_floor = if has_shop {
        balcony_floor.max(2)
    } else {
        balcony_floor
    };
    let preferred_edge = rng.range_i32(0, 1) as usize;
    let trim = rgb(pattern.trim);
    let frame_color = rgb(pattern.frame).map(|channel| channel * 0.82 + 0.13);
    let glass = shade(rgb(pattern.frame), 0.39);
    for (side, facade) in facades.iter().enumerate() {
        let street = side == 0;
        let facade_width = facade.half_span * 2.0;
        let bays = if side % 2 == 0 {
            (facade_width / 3.4).round().clamp(2.0, 4.0) as usize
        } else {
            2
        };
        let bay_width = facade_width / bays as f64;
        let width = window_width.min(bay_width * 0.74);
        let height = WINDOW_HEIGHT.min(pitch * 0.60);
        // Keep one mirrored balcony pair in its pattern's eligible bays.
        let balcony_edge = [preferred_edge, 1 - preferred_edge]
            .into_iter()
            .find(|&edge| edge * 2 + 1 < bays && pattern.balconies.includes(edge, bays));
        for floor in 0..floors {
            let base = pitch * f64::from(floor);
            if floor == 1 || floor == 3 {
                let span = facade.half_span + 0.018;
                facade.panel(
                    building,
                    [-span, span],
                    [base - 0.07, base + 0.03],
                    0.018,
                    trim,
                );
            }
            for bay in 0..bays {
                let u = (bay as f64 + 0.5) * bay_width - facade.half_span;
                let x = [u - width * 0.5, u + width * 0.5];
                let center_y = base + pitch * 0.53;
                let y = [center_y - height * 0.5, center_y + height * 0.5];
                if street {
                    facade.panel(
                        building,
                        [x[0] - 0.07, x[1] + 0.07],
                        [y[0] - 0.065, y[1] + 0.065],
                        0.016,
                        frame_color,
                    );
                }
                facade.panel(building, x, y, GLASS_OFFSET, glass);
                let edge = bay.min(bays - 1 - bay);
                if street && floor == balcony_floor && Some(edge) == balcony_edge {
                    append_balcony(
                        building,
                        *facade,
                        u,
                        base,
                        bay_width,
                        trim,
                        rgb(pattern.rail_paint),
                    );
                }
            }
        }
    }
}

fn append_balcony(
    building: &mut BuildingMesh<'_>,
    facade: Facade,
    u: f64,
    floor: f64,
    bay_width: f64,
    slab: [f32; 3],
    rail: [f32; 3],
) {
    let x = [u - bay_width * 0.38, u + bay_width * 0.38];
    let deck = 0.65;
    building.add_box(
        facade.point(x[0], floor - 0.14, 0.0),
        facade.point(x[1], floor + 0.05, deck),
        slab,
    );
    let y = [floor + 0.05, floor + 0.91];
    facade.panel(building, x, y, deck - 0.02, rail);
    for side in [-1.0, 1.0] {
        let edge = u + (x[1] - u) * side;
        let near = 0.07;
        let far = deck - 0.02;
        let [start, end] = if side < 0.0 { [near, far] } else { [far, near] };
        building.face(
            [
                facade.point(edge, y[0], start),
                facade.point(edge, y[0], end),
                facade.point(edge, y[1], end),
                facade.point(edge, y[1], start),
            ],
            [side, 0.0, 0.0],
            rail,
        );
    }
}

#[derive(Clone, Copy)]
struct Facade {
    outward: [f64; 2],
    distance: f64,
    half_span: f64,
}

impl Facade {
    fn point(self, along: f64, y: f64, offset: f64) -> [f64; 3] {
        let [nx, nz] = self.outward;
        let distance = self.distance + offset;
        [nx * distance + nz * along, y, nz * distance - nx * along]
    }

    fn normal(self, horizontal: f64, vertical: f64) -> [f64; 3] {
        [
            self.outward[0] * horizontal,
            vertical,
            self.outward[1] * horizontal,
        ]
    }

    fn panel(
        self,
        building: &mut BuildingMesh<'_>,
        [left, right]: [f64; 2],
        [bottom, top]: [f64; 2],
        offset: f64,
        color: [f32; 3],
    ) {
        building.face(
            [
                self.point(left, bottom, offset),
                self.point(right, bottom, offset),
                self.point(right, top, offset),
                self.point(left, top, offset),
            ],
            self.normal(1.0, 0.0),
            color,
        );
    }
}

struct BuildingMesh<'a> {
    mesh: &'a mut Mesh,
    center: [f64; 3],
    rotation: (f64, f64),
}

impl BuildingMesh<'_> {
    fn add_box(&mut self, min: [f64; 3], max: [f64; 3], color: [f32; 3]) {
        let first = self.mesh.vertex_count();
        self.mesh.add_box(Vec3::ZERO, Vec3::ONE, color);
        let Self {
            center, rotation, ..
        } = *self;
        for vertex in &mut self.mesh.vertices[first..] {
            let pos = core::array::from_fn(|axis| {
                if vertex.pos[axis] < 0.0 {
                    min[axis]
                } else {
                    max[axis]
                }
            });
            *vertex = orient_vertex(center, rotation, pos, vertex.normal.map(f64::from), color);
        }
    }

    fn face<const N: usize>(
        &mut self,
        positions: [[f64; 3]; N],
        normal: [f64; 3],
        color: [f32; 3],
    ) {
        let base = self.mesh.vertex_count() as u32;
        self.mesh.vertices.extend(
            positions.map(|pos| orient_vertex(self.center, self.rotation, pos, normal, color)),
        );
        self.mesh
            .indices
            .extend_from_slice(&[base, base + 1, base + 2]);
        if N == 4 {
            self.mesh
                .indices
                .extend_from_slice(&[base, base + 2, base + 3]);
        }
    }
}

fn orient_vertex(
    center: [f64; 3],
    rotation: (f64, f64),
    [x, y, z]: [f64; 3],
    [nx, ny, nz]: [f64; 3],
    color: [f32; 3],
) -> Vertex {
    let [x, z] = rotate_y(x, z, rotation);
    let [nx, nz] = rotate_y(nx, nz, rotation);
    Vertex {
        pos: [
            (center[0] + x) as f32,
            (center[1] + y) as f32,
            (center[2] + z) as f32,
        ],
        normal: [nx as f32, ny as f32, nz as f32],
        color,
    }
}

fn rotate_y(x: f64, z: f64, (sin, cos): (f64, f64)) -> [f64; 2] {
    [x * cos + z * sin, z * cos - x * sin]
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::frame::Frame;
    use std::f64::consts::{FRAC_PI_2, FRAC_PI_4};

    fn spec(rotation_y: f64) -> BuildingSpec {
        BuildingSpec {
            center: [24.0, 8.0, -33.0],
            rotation_y,
            width: 6.0,
            depth: 10.0,
            height: 9.0,
            floors: 3,
            style: BuildingStyle::BrickResidential,
            tone: [0.61, 0.40, 0.31],
        }
    }

    #[test]
    fn mesh_is_deterministic_grounded_and_has_valid_indices() {
        let specs = [spec(0.0), spec(FRAC_PI_4)];
        let mesh = build_town_mesh(&specs);
        let repeat = build_town_mesh(&specs);
        assert_eq!(mesh.vertices, repeat.vertices);
        assert_eq!(mesh.indices, repeat.indices);
        assert!(mesh.vertex_count() > 96);
        assert!(mesh.index_count() > 144);
        assert_valid_triangles(&mesh);
        assert!(mesh.vertices.iter().any(|vertex| vertex.pos[1] < 7.0));
        let top = mesh
            .vertices
            .iter()
            .find(|vertex| vertex.pos[1] == 17.0)
            .unwrap();
        assert_ne!(top.color, specs[0].tone);
    }

    fn assert_valid_triangles(mesh: &Mesh) {
        assert_eq!(mesh.index_count() % 3, 0);
        assert!(mesh
            .indices
            .iter()
            .all(|&index| (index as usize) < mesh.vertex_count()));
        for tri in mesh.indices.chunks_exact(3) {
            let a = &mesh.vertices[tri[0] as usize];
            let b = &mesh.vertices[tri[1] as usize];
            let c = &mesh.vertices[tri[2] as usize];
            let ab = Vec3::from_array(b.pos) - Vec3::from_array(a.pos);
            let ac = Vec3::from_array(c.pos) - Vec3::from_array(a.pos);
            assert!(ab.cross(ac).dot(Vec3::from_array(a.normal)) > 0.0);
        }
    }

    #[test]
    fn rotation_applies_to_corners_and_normals_and_matches_the_frame() {
        let spec = spec(FRAC_PI_4);
        let mesh = build_town_mesh(&[spec]);
        let s = std::f32::consts::FRAC_1_SQRT_2;
        let front_normal = Vec3::new(s, 0.0, s);
        let front_corner = Vec3::new(
            24.0 + 8.0 * s,
            (8.0 - FOUNDATION_DEPTH) as f32,
            -33.0 + 2.0 * s,
        );
        assert!(mesh.vertices.iter().any(|vertex| {
            Vec3::from_array(vertex.normal).distance(front_normal) < 1e-6
                && Vec3::from_array(vertex.pos).distance(front_corner) < 1e-5
        }));
        for turn in 0..4 {
            let frame = Frame::from_ticks(1024, -1024, turn);
            let (x, z) = frame.vec_to_display(0, 1);
            let [dx, dz] = rotate_y(0.0, 1.0, (f64::from(turn) * FRAC_PI_2).sin_cos());
            assert!((dx - x as f64).abs() < 1e-12 && (dz - z as f64).abs() < 1e-12);
        }
    }

    #[test]
    fn planned_wall_tones_resolve_to_all_six_coordinated_patterns() {
        let mut rng = Rng::new(42);
        let mut names = std::collections::BTreeSet::new();
        for style in [
            BuildingStyle::BrickResidential,
            BuildingStyle::PlasterResidential,
            BuildingStyle::ConcreteCommercial,
        ] {
            for _ in 0..64 {
                let (floors, tone) = planned_housing(style, &mut rng);
                let pattern = pattern_for(&BuildingSpec {
                    style,
                    tone,
                    ..spec(0.0)
                });
                assert!((pattern.storeys..=pattern.storeys + 1).contains(&floors));
                let wall = rgb(pattern.wall);
                let batch = tone[0] / wall[0];
                assert!((0.925 * 0.963..=1.042 * 1.037).contains(&batch));
                assert!(tone
                    .iter()
                    .zip(wall)
                    .all(|(actual, base)| (actual - base * batch).abs() < 1e-6));
                names.insert(pattern.name);
            }
        }
        assert_eq!(names.len(), 6);
    }

    #[test]
    fn every_facade_has_glass_and_the_largest_shell_stays_in_budget() {
        for style in [
            BuildingStyle::BrickResidential,
            BuildingStyle::PlasterResidential,
            BuildingStyle::ConcreteCommercial,
        ] {
            for pattern in style_patterns(style) {
                let spec = BuildingSpec {
                    style,
                    tone: rgb(pattern.wall),
                    width: 14.0,
                    depth: 18.0,
                    height: 19.8,
                    floors: 6,
                    ..spec(FRAC_PI_4)
                };
                let mesh = build_town_mesh(&[spec]);
                assert!(mesh.vertex_count() <= SHELL_VERTEX_BUDGET);
                assert!(mesh.index_count() <= SHELL_INDEX_BUDGET);
                assert_valid_triangles(&mesh);

                let glass = shade(rgb(pattern.frame), 0.39);
                let mut glass_by_facade = [0; 4];
                let inverse = (-spec.rotation_y).sin_cos();
                let planes = [
                    (1, 1.0, spec.depth * 0.5),
                    (0, 1.0, spec.width * 0.5),
                    (1, -1.0, spec.depth * 0.5),
                    (0, -1.0, spec.width * 0.5),
                ];
                for vertex in mesh.vertices.iter().filter(|vertex| vertex.color == glass) {
                    let [x, _, z] = vertex.pos.map(f64::from);
                    let local = rotate_y(x - spec.center[0], z - spec.center[2], inverse);
                    let [nx, _, nz] = vertex.normal.map(f64::from);
                    let normal = rotate_y(nx, nz, inverse);
                    let (side, &(axis, sign, distance)) = planes
                        .iter()
                        .enumerate()
                        .find(|(_, (axis, sign, _))| (normal[*axis] - sign).abs() < 1e-6)
                        .unwrap();
                    assert!((local[axis] * sign - distance - GLASS_OFFSET).abs() < 1e-5);
                    glass_by_facade[side] += 1;
                }
                assert_eq!(glass_by_facade, [96, 48, 96, 48]);
                assert_eq!(
                    mesh.vertices
                        .iter()
                        .filter(|vertex| vertex.color == rgb(pattern.rail_paint))
                        .count(),
                    24
                );
                assert!(mesh
                    .vertices
                    .iter()
                    .any(|vertex| vertex.color == rgb(pattern.roof_color)));
            }
        }
    }
}
