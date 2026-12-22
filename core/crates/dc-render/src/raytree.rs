//! Pure box BVH and its texture layout for scene reflection rays.

use std::fmt;

use dc_math::Vec3;

pub const MAX_RAY_BOXES: usize = 256;
const TEXTURE_WIDTH: usize = 64;
const STACK_SIZE: usize = 1 + MAX_RAY_BOXES.ilog2() as usize;

/// A reflection proxy in the same world space as `Renderer::draw_world` meshes.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct RayBox {
    pub min: Vec3,
    pub max: Vec3,
}

impl RayBox {
    fn valid(self) -> bool {
        self.min.is_finite() && self.max.is_finite() && self.min.cmple(self.max).all()
    }

    fn union(self, other: Self) -> Self {
        Self {
            min: self.min.min(other.min),
            max: self.max.max(other.max),
        }
    }

    fn center(self) -> Vec3 {
        self.min * 0.5 + self.max * 0.5
    }
}

#[derive(Clone, Copy, Debug)]
pub struct Ray {
    pub origin: Vec3,
    pub dir: Vec3,
}

impl Ray {
    fn valid(self) -> bool {
        self.origin.is_finite() && self.dir.is_finite() && self.dir != Vec3::ZERO
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Hit {
    /// Parameter along `origin + dir * t`, in metres for a unit direction.
    pub t: f32,
    pub box_index: usize,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum BuildError {
    TooManyBoxes,
    InvalidBounds(usize),
}

impl fmt::Display for BuildError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::TooManyBoxes => write!(f, "ray scene supports up to {MAX_RAY_BOXES} boxes"),
            Self::InvalidBounds(index) => write!(f, "ray scene box {index} has invalid bounds"),
        }
    }
}

impl std::error::Error for BuildError {}

#[derive(Clone, Copy, Debug, PartialEq)]
enum NodeKind {
    Leaf(usize),
    Branch { left: usize, right: usize },
}

#[derive(Clone, Copy, Debug, PartialEq)]
struct Node {
    bounds: RayBox,
    kind: NodeKind,
}

/// A binary BVH split at the median of the widest centroid axis.
#[derive(Debug, PartialEq)]
pub struct Bvh {
    nodes: Vec<Node>,
}

impl Bvh {
    pub fn build(boxes: &[RayBox]) -> Result<Self, BuildError> {
        if boxes.len() > MAX_RAY_BOXES {
            return Err(BuildError::TooManyBoxes);
        }
        if let Some(index) = boxes.iter().position(|bounds| !bounds.valid()) {
            return Err(BuildError::InvalidBounds(index));
        }

        let mut nodes = Vec::with_capacity((2 * boxes.len()).saturating_sub(1));
        if !boxes.is_empty() {
            let mut order: Vec<_> = (0..boxes.len()).collect();
            Self::build_node(boxes, &mut order, &mut nodes);
        }
        Ok(Self { nodes })
    }

    fn build_node(boxes: &[RayBox], order: &mut [usize], nodes: &mut Vec<Node>) -> usize {
        let first = boxes[order[0]];
        let center = first.center();
        let (bounds, lo, hi) =
            order[1..]
                .iter()
                .fold((first, center, center), |(bounds, lo, hi), &id| {
                    let next = boxes[id];
                    (
                        bounds.union(next),
                        lo.min(next.center()),
                        hi.max(next.center()),
                    )
                });
        let index = nodes.len();
        nodes.push(Node {
            bounds,
            kind: NodeKind::Leaf(order[0]),
        });
        if order.len() > 1 {
            let span = hi - lo;
            let axis = if span.x >= span.y && span.x >= span.z {
                0
            } else if span.y >= span.z {
                1
            } else {
                2
            };
            order.sort_unstable_by(|&a, &b| {
                boxes[a].center()[axis]
                    .total_cmp(&boxes[b].center()[axis])
                    .then(a.cmp(&b))
            });
            let (left, right) = order.split_at_mut(order.len() / 2);
            let left = Self::build_node(boxes, left, nodes);
            let right = Self::build_node(boxes, right, nodes);
            nodes[index].kind = NodeKind::Branch { left, right };
        }
        index
    }

    pub fn traverse(&self, ray: Ray) -> Option<Hit> {
        if self.nodes.is_empty() || !ray.valid() {
            return None;
        }
        let mut stack = [0; STACK_SIZE];
        let mut pending = 1;
        let mut best = None;
        let mut limit = f32::INFINITY;
        while pending > 0 {
            pending -= 1;
            let node = self.nodes[stack[pending]];
            let Some((enter, exit)) = slab_interval(ray, node.bounds) else {
                continue;
            };
            if enter > limit {
                continue;
            }
            match node.kind {
                NodeKind::Leaf(box_index) => {
                    let t = if enter >= 0.0 { enter } else { exit };
                    let wins_tie = best.is_some_and(|hit: Hit| box_index < hit.box_index);
                    if t < limit || (t == limit && wins_tie) {
                        limit = t;
                        best = Some(Hit { t, box_index });
                    }
                }
                NodeKind::Branch { left, right } => {
                    stack[pending] = right;
                    stack[pending + 1] = left;
                    pending += 2;
                }
            }
        }
        best
    }

