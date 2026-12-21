//! Tile-streaming compiler (port of `src/world/v3/compile.js`).
//!
//! A tile is a 36 m square addressed by integer `(i, j)` in survey space.
//! Compilation is a pure, deterministic function of the world seed and the
//! immutable macro survey/town plan, producing a [`dc_geo::Mesh`] packet that
//! the streaming host uploads and merges. Implemented incrementally by the
//! tile-streaming worker.
