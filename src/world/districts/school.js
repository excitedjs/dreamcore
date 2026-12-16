import {
  FX, M, PI, Q, TAU, block, box, clock, column, flat, ground, light,
  local, loop, panel, quad, rand, rod, solid, tube, vary, wire,
} from '../geometry.js'

const wall = 0xd5c7a7
const cement = 0x9d9a8e
const plinth = 0x90756a
const frame = 0x526d67
const rail = 0x50685e
const iron = 0x474c46
const timber = 0x97744e
const deck = [.51, 3.87]
const roomWidth = 9.68
const left = -70.10
const right = -21.70
const front = -62.43
const back = -71.12
const corridor = -59.50
const roomZ = (front + back) / 2

function strip(a, b, y, width, color) {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1])
  const dx = (a[1] - b[1]) * width / (2 * length)
  const dz = (b[0] - a[0]) * width / (2 * length)
  quad([a[0] + dx, y, a[1] + dz], [b[0] + dx, y, b[1] + dz],
    [b[0] - dx, y, b[1] - dz], [a[0] - dx, y, a[1] - dz], color)
}

function annulus(x, y, z, radius, width, color, start = 0, end = TAU, segments = 48) {
  for (let i = 0; i < segments; i++) {
    const a = start + (end - start) * i / segments
    const b = start + (end - start) * (i + 1) / segments
    const point = (angle, r) => [x + Math.cos(angle) * r, y, z + Math.sin(angle) * r]
    quad(point(a, radius - width / 2), point(b, radius - width / 2),
      point(b, radius + width / 2), point(a, radius + width / 2), color)
  }
}

function sign(x, y, z, w, h, name, trim = 0x645849) {
  box(x, y, z, w + .055, h + .055, .036, trim, M.paint)
  panel(x, y, z + .02, w, h, name, 0xece5d3)
}

function fluorescent(x, y, z, evening = false) {
  box(x, y, z, 1.2, .044, .17, 0xa8a89a, M.paint)
  for (const offset of [-.047, .047]) {
    rod([x - .55, y - .043, z + offset], [x + .55, y - .043, z + offset],
      .015, 0xece8d6, M.plain, 6, .015, evening ? FX.lamp : 0, evening ? 1 : 0)
  }
  if (evening) light(x, y - .18, z + .03, evening === 2 ? 1.18 : 1, evening === 2 ? 1 : 0)
}

function downpipe(x, z, top) {
  tube([[x, .14, z + .22], [x, .14, z + .079], [x, .24, z], [x, top - .35, z],
    [x, top - .14, z - .115], [x, top, z - .115]], .044, 0x78786f, M.iron, 7)
  for (let y = 1.15; y < top - .3; y += 1.38) {
    box(x, y, z - .028, .135, .038, .14, 0x5b5850, M.iron)
  }
}

// Masonry segments and physical sash frames leave real openings onto the rooms.
function facade(z, width, door, tint) {
  const openings = door
    ? [[-4.23, -2.95, true], [-2.56, .22, false], [.71, 4.24, false]]
    : [[-4.32, -1.79, false], [-1.29, 1.29, false], [1.79, 4.32, false]]
  let previous = -width / 2
  function wallSection(a, b, low, high, color, material = M.plaster) {
    block((a + b) / 2, (low + high) / 2, z, b - a, high - low, .24, color, material)
  }
  function pier(a, b) {
    wallSection(a, b, .012, .91, plinth, M.redbrick)
    wallSection(a, b, .91, 2.42, tint)
    local((a + b) / 2, .457, z + (door ? -.122 : .122), door ? PI : 0, () => {
      panel(0, 0, 0, b - a, .874, M.plaster, 0x9aa98f)
    })
  }
  const inward = door ? -1 : 1
  for (const [a, b, isDoor] of openings) {
    pier(previous, a)
    const x = (a + b) / 2
    const w = b - a
    if (isDoor) {
      for (const end of [a + .023, b - .023]) {
        box(end, 1.15, z, .048, 2.29, .26, frame, M.paint)
      }
      box(x, 2.31, z, w, .085, .27, frame, M.paint)
      box(x, 2.39, z, w, .068, .155, 0x707e71, M.paint)
      local(a + .065, 0, z - .09, 1.38, () => {
        block(.544, 1.096, 0, 1.09, 2.15, .057, 0x696e56, M.paint)
        for (const y of [.41, 1.43]) {
          const h = y > 1 ? .87 : .56
          for (const side of [-1, 1]) {
            box(.544, y, side * .036, .84, h, .023, 0x7a7f66, M.paint)
          }
        }
        box(1.015, 1.015, .044, .106, .052, .047, 0xa59b72, M.iron)
        box(1.015, 1.015, -.044, .106, .052, .047, 0xa59b72, M.iron)
      })
    } else {
      wallSection(a, b, .012, .91, plinth, M.redbrick)
      local(x, .457, z + inward * .122, door ? PI : 0, () => {
        panel(0, 0, 0, w, .874, M.plaster, 0x9aa98f)
      })
      box(x, .925, z, w + .08, .058, .39, 0xa5a293, M.stone)
      box(x, 2.393, z, w, .051, .142, frame, M.paint)
      box(x, .986, z, w, .05, .14, frame, M.paint)
      box(x, 1.994, z, w, .04, .112, frame, M.paint)
      for (let i = 0; i <= 4; i++) {
        box(a + w * i / 4, 1.689, z, .037, 1.385, .143, frame, M.paint)
      }
      if (rand() < .36) {
        const side = rand() < .5 ? -1 : 1
        const curtainX = x + side * (w / 2 - .17)
        box(curtainX, 1.543, z + inward * .103, .258, 1.01, .036, 0x739c93, M.paint)
        for (const fold of [-.082, .018, .091]) {
          box(curtainX + fold, 1.54, z + inward * .123, .025, .98, .016, 0x5b817b)
        }
      }
      solid(x, 1.679, z, w, 1.478, .16)
    }
    previous = b
  }
  pier(previous, width / 2)
  wallSection(-width / 2, width / 2, 2.42, 3.12, tint)
}