    pub(crate) fn pack(&self) -> PackedTree {
        let height = (self.nodes.len() * 2).div_ceil(TEXTURE_WIDTH);
        let mut rgba = vec![0.0; TEXTURE_WIDTH * height * 4];
        for (node, texels) in self.nodes.iter().zip(rgba.chunks_exact_mut(8)) {
            let (link_a, link_b) = match node.kind {
                NodeKind::Leaf(id) => (-1.0 - id as f32, 0.0),
                NodeKind::Branch { left, right } => (left as f32, right as f32),
            };
            texels.copy_from_slice(&[
                node.bounds.min.x,
                node.bounds.min.y,
                node.bounds.min.z,
                link_a,
                node.bounds.max.x,
                node.bounds.max.y,
                node.bounds.max.z,
                link_b,
            ]);
        }
        PackedTree {
            width: TEXTURE_WIDTH as i32,
            height: height as i32,
            nodes: self.nodes.len() as i32,
            rgba,
        }
    }
}

pub(crate) struct PackedTree {
    pub(crate) width: i32,
    pub(crate) height: i32,
    pub(crate) nodes: i32,
    pub(crate) rgba: Vec<f32>,
}

/// First nonnegative surface intersection. An origin inside the box hits its exit.
pub fn ray_aabb(origin: Vec3, dir: Vec3, min: Vec3, max: Vec3) -> Option<f32> {
    let ray = Ray { origin, dir };
    let bounds = RayBox { min, max };
    if !ray.valid() || !bounds.valid() {
        return None;
    }
    let (enter, exit) = slab_interval(ray, bounds)?;
    let t = if enter >= 0.0 { enter } else { exit };
    t.is_finite().then_some(t)
}

fn slab_interval(ray: Ray, bounds: RayBox) -> Option<(f32, f32)> {
    let mut enter = f32::NEG_INFINITY;
    let mut exit = f32::INFINITY;
    for axis in 0..3 {
        let origin = ray.origin[axis];
        let dir = ray.dir[axis];
        let min = bounds.min[axis];
        let max = bounds.max[axis];
        if dir == 0.0 {
            if origin < min || origin > max {
                return None;
            }
        } else {
            let a = (min - origin) / dir;
            let b = (max - origin) / dir;
            enter = enter.max(a.min(b));
            exit = exit.min(a.max(b));
        }
    }
    (exit >= enter.max(0.0)).then_some((enter, exit))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn box_at(x: f32) -> RayBox {
        RayBox {
            min: Vec3::new(x, -1.0, -1.0),
            max: Vec3::new(x + 1.0, 1.0, 1.0),
        }
    }

    #[test]
    fn slabs_handle_parallel_axes_tangent_rays_and_inside_origins() {
        let bounds = box_at(2.0);
        let hit = |origin, dir| ray_aabb(origin, dir, bounds.min, bounds.max);
        assert_eq!(hit(Vec3::ZERO, Vec3::X), Some(2.0));
        assert_eq!(hit(Vec3::Y, Vec3::X), Some(2.0));
        assert_eq!(hit(Vec3::Y * 2.0, Vec3::X), None);
        assert_eq!(hit(Vec3::ZERO, -Vec3::X), None);
        assert_eq!(hit(Vec3::ZERO, Vec3::ZERO), None);
        assert_eq!(hit(Vec3::new(2.5, 0.0, 0.0), 2.0 * Vec3::X), Some(0.25));
    }

    #[test]
    fn traverse_returns_nearest_id_and_resolves_ties_by_input_order() {
        let boxes = [box_at(7.0), box_at(2.0), box_at(2.0), box_at(5.0)];
        let tree = Bvh::build(&boxes).unwrap();
        let ray = Ray {
            origin: Vec3::ZERO,
            dir: Vec3::X,
        };
        assert_eq!(
            tree.traverse(ray),
            Some(Hit {
                t: 2.0,
                box_index: 1
            })
        );
        assert_eq!(
            tree.traverse(Ray {
                origin: Vec3::X * 2.5,
                ..ray
            }),
            Some(Hit {
                t: 0.5,
                box_index: 1
            })
        );
        assert_eq!(
            tree.traverse(Ray {
                origin: Vec3::Y * 4.0,
                ..ray
            }),
            None
        );
        assert_eq!(Bvh::build(&[]).unwrap().traverse(ray), None);
    }

    #[test]
    fn maximum_size_build_is_deterministic_and_reaches_last_texture_row() {
        let boxes: Vec<_> = (0..MAX_RAY_BOXES).map(|i| box_at(2.0 * i as f32)).collect();
        let tree = Bvh::build(&boxes).unwrap();
        assert_eq!(tree, Bvh::build(&boxes).unwrap());
        assert_eq!(tree.nodes.len(), 511);
        let packed = tree.pack();
        assert_eq!((packed.width, packed.height, packed.nodes), (64, 16, 511));
        assert_eq!(
            &packed.rgba[510 * 8..511 * 8],
            &[510.0, -1.0, -1.0, -256.0, 511.0, 1.0, 1.0, 0.0]
        );
        for (id, _) in boxes.iter().enumerate() {
            let ray = Ray {
                origin: Vec3::new(2.0 * id as f32 + 0.5, 4.0, 0.0),
                dir: -Vec3::Y,
            };
            assert_eq!(
                tree.traverse(ray),
                Some(Hit {
                    t: 3.0,
                    box_index: id
                })
            );
        }
    }

    #[test]
    fn rejects_invalid_or_excess_boxes() {
        let invalid = RayBox {
            min: Vec3::ZERO,
            max: Vec3::splat(f32::NAN),
        };
        assert_eq!(
            Bvh::build(&[box_at(0.0), invalid]),
            Err(BuildError::InvalidBounds(1))
        );
        assert_eq!(
            Bvh::build(&[box_at(0.0); MAX_RAY_BOXES + 1]),
            Err(BuildError::TooManyBoxes)
        );
    }
}
