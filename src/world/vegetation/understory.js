import {FX, M, PI, TAU, bladeLeaf, lod, quad, rod} from '../geometry.js'

// A small fan of tapered ribbons. The same v coordinate spans the whole blade,
// keeping the base fixed and the bend continuous across both segments.
export function grassFan(size, height, color) {
  for (let i = 0; i < 5; i++) {
    const a = i * 2.399963, dx = Math.cos(a), dz = Math.sin(a)
    const length = height * (.72 + .07 * ((i * 3) % 5))
    const spread = size * (.16 + .025 * (i % 3))
    const width = size * (.026 + .004 * (i % 2))
    const p = t => [dx * spread * t * t, length * t, dz * spread * t * t]
    const edge = (t, sign) => {
      const q = p(t), w = width * (1 - .94 * t) * sign
      return [q[0] - dz * w, q[1], q[2] + dx * w]
    }
    for (let j = 0; j < 2; j++) {
      const t = j / 2, u = (j + 1) / 2
      quad(edge(t,-1), edge(t,1), edge(u,1), edge(u,-1), color,
        M.plain, FX.blade, 0, [0,1-u,1,1-t])
    }
  }
}

// Each spray grows from a woody branch and carries broad, folded leaves at
// staggered heights; no billboard or transparent leaf textures are involved.
export function shrubSpray(point, root, diameter, angle, tilt, turn, width, color) {
  rod(root, point, Math.max(.004, diameter * .012), 0x6d7652, M.plain, 4,
    Math.max(.002, diameter * .004), 0, 0, false)
  const dx = point[0] - root[0], dy = point[1] - root[1], dz = point[2] - root[2]
  const leaf = i => {
    const a = angle + turn + i * 2.399963, ca = Math.cos(a), sa = Math.sin(a)
    const t = [.56, .72, .86, 1][i % 4]
    const base = [root[0] + dx * t, root[1] + dy * t, root[2] + dz * t]
    const length = width * (.31 + .025 * (i % 3))
    const tip = [base[0] + ca * length, base[1] + length * (.38 + .16 * tilt), base[2] + sa * length]
    const half = width * (.085 + .008 * (i % 2))
    bladeLeaf(base, tip, [-sa * half, 0, ca * half], [0, half * .24, 0], color, .24, 3)
  }
  for (let i = 0; i < 6; i++) leaf(i)
  lod(1, () => { for (let i = 6; i < 8; i++) leaf(i) })
}