function facultyDesk(x, z) {
  box(x, .793, z, .61, .064, 1.29, timber, M.grain)
  block(x, .404, z, .55, .723, 1.22, 0x886643, M.grain)
  for (const offset of [-.384, .08, .408]) {
    box(x + .286, .644, z + offset, .028, .163, .265, 0xa2825b, M.grain)
    box(x + .314, .644, z + offset, .034, .022, .07, iron, M.iron)
  }
  box(x - .044, .837, z - .32, .25, .025, .31, 0x4e7166, M.paint)
  box(x - .044, .853, z - .32, .238, .009, .293, 0xd5c9a6)
  box(x + .06, .867, z - .31, .17, .014, .35, 0x615c50, M.paint)
  box(x + .025, .838, z + .43, .143, .029, .12, 0xad8768, M.paint)
}

function schoolDesk(x, z, detail) {
  const top = vary(0xa38357, rand(.84, 1.13))
  box(x, .737, z, .46, .043, 1.13, top, M.grain)
  box(x - .189, .607, z, .045, .21, 1.07, 0x856d4d, M.grain)
  box(x, .55, z, .386, .038, 1.058, 0x907653, M.grain)
  for (const side of [-1, 1]) {
    for (const offset of [-.17, .17]) {
      const legX = x + offset
      const legZ = z + side * .487
      rod([legX, .012, legZ], [legX, .553, legZ], .027, 0x716f5d,
        M.iron, 4, .027, 0, 0, false)
    }
    if (detail) box(x, .19, z + side * .489, .372, .033, .037, 0x777865, M.iron)
  }
  solid(x, .385, z, .46, .75, 1.13)
  const seatX = x + rand(.35, .48)
  const seatZ = z + rand(-.035, .035)
  box(seatX, .425, seatZ, .246, .036, 1.016, vary(0x927954), M.grain)
  for (const side of [-1, 1]) {
    box(seatX, .209, seatZ + side * .428, .194, .402, .063, 0x827257, M.grain)
  }
  box(seatX, .165, seatZ, .043, .065, .839, 0x76684f, M.grain)
  solid(seatX, .215, seatZ, .246, .434, 1.016)
  if (detail && rand() < .29) {
    local(x + rand(-.08, .055), .766, z + rand(-.33, .31), rand(-.28, .28), () => {
      box(0, 0, 0, .195, .012, .151, 0xc6bc9c)
      flat(0, .007, 0, .2, .155, rand() < .65 ? 0xd4c8a4 : 0x6f8b83, M.plain)
      for (let i = -2; i <= 2; i++) flat(.007, .008, i * .017, .142, .0018, 0x8f8c76)
    })
  }
}

