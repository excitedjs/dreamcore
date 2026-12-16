import {
  FX, M, PI, Q, TAU, block, box, clock, column, flat, ground, light, local,
  panel, quad, rod, solid, tube, vary, wire,
} from '../geometry.js'

const blue = 0x3f7290
const steel = 0x9baeb0
const cream = 0xd5d4c6
const plaster = 0xc5c5b6
const concrete = 0xa2a39b
const dark = 0x465b60
const wood = 0x737b6c
const red = 0xae4732
const deckY = .12
const poolY = .08
const mosaicY = .163
const basin = { west: 36, east: 54, north: -53, south: -28 }

function mottled(index) {
  return ((Math.imul(index + 653, 2654435761) >>> 21) & 2047) / 2047
}

function slab(x, y, z, w, d, color, material = M.paving) {
  flat(x, y, z, w, d, color, material, FX.wet)
  ground(x, y, z, w, d)
}

function deckSection(west, east, north, south) {
  const nx = Math.ceil((east - west) / 3.35)
  const nz = Math.ceil((south - north) / 3.55)
  const dx = (east - west) / nx
  const dz = (south - north) / nz
  flat((west + east) / 2, deckY - .006, (north + south) / 2,
    east - west, south - north, 0x77796d, M.crack, FX.wet)
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const x = west + (i + .5) * dx
      const z = north + (j + .5) * dz
      flat(x, deckY, z, dx - .012, dz - .012,
        vary(0xb0b2a6, .91 + .11 * mottled(i + 29 * j + west * 13)),
        M.paving, FX.wet)
    }
  }
  ground((west + east) / 2, deckY, (north + south) / 2, east - west, south - north)
}

function drain(x, y, z, yaw = 0, w = .56) {
  local(x, y, z, yaw, () => {
    flat(0, .002, 0, w + .1, .35, 0x7b8077, M.stone, FX.wet)
    flat(0, .004, 0, w, .24, 0xc3c5b7, 'drain')
  })
}

function wetPatch(x, z, w, d, yaw) {
  local(x, deckY + .002, z, yaw, () => {
    const a = w * .5, b = d * .5
    const color = 0x969a91
    quad([-a*.67,0,b], [a*.59,0,b*.81], [a,0,b*.26], [-a,0,b*.35],
      color, M.paving, FX.wet)
    quad([-a,0,b*.35], [a,0,b*.26], [a*.73,0,-b*.54], [-a*.86,0,-b*.37],
      color, M.paving, FX.wet)
    quad([-a*.86,0,-b*.37], [a*.73,0,-b*.54], [a*.31,0,-b], [-a*.48,0,-b*.81],
      color, M.paving, FX.wet)
  })
}

function apron() {
  deckSection(27.8, basin.west, -53, -28)
  deckSection(basin.east, 67.3, -53, -28)
  deckSection(27.8, 67.3, -59.9, -53)
  deckSection(27.8, 67.3, -28, -22)
  slab(46.75, .044, -14.575, 18.2, 14.85, 0xa3a69f)
  slab(23.92, .046, -41, 7.76, 5.15, 0xa5a79d)

  for (const z of [-50.8, -44.5, -38.3, -32.2]) {
    drain(34.69, deckY, z, Q)
    drain(55.31, deckY, z, Q)
  }
  for (const x of [37.2, 44.8, 52.8]) {
    drain(x, deckY, -26.37)
    drain(x, deckY, -54.61)
  }
  drain(52.2, .044, -13.25, Q)
  drain(25.5, .046, -41.1)
  for (const [x, z, w, d, yaw] of [
    [33.8,-25.5,2.6,1.36,.33], [55.9,-45.1,1.54,2.7,-.15],
    [56.1,-33.1,1.72,1.15,-.55], [34.2,-50.9,1.32,1.65,.8],
    [57.9,-27.1,2.35,1.05,-.37], [48.8,-55.2,1.5,.8,.43],
  ]) wetPatch(x, z, w, d, yaw)
}

