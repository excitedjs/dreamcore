// Unified v3 test runner: node tests/v3/run.mjs --through=N [--extended]
import {execFileSync} from 'node:child_process'

const arg=process.argv.find(a=>a.startsWith('--through='))
const through=arg?Number(arg.split('=')[1]):1
const extended=process.argv.includes('--extended')

const phases={
  1:[
    'tests/v3/authored.mjs',
    'tests/v3/seed-frame.mjs',
    'tests/v3/seams.mjs',
    'tests/v3/openings.mjs',
    'tests/v3/walker.mjs',
  ],
  2:[
    'tests/v3/terrain.mjs',
    'tests/v3/valley-shape.mjs',
    'tests/v3/floodplain.mjs',
    'tests/v3/mountains.mjs',
    'tests/v3/terrain-first.mjs',
    'tests/v3/shoulders.mjs',
    'tests/v3/settlements.mjs',
    'tests/v3/horizon.mjs',
    'tests/v3/roads.mjs',
    'tests/v3/pass.mjs',
    'tests/v3/street-network.mjs',
    'tests/v3/sightlines.mjs',
    'tests/v3/frontage.mjs',
    'tests/v3/frontage-grade.mjs',
    'tests/v3/commercial-center.mjs',
    'tests/v3/farmland.mjs',
    'tests/v3/river-life.mjs',
    'tests/v3/riverside-life.mjs',
    'tests/v3/bridge-life.mjs',
    'tests/v3/gutters.mjs',
    'tests/v3/scatter.mjs',
    'tests/v3/arbor.mjs',
    'tests/v3/canopy.mjs',
    'tests/v3/contact.mjs',
    'tests/v3/pavement.mjs',
    'tests/v3/footway.mjs',
    'tests/v3/footway-mouth.mjs',
    'tests/v3/footway-corners.mjs',
    'tests/v3/crosspaint.mjs',
    'tests/v3/grade-joins.mjs',
    'tests/v3/grade-integrity.mjs',
    'tests/v3/grade-border.mjs',
    'tests/v3/walk-joins.mjs',
    'tests/v3/sun.mjs',
    'tests/v3/window.mjs',
    'tests/v3/cost.mjs',
  ],
  3:[
    'tests/v3/inheritance.mjs',
    'tests/v3/courts.mjs',
    'tests/v3/campus.mjs',
    'tests/v3/infill-assets.mjs',
    'tests/v3/infill.mjs',
    'tests/v3/commerce-isolated.mjs',
    'tests/v3/streetlife.mjs',
    'tests/v3/store-life.mjs',
    'tests/v3/yard-life.mjs',
    'tests/v3/civic-life.mjs',
    'tests/v3/corner-life.mjs',
    'tests/v3/open-block.mjs',
    'tests/v3/residential-blocks.mjs',
    'tests/v3/street-names.mjs',
    'tests/v3/infill-life.mjs',
    'tests/v3/curb-life.mjs',
    'tests/v3/bike-ground.mjs',
    'tests/v3/water-tower.mjs',
    'tests/v3/orientation.mjs',
    'tests/v3/lamps.mjs',
    'tests/v3/morphology.mjs',
    'tests/v3/programs.mjs',
  ],
  4:[
    'tests/v3/cutover.mjs',
    'tests/v3/atlas-stops.mjs',
  ],
}

for(let p=1;p<=through;p++){
  const list=phases[p]
  if(!list)throw Error(`No v3 test suite registered for phase ${p}`)
  for(const file of list){
    execFileSync(process.execPath,[file,...(extended?['--extended']:[])],{stdio:'inherit'})
  }
}
if(extended){
  for(const file of ['tests/walk.mjs','tests/footpath.mjs','tests/intersections.mjs','tests/pages.mjs','tests/treecheck.mjs','tests/town.mjs']){
    execFileSync(process.execPath,[file],{stdio:'inherit'})
  }
}
console.log(`ALL v3 gates through Phase ${through}${extended?' (extended)':''} passed`)
