import atlas from '../../../assets/atlas.json' with {type:'json'}
import {panel,box,M,FX} from '../geometry.js'

// Mix individual sections of the original 1990s grocery artwork on the
// actual shelves. Labels keep their reading direction in every case.
const [u,v,U,V]=atlas.shelf
const stock=[
  [3,73,[4,97,222,388,493,551,634]],
  [80,145,[4,74,151,217,320,478,529,635]],
  [153,221,[5,106,183,255,344,415,470,522,632]],
  [231,287,[5,100,155,204,259,316,371,419,493,586,633]],
  [296,346,[4,88,147,194,247,287,327,384,457,502,568,632]],
  [355,420,[4,96,175,218,305,384,452,521,634]]
]
const orders=[[0,1,2,3,4,5],[3,2,4,1,5,0],[5,1,3,2,0,4],[0,4,3,5,1,2],[3,1],[2,5],[4,0]]
export function stockShelves(x,y,z,width,height,id,tint,glow){
  const rows=orders[id]
  const count=rows.length,H=height/count
  for(let i=0;i<count;i++){
    const [top,bottom,cuts]=stock[rows[i]]
    const n=cuts.length-1,slot=id>=4?3:n
    const cells=Array.from({length:slot},(_,k)=>(k*(id%2?n-1:1)+id*3+i*2)%n)
    const scale=width/cells.reduce((s,k)=>s+cuts[k+1]-cuts[k],0)
    let left=x-width*.5
    const base=y+height*.5-(i+1)*H
    for(const [j,k] of cells.entries()){
      const w=(cuts[k+1]-cuts[k])*scale
      const uv=[u+(U-u)*cuts[k]/638,v+(V-v)*top/425,u+(U-u)*cuts[k+1]/638,v+(V-v)*bottom/425]
      const depth=.003*((j*7+id+i)%3)
      panel(left+w*.5,base+H*.5,z+depth,w+.00015,H,M.print,tint,FX.shop,glow,uv)
      left+=w
    }
    if(id>=4&&i!==0)box(x,base+H,z+.016,width,.023,.034,0x433d2b,M.wood)
  }
}