function coping(x, z, length, yaw, end) {
  local(x, 0, z, yaw, () => {
    // Local +z is the deck side of this edge.
    box(0, .119, .181, length, .082, .362, 0x8d9694, M.stone)
    flat(0, .161, .245, length, .234, 0xb3b8ae, M.stone, FX.wet)
    ground(0, .16, .181, length, .362)
    local(0, 0, -.002, PI, () => panel(0, .12, 0, length, .083, M.tile, 0x4786a5))
    const palette = [0x467d9f,0x568fad,0x659ab2,0x75a8ba,0x9bbcc3,0x47708a]
    const cells = Math.round(length / .072)
    const pitch = length / cells
    for (let i = 0; i < cells; i++) {
      for (let row = 0; row < 2; row++) {
        const n = mottled(i + 113 * row + end * 37)
        if (n > .991) continue
        const color = palette[Math.floor(n * palette.length)]
        flat(-length / 2 + (i + .5) * pitch, mosaicY,
          .033 + .061 * row, pitch - .003, .057, color)
      }
    }
  })
}

const strokes = [
  [-.038, .051, .038, .051],
  [.038, .051, .038, 0],
  [.038, 0, .038, -.051],
  [-.038, -.051, .038, -.051],
  [-.038, 0, -.038, -.051],
  [-.038, .051, -.038, 0],
  [-.038, 0, .038, 0],
]
const digits = ['012345', '12', '01346', '01236', '1256', '02356', '023456', '012', '0123456', '012356']

function paintedText(value, y, color) {
  const paths = {
    '.': [[-.006,-.05,.006,-.05]],
    m: [[-.042,-.051,-.042,.018],[-.042,.018,.042,.018],[0,.018,0,-.051],[.042,.018,.042,-.051]],
  }
  for (let i = 0; i < value.length; i++) {
    const char = value[i]
    const x = (i - (value.length - 1) * .5) * .116
    const lines = paths[char] ?? Array.from(digits[Number(char)], n => strokes[n])
    for (const [j, [ax, az, bx, bz]] of lines.entries()) {
      const length = Math.hypot(bx - ax, bz - az)
      local(x + (ax + bx) * .5, y + .00011 * j, -(az + bz) * .5, Math.atan2(bz - az, bx - ax),
        () => flat(0, 0, 0, length + .011, .011, color))
    }
  }
}

function depthMark(x, z, yaw, label) {
  local(x, 0, z, yaw, () => {
    flat(0, deckY + .006, 0, .78, .233, 0xd1c9b2, M.paint, FX.wet)
    if (label === '1.8m') {
      flat(0, deckY + .008, 0, .74, .172, 0xece0ca, 'safety')
    } else {
      paintedText(label, deckY + .009, 0x8b4532)
    }
  })
}

function poolShell() {
  const { west, east, north, south } = basin
  const x = (west + east) / 2, z = (north + south) / 2
  const w = east - west, d = south - north
  flat(x, .012, z, w, d, 0x74a5b7, M.tile, 0, 1.4)
  for (let lane = 0; lane < 6; lane++) {
    const lx = 37.5 + lane * 3
    flat(lx, .015, z, .19, d - 3.1, 0x3d6a88, M.tile)
    for (const end of [north + 1.45, south - 1.45]) {
      flat(lx, .016, end, .82, .18, 0x3d6a88, M.tile)
    }
  }
  flat(x, poolY, z, w, d, 0x3cabbb, M.plain, FX.pool)
  solid(x, .67, z, w, 1.34, d)
  coping(west, z, d, -Q, 0)
  coping(east, z, d, Q, 1)
  coping(x, north, w + .724, PI, 2)
  coping(x, south, w + .724, 0, 3)

  for (const [dz, label] of [[-51.0,'3.5m'], [-41.2,'1.8m'], [-30.2,'1.2m']]) {
    depthMark(west - .61, dz, -Q, label)
    depthMark(east + .61, dz, Q, label)
  }
}

function laneFloats() {
  const first = basin.north + .18, last = basin.south - .18
  const pitch = .168
  const count = Math.floor((last - first) / pitch)
  for (let lane = 0; lane < 5; lane++) {
    const x = 39 + lane * 3
    rod([x,.107,basin.north], [x,.107,basin.south], .012, 0xc4c3a1, M.plain, 5)
    for (let i = 0; i < count; i++) {
      const z = first + (i + .5) * pitch
      const atEnd = i < 16 || i >= count - 16
      const solidColor = i % 13 < 8
      const color = atEnd ? (solidColor ? 0xb14537 : 0xd0be9a)
        : (solidColor ? (lane === 2 ? 0xc8a14a : 0x3d7d9d) : 0xc7c6a9)
      const r = .061 + .006 * mottled(i + lane * 149)
      rod([x,.102,z-.064], [x,.102,z+.064], r,
        vary(color, .91 + .13 * mottled(i + lane * 106)), M.plain, 6)
    }
    for (const z of [basin.north - .039, basin.south + .039]) {
      column(x, .149, z, .041, .035, steel, M.plain, 8, .03, FX.metal)
    }
  }
}

