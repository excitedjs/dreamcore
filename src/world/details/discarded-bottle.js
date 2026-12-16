import atlas from '../../../assets/atlas.json' with {type:'json'}
import {TAU,M,FX,pick,rand,vary,quad,smoothQuad,triangle,unit} from '../geometry.js'

// Axial position in mm, fraction of the full radius, tint of the next band.
// Thick returnable glass is darker at the heel and under the crown lip.
const profile=[
  [-113,.801,.69],[-111,.95,.79],[-106,1,1.08],[-99,1,.89],
  [-69,.976,1],[-39,.976,1],[-9,1,1.08],[0,1,.93],
  [11,.956,.96],[33,.638,1.04],[47,.469,1.07],[82,.357,.95],
  [98,.347,.72],[100,.434,.8],[108,.463,1.19],[113,.401,1.23],
  [113,.285,.49],[91,.26,.22]
]
const sides=24,panels=sides/2
const [u,v,U,V]=atlas.box

// The bottle lies along +X. Both pairs of full-radius rings touch the floor.
export function discardedBottle(){
  const radius=rand(.0292,.032),scale=rand(.000963,.001)
  const tint=vary(pick([0x204b36,0x2f512f,0x1e443c,0x55301a,0x60381d]))
  const paper=pick([0xfff3d3,0xeed9aa,0xf5ebd5])
  const roll=pick([-2,-1,0,1,2])*2
  const axis=x=>[x*scale,radius,0]
  // Use the exact same position at either side of the seam.
  function rim(k,i){
    const [x,r]=profile[k],a=TAU*(i%sides)/sides
    return [x*scale,radius+radius*r*Math.sin(a),radius*r*Math.cos(a)]
  }
  const normals=profile.slice(0,16).map((_,k)=>{
    const [x,r]=profile[Math.max(0,k-1)],[X,R]=profile[Math.min(15,k+1)]
    return Array.from({length:sides},(_,i)=>{
      const a=TAU*i/sides
      return unit([(r-R)*radius/((X-x)*scale),Math.sin(a),Math.cos(a)])
    })
  })
  for(let k=0;k<profile.length-1;k++){
    const color=vary(tint,profile[k][2])
    // Wrap the print around one half of the recessed band.
    // The last two bands turn over the lip and back down inside the neck.
    for(let i=0;i<sides;i++){
      const a=rim(k,i+1),b=rim(k,i),c=rim(k+1,i),d=rim(k+1,i+1)
      if(k>=15){quad(a,b,c,d,color,M.plain,FX.bottle);continue}
      const next=(i+1)%sides,j=(panels-1+roll-i+sides)%sides
      const n=[normals[k][next],normals[k][i],normals[k+1][i],normals[k+1][next]]
      if(k===4&&j<panels){
        const step=(U-u)/panels
        smoothQuad([a,b,c,d],n,paper,M.print,FX.paper,[u+step*j,v,u+step*(j+1),V])
      }else smoothQuad([a,b,c,d],n,color,M.plain,FX.bottle)
    }
  }
  // A recessed punt at the foot and the shadowed throat close the shell.
  const last=profile.length-1
  for(let i=0;i<sides;i++){
    triangle(axis(-106),rim(0,i),rim(0,i+1),vary(tint,.57),M.plain,FX.bottle)
    triangle(axis(83),rim(last,i+1),rim(last,i),vary(tint,.22),M.plain,FX.bottle)
  }
}
