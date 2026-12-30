import {lod,rod,quad,M} from '../geometry.js'

// Hanging paper packets at a shop's existing lintel. Local +Z faces the
// street. The cords and packets stay outside the actual walkable doorway,
// with no new collision or light. No random stream is consumed.
export function emitShopPacketStrips({centre,door,opening,seed=0}){
  const colours=[0xc3422c,0xd19032,0x58857b,0xb0a357,0xd07336]
  const edge=opening*.5, gap=door*.5+.12
  lod(1,()=>{
    for(const side of [-1,1])for(let strip=0;strip<2;strip++){
      const x=centre+side*(gap+.09+strip*.19)
      if(Math.abs(x)+.07>edge-.04)continue
      const z=3.51+strip*.009, y=2.69
      rod([x,y,z],[x,y-.74,z],.004,0xd9ccb1,M.plain,4,.004,0,0,false)
      for(let row=0;row<4;row++){
        const top=y-.055-row*.165,bottom=top-.132,mid=(top+bottom)*.5
        const c=colours[((seed>>>0)+strip*3+row+(side>0?2:0))%colours.length]
        // Two gently folded faces give the hanging wrappers actual depth.
        quad([x-.062,bottom,z],[x+.062,bottom,z],[x+.055,mid,z+.024],[x-.055,mid,z+.024],c)
        quad([x-.055,mid,z+.024],[x+.055,mid,z+.024],[x+.062,top,z],[x-.062,top,z],c)
        quad([x-.034,mid+.015,z+.025],[x+.034,mid+.015,z+.025],[x+.034,mid+.033,z+.021],[x-.034,mid+.033,z+.021],0xe4d7b5)
      }
    }
  })
}

// Side-hatch hood in the corner-wrap frame (showcase centre x=.62, wall z=0).
// Its back edge stays above the notice board; stays are above pedestrian head
// height and the short projection remains within the owner's pavement margin.
export function emitCornerHatchHood(seed=0){
  const top=2.72+((seed>>>2)%3)*.035, front=top-.14
  const metal=[0x66796e,0x7d7767,0x667783][(seed>>>0)%3]
  const x0=-.18,x1=1.42,z0=.035,z1=.40
  lod(1,()=>{
    quad([x0,top,z0],[x1,top,z0],[x1,front,z1],[x0,front,z1],metal,M.iron)
    // Rolled leading lip and end straps articulate the shallow sheet.
    rod([x0,front,z1],[x1,front,z1],.014,0x4e5852,M.iron,5,.014,0,0,false)
    for(const x of [x0+.06,x1-.06]){
      rod([x,top-.24,.04],[x,front-.015,z1-.015],.014,0x505a54,M.iron,5,.014,0,0,false)
      rod([x,top,z0],[x,front,z1],.009,0x859086,M.iron,4,.009,0,0,false)
    }
    for(let k=1;k<4;k++){
      const x=x0+(x1-x0)*k/4
      rod([x,top+.004,z0],[x,front+.004,z1],.005,0x89958a,M.iron,3,.005,0,0,false)
    }
  })
}
