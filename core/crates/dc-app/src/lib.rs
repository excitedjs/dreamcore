//! dc-app: WASM entry point and the Rust-owned frame loop.
//!
//! Integration milestone: the real deterministic `dc_world::Survey` terrain is
//! sampled through the county survey->display frame and uploaded through the
//! Rust WebGL2 pipeline. A temporary seeded building cluster sits on the dry
//! town shelf until the roads/zoning programs land.

use std::cell::RefCell;
use std::rc::Rc;

use dc_geo::{Mesh, Vertex};
use dc_math::{Mat4, Vec3};
use dc_render::{MeshGpu, Renderer};
use dc_world::alignment::{Alignment, GradeLimit};
use dc_world::limits::{from_q, to_q};
use dc_world::roads::{RoadRibbon, RibbonOptions};
use dc_world::seed::Seed;
use dc_world::survey::Survey;
use dc_world::tile::{compile_terrain_tile, TileKey};
use wasm_bindgen::prelude::*;
use wasm_bindgen::JsCast;
use web_sys::HtmlCanvasElement;

struct FrameState {
    renderer: Renderer,
    mesh: MeshGpu,
    target_y: f32,
    angle: f32,
    last_ms: f64,
    atmo: dc_sim::Atmosphere,
    clock_el: Option<web_sys::Element>,
    hud_accum: f32,
}

#[wasm_bindgen]
pub fn engine_name() -> String {
    "dreamcore-rust".to_string()
}

/// Append one terrain-fitted survey ribbon to the display mesh.
fn append_ribbon(
    mesh: &mut Mesh,
    ribbon: &RoadRibbon,
    frame: &dc_world::frame::Frame,
    color: [f32; 3],
    extra_lift: f32,
) {
    let base = mesh.vertex_count() as u32;
    let n = ribbon.vertices.len();

    // Transform survey metres -> display metres through the county frame.
    let mut display = Vec::with_capacity(n);
    for v in &ribbon.vertices {
        let (dxq, dzq) = frame.point_to_display(to_q(v[0]), to_q(v[2]));
        display.push(Vec3::new(
            from_q(dxq) as f32,
            v[1] as f32 + extra_lift,
            from_q(dzq) as f32,
        ));
    }

    // Accumulate smooth face normals in display space.
    let mut normals = vec![Vec3::ZERO; n];
    for tri in ribbon.indices.chunks(3) {
        if tri.len() != 3 {
            continue;
        }
        let a = display[tri[0] as usize];
        let b = display[tri[1] as usize];
        let c = display[tri[2] as usize];
        let mut face = (b - a).cross(c - a);
        if face.y < 0.0 {
            face = -face;
        }
        for &idx in tri {
            normals[idx as usize] += face;
        }
    }
    for (i, p) in display.into_iter().enumerate() {
        let nrm = normals[i];
        let nrm = if nrm.length_squared() > 1e-12 { nrm.normalize() } else { Vec3::Y };
        mesh.vertices.push(Vertex::new(p, nrm, color));
    }
    for idx in &ribbon.indices {
        mesh.indices.push(base + idx);
    }
}

/// Merge another mesh (already in the same display space) into `mesh`.
fn append_mesh(mesh: &mut Mesh, other: &Mesh) {
    let base = mesh.vertex_count() as u32;
    mesh.vertices.extend(other.vertices.iter().copied());
    mesh.indices.extend(other.indices.iter().map(|i| base + i));
}

/// Rotate/translate a survey-space mesh into the county display frame.
fn transform_survey_mesh_to_display(m: &mut Mesh, frame: &dc_world::frame::Frame) {
    for v in &mut m.vertices {
        let (xq, zq) = frame.point_to_display(to_q(v.pos[0] as f64), to_q(v.pos[2] as f64));
        v.pos[0] = from_q(xq) as f32;
        v.pos[2] = from_q(zq) as f32;
        let (nxq, nzq) = frame.vec_to_display(to_q(v.normal[0] as f64), to_q(v.normal[2] as f64));
        let n = Vec3::new(from_q(nxq) as f32, v.normal[1], from_q(nzq) as f32).normalize();
        v.normal = n.to_array();
    }
}

/// Compile a radius (in tiles) ring of terrain tiles around the county seat's
/// tile and merge them in display space.
fn append_tile_terrain(
    mesh: &mut Mesh,
    survey: &Survey,
    frame: &dc_world::frame::Frame,
    seat: dc_world::survey::SurveyPoint,
) {
    const RADIUS: i32 = 7; // 15x15 tiles = 540 m
    let center_i = (seat.x / dc_world::limits::TILE_SIZE).floor() as i32;
    let center_j = (seat.z / dc_world::limits::TILE_SIZE).floor() as i32;
    for j in center_j - RADIUS..=center_j + RADIUS {
        for i in center_i - RADIUS..=center_i + RADIUS {
            let mut packet = compile_terrain_tile(survey, TileKey { i, j });
            transform_survey_mesh_to_display(&mut packet.mesh, frame);
            append_mesh(mesh, &packet.mesh);
        }
    }
}

