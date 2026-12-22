use dc_ecology::{build_forest, build_tree, plan_street_trees, RoadCenterline, Species, TreeSpec};
use dc_geo::Mesh;
use dc_math::Vec3;
use dc_world::roads::SIDEWALK_W;
use dc_world::seed::Seed;
use dc_world::survey::Survey;
use dc_world::terrain::{height_at, sample_at};

fn spec(species: Species, seed: u64) -> TreeSpec {
    TreeSpec {
        x: 50.0,
        y: 8.0,
        z: -120.0,
        seed,
        species,
        height: 10.0,
    }
}

fn bounds(mesh: &Mesh) -> (Vec3, Vec3) {
    mesh.vertices.iter().fold(
        (Vec3::splat(f32::INFINITY), Vec3::splat(f32::NEG_INFINITY)),
        |(lo, hi), vertex| {
            let p = Vec3::from_array(vertex.pos);
            (lo.min(p), hi.max(p))
        },
    )
}

#[test]
fn tree_meshes_are_seeded_and_have_outward_winding_and_ground_contact() {
    for species in Species::ALL {
        for seed in (0..32).chain([42, 8128]) {
            let tree = spec(species, seed);
            let mesh = build_tree(tree);
            let repeat = build_tree(tree);
            assert_eq!(mesh.vertex_bytes(), repeat.vertex_bytes());
            assert_eq!(mesh.index_bytes(), repeat.index_bytes());
            assert_ne!(
                mesh.vertex_bytes(),
                build_tree(spec(species, seed + 1)).vertex_bytes()
            );
            assert!((1700..=2500).contains(&mesh.vertex_count()));
            assert_eq!(mesh.index_count() % 3, 0);
            assert!(mesh
                .indices
                .iter()
                .all(|&i| (i as usize) < mesh.vertex_count()));
            let (lo, hi) = bounds(&mesh);
            assert!(((tree.y - 0.16)..tree.y).contains(&f64::from(lo.y)));
            assert!((f64::from(hi.y) - (tree.y + tree.height)).abs() < 1e-5);

            for v in &mesh.vertices {
                assert!(Vec3::from_array(v.pos).is_finite());
                assert!((Vec3::from_array(v.normal).length() - 1.0).abs() < 1e-5);
                assert!(v.color.iter().all(|c| (0.0..=1.0).contains(c)));
            }
            assert!(mesh
                .vertices
                .iter()
                .any(|v| v.color[0] > 0.65 && v.color[1] > 0.65));
            assert!(mesh.vertices.iter().any(|v| v.color[1] > v.color[0] + 0.05));
            for triangle in mesh.indices.chunks_exact(3) {
                let [a, b, c] =
                    [triangle[0], triangle[1], triangle[2]].map(|i| mesh.vertices[i as usize]);
                let u = Vec3::from_array(b.pos) - Vec3::from_array(a.pos);
                let v = Vec3::from_array(c.pos) - Vec3::from_array(a.pos);
                let face = u.cross(v);
                assert!(
                    [a, b, c]
                        .iter()
                        .all(|p| face.dot(Vec3::from_array(p.normal)) > 0.0),
                    "{species:?}, seed {seed}, triangle {triangle:?}"
                );
            }
        }
    }
}

#[test]
fn species_have_distinct_silhouettes() {
    for seed in [0, 19, 42, 8128] {
        let width = |species| {
            let (lo, hi) = bounds(&build_tree(spec(species, seed)));
            (hi.x - lo.x).max(hi.z - lo.z)
        };
        let skirt = |species| {
            build_tree(spec(species, seed))
                .vertices
                .iter()
                .filter(|v| v.color[1] > v.color[0] + 0.05)
                .map(|v| v.pos[1])
                .fold(f32::INFINITY, f32::min)
        };
        assert!(width(Species::Poplar) < 0.60 * width(Species::Plane));
        assert!(width(Species::Pagoda) > width(Species::Camphor));
        assert!(skirt(Species::Willow) + 0.9 < skirt(Species::Pagoda));
    }
    assert!(Species::Poplar.height_range()[0] > Species::Pagoda.height_range()[1]);
}

