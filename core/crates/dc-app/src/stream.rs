use dc_geo::Mesh;
use dc_math::Vec3;
use dc_render::{MeshGpu, Renderer};
use dc_world::frame::tile_of;
use dc_world::limits::{to_q, TILE_TICKS};
use dc_world::survey::Survey;
use dc_world::terrain::{height_at, sample_at};
use dc_world::tile::{compile_terrain_tile, TileKey};
use wasm_bindgen::JsValue;

use crate::append_mesh;

pub(crate) const RADIUS: i32 = 7;

pub(crate) struct TileStream {
    survey: Survey,
    radius: i32,
    center: TileKey,
    mesh: MeshGpu,
}

impl TileStream {
    pub(crate) fn new(
        survey: Survey,
        radius: i32,
        center: TileKey,
        renderer: &Renderer,
    ) -> Result<Self, JsValue> {
        let mesh = renderer.upload_mesh(&build_terrain_ring(&survey, center, radius))?;
        Ok(Self {
            survey,
            radius,
            center,
            mesh,
        })
    }

    pub(crate) fn survey(&self) -> &Survey {
        &self.survey
    }

    pub(crate) fn height_at(&self, focus: Vec3) -> f32 {
        let sample = sample_at(f64::from(focus.x), f64::from(focus.z), &self.survey);
        sample.water_surface.unwrap_or(sample.elevation) as f32
    }

    pub(crate) fn ground_at(&self, focus: Vec3) -> f32 {
        height_at(f64::from(focus.x), f64::from(focus.z), &self.survey) as f32
    }

    pub(crate) fn ensure(&mut self, center: TileKey) -> Result<(), JsValue> {
        if self.center != center {
            let next = build_terrain_ring(&self.survey, center, self.radius);
            self.mesh.replace(&next)?;
            self.center = center;
        }
        Ok(())
    }

    pub(crate) fn center(&self) -> TileKey {
        self.center
    }

    pub(crate) fn loaded_tiles(&self) -> usize {
        (2 * self.radius as usize + 1).pow(2)
    }

    pub(crate) fn mesh(&self) -> &MeshGpu {
        &self.mesh
    }
}

pub(crate) fn tile_at(focus: Vec3) -> TileKey {
    let x = to_q(f64::from(focus.x));
    let z = to_q(f64::from(focus.z));
    TileKey {
        i: tile_of(x, TILE_TICKS).0 as i32,
        j: tile_of(z, TILE_TICKS).0 as i32,
    }
}

pub(crate) fn ring_keys(center: TileKey, radius: i32) -> impl Iterator<Item = TileKey> {
    (center.j - radius..=center.j + radius)
        .flat_map(move |j| (center.i - radius..=center.i + radius).map(move |i| TileKey { i, j }))
}

fn build_terrain_ring(survey: &Survey, center: TileKey, radius: i32) -> Mesh {
    let mut mesh = Mesh::new();
    for key in ring_keys(center, radius) {
        let packet = compile_terrain_tile(survey, key);
        append_mesh(&mut mesh, &packet.mesh);
    }
    mesh
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn focus_tile_uses_survey_axes_and_floors_negative_coordinates() {
        for (x, z, key) in [
            (-0.25, 35.75, TileKey { i: -1, j: 0 }),
            (0.0, 36.0, TileKey { i: 0, j: 1 }),
            (-36.0, -36.25, TileKey { i: -1, j: -2 }),
        ] {
            assert_eq!(tile_at(Vec3::new(x, 12.0, z)), key);
        }
    }

    #[test]
    fn ring_window_moves_by_one_column_when_focus_crosses_an_x_boundary() {
        let center = TileKey { i: -4, j: 2 };
        let ring: Vec<_> = ring_keys(center, RADIUS).collect();
        assert_eq!(ring.len(), 225);
        assert_eq!(ring[112], center);
        assert_eq!(ring[0], TileKey { i: -11, j: -5 });
        assert_eq!(ring[224], TileKey { i: 3, j: 9 });

        let next = ring_keys(TileKey { i: -3, j: 2 }, RADIUS);
        assert_eq!(next.filter(|key| ring.contains(key)).count(), 210);
    }
}
