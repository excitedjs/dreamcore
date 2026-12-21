// Regenerates the JS reference tables next to this file by running the
// read-only legacy implementation in `src/simulation/atmosphere.js`:
//
//   node core/crates/dc-sim/tests/golden/generate.mjs
//
// The Rust tests in `tests/atmosphere.rs` compare against these tables.
import {Atmosphere} from '../../../../../src/simulation/atmosphere.js'
import {writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'

const here = p => fileURLToPath(new URL(p, import.meta.url))
const f = v => Number(v).toPrecision(17)
const vec = v => Array.from(v, f).join(' ')

// 1. Fixed courtyard cycle, sampled while it is still frame-for-frame
//    identical to the Rust clock (the Rust timeline is deadline-anchored, the
//    JS one re-anchors every stage to the current frame time).
const steps = [1, 50, 100, 150, 200, 250, 300, 350, 400, 450, 500, 550, 555, 600, 650, 700, 750, 760, 765]
{
  const a = new Atmosphere()
  const lines = ['# step hour weather cloud rain mist wet']
  for (let i = 1; i <= 770; i++) {
    a.update(.2)
    if (steps.includes(i))
      lines.push([i, f(a.hour), a.weather, vec([a.cloud, a.rain, a.mist, a.wet])].join(' '))
  }
  writeFileSync(here('fixed_cycle.txt'), lines.join('\n') + '\n')
}

// 2. Sky sweep: every weather (applied immediately) at every half hour.
{
  const lines = ['# weather hour day dusk lamps sun.xyz moon.xyz light.xyz key.xyz fill.xyz haze.xyz']
  for (let weather = 0; weather < 4; weather++) {
    const a = new Atmosphere()
    a.changeWeather(weather, true)
    for (let half = 0; half < 48; half++) {
      a.setHour(half / 2)
      lines.push([weather, f(a.hour), vec([a.day, a.dusk, a.lamps]), vec(a.sun), vec(a.moon), vec(a.light),
        vec(a.key), vec(a.fill), vec(a.haze)].join(' '))
    }
  }
  writeFileSync(here('sky_sweep.txt'), lines.join('\n') + '\n')
}

// 3. The hour dial over the whole 4000-step acceptance run (bit-exact).
{
  const a = new Atmosphere()
  const lines = ['# step hour']
  for (let i = 1; i <= 4000; i++) {
    a.update(.2)
    if (i % 200 === 0) lines.push([i, f(a.hour)].join(' '))
  }
  writeFileSync(here('hours.txt'), lines.join('\n') + '\n')
}

// 4. The weather kinds entered during the acceptance run, in order.
{
  const a = new Atmosphere()
  const kinds = [a.weather]
  for (let i = 1; i <= 4000; i++) {
    a.update(.2)
    if (a.weather !== kinds.at(-1)) kinds.push(a.weather)
  }
  writeFileSync(here('fixed_kinds.txt'), '# weather kinds entered during 4000 x update(0.2)\n' + kinds.join(' ') + '\n')
}
