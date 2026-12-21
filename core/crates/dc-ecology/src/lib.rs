//! Seeded street-tree placement and low-poly meshes for the county town.

mod placement;
mod species;
mod tree;

pub use placement::{plan_street_trees, RoadCenterline};
pub use species::Species;
pub use tree::{build_forest, build_tree};

/// One tree with an upright trunk and seeded crown orientation.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct TreeSpec {
    pub x: f64,
    /// Ground elevation in metres.
    pub y: f64,
    pub z: f64,
    pub seed: u64,
    pub species: Species,
    /// Metres from the ground to the top of the crown.
    pub height: f64,
}