function classroom(i, story) {
  const x = left + (i + .5) * roomWidth
  const inside = .012
  const tint = vary(wall, rand(.92, 1.04))
  local(x, deck[story], roomZ, 0, () => {
    facade(front - roomZ, roomWidth, true, tint)
    facade(back - roomZ, roomWidth, false, tint)
    const partitionDepth = front - back - .24
    const partitionX = -roomWidth / 2
    block(partitionX, 1.568, 0, .21, 3.112, partitionDepth, tint, M.plaster)
    if (i === 4) block(-partitionX, 1.568, 0, .21, 3.112, partitionDepth, tint, M.plaster)
    for (const side of [-1, 1]) {
      local(side * (roomWidth / 2 - .108), .463, 0, -side * Q, () => {
        panel(0, 0, 0, partitionDepth, .89, M.plaster, 0x9ca98e)
      })
    }
    flat(0, inside, -.004, roomWidth - .216, partitionDepth, 0xa4a091, M.floor)
    ground(0, inside, 0, roomWidth - .216, partitionDepth)
    for (const seam of [-2.11, 0, 2.12]) {
      flat(seam, .013, 0, .012, partitionDepth - .015, 0x77766b, M.stone)
    }
    sign(-3.59, 2.614, front - roomZ + .131, .91, .189, `class${(i + 2 * story) % 4}`)

    local(-roomWidth / 2 + .13, 0, 0, Q, () => {
      sign(0, 1.74, 0, 3.64, 1.30, 'chalk', 0x725c42)
      sign(0, 2.966, 0, 2.365, .259, 'motto', 0x8c6b4b)
      box(0, 1.057, .062, 3.73, .055, .14, 0x977c51, M.wood)
      box(-.43, 1.105, .065, .16, .03, .07, 0xa38a67, M.paint)
      for (const offset of [.22, .29, .46]) box(offset, 1.093, .067, .036, .009, .013, 0xdad9bc)
      rod([0, 2.566, -.015], [0, 2.566, .044], .19, 0x625c4d, M.paint, 24)
      panel(0, 2.566, .046, .368, .368, 'clock', 0xf4eddb)
      clock(0, 2.566, .051, .158)
      sign(-2.78, 1.81, -.003, .525, .397, 'notice')
    })
    box(-3.953, .063, 0, 1.23, .105, 4.65, 0xa29b8b, M.floor)
    ground(-3.953, .1155, 0, 1.23, 4.65)
    // The platform supports the desk and preserves a clear route from the door.
    local(-3.617, .1155, -.79, 0, () => facultyDesk(0, 0))
    for (const row of [-1.92, -.76, .40, 1.56, 2.72]) {
      for (const aisle of [-2.77, -.94, .94, 2.77]) {
        schoolDesk(row + rand(-.035, .035), aisle + rand(-.043, .043), i < 3 || story === 0)
      }
    }

    local(roomWidth / 2 - .132, 0, 0, -Q, () => {
      box(0, 1.755, 0, 2.24, .87, .033, 0x806c4f, M.paint)
      panel(0, 1.755, .018, 2.13, .759, M.paint, 0x52776c)
      panel(-.71, 1.77, .019, .359, .271, 'notice', 0xe7e1cd)
      panel(.61, 1.75, .019, .399, .598, i % 2 ? 'ad4' : 'ad3', 0xd6cdb7)
      for (let k = 0; k < 3; k++) {
        panel(-.26 + k * .218, 1.84 - rand(0, .15), .020 + k * .001, .17, .236,
          M.paint, vary(0xc8c6a7))
      }
    })
    for (const lampZ of [-1.57, 1.57]) {
      for (const lampX of [-2.05, 1.98]) {
        box(lampX, 3.115, lampZ, .021, .282, .025, 0x88877c, M.iron)
        fluorescent(lampX, 2.972, lampZ, i === 2 && story === 0 && lampX < 0 ? 2 : i === 1 && story === 0 && lampZ > 0 && lampX < 0)
      }
    }
    rod([0, 3.27, 0], [0, 2.914, 0], .024, 0xaba997, M.iron, 6)
    column(0, 2.874, 0, .119, .09, 0xa7a490, M.paint, 10)
    for (let blade = 0; blade < 3; blade++) {
      local(0, 2.926, 0, .36 + blade * TAU / 3, () => {
        box(.223, 0, 0, .275, .027, .049, 0x838474, M.iron)
        box(.445, -.009, .015, .434, .021, .123, 0xa7a58e, M.paint)
      })
    }
  })
}

// The rail accommodates a straight balcony or an inclined stair flight.
function guard(x, y, z, length, angle, slope = 0) {
  local(x, y, z, angle, () => {
    const postCount = Math.ceil(length / 1.59)
    const postGap = length / postCount
    const rise = t => t / length * slope
    rod([0, 1.02, 0], [length, 1.02 + slope, 0], .034, rail, M.iron, 6, .034, 0, 0, false)
    rod([0, .146, 0], [length, .146 + slope, 0], .022, rail, M.iron, 5, .022, 0, 0, false)
    for (let i = 0; i <= postCount; i++) {
      const t = i * postGap
      box(t, rise(t) + .508, 0, .054, 1.016, .063, rail, M.iron)
      if (i === postCount) continue
      const gap = postGap / 7
      for (let j = 1; j <= 6; j++) {
        const t0 = t + gap * j
        box(t0, rise(t0) + .569, 0, .019, .854, .025, rail, M.iron)
      }
    }
    const collisions = Math.ceil(length / (slope === 0 ? length : .289))
    for (let i = 0; i < collisions; i++) {
      const w = length / collisions
      const t = w * (i + .5)
      solid(t, rise(t) + .515, 0, w, 1.05, .083)
    }
  })
}

function stairFlight(x, z, y, width, steps, run, stepHeight, direction) {
  const underside = .19
  for (let i = 0; i < steps; i++) {
    const nearZ = z + direction * i * run
    const farZ = nearZ + direction * run
    const top = y + (i + 1) * stepHeight
    const midZ = (nearZ + farZ) / 2
    box(x, top - (stepHeight + underside) / 2, midZ, width,
      stepHeight + underside, run, 0xa7a398, M.floor)
    flat(x, top + .001, nearZ + direction * .032, width - .089, .037, 0x717368, M.stone)
    ground(x, top, midZ, width, run + .001)
  }
}