/// Build the central road grid around the county seat and append ribbons.
/// Returns the successfully fitted `(alignment, half_width)` in trunk-first
/// order, for frontage zoning.
fn append_road_network(
    mesh: &mut Mesh,
    survey: &Survey,
    frame: &dc_world::frame::Frame,
    seat: dc_world::survey::SurveyPoint,
) -> Vec<(Alignment, f64)> {
    let cx = seat.x;
    let cz = seat.z;
    let mut built: Vec<(Alignment, f64)> = Vec::new();

    // (plan points in survey metres, half width, grade limit, extra lift)
    let roads: Vec<(Vec<[f64; 2]>, f64, GradeLimit, f32)> = vec![
        // Primary east-west and north-south trunk through the seat.
        (vec![[cx - 96.0, cz], [cx + 96.0, cz]], 4.6, GradeLimit::Trunk, 0.0),
        (vec![[cx, cz - 96.0], [cx, cz + 96.0]], 4.6, GradeLimit::Trunk, 0.03),
        // Parallel lanes.
        (vec![[cx - 88.0, cz - 34.0], [cx + 88.0, cz - 34.0]], 3.1, GradeLimit::Lane, 0.0),
        (vec![[cx - 88.0, cz + 34.0], [cx + 88.0, cz + 34.0]], 3.1, GradeLimit::Lane, 0.0),
        (vec![[cx - 34.0, cz - 88.0], [cx - 34.0, cz + 88.0]], 3.1, GradeLimit::Lane, 0.03),
        (vec![[cx + 34.0, cz - 88.0], [cx + 34.0, cz + 88.0]], 3.1, GradeLimit::Lane, 0.03),
    ];

    for (points, half_width, limit, lift) in roads {
        let alignment = match Alignment::from_plan(&points, 18.0) {
            Ok(a) => a,
            Err(_) => continue,
        };
        let options = RibbonOptions {
            half_width,
            spacing: 2.5,
            crossfall: 0.02,
            grade_limit: limit,
        };
        let ribbon = match RoadRibbon::from_survey(&alignment, options, survey) {
            Ok(r) => r,
            Err(_) => continue,
        };
        // Slightly different asphalt tone for trunks vs lanes.
        let color = if half_width > 4.0 { [0.235, 0.235, 0.245] } else { [0.285, 0.285, 0.295] };
        append_ribbon(mesh, &ribbon, frame, color, lift);
        built.push((alignment, half_width));
    }
    built
}

/// Build the display-space mesh for the home county: a framed terrain patch
/// plus a temporary seeded town cluster on the dry shelf.
fn build_world(seed_u32: u32) -> (Mesh, f32, usize, usize, usize, usize, usize) {
    let survey = Survey::new(Seed::world(seed_u32));
    let county = survey.county(0, 0);
    let frame = county.frame;
    let target_y = county.seat_elevation as f32;

    let mut mesh = Mesh::new();

    // --- Terrain from compiled 36 m tiles (shared-edge seamless) -------------
    append_tile_terrain(&mut mesh, &survey, &frame, county.seat);
    let terrain_verts = mesh.vertex_count();
    let terrain_indices = mesh.index_count();

    // --- Real frontage town: road-aligned lots + grounded building shells ----
    let roads = append_road_network(&mut mesh, &survey, &frame, county.seat);
    let frontage: Vec<dc_world::zoning::FrontageRoad<'_>> = roads
        .iter()
        .map(|(alignment, half_width)| dc_world::zoning::FrontageRoad { alignment, half_width: *half_width })
        .collect();
    let mut specs = dc_world::zoning::plan_town_with_widths(seed_u32 as u64, &survey, &frontage);
    let turn = frame.turn as f64 * std::f64::consts::FRAC_PI_2;
    for spec in &mut specs {
        let (dxq, dzq) = frame.point_to_display(to_q(spec.center[0]), to_q(spec.center[2]));
        spec.center[0] = from_q(dxq);
        spec.center[2] = from_q(dzq);
        spec.rotation_y += turn;
    }
    let town = dc_world::programs::build_town_mesh(&specs);
    append_mesh(&mut mesh, &town);
    let buildings = specs.len();

    // --- Street trees along the same successful road alignments --------------
    let mut polylines: Vec<Vec<[f64; 2]>> = Vec::with_capacity(roads.len());
    for (alignment, _) in &roads {
        let pts = alignment
            .sample(2.5)
            .map(|poses| poses.iter().map(|p| [p.position[0], p.position[2]]).collect())
            .unwrap_or_default();
        polylines.push(pts);
    }
    let centers: Vec<dc_ecology::RoadCenterline<'_>> = roads
        .iter()
        .zip(polylines.iter())
        .map(|((_, half_width), points)| dc_ecology::RoadCenterline { points, half_width: *half_width })
        .collect();
    let tree_specs = dc_ecology::plan_street_trees(seed_u32 as u64 ^ 0x7ee5, &survey, &centers);
    let mut mapped_trees: Vec<dc_ecology::TreeSpec> = Vec::with_capacity(tree_specs.len());
    for t in &tree_specs {
        let (dxq, dzq) = frame.point_to_display(to_q(t.x), to_q(t.z));
        mapped_trees.push(dc_ecology::TreeSpec {
            x: from_q(dxq),
            y: t.y,
            z: from_q(dzq),
            seed: t.seed,
            species: t.species,
            height: t.height,
        });
    }
    let forest = dc_ecology::build_forest(&mapped_trees);
    append_mesh(&mut mesh, &forest);
    let trees = mapped_trees.len();

    (mesh, target_y, terrain_verts, terrain_indices, roads.len(), buildings, trees)
}

