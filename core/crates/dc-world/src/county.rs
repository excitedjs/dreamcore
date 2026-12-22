//! County road and frontage plans with survey-space tile selection.

use std::collections::HashSet;
use std::ops::RangeInclusive;

use crate::alignment::{Alignment, GradeLimit};
use crate::frame::Frame;
use crate::limits::TILE_SIZE;
use crate::roads::{CURB_W, SIDEWALK_W};
use crate::survey::{Survey, SurveyPoint};
use crate::tile::TileKey;
use crate::zoning::{plan_town_with_widths, BuildingSpec, FrontageRoad};

const ROAD_SAMPLE_SPACING: f64 = 2.5;

/// An asphalt centerline in survey space and its ribbon parameters.
#[derive(Clone, Debug)]
pub struct PlannedRoad {
    pub alignment: Alignment,
    pub half_width: f64,
    pub grade_limit: GradeLimit,
    /// Additional display lift in metres for the ribbon at crossings.
    pub extra_lift: f32,
}

/// A county's town content in survey space. The frame maps that content into
/// county-local display space.
#[derive(Clone, Debug)]
pub struct CountyPlan {
    pub column: i64,
    pub row: i64,
    pub seat: SurveyPoint,
    pub frame: Frame,
    pub roads: Vec<PlannedRoad>,
    pub specs: Vec<BuildingSpec>,
}

impl CountyPlan {
    /// Place the county grid at the surveyed seat and zone its frontages.
    /// Pass the app's world seed to reproduce its home county lot layout.
    pub fn build(seed: u64, survey: &Survey, column: i64, row: i64) -> Self {
        let county = survey.county(column, row);
        let seat = county.seat;
        // Zoning gives earlier roads priority where frontages compete.
        let grid = [
            ([[-96.0, 0.0], [96.0, 0.0]], 4.6, GradeLimit::Trunk, 0.0),
            ([[0.0, -96.0], [0.0, 96.0]], 4.6, GradeLimit::Trunk, 0.03),
            ([[-88.0, -34.0], [88.0, -34.0]], 3.1, GradeLimit::Lane, 0.0),
            ([[-88.0, 34.0], [88.0, 34.0]], 3.1, GradeLimit::Lane, 0.0),
            ([[-34.0, -88.0], [-34.0, 88.0]], 3.1, GradeLimit::Lane, 0.03),
            ([[34.0, -88.0], [34.0, 88.0]], 3.1, GradeLimit::Lane, 0.03),
        ];
        let roads: Vec<_> = grid
            .into_iter()
            .filter_map(|(offsets, half_width, grade_limit, extra_lift)| {
                let points = offsets.map(|[x, z]| [seat.x + x, seat.z + z]);
                let alignment = Alignment::from_plan(&points, 18.0).ok()?;
                Some(PlannedRoad {
                    alignment,
                    half_width,
                    grade_limit,
                    extra_lift,
                })
            })
            .collect();
        let frontage: Vec<_> = roads
            .iter()
            .map(|road| FrontageRoad {
                alignment: &road.alignment,
                half_width: road.half_width,
            })
            .collect();
        let specs = plan_town_with_widths(seed, survey, &frontage);

        Self {
            column,
            row,
            seat,
            frame: county.frame,
            roads,
            specs,
        }
    }

    /// Find candidate roads and sidewalks by their buffered centerline samples.
    /// A road may intersect several tiles. Returned alignments are whole roads.
    pub fn roads_intersecting_tile(&self, key: TileKey) -> Vec<&PlannedRoad> {
        let i = i64::from(key.i);
        let j = i64::from(key.j);
        self.roads
            .iter()
            .filter(|road| {
                road_tile_ranges(road).any(|(xs, zs)| xs.contains(&i) && zs.contains(&j))
            })
            .collect()
    }

    /// Select buildings by pad center. Each axis uses a half-open interval
    /// `[min, max)`, assigning a center on a seam to exactly one tile.
    pub fn specs_in_tile(&self, key: TileKey) -> Vec<&BuildingSpec> {
        self.specs
            .iter()
            .filter(|spec| building_tile(spec) == Some(key))
            .collect()
    }

    /// The union of the road candidate tiles and building owner tiles.
    pub fn content_tiles(&self) -> HashSet<TileKey> {
        let mut keys: HashSet<_> = self.specs.iter().filter_map(building_tile).collect();
        for (xs, zs) in self.roads.iter().flat_map(road_tile_ranges) {
            for j in zs {
                for i in xs.clone() {
                    keys.insert(TileKey {
                        i: i as i32,
                        j: j as i32,
                    });
                }
            }
        }
        keys
    }
}

fn building_tile(spec: &BuildingSpec) -> Option<TileKey> {
    let index = |position: f64| {
        let tile = (position / TILE_SIZE).floor();
        (f64::from(i32::MIN)..=f64::from(i32::MAX))
            .contains(&tile)
            .then_some(tile as i32)
    };
    Some(TileKey {
        i: index(spec.center[0])?,
        j: index(spec.center[2])?,
    })
}

fn road_tile_ranges(
    road: &PlannedRoad,
) -> impl Iterator<Item = (RangeInclusive<i64>, RangeInclusive<i64>)> {
    // Every point of the alignment is at most half a sample interval from
    // one of the samples. Include that margin to avoid missing corner clips.
    let reach = road.half_width + CURB_W + SIDEWALK_W + ROAD_SAMPLE_SPACING * 0.5;
    road.alignment
        .sample(ROAD_SAMPLE_SPACING)
        .unwrap_or_default()
        .into_iter()
        .map(move |pose| {
            let [x, _, z] = pose.position;
            (
                tiles_touching_interval(x - reach, x + reach),
                tiles_touching_interval(z - reach, z + reach),
            )
        })
}

