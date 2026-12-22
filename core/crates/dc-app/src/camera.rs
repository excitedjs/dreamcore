use std::cell::RefCell;
use std::rc::Rc;

use dc_math::{Mat4, Vec2, Vec3};
use js_sys::{Function, Promise, Reflect};
use wasm_bindgen::{prelude::Closure, JsCast, JsValue};
use web_sys::{
    AddEventListenerOptions, Document, Event, EventTarget, HtmlCanvasElement, HtmlElement,
    KeyboardEvent, MouseEvent, PointerEvent, WheelEvent, Window,
};

use crate::stream::TileStream;
use crate::town::CountyStream;
use crate::walk::WalkRig;

const TARGET_LIFT: f32 = 3.0;
const MOVE_SPEED: f32 = 90.0;
const ORBIT_PER_PIXEL: f32 = 0.006;
const CLICK_SLOP: u32 = 3;

// Each direction accepts both keys independently.
const MOVE_KEYS: [&str; 8] = [
    "KeyW",
    "ArrowUp",
    "KeyS",
    "ArrowDown",
    "KeyA",
    "ArrowLeft",
    "KeyD",
    "ArrowRight",
];

pub(crate) struct CameraRig {
    focus: Vec3,
    yaw: f32,
    pitch: f32,
    distance: f32,
    interacted: bool,
    keys: [bool; MOVE_KEYS.len()],
    drag: Option<Drag>,
    walk: Option<WalkRig>,
    pointer_locked: bool,
}

struct Drag {
    id: i32,
    x: i32,
    y: i32,
    start_x: i32,
    start_y: i32,
    moved: bool,
}

impl CameraRig {
    pub(crate) fn new(seat: Vec3) -> Self {
        Self {
            focus: seat + TARGET_LIFT * Vec3::Y,
            yaw: 0.7,
            pitch: 0.49,
            distance: 233.0,
            interacted: false,
            keys: [false; MOVE_KEYS.len()],
            drag: None,
            walk: None,
            pointer_locked: false,
        }
    }

    fn movement(&self) -> Vec2 {
        let [w, up, s, down, a, left, d, right] = self.keys;
        let forward = (i8::from(w || up) - i8::from(s || down)) as f32;
        let strafe = (i8::from(d || right) - i8::from(a || left)) as f32;
        Vec2::new(strafe, forward)
    }

    pub(crate) fn update(&mut self, dt: f32, terrain: &TileStream, towns: &CountyStream) {
        let movement = self.movement();
        if let Some(walk) = &mut self.walk {
            walk.advance(movement, dt, towns.colliders(), |pos| {
                let ground = terrain.ground_at(pos);
                towns.sidewalk_height_at(pos).map_or(ground, |y| y.max(ground))
            });
        } else {
            self.advance_orbit(dt);
            let terrain_height = terrain.height_at(self.focus);
            self.focus.y +=
                (terrain_height + TARGET_LIFT - self.focus.y) * (1.0 - (-8.0 * dt).exp());
        }
    }

    fn advance_orbit(&mut self, dt: f32) {
        if !self.interacted {
            self.yaw = (self.yaw + 0.06 * dt).rem_euclid(std::f32::consts::TAU);
        }
        let [strafe, forward] = self.movement().to_array();
        let (sin, cos) = self.yaw.sin_cos();
        let travel = Vec3::new(
            -cos * forward + sin * strafe,
            0.0,
            -sin * forward - cos * strafe,
        );
        self.focus += travel.normalize_or_zero() * (MOVE_SPEED * dt);
    }

    fn toggle_walk(&mut self) {
        self.interacted = true;
        self.drag = None;
        self.pointer_locked = false;
        if let Some(walk) = self.walk.take() {
            self.focus = walk.feet() + TARGET_LIFT * Vec3::Y;
        } else {
            self.walk = Some(WalkRig::new(self.focus - TARGET_LIFT * Vec3::Y, self.yaw));
        }
    }