function startingBlocks() {
  for (let lane = 0; lane < 6; lane++) {
    local(37.5 + lane * 3, deckY, -27.39, 0, () => {
      block(0, .08, 0, .48, .16, .46, 0xb8b9a9, M.stone)
      block(0, .28, -.027, .32, .38, .34, 0xacb5ae, M.paint)
      box(0, .483, -.06, .57, .074, .58, 0xa9bfc3, M.paint)
      for (let i = 0; i < 8; i++) {
        flat(0, .521, -.27 + .06 * i, .48, .017, 0x547781, M.paint)
      }
      local(0,.35,.149,0, () => {
        box(0,0,0,.225,.162,.02,0xd7d7c6,M.paint)
        for (const digitStroke of digits[lane + 1]) {
          const [ax,ay,bx,by] = strokes[Number(digitStroke)]
          rod([ax,ay,.013],[bx,by,.013],.007,blue,M.plain,5)
        }
      })
    })
  }
}

function ladder(x, z, yaw) {
  local(x, 0, z, yaw, () => {
    for (const sx of [-.239, .239]) {
      column(sx, .153, .59, .067, .039, dark, M.plain, 8, .061, FX.metal)
      tube([
        [sx,.18,.59],[sx,.79,.59],[sx,.94,.56],[sx,1.015,.45],
        [sx,1.03,.27],[sx,.995,.105],[sx,.88,-.041],[sx,.69,-.158],
        [sx,.46,-.205],[sx,.14,-.205],
      ], .026, steel, M.plain, 9, FX.metal)
    }
    for (const y of [.178,.366,.549]) {
      const rz = y < .46 ? -.205 : -.185
      box(0, y, rz, .485, .031, .119, steel, M.plain, FX.metal)
      for (const d of [-.036, 0, .036]) flat(0, y + .0165, rz + d, .424, .008, 0x456775)
    }
    solid(0, .51, .31, .55, .99, .59)
  })
}

function flagLine(z) {
  for (const x of [35.23,54.77]) {
    column(x, deckY, z, .084, .13, cream, M.stone)
    column(x, .25, z, .025, 2.03, steel, M.plain, 7, .022, FX.metal)
    column(x, 2.266, z, .041, .065, cream, M.plain, 7, .022)
  }
  const left = 35.23, right = 54.77, y = 2.23, sag = .36
  wire([left,y,z],[right,y,z],sag,.008,0x68685a,24)
  const colors = [0xa84435,0xd2b574,0x4b829d,0xc8c2a9,0x5c8b9b]
  for (let i = 0; i < 23; i++) {
    const t = (i + 1) / 24, x = left + (right - left) * t
    const top = y - sag * 4 * t * (1 - t)
    const tip = .052 * Math.sin(i * 1.97)
    const bottom = top - .23 - .038 * mottled(i)
    const color = colors[i % colors.length]
    const a = [x + tip - .009,bottom,z+.012]
    const b = [x + tip + .009,bottom,z+.012]
    const c = [x+.122,top,z+.003]
    const d = [x-.122,top,z+.003]
    quad(a,b,c,d,color,M.plain,FX.fabric)
    const back = p => [p[0],p[1],p[2]-.003]
    quad(back(b),back(a),back(d),back(c),color,M.plain,FX.fabric)
  }
}

function lifebuoy(x, y, z, yaw = 0) {
  local(x, y, z, yaw, () => {
    const r = .227, points = []
    for (let i = 0; i <= 32; i++) {
      const angle = i * TAU / 32
      points.push([Math.cos(angle)*r,Math.sin(angle)*r,0])
    }
    for (let i = 0; i < 32; i++) {
      const color = (i + 1) % 8 < 2 ? 0xd1c5a9 : 0xbd5034
      rod(points[i],points[i+1],.052,color,M.plain,7,.052,0,0,false)
    }
    for (const dir of [-1,1]) {
      tube([[dir*.153,.224,.019],[dir*.243,.262,.034],[dir*.286,.194,.037],
        [dir*.279,.089,.009],[dir*.311,-.023,.035],[dir*.286,-.138,.026],
        [dir*.223,-.183,.013]],.009,0xb1a68b,M.plain,5)
    }
  })
}

