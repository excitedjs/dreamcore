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
    // Fired red enamel with a narrow cream pinstripe inside the steel frame.
    box(0,0,0,w,h,.046,0xa63526,M.paint)
    for(const s of [-1,1]){
      box(0,s*(h/2-edge/2),.03,w,edge,.045,0x51443a,M.iron)
      box(s*(w/2-edge/2),0,.03,edge,h,.045,0x51443a,M.iron)
      box(0,s*(h/2-edge*1.7),.026,w-edge*3.4,edge*.31,.005,0xefbe76)
      box(s*(w/2-edge*1.7),0,.026,edge*.31,h-edge*3.4,.005,0xefbe76)
    }
    const size=h*.70, spacing=Math.min(w*.205,size*1.28)
    for(let i=0;i<4;i++)glyph('红星商店'[i],(i-1.5)*spacing,0,.029,size,h*.057,0xffeac0,0xa36c40)
    // Pressed brass stars. Each fold has its own normal and specular glint.
    for(const side of [-1,1]){
      const x=w*.395*side
      const point=i=>{
        const a=i*Math.PI/5,r=h*(i%2?.076:.185)
        return [x+r*Math.sin(a),r*Math.cos(a),.032]
      }
      for(let i=0;i<10;i++)triangle(point(i+1),point(i),[x,0,.032+h*.081],i%2?0xe1aa58:0xffdf93)
    }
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
