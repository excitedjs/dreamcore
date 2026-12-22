//! First-person motion and footprint collision in global metres.

use dc_ecology::{Species, TreeSpec};
use dc_math::{Rng, Vec2, Vec3};
use dc_world::limits::{WALKER_EYE, WALKER_RADIUS, WALKER_STEP_UP, WALKER_SUBSTEP};
use dc_world::zoning::BuildingSpec;

const WALK_SPEED: f32 = 3.6;
const MAX_LOOK_PITCH: f32 = 89.0 * std::f32::consts::PI / 180.0;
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

    /// Axis-aligned bounding box of the rotated footprint (conservative).
    pub(crate) fn aabb(&self) -> (Vec3, Vec3) {
        let hx = self.half_extents.x;
        let hy = self.half_extents.y;
        let hz = self.half_extents.z;
        let ex = self.cos_yaw.abs() * hx + self.sin_yaw.abs() * hz;
        let ez = self.sin_yaw.abs() * hx + self.cos_yaw.abs() * hz;
        let half = Vec3::new(ex, hy, ez);
        (self.center - half, self.center + half)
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

/// A full-height blocker in global XZ.
#[derive(Clone, Copy, Debug)]
pub enum Collider {
    Building(Obb),
    Circle { center: Vec2, radius: f32 },
}

impl Collider {
    /// Use the flared base of the trunk from an already global tree spec.
    pub fn from_tree(spec: &TreeSpec) -> Self {
        // Match the species proportions and first seeded draw in dc-ecology's
        // tree mesh. The base ring is 1.35 times the nominal trunk radius.
        let proportion = match spec.species {
            Species::Plane => 0.026,
            Species::Poplar => 0.017,
            Species::Pagoda => 0.024,
            Species::Camphor => 0.025,
            Species::Willow => 0.023,
        };
        let radius =
            1.35 * (spec.height as f32 * proportion * Rng::new(spec.seed).range_f32(0.88, 1.12));
        Self::Circle {
            center: Vec2::new(spec.x as f32, spec.z as f32),
            radius,
        }
    }

    fn push_out(&self, position: Vec3, reach: f32) -> Vec3 {
        match self {
            Self::Building(building) => building.push_out(position, reach),
            Self::Circle { center, radius } => {
                let reach = reach + radius;
                let offset = Vec2::new(position.x, position.z) - *center;
                let distance_squared = offset.length_squared();
                if distance_squared >= reach * reach {
                    return Vec3::ZERO;
                }
                let push = if distance_squared > 0.0 {
                    let distance = distance_squared.sqrt();
                    offset * ((reach - distance) / distance)
                } else {
                    // An exact center hit has no normal. Use a fixed direction.
                    Vec2::X * reach
                };
                Vec3::new(push.x, 0.0, push.y)
            }
        }
    }
}

/// Depenetrate a horizontal circle against the supplied footprints. Y is preserved.
/// Process colliders in slice order so the result is deterministic.
pub fn resolve_collision(mut pos: Vec3, radius: f32, colliders: &[Collider]) -> Vec3 {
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

    /// Move by view-relative input `(strafe, forward)`. Resolve horizontal
    /// contact, then accept each substep whose ground rise is reachable.
    pub fn advance(
        &mut self,
        input: Vec2,
        dt: f32,
        colliders: &[Collider],
        mut ground_height: impl FnMut(Vec3) -> f32,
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
        self.feet.y = ground_height(self.feet);
        for _ in 0..steps {
            let mut next = resolve_collision(self.feet + step, WALKER_RADIUS, colliders);
            if next == self.feet {
                break;
            }
            next.y = ground_height(next);
            if next.y > self.feet.y + WALKER_STEP_UP {
                break;
            }
            self.feet = next;
        }
    }

    /// Change the look angles by radians. Positive yaw turns right.
    pub fn look_by(&mut self, yaw: f32, pitch: f32) {
        self.yaw = (self.yaw + yaw).rem_euclid(std::f32::consts::TAU);
        self.pitch = (self.pitch + pitch).clamp(-MAX_LOOK_PITCH, MAX_LOOK_PITCH);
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
        let wall = Collider::Building(Obb::new(Vec3::ZERO, Vec3::new(1.0, 2.0, 2.0), 0.0));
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
        let pos = resolve_collision(
            center + local_positive_x * 1.1,
            WALKER_RADIUS,
            &[Collider::Building(wall)],
        );
        let expected = center + local_positive_x * (1.0 + WALKER_RADIUS + COLLISION_SKIN);
        assert!(pos.abs_diff_eq(expected, 0.00003));
        assert!(wall.local_xz(pos).x >= 1.0 + WALKER_RADIUS);
    }

    #[test]
    fn walk_substeps_block_tunneling_and_slide_along_the_contact() {
        let wall = [Collider::Building(Obb::new(
            Vec3::ZERO,
            Vec3::new(0.025, 2.0, 4.0),
            0.0,
        ))];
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
            Collider::Building(Obb::new(Vec3::ZERO, Vec3::new(1.0, 1.0, 2.0), 0.0)),
            Collider::Building(Obb::new(Vec3::new(3.0, 0.0, 1.0), Vec3::ONE, FRAC_PI_4)),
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

    #[test]
    fn mouse_look_wraps_yaw_and_clamps_both_pitch_limits() {
        let mut walk = WalkRig::new(Vec3::ZERO, 0.0);
        walk.look_by(std::f32::consts::TAU + FRAC_PI_2, 10.0);
        assert!((walk.yaw - FRAC_PI_2).abs() < 1e-6);
        assert_eq!(walk.pitch, MAX_LOOK_PITCH);
        assert!(walk.look_direction().y > 0.99);

        walk.look_by(-PI, -10.0);
        assert!((walk.yaw - 3.0 * FRAC_PI_2).abs() < 1e-6);
        assert_eq!(walk.pitch, -MAX_LOOK_PITCH);
        let direction = walk.look_direction();
        assert!(direction.z > 0.01);
        assert!(direction.y < -0.99);
        assert!((direction.length() - 1.0).abs() < 1e-6);
    }

    #[test]
    fn circle_pushes_out_radially_even_at_its_center() {
        let center = Vec2::new(2.0, -1.0);
        let radius = 0.3;
        let trunk = [Collider::Circle { center, radius }];
        let clearance = radius + WALKER_RADIUS;
        let centered = resolve_collision(Vec3::new(center.x, 4.0, center.y), WALKER_RADIUS, &trunk);
        assert!(centered.x - center.x >= clearance);
        assert_eq!((centered.y, centered.z), (4.0, center.y));

        let radial = Vec2::ONE.normalize();
        let start = center + radial * 0.4;
        let pos = resolve_collision(Vec3::new(start.x, 4.0, start.y), WALKER_RADIUS, &trunk);
        let offset = Vec2::new(pos.x, pos.z) - center;
        assert!(offset.length() >= clearance);
        assert!(offset.normalize().abs_diff_eq(radial, 1e-5));
    }

    #[test]
    fn a_single_position_resolves_against_both_a_box_and_a_circle() {
        let wall_edge = 0.5;
        let trunk_center = Vec2::new(0.0, wall_edge - WALKER_RADIUS - COLLISION_SKIN);
        let trunk_radius = 0.3;
        let colliders = [
            Collider::Building(Obb::new(Vec3::Z, Vec3::new(2.0, 1.0, 0.5), 0.0)),
            Collider::Circle {
                center: trunk_center,
                radius: trunk_radius,
            },
        ];
        let start = Vec3::new(0.1, 0.0, 0.45);
        let end = resolve_collision(start, WALKER_RADIUS, &colliders);
        assert!(end.z <= wall_edge - WALKER_RADIUS);
        assert!((Vec2::new(end.x, end.z) - trunk_center).length() >= trunk_radius + WALKER_RADIUS);
    }

    #[test]
    fn walking_into_a_tree_stops_at_the_combined_radii() {
        let tree = TreeSpec {
            x: 0.0,
            y: 4.0,
            z: 0.0,
            seed: 32,
            species: Species::Plane,
            height: 11.0,
        };
        let trunk = Collider::from_tree(&tree);
        let Collider::Circle { radius, .. } = trunk else {
            unreachable!()
        };
        assert!((0.3..0.45).contains(&radius));
        let clearance = radius + WALKER_RADIUS;
        let mut walk = WalkRig::new(Vec3::new(2.0, 4.0, 0.0), 0.0);
        walk.advance(Vec2::Y, 1.0, &[trunk], |_| tree.y as f32);
        assert!(walk
            .feet()
            .abs_diff_eq(Vec3::new(clearance + COLLISION_SKIN, 4.0, 0.0), 1e-5));
        walk.advance(Vec2::ONE, 0.15, &[trunk], |_| tree.y as f32);
        let feet = walk.feet();
        assert!(feet.z < -0.2);
        assert!(Vec2::new(feet.x, feet.z).length() >= clearance);
    }

    #[test]
    fn walk_steps_onto_a_reachable_ledge_and_stops_at_the_next_rise() {
        let mut walk = WalkRig::new(Vec3::new(-0.25, 2.0, 0.0), PI);
        let ledge = 2.0 + WALKER_STEP_UP;
        walk.advance(Vec2::Y, 1.0, &[], |pos| {
            if pos.x < 0.0 {
                2.0
            } else if pos.x < 0.6 {
                ledge
            } else {
                ledge + WALKER_STEP_UP + 0.02
            }
        });
        assert!((0.6 - WALKER_SUBSTEP..0.6).contains(&walk.feet().x));
        assert_eq!(walk.feet().y, ledge);
        assert_eq!(walk.eye().y, ledge + WALKER_EYE);
    }
}