function divingTower() {
  local(45, deckY, -53.2, 0, () => {
    const steps = 14, stepD = .31, stepH = .168, stairEnd = -1.46
    const landing = steps * stepH
    for (let i = 0; i < steps; i++) {
      const z = stairEnd - (steps - i - .5) * stepD
      const y = (i + 1) * stepH
      box(0, y - .061, z, 1.26, .122, stepD - .006,
        vary(concrete, .86 + .15 * mottled(i + 233)), M.stone)
      flat(0, y + .0015, z - .118, 1.22, .036, 0x737b76, M.crack)
      ground(0, y, z, 1.26, stepD)
      for (const x of [-.63,.63]) solid(x, y+.46, z, .066, .92, stepD)
    }
    for (const x of [-.49,.49]) {
      rod([x,.11,stairEnd-steps*stepD],[x,landing-.1,stairEnd],.075,0x687c80,M.iron,4)
    }
    block(0, 1.112, -.79, .81, 2.225, .77, 0xaab2aa, M.plaster)
    box(0, .19, -.79, .88, .377, .84, blue, M.tile)
    box(0, landing - .084, -.86, 1.43, .168, 1.2, 0xbfc3b7, M.stone)
    ground(0, landing, -.86, 1.43, 1.2)
    box(0, landing + .032, .35, .57, .065, 2.45, 0x76a3a9, M.paint)
    for (const x of [-.215,.215]) {
      flat(x, landing + .066, .893, .032, 1.32, 0xc6cbb7, M.paint)
    }
    for (const x of [-.66,.66]) {
      const bottomZ = stairEnd - steps * stepD + .075
      const topZ = -.34
      for (const [fraction, z] of [[0,bottomZ],[.31,-4.47],[.64,-3.07],[1,stairEnd]]) {
        const y = stepH + fraction * (landing - stepH)
        column(x, y, z, .022, .921, blue, M.iron, 8)
      }
      column(x, landing, topZ, .022, .921, blue, M.iron, 8)
      for (const h of [.46,.921]) {
        tube([[x,stepH+h,bottomZ],[x,landing+h,stairEnd],[x,landing+h,topZ]],
          .019, blue, M.iron, 7)
      }
      solid(x, landing+.46, -.86, .066, .92, 1.2)
    }
    for (const y of [.38,.85]) {
      rod([-.66,landing+y,-.34],[.66,landing+y,-.34],.022,blue,M.iron,7)
    }
    for (const x of [-.48,-.24,0,.24,.48]) {
      column(x, landing+.38, -.34, .014, .47, blue, M.iron, 6)
    }
    solid(0, landing + .46, -.34, 1.38, .92, .08)
    local(.431, .95, -.73, Q, () => lifebuoy(0,0,.092))
  })
}

function fence(x, z, length, yaw) {
  local(x, 0, z, yaw, () => {
    box(0,.147,0,length,.294,.24,0x959d93,M.moss)
    box(0,.311,0,length,.044,.282,concrete,M.stone)
    solid(0,.797,0,length,1.594,.25)
    const sections = Math.ceil(length / 4.1), span = length / sections
    for (let i = 0; i <= sections; i++) {
      const px = -length * .5 + i * span
      box(px,.804,0,.264,1.61,.283,0xa8afa5,M.plaster)
      box(px,.831,0,.272,.321,.291,0x768f91,M.paint)
      box(px,1.627,0,.351,.055,.344,cream,M.stone)
    }
    for (let i = 0; i < sections; i++) {
      const px = -length * .5 + (i + .5) * span
      for (const y of [.45,1.39]) box(px,y,0,span-.264,.039,.045,blue,M.iron)
      const pickets = Math.round((span-.27)/.179)
      const gap = (span - .27) / (pickets + 1)
      for (let j = 1; j <= pickets; j++) {
        const a = px - (span - .27) * .5 + gap * j
        box(a,.969,0,.021,1.11,.023,vary(blue,.81+.2*mottled(j+i*29)),M.iron)
      }
    }
  })
}

function sign(x, y, z, w, h, art, border = blue) {
  box(x,y,z,w+.058,h+.058,.032,border,M.paint)
  panel(x,y,z+.018,w,h,art,0xe0dbc9)
  for (const sx of [-1,1]) {
    for (const sy of [-1,1]) {
      box(x+sx*(w*.5-.035),y+sy*(h*.5-.034),z+.021,.012,.014,.007,0x817f70,M.iron)
    }
  }
}

