import {
  PI, Q, TAU, M, FX, block, box, clock, column, flat, ground, light, local,
  loop, panel, quad, rod, solid, wire
} from '../geometry.js'

const concrete = 0xa29e8f
const stucco = 0xb4b2a2
const curb = 0x989891
const iron = 0x353c3b
const green = 0x42645e
const ivory = 0xd5c9a9

function sign(x, y, z, w, h, art, color = 0xeee6d2) {
  box(x, y, z, w + .052, h + .047, .045, 0x544b39, M.iron)
  panel(x, y, z + .024, w, h, art, color)
}

function glazing(x, y, z, w, h, art, glow = .32, divisions = 1) {
  box(x, y, z, w + .07, h + .07, .075, 0x424945, M.paint)
  panel(x, y, z + .039, w, h, art, 0xcec8ba, FX.glass, glow)
  for (let j = 1; j < divisions; j++) {
    box(x - w / 2 + j * w / divisions, y, z + .048, .032, h, .025, 0x858477)
  }
  box(x, y - h / 2 - .055, z + .028, w + .19, .07, .19, concrete, M.paving)
}

function grate(x, y, z, w, d) {
  quad([x - w / 2, y, z + d / 2], [x + w / 2, y, z + d / 2],
    [x + w / 2, y, z - d / 2], [x - w / 2, y, z - d / 2], 0xa8a697, 'drain')
}

function pavement(x, z, w, d, y, concreteColor = 0x96968c) {
  box(x, (y - .035) / 2, z, w, y + .035, d, concreteColor, M.paving, FX.wet)
  ground(x, y, z, w, d)
}

function curbEdge(x, z, w, y, face) {
  const segmentCount = Math.ceil(w / 1.5)
  const segmentWidth = w / segmentCount
  for (let i = 0; i < segmentCount; i++) {
    const sx = x - w / 2 + (i + .5) * segmentWidth
    const color = [curb, 0xa19f95, 0x918c80, 0x96938a][(i * 13 + (face > 0 ? 1 : 0)) % 4]
    box(sx, y / 2, z, segmentWidth - .016, y + .018, .165, color, M.stone)
  }
  ground(x, y + .009, z, w, .165)
}

function street(random) {
  for (const side of [-1, 1]) {
    pavement(side * 22.73, 56.35, 34.8, 3.14, .14)
    curbEdge(side * 22.73, 57.92, 34.8, .14, 1)
    pavement(side * 6.97, 50.7, 3.08, 8.153, .14, 0x9b988c)
    box(side * 5.428, .074, 50.7, .16, .147, 8.153, curb, M.paving)
    ground(side * 5.428, .1475, 50.7, .16, 8.153)
    for (let x = 7.1; x < 40; x += 4.42) {
      box(side * x, .1415, 56.26, .015, .003, 2.89, 0x6f7065, M.paving)
    }
    for (const x of [6.18, 19.75, 33.75]) {
      grate(side * x, .015, 58.16, .48, .27)
      grate(side * (x + .54), .016, 64.92, .42, .25)
    }
  }

  for (const [x, w] of [[-21.535, 36.87], [21.14, 37.72]]) {
    pavement(x, 67.62, w, 4.96, .16, 0x9d988d)
    curbEdge(x, 65.115, w, .16, -1)
    for (let sx = x - w / 2 + 1.9; sx < x + w / 2 - .3; sx += 4.42) {
      box(sx, .1615, 67.63, .015, .003, 4.81, 0x797568, M.paving)
    }
  }

  for (let i = 0; i < 8; i++) {
    const z = 58.48 + .79 * i
    for (let j = 0; j < 4; j++) {
      const x = -1.6 + j * 1.07
      const tint = random() < .5 ? 0xb3ad96 : 0xc3bda8
      flat(x, .012 + j * .0002, z + .022 * random(), 1.053, .346 + .015 * random(),
        tint, M.asphalt, FX.lines)
      for (let k = 0; k < 3; k++) {
        flat(x + (random() - .5) * .9, .0134 + k * .0001, z + (random() - .5) * .24,
          .024 + random() * .13, .012 + random() * .045, 0x6f7067, M.asphalt, FX.wet)
      }
    }
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 8; i++) {
      flat(side * (6.4 + i * 4.4), .0105, 61.63, 2.18, .085, 0xa29e89, M.asphalt, FX.lines)
    }
  }
  flat(0, .014, 52.08, 10.45, .35, 0x737267, M.crack, FX.wet)
  for (let x = -5; x < 5; x += .41) {
    flat(x, .016, 52.08, .024, .261, 0x49493e, M.iron, FX.wet)
  }
  column(-4.24, -.021, 63.85, .32, .037, 0x454945, M.iron, 24)
  loop(-4.24, .017, 63.85, .259, .014, 0x69675b, false, 22)
  for (let i = -3; i <= 3; i++) {
    flat(-4.24 + i * .061, .0175, 63.85, .016, .265, 0x5c5d52, M.iron, FX.wet)
  }
}

function porchLight(x, y, z, w = .64, glow = 1.18, kind = 0) {
  box(x, y + .055, z, w + .095, .12, .18, 0x59584d, M.iron)
  rod([x - w / 2, y, z], [x + w / 2, y, z], .024, 0xe6d6ac, M.plain, 8, .024, FX.lamp, glow)
  box(x - w / 2 - .026, y, z, .037, .064, .071, iron)
  box(x + w / 2 + .026, y, z, .037, .064, .071, iron)
  light(x, y - .15, z + .12, 1, kind)
}

function guardhouse() {
  const x = 11.84
  const z = 49.88
  block(x, 1.51, z, 4.25, 3.12, 3.72, 0xadaa92, M.plaster, FX.wall)
  box(x, .32, z + .012, 4.29, .62, 3.75, 0x666d60, M.moss)
  box(x, 3.21, z + .038, 4.68, .25, 4.23, 0x7f8277, M.stone)
  box(x, 3.36, z + .038, 4.61, .079, 4.16, 0x55584e, M.roof)

  for (const [face, front] of [[0, z + 1.88], [PI, z - 1.88]]) {
    local(x, 0, front, face, () => {
      glazing(-.7, 1.61, .027, 1.81, 1.08, face ? 'curtain5' : 'curtain3', .36, 3)
      box(-.7, 1.57, .085, 1.85, .045, .024, 0x626354)
      box(1.14, 1.2, .012, .88, 2.19, .09, 0x4b5946, M.paint)
      box(1.14, .76, .065, .72, 1.04, .021, 0x73796a, M.paint)
      glazing(1.14, 1.77, .064, .64, .68, 'curtain0', .18, 2)
      box(1.44, 1.16, .097, .08, .12, .027, 0x858076, M.iron)
      sign(1.13, 2.61, .063, .98, .28, 'room')
      pavement(1.14, .26, 1.21, .52, .115, 0x8b8677)
      pavement(1.14, .075, 1.03, .146, .173, 0x9a9484)
      porchLight(-.63, 2.78, .25, .47, 1.56)
      panel(-1.65, 1.17, .041, .31, .49, face ? 'ad4' : 'ad2', 0xc2ba9e)
    })
  }
  local(13.985, 0, z, Q, () => {
    glazing(.04, 1.69, .02, 1.89, .96, 'curtain7', .52, 3)
    for (let i = -3; i <= 3; i++) box(.04 + i * .23, 1.69, .115, .023, .95, .024, iron)
    box(.04, 1.73, .121, 1.9, .025, .027, iron)
    box(-1.22, 2.55, .05, .37, .29, .14, 0x767965, M.paint)
  })
  rod([13.93, 3.3, 51.56], [13.93, .23, 51.56], .046, 0x777565, M.iron, 8)
  rod([13.93, .23, 51.56], [14.04, .15, 51.86], .046, 0x777565, M.iron, 8)
  wire([13.91, 3.07, 51.52], [9.22, 3.02, 50.12], .18, .008)
}

function railBay(a, b) {
  const x = (a + b) / 2
  block(x, .43, 49.07, b - a, .92, .48, 0x8d7d6c, M.brick)
  box(x, .907, 49.07, b - a + .012, .1, .57, 0x9d9987, M.stone)
  for (const y of [1.08, 1.78]) box(x, y, 49.065, b - a, .05, .045, iron, M.iron)
  const n = Math.floor((b - a) / .197)
  for (let i = 0; i <= n; i++) {
    const sx = a + i * (b - a) / n
    box(sx, 1.445, 49.065, .023, .93, .027, 0x424c41, M.iron)
    column(sx, 1.901, 49.065, .025, .064, 0x454a3d, M.iron, 4, .004)
  }
  solid(x, 1.43, 49.065, b - a, .99, .10)
}

