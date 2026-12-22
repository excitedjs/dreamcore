//! First-person motion and building footprint collision in global metres.

use dc_math::{Vec2, Vec3};
use dc_world::limits::{WALKER_EYE, WALKER_RADIUS, WALKER_SUBSTEP};
use dc_world::zoning::BuildingSpec;

const WALK_SPEED: f32 = 3.6;
const COLLISION_SKIN: f32 = 0.0001;
const COLLISION_PASSES: usize = 4;

/// A global-space box whose footprint blocks the walker at every elevation.
#[derive(Clone, Copy, Debug)]
pub struct Obb {
    center: Vec3,
    half_extents: Vec3,
    sin_yaw: f32,
    cos_yaw: f32,
}

impl Obb {
    /// Positive yaw takes local +X toward global -Z, as in the building mesh.
    pub fn new(center: Vec3, half_extents: Vec3, yaw: f32) -> Self {
        let (sin_yaw, cos_yaw) = yaw.sin_cos();
        Self {
            center,
            half_extents,
            sin_yaw,
            cos_yaw,
        }
    }

    /// Make a collider from a building spec that is already in global space.
    pub fn from_building(spec: &BuildingSpec) -> Self {
        let [x, y, z] = spec.center;
        Self::new(
            Vec3::new(x as f32, (y + spec.height * 0.5) as f32, z as f32),
            Vec3::new(spec.width as f32, spec.height as f32, spec.depth as f32) * 0.5,
            spec.rotation_y as f32,
        )
    }

    fn local_xz(&self, position: Vec3) -> Vec2 {
        let offset = position - self.center;
        Vec2::new(
            offset.x * self.cos_yaw - offset.z * self.sin_yaw,
            offset.x * self.sin_yaw + offset.z * self.cos_yaw,
        )
    }

    fn push_out(&self, position: Vec3, reach: f32) -> Vec3 {
        let local = self.local_xz(position);
        let half = Vec2::new(self.half_extents.x, self.half_extents.z);
        let closest = local.clamp(-half, half);
        let offset = local - closest;
        let distance_squared = offset.length_squared();
        if distance_squared >= reach * reach {
            return Vec3::ZERO;
        }

        let push = if distance_squared > 0.0 {
            let distance = distance_squared.sqrt();
            offset * ((reach - distance) / distance)
        } else {
            // A center inside the footprint exits through the nearest face.
            let clearance = half - local.abs();
            if clearance.x <= clearance.y {
                Vec2::new((clearance.x + reach).copysign(local.x), 0.0)
            } else {
                Vec2::new(0.0, (clearance.y + reach).copysign(local.y))
            }
        };
        Vec3::new(
            push.x * self.cos_yaw + push.y * self.sin_yaw,
            0.0,
            -push.x * self.sin_yaw + push.y * self.cos_yaw,
        )
    }
}

/// Depenetrate a horizontal circle against the supplied boxes. Y is preserved.
/// Process colliders in slice order so the result is deterministic.
pub fn resolve_collision(mut pos: Vec3, radius: f32, colliders: &[Obb]) -> Vec3 {
    let reach = radius.max(0.0) + COLLISION_SKIN;
    for _ in 0..COLLISION_PASSES {
        let before = pos;
        for collider in colliders {
            pos += collider.push_out(pos, reach);
        }
        if before == pos {
            break;
        }
    }
    pos
}

/// First-person position and look angles in global space.
pub struct WalkRig {
    feet: Vec3,
    yaw: f32,
    pitch: f32,
}

impl WalkRig {
    pub fn new(feet: Vec3, yaw: f32) -> Self {
        Self {
            feet,
            yaw,
            pitch: 0.0,
        }
    }

    /// Move by view-relative input `(strafe, forward)`, then sample the ground.
    /// Each horizontal substep is short enough to keep thin walls blocking.
    pub fn advance(
        &mut self,
        input: Vec2,
        dt: f32,
        colliders: &[Obb],
        ground_height: impl FnOnce(Vec3) -> f32,
    ) {
        let (sin, cos) = self.yaw.sin_cos();
        let input = input.clamp_length_max(1.0);
        let direction = Vec3::new(
            -cos * input.y + sin * input.x,
            0.0,
            -sin * input.y - cos * input.x,
        );
        let travel = direction * (WALK_SPEED * dt.clamp(0.0, 1.0));
        let steps = ((travel.length() / WALKER_SUBSTEP).ceil() as u32).max(1);
        let step = travel / steps as f32;
        self.feet = resolve_collision(self.feet, WALKER_RADIUS, colliders);
        for _ in 0..steps {
            self.feet = resolve_collision(self.feet + step, WALKER_RADIUS, colliders);
        }
        self.feet.y = ground_height(self.feet);
    }