function building() {
  const width = right - left
  const x = (left + right) / 2
  const deckDepth = corridor - back + .15
  const centerZ = corridor - deckDepth / 2
  for (let story = 0; story < deck.length; story++) {
    const y = deck[story]
    const thickness = story ? .246 : .51
    box(x, y - thickness / 2, centerZ, width, thickness, deckDepth, cement, M.floor)
    ground(x, y, centerZ, width, deckDepth)
    box(x, y - .143, corridor + .045, width, .198, .108, 0x977664, M.redbrick)
    box(x, y - .038, corridor + .072, width + .13, .075, .173, 0xa7a295, M.stone)
    for (let i = 0; i < 5; i++) classroom(i, story)
    for (let i = 0; i < 11; i++) {
      const pierX = left + i * width / 10
      const h = story ? 3.29 : 3.11
      block(pierX, y + h / 2, corridor - .38, .365, h, .435, vary(wall), M.plaster)
      box(pierX, y + .41, corridor - .38, .389, .818, .456, plinth, M.redbrick)
      box(pierX, y + .844, corridor - .38, .409, .055, .482, cement, M.stone)
      box(pierX, y + h - .14, corridor - .38, .43, .269, .503, 0xaaa293, M.plaster)
      if (story && i < 10) guard(pierX + .198, y, corridor - .38, width / 10 - .396, 0)
    }
    for (let i = 0; i < 5; i++) {
      const fixtureY = story ? 3.231 : 3.04
      const fixtureX = left + (i + .5) * roomWidth
      box(fixtureX, y + fixtureY + .047, corridor - 1.49, .082, .096, .103, 0x868779, M.iron)
      fluorescent(fixtureX, y + fixtureY, corridor - 1.49, i % 2 === 0)
    }
  }
  guard(left, deck[1], front + .11, corridor - front - .52, -Q)
  // Ground-floor entries continue into the breezeway at three points.
  for (const location of [-63.15, -43.48, -27.60]) {
    stairFlight(location, corridor + 1.02, 0, 3.23, 3, .34, .17, -1)
  }
  for (const [a, b] of [[left + .18, -64.82], [-61.48, -45.15], [-41.81, -29.27], [-25.93, right - .18]]) {
    for (let p = a + .25; p < b; p += 2.05) {
      box(p, .335, corridor + .13, .09, .669, .095, 0x888a77, M.iron)
    }
    box((a + b) / 2, .616, corridor + .134, b - a, .078, .092, 0x777b6a, M.iron)
    solid((a + b) / 2, .45, corridor + .13, b - a, .87, .11)
  }

  const roofY = 7.303
  for (const z of [front, back]) box(x, 7.075, z, width, .178, .24, wall, M.plaster)
  for (let i = 0; i <= 5; i++) {
    box(left + i * roomWidth, 7.075, roomZ, .21, .178, front - back - .24, wall, M.plaster)
  }
  box(x, roofY, centerZ - .012, width + .73, .286, deckDepth + .75, 0xb7afa0, M.floor)
  box(x, roofY - .091, corridor + .393, width + .78, .119, .095, 0xa18975, M.redbrick)
  box(x, roofY + .344, corridor + .267, width + .70, .413, .205, 0xb4a797, M.plaster)
  box(x, roofY + .577, corridor + .267, width + .76, .062, .258, 0x867f73, M.stone)
  box(x, roofY + .334, back - .423, width + .68, .396, .187, 0xada394, M.plaster)
  for (const end of [left - .263, right + .268]) {
    box(end, roofY + .333, centerZ - .006, .178, .39, deckDepth + .61, 0xaaa092, M.plaster)
  }
  for (const ventX of [left + 2.25, x + 4.4, right - 3.28]) {
    box(ventX, 7.78, back + 2.45, .67, .68, .85, 0x9a8172, M.redbrick)
    box(ventX, 8.143, back + 2.45, .88, .083, 1.07, cement, M.stone)
    panel(ventX, 7.896, back + 2.881, .373, .126, M.iron, 0x5f5b52)
  }
  const signZ = corridor + .469
  for (const offset of [-2.61, 2.61]) {
    box(x + offset, 7.575, corridor + .365, .101, .667, .175, 0x777263, M.iron)
    box(x + offset, 7.867, corridor + .43, .139, .074, .079, 0x777263, M.iron)
  }
  sign(x, 7.68, signZ, 6.65, 1.065, 'school', 0x635e51)
  sign(x, 3.692, corridor + .17, 8.14, .864, 'motto', 0x76624e)
  for (const p of [left + .62, x, right - .62]) downpipe(p, front + .198, 7.10)
  for (const p of [left + 1.37, -51.8, -35.65, right - .75]) {
    local(p, 0, back - .197, PI, () => downpipe(0, 0, 7.13))
  }

  const south = -61.28
  const north = -64.17
  const landingX = -18.55
  const landingDepth = corridor - south
  for (const y of deck) {
    box(landingX, y - .124, (south + corridor) / 2, 6.30, .248, landingDepth, cement, M.floor)
    ground(landingX, y, (south + corridor) / 2, 6.30, landingDepth + .001)
  }
  const middleY = 2.19
  box(landingX, middleY - .132, north - .91, 6.30, .264, 1.82, cement, M.floor)
  ground(landingX, middleY, north - .91, 6.30, 1.821)
  stairFlight(-20.06, south, deck[0], 2.72, 10, .289, .168, -1)
  stairFlight(-17.04, north, middleY, 2.72, 10, .289, .168, 1)
  for (const edge of [-21.405, -18.704]) guard(edge, deck[0] + .085, south, 2.89, Q, 1.68)
  for (const edge of [-18.396, -15.689]) guard(edge, middleY + .085, north, 2.89, -Q, 1.68)
  guard(-21.58, deck[1], corridor + .027, 5.95, 0)
  guard(-15.53, deck[1], south, landingDepth - .18, -Q)
  guard(-15.53, middleY, north - 1.72, 1.72, -Q)
  guard(-21.53, middleY, north - 1.72, 5.91, 0)
  guard(-21.46, deck[1], south + .042, 3.03, 0)
  guard(-18.41, deck[0], south - .034, 2.84, 0)
  for (const z of [corridor - .2, north - 1.65]) {
    block(-15.58, 3.615, z, .337, 7.23, .363, wall, M.plaster)
    box(-15.58, .48, z, .357, .96, .389, plinth, M.redbrick)
  }
  box(landingX + .06, roofY, -62.823, 6.42, .245, 7.074, 0xafaa9d, M.floor)
  box(landingX + .065, roofY + .266, corridor + .042, 6.426, .31, .136, 0xa49b8d, M.plaster)
  fluorescent(-18.54, 7.074, -60.446, true)
  light(-18.8, 4.1, -63.1, 1)
  light(-18.9, 3.41, -60.6, 1)
}

