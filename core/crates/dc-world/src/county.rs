//! Macro county town plan and per-tile content selection.
//!
//! The original places counties on the 1152 m [`crate::limits::COUNTY_PITCH`]
//! lattice, each with its own seat/frame and an immutable survey. This module
//! will generalize the county-(0,0) road grid + frontage plan into a
//! deterministic plan for any county column/row and provide tile-intersecting
//! road/building selection for the streaming compiler.
