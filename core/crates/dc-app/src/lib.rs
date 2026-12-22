//! dc-app: WASM entry point and the Rust-owned frame loop.
//!
//! Terrain and nearby county towns stream in one global survey space.

mod camera;
mod content;
mod shop;
mod sidewalk;
mod stream;
mod town;
pub mod walk;

use std::cell::RefCell;
use std::rc::{Rc, Weak};

use dc_geo::Mesh;
use dc_math::{Mat4, Vec3};
use dc_render::Renderer;
use dc_world::seed::Seed;
use dc_world::survey::Survey;
use wasm_bindgen::prelude::*;
use wasm_bindgen::JsCast;
use web_sys::HtmlCanvasElement;

use camera::{CameraRig, Listener};
use stream::TileStream;
use town::{county_at_tile, CountyStream};

struct FrameState {
    renderer: Rc<Renderer>,
    towns: CountyStream,
    terrain: TileStream,
    camera: Rc<RefCell<CameraRig>>,
    _controls: Vec<Listener>,
    last_ms: f64,
    atmo: dc_sim::Atmosphere,
    clock_el: Option<web_sys::Element>,
    hud_accum: f32,
    ray_accum: f32,
}

thread_local! {
    // The frame loop owns the renderer. Asynchronous asset uploads borrow it
    // when they finish without extending the lifetime of the frame loop.
    static MATERIAL_RENDERER: RefCell<Weak<Renderer>> = const { RefCell::new(Weak::new()) };
}

impl FrameState {
    fn draw_frame(&mut self, now_ms: f64) {
        let dt = if self.last_ms > 0.0 {
            ((now_ms - self.last_ms) / 1000.0) as f32
        } else {
            0.016
        };
        self.last_ms = now_ms;

        let (focus, eye, view, walking) = {
            let mut camera = self.camera.borrow_mut();
            let camera_dt = dt.clamp(0.0, 0.1);
            camera.update(camera_dt, &self.terrain, &self.towns);
            let eye = camera.eye();
            (camera.focus(), eye, camera.view(eye), camera.is_walking())
        };
        let center = stream::tile_at(focus);
        if let Err(error) = self.terrain.ensure(center) {
            web_sys::console::warn_1(&error);
        }
        if let Err(error) =
            self.towns
                .ensure(self.terrain.survey(), self.terrain.center(), &self.renderer)
        {
            web_sys::console::warn_1(&error);
        }

        self.atmo.update(f64::from(dt));
        self.hud_accum += dt;
        if self.hud_accum >= 0.25 {
            self.hud_accum = 0.0;
            if let Some(el) = &self.clock_el {
                let (column, row) = county_at_tile(center);
                let center = self.terrain.center();
                let (roads, buildings) = self.towns.content_counts();
                let mode = if walking { "步行" } else { "环绕" };
                let text = format!(
                    "{mode} · {} {} · c{column},{row} t{},{} · {} tile · {roads}路/{buildings}楼",
                    self.atmo.clock_text(),
                    self.atmo.weather().label(),
                    center.i,
                    center.j,
                    self.terrain.loaded_tiles(),
                );
                el.set_text_content(Some(&text));
            }
        }

        // Feed shader time for animated rain (seamless 16 s phase inside).
        self.renderer.set_time((now_ms / 1000.0) as f32);

        // Drive the shadow-casting light from the simulated sun/moon.
        let light_dir = self.atmo.light_direction();
        let intensity = 0.10 + 0.95 * self.atmo.daylight();
        self.renderer.set_sun(light_dir.to_array(), intensity);

        // Drive fog/sky/wetness from the simulated weather state.
        let w = self.atmo.weather_state();
        self.renderer.set_atmosphere(
            self.atmo.daylight(),
            w.cloud as f32,
            w.rain as f32,
            w.mist as f32,
            w.wet as f32,
        );

        // Feed the BVH reflection proxies (nearest building boxes) a few times
        // per second; the set only changes when the cached county set moves.
        self.ray_accum += dt;
        if self.ray_accum >= 0.5 {
            self.ray_accum = 0.0;
            let boxes = self.towns.ray_boxes(focus, 256);
            if let Err(error) = self.renderer.set_ray_scene(&boxes) {
                web_sys::console::warn_1(&error);
            }
        }

        let (width, height) = self.renderer.size();
        let aspect = width as f32 / (height as f32).max(1.0);
        let near = if walking { 0.05 } else { 0.5 };
        let proj = Mat4::perspective_rh(48.0_f32.to_radians(), aspect, near, 900.0);
        let mut meshes = [self.terrain.mesh(); 2 * town::MAX_TOWNS + 1];
        let mut mesh_count = 1;
        for mesh in self.towns.meshes() {
            meshes[mesh_count] = mesh;
            mesh_count += 1;
        }
        self.renderer
            .draw_world(&meshes[..mesh_count], &(proj * view), eye, focus);
    }
}