    /// Change the look angles by radians. Positive yaw turns right.
    pub fn look_by(&mut self, yaw: f32, pitch: f32) {
        self.yaw = (self.yaw + yaw).rem_euclid(std::f32::consts::TAU);
        self.pitch = (self.pitch + pitch).clamp(-1.5, 1.5);
    }

    pub fn feet(&self) -> Vec3 {
        self.feet
    }

    pub fn eye(&self) -> Vec3 {
        self.feet + WALKER_EYE * Vec3::Y
    }

    pub fn look_direction(&self) -> Vec3 {
        let (yaw_sin, yaw_cos) = self.yaw.sin_cos();
        let (pitch_sin, pitch_cos) = self.pitch.sin_cos();
        Vec3::new(-yaw_cos * pitch_cos, pitch_sin, -yaw_sin * pitch_cos)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::f32::consts::{FRAC_PI_2, FRAC_PI_4, PI};

    #[test]
    fn axis_aligned_footprint_pushes_outside_and_preserves_y() {
        let wall = Obb::new(Vec3::ZERO, Vec3::new(1.0, 2.0, 2.0), 0.0);
        for x in [0.5, 1.1] {
            let pos = resolve_collision(Vec3::new(x, 12.0, 0.25), WALKER_RADIUS, &[wall]);
            assert!(pos.x >= 1.0 + WALKER_RADIUS);
            assert_eq!((pos.y, pos.z), (12.0, 0.25));
        }
        let corner = resolve_collision(Vec3::new(1.1, 0.0, 2.1), WALKER_RADIUS, &[wall]);
        assert!(Vec2::new(corner.x - 1.0, corner.z - 2.0).length() >= WALKER_RADIUS);
        let clear = Vec3::new(2.0, 8.0, 1.0);
        assert_eq!(resolve_collision(clear, WALKER_RADIUS, &[wall]), clear);
    }

    #[test]
    fn rotated_wall_uses_the_building_yaw() {
        let center = Vec3::new(153.25, 0.0, 224.5);
        let wall = Obb::new(center, Vec3::new(1.0, 2.0, 3.0), FRAC_PI_4);
        let (sin, cos) = FRAC_PI_4.sin_cos();
        let local_positive_x = Vec3::new(cos, 0.0, -sin);
        let pos = resolve_collision(center + local_positive_x * 1.1, WALKER_RADIUS, &[wall]);
        let expected = center + local_positive_x * (1.0 + WALKER_RADIUS + COLLISION_SKIN);
        assert!(pos.abs_diff_eq(expected, 0.00003));
        assert!(wall.local_xz(pos).x >= 1.0 + WALKER_RADIUS);
    }

    #[test]
    fn walk_substeps_block_tunneling_and_slide_along_the_contact() {
        let wall = [Obb::new(Vec3::ZERO, Vec3::new(0.025, 2.0, 4.0), 0.0)];
        let mut walk = WalkRig::new(Vec3::new(-1.0, 0.0, 0.0), PI);
        walk.advance(Vec2::Y, 1.0, &wall, |_| 0.0);
        assert!(walk.feet().x <= -0.025 - WALKER_RADIUS);
        assert!(walk.feet().x > -0.29);
        walk.advance(Vec2::ONE, 0.5, &wall, |_| 0.0);
        assert!(walk.feet().x <= -0.025 - WALKER_RADIUS);
        assert!(walk.feet().z > 1.0);
    }

    #[test]
    fn repeated_resolution_is_bit_identical() {
        let walls = [
            Obb::new(Vec3::ZERO, Vec3::new(1.0, 1.0, 2.0), 0.0),
            Obb::new(Vec3::new(3.0, 0.0, 1.0), Vec3::ONE, FRAC_PI_4),
        ];
        let start = Vec3::new(0.9, 3.0, 0.25);
        let expected = resolve_collision(start, WALKER_RADIUS, &walls)
            .to_array()
            .map(f32::to_bits);
        for _ in 0..5 {
            assert_eq!(
                resolve_collision(start, WALKER_RADIUS, &walls)
                    .to_array()
                    .map(f32::to_bits),
                expected
            );
        }
    }

    #[test]
    fn walk_is_yaw_relative_and_ground_sets_eye_height() {
        let mut walk = WalkRig::new(Vec3::ZERO, FRAC_PI_2);
        walk.look_by(0.0, 0.5);
        walk.advance(Vec2::ONE, 0.5, &[], |pos| 5.0 + pos.x * 0.2);
        let diagonal = WALK_SPEED * 0.5 * std::f32::consts::FRAC_1_SQRT_2;
        let expected = Vec3::new(diagonal, 5.0 + diagonal * 0.2, -diagonal);
        assert!(walk.feet().abs_diff_eq(expected, 1e-5));
        assert!(walk
            .eye()
            .abs_diff_eq(expected + WALKER_EYE * Vec3::Y, 1e-5));
        assert!(walk.look_direction().y > 0.0);
    }
}