/// Boot the Rust engine onto the given canvas and start the render loop.
#[wasm_bindgen]
pub fn boot(canvas: HtmlCanvasElement, seed: Option<u64>) -> Result<(), JsValue> {
    console_error_panic_hook::set_once();

    let window = web_sys::window().ok_or_else(|| JsValue::from_str("no window"))?;
    let dpr = window.device_pixel_ratio().max(1.0).min(2.0);
    let w = window.inner_width()?.as_f64().unwrap_or(1280.0).max(320.0);
    let h = window.inner_height()?.as_f64().unwrap_or(720.0).max(240.0);
    canvas.set_width((w * dpr) as u32);
    canvas.set_height((h * dpr) as u32);

    let seed_u32 = seed.unwrap_or(20261221) as u32;
    let (world, target_y, terrain_verts, terrain_indices, roads, buildings, trees) = build_world(seed_u32);

    let mut renderer = Renderer::new(&canvas)?;
    let mesh = renderer.upload_mesh(&world)?;
    renderer.resize(canvas.width(), canvas.height());

    web_sys::console::log_1(
        &format!(
            "[dreamcore-rust] survey seed={seed_u32} terrain_verts={terrain_verts} terrain_idx={terrain_indices} roads={roads} buildings={buildings} trees={trees} total_verts={} total_idx={} target_y={target_y:.2} canvas={}x{}",
            world.vertex_count(), world.index_count(), canvas.width(), canvas.height()
        )
        .into(),
    );

    let clock_el = window
        .document()
        .and_then(|d| d.get_element_by_id("clock"));
    let atmo = dc_sim::Atmosphere::with_seed((seed_u32 as u64) ^ 0x0a7);

    let state = Rc::new(RefCell::new(FrameState {
        renderer,
        mesh,
        target_y,
        angle: 0.7,
        last_ms: 0.0,
        atmo,
        clock_el,
        hud_accum: 0.0,
    }));
    let raf: Rc<RefCell<Option<Closure<dyn FnMut(f64)>>>> = Rc::new(RefCell::new(None));

    let state_cb = state.clone();
    let raf_cb = raf.clone();
    *raf.borrow_mut() = Some(Closure::wrap(Box::new(move |now_ms: f64| {
        let mut s = state_cb.borrow_mut();
        let dt = if s.last_ms > 0.0 { ((now_ms - s.last_ms) / 1000.0) as f32 } else { 0.016 };
        s.last_ms = now_ms;
        s.angle += dt * 0.06;

        // Advance the deterministic clock/weather and refresh the HUD at ~4 Hz.
        s.atmo.update(dt as f64);
        s.hud_accum += dt;
        if s.hud_accum >= 0.25 {
            s.hud_accum = 0.0;
            if let Some(el) = &s.clock_el {
                let text = format!("{} · {}", s.atmo.clock_text(), s.atmo.weather().label());
                el.set_text_content(Some(&text));
            }
        }

        let aspect = (s.renderer.size().0 as f32) / (s.renderer.size().1 as f32).max(1.0);
        let radius = 205.0;
        let eye = Vec3::new(
            s.angle.cos() * radius,
            s.target_y + 108.0 + (s.angle.sin() * 8.0),
            s.angle.sin() * radius,
        );
        let target = Vec3::new(0.0, s.target_y + 3.0, 0.0);
        let view = Mat4::look_at_rh(eye, target, Vec3::Y);
        let proj = Mat4::perspective_rh(48.0_f32.to_radians(), aspect, 0.5, 900.0);
        let vp = proj * view;
        s.renderer.draw(&s.mesh, &vp, eye);
        drop(s);

        let pending = raf_cb.borrow();
        if let Some(cb) = pending.as_ref() {
            if let Some(win) = web_sys::window() {
                let _ = win.request_animation_frame(cb.as_ref().unchecked_ref());
            }
        }
    }) as Box<dyn FnMut(f64)>));

    if let Some(cb) = raf.borrow().as_ref() {
        window.request_animation_frame(cb.as_ref().unchecked_ref())?;
    }
    std::mem::forget(raf);
    Ok(())
}