function estateGate(random) {
  const z = 49.04
  for (const side of [-1, 1]) {
    const x = side * 5.02
    block(x, 2.29, z, 1.29, 4.62, 1.52, stucco, M.crack, FX.wall)
    box(x, .55, z, 1.36, 1.07, 1.61, 0x76796c, M.moss)
    box(x, 1.094, z, 1.41, .12, 1.67, 0xa5a08f, M.stone)
    box(x, 4.31, z, 1.42, .22, 1.65, 0x9a988a, M.plaster)
    const pier = side * 9.24
    block(pier, 1.61, z, .85, 3.2, 1.14, stucco, M.plaster, FX.wall)
    box(pier, .51, z, .94, .99, 1.23, 0x747b6e, M.moss)
    box(pier, 3.23, z, .96, .18, 1.27, 0x929083, M.stone)
    block(side * 7.04, 3.174, z - .045, 4.22, .416, 1.119, 0xa19e8e, M.crack)
    box(side * 7.07, 3.397, z - .045, 4.26, .105, 1.205, 0xb8b3a0, M.plaster)
    box(side * 7.07, 2.948, z - .045, 4.20, .056, 1.114, 0x66675e, M.moss)
    for (const face of [-1, 1]) {
      local(x, 0, z + face * .774, face > 0 ? 0 : PI, () => {
        box(0, 2.78, .035, .255, .42, .081, iron, M.iron)
        box(0, 2.78, .099, .17, .306, .092, 0xb6ac84, M.plain, FX.lamp, 1.25)
        for (const edge of [-1, 1]) {
          box(edge * .095, 2.777, .136, .022, .323, .027, iron, M.iron)
        }
        box(0, 3.002, .103, .28, .067, .22, 0x4b5042, M.iron)
        light(0, 2.53, .28, 1)
        for (let i = 0; i < 12; i++) {
          const stainHeight = .09 + random() * .26
          panel(-.55 + random() * 1.1, 4.17 - stainHeight * .47, .001 + i * .0001,
            .026 + random() * .057, stainHeight, M.moss, 0x88877a)
        }
      })
    }
  }
  block(0, 4.894, z, 11.58, .948, 1.63, 0xa9a697, M.crack)
  box(0, 4.446, z, 11.71, .109, 1.721, 0x817c6f, M.plaster)
  box(0, 5.4, z, 11.83, .157, 1.792, 0xaaa594, M.stone)
  box(0, 5.571, z, 4.18, .31, 1.55, 0x9d9a89, M.plaster)
  box(0, 5.754, z, 3.76, .072, 1.63, 0xb4ad99, M.stone)
  for (const face of [-1, 1]) {
    local(0, 0, z + face * .819, face > 0 ? 0 : PI, () => {
      box(0, 4.928, .026, 5.77, .719, .074, 0xb6b19d, M.plaster)
      panel(0, 4.92, .065, 4.421, 1.036, 'gate', 0xe8e2cd)
      panel(-4.045, 4.89, .009, 1.02, .285, 'years', 0xaca092)
      panel(4.045, 4.89, .009, 1.02, .285, 'years', 0xaca092)
      for (const x of [-2.99, 2.99]) {
        box(x, 4.91, .047, .12, .47, .065, 0xa7a28f, M.stone)
      }
      for (let i = 0; i < 26; i++) {
        const x = (random() - .5) * 11.09
        if (Math.abs(x) < 2.94) continue
        const h = .045 + random() * .27
        panel(x, 5.297 - h / 2, .002 + i * .0001, .022 + random() * .053,
          h, M.moss, 0x858372)
      }
    })
  }
  panel(0, 5.614, z + .782, .32, .32, 'star', 0xd2a58c)
  local(0, 0, z - .782, PI, () => panel(0, 5.614, 0, .32, .32, 'star', 0xd2a58c))

  for (const [a, b] of [[-39.8, -10], [14.15, 39.8]]) {
    const n = Math.ceil((b - a) / 4.2)
    for (let i = 0; i < n; i++) {
      const step = (b - a) / n
      railBay(a + i * step + .19, a + (i + 1) * step - .19)
    }
    for (let i = 0; i <= n; i++) {
      const sx = a + i * (b - a) / n
      block(sx, .986, 49.07, .43, 2.02, .62, concrete, i % 3 ? M.plaster : M.crack)
      box(sx, .435, 49.07, .464, .867, .643, 0x77786a, M.moss)
      box(sx, 2.021, 49.07, .56, .108, .72, 0x8c8979, M.stone)
    }
  }
  guardhouse()

  for (const x of [-7.55, 7.54]) {
    column(x, .143, 51.67, .10, .71, 0x6f6b54, M.iron, 10, .087)
    column(x, .62, 51.67, .092, .13, 0xc1a568, M.paint, 10, .089)
    solid(x, .48, 51.67, .19, .7, .19)
  }
  local(-12.4, 0, 49.45, 0, () => {
    for (const x of [-1.12, 1.12]) {
      box(x, 1.01, .056, .061, 2.036, .068, iron, M.iron)
    }
    box(0, 1.54, .11, 2.22, 1.37, .11, 0x486355, M.paint)
    box(0, 1.5, .176, 2.089, 1.14, .036, 0x776650, M.plaster)
    panel(.62, 1.47, .196, .745, .97, 'notice', 0xd7d0b5)
    panel(-.33, 1.47, .198, .69, .92, 'ad3', 0xb7b09c)
    sign(0, 2.12, .185, .82, .197, 'courtTitle')
    box(0, 2.26, .14, 2.42, .081, .40, 0x4e6357, M.iron)
    solid(0, 1.55, .14, 2.25, 1.43, .2)
  })
}

const coachCream = 0xd2c49f
const coachCyan = 0x65a69e
const coachDark = 0x243432
const coachRubber = 0x272825
const coachTrim = 0x999c91
const axles = [-2.78, 2.57]

function digits(label, x, y, z, height, color) {
  const patterns = ['abcdef', 'bc', 'abged', 'abgcd', 'fgbc', 'afgcd', 'afgecd', 'abc', 'abcdefg', 'abfgcd']
  const width = height * .55
  const weight = height * .094
  const strokes = [
    [0, .448, .81, 0], [.457, .234, 0, .406], [.457, -.234, 0, .406],
    [0, -.448, .81, 0], [-.457, -.234, 0, .406], [-.457, .234, 0, .406],
    [0, 0, .81, 0]
  ]
  for (let i = 0; i < label.length; i++) {
    const center = x + (i - (label.length - 1) / 2) * width * 1.39
    for (const letter of patterns[Number(label[i])]) {
      const [sx, sy, w, h] = strokes[letter.charCodeAt(0) - 97]
      panel(center + sx * width, y + sy * height, z, w ? w * width : weight,
        h ? h * height : weight, M.plain, color)
    }
  }
}

function busSide(sign, x, y, z, w, h, color, material = M.plain, fx = 0) {
  local(sign * x, y, z, sign * Q, () => panel(0, 0, 0, w, h, material, color, fx))
}

function sideStrip(side, x, z0, z1, low0, low1, high0, high1, color, material = M.plain, fx = FX.metal) {
  const a = [side * x, low0, z0]
  const b = [side * x, low1, z1]
  const c = [side * x, high1, z1]
  const d = [side * x, high0, z0]
  if (side > 0) quad(b, a, d, c, color, material, fx)
  else quad(a, b, c, d, color, material, fx)
}