fn tiles_touching_interval(min: f64, max: f64) -> RangeInclusive<i64> {
    // Include both adjoining tiles when the closed road envelope touches a seam.
    let first = ((min / TILE_SIZE).ceil() - 1.0) as i64;
    let last = (max / TILE_SIZE).floor() as i64;
    first.max(i64::from(i32::MIN))..=last.min(i64::from(i32::MAX))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::seed::Seed;

    const APP_SEED: u32 = 20261221;

    #[test]
    fn home_county_matches_the_app_grid_and_zoning_count() {
        let survey = Survey::new(Seed::world(APP_SEED));
        let plan = CountyPlan::build(u64::from(APP_SEED), &survey, 0, 0);
        let county = survey.county(0, 0);
        assert_eq!(plan.seat, county.seat);
        assert_eq!(plan.frame, county.frame);
        assert_eq!(plan.roads.len(), 6);
        assert!((50..=80).contains(&plan.specs.len()));
        println!(
            "Home county: {} roads, {} buildings",
            plan.roads.len(),
            plan.specs.len()
        );

        for (index, road) in plan.roads.iter().enumerate() {
            let trunk = index < 2;
            assert_eq!(road.alignment.length(), if trunk { 192.0 } else { 176.0 });
            assert_eq!(road.half_width, if trunk { 4.6 } else { 3.1 });
            assert_eq!(
                road.grade_limit,
                if trunk {
                    GradeLimit::Trunk
                } else {
                    GradeLimit::Lane
                }
            );
            assert_eq!(
                road.extra_lift,
                if matches!(index, 1 | 4 | 5) {
                    0.03
                } else {
                    0.0
                }
            );
        }
    }

    #[test]
    fn county_plans_are_deterministic_and_use_distinct_seats() {
        let survey = Survey::new(Seed::world(42));
        let a = CountyPlan::build(42, &survey, -2, 1);
        let b = CountyPlan::build(42, &survey, -2, 1);
        let c = CountyPlan::build(42, &survey, 1, -2);
        assert_eq!((a.column, a.row), (-2, 1));
        assert_eq!(a.seat, b.seat);
        assert_ne!(a.seat, c.seat);
        assert_eq!(a.frame, b.frame);
        assert_eq!(a.specs, b.specs);
        assert_eq!(a.content_tiles(), b.content_tiles());
        assert_eq!(a.roads.len(), b.roads.len());
        for (x, y) in a.roads.iter().zip(&b.roads) {
            assert_eq!(
                x.alignment.sample(ROAD_SAMPLE_SPACING),
                y.alignment.sample(ROAD_SAMPLE_SPACING)
            );
        }
    }

    #[test]
    fn content_tiles_cover_each_building_once_and_select_central_roads() {
        let survey = Survey::new(Seed::world(APP_SEED));
        for (column, row) in [(0, 0), (-1, -1)] {
            let plan = CountyPlan::build(u64::from(APP_SEED), &survey, column, row);
            let tiles = plan.content_tiles();
            let selected: Vec<_> = tiles
                .iter()
                .flat_map(|&key| plan.specs_in_tile(key))
                .collect();
            assert!(!selected.is_empty());
            assert_eq!(selected.len(), plan.specs.len());
            let unique: HashSet<_> = selected.into_iter().map(std::ptr::from_ref).collect();
            assert_eq!(unique.len(), plan.specs.len());

            let central = TileKey {
                i: (plan.seat.x / TILE_SIZE).floor() as i32,
                j: (plan.seat.z / TILE_SIZE).floor() as i32,
            };
            assert!(tiles.contains(&central));
            assert!(plan.roads_intersecting_tile(central).len() >= 2);
            for key in tiles {
                assert!(
                    !plan.specs_in_tile(key).is_empty()
                        || !plan.roads_intersecting_tile(key).is_empty()
                );
            }
        }
    }

    #[test]
    fn building_centers_on_a_seam_have_one_owner() {
        let survey = Survey::new(Seed::world(APP_SEED));
        let mut plan = CountyPlan::build(u64::from(APP_SEED), &survey, 0, 0);
        let mut spec = plan.specs[0];
        spec.center[0] = -TILE_SIZE;
        spec.center[2] = TILE_SIZE;
        plan.roads.clear();
        plan.specs = vec![spec];

        let owner = TileKey { i: -1, j: 1 };
        assert_eq!(plan.content_tiles(), HashSet::from([owner]));
        assert_eq!(plan.specs_in_tile(owner), vec![&spec]);
        for neighbor in [
            TileKey { i: -2, j: 1 },
            TileKey { i: -1, j: 0 },
            TileKey { i: -2, j: 0 },
        ] {
            assert!(plan.specs_in_tile(neighbor).is_empty());
        }
    }

    #[test]
    fn selection_includes_road_width_across_tile_edges() {
        let survey = Survey::new(Seed::world(APP_SEED));
        let mut plan = CountyPlan::build(u64::from(APP_SEED), &survey, 0, 0);
        plan.specs.clear();
        plan.roads.truncate(1);
        plan.roads[0].alignment =
            Alignment::from_plan(&[[-10.0, -2.0], [10.0, -2.0]], 18.0).unwrap();
        assert_eq!(
            plan.roads_intersecting_tile(TileKey { i: 0, j: 0 }).len(),
            1
        );
        assert!(plan
            .roads_intersecting_tile(TileKey { i: 0, j: 1 })
            .is_empty());
        assert_eq!(plan.content_tiles().len(), 4);
    }
}
