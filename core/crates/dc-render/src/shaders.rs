//! GLSL sources for the active slice and the legacy port.

pub(crate) const FULLSCREEN_VERTEX: &str = include_str!("../shaders/fullscreen.vert");
pub(crate) const SURFACE_VERTEX: &str = include_str!("../shaders/surface.vert");
pub(crate) const SURFACE_FRAGMENT: &str = concat!(
    "#version 300 es\nprecision highp float;\n",
    include_str!("../shaders/color-space.glsl"),
    include_str!("../shaders/procedural-material.glsl"),
    include_str!("../shaders/material-texture.glsl"),
    include_str!("../shaders/surface.frag")
);
pub(crate) const SKY_FRAGMENT: &str = concat!(
    "#version 300 es\nprecision highp float;\n",
    include_str!("../shaders/sky-color.glsl"),
    include_str!("../shaders/sky.frag")
);
pub(crate) const SHADOW_VERTEX: &str = include_str!("../shaders/shadow.vert");
pub(crate) const SHADOW_FRAGMENT: &str = include_str!("../shaders/shadow.frag");
pub(crate) const SAO_FRAGMENT: &str = concat!(
    "#version 300 es\n",
    include_str!("../shaders/scene-depth.glsl"),
    include_str!("../shaders/sao.frag")
);
pub(crate) const REFLECTION_FRAGMENT: &str = concat!(
    "#version 300 es\n",
    include_str!("../shaders/scene-depth.glsl"),
    include_str!("../shaders/color-space.glsl"),
    include_str!("../shaders/sky-color.glsl"),
    include_str!("../shaders/scene-ray.glsl"),
    include_str!("../shaders/reflections.frag")
);
pub(crate) const PRESENT_FRAGMENT: &str = concat!(
    "#version 300 es\n",
    include_str!("../shaders/scene-depth.glsl"),
    include_str!("../shaders/color-space.glsl"),
    include_str!("../shaders/grade.glsl"),
    include_str!("../shaders/rain.glsl"),
    include_str!("../shaders/present.frag")
);

/// Legacy GLSL fragments from `src/render`. They depend on the legacy common
/// prelude, material inputs and texture bindings.
pub mod legacy {
    pub const SKY: &str = include_str!("../shaders/legacy/atmosphere/sky.glsl");
    pub const SCENE_VERTEX: &str = include_str!("../shaders/legacy/materials/scene.vert");
    pub const SCENE_FRAGMENT: &str = include_str!("../shaders/legacy/materials/scene.glsl");
    pub const SURFACE_LIBRARY: &str = include_str!("../shaders/legacy/materials/surface.glsl");
}
