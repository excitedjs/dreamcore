import {FX, M, TAU, box, column, lod, quad, rod, triangle, tube, vary} from '../geometry.js'

const chrome = 0xb0b1a8
const darkSteel = 0x66655c
const cable = 0x2b2c2a
const rubber = 0x292825

function crankset(phase) {
  const x = -.08, y = .306
  // The drive-side chaincase reaches z=.127 at the axle.
  rod([x, y, -.104], [x, y, .153], .012, darkSteel, M.iron, 6, .012, 0, 0, false)
  for (const side of [-1, 1]) {
    const armZ = side > 0 ? .143 : -.092
    const px = x + side * .169 * Math.cos(phase)
    const py = y + side * .169 * Math.sin(phase)
    const pz = armZ + side * .018
    rod([x, y, armZ], [px, py, pz], .013, chrome, M.plain, 6, .009, FX.metal)
    rod([x, y, armZ - side * .009], [x, y, armZ + side * .013], .020,
      chrome, M.plain, 6, .016, FX.metal)
    rod([px, py, pz - side * .005], [px, py, pz + side * .111], .006,
      darkSteel, M.plain, 5, .006, FX.metal)

    for (const dz of [.014, .104]) {
      box(px, py, pz + side * dz, .080, .012, .009, darkSteel, M.iron, FX.metal)
    }
    for (const dx of [-.033, .033]) {
      box(px + dx, py, pz + side * .059, .021, .020, .089, rubber)
      box(px + dx, py + .0105, pz + side * .059, .008, .003, .083, 0x3d3a34)
    }
  }
}

// Cross-sections from the broad rear to the narrow nose. The leather skirt
// wraps the original box and the crown rises clear of its .9865 m top.
const saddleSections = [
  [-.418, .988, .073, .006],
  [-.388, .995, .098, .014],
  [-.306, .989, .099, .015],
  [-.146, .989, .091, .009],
  [-.115, .986, .051, .006],
  [-.105, .984, .023, .003],
]

function saddleLeather(tint) {
  const leather = vary(0x574338, tint)
  const skirt = vary(0x402f27, tint)
  const welt = vary(0x76604d, tint)
  const sections = saddleSections.map(([x, y, w, rise]) => [
    [x, y, w], [x, y + rise, 0], [x, y, -w],
  ])
  for (let i = 1; i < sections.length; i++) {
    const [a, b] = [sections[i - 1], sections[i]]
    for (let j = 0; j < 2; j++) quad(a[j], b[j], b[j + 1], a[j + 1], leather)
    quad([a[0][0], .919, a[0][2]], [a[2][0], .919, a[2][2]],
      [b[2][0], .919, b[2][2]], [b[0][0], .919, b[0][2]], skirt)
  }

  const rear = sections[0], front = sections.at(-1)
  const rim = [...sections.map(row => row[0]), front[1],
    ...sections.map(row => row[2]).reverse(), rear[1]]
  for (let i = 0; i < rim.length; i++) {
    const a = rim[i], b = rim[(i + 1) % rim.length]
    const atHeight = (p, height) => [p[0], height, p[2]]
    const lowA = atHeight(a, .919), lowB = atHeight(b, .919)
    const seamA = atHeight(a, .974), seamB = atHeight(b, .974)
    quad(lowA, lowB, seamB, seamA, skirt)
    quad(seamA, seamB, atHeight(b, .977), atHeight(a, .977), welt)
    quad(atHeight(a, .977), atHeight(b, .977), b, a, leather)
  }
}

function saddleSprings() {
  const x = -.357, bottom = .852, top = .919, turns = 3, steps = 21
  rod([-.24, .901, -.029], [-.24, .901, .029], .014, darkSteel, M.iron, 5)
  for (const side of [-1, 1]) {
    const z = side * .053
    tube([[-.24, .901, side * .023], [-.293, .89, side * .048], [x + .004, bottom, z]],
      .006, darkSteel, M.iron, 4)
    column(x, bottom - .004, z, .022, .009, darkSteel, M.iron, 5)
    column(x, top - .004, z, .022, .009, darkSteel, M.iron, 5)

    // Sweep a triangular wire section continuously around the helix.
    let prev
    for (let i = 0; i <= steps; i++) {
      const t = i / steps, angle = TAU * turns * t
      const cos = Math.cos(angle), sin = Math.sin(angle)
      const ring = []
      for (let j = 0; j < 3; j++) {
        const section = TAU * j / 3
        const r = .017 + .0037 * Math.cos(section)
        ring.push([x + r * cos, bottom + (top - bottom) * t + .0037 * Math.sin(section), z + r * sin])
      }
      if (prev) {
        for (let j = 0; j < 3; j++) {
          const k = (j + 1) % 3
          quad(prev[j], prev[k], ring[k], ring[j], darkSteel, M.plain, FX.metal)
        }
      }
      prev = ring
    }
  }
}