function bulkhead(x, y, z, warm = true) {
  box(x,y,z,.232,.124,.066,0x526267,M.iron)
  box(x,y,z+.037,.196,.095,.029,warm ? 0xe2d6af : 0xd6e2de,M.plain,FX.lamp,1.7)
  for (const dx of [-.049,.049]) box(x+dx,y,z+.055,.012,.108,.018,0x596261,M.iron)
  light(x,y-.105,z+.19,1)
}

function gate(x, z, yaw, main) {
  const half = main ? 2.85 : 2.61
  local(x, 0, z, yaw, () => {
    for (const dir of [-1,1]) {
      const px = dir * half
      block(px, 1.336, 0, .72, 2.672, .76, plaster, M.plaster)
      box(px,.423,0,.756,.846,.795,0x729aa9,M.tile)
      box(px,.902,0,.77,.092,.81,blue,M.tile)
      box(px,2.382,0,.793,.093,.837,0xb5b9a8,M.stone)
      const gx = px-dir*.366
      for (const y of [.447,1.57]) box(gx,y,-.77,.051,.038,1.44,blue,M.iron)
      for (let i = 0; i < 9; i++) {
        box(gx,1.001,-.114-.164*i,.023,1.244,.023,
          vary(blue,.86+.14*mottled(i)),M.iron)
      }
      solid(gx, .855, -.76, .081, 1.63, 1.53)
    }
    const w = 2 * half + .79
    box(0,2.735,0,w,.256,.508,plaster,M.plaster)
    if (main) {
      box(0,3.024,0,w,.925,.37,0xaeb7ad,M.plaster)
      box(0,3.525,0,w+.17,.107,.614,blue,M.paint)
      sign(0,3.034,.202,4.25,.875,'pool')
      local(0,0,-.281,PI,() => bulkhead(0,2.57,0,false))
    } else {
      box(0,2.908,0,w+.16,.09,.616,blue,M.paint)
      sign(0,2.704,.267,1.29,.327,'enter')
    }
  })
}

function perimeter() {
  fence(31.99,-14.5,17.42,0)
  fence(58.039,-14.5,21.418,0)
  fence(46,-62.5,46,0)
  fence(69,-38.475,47.43,Q)
  fence(23,-26.405,23.29,-Q)
  fence(23,-53.28,17.8,-Q)
  gate(44,-14.5,0,true)
  gate(23,-41,-Q,false)
}

function ticketOffice() {
  local(52.7,.044,-17.95,0,() => {
    const front = 1.72
    solid(0,1.337,0,4.82,2.674,3.44)
    box(0,1.329,-.205,4.82,2.658,3.03,plaster,M.plaster)
    box(0,.382,0,4.856,.764,3.474,0x7ba2ad,M.tile)
    box(0,.953,front-.14,4.82,.405,.28,plaster,M.plaster)
    box(0,2.46,front-.14,4.82,.408,.28,plaster,M.plaster)
    for (const x of [-1.989,.06,1.905]) {
      const w = x === .06 ? .522 : (x < 0 ? .842 : 1.01)
      box(x,1.708,front-.14,w,1.105,.28,plaster,M.plaster)
    }
    const windowX = -.89
    box(windowX,1.707,front-.204,1.36,1.1,.062,0x3a4f54,M.iron)
    panel(windowX,1.69,front-.17,1.233,.967,'curtain6',0xb9beb0,FX.glass,.55)
    box(windowX,1.942,front-.093,1.31,.567,.051,0x769298,M.shutter)
    for (const x of [-1.569,-.869,-.217]) {
      box(x,1.685,front-.01,.037,1.14,.048,blue,M.iron)
    }
    box(windowX,1.125,front+.037,1.53,.097,.346,0xb3b7a8,M.stone)
    box(.861,1.744,front-.071,.998,.955,.126,0x5b777e,M.paint)
    panel(.861,1.744,front-.006,.866,.827,'curtain5',0xb8bcb0,FX.glass,.24)
    for (const y of [1.56,1.922]) box(.861,y,front+.003,.916,.039,.028,blue,M.iron)
    sign(-1.987,1.699,front+.029,.32,1.098,'pooltag')
    box(0,2.706,0,5.11,.142,3.75,concrete,M.stone)
    box(0,2.841,0,5.03,.127,3.62,0x839491,M.roof)
    box(-.468,2.383,front+.339,3.42,.092,.798,0x557f93,M.roof)
    box(-.468,2.33,front+.751,3.44,.112,.094,0x658da0,M.paint)
    for (const x of [-2.047,1.103]) {
      rod([x,2.04,front+.034],[x,2.348,front+.655],.02,blue,M.iron,6)
    }
    bulkhead(.795,2.3,front+.045)
    local(-2.427,0,.61,-Q,() => sign(0,1.59,.017,.68,1.025,'ad5',0x88908a))
    local(0,0,-1.736,PI,() => {
      box(1.441,1.039,.008,.855,2.066,.074,0x728982,M.paint)
      box(1.707,1.087,.05,.104,.036,.021,steel,M.iron)
      sign(-.69,1.6,.014,.864,.652,'notice',0x717e78)
    })
    tube([[2.442,2.84,-1.023],[2.505,2.63,-1.02],[2.505,.2,-1.02],
      [2.52,.118,-.933]],.03,0x84918a,M.iron,7)
  })
}

