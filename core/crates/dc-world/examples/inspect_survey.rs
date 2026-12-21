use dc_world::seed::Seed;
use dc_world::survey::Survey;
use dc_world::terrain::sample_at;

fn main() {
    let survey = Survey::new(Seed::world(20261221));
    let county = survey.county(0, 0);
    println!("seat=({:.2},{:.2}) elev={:.3} turn={}", county.seat.x, county.seat.z, county.seat_elevation, county.frame.turn);
    let b = county.basin;
    println!("lake center=({:.1},{:.1}) stage={:.2}", b.lake().center.x, b.lake().center.z, b.lake().surface_elevation);
    for r in [20.0, 80.0, 160.0, 300.0] {
        let mut mn = f64::INFINITY; let mut mx = f64::NEG_INFINITY; let mut water = 0; let n = 25;
        for i in 0..n { for j in 0..n {
            let x = county.seat.x - r + 2.0*r*i as f64/(n-1) as f64;
            let z = county.seat.z - r + 2.0*r*j as f64/(n-1) as f64;
            let s = sample_at(x,z,&survey);
            mn=mn.min(s.elevation); mx=mx.max(s.elevation);
            if s.water_surface.is_some() { water+=1; }
        }}
        println!("r={:.0} elev[{:.2},{:.2}] watercells={}/{}", r, mn, mx, water, n*n);
    }
    // frame mapping of seat should be ~0,0
    let (dx,dz) = county.frame.point_to_display(dc_world::limits::to_q(county.seat.x), dc_world::limits::to_q(county.seat.z));
    println!("seat display ticks=({},{}), metres=({:.3},{:.3})", dx, dz, dx as f64/1024.0, dz as f64/1024.0);
}