function wheel(side, z, rear) {
  const y = .488
  const inside = rear ? .76 : .84
  const outside = 1.197
  rod([side * inside, y, z], [side * outside, y, z], .486, 0x262824, M.plain, 32, .484)
  rod([side * outside, y, z], [side * 1.218, y, z], .457, 0x34352f, M.plain, 32, .403)
  rod([side * 1.219, y, z], [side * 1.234, y, z], .27, 0x67695b, M.iron, 24)
  rod([side * 1.235, y, z], [side * 1.25, y, z], .223, 0x7a7c6d, M.paint, 24, .19, FX.metal)
  rod([side * 1.254, y, z], [side * 1.278, y, z], .107, 0x53574c, M.iron, 16, .092)
  for (let i = 0; i < 8; i++) {
    const t = i * TAU / 8
    const hubY = y + .143 * Math.sin(t)
    const hubZ = z + .143 * Math.cos(t)
    rod([side * 1.25, hubY, hubZ], [side * 1.266, hubY, hubZ], .015, 0x9e9a82, M.iron, 6)
    const slotY = y + .196 * Math.sin(t + .32)
    const slotZ = z + .196 * Math.cos(t + .32)
    rod([side * 1.246, slotY, slotZ], [side * 1.253, slotY, slotZ], .022, 0x333833, M.plain, 8)
  }
  for (let i = 0; i < 32; i++) {
    const t = (i + .5) * TAU / 32
    const outerY = y + .482 * Math.sin(t)
    const outerZ = z + .482 * Math.cos(t)
    const insetY = y + .471 * Math.sin(t + .032)
    const insetZ = z + .471 * Math.cos(t + .032)
    rod([side * (inside + .01), outerY, outerZ], [side * 1.204, insetY, insetZ],
      .009, 0x171b17, M.plain, 4, .009, 0, 0, false)
  }
  box(side * 1.025, .485, z - .58, .359, .439, .032, coachRubber)
}

function coachSides(random) {
  for (const side of [-1, 1]) {
    const sill = 1.627
    let start = -4.49
    for (const z of [...axles, 5.08]) {
      sideStrip(side, 1.218, start, z - .59, .407, .407, 1.32, 1.32, coachCyan)
      if (z > 5) break
      for (let i = 0; i < 12; i++) {
        const a = PI * (1 - i / 12)
        const b = PI * (1 - (i + 1) / 12)
        const z0 = z + .59 * Math.cos(a)
        const z1 = z + .59 * Math.cos(b)
        const y0 = .407 + .671 * Math.sin(a)
        const y1 = .407 + .671 * Math.sin(b)
        sideStrip(side, 1.218, z0, z1, y0, y1, 1.32, 1.32, coachCyan)
        sideStrip(side, 1.227, z0, z1, y0, y1, y0 + .029, y1 + .029, 0x454a3d)
      }
      start = z + .59
      wheel(side, z, z < 0)
    }
    sideStrip(side, 1.215, -4.49, 4.49, 1.319, 1.319, sill, sill, coachCream)
    box(side * 1.221, 1.326, 0, .046, .059, 8.99, 0xa6aa9a, M.plain, FX.metal)
    box(side * 1.234, 1.367, 0, .027, .019, 8.99, 0x345451, M.paint)
    box(side * 1.229, 1.606, 0, .036, .043, 8.99, 0x767769, M.plain, FX.metal)
    box(side * 1.221, 2.649, 0, .045, .063, 8.99, 0xa3a48e, M.plain, FX.metal)
    box(side * 1.222, 2.682, 0, .029, .022, 9.0, coachDark, M.paint)

    const windows = side < 0
      ? [[-4.43, -3.09], [-3.02, -1.957], [-.60, .655], [.725, 2.021], [2.093, 3.237]]
      : [[-4.43, -3.185], [-3.115, -1.849], [-1.779, -.513], [-.443, .852], [.922, 2.22], [2.29, 3.45], [3.52, 4.43]]
    const doors = side < 0 ? [[-1.887, -.67], [3.307, 4.43]] : []
    const openings = [...windows, ...doors].sort((a, b) => a[0] - b[0])
    let edge = -4.49
    for (const [a, b] of [...openings, [4.49, 4.58]]) {
      const w = a - edge
      box(side * 1.184, 2.132, edge + w / 2, .057, 1.05, w, coachCream, M.plain, FX.metal)
      edge = b
    }
    for (const [a, b] of windows) {
      const w = b - a
      const z = (a + b) / 2
      box(side * 1.199, 1.659, z, .053, .06, w + .004, coachRubber)
      box(side * 1.202, 2.611, z, .056, .057, w + .007, coachRubber)
      for (const j of [a + .019, b - .019]) {
        box(side * 1.205, 2.137, j, .061, .958, .040, coachRubber)
      }
      box(side * 1.208, 2.132, z, .034, .903, .034, coachTrim, M.plain, FX.metal)
      box(side * 1.207, 2.219, z + .12, .031, .027, .142, coachTrim)
      busSide(side, 1.196, 2.507, z, w - .08, .156, 0x677d73, M.paint)
      busSide(side, 1.197, 2.553, z, w - .081, .025, 0x94a699)
    }
    for (const [a, b] of doors) {
      const w = b - a
      const z = (a + b) / 2
      box(side * 1.239, 1.29, z, .049, 1.35, w + .014, coachRubber)
      box(side * 1.269, 1.01, z, .021, .753, w - .056, coachCyan, M.plain, FX.metal)
      box(side * 1.268, 1.595, z, .026, .39, w - .056, coachCream, M.plain, FX.metal)
      for (const e of [a + .015, z, b - .016]) {
        box(side * 1.245, 1.674, e, .071, 2.067, .034, coachRubber)
        box(side * 1.283, 2.172, e, .021, .965, .026, coachTrim)
      }
      box(side * 1.247, 2.615, z, .081, .079, w, coachRubber)
      box(side * 1.287, 1.277, z, .022, 1.303, .024, coachRubber)
      box(side * 1.281, 1.865, z, .021, .106, w - .055, coachCream, M.plain, FX.metal)
      box(side * 1.294, 1.929, z - .105, .026, .027, .14, coachTrim)
      for (const h of [.703, 1.29, 2.459]) {
        box(side * 1.287, h, b - .059, .026, .102, .055, coachDark)
      }
    }

    for (const z of [-4.17, 3.935]) {
      const color = z < 0 ? 0x9c4834 : 0xbaa05d
      box(side * 1.232, 1.49, z, .037, .077, .134, coachRubber)
      box(side * 1.257, 1.49, z, .017, .054, .109, color, M.plain, FX.metal)
    }
    for (const [z, w] of [[-4.03, .62], [-.03, 1.08], [1.22, .71]]) {
      if (side < 0 && z === -.03) continue
      busSide(side, 1.219, .938, z, w, .45, 0x46736e)
      busSide(side, 1.222, .94, z, w - .025, .421, coachCyan, M.paint)
      box(side * 1.238, 1.07, z + w * .278, .026, .024, .109, coachDark)
      for (const dz of [-.32, .32]) {
        box(side * 1.231, .739, z + w * dz, .025, .065, .041, 0x627d6d)
      }
    }
    for (let i = 0; i < 44; i++) {
      const z = -4.43 + random() * 8.86
      if (axles.some(a => Math.abs(a - z) < .7) || doors.some(([a, b]) => z > a - .05 && z < b + .05)) continue
      busSide(side, 1.222 + i * .00006, .47 + random() * .15, z, .021 + random() * .099,
        .013 + random() * .074, i % 3 ? 0x6c7e6a : 0x59726c, M.paint)
    }
  }
}

function coachRoof() {
  const roof = [[-1.222, 2.68], [-1.183, 2.82], [-1.068, 2.947], [-.815, 3.029],
    [0, 3.058], [.815, 3.029], [1.068, 2.947], [1.183, 2.82], [1.222, 2.68]]
  for (let i = 1; i < roof.length; i++) {
    const [a, ay] = roof[i - 1]
    const [b, by] = roof[i]
    quad([a, ay, 4.515], [b, by, 4.515], [b, by, -4.515], [a, ay, -4.515],
      coachCream, M.paint, FX.metal)
    for (const s of [-1, 1]) {
      const edge0 = [a * .908, 2.655 + (ay - 2.68) * .7, s * 4.706]
      const edge1 = [b * .908, 2.655 + (by - 2.68) * .7, s * 4.706]
      const back0 = [a, ay, s * 4.515]
      const back1 = [b, by, s * 4.515]
      const cap0 = [edge0[0], 2.64, edge0[2]]
      const cap1 = [edge1[0], 2.64, edge1[2]]
      if (s > 0) {
        quad(edge0, edge1, back1, back0, coachCream, M.paint, FX.metal)
        quad(cap0, cap1, edge1, edge0, coachCream, M.paint, FX.metal)
      } else {
        quad(edge1, edge0, back0, back1, coachCream, M.paint, FX.metal)
        quad(cap1, cap0, edge0, edge1, coachCream, M.paint, FX.metal)
      }
      if (i === 1 || i === roof.length - 1) {
        const [edge, back] = i === 1 ? [edge0, back0] : [edge1, back1]
        if (s * edge[0] < 0) quad(back, edge, [edge[0], 2.63, edge[2]], [back[0], 2.63, back[2]], coachCream, M.paint)
        else quad(edge, back, [back[0], 2.63, back[2]], [edge[0], 2.63, edge[2]], coachCream, M.paint)
      }
    }
  }
  for (const z of [-.59, 1.69]) {
    box(0, 3.047, z, .995, .052, .75, 0xa1a28c, M.iron)
    box(0, 3.093, z, .868, .058, .632, coachCream, M.paint)
    for (const x of [-.41, .41]) box(x, 3.12, z, .055, .015, .549, coachTrim, M.paint)
  }
  box(0, 2.681, 0, 2.32, .052, 9.02, 0x9c9981, M.paint)
}

