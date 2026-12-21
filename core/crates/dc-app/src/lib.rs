//! dc-app: WASM entry point and the Rust-owned frame loop.

use std::cell::RefCell;
use std::rc::Rc;

use dc_math::{Mat4, Vec3};
use dc_render::{MeshGpu, Renderer};
use dc_world::{generate, WorldConfig};
use wasm_bindgen::prelude::*;
use wasm_bindgen::JsCast;
use web_sys::HtmlCanvasElement;

struct FrameState {
    renderer: Renderer,
    mesh: MeshGpu,
    angle: f32,
    last_ms: f64,
}

#[wasm_bindgen]
pub fn engine_name() -> String {
    "dreamcore-rust".to_string()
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

    let mut config = WorldConfig::default();
    if let Some(s) = seed {
        config.seed = s;
    }

    let world = generate(&config);
    let mut renderer = Renderer::new(&canvas)?;
    let mesh = renderer.upload_mesh(&world.mesh)?;
    renderer.resize(canvas.width(), canvas.height());

    web_sys::console::log_1(
        &format!(
            "[dreamcore-rust] seed={} verts={} indices={} buildings={} canvas={}x{}",
            config.seed, world.stats.vertices, world.stats.indices, world.stats.buildings,
            canvas.width(), canvas.height()
        )
        .into(),
    );

    let state = Rc::new(RefCell::new(FrameState { renderer, mesh, angle: 0.6, last_ms: 0.0 }));
    let raf: Rc<RefCell<Option<Closure<dyn FnMut(f64)>>>> = Rc::new(RefCell::new(None));

    let state_cb = state.clone();
    let raf_cb = raf.clone();
    *raf.borrow_mut() = Some(Closure::wrap(Box::new(move |now_ms: f64| {
        let mut s = state_cb.borrow_mut();
        let dt = if s.last_ms > 0.0 { ((now_ms - s.last_ms) / 1000.0) as f32 } else { 0.016 };
        s.last_ms = now_ms;
        s.angle += dt * 0.08;

        let aspect = (s.renderer.size().0 as f32) / (s.renderer.size().1 as f32).max(1.0);
        let radius = 105.0;
        let eye = Vec3::new(
            s.angle.cos() * radius,
            52.0 + (s.angle.sin() * 6.0),
            s.angle.sin() * radius,
        );
        let view = Mat4::look_at_rh(eye, Vec3::new(0.0, 5.0, 0.0), Vec3::Y);
        let proj = Mat4::perspective_rh(48.0_f32.to_radians(), aspect, 0.5, 400.0);
        let vp = proj * view;
        s.renderer.draw(&s.mesh, &vp);
        drop(s);

        let pending = raf_cb.borrow();
        if let Some(cb) = pending.as_ref() {
            if let Some(w) = web_sys::window() {
                let _ = w.request_animation_frame(cb.as_ref().unchecked_ref());
            }
        }
    }) as Box<dyn FnMut(f64)>));

    if let Some(cb) = raf.borrow().as_ref() {
        window.request_animation_frame(cb.as_ref().unchecked_ref())?;
    }
    // Keep the closure alive for the lifetime of the page.
    std::mem::forget(raf);
    Ok(())
}
