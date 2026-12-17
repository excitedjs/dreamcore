import {TAU,FX,local,box,quad,column,panel} from '../geometry.js'

// The city is visual scenery only: no collision volumes or changes to estate access.
// A private generator keeps the remainder of the world independent of its layout.
export function skyline(){
  let state=0x19980618
  const random=(a=0,b=1)=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return a+(b-a)*state/4294967296}
  const colors=[0xb7ad98,0xc1b5a0,0xa79e8d,0xb8aa98,0xa99b8c,0xc0b6a3,0xada99b]
  const roof=0x777970, trim=0x9f9d90
  // A closed, continuously varying silhouette; the two layers are deliberately
  // below the far plane even from the elevated viewpoint in the estate.
  function ridge(radius,base,amp,color,phase){
    const n=128, heights=[]
    for(let i=0;i<n;i++){
      const a=i*TAU/n
      heights.push(base+amp*(.47+.22*Math.sin(3*a+phase)+.16*Math.sin(7*a-phase)+.09*Math.sin(13*a+phase*2)+.06*Math.sin(23*a)))
    }
    for(let i=0;i<n;i++){
      const a=i*TAU/n,b=(i+1)*TAU/n
      // Inward-facing, with the seam sharing exactly the same sampled height.
      quad([radius*Math.sin(a),-18,radius*Math.cos(a)],[radius*Math.sin(b),-18,radius*Math.cos(b)],[radius*Math.sin(b),heights[(i+1)%n],radius*Math.cos(b)],[radius*Math.sin(a),heights[i],radius*Math.cos(a)],color,-1)
    }
  }
  ridge(352,24,39,0x899991,1.7)
  ridge(309,12,30,0x71877c,.3)

  // Each facade is a single quad. FX 13 is reserved for skyline.glsl; UVs are
  // metres in the plane, and glow encodes the facade family (0, 1 or 2).
  function facade(w,h,d,family){
    const eps=.035, y0=.55,y1=h-.5
    const draw=(width,depth,yaw)=>local(0,0,0,yaw,()=>{
      quad([-width/2,y0,depth/2+eps],[width/2,y0,depth/2+eps],[width/2,y1,depth/2+eps],[-width/2,y1,depth/2+eps],0xffffff,-1,FX.skyline,family,[0,0,width,y1-y0])
    })
    draw(w,d,0);draw(w,d,Math.PI);draw(d,w,Math.PI/2);draw(d,w,-Math.PI/2)
  }
  function apartment(w,d,floors,style){
    const h=floors*3.05+1, col=colors[Math.floor(random(0,colors.length))]
    box(0,h/2,0,w,h,d,col,3)
    facade(w,h,d,style%2)
    box(0,h+.13,0,w+.45,.26,d+.45,trim,7)
    // Stair enclosures, water tanks and parapets break the roof silhouette.
    box(random(-w*.24,w*.24),h+1.25,random(-d*.15,d*.15),3.3,2.5,3.2,col,3)
    if(style%3===0){
      column(w*.28,h+.3,0,.95,1.8,0x777e78,10,8)
      column(w*.28,h+2.1,0,1.02,.16,0x898c80,7,8)
    }
    if(style%5===0){
      column(-w*.32,h+.3,-d*.22,.045,3.5,0x726c60,10,5)
      column(-w*.32,h+3.8,-d*.22,.12,.18,0xff5438,-1,6,.12,3,3)
    }
  }
  function factory(w,d,style){
    const h=random(8,13),col=style%2?0x9a8d7d:0xa69d8b
    box(0,h/2,0,w,h,d,col,5)
    facade(w,h,d,2)
    box(0,h+.18,0,w+.5,.36,d+.5,roof,11)
    for(let k=-1;k<=1;k++)box(k*w*.29,h+.63,0,w*.14,.9,d*.46,0x8c8b7d,11)
    if(style%2===0){
      const x=w*.3,z=-d*.18,sh=random(25,37)
      column(x,h,z,1.45,sh,0x997a69,5,10,.92)
      column(x,h+sh-.8,z,.98,.8,0x675f58,7,10)
      column(x,h+sh+.05,z,.12,.2,0xff4e36,-1,6,.12,3,3)
    }
  }
  // Back streets at the far ends of Textile Road. Break up the exposed
  // horizon between the detailed buildings and the two distant rings.
  for(const s of [-1,1])for(const [x,z,w,d,h] of [
    [109,42,29,12,3],[118,70,25,15,4],[135,45,26,14,5],[109,2,36,14,6],
    [109,-37,29,11,3],[104,-72,25,11,5],[-33,106,32,12,4],[28,108,31,15,6]
  ])local(s*x,-2.05,z,Math.PI*.5+random(-.075,.075),()=>apartment(w,d,h,2))
  // Broken, staggered precincts leave views through to hills and avoid an even
  // wall. Long sides face the estate; side facades also work from a flying view.
  for(let ring=0;ring<2;ring++){
    const count=ring?33:29
    for(let i=0;i<count;i++){
      if((i+ring*3)%11===4)continue
      const a=(i+.17+random(-.16,.16))*TAU/count
      const radius=(ring?242:164)+random(-12,12)
      const x=radius*Math.sin(a),z=radius*Math.cos(a)
      local(x,-2.05,z,a+random(-.1,.1),()=>{
        const style=Math.floor(random(0,15))
        if((i+ring*2)%7===0)factory(random(25,36),random(14,20),style)
        else apartment(random(20,33),random(10,15),Math.floor(random(4,8)),style)
      })
    }
  }
}