function coachNose(front) {
  const z = front ? 4.709 : 4.706
  box(0, .528, z, 2.235, .22, .116, 0x4c5148, M.iron)
  box(0, .923, z - .047, 2.221, .595, .097, coachCyan, M.plain, FX.metal)
  box(0, 1.405, z - .041, 2.227, .37, .084, coachCream, M.plain, FX.metal)
  box(0, 1.237, z - .007, 2.238, .041, .045, coachTrim, M.plain, FX.metal)
  box(0, 1.599, z - .017, 2.229, .066, .057, coachRubber)
  box(0, 2.632, z - .024, 2.24, .087, .077, coachRubber)
  for (const x of [-1.065, 0, 1.065]) {
    box(x, 2.112, z - .024, x ? .098 : .044, 1.003, .096, coachRubber)
    box(x, 2.112, z + .028, x ? .051 : .025, .979, .019, coachTrim)
  }
  for (const x of [-.78, .78]) {
    const lens = front ? 0xcac6a6 : 0x844636
    rod([x, .989, z - .002], [x, .989, z + .056], .144, coachDark, M.paint, 22)
    rod([x, .989, z + .056], [x, .989, z + .078], .118, coachTrim, M.plain, 22, .112, FX.metal)
    rod([x, .989, z + .079], [x, .989, z + .089], .101, lens, M.plain, 20, .096, FX.metal)
    for (let j = -3; j <= 3; j++) {
      box(x + j * .023, .99, z + .089, .005, .15 - .016 * Math.abs(j), .003,
        front ? 0xa6ab94 : 0xaa5b46, M.plain, FX.metal)
    }
    box(x, .746, z + .012, .213, .071, .049, coachRubber)
    box(x, .746, z + .039, .177, .044, .017, 0xb38047, M.plain, FX.metal)
    box(x, .535, z + .09, .215, .127, .072, 0x383a33, M.paint)
    box(x * .67, 2.495, z - .058, .971, .21, .036, 0x586c63, M.paint)
  }
  if (front) {
    box(0, 2.462, z - .098, 1.15, .32, .108, coachDark, M.paint)
    box(-.391, 2.46, z - .036, .281, .248, .016, coachCream, M.paint)
    digits('16', -.391, 2.453, z - .026, .167, 0x914136)
    panel(.148, 2.461, z - .031, .732, .244, 'stop', 0xd2d0b7)
    box(0, .946, z + .012, 1.083, .36, .051, 0x4a5146, M.iron)
    for (let i = 0; i < 7; i++) {
      box(0, .801 + .045 * i, z + .041, 1.048, .021, .018, coachTrim, M.plain, FX.metal)
    }
    for (const x of [-.546, .546]) {
      rod([x - .213, 1.626, z + .039], [x + .13, 1.868, z + .067], .013, coachRubber, M.plain, 5)
      rod([x - .031, 1.752, z + .067], [x + .289, 1.957, z + .067], .016, coachRubber, M.plain, 6)
      rod([x - .213, 1.61, z + .013], [x - .213, 1.61, z + .051], .021, coachTrim, M.plain, 6)
    }
  } else {
    box(0, .956, z + .014, .92, .409, .051, 0x648e81, M.iron)
    for (let i = 0; i < 8; i++) {
      box(0, .822 + i * .035, z + .042, .746, .011, .012, coachDark)
    }
    box(.66, 2.452, z - .13, .338, .273, .12, coachCream, M.paint)
    digits('16', .66, 2.446, z - .067, .166, 0x934538)
  }
  box(0, .624, z + .099, .449, .143, .023, 0x29495d, M.paint)
  digits('9616', .029, .622, z + .112, .085, coachCream)
  box(-.154, .62, z + .114, .053, .029, .009, coachCream, M.paint)
}

function vinylSeat(x, z, w, driver = false) {
  box(x, 1.012, z, w * .78, .05, .25, iron, M.iron)
  rod([x, .905, z + .03], [x, 1.164, z + .03], .043, iron, M.iron, 7)
  const color = driver ? 0x4d493a : 0x6b4e3d
  box(x, 1.238, z, w, .144, .375, color, M.paint)
  box(x, 1.463, z - .151, w - .02, .422, .125, color, M.paint)
  box(x, 1.46, z - .223, w - .072, .338, .023, 0x555d4f, M.iron)
  rod([x - w / 2 + .065, 1.685, z - .15], [x + w / 2 - .065, 1.685, z - .15],
    .019, coachTrim, M.plain, 6)
}

function cityBus(random) {
  local(12.65, 0, 59.62, -Q, () => {
    solid(0, 1.52, 0, 2.469, 3.03, 9.53)
    box(0, .566, 0, 1.79, .34, 8.41, 0x454a40, M.iron)
    box(0, .849, 0, 2.268, .108, 9.086, 0x59594e, M.floor)
    for (const z of axles) rod([-1.035, .48, z], [1.035, .48, z], .087, 0x3b4036, M.iron, 8)
    for (const s of [-1, 1]) {
      box(s * 1.01, 1.095, 0, .258, .39, 8.94, 0x627163, M.paint)
      rod([s * .51, 2.424, -3.992], [s * .51, 2.424, 3.431], .024, coachTrim, M.plain, 8)
      for (const z of [-3.09, -1.52, .16, 2.78]) {
        rod([s * .51, 1.011, z], [s * .51, 2.65, z], .021, 0x8e8f71, M.plain, 7)
      }
      for (const z of [-3.15, -1.99, -.71, .52, 1.72, 2.77]) {
        if (s < 0 && z === -1.99) continue
        vinylSeat(s * .793, z, .666)
      }
      rod([s * 1.067, 2.448, 4.425], [s * 1.437, 2.486, 4.606], .023, coachRubber, M.plain, 7)
      rod([s * 1.437, 2.486, 4.606], [s * 1.491, 2.275, 4.62], .018, coachRubber, M.plain, 7)
      box(s * 1.477, 2.279, 4.623, .173, .281, .077, coachRubber)
      box(s * 1.477, 2.279, 4.579, .136, .224, .018, 0x7e918b, M.paint, FX.metal)
      for (const end of [-1, 1]) {
        for (const [y, h, color] of [[.418, .902, coachCyan], [1.321, .312, coachCream], [1.634, 1.012, coachCream]]) {
          const a = [s * 1.218, y, end * 4.49]
          const b = [s * 1.111, y, end * 4.71]
          const c = [b[0], y + h, b[2]]
          const d = [a[0], y + h, a[2]]
          if (s * end > 0) quad(b, a, d, c, color, M.paint, FX.metal)
          else quad(a, b, c, d, color, M.paint, FX.metal)
        }
      }
    }
    coachSides(random)
    coachRoof()
    coachNose(true)
    local(0, 0, 0, PI, () => coachNose(false))
    vinylSeat(.749, 3.587, .46, true)
    box(.398, 1.45, 4.234, 1.401, .248, .506, 0x39453e, M.paint)
    box(.724, 1.593, 4.164, .447, .126, .291, coachDark, M.paint)
    local(.746, 1.785, 3.904, 0, () => loop(0, 0, 0, .206, .021, 0x333630, false, 22))
    rod([.746, 1.78, 3.91], [.746, 1.475, 4.034], .024, iron, M.iron, 8)
    box(.746, 1.776, 3.891, .34, .03, .056, iron)
    rod([.35, .893, 3.11], [.33, 1.34, 3.19], .015, coachRubber, M.plain, 7)
    column(.33, 1.327, 3.19, .039, .046, coachRubber, M.plain, 8, .033)
    box(0, 1.201, -4.139, 2.03, .24, .61, 0x675a47, M.paint)
    box(0, 1.439, -4.377, 2.02, .477, .16, 0x675a47, M.paint)
    for (const z of [-2.073, .834, 3.164]) {
      box(0, 2.623, z, .196, .06, .62, green, M.iron)
      box(0, 2.584, z, .133, .028, .55, 0xbdb091, M.plain, FX.lamp, 1)
    }
    for (const side of [-1, 1]) {
      column(side * .953, .34, -4.433, .058, .109, 0x53574c, M.iron, 10)
    }
  })
}