function fence(x, z, length, angle) {
  local(x, 0, z, angle, () => {
    const sections = Math.ceil(length / 2.72)
    const w = length / sections
    box(length / 2, .147, 0, length, .269, .266, 0x8c8476, M.redbrick)
    box(length / 2, .298, 0, length, .046, .31, 0x989184, M.stone)
    for (const y of [.399, 1.47, 2.73]) {
      box(length / 2, y, 0, length, .041, .054, rail, M.iron)
    }
    for (let i = 0; i <= sections; i++) {
      const p = w * i
      box(p, 1.527, 0, .075, 2.443, .075, vary(rail), M.iron)
      box(p, 2.756, 0, .091, .039, .091, 0x73786c, M.iron)
      if (i === sections) continue
      const middle = p + w / 2
      panel(middle, 1.56, .019, w, 2.334, 'net', 0xa4afa0)
      local(middle, 1.56, -.019, PI, () => panel(0, 0, 0, w, 2.334, 'net', 0xa4afa0))
    }
    solid(length / 2, 1.375, 0, length, 2.75, .235)
  })
}

function hoop(x, z, yaw, damaged) {
  local(x, 0, z, yaw, () => {
    block(0, .115, .028, .82, .217, .73, 0x989487, M.stone)
    tube([[0, .17, 0], [0, 2.81, 0], [0, 3.382, .52], [0, 3.489, 2.18]],
      .082, 0x627976, M.iron, 9)
    rod([0, 1.46, 0], [0, 3.434, 1.66], .034, 0x546760, M.iron, 7)
    solid(0, 1.53, 0, .172, 2.84, .172)
    for (const edge of [-.63, .63]) {
      rod([0, 3.482, 1.646], [edge, 3.468, 2.19], .027, 0x505a52, M.iron, 6)
    }
    box(0, 3.465, 2.215, 1.8, 1.045, .052, damaged ? 0xb2b39d : 0xc3c0a8, M.paint)
    const board = 2.244
    for (const p of [-.877, .877]) panel(p, 3.465, board, .029, 1.007, M.paint, 0x8c5d48)
    for (const p of [2.965, 3.966]) panel(0, p, board + .001, 1.772, .028, M.paint, 0x8c5d48)
    for (const p of [-.283, .283]) panel(p, 3.279, board, .028, .473, M.paint, 0x936653)
    for (const p of [3.051, 3.508]) panel(0, p, board + .001, .57, .026, M.paint, 0x936653)
    for (let i = 0; i < 12; i++) {
      const p = rand(-.8, .8)
      const h = rand(.043, .208)
      panel(p, 3.982 - h / 2, board + .0015, rand(.009, .044), h, M.paint, vary(0xaaa58f))
    }
    const rim = 2.561
    box(0, 3.036, 2.303, .254, .043, .159, 0x9e5136, M.iron)
    loop(0, 3.052, rim, .228, .014, 0xba6848, false, 28)
    const knots = 10
    const netPoint = (row, knot) => {
      const angle = (knot + row * .5) * TAU / knots
      const radius = [.217, .181, .142, .122][row]
      return [Math.cos(angle) * radius, 3.038 - .13 * row - (row ? Math.sin(angle) * .015 : 0),
        rim + Math.sin(angle) * radius]
    }
    for (let row = 0; row < 3; row++) {
      for (let knot = 0; knot < knots; knot++) {
        const p = netPoint(row, knot)
        if (damaged && row === 2 && (knot === 1 || knot === 2)) continue
        for (const next of [knot - 1, knot]) {
          rod(p, netPoint(row + 1, next), .0065, damaged ? 0xb5ad95 : 0xd7d0b7,
            M.plain, 4, .0065, 0, 0, false)
        }
      }
    }
  })
}

const courtX = -45.15
const courtZ = -31.25

function waterMark(x, z, y, radius, depth, color) {
  const points = []
  for (let k = 0; k < 8; k++) {
    const angle = k * TAU / 8
    const pinch = rand(.74, 1.19)
    points.push([x + Math.cos(angle) * radius * pinch, y, z + Math.sin(angle) * depth * pinch])
  }
  for (let k = 0; k < points.length; k += 2) {
    const p = points[k]
    const q = points[(k + 1) % points.length]
    const r = points[(k + 2) % points.length]
    quad([x, y, z], r, q, p, color, M.floor, FX.wet)
  }
}

