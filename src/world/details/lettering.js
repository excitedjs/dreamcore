import glyphs from '../../../assets/letters.json' with { type: 'json' }
import {box,local,quad,triangle,M} from '../geometry.js'

// The outlines are baked from SimHei by tools/materials/letters-font.py and letters-mesh.mjs.
// They are individual enamel-faced metal letters, mounted proud of the backing.
function glyph(char,x,y,z,size,depth,face,side){
  const g=glyphs[char], p=g.vertices.map(([a,b])=>[x+a*size,y+b*size])
  for(const [a,b,c] of g.triangles)triangle([...p[a],z+depth],[...p[b],z+depth],[...p[c],z+depth],face,M.paint)
  if(depth>0)for(const [a,b] of g.edges){
    const A=p[a],B=p[b]
    if(Math.hypot(A[0]-B[0],A[1]-B[1])<1e-6)continue
    quad([...A,z],[...B,z],[...B,z+depth],[...A,z+depth],side,M.iron)
  }
}
export function shopLettering(x,y,z,w,h){
  local(x,y,z,0,()=>{
    const edge=Math.min(h*.046,.045)
    // Slightly desaturated red sheet, framed in dark oxidised steel.
    box(0,0,0,w,h,.046,0x80392f,M.paint)
    for(const s of [-1,1]){
      box(0,s*(h/2-edge/2),.03,w,edge,.045,0x51443a,M.iron)
      box(s*(w/2-edge/2),0,.03,edge,h,.045,0x51443a,M.iron)
    }
    const size=h*.70, spacing=Math.min(w*.205,size*1.28)
    for(let i=0;i<4;i++)glyph('红星商店'[i],(i-1.5)*spacing,0,.029,size,h*.045,0xd8c7a2,0x695b48)
    // A few restrained enamel chips and mounting screws.
    for(const [a,b,l] of [[-.43,-.40,.055],[-.19,.42,.032],[.27,-.41,.045],[.42,.37,.037]])
      box(a*w,b*h,.025,l*h,.009*h,.003,0xb07a64,M.paint)
    for(const sx of [-1,1])for(const sy of [-1,1])
      box(sx*(w/2-edge*1.45),sy*(h/2-edge*1.45),.055,edge*.34,edge*.34,.006,0xb4a189,M.iron)
  })
}
export function cartLettering(){
  // Painted on both long sides; no extrusion or illumination.
  for(const side of [-1,1])local(0,0,side*.361,side<0?Math.PI:0,()=>{
    glyph('冰',-.124,.704,.004,.183,0,0xffe8bb,0)
    glyph('棍',.124,.704,.004,.183,0,0xffe8bb,0)
  })
}