function shelter() {
  local(12.93, .14, 55.17, 0, () => {
    for (const x of [-3.38, 3.38]) {
      for (const z of [-.47, 1.21]) {
        block(x, .053, z, .23, .119, .241, 0x8d9281, M.stone)
        block(x, 1.237, z, .081, 2.332, .082, green, M.paint)
        box(x, .218, z, .097, .253, .096, 0x53594a, M.iron)
        box(x, 1.99, z, .092, .017, .092, 0x88947e, M.iron)
      }
    }
    const z0 = -.85
    const z1 = 1.61
    const y0 = 2.41
    const y1 = 2.575
    const a = [-3.71, y1, z1]
    const b = [3.71, y1, z1]
    const c = [3.71, y0, z0]
    const d = [-3.71, y0, z0]
    quad(a, b, c, d, 0x66796a, M.roof, FX.metal)
    quad([d[0], y0 - .042, z0], [c[0], y0 - .042, z0],
      [b[0], y1 - .042, z1], [a[0], y1 - .042, z1], 0x83917e, M.iron)
    for (let i = 0; i < 46; i++) {
      const x = -3.68 + .163 * i
      rod([x, y0 + .012, z0], [x, y1 + .014, z1], .013, 0x657865, M.iron, 4)
    }
    box(0, y1 - .026, z1, 7.44, .135, .09, 0x4b6e60, M.paint)
    box(0, y0 - .029, z0, 7.45, .104, .098, 0x5b6f5f, M.iron)
    box(0, 2.327, -.016, 7.04, .082, .085, 0x515d50, M.iron)
    for (const x of [-3.38, 0, 3.38]) {
      rod([x, 2.342, -.82], [x, 2.457, 1.55], .043, green, M.iron, 4)
    }
    brace(-3.38)
    brace(3.38)
    function brace(x) {
      rod([x, 1.937, -.472], [x, 2.365, .177], .023, green, M.iron, 6)
      rod([x, 1.937, 1.214], [x, 2.446, .463], .023, green, M.iron, 6)
    }
    sign(-1.07, 2.577, 1.661, 1.72, .257, 'stop', 0xd8dcce)
    porchLight(1.38, 2.342, .79, 1.02, 1.37, 1)
    block(.61, 1.467, -.436, 4.71, 1.021, .104, 0x657a67, M.paint)
    box(.61, 1.463, -.366, 4.56, .913, .055, 0x746a54, M.paving)
    for (const [x, w, art] of [[-1.13, .564, 'notice'], [-.46, .505, 'ad0'], [.067, .418, 'ad4'],
      [.633, .553, 'ad2'], [1.241, .517, 'ad1'], [1.919, .607, 'bus'], [2.58, .506, 'ad3']]) {
      panel(x, 1.468, -.336, w, .796 - .047 * (x % 1), art, 0xb7b39b)
    }
    for (const x of [-1.72, 2.96]) {
      box(x, 1.461, -.317, .05, .951, .041, 0x49594c, M.paint)
    }

    for (const bx of [-1.59, .125, 1.88]) {
      box(bx, .215, .08, .074, .447, .408, 0x6f7563, M.iron)
      box(bx, .043, .05, .21, .085, .418, 0x858376, M.stone)
    }
    for (const z of [-.04, .101, .243]) {
      box(.166, .471, z, 4.48, .069, .122, 0x8c6d4a, M.plaster)
    }
    for (const y of [.639, .772]) {
      box(.166, y, -.192, 4.48, .105, .063, 0x8e6c46, M.plaster)
    }
    solid(.166, .258, .069, 4.48, .54, .53)
  })

  local(6.73, .14, 56.49, .125, () => {
    column(0, 0, 0, .122, .129, 0x86877b, M.stone, 10)
    column(0, .069, 0, .041, 2.69, 0x657487, M.paint, 9, .036)
    sign(0, 2.51, .079, .758, .251, 'stop')
    sign(.015, 1.94, .069, .536, .748, 'bus')
    local(0, 0, -.083, PI, () => sign(0, 2.51, .014, .758, .251, 'stop'))
    solid(0, 1.349, 0, .135, 2.698, .135)
  })

  local(17.47, .14, 55.91, -.13, () => {
    column(0, -.025, 0, .168, .487, 0x4b6254, M.iron, 12, .192)
    column(0, .453, 0, .205, .041, 0x686f5e, M.iron, 12)
    column(0, .494, 0, .159, .052, 0x3c473e, M.iron, 12, .087)
    panel(0, .307, .187, .117, .081, 'star', 0xa28d63)
    solid(0, .258, 0, .41, .517, .41)
  })
}

function bicycle(x, y, z, yaw, color) {
  local(x, y, z, yaw, () => {
    const rear = [-.56, .334, 0]
    const front = [.565, .334, 0]
    const crank = [-.034, .367, .008]
    const saddle = [-.253, .886, .013]
    const neck = [.379, .856, -.016]
    for (const [wx, wy, wz] of [rear, front]) {
      loop(wx, wy, wz, .308, .026, 0x292e2a, true, 27)
      loop(wx, wy, wz + .012, .287, .009, 0x827f69, true, 27)
      for (let i = 0; i < 14; i++) {
        const t = TAU * i / 14
        rod([wx, wy, wz + (i % 2 ? .034 : -.031)],
          [wx + .285 * Math.cos(t), wy + .285 * Math.sin(t), wz],
          .00425, 0x77796d, M.plain, 4, .004, 0, 0, false)
      }
      rod([wx, wy, wz - .041], [wx, wy, wz + .047], .027, iron, M.iron, 8)
      for (let i = 0; i < 11; i++) {
        const a = .224 + i * .245
        const b = a + .248
        rod([wx + .346 * Math.cos(a), wy + .346 * Math.sin(a), wz],
          [wx + .346 * Math.cos(b), wy + .346 * Math.sin(b), wz], .022, color, M.paint, 5)
      }
    }
    for (const [a, b, r] of [[rear, crank, .016], [rear, saddle, .017], [crank, saddle, .022],
      [crank, neck, .024], [saddle, neck, .019], [neck, front, .022]]) {
      rod(a, b, r, color, M.plain, 8, r, FX.metal)
    }
    for (const dz of [-.042, .043]) {
      rod([front[0], front[1], dz], [.381, .858, dz], .013, color, M.iron, 7)
    }
    local(saddle[0] - .025, saddle[1] + .079, saddle[2], -.019, () => {
      box(0, 0, 0, .23, .065, .144, 0x4a4135, M.paint)
      box(.114, -.008, 0, .048, .041, .053, 0x51463a, M.paint)
    })
    rod(saddle, [saddle[0], saddle[1] + .06, saddle[2]], .018, 0x8e8f76, M.plain, 7)
    rod(neck, [.322, 1.036, -.017], .016, 0x8e8f76, M.plain, 7)
    rod([.322, 1.036, -.167], [.322, 1.036, .167], .014, 0x8e8f76, M.plain, 7)
    for (const s of [-1, 1]) {
      rod([.322, 1.038, .123 * s], [.261, 1.05, .243 * s], .024, coachRubber, M.plain, 8)
    }
    wire([.26, 1.019, .118], [.558, .351, .052], .063, .0045, coachRubber, 7)
    loop(crank[0], crank[1], .078, .086, .012, iron, true, 14)
    rod(crank, [.066, .289, .092], .012, iron, M.iron, 6)
    box(.078, .283, .16, .101, .038, .082, coachRubber)
    box(-.625, .726, 0, .37, .034, .125, color, M.paint)
    rod([-.755, .723, -.044], [-.581, .352, -.044], .012, color, M.iron, 5)
    box(-.822, .683, 0, .052, .075, .071, 0xa04b39, M.paint)
    rod([-.153, .371, .043], [-.207, .02, .175], .012, iron, M.iron, 6)
    solid(0, .45, 0, 1.66, .9, .24)
  })
}