function basketballCourt() {
  const paint = 0xc8c6af
  const red = 0x9b6457
  const green = 0x668476
  const leftLine = courtX - 14
  const rightLine = courtX + 14
  const near = courtZ + 7.5
  const far = courtZ - 7.5
  const courtY = .026
  const lineY = .034
  flat(courtX, .015, -31.55, 33, 20.5, 0x8c8b82, M.floor, FX.wet)
  flat(courtX, courtY, courtZ, 28.016, 15.016, green, M.asphalt, FX.wet)
  for (const x of [courtX - 15.07, courtX + 15.07]) {
    flat(x, courtY, courtZ, 2.124, 15.016, red, M.asphalt, FX.wet)
  }
  for (const z of [courtZ - 8.58, courtZ + 8.58]) {
    flat(courtX, courtY, z, 32.264, 2.144, red, M.asphalt, FX.wet)
  }
  for (const side of [-1, 1]) {
    const baseline = courtX + side * 14
    const stripe = baseline - side * 5.80
    const key = [
      [baseline, courtY + .003, courtZ + 3], [stripe, courtY + .003, courtZ + 1.8],
      [stripe, courtY + .003, courtZ - 1.8], [baseline, courtY + .003, courtZ - 3],
    ]
    if (side > 0) key.reverse()
    quad(...key, red, M.asphalt, FX.wet)
    for (const edge of [-1, 1]) {
      strip([baseline, courtZ + edge * 3], [stripe, courtZ + edge * 1.8], lineY, .052, paint)
      strip([baseline, courtZ + edge * 6.25], [baseline - side * 1.54, courtZ + edge * 6.25],
        lineY, .051, paint)
      for (const position of [1.72, 2.71, 3.66, 4.61]) {
        const z = courtZ + edge * (3 - 1.2 * position / 5.8)
        strip([baseline - side * position, z], [baseline - side * position, z + edge * .12],
          lineY, .053, paint)
      }
    }
    const start = side < 0 ? -Q : Q
    annulus(baseline - side * 1.54, lineY, courtZ, 6.25, .052, paint, start, start + PI, 56)
    annulus(stripe, lineY, courtZ, 1.8, .052, paint, start, start + PI, 28)
    for (let segment = 0; segment < 8; segment++) {
      const a = start + PI + segment * PI / 8
      annulus(stripe, lineY, courtZ, 1.8, .051, 0xb8b6a3, a + .072, a + PI / 8 - .067, 4)
    }
    strip([stripe, courtZ - 1.8], [stripe, courtZ + 1.8], lineY, .057, paint)
  }
  for (const z of [far, near]) strip([leftLine, z], [rightLine, z], lineY + .0002, .064, paint)
  for (const x of [leftLine, courtX, rightLine]) strip([x, far], [x, near], lineY + .0004, .058, paint)
  annulus(courtX, lineY + .0006, courtZ, 1.8, .052, paint)
  for (let i = 0; i < 41; i++) {
    const angle = rand(0, TAU)
    const length = rand(.12, .68)
    const x = courtX + rand(-15.65, 15.65)
    const z = courtZ + rand(-9.2, 9.2)
    strip([x, z], [x + Math.cos(angle) * length, z + Math.sin(angle) * length],
      .031, rand(.006, .014), 0x656c5f)
  }
  for (const [x, z, sx, sz] of [
    [-60.07, -38.4, .65, .29], [-58.5, -22.64, .66, .28],
    [-50.82, -38.28, .44, .29], [-32.06, -23.18, .61, .27],
    [-39.32, -24.68, .72, .235], [-31.57, -36.94, .67, .34],
    [-52.14, -32.52, .44, .24], [-35.39, -38.37, .49, .29],
  ]) {
    const edge = Math.abs(x - courtX) > 14 || Math.abs(z - courtZ) > 7.5
    waterMark(x, z, .032, sx, sz, edge ? 0x875d50 : 0x637568)
  }
  hoop(-60.17, courtZ, Q, true)
  hoop(-30.13, courtZ, -Q, false)
  const north = -41.23
  const south = -21.30
  const west = -61.48
  const east = -28.82
  fence(west, north, 15.27, 0)
  fence(-44.09, north, 15.27, 0)
  fence(west, south, 20.90, 0)
  fence(-38.34, south, 9.52, 0)
  fence(west, south, south - north, Q)
  fence(east, south, 8.86, Q)
  fence(east, -32.38, 8.85, Q)
  for (const p of [-55.19, -34.64]) flat(p, .028, south + .26, 1.04, .315, 0x8d8d79, 'drain')
  block(-51.48, .48, -19.63, 9.36, .937, .324, 0x9a8173, M.redbrick)
  box(-51.48, .972, -19.63, 9.53, .089, .411, 0xa19a89, M.stone)
  sign(-51.48, .584, -19.449, 8.53, .642, 'slogan', 0x786458)
}

