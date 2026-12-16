import {Q, TAU, local, lod, quad, triangle, vary} from '../geometry.js'

// The small profiles below are in millimetres. Placement stays in world metres.
const mm = (x, y, z) => [x / 1000, y / 1000, z / 1000]

function join(a, b, color) {
  for (let i = 0; i < a.length; i++) {
    const j = (i + 1) % a.length
    quad(a[i], a[j], b[j], b[i], color)
  }
}

function towel() {
  const cotton = 0xd9cfb5, madder = 0xad6150, ochre = 0xc39862, trim = 0x778e88
  // Signed distance from the front edge, yarn colour, extra pile and bend angle.
  // The underside rests on the three slat centres at -289.5, -170.5 and -51.5.
  const rows = [
    [-311,cotton,2], [-303,ochre,2], [-300,cotton], [-289.5,madder],
    [-283,cotton], [-277,madder], [-259,cotton], [-251,trim], [-247,cotton],
    [-170.5,cotton], [-107,cotton], [-51.5,cotton],
    [0,cotton], [0,cotton,0,Q/3], [0,cotton,0,2*Q/3], [0,cotton,0,Q],
    [56,cotton], [141,cotton], [221,trim], [225,cotton], [233,madder],
    [251,cotton], [257,madder], [263,cotton], [275,ochre,1], [278,cotton,1],
    [292,ochre], [295,cotton,2], [303,cotton,2], [307,cotton,1],
  ]
  // A narrow turned edge on each side, with a looser, slightly skewed fall.
  const across = [-176, ...Array.from({length:15}, (_, i) => (i-7)*24), 176]
  function strip(outer) {
    return rows.map(([s,,pile=0,angle=s>0 ? Q : 0]) => across.map(x => {
      const u = x/176, drop = Math.max(0,s)/307, laid = Math.max(0,-s)/311
      const ripple = Math.sin(7.6*u+.9*drop-1.3*laid) + .38*Math.cos(13*u+drop)
      const pinned = s === -289.5 || s === -170.5 || s === -51.5
      const fold = pinned ? Math.max(0, 3*ripple) : 3.6+2.5*ripple
      const thickness = 4+pile+(Math.abs(x)===176 ? 1.4 : 0)
      const r = fold + drop*(11+9*ripple) + (outer ? thickness : 0)
      return mm(x-21*laid+drop*(9-6*u),
        r*Math.cos(angle)-drop*(307+14*u+4*Math.cos(5*u)),
        r*Math.sin(angle)-laid*(311-12*u+3*Math.sin(4*u)))
    }))
  }
  const face = strip(true), back = strip(false)
  const last = rows.length-1, edge = across.length-1
  for (let j = 0; j < last; j++) {
    const color = rows[j][1], weave = rows[j][2] ? .038 : .012
    for (let i = 0; i < edge; i++) {
      const tint = vary(color, i===0 || i===edge-1 ? .91 : 1+weave*Math.sin(5*i))
      quad(face[j+1][i], face[j+1][i+1], face[j][i+1], face[j][i], tint)
      quad(back[j][i], back[j][i+1], back[j+1][i+1], back[j+1][i], vary(tint,.87))
    }
    quad(back[j][0], back[j+1][0], face[j+1][0], face[j][0], color)
    quad(face[j][edge], face[j+1][edge], back[j+1][edge], back[j][edge], color)
  }
  for (let i = 0; i < edge; i++) {
    quad(back[0][i], face[0][i], face[0][i+1], back[0][i+1], cotton)
    quad(face[last][i], back[last][i], back[last][i+1], face[last][i+1], cotton)
  }
}

