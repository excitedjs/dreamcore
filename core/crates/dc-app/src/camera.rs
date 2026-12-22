use std::cell::RefCell;
use std::rc::Rc;

use dc_math::Vec3;
use wasm_bindgen::{prelude::Closure, JsCast, JsValue};
use web_sys::{
    AddEventListenerOptions, Event, EventTarget, HtmlCanvasElement, KeyboardEvent, PointerEvent,
    WheelEvent, Window,
};

const TARGET_LIFT: f32 = 3.0;
const MOVE_SPEED: f32 = 90.0;
const ORBIT_PER_PIXEL: f32 = 0.006;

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
}

struct Drag {
    id: i32,
    x: i32,
    y: i32,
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
        }
    }

    pub(crate) fn advance(&mut self, dt: f32) {
        if !self.interacted {
            self.yaw = (self.yaw + 0.06 * dt).rem_euclid(std::f32::consts::TAU);
        }
        let [w, up, s, down, a, left, d, right] = self.keys;
        let forward = (i8::from(w || up) - i8::from(s || down)) as f32;
        let strafe = (i8::from(d || right) - i8::from(a || left)) as f32;
        let (sin, cos) = self.yaw.sin_cos();
        let travel = Vec3::new(
            -cos * forward + sin * strafe,
            0.0,
            -sin * forward - cos * strafe,
        );
        self.focus += travel.normalize_or_zero() * (MOVE_SPEED * dt);
    }

    pub(crate) fn follow_height(&mut self, terrain_height: f32, dt: f32) {
        self.focus.y += (terrain_height + TARGET_LIFT - self.focus.y) * (1.0 - (-8.0 * dt).exp());
    }

    pub(crate) fn focus(&self) -> Vec3 {
        self.focus
    }

    pub(crate) fn eye(&self) -> Vec3 {
        let (yaw_sin, yaw_cos) = self.yaw.sin_cos();
        let (pitch_sin, pitch_cos) = self.pitch.sin_cos();
        self.focus + Vec3::new(yaw_cos * pitch_cos, pitch_sin, yaw_sin * pitch_cos) * self.distance
    }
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
    let mut listeners = Vec::new();
    for (kind, pressed) in [("keydown", true), ("keyup", false)] {
        let camera = Rc::clone(camera);
        listeners.push(Listener::register(window.as_ref(), kind, move |event| {
            let event: KeyboardEvent = event.unchecked_into();
            if pressed && (event.ctrl_key() || event.meta_key() || event.alt_key()) {
                return;
            }
            let code = event.code();
            if let Some(key) = MOVE_KEYS.iter().position(|&key| key == code) {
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
    let captured_canvas = canvas.clone();
    listeners.push(Listener::register(
        canvas.as_ref(),
        "pointerdown",
        move |event| {
            let event: PointerEvent = event.unchecked_into();
            let mut rig = rig.borrow_mut();
            if event.button() == 0 && rig.drag.is_none() {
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
                rig.yaw = (rig.yaw - dx as f32 * ORBIT_PER_PIXEL).rem_euclid(std::f32::consts::TAU);
                rig.pitch = (rig.pitch + dy as f32 * ORBIT_PER_PIXEL).clamp(0.18, 1.35);
            }
        },
    )?);
    for kind in ["pointerup", "pointercancel", "lostpointercapture"] {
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
            rig.distance = (rig.distance * (delta * 0.0015).exp()).clamp(35.0, 250.0);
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
        rig.advance(1.0);
        assert!(rig
            .focus
            .abs_diff_eq(Vec3::new(153.0, 8.0, 224.0 - MOVE_SPEED), 1e-5));

        rig.keys[1] = false;
        rig.keys[6] = true;
        let before = rig.focus;
        rig.advance(1.0);
        let diagonal = MOVE_SPEED * std::f32::consts::FRAC_1_SQRT_2;
        assert!((rig.focus - before).abs_diff_eq(Vec3::new(diagonal, 0.0, -diagonal), 1e-5));
    }
}