function poleFlag() {
  const x = -45.79
  const z = -49.49
  for (const [y, h, w, d] of [[.086, .148, 3.01, 2.81], [.237, .154, 2.62, 2.41], [.386, .144, 2.18, 1.98]]) {
    box(x, y, z, w, h, d, y > .3 ? 0x95786b : 0xa49a87, y > .3 ? M.redbrick : M.stone)
    ground(x, y + h / 2, z, w, d)
  }
  box(x, .485, z, 2.28, .055, 2.08, 0xb4a58e, M.stone)
  ground(x, .5125, z, 2.28, 2.08)
  column(x, .51, z, .126, .276, 0x767b74, M.iron, 12, .101)
  column(x, .779, z, .062, 8.49, 0xbabcb0, M.iron, 12, .033)
  column(x, 9.251, z, .069, .073, 0x9c8e5c, M.iron, 12, .079)
  column(x, 9.324, z, .079, .061, 0xa69761, M.iron, 12, .026)
  solid(x, 1.25, z, .185, 1.47, .185)
  wire([x + .078, 9.239, z + .009], [x + .12, 1.093, z + .073], .028, .007, 0xa9aa99, 8)
  wire([x - .044, 9.246, z + .033], [x - .07, 1.081, z + .086], .031, .006, 0x999e91, 8)
  const flagPoint = (u, v, offset) => [x + .057 + u * 2.11,
    9.182 - 1.406 * v - .19 * u * u + .105 * u * Math.sin(6.6 * u + 2.7 * v),
    z + .045 + .214 * Math.sin(9.2 * u + 2.5 * v) * Math.sqrt(Math.max(0, u)) + offset]
  for (const face of [1, -1]) {
    for (let col = 0; col < 22; col++) {
      for (let row = 0; row < 9; row++) {
        const a = col / 22
        const b = (col + 1) / 22
        const c = row / 9
        const d = (row + 1) / 9
        const points = [flagPoint(a, d, face * .0017), flagPoint(b, d, face * .0017),
          flagPoint(b, c, face * .0017), flagPoint(a, c, face * .0017)]
        if (face < 0) points.reverse()
        quad(...points, col === 0 ? 0x9c332b : 0xb3362b)
      }
    }
    for (const [u, v, radius] of [[.167, .249, .144], [.326, .105, .046], [.393, .198, .046],
      [.394, .337, .046], [.324, .436, .046]]) {
      const tilt = radius > .1 ? -Q : Math.atan2((.249 - v) * 1.406, (.167 - u) * 2.11)
      const center = flagPoint(u, v, face * .0075)
      const mark = (i, scale) => {
        const a = tilt + i * TAU / 10
        return flagPoint(u + Math.cos(a) * radius * scale / 2.11,
          v + Math.sin(a) * radius * scale / 1.406, face * .0075)
      }
      for (let i = 0; i < 10; i += 2) {
        const points = [center, mark(i + 1, .382), mark(i, 1), mark(i - 1, .382)]
        if (face < 0) points.reverse()
        quad(...points, 0xe4bb4e)
      }
    }
  }
}

function pavement(x0, x1, z0, z1, tint) {
  const cx = (x0 + x1) / 2
  const cz = (z0 + z1) / 2
  const width = x1 - x0
  const depth = z1 - z0
  flat(cx, .015, cz, width, depth, 0x79796e, M.floor, FX.wet)
  const cols = Math.ceil(width / 3.25)
  const rows = Math.ceil(depth / 3.18)
  const w = width / cols
  const d = depth / rows
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      const x = x0 + (i + .5) * w
      const z = z0 + (j + .5) * d
      flat(x, .018, z, w - .017, d - .017, vary(tint, rand(.87, 1.053)), M.floor, FX.wet)
      if (rand() < .25) {
        waterMark(x + rand(-.65, .65), z + rand(-.65, .65), .0195,
          rand(.24, .68), rand(.12, .48), vary(0x828376, rand(.94, 1.055)))
      }
    }
  }
}

function pingPong(x, z) {
  for (const p of [-.49, .49]) block(x + p, .357, z, .32, .689, 1.1, 0x92907f, M.stone)
  block(x, .723, z, 2.74, .102, 1.526, 0x788c83, M.paint)
  const y = .775
  flat(x, y, z, 2.695, .018, 0xcecab4, M.paint)
  for (const e of [-.731, .731]) flat(x, y, z + e, 2.672, .024, 0xc5c3b0, M.paint)
  for (const e of [-1.335, 1.335]) flat(x + e, y + .0004, z, .022, 1.466, 0xc5c3b0, M.paint)
  box(x, .853, z, .036, .153, 1.721, 0x76796d, M.iron)
  for (const s of [-.854, .854]) box(x, .84, z + s, .071, .174, .06, 0x666a60, M.iron)
}

function handwash() {
  local(-67.27, 0, -54.86, Q, () => {
    block(0, .439, -.09, 4.16, .854, .65, 0x9b9685, M.stone)
    box(0, .884, -.065, 4.26, .105, .792, 0xa2a38f, M.tile)
    block(0, .987, -.467, 4.28, .30, .149, 0xa3a38e, M.tile)
    box(0, .94, .313, 4.26, .147, .079, 0xa3a38d, M.tile)
    for (const edge of [-2.083, 2.083]) box(edge, .949, -.054, .11, .152, .735, 0xa1a28d, M.tile)
    box(0, .94, -.031, 4.011, .012, .525, 0x727c70, M.floor)
    for (const x of [-1.6, -.8, 0, .8, 1.6]) {
      tube([[x, 1.073, -.415], [x, 1.073, -.311], [x, 1.186, -.287], [x, 1.186, -.133],
        [x, 1.13, -.111]], .018, 0xb0ac92, M.iron, 6)
      rod([x - .075, 1.209, -.297], [x + .075, 1.209, -.297], .013, iron, M.iron, 5)
      flat(x, .023, .585, .31, .285, 0xa1a08f, 'drain')
    }
  })
}