const glyphs = {
  '男': [
    [[.21,.88],[.8,.88],[.8,.48],[.21,.48],[.21,.88]],
    [[.205,.68],[.8,.68]], [[.5,.88],[.5,.48]],
    [[.15,.35],[.844,.35],[.807,.125],[.73,.095],[.616,.133]],
    [[.49,.476],[.449,.328],[.363,.206],[.217,.103],[.146,.079]],
  ],
  '女': [
    [[.46,.9],[.383,.7],[.277,.482],[.503,.397],[.671,.276],[.817,.129]],
    [[.121,.61],[.883,.61]], [[.698,.603],[.625,.408],[.529,.261],[.366,.155],[.16,.095]],
  ],
}

function changingSign(x, y, z, glyph) {
  local(x,y,z,0,() => {
    box(0,0,0,.35,.316,.028,blue,M.paint)
    panel(0,0,.016,.313,.278,M.paint,0xe5e3c8)
    for (const path of glyphs[glyph]) {
      tube(path.map(([u,v]) => [(u-.5)*.225,(v-.5)*.225,.022]),.009,0x3f6174,M.plain,5)
    }
  })
}

function slattedBench(x, y, z, yaw, w) {
  local(x,y,z,yaw,() => {
    for (const bx of [-w*.358,w*.358]) {
      box(bx,.187,-.016,.109,.374,.46,0x9b9e92,M.stone)
      box(bx,.5,-.206,.049,.536,.045,blue,M.iron)
    }
    for (let i = 0; i < 4; i++) {
      box(0,.4,-.18+i*.119,w,.06,.103,vary(wood,.9+i*.047),M.paint)
    }
    for (const yy of [.626,.761]) box(0,yy,-.182,w,.096,.049,wood,M.paint)
    solid(0,.38,0,w,.75,.49)
  })
}