function stool(x, y, z, w, color) {
  box(x, y + .396, z, w, .072, w * .9, color, M.plaster)
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      rod([x + sx * w * .434, y, z + sz * w * .385],
        [x + sx * w * .346, y + .37, z + sz * w * .316], .019, color, M.plaster, 5)
    }
  }
}

function shopAwning(w, colors) {
  const n = Math.round(w / .35)
  for (let i = 0; i < n; i++) {
    const left = -w / 2 + w * i / n
    const right = -w / 2 + w * (i + 1) / n
    const top = 2.778 + .004 * (i % 2)
    const lip = 2.463 + .013 * (i % 3)
    const tint = colors[i % colors.length]
    quad([left, lip, 1.339], [right, lip, 1.339], [right, top, .15], [left, top, .15], tint, M.paint)
    quad([left, top - .012, .15], [right, top - .012, .15], [right, lip - .012, 1.339], [left, lip - .012, 1.339],
      tint, M.paint)
    quad([left, lip - .117, 1.348], [right, lip - .109, 1.348],
      [right, lip, 1.348], [left, lip, 1.348], tint, M.paint)
    rod([left, top + .005, .148], [left, lip + .006, 1.347], .013, tint, M.iron, 4)
  }
  box(0, 2.425, 1.313, w + .032, .035, .025, iron, M.iron)
  for (const x of [-w * .462, w * .462]) {
    rod([x, 2.238, .117], [x, 2.428, 1.322], .017, iron, M.iron, 6)
    box(x, 2.286, .101, .082, .123, .035, iron, M.iron)
  }
}

function shopBlind(x, y, z, w, h, color) {
  box(x, y, z, w, h, .046, color, M.shutter)
  for (let j = 0; j < Math.trunc(h / .073); j++) {
    box(x, y - h / 2 + .031 + j * .073, z + .029, w, .016, .018, color, M.iron)
  }
  box(x, y - h / 2, z + .036, w + .037, .046, .051, iron, M.iron)
  box(x, y + h / 2, z + .032, w + .138, .162, .109, color, M.iron)
  for (const s of [-1, 1]) {
    box(x + s * (w / 2 + .035), y, z + .052, .054, h + .018, .079, color, M.paint)
  }
}

function tv(x, y, z, w, turned = false) {
  local(x, y, z, turned ? -.11 : .056, () => {
    box(0, .315 * w, 0, w, .628 * w, .665 * w, 0x544939, M.paint)
    box(-.054 * w, .322 * w, .341 * w, .802 * w, .513 * w, .077 * w, 0x333b35, M.paint)
    const dz = .386 * w
    const screen = 0x677773
    quad([-.395 * w, .159 * w, dz], [.285 * w, .159 * w, dz],
      [.286 * w, .472 * w, dz], [-.395 * w, .472 * w, dz], screen, M.paint, FX.metal)
    panel(-.051 * w, .428 * w, dz + .003, .612 * w, .054 * w, M.plain, 0x788782, FX.metal)
    for (const h of [.245, .402]) {
      rod([.394 * w, h * w, .33 * w], [.394 * w, h * w, .381 * w], .052 * w, 0x777565, M.plain, 10)
    }
    for (const s of [-1, 1]) {
      rod([0, .618 * w, -.235 * w], [s * .327 * w, (1.237 - s * .091) * w, -.268 * w],
        .009, iron, M.plain, 6)
    }
  })
}

function videoRoom(w, d, display) {
  const wood = 0x765342
  const back = -d + .386
  const center = .12
  box(center, 1.292, back - .17, w - .85, 2.32, .12, 0x504738, M.plaster)
  const mediaColors = [0x656253, 0x837353, 0x974537, 0x5a665c, 0xaf9a78, 0x374b52, 0x55434a]
  for (let row = 0; row < 5; row++) {
    const y = .358 + row * .421
    box(center, y, back - .015, w - .85, .048, .376, wood, M.plaster)
    for (let i = 0; i < 61; i++) {
      const x = center - (w - 1.04) / 2 + (w - 1.04) * i / 62
      if (i % 13 === row || (i + row) % 29 === 13) continue
      const color = mediaColors[(i + row * 4 + Math.floor(i / 8)) % mediaColors.length]
      const z = back + .071 - .012 * (i % 4)
      box(x, y + .136, z, .097, .226 + .012 * (i % 4), .148, color, M.paint)
      panel(x, y + .173, z + .075, .053, .022 * (1 + i % 3), M.plain, 0x9c8b68)
    }
  }
  block(display, .533, -.557, 2.936, .693, .553, wood, M.plaster)
  box(display, .899, -.557, 3.054, .061, .655, 0x88745a, M.plaster)
  tv(display - .696, .93, -.58, .695)
  tv(display + .523, .93, -.638, .842, true)
  for (let i = 0; i < 6; i++) {
    const y = .937 + i * .048
    box(display + 1.005 + i * .021, y, -.292, .312, .042, .166, mediaColors[i], M.paint)
    panel(display + 1.005 + i * .021, y, -.208, .157, .015, M.plain, 0xbda988)
  }
  local(w / 2 - .187, 0, -1.336, -Q, () => {
    sign(0, 2.069, .021, .516, .777, 'ad4', 0xc1ac91)
    sign(-.659, 1.878, .025, .511, .767, 'ad3', 0xa8ad93)
    sign(.66, 1.969, .019, .541, .814, 'ad2', 0xaea58e)
  })
  block(-.873, .619, -2.791, 2.02, .876, .603, wood, M.plaster)
  box(-.873, 1.082, -2.788, 2.111, .057, .683, 0x927c5a, M.plaster)
  stool(-.529, .199, -3.321, .32, 0x756148)
  porchLight(-.019, 3.057, -2.772, 1.039, 1.17)
}

function studioCamera(x, y, z) {
  local(x, y, z, .047, () => {
    for (let i = 0; i < 3; i++) {
      const t = i * TAU / 3
      rod([.303 * Math.cos(t), .022, .303 * Math.sin(t)],
        [.068 * Math.cos(t), .943, .068 * Math.sin(t)], .019, 0x464941, M.iron, 7)
    }
    box(0, 1.019, 0, .247, .155, .159, 0x584c3d, M.iron)
    box(0, 1.103, -.012, .247, .036, .139, 0x9d9983, M.plain, FX.metal)
    rod([.032, 1.019, .075], [.032, 1.019, .177], .062, 0x272f2b, M.plain, 16, .055)
    rod([.032, 1.019, .178], [.032, 1.019, .189], .037, 0x455653, M.plain, 15, .035, FX.metal)
    box(-.076, 1.065, .085, .055, .036, .021, 0x697a70, M.plain, FX.metal)
    solid(0, .465, 0, .46, .93, .38)
  })
}

function photoRoom(w, d, display) {
  const back = -d + .257
  box(-.23, 1.65, back, 3.57, 2.863, .063, 0x79787e, M.plaster)
  for (const side of [-1, 1]) {
    for (let i = 0; i < 8; i++) {
      local(-.23 + side * (1.797 - .09 * i), 1.621, back + .092 + .016 * (i % 3),
        side * (.16 + .041 * (i % 2)), () => {
          box(0, 0, 0, .151, 2.696 - .019 * i, .101, 0x5e4243, M.plaster)
        })
    }
  }
  stool(-.064, .199, back + .496, .502, 0x654a3c)
  block(display, .51, -.57, 3.04, .632, .615, 0x7f6b55, M.plaster)
  box(display, .844, -.57, 3.126, .064, .684, 0xa39576, M.plaster)
  for (const [x, h, art, yaw] of [[display - 1.03, .462, 'ad3', .06],
    [display - .54, .624, 'curtain4', -.164], [display + .64, .445, 'curtain3', -.08],
    [display + 1.04, .62, 'ad2', .035]]) {
    local(x, .878 + h / 2, -.615, yaw, () => {
      box(0, 0, 0, h * .75, h, .075, 0x80553e, M.plaster)
      box(0, 0, .041, h * .68, h * .93, .012, ivory, M.plaster)
      panel(0, 0, .049, h * .543, h * .769, art, 0xaa9f8e)
    })
  }
  studioCamera(display + .115, .20, -1.728)
  local(-w / 2 + .189, 0, -2.09, Q, () => {
    sign(0, 1.97, .028, .52, .726, 'ad3', 0xc0b497)
    sign(.617, 1.97, .028, .52, .726, 'ad2', 0xc0b497)
    box(0, 1.306, 0, 2.28, .066, .352, 0x6e614c, M.plaster)
    for (let i = 0; i < 7; i++) {
      box(-.93 + i * .264, 1.4, .081, .185, .12, .21, i % 2 ? 0x9c8a69 : 0x5b6857, M.paint)
    }
  })
  porchLight(-.05, 3.038, -2.752, .929, 1.52)
}