#[wasm_bindgen]
pub fn engine_name() -> String {
    "dreamcore-rust".to_string()
}

#[wasm_bindgen]
pub fn material_texture_indices() -> Vec<u8> {
    dc_render::material_texture_indices().to_vec()
}

#[wasm_bindgen]
pub fn material_texture_sizes() -> Vec<u32> {
    dc_render::MATERIAL_TEXTURE_SIZES.to_vec()
}

/// Upload one decoded texture pair to the renderer created by `boot`.
#[wasm_bindgen]
pub fn upload_material(
    index: u8,
    albedo: &[u8],
    surface: &[u8],
    calibration: &[f32],
) -> Result<(), JsValue> {
    let calibration = calibration
        .try_into()
        .map_err(|_| JsValue::from_str("materials: expected three calibration channels"))?;
    MATERIAL_RENDERER.with(|active| {
        let renderer = active
            .borrow()
            .upgrade()
            .ok_or_else(|| JsValue::from_str("materials: call boot before uploading textures"))?;
        renderer.upload_material(index, albedo, surface, calibration)
    })
}

#[wasm_bindgen]
pub fn sign_texture_size() -> Vec<u32> {
    dc_render::SIGN_TEXTURE_SIZE.to_vec()
}

/// Upload decoded shop signage to the renderer created by `boot`.
#[wasm_bindgen]
pub fn upload_sign(id: u8, rgba: &[u8], width: u32, height: u32) -> Result<(), JsValue> {
    MATERIAL_RENDERER.with(|active| {
        let renderer = active
            .borrow()
            .upgrade()
            .ok_or_else(|| JsValue::from_str("shop signs: call boot before uploading textures"))?;
        renderer.upload_sign(id, rgba, width, height)
    })
}

/// Merge another mesh (already in the same display space) into `mesh`.
fn append_mesh(mesh: &mut Mesh, other: &Mesh) {
    let base = mesh.vertex_count() as u32;
    mesh.vertices.extend(other.vertices.iter().copied());
    mesh.indices.extend(other.indices.iter().map(|i| base + i));
}

/// Parse `?county=i,j` from the page URL (defaults to county (0,0)).
fn read_county_param(window: &web_sys::Window) -> (i64, i64) {
    let Ok(search) = window.location().search() else {
        return (0, 0);
    };
    for pair in search.trim_start_matches('?').split('&') {
        let Some(value) = pair.strip_prefix("county=") else {
            continue;
        };
        let mut parts = value.split(',');
        let col = parts.next().and_then(|s| s.parse::<i64>().ok());
        let row = parts.next().and_then(|s| s.parse::<i64>().ok());
        if let (Some(c), Some(r)) = (col, row) {
            return (c, r);
        }
    }
    (0, 0)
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
    let survey = Survey::new(Seed::world(seed_u32));
    let (county_col, county_row) = read_county_param(&window);
    let county = survey.county(county_col, county_row);
    let seat = Vec3::new(
        county.seat.x as f32,
        county.seat_elevation as f32,
        county.seat.z as f32,
    );
    let center = stream::tile_at(seat);

    let mut renderer = Renderer::new(&canvas)?;
    let terrain = TileStream::new(survey, stream::RADIUS, center, &renderer)?;
    let mut towns = CountyStream::new(seed_u32);
    towns.ensure(terrain.survey(), center, &renderer)?;
    renderer.resize(canvas.width(), canvas.height());
    let (roads, buildings) = towns.content_counts();

    web_sys::console::log_1(
        &format!(
            "[dreamcore-rust] seed={seed_u32} county=({county_col},{county_row}) tile=({}, {}) tiles={} towns={} roads={roads} buildings={buildings} canvas={}x{}",
            center.i, center.j, terrain.loaded_tiles(), towns.county_count(), canvas.width(), canvas.height()
        )
        .into(),
    );

    let clock_el = window.document().and_then(|d| d.get_element_by_id("clock"));
    let atmo = dc_sim::Atmosphere::with_seed((seed_u32 as u64) ^ 0x0a7);

    let camera = Rc::new(RefCell::new(CameraRig::new(seat)));
    let controls = camera::bind_controls(&window, &canvas, &camera)?;
    let renderer = Rc::new(renderer);
    let upload_target = Rc::downgrade(&renderer);
    let mut state = FrameState {
        renderer,
        towns,
        terrain,
        camera,
        _controls: controls,
        last_ms: 0.0,
        atmo,
        clock_el,
        hud_accum: 0.25,
        ray_accum: 1.0,
    };
    let raf: Rc<RefCell<Option<Closure<dyn FnMut(f64)>>>> = Rc::new(RefCell::new(None));

    let raf_cb = raf.clone();
    *raf.borrow_mut() = Some(Closure::wrap(Box::new(move |now_ms: f64| {
        state.draw_frame(now_ms);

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
    MATERIAL_RENDERER.with(|active| active.replace(upload_target));
    Ok(())
}