function bathhouse() {
  local(63.9,deckY,-41.8,-Q,() => {
    const front = 2.72
    block(0,1.382,0,17.36,2.764,5.44,plaster,M.plaster)
    box(0,.412,0,17.405,.824,5.486,0x7197a5,M.tile)
    box(0,.856,0,17.427,.077,5.506,0x527e92,M.tile)
    box(0,2.823,0,17.67,.128,5.687,0xaaa9a0,M.stone)
    box(0,2.92,-.065,17.56,.102,5.53,0x737f7c,M.roof)
    box(0,2.75,3.524,17.6,.149,1.82,concrete,M.stone)
    box(0,2.698,4.418,17.67,.205,.112,blue,M.paint)
    for (const x of [-8.3,-4.16,0,4.16,8.3]) {
      block(x,1.312,4.24,.218,2.624,.224,0xaeb6ad,M.plaster)
      box(x,.366,4.24,.252,.732,.259,0x7298a6,M.tile)
      box(x,2.582,4.24,.315,.071,.322,0xb7bdb1,M.stone)
    }
    for (const x of [-7.03,-4.24,-1.39,1.39,4.24,7.03]) {
      box(x,1.92,front+.022,1.465,.495,.049,blue,M.iron)
      panel(x,1.92,front+.05,1.35,.396,'curtain5',0x8c9d92,FX.glass,.17)
      for (const yy of [1.82,1.954,2.072]) {
        box(x,yy,front+.06,1.384,.029,.025,0x84968f,M.iron)
      }
      for (const dx of [-.457,0,.457]) box(x+dx,1.92,front+.076,.023,.446,.025,blue,M.iron)
    }
    for (const [x,glyph] of [[-2.74,'男'],[2.74,'女']]) {
      box(x,.999,front+.046,1.17,1.998,.091,0x5e7e84,M.paint)
      box(x,.918,front+.101,1.007,1.784,.023,0x64898d,M.shutter)
      box(x,1.044,front+.134,.175,.045,.064,steel,M.iron)
      box(x,.033,front+.119,1.33,.066,.231,concrete,M.stone)
      changingSign(x,2.247,front+.054,glyph)
    }
    sign(0,2.566,front+.052,6.51,.491,'slogan',0x987359)
    for (const x of [-6.09,-2.77,2.77,6.09]) bulkhead(x,2.402,front+.078,x>0)
    for (const x of [-6.19,6.19]) slattedBench(x,0,front+.43,0,2.1)
    lifebuoy(-.021,1.49,front+.153)
    lifebuoy(7.64,1.346,front+.153)
    for (const x of [-8.431,8.43]) {
      tube([[x,2.891,front+.048],[x,2.735,front+.119],[x,.203,front+.119],
        [x,.093,front+.24]],.038,0x8a958b,M.iron,7)
      for (const yy of [.452,1.27,2.37]) box(x,yy,front+.105,.105,.034,.091,dark,M.iron)
      drain(x,0,front+.341)
    }
    box(0,3.115,4.394,.673,.65,.13,0xa8b09e,M.paint)
    panel(0,3.115,4.463,.603,.603,'clock',0xf1e5c7)
    clock(0,3.115,4.48,.266)
    tube([[-8.42,2.217,front+.087],[-8.12,2.217,front+.087],
      [-8.12,.794,front+.087],[-8.12,.794,front+.552]],.023,0x8c9c92,M.iron,7)
    box(-8.12,.664,front+.415,.53,.122,.613,0xbac7bd,M.tile)
    box(-8.12,.726,front+.423,.424,.016,.478,0x59737a,M.tile)
    column(-8.12,.07,front+.426,.063,.556,0x77928b,M.iron)
    solid(-8.12,.37,front+.412,.55,.747,.61)
  })
}

function showerApron() {
  local(61.5,deckY,-28.4,-Q,() => {
    box(0,.047,0,3.48,.094,2.045,0x899b9a,M.tile)
    flat(0,.095,0,3.46,2.025,0x94b1b4,M.tile,FX.wet,.52)
    ground(0,.094,0,3.48,2.045)
    drain(0,.095,.61,0,.88)
    for (const x of [-1.491,1.491]) {
      column(x,.094,-.663,.079,.145,0xbcc3b3,M.stone)
      column(x,.239,-.663,.032,1.984,steel,M.iron,8)
    }
    rod([-1.491,2.204,-.663],[1.491,2.204,-.663],.027,steel,M.iron,8)
    for (const x of [-.92,0,.92]) {
      tube([[x,2.204,-.661],[x,2.204,-.101],[x,2.158,-.04],[x,2.122,-.04]],
        .019,steel,M.iron,7)
      rod([x,2.13,-.04],[x,2.088,-.04],.035,steel,M.plain,9,.079,FX.metal)
      rod([x,1.091,-.639],[x,1.091,-.518],.025,blue,M.iron,7)
      rod([x-.078,1.091,-.51],[x+.078,1.091,-.51],.016,red,M.iron,6)
    }
    rod([-1.49,1.09,-.667],[1.49,1.09,-.667],.023,steel,M.iron,8)
  })
}