function barberPole(x, y, z) {
  box(x, y + .37, z - .093, .167, .877, .114, 0x647266, M.paint)
  column(x, y - .011, z, .116, .751, 0xccc3a5, M.paint, 20)
  const bands = [[-.21, .105, 0x9d4e42], [-.013, .084, 0x467a82]]
  for (const [phase, width, color] of bands) {
    for (let turn = -1; turn < 5; turn++) {
      for (let i = 0; i < 26; i++) {
        const a = i * TAU / 26
        const b = (i + 1) * TAU / 26
        const h0 = phase + (turn + i / 26) * .31
        const h1 = phase + (turn + (i + 1) / 26) * .31
        if (h1 + width <= .006 || h0 >= .712) continue
        const lower = value => Math.max(.007, Math.min(.726, value))
        const upper = value => Math.max(.008, Math.min(.727, value + width))
        const p = (t, v) => [x + .1188 * Math.cos(t), y + v, z + .1188 * Math.sin(t)]
        quad(p(b, lower(h1)), p(a, lower(h0)), p(a, upper(h0)), p(b, upper(h1)), color, M.paint, FX.metal)
      }
    }
  }
  for (const dy of [-.079, .732]) {
    column(x, y + dy, z, .137, .081, 0x889383, M.plain, 19, .136, FX.metal)
  }
  column(x, y + .814, z, .087, .075, 0xb4b5a6, M.plain, 17, .022, FX.metal)
}

function barberChair(x, z) {
  local(x, .201, z, PI + .093, () => {
    column(0, .004, 0, .285, .068, 0x8d8a77, M.iron, 19, .271)
    column(0, .068, 0, .09, .391, 0xacaa91, M.plain, 14, .064, FX.metal)
    box(0, .477, 0, .545, .128, .455, 0x6f3e36, M.paint)
    box(0, .772, -.184, .498, .531, .137, 0x6f3e36, M.paint)
    box(0, 1.05, -.197, .244, .166, .127, 0x65574a, M.paint)
    for (const side of [-1, 1]) {
      rod([.288 * side, .446, .111], [.288 * side, .699, .135], .024, 0xacab99, M.plain, 8)
      box(.287 * side, .711, -.021, .098, .082, .426, 0x744d40, M.paint)
      rod([side * .204, .442, .169], [side * .205, .269, .459], .024, 0xa4a58e, M.plain, 8)
    }
    box(0, .266, .486, .486, .069, .208, 0x6e7669, M.iron)
    for (let i = -3; i <= 3; i++) {
      box(i * .058, .305, .486, .013, .013, .174, 0xa39f88, M.iron)
    }
    solid(0, .493, 0, .613, .99, .694)
  })
}

function barberRoom(w, d, display) {
  for (const x of [-1.03, 1.12, 3.22]) {
    const z = -d + .276
    const color = 0x778674
    box(x, 1.713, z, 1.532, 1.307, .068, color, M.paint)
    panel(x, 1.716, z + .036, 1.42, 1.181, M.paint, 0x929e92, FX.metal)
    panel(x - .28, 1.97, z + .038, .694, .569, M.plain, 0x9da89a, FX.metal)
    box(x, 1.036, z + .137, 1.614, .061, .425, 0x969583, M.tile)
    box(x, .587, z + .102, 1.57, .823, .232, color, M.paint)
    for (const dx of [-.494, -.249, .421]) {
      const bottle = dx < -.4 ? 0x73815f : dx < 0 ? 0x9f7752 : 0x759488
      column(x + dx, 1.066, z + .203, .036, .178, bottle, M.paint, 9, .028)
      column(x + dx, 1.244, z + .203, .018, .027, ivory, M.paint, 8)
      panel(x + dx, 1.15, z + .238, .04, .053, M.plain, ivory)
    }
    box(x - .39, 1.102, z + .139, .352, .064, .255, 0xa9a588, M.plaster)
    barberChair(x, -d + 1.737)
  }
  block(display, .425, -.962, 2.73, .512, .412, 0x647f6e, M.paint)
  box(display, .704, -.962, 2.76, .064, .455, 0x6f5845, M.plaster)
  box(display + .723, .805, -.925, .406, .139, .249, 0xb5ac92, M.plaster)
  box(display + .723, .9, -.941, .377, .058, .208, 0x9e9d87, M.plaster)
  tv(display - .772, .741, -.933, .512)
  porchLight(-.116, 2.966, -2.492, 1.653, 1.18)
}

function roofDetails(w, d, h, tint) {
  const top = h + .074
  box(0, h, -d / 2 + .024, w + .133, .139, d + .163, 0x938c7b, M.crack)
  box(0, top + .183, .021, w + .135, .358, .146, tint, M.plaster)
  box(0, top + .371, .035, w + .229, .081, .234, 0x96907e, M.stone)
  for (const x of [-w / 2 - .016, w / 2 + .016]) {
    box(x, top + .088, -d / 2, .119, .188, d + .064, tint, M.plaster)
  }
  box(0, top + .064, -d + .055, w + .128, .133, .157, 0x8c8a78, M.plaster)
  for (const [x, z, ventW] of [[-.29 * w, -d * .694, .644], [.298 * w, -d * .443, .456]]) {
    box(x, top + .205, z, ventW, .45, .535, 0x807b69, M.brick)
    box(x, top + .441, z, ventW + .127, .08, .666, 0x666b5f, M.roof)
  }
}

