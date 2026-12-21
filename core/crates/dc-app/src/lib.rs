//! dc-app: WASM entry point and the Rust-owned frame loop.
//!
//! Integration milestone: the real deterministic `dc_world::Survey` terrain is
//! sampled through the county survey->display frame and uploaded through the
//! Rust WebGL2 pipeline. A temporary seeded building cluster sits on the dry
//! town shelf until the roads/zoning programs land.

use std::cell::RefCell;
use std::rc::Rc;

use dc_geo::{Mesh, Vertex};
use dc_math::{hash2, Mat4, Vec3};
use dc_render::{MeshGpu, Renderer};
use dc_world::alignment::{Alignment, GradeLimit};
use dc_world::limits::{from_q, to_q};
use dc_world::roads::{RoadRibbon, RibbonOptions};
use dc_world::seed::Seed;
use dc_world::survey::Survey;
use dc_world::terrain::{sample_at, TerrainSample};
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

/// Sample the survey field at a display-space point by inverse-mapping through
/// the county frame. Returns the survey sample (metres).
fn sample_display(survey: &Survey, frame: &dc_world::frame::Frame, dx: f64, dz: f64) -> TerrainSample {
    let (uq, vq) = frame.point_to_survey(to_q(dx), to_q(dz));
    sample_at(from_q(uq), from_q(vq), survey)
}

fn terrain_color(s: &TerrainSample, x: f32, z: f32) -> [f32; 3] {
    if s.water_surface.is_some() {
        // River / lake water.
        return [0.16, 0.34, 0.50];
    }
    let h = s.elevation as f32;
    let t = ((h - 3.0) / 48.0).clamp(0.0, 1.0);
    let grass = [0.235, 0.365, 0.195];
    let dry = [0.46, 0.43, 0.29];
    let rock = [0.44, 0.43, 0.41];
    let mut c = [
        grass[0] + (dry[0] - grass[0]) * t,
        grass[1] + (dry[1] - grass[1]) * t,
        grass[2] + (dry[2] - grass[2]) * t,
    ];
    let rock_t = ((h - 34.0) / 60.0).clamp(0.0, 1.0);
    c[0] += (rock[0] - c[0]) * rock_t;
    c[1] += (rock[1] - c[1]) * rock_t;
    c[2] += (rock[2] - c[2]) * rock_t;
    // Fine deterministic tonal variation.
    let v = 0.92 + 0.16 * hash2((x * 0.35) as i32, (z * 0.35) as i32, 0x51ee);
    [c[0] * v, c[1] * v, c[2] * v]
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

/// Build the central road grid around the county seat and append it.
/// Returns the number of ribbons successfully built.
fn append_road_network(mesh: &mut Mesh, survey: &Survey, frame: &dc_world::frame::Frame, seat: dc_world::survey::SurveyPoint) -> usize {
    let cx = seat.x;
    let cz = seat.z;
    let mut built = 0usize;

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
        built += 1;
    }
    built
}