function viewingShelter() {
  local(30.72,deckY,-48.83,Q,() => {
    const w = 7.64
    for (let i = 0; i < 3; i++) {
      const z = .59 - i * .73
      const y = .23 + i * .235
      box(0,y/2,z,w,y,.726,
        vary(0xa4a89b, .89 + .08 * i),M.stone)
      ground(0,y,z,w,.73)
      for (const s of [-1,1]) {
        box(s*1.993,y+.051,z-.053,3.14,.097,.391,wood,M.paint)
        solid(s*1.993,y+.064,z-.053,3.14,.128,.391)
        for (const d of [-.135,-.02,.076]) {
          flat(s*1.993,y+.101,z+d,3.104,.009,0x586254)
        }
      }
    }
    for (const x of [-3.79,3.79]) {
      for (const z of [-1.137,1.012]) {
        block(x,1.252,z,.102,2.504,.12,blue,M.iron)
        box(x,.123,z,.219,.245,.225,concrete,M.stone)
      }
      rod([x,2.209,-1.14],[x,2.57,-.54],.026,blue,M.iron,6)
    }
    const a = 4.041, n = -1.58, s = 1.339, low = 2.524, high = 2.777
    quad([-a,high,s],[a,high,s],[a,low,n],[-a,low,n],0x739096,M.roof)
    quad([a,high-.044,s],[-a,high-.044,s],[-a,low-.044,n],[a,low-.044,n],
      0x899b9a,M.roof)
    for (let i = 0; i <= 35; i++) {
      const x = -3.98 + i*.226
      rod([x,low+.009,n],[x,high+.009,s],.015,
        vary(0x7b969d,.86+.18*mottled(i+114)),M.iron,5)
    }
    box(0,high-.071,s,8.12,.146,.116,blue,M.paint)
    box(0,low-.033,n,8.16,.105,.102,0x748887,M.iron)
    local(3.134,0,-1.183,PI,() => sign(0,1.563,0,.544,.82,'ad5',0x6f8686))
    bulkhead(0,2.303,-.363,false)
  })
}

function guardChair() {
  local(32.2,deckY,-34.62,Q,() => {
    for (const side of [-1,1]) {
      const x = side * .368
      tube([[x,.043,.459],[x,1.533,.21],[x,1.655,.163],[x,1.67,.035]],
        .031,blue,M.iron,8)
      rod([x,.043,-.468],[x,1.628,-.267],.029,blue,M.iron,8)
      rod([x,.784,-.372],[x,.784,.335],.022,blue,M.iron,7)
      box(x,.022,-.467,.167,.044,.172,concrete,M.stone)
      box(x,.022,.459,.167,.044,.172,concrete,M.stone)
    }
    for (let i = 0; i < 5; i++) {
      box(0,.265+i*.264,.416-i*.049,.771,.039,.09,steel,M.iron)
    }
    box(0,1.672,-.031,.703,.074,.503,0xb6c1b5,M.paint)
    box(0,1.922,-.266,.684,.463,.067,0xb5bdae,M.paint)
    for (const x of [-.343,.343]) {
      tube([[x,1.64,.088],[x,1.924,.088],[x,1.938,-.269],[x,1.681,-.269]],
        .022,blue,M.iron,7)
    }
    solid(0, .97, 0, .862, 1.94, .95)
    lifebuoy(.001,1.104,-.412,PI)
  })
}

function yardLamp(x, z, yaw) {
  local(x,deckY,z,yaw,() => {
    column(0,0,0,.176,.232,0x92998e,M.stone,8,.144)
    column(0,.231,0,.071,3.891,0x60767b,M.iron,9,.038)
    tube([[0,4.096,0],[0,4.39,.053],[0,4.515,.191],[0,4.537,.433],
      [0,4.499,.71]],.032,0x62777b,M.iron,8)
    box(0,4.46,.809,.296,.115,.409,0x668186,M.paint)
    box(0,4.397,.815,.248,.029,.346,0xd7e1d9,M.plain,FX.lamp,2.3)
    light(0,4.289,.82,2)
  })
}

function plantingBeds() {
  for (const [x,z,w,d] of [[25.42,-54.32,3.04,8.9],[25.52,-29.41,3.12,7.42],
    [61.59,-61.153,9.54,1.64]]) {
    box(x,.028,z,w,.056,d,0x8d9387,M.stone)
    flat(x,.048,z,w-.17,d-.17,0x686d58,M.soil)
  }
}

export function pool() {
  apron()
  poolShell()
  laneFloats()
  startingBlocks()
  ladder(36,-31.76,-Q)
  ladder(36,-49.4,-Q)
  ladder(54,-31.76,Q)
  ladder(54,-49.4,Q)
  flagLine(-32.95)
  flagLine(-48.12)
  divingTower()
  perimeter()
  ticketOffice()
  bathhouse()
  showerApron()
  viewingShelter()
  guardChair()
  yardLamp(34.02,-56.52,.71)
  yardLamp(58.2,-24.49,PI * 1.15)
  plantingBeds()
}