    fn drag_by(&mut self, dx: f32, dy: f32) {
        if let Some(walk) = &mut self.walk {
            walk.look_by(dx * ORBIT_PER_PIXEL, -dy * ORBIT_PER_PIXEL);
        } else {
            self.yaw = (self.yaw - dx * ORBIT_PER_PIXEL).rem_euclid(std::f32::consts::TAU);
            self.pitch = (self.pitch + dy * ORBIT_PER_PIXEL).clamp(0.18, 1.35);
        }
    }

    pub(crate) fn is_walking(&self) -> bool {
        self.walk.is_some()
    }

    pub(crate) fn focus(&self) -> Vec3 {
        self.walk.as_ref().map_or(self.focus, WalkRig::feet)
    }

    pub(crate) fn eye(&self) -> Vec3 {
        if let Some(walk) = &self.walk {
            return walk.eye();
        }
        let (yaw_sin, yaw_cos) = self.yaw.sin_cos();
        let (pitch_sin, pitch_cos) = self.pitch.sin_cos();
        self.focus + Vec3::new(yaw_cos * pitch_cos, pitch_sin, yaw_sin * pitch_cos) * self.distance
    }

    pub(crate) fn view(&self, eye: Vec3) -> Mat4 {
        if let Some(walk) = &self.walk {
            Mat4::look_to_rh(eye, walk.look_direction(), Vec3::Y)
        } else {
            Mat4::look_at_rh(eye, self.focus, Vec3::Y)
        }
    }
}

fn canvas_has_pointer_lock(document: &Document, canvas: &HtmlCanvasElement) -> bool {
    document.pointer_lock_element().as_ref() == Some(canvas.unchecked_ref())
}

fn refresh_controls(document: &Document, camera: &CameraRig) {
    let locked = camera.pointer_locked;
    if let Some(crosshair) = document.get_element_by_id("crosshair") {
        if let Ok(crosshair) = crosshair.dyn_into::<HtmlElement>() {
            crosshair.set_hidden(!locked);
        }
    }
    if let Some(hint) = document.get_element_by_id("hint") {
        let text = if locked {
            "WASD / 方向键移动 · 鼠标环视 · Esc 释放鼠标 · V 切换环绕"
        } else if camera.is_walking() {
            "WASD / 方向键移动 · 单击锁定鼠标 · 拖拽环视 · V 切换环绕"
        } else {
            "WASD / 方向键移动 · 拖拽环视 · 滚轮缩放 · V 切换行走"
        };
        hint.set_text_content(Some(text));
    }
}

fn warn_pointer_lock(error: &JsValue) {
    web_sys::console::warn_2(&"Pointer lock unavailable. Drag to look.".into(), error);
}

fn request_pointer_lock(
    canvas: &HtmlCanvasElement,
    rejected: &Closure<dyn FnMut(JsValue)>,
) -> Result<(), JsValue> {
    // The generated web-sys method discards the return value. Keep it so we
    // can handle rejection on browsers that return a Promise.
    let method: Function = Reflect::get(canvas.as_ref(), &"requestPointerLock".into())?
        .dyn_into()
        .map_err(|_| JsValue::from_str("requestPointerLock is unavailable"))?;
    let result = method.call0(canvas.as_ref())?;
    if let Ok(promise) = result.dyn_into::<Promise>() {
        let _ = promise.catch(rejected);
    }
    Ok(())
}

pub(crate) struct Listener {
    target: EventTarget,
    kind: &'static str,
    callback: Closure<dyn FnMut(Event)>,
}

impl Listener {
    fn register(
        target: &EventTarget,
        kind: &'static str,
        callback: impl FnMut(Event) + 'static,
    ) -> Result<Self, JsValue> {
        let callback = Closure::new(callback);
        let options = AddEventListenerOptions::new();
        options.set_passive(false);
        target.add_event_listener_with_callback_and_add_event_listener_options(
            kind,
            callback.as_ref().unchecked_ref(),
            &options,
        )?;
        Ok(Self {
            target: target.clone(),
            kind,
            callback,
        })
    }
}

