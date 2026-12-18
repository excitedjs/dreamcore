// Unified v3 test runner: node tests/v3/run.mjs --through=N
import {execFileSync} from 'node:child_process'

const arg=process.argv.find(a=>a.startsWith('--through='))
const through=arg?Number(arg.split('=')[1]):1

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
    'tests/v3/roads.mjs',
    'tests/v3/window.mjs',
    'tests/v3/cost.mjs',
  ],
  3:[
    'tests/v3/inheritance.mjs',
    'tests/v3/programs.mjs',
  ],
}

for(let p=1;p<=through;p++){
  const list=phases[p]
  if(!list)throw Error(`No v3 test suite registered for phase ${p}`)
  for(const file of list){
    execFileSync(process.execPath,[file],{stdio:'inherit'})
  }
}
console.log(`ALL v3 gates through Phase ${through} passed`)