function bell() {
  const x = .285, z = .104
  rod([x, 1.09, z - .010], [x, 1.09, z + .010], .020, darkSteel, M.iron, 6)
  column(x, 1.105, z, .015, .014, darkSteel, M.iron, 5)
  rod([x, 1.118, z], [x, 1.128, z], .034, chrome, M.plain, 10, .034, FX.metal)
  rod([x, 1.128, z], [x, 1.140, z], .034, chrome, M.plain, 10, .027, FX.metal, 0, false)
  rod([x, 1.140, z], [x, 1.151, z], .027, chrome, M.plain, 10, .009, FX.metal)
  rod([.264, 1.117, .126], [.251, 1.116, .161], .0045, darkSteel, M.plain, 5)
  box(.251, 1.117, .162, .015, .009, .016, rubber)
}

function caliper(x, crown, padY) {
  for (const side of [-1, 1]) {
    tube([[x, crown, 0], [x, crown - .009, side * .042],
      [x, padY + .022, side * .043], [x, padY, side * .028]],
      .0055, darkSteel, M.plain, 4, FX.metal)
    box(x, padY, side * .023, .024, .014, .016, rubber)
  }
}

function brakes(col) {
  for (const side of [-1, 1]) {
    rod([.237, 1.092, side * .229], [.26, 1.092, side * .229], .020,
      darkSteel, M.iron, 6)
    box(.249, 1.073, side * .215, .021, .021, .021, darkSteel, M.iron)
    tube([[.249, 1.076, side * .213], [.215, 1.060, side * .180],
      [.165, 1.057, side * .169]], .006, chrome, M.plain, 4, FX.metal)
    rod([.165, 1.057, side * .169], [.143, 1.059, side * .168], .006,
      chrome, M.plain, 5, .005, FX.metal)
  }

  tube([[.257, 1.072, .208], [.309, 1.101, .168], [.330, 1.083, .117],
    [.326, .980, .063], [.342, .864, .053], [.350, .831, .055],
    [.366, .798, .044], [.446, .776, .024], [.523, .769, .008], [.55, .752, 0]],
    .0038, cable, M.plain, 3)
  tube([[.257, 1.072, -.208], [.279, 1.119, -.148], [.231, 1.099, -.085],
    [.210, .913, -.051], [.218, .832, -.025], [.071, .831, -.025],
    [-.086, .828, -.025], [-.222, .825, -.026], [-.280, .800, -.033],
    [-.345, .743, -.039], [-.386, .725, -.032], [-.435, .728, 0]],
    .0038, cable, M.plain, 3)
  for (const [x, y] of [[.070, .843], [-.162, .841]]) {
    rod([x - .006, y, 0], [x + .006, y, 0], .028, vary(col, .74), M.iron, 5)
  }
  caliper(.55, .752, .650)
  caliper(-.435, .728, .630)
}

function reflector(tint) {
  box(-.796, .724, 0, .025, .062, .029, darkSteel, M.iron)
  box(-.815, .703, 0, .025, .053, .078, 0x493e33, M.iron)
  const outline = [[-.024, -.019], [.024, -.019], [.032, -.011], [.032, .011],
    [.024, .019], [-.024, .019], [-.032, .011], [-.032, -.011]]
  const tints = [.69, .82, 1, .89, 1.08, .98, .77, .83]
  const lip = outline.map(([z, y]) => [-.8272, .703 + y, z])
  const face = outline.map(([z, y]) => [-.833, .703 + y * .81, z * .86])
  for (let i = 0; i < lip.length; i++) {
    const j = (i + 1) % lip.length
    quad(lip[i], lip[j], face[j], face[i], vary(0x793b30, tints[i] * tint))
    triangle([-.835, .702, -.006], face[i], face[j], vary(0xa34c37, tints[i] * tint))
  }
}

function basket(tint) {
  const wire = vary(0x57564d, tint)
  // A narrow cross stay clamps to the stem at the back of the basket floor.
  tube([[.365, .832, -.16], [.365, .832, .16]], .0065, darkSteel, M.iron, 5)
  for (const [i, z] of [-.105, -.035, .035, .105].entries()) {
    const rise = i % 2 ? .007 : -.007
    tube([[.365, .832 + rise, z], [.521, .832 - rise, z], [.677, .832 + rise, z]],
      .003, wire, M.plain, 3)
  }
  for (const x of [.413, .521, .629]) {
    tube([[x, .832, -.159], [x, .832, .159]], .003, wire, M.plain, 3)
  }
  for (const z of [-.107, -.053, 0, .053, .107]) {
    tube([[.677, .832, z], [.677, 1.025, z]], .003, wire, M.plain, 3)
  }
  tube([[.365, .883, -.159], [.677, .883, -.159], [.677, .883, .159], [.365, .883, .159]],
    .003, wire, M.plain, 3)
}

export function bikeDetail(x, z, col) {
  const key = Math.imul(Math.round(x * 1000), 73856093) ^ Math.imul(Math.round(z * 1000), 19349663)
  const tint = .9 + (key & 255) / 1275
  const phase = -.97 + ((key >>> 8) & 255) / 600
  lod(2, () => {
    crankset(phase)
    saddleLeather(tint)
    saddleSprings()
    brakes(col)
    bell()
    reflector(1.98 - tint)
    basket(tint)
  })
}