impl Drop for Listener {
    fn drop(&mut self) {
        let _ = self
            .target
            .remove_event_listener_with_callback(self.kind, self.callback.as_ref().unchecked_ref());
    }
}

pub(crate) fn bind_controls(
    window: &Window,
    canvas: &HtmlCanvasElement,
    camera: &Rc<RefCell<CameraRig>>,
) -> Result<Vec<Listener>, JsValue> {
    let document = canvas
        .owner_document()
        .ok_or_else(|| JsValue::from_str("canvas has no owner document"))?;
    let mut listeners = Vec::new();
    for (kind, pressed) in [("keydown", true), ("keyup", false)] {
        let camera = Rc::clone(camera);
        let document = document.clone();
        let canvas = canvas.clone();
        listeners.push(Listener::register(window.as_ref(), kind, move |event| {
            let event: KeyboardEvent = event.unchecked_into();
            if pressed && (event.ctrl_key() || event.meta_key() || event.alt_key()) {
                return;
            }
            let code = event.code();
            if code == "KeyV" {
                event.prevent_default();
                if pressed && !event.repeat() {
                    let leave_walk = {
                        let mut rig = camera.borrow_mut();
                        rig.toggle_walk();
                        refresh_controls(&document, &rig);
                        !rig.is_walking()
                    };
                    if leave_walk && canvas_has_pointer_lock(&document, &canvas) {
                        document.exit_pointer_lock();
                    }
                }
            } else if let Some(key) = MOVE_KEYS.iter().position(|&key| key == code) {
                event.prevent_default();
                let mut rig = camera.borrow_mut();
                rig.keys[key] = pressed;
                rig.interacted |= pressed;
            }
        })?);
    }
    let rig = Rc::clone(camera);
    listeners.push(Listener::register(window.as_ref(), "blur", move |_| {
        let mut rig = rig.borrow_mut();
        rig.keys.fill(false);
        rig.drag = None;
    })?);

    let rig = Rc::clone(camera);
    let lock_document = document.clone();
    let locked_canvas = canvas.clone();
    listeners.push(Listener::register(
        document.as_ref(),
        "pointerlockchange",
        move |_| {
            let owns_lock = canvas_has_pointer_lock(&lock_document, &locked_canvas);
            let walking = {
                let mut rig = rig.borrow_mut();
                let walking = rig.is_walking();
                let locked = walking && owns_lock;
                if rig.pointer_locked != locked {
                    rig.drag = None;
                    rig.pointer_locked = locked;
                    refresh_controls(&lock_document, &rig);
                }
                walking
            };
            // The browser may grant a pending request after the camera switched modes.
            if owns_lock && !walking {
                lock_document.exit_pointer_lock();
            }
        },
    )?);
    listeners.push(Listener::register(
        document.as_ref(),
        "pointerlockerror",
        move |_| {
            warn_pointer_lock(&JsValue::from_str("The browser rejected the lock request"));
        },
    )?);
    let rig = Rc::clone(camera);
    listeners.push(Listener::register(
        document.as_ref(),
        "mousemove",
        move |event| {
            let mut rig = rig.borrow_mut();
            if rig.pointer_locked {
                let event: MouseEvent = event.unchecked_into();
                rig.drag_by(event.movement_x() as f32, event.movement_y() as f32);
            }
        },
    )?);

    let rig = Rc::clone(camera);
    let captured_canvas = canvas.clone();
    listeners.push(Listener::register(
        canvas.as_ref(),
        "pointerdown",
        move |event| {
            let event: PointerEvent = event.unchecked_into();
            let mut rig = rig.borrow_mut();
            if event.button() == 0 && !rig.pointer_locked && rig.drag.is_none() {
                if captured_canvas
                    .set_pointer_capture(event.pointer_id())
                    .is_err()
                {
                    return;
                }
                event.prevent_default();
                rig.interacted = true;
                rig.drag = Some(Drag {
                    id: event.pointer_id(),
                    x: event.client_x(),
                    y: event.client_y(),
                    start_x: event.client_x(),
                    start_y: event.client_y(),
                    moved: false,
                });
            }
        },
    )?);
    let rig = Rc::clone(camera);
    listeners.push(Listener::register(
        canvas.as_ref(),
        "pointermove",
        move |event| {
            let event: PointerEvent = event.unchecked_into();
            let mut rig = rig.borrow_mut();
            if let Some(drag) = rig
                .drag
                .as_mut()
                .filter(|drag| drag.id == event.pointer_id())
            {
                let dx = event.client_x() - drag.x;
                let dy = event.client_y() - drag.y;
                drag.x = event.client_x();
                drag.y = event.client_y();
                drag.moved |= drag.x.abs_diff(drag.start_x) > CLICK_SLOP
                    || drag.y.abs_diff(drag.start_y) > CLICK_SLOP;
                rig.drag_by(dx as f32, dy as f32);
            }
        },
    )?);
    let rig = Rc::clone(camera);
    let lock_canvas = canvas.clone();
    let rejected = Closure::new(|error: JsValue| warn_pointer_lock(&error));
    listeners.push(Listener::register(
        canvas.as_ref(),
        "pointerup",
        move |event| {
            let event: PointerEvent = event.unchecked_into();
            let request = {
                let mut rig = rig.borrow_mut();
                let Some(drag) = rig.drag.take_if(|drag| drag.id == event.pointer_id()) else {
                    return;
                };
                rig.is_walking()
                    && !rig.pointer_locked
                    && !drag.moved
                    && event.pointer_type() == "mouse"
            };
            if request {
                if let Err(error) = request_pointer_lock(&lock_canvas, &rejected) {
                    warn_pointer_lock(&error);
                }
            }
        },
    )?);
    for kind in ["pointercancel", "lostpointercapture"] {
        let rig = Rc::clone(camera);
        listeners.push(Listener::register(canvas.as_ref(), kind, move |event| {
            let event: PointerEvent = event.unchecked_into();
            let mut rig = rig.borrow_mut();
            if rig
                .drag
                .as_ref()
                .is_some_and(|drag| drag.id == event.pointer_id())
            {
                rig.drag = None;
            }
        })?);
    }
    let rig = Rc::clone(camera);
    listeners.push(Listener::register(
        canvas.as_ref(),
        "wheel",
        move |event| {
            let event: WheelEvent = event.unchecked_into();
            event.prevent_default();
            let pixels_per_unit = match event.delta_mode() {
                WheelEvent::DOM_DELTA_LINE => 16.0,
                WheelEvent::DOM_DELTA_PAGE => 400.0,
                _ => 1.0,
            };
            let delta = event.delta_y() as f32 * pixels_per_unit;
            let mut rig = rig.borrow_mut();
            rig.interacted = true;
            if !rig.is_walking() {
                rig.distance = (rig.distance * (delta * 0.0015).exp()).clamp(35.0, 250.0);
            }
        },
    )?);

    Ok(listeners)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn movement_is_yaw_relative_and_combines_aliases_without_speedup() {
        let mut rig = CameraRig::new(Vec3::new(153.0, 5.0, 224.0));
        rig.yaw = std::f32::consts::FRAC_PI_2;
        rig.interacted = true;
        rig.keys[0] = true;
        rig.keys[1] = true;
        rig.advance_orbit(1.0);
        assert!(rig
            .focus
            .abs_diff_eq(Vec3::new(153.0, 8.0, 224.0 - MOVE_SPEED), 1e-5));

        rig.keys[1] = false;
        rig.keys[6] = true;
        let before = rig.focus;
        rig.advance_orbit(1.0);
        let diagonal = MOVE_SPEED * std::f32::consts::FRAC_1_SQRT_2;
        assert!((rig.focus - before).abs_diff_eq(Vec3::new(diagonal, 0.0, -diagonal), 1e-5));
    }
}