function bulletin(x, z) {
  const y = 1.653
  for (const post of [-1.45, 1.45]) {
    block(x + post, .974, z, .085, 1.932, .105, rail, M.iron)
    box(x + post, .077, z, .262, .144, .271, cement, M.stone)
  }
  box(x, y, z, 3.01, 1.173, .132, 0x626f66, M.paint)
  box(x, y, z + .071, 2.88, 1.067, .029, 0x747566, M.paint)
  box(x, 2.275, z + .097, 3.214, .063, .409, 0x7a7362, M.iron)
  sign(x, 2.331, z + .187, 1.1, .260, 'courtTitle')
  panel(x - .77, y, z + .088, 1.046, .789, 'notice', 0xe1dac2)
  panel(x + .30, y, z + .088, .514, .789, 'ad3', 0xe4dbc0)
  panel(x + .918, y, z + .088, .514, .789, 'ad5', 0xd4cdb7)
  solid(x, y, z, 3.01, 1.173, .193)
}

function entry() {
  const z = -9.61
  for (const x of [-26.19, -19.94]) {
    block(x, .796, z, .556, 1.568, .587, 0xa9967d, M.redbrick)
    box(x, 1.609, z, .641, .093, .66, 0xa7a18d, M.stone)
    box(x, 1.671, z, .526, .054, .548, cement, M.stone)
  }
  for (const [x, w] of [[-32.16, 11.36], [-17.21, 4.87]]) {
    block(x, .48, z, w, .934, .305, 0x9e8772, M.redbrick)
    box(x, .972, z, w + .093, .065, .382, 0x9a9482, M.stone)
  }
  sign(-29.60, .601, z + .174, 3.71, .596, 'school')
  local(-25.84, 0, z - .111, -.98, () => guard(0, .021, 0, 1.85, 0))
  local(-20.27, 0, z - .05, -(PI - .98), () => guard(0, .021, 0, 1.85, 0))
  for (const x of [-31.03, -20.11]) {
    const zz = x < -25 ? -18.66 : -43.1
    column(x, .023, zz, .122, .31, 0x7e8373, M.iron, 10, .102)
    column(x, .31, zz, .063, 4.16, 0x6d786e, M.iron, 9, .038)
    tube([[x, 4.374, zz], [x - .088, 4.554, zz], [x - .303, 4.61, zz]], .033, rail, M.iron, 7)
    box(x - .385, 4.596, zz, .277, .098, .211, 0x827f68, M.iron)
    box(x - .398, 4.539, zz, .206, .029, .158, 0xe8e0b6, M.plain, FX.lamp, 2)
    light(x - .428, 4.446, zz, 2)
    solid(x, .63, zz, .236, 1.24, .236)
  }
}

export function school() {
  flat(-40.39, .007, -40.08, 64.64, 65.63, 0x888875, M.soil)
  pavement(-68.10, -15.35, -59.43, -42.25, 0xaaa69a)
  pavement(-15.35, -8, -47.10, -42.25, 0xa39f92)
  pavement(-26.30, -20.32, -42.25, -7, 0x9c9b8e)
  pavement(-61.65, -28.65, -42.25, -41.80, 0x9d9a8b)
  pavement(-28.65, -26.30, -33.48, -28.82, 0x9a9989)
  pavement(-40.92, -38.02, -21.30, -15.67, 0x969487)
  pavement(-38.02, -26.30, -18.57, -15.67, 0x9c9a8a)
  building()
  basketballCourt()
  poleFlag()
  entry()
  bulletin(-28.01, -53.83)
  handwash()
  pingPong(-65.32, -46.68)
  pingPong(-60.49, -47.61)
  for (const [x, z] of [[-58.8, -52.0], [-32.4, -51.8], [-34.4, -40.6]]) {
    box(x, .434, z, 2.27, .079, .406, 0x8b7352, M.paint)
    for (const p of [-.861, .861]) block(x + p, .218, z, .233, .416, .314, 0x8e8b7f, M.stone)
    solid(x, .418, z, 2.27, .12, .406)
  }
  for (const x of [-65.93, -60.94, -56.13, -49.68, -40.21, -33.58, -29.31]) {
    flat(x, .023, -59.12, .776, .181, 0xa19b89, 'drain')
  }
  for (const z of [-55.08, -51.97, -48.86, -45.75, -42.64, -39.53, -36.42, -33.31, -30.2, -27.09, -23.98]) {
    block(-71.75, .559, z, .369, 1.091, .363, 0x9a8572, M.redbrick)
    box(-71.75, 1.12, z, .438, .076, .451, 0xa49b88, M.stone)
  }
  block(-71.75, .456, -39.53, .221, .892, 31.1, 0xa7957d, M.redbrick)
  box(-71.75, .929, -39.53, .294, .058, 31.1, 0xa39b8a, M.stone)
}
