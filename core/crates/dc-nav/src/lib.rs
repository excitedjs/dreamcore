//! dc-nav: walkability and path finding.
//!
//! Redesigned navigation core. The first slice provides a deterministic grid
//! A* with grade/corner-cutting rules; later it will consume the tile surface
//! and footpath graph ported from `src/simulation/navigation.js` and
//! `src/world/footpath.js`.

use std::collections::BinaryHeap;
use std::cmp::Ordering;

use dc_world::limits::NATURAL_WALK_MAX_GRADE;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
struct Node {
    x: i32,
    y: i32,
    g: i32,
    f: i32,
}

impl Ord for Node {
    fn cmp(&self, other: &Self) -> Ordering {
        other.f.cmp(&self.f) // min-heap via Reverse-style ordering
    }
}
impl PartialOrd for Node {
    fn partial_cmp(&self, other: &Self) -> Option<Ordering> {
        Some(self.cmp(other))
    }
}

/// A 2D walkability grid with optional per-cell ground height.
#[derive(Clone, Debug)]
pub struct NavGrid {
    pub cols: usize,
    pub rows: usize,
    /// World metres per cell.
    pub cell: f32,
    blocked: Vec<bool>,
    height: Vec<f32>,
    /// Maximum allowed absolute grade (rise/run) for a step.
    pub max_grade: f32,
}

impl NavGrid {
    pub fn new(cols: usize, rows: usize, cell: f32) -> Self {
        let n = cols * rows;
        Self {
            cols,
            rows,
            cell,
            blocked: vec![false; n],
            height: vec![0.0; n],
            max_grade: NATURAL_WALK_MAX_GRADE,
        }
    }

    #[inline]
    fn idx(&self, x: i32, y: i32) -> usize {
        y as usize * self.cols + x as usize
    }

    pub fn in_bounds(&self, x: i32, y: i32) -> bool {
        x >= 0 && y >= 0 && (x as usize) < self.cols && (y as usize) < self.rows
    }

    pub fn set_blocked(&mut self, x: i32, y: i32, blocked: bool) {
        if self.in_bounds(x, y) {
            let i = self.idx(x, y);
            self.blocked[i] = blocked;
        }
    }

    pub fn set_height(&mut self, x: i32, y: i32, h: f32) {
        if self.in_bounds(x, y) {
            let i = self.idx(x, y);
            self.height[i] = h;
        }
    }

    pub fn is_walkable(&self, x: i32, y: i32) -> bool {
        self.in_bounds(x, y) && !self.blocked[self.idx(x, y)]
    }

    /// Grade between two adjacent cells; rejects steps steeper than max_grade.
    fn grade_ok(&self, x0: i32, y0: i32, x1: i32, y1: i32, diag: bool) -> bool {
        let dist = if diag { self.cell * std::f32::consts::SQRT_2 } else { self.cell };
        let dh = (self.height[self.idx(x1, y1)] - self.height[self.idx(x0, y0)]).abs();
        dh / dist <= self.max_grade
    }

    fn heuristic(&self, x: i32, y: i32, gx: i32, gy: i32) -> i32 {
        // Octile distance in integer cost units (orth=10, diag=14).
        let dx = (x - gx).abs();
        let dy = (y - gy).abs();
        let (mn, mx) = if dx < dy { (dx, dy) } else { (dy, dx) };
        (10 * (mx - mn) + 14 * mn) as i32
    }

    /// A* path from `start` to `goal` as grid coordinates (inclusive).
    /// Returns `None` when no route exists.
    pub fn find_path(&self, start: (i32, i32), goal: (i32, i32)) -> Option<Vec<(i32, i32)>> {
        if !self.is_walkable(start.0, start.1) || !self.is_walkable(goal.0, goal.1) {
            return None;
        }
        let n = self.cols * self.rows;
        let mut g_score = vec![i32::MAX; n];
        let mut came = vec![-1i32; n];
        let mut closed = vec![false; n];
        let mut heap = BinaryHeap::new();

        let s = self.idx(start.0, start.1);
        g_score[s] = 0;
        heap.push(Node { x: start.0, y: start.1, g: 0, f: self.heuristic(start.0, start.1, goal.0, goal.1) });

        let dirs: [(i32, i32, bool); 8] = [
            (1, 0, false), (-1, 0, false), (0, 1, false), (0, -1, false),
            (1, 1, true), (1, -1, true), (-1, 1, true), (-1, -1, true),
        ];

        while let Some(Node { x, y, g, .. }) = heap.pop() {
            let cur = self.idx(x, y);
            if closed[cur] { continue; }
            closed[cur] = true;
            if (x, y) == goal {
                // Reconstruct.
                let mut path = vec![(x, y)];
                let mut c = cur as i32;
                while c != s as i32 {
                    let p = came[c as usize];
                    if p < 0 { return None; }
                    path.push(((p % self.cols as i32), (p / self.cols as i32)));
                    c = p;
                }
                path.reverse();
                return Some(path);
            }
            for (dx, dy, diag) in dirs {
                let nx = x + dx;
                let ny = y + dy;
                if !self.is_walkable(nx, ny) { continue; }
                // Prevent corner cutting through two blocked orthogonal cells.
                if diag && (!self.is_walkable(x + dx, y) || !self.is_walkable(x, y + dy)) {
                    continue;
                }
                if !self.grade_ok(x, y, nx, ny, diag) { continue; }
                let ni = self.idx(nx, ny);
                if closed[ni] { continue; }
                let step = if diag { 14 } else { 10 };
                let ng = g + step;
                if ng < g_score[ni] {
                    g_score[ni] = ng;
                    came[ni] = cur as i32;
                    let f = ng + self.heuristic(nx, ny, goal.0, goal.1);
                    heap.push(Node { x: nx, y: ny, g: ng, f });
                }
            }
        }
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn open_grid_finds_path() {
        let g = NavGrid::new(20, 20, 1.0);
        let p = g.find_path((0, 0), (19, 19)).expect("path");
        assert_eq!(p.first(), Some(&(0, 0)));
        assert_eq!(p.last(), Some(&(19, 19)));
    }

    #[test]
    fn wall_blocks() {
        let mut g = NavGrid::new(10, 10, 1.0);
        for y in 0..10 { g.set_blocked(5, y, true); }
        assert!(g.find_path((0, 5), (9, 5)).is_none());
    }

    #[test]
    fn steep_step_rejected() {
        let mut g = NavGrid::new(3, 1, 1.0);
        g.set_height(1, 0, 5.0); // 5m rise over 1m -> grade 5 > 0.35
        assert!(g.find_path((0, 0), (2, 0)).is_none());
    }
}