/// Build the display-space mesh for the home county: a framed terrain patch
/// plus a temporary seeded town cluster on the dry shelf.
fn build_world(seed_u32: u32) -> (Mesh, f32, usize, usize, usize) {
    let survey = Survey::new(Seed::world(seed_u32));
    let county = survey.county(0, 0);
    let frame = county.frame;
    let target_y = county.seat_elevation as f32;

    let mut mesh = Mesh::new();

    // --- Framed terrain heightfield -----------------------------------------
    const HALF: f32 = 250.0;
    const SEG: u32 = 200;
    let row = SEG + 1;
    let step = (HALF * 2.0) / SEG as f32;

    // Precompute rendered heights (water uses its surface stage).
    let mut heights = vec![0.0f32; (row * row) as usize];
    let mut samples = Vec::with_capacity((row * row) as usize);
    for iz in 0..row {
        for ix in 0..row {
            let dx = -HALF + ix as f32 * step;
            let dz = -HALF + iz as f32 * step;
            let s = sample_display(&survey, &frame, dx as f64, dz as f64);
            let y = s.water_surface.unwrap_or(s.elevation) as f32;
            heights[(iz * row + ix) as usize] = y;
            samples.push((s, dx, dz, y));
        }
    }

    for iz in 0..row {
        for ix in 0..row {
            let i = iz * row + ix;
            let (s, dx, dz, y) = samples[i as usize];
            // Central-difference normal in display space.
            let hl = heights[(iz * row + ix.saturating_sub(1)) as usize];
            let hr = heights[(iz * row + (ix + 1).min(SEG)) as usize];
            let hd = heights[(iz.saturating_sub(1) * row + ix) as usize];
            let hu = heights[((iz + 1).min(SEG) * row + ix) as usize];
            let dhdx = (hr - hl) / (2.0 * step);
            let dhdz = (hu - hd) / (2.0 * step);
            let n = Vec3::new(-dhdx, 1.0, -dhdz).normalize();
            let color = terrain_color(&s, dx, dz);
            mesh.vertices.push(Vertex::new(Vec3::new(dx, y, dz), n, color));
        }
    }
    for iz in 0..SEG {
        for ix in 0..SEG {
            let a = iz * row + ix;
            let b = a + 1;
            let c = a + row;
            let d = c + 1;
            mesh.indices.extend_from_slice(&[a, c, b, b, c, d]);
        }
    }
    let terrain_verts = mesh.vertex_count();
    let terrain_indices = mesh.index_count();

    // --- Temporary town cluster on the dry seat shelf ------------------------
    let mut rng = dc_math::Rng::new(seed_u32 as u64 ^ 0xb17d);
    let palette: [[f32; 3]; 8] = [
        [0.78, 0.72, 0.62], [0.72, 0.55, 0.45], [0.62, 0.66, 0.70], [0.80, 0.78, 0.70],
        [0.55, 0.60, 0.58], [0.70, 0.60, 0.52], [0.66, 0.68, 0.72], [0.82, 0.74, 0.58],
    ];
    let mut buildings = 0usize;
    for _ in 0..260 {
        if buildings >= 72 {
            break;
        }
        let dx = rng.range_f32(-128.0, 128.0);
        let dz = rng.range_f32(-128.0, 128.0);
        let s = sample_display(&survey, &frame, dx as f64, dz as f64);
        if s.water_surface.is_some() || (s.elevation - s.flood_elevation).abs() < 0.0 {
            // require above flood stage
        }
        if s.water_surface.is_some() || s.elevation < s.flood_elevation + 0.5 {
            continue;
        }
        // Keep slopes gentle for the placeholder buildings.
        let e = 1.6;
        let hx = (sample_display(&survey, &frame, (dx + e) as f64, dz as f64).elevation
            - sample_display(&survey, &frame, (dx - e) as f64, dz as f64).elevation)
            / (2.0 * e as f64);
        let hz = (sample_display(&survey, &frame, dx as f64, (dz + e) as f64).elevation
            - sample_display(&survey, &frame, dx as f64, (dz - e) as f64).elevation)
            / (2.0 * e as f64);
        if (hx * hx + hz * hz).sqrt() > 0.12 {
            continue;
        }
        let w = rng.range_f32(3.4, 6.6);
        let d = rng.range_f32(3.4, 6.6);
        let h = rng.range_f32(3.2, 12.0);
        let ground = s.elevation as f32;
        let color = palette[(rng.next_u64() as usize) % palette.len()];
        let tone = rng.range_f32(0.92, 1.05);
        mesh.add_box(
            Vec3::new(dx, ground + h * 0.5, dz),
            Vec3::new(w * 0.5, h * 0.5, d * 0.5),
            [color[0] * tone, color[1] * tone, color[2] * tone],
        );
        buildings += 1;
    }

    let roads = append_road_network(&mut mesh, &survey, &frame, county.seat);

    (mesh, target_y, terrain_verts, terrain_indices, roads)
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
    let (world, target_y, terrain_verts, terrain_indices, roads) = build_world(seed_u32);

    let mut renderer = Renderer::new(&canvas)?;
    let mesh = renderer.upload_mesh(&world)?;
    renderer.resize(canvas.width(), canvas.height());

    web_sys::console::log_1(
        &format!(
            "[dreamcore-rust] survey seed={seed_u32} terrain_verts={terrain_verts} terrain_idx={terrain_indices} roads={roads} total_verts={} total_idx={} target_y={target_y:.2} canvas={}x{}",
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