#[test]
fn forest_preserves_vertices_and_offsets_indices() {
    let first = spec(Species::Plane, 42);
    let second = TreeSpec {
        x: 65.0,
        ..spec(Species::Camphor, 43)
    };
    let a = build_tree(first);
    let b = build_tree(second);
    let merged = build_forest(&[first, second]);
    assert_eq!(merged.vertex_count(), a.vertex_count() + b.vertex_count());
    assert_eq!(merged.index_count(), a.index_count() + b.index_count());
    assert_eq!(merged.vertices[..a.vertex_count()], a.vertices);
    assert_eq!(merged.vertices[a.vertex_count()..], b.vertices);
    assert_eq!(merged.indices[..a.index_count()], a.indices);
    for (&actual, index) in merged.indices[a.index_count()..].iter().zip(b.indices) {
        assert_eq!(actual, index + a.vertex_count() as u32);
    }
    assert_eq!(build_forest(&[]).vertex_count(), 0);
}

#[test]
fn street_rows_follow_centerline_station_and_rest_on_dry_terrain() {
    let survey = Survey::new(Seed::world(42));
    let seat = survey.county(0, 0).seat;
    let points = [
        [seat.x - 55.0, seat.z],
        [seat.x + 7.0, seat.z],
        [seat.x + 7.0, seat.z],
        [seat.x + 55.0, seat.z],
    ];
    let road = RoadCenterline {
        points: &points,
        half_width: 4.0,
    };
    let trees = plan_street_trees(271, &survey, &[road]);
    assert_eq!(trees, plan_street_trees(271, &survey, &[road]));
    assert_ne!(trees, plan_street_trees(272, &survey, &[road]));
    assert!((22..=30).contains(&trees.len()));
    for side in [-1.0, 1.0] {
        let row: Vec<_> = trees
            .iter()
            .filter(|t| side * (t.z - seat.z) > 0.0)
            .collect();
        assert!(row.len() >= 11);
        for pair in row.windows(2) {
            assert!((6.0..=9.0).contains(&(pair[1].x - pair[0].x)));
        }
    }
    for &tree in &trees {
        assert_eq!(tree.y, height_at(tree.x, tree.z, &survey));
        assert!(sample_at(tree.x, tree.z, &survey).water_surface.is_none());
        let verge = (tree.z - seat.z).abs() - road.half_width - SIDEWALK_W;
        assert!((0.8..=1.5).contains(&verge));
        let [low, high] = tree.species.height_range();
        assert!((low..high).contains(&tree.height));
    }
}

#[test]
fn planner_rejects_submerged_roads_and_leaves_crossings_clear() {
    let survey = Survey::new(Seed::world(42));
    let county = survey.county(0, 0);
    let seat = county.seat;
    let river = [-32.0, -16.0, 0.0, 16.0, 32.0].map(|dx| {
        let p = county.basin.channel_at(seat.x + dx).center;
        [p.x, p.z]
    });
    assert!(plan_street_trees(
        7,
        &survey,
        &[RoadCenterline {
            points: &river,
            half_width: 0.5
        }]
    )
    .is_empty());

    let across = [[seat.x - 55.0, seat.z], [seat.x + 55.0, seat.z]];
    let along = [[seat.x, seat.z - 55.0], [seat.x, seat.z + 55.0]];
    let roads = [
        RoadCenterline {
            points: &across,
            half_width: 4.0,
        },
        RoadCenterline {
            points: &along,
            half_width: 4.5,
        },
    ];
    let trees = plan_street_trees(7, &survey, &roads);
    assert!(trees.len() >= 36);
    for tree in trees {
        assert!((tree.x - seat.x).abs() >= roads[1].half_width + SIDEWALK_W + 0.55);
        assert!((tree.z - seat.z).abs() >= roads[0].half_width + SIDEWALK_W + 0.55);
    }
}