function sandal(hand) {
  // Heel to toe. The medial arch draws in more than the outside of the foot.
  const sections = [
    [-132,-10,10], [-126,-26,28], [-110,-36,38], [-80,-37,40],
    [-48,-32,40], [-22,-36,44], [7,-44,50], [20,-48,53], [50,-53,55],
    [78,-54,52], [101,-50,45], [118,-43,32], [130,-30,14], [134,-14,0],
  ]
  const rise = z => Math.max(0,(z-78)/18)**2
  const bed = z => 15-z*.029+rise(z)
  const jade = 0x558d88, pale = 0xbbc3a7
  let previous
  // Dark tread, chamfer, sidewall, rolled lip, recessed footbed.
  for (const [width,length,height,color] of [
    [.91,.97,0], [1,1,3,0x365b58], [1,1,14,0x487b79],
    [.97,.99,17,jade], [.9,.97,17,0x72a29a], [.84,.945,15,0x447571],
  ]) {
    const rim = sections.map(([z,inside,outside]) => {
      const y = height < 4 ? height+rise(z) : bed(z)+height-15
      return [inside,outside].map(x => mm(x*hand*width,y,z*length))
    })
    const loop = rim.map(p => p[1]).concat(rim.map(p => p[0]).reverse())
    if (hand > 0) loop.reverse()
    if (previous) join(previous,loop,color)
    previous = loop
    if (height === 15 || height === 0) {
      for (let i = 1; i < rim.length; i++) {
        if (height === 0 && sections[i][0] <= 78) continue
        const [a,b] = rim[i-1], [c,d] = rim[i]
        const tint = height === 0 ? 0x365b58 : i>=6 && i<=8 ? 0x487976 : 0x639891
        if ((height === 0) === (hand > 0)) quad(a,b,d,c,tint)
        else quad(c,d,b,a,tint)
      }
    }
  }
  // Low moulded grip ribs taper into the heel pad.
  for (let z = -108; z <= -38; z += 10) {
    const w = 23+3*Math.cos((z+79)*.07), y = bed(z/.945)
    const a = mm(-w,y,z), b = mm(0,bed((z-2.5)/.945),z-2.5)
    const c = mm(w,y,z), d = mm(0,bed((z+2.5)/.945),z+2.5)
    const p = mm(0,y+1.4,z)
    for (const [u,v] of [[a,b],[b,c],[c,d],[d,a]]) triangle(u,p,v,0x75a59a)
  }
  // Two arched bands, joined over the instep and open at the sides.
  const arch = (i, [z,inner,outer], top) => {
    const angle = hand*(i/5-1)*Q, h = Math.cos(angle), t = top ? 3.6 : 0
    const x = (outer+inner)/2 + ((outer-inner)/2-4+t)*Math.sin(angle)
    return mm(hand*x,10+h*(53-.22*z+t),z-4*h)
  }
  const bands = [
    [-22,-36,44,pale], [-16,-38,45,jade], [7,-44,50,jade],
    [20,-48,53,jade], [44,-52,55,pale], [50,-53,55],
  ]
  for (let j = 0; j < bands.length-1; j++) {
    const from = bands[j], to = bands[j+1]
    const section = k => [arch(k,from,false),arch(k,from,true),arch(k,to,true),arch(k,to,false)]
    for (let i = 0; i < 10; i++) {
      const bridge = i===4 || i===5
      if (j===2 && !bridge) continue
      const [a,b,c,d] = section(i), [e,f,g,h] = section(i+1)
      quad(c,g,f,b,from[3])
      quad(a,e,h,d,0x3a6969)
      if (j===0 || (j===3 && !bridge)) quad(b,f,e,a,0x659993)
      if (j===4 || (j===1 && !bridge)) quad(d,h,g,c,0x659993)
      if (j===2) {
        if (i===4) quad(a,d,c,b,jade)
        else quad(e,f,g,h,jade)
      }
    }
  }
}

function enamelMug() {
  const white = 0xdddcc8, cobalt = 0x365472
  const n = 20, step = TAU/n
  // Hollow enamelware, rolled blue rim, a fine stripe and a dark foot ring.
  let wall
  for (const [r,y,color] of [
    [42,0], [46,2,0x586469], [47,6,white], [47,78,white], [47,80,cobalt],
    [47,87,white], [49,89,cobalt], [49,92,cobalt], [47,93,0x577897],
    [45,91,cobalt], [45,8,0xc3c3ad], [41,5,0xaaa997],
  ]) {
    const ring = Array.from({length:n}, (_, i) => {
      const a = (i-.5)*step
      return mm(r*Math.sin(a),y,r*Math.cos(a))
    })
    if (wall) join(wall,ring,color)
    wall = ring
  }
  for (let i = 0; i < n; i++) triangle(wall[i],wall[(i+1)%n],mm(0,5,0),0xbdbba8)

  // Bent strip handle, with both ends let into the side of the cup.
  let prev
  for (const [x,y,u,v] of [
    [45,14,45,20], [63,16,61,22], [74,23,69,27], [80,39,74,40],
    [81,61,75,59], [76,72,71,68], [66,77,64,71], [45,77,45,71],
  ]) {
    const section = [mm(x,y,-7),mm(u,v,-7),mm(u,v,7),mm(x,y,7)]
    if (prev) join(prev,section,white)
    prev = section
  }

  // Each patch of coloured glaze tapers back to the enamel at its edges.
  const red = 0xb94e3d, leaf = 0x567e67
  const z = 47*Math.cos(step/2), w = 47*Math.sin(step/2)
  function mark(color,side,...points) {
    const mid = axis => points.reduce((sum,p) => sum+p[axis],0)/4
    const center = mm(side*mid(0),mid(1),z+.38)
    const corners = points.map(([x,y]) => mm(side*x,y,z))
    if (side<0) corners.reverse()
    for (let i = 0; i < 4; i++) triangle(corners[i],corners[(i+1)%4],center,color)
  }
  mark(leaf,1,[-1,18],[1,18],[1,46],[-1,46])
  mark(red,1,[0,54],[6,63],[0,68],[-6,63])
  mark(0xdba34e,1,[-4,50],[0,46],[4,50],[0,54])
  for (const side of [-1,1]) {
    mark(red,side,[4,50],[w,50],[w,57],[0,54])
    mark(red,side,[0,46],[4,40],[w,44],[4,50])
    mark(leaf,side,[1,26],[w,28],[w,33],[1,28])
    local(0,0,0,step*side,() => {
      mark(red,side,[-w,50],[6,56],[0,62],[-w,57])
      mark(red,side,[-w,44],[1,41],[5,50],[-w,49])
      mark(leaf,side,[-w,28],[1,30],[7,37],[-w,33])
    })
  }
}

export function poolMemory() {
  // The south slatted bench at bathhouse x=6.19. Local +z faces the pool.
  lod(2, () => local(60.75,.12,-35.61,-Q,() => {
    local(-.12,.43,.2285,0,towel)
    local(.168,.43,.177,.19,enamelMug)
    local(-.062,0,.325,-.18,() => sandal(-1))
    local(.11,0,.395,.245,() => sandal(1))
  }))
}