function storefront(config, random) {
  const { x, z, w, d, h, tint, base, art, awning, mode } = config
  const open = ['photo', 'video', 'barber'].includes(mode)
  const floorY = .199
  local(x, 0, z, PI, () => {
    if (open) {
      for (const edge of [-1, 1]) {
        block(edge * (w / 2 - .098), h / 2, -d / 2, .202, h, d, tint, M.plaster, FX.wall)
        box(edge * (w / 2 + .009), .534, -d / 2, .03, 1.03, d + .015, base, M.moss)
        box(edge * (w / 2 - .114), 1.402, -d / 2, .182, 2.428, d - .201, 0x838576, M.tile)
      }
      block(0, h / 2, -d + .092, w - .393, h, .182, tint, M.plaster)
      pavement(0, -d / 2, w - .384, d - .187, floorY, 0x8c8775)
    } else {
      block(0, h / 2, -d / 2, w, h, d, tint, M.plaster, FX.wall)
    }
    roofDetails(w, d, h, tint)

    const entrance = -.297 * w
    const eA = entrance - .527
    const eB = entrance + .527
    const winA = eB + .205
    const winB = w / 2 - .275
    const display = (winA + winB) / 2
    const paneW = winB - winA
    const lintelY = 2.347

    if (open) {
      const lintelH = h - lintelY + .008
      block(0, lintelY + lintelH / 2, -.072, w - .309, lintelH, .183, tint, M.plaster)
      for (const [l, r] of [[-w / 2, eA], [eB, winA], [winB, w / 2]]) {
        block((l + r) / 2, 1.174, -.034, r - l, 2.351, .201, tint, M.plaster, FX.wall)
        box((l + r) / 2, .439, .077, r - l, .873, .035, base, M.tile)
      }
      block(display, .432, -.055, paneW, .866, .189, base, M.tile)
      box(display, .868, .026, paneW + .117, .061, .289, 0x8b8979, M.stone)
      solid(display, 1.523, -.011, paneW, 1.38, .063)
      box(display, 1.936, .029, paneW + .003, .044, .078, base, M.paint)
      for (let i = 0; i <= 4; i++) {
        const sx = winA + paneW * i / 4
        box(sx, 1.61, .05, .042, 1.446, .083, base, M.paint)
        box(sx, 1.611, .098, .019, 1.433, .012, 0x8f9781, M.paint)
      }
      panel(display, 2.159, .083, paneW - .03, .373, M.paint, 0x737f70)
      panel(display, 2.227, .086, paneW - .046, .043, M.plain, 0x909889)
      for (const xx of [eA, eB]) {
        box(xx, 1.254, .086, .063, 2.113, .078, base, M.paint)
      }
      box(entrance, 2.269, .091, 1.083, .167, .084, base, M.paint)
      pavement(entrance, .103, 1.039, .417, .205, 0xa1977f)
      local(eA + .053, .212, .08, 1.14, () => {
        box(.238, .349, .013, .48, .712, .061, base, M.paint)
        for (const xx of [0, .479]) box(xx, 1.192, .011, .04, 1.008, .057, base, M.paint)
        box(.239, 1.685, .013, .49, .049, .058, base, M.paint)
        box(.453, .919, .046, .049, .163, .023, 0x9a9780, M.iron)
      })
    } else {
      box(0, .435, .012, w + .024, .866, .079, base, M.tile)
      shopBlind(-.168 * w, 1.307, .073, w * .557, 2.148, mode === 'tailor' ? 0x798174 : 0x7a8477)
      glazing(.313 * w, 1.55, .043, w * .227, 1.335, mode === 'cold' ? 'shelf' : 'curtain8',
        mode === 'cold' ? .22 : .08, 2)
      if (mode === 'cold') {
        sign(.307 * w, .711, .113, w * .232, .331, 'fridge')
        sign(-.47 * w, 1.635, .121, .42, 1.462, 'cold')
        sign(.468 * w, 1.655, .141, .43, 1.468, 'phone')
      } else if (mode === 'tailor') {
        sign(-.45 * w, 1.721, .128, .481, 1.64, 'tailor')
      } else {
        sign(.321 * w, .765, .117, w * .214, .424, 'post')
      }
    }

    const signWidth = mode === 'post' || mode === 'tailor' ? w * .416 : w * .628
    const signH = mode === 'tailor' ? .348 : mode === 'post' ? .432 : signWidth * .207
    const signY = Math.min(h - .421, 3.11)
    if (mode !== 'tailor') sign(0, signY, .151, signWidth, signH, art)
    else {
      box(0, signY, .14, signWidth, signH, .116, 0x6e7d6d, M.iron)
      panel(0, signY, .201, signWidth - .065, signH - .063, M.paint, 0x9b9e80)
      sign(.002, signY, .218, .326, .313, 'door', 0xcab499)
    }
    for (const side of [-1, 1]) {
      box(side * (signWidth / 2 - .093), signY, .177, .014, .034, .016, iron)
      box(side * (w / 2 - .511), 3.103, .018, .417, .212, .067, 0x6b6e5d, M.iron)
      for (let j = 0; j < 3; j++) {
        box(side * (w / 2 - .511), 3.051 + .039 * j, .056, .368, .01, .019, iron, M.iron)
      }
    }
    shopAwning(w * .872, awning)
    if (open || mode === 'cold') porchLight(-.054 + (open ? entrance * .65 : 0), 2.453, .489,
      mode === 'video' ? .963 : .669, open ? 1.37 : 1.09)

    const pipeX = w * .453
    rod([pipeX, h - .213, .144], [pipeX, .243, .144], .036, 0x706e60, M.iron, 8)
    rod([pipeX, .243, .144], [pipeX, .163, .331], .035, 0x6d6f62, M.iron, 8)
    for (let j = 0; j < 3; j++) {
      const yy = .552 + 1.16 * j
      box(pipeX, yy, .08, .122, .057, .11, 0x726e5c, M.iron)
    }
    for (let i = 0; i < 24; i++) {
      const stainX = (random() - .5) * w * .964
      const hh = .06 + random() * .29
      panel(stainX, h - .111 - hh / 2, .026 + i * .0001, .026 + random() * .067,
        hh, M.moss, 0x827e6b)
    }
    if (mode === 'photo') {
      photoRoom(w, d, display)
      sign(-.452 * w, 1.404, .173, .38, .556, 'ad3', 0xc1b49a)
      sign(.437 * w, 1.31, .169, .426, .641, 'ad2', 0xd1c5ae)
      clock(-.02, 2.239, -d + .331, .239)
      panel(-.02, 2.239, -d + .315, .49, .49, 'clock', 0xbdb79c)
    } else if (mode === 'video') {
      videoRoom(w, d, display)
      sign(-.444 * w, 1.464, .183, .461, .686, 'ad4', 0xbdb498)
      sign(.463 * w, 1.46, .174, .309, .471, 'ad3', 0xc2b598)
      block(.365 * w, .429, .472, .61, .519, .371, 0x615844, M.iron)
      tv(.365 * w, .692, .468, .545)
    } else if (mode === 'barber') {
      barberRoom(w, d, display)
      barberPole(eA - .193, 1.289, .249)
      stool(.412 * w, .16, .743, .342, 0x736244)
    } else if (mode === 'cold') {
      for (const [sx, sy, color] of [[.309 * w, .271, 0x9f5b42], [.337 * w, .473, 0x856345], [.152 * w, .271, 0x7b624b]]) {
        box(sx, sy, .544, .452, .211, .284, color, M.plaster)
        for (const zz of [.426, .675]) box(sx, sy + .05, zz, .432, .032, .021, color, M.paint)
      }
      sign(.312 * w, .268, .701, .359, .112, 'box', 0xbcb096)
      stool(-.327 * w, .16, .869, .348, 0x7e6d4e)
    } else if (mode === 'post') {
      const px = -.392 * w
      block(px, .94, .253, .521, .683, .329, 0x3e6350, M.paint)
      box(px, 1.3, .259, .57, .051, .38, 0x52735f, M.iron)
      box(px, 1.098, .427, .327, .052, .04, iron)
      panel(px, .939, .422, .256, .083, 'post', 0xc9c7a6)
      block(px, .383, .248, .076, .627, .086, 0x3f5949, M.iron)
    }
  })
}

const storefronts = [
  { mode: 'tailor', x: -33.3, z: 69.711, w: 7.593, d: 4.844, h: 3.642, tint: 0xa99e8b,
    base: 0x767a62, art: 'tailor', awning: [0x7f8776, 0x9a9c87, 0x7f8776] },
  { mode: 'cold', x: -22.51, z: 69.857, w: 10.92, d: 4.876, h: 3.801, tint: 0xb3aa8b,
    base: 0x77816c, art: 'shopSign', awning: [0x99714d, 0xa58766, 0x9b7157] },
  { mode: 'photo', x: -7.934, z: 69.721, w: 9.659, d: 5.112, h: 4.183, tint: 0xada896,
    base: 0x5e7773, art: 'clinic', awning: [0x54767c, 0x668184, 0x5d7b7e] },
  { mode: 'video', x: 6.991, z: 69.871, w: 9.47, d: 4.93, h: 4.427, tint: 0xb1a48e,
    base: 0x876e57, art: 'video', awning: [0x916457, 0x9c7362, 0xa19277, 0x92675c] },
  { mode: 'barber', x: 18.302, z: 69.966, w: 9.446, d: 4.82, h: 3.963, tint: 0xb7b3a1,
    base: 0x5b796b, art: 'barber', awning: [0x739084, 0xa8a68d, 0x719083, 0x89988a] },
  { mode: 'post', x: 29.94, z: 69.784, w: 9.334, d: 5.022, h: 3.717, tint: 0xa4a192,
    base: 0x6c7f6e, art: 'post', awning: [0x557569, 0x698376, 0x557569] }
]

export function station() {
  let seed = 61098
  const random = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
  street(random)
  estateGate(random)
  cityBus(random)
  shelter()
  for (const config of storefronts) storefront(config, random)
  bicycle(-18.17, .14, 55.837, -.106, 0x535d53)
  bicycle(15.364, .16, 67.986, .191, 0x5f6b5f)
  bicycle(18.032, .16, 67.876, -.09, 0x7d5145)
  wire([-13.91, 3.94, 69.61], [-3.596, 3.841, 69.56], .209, .012, iron)
  wire([2.626, 4.05, 69.75], [13.81, 3.587, 69.77], .317, .011, iron)
  wire([21.97, 3.792, 69.81], [29.51, 3.436, 69.65], .178, .012, iron)
}
