import fs from 'node:fs'
import {ShapeUtils,Vector2} from 'three'
const input=JSON.parse(fs.readFileSync('work/letters/outlines.json','utf8')), output={}
const area=p=>p.reduce((s,a,i)=>{const b=p[(i+1)%p.length];return s+a[0]*b[1]-b[0]*a[1]},0)/2
function inside(p,ring){let b=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){const a=ring[i],c=ring[j];if((a[1]>p[1])!==(c[1]>p[1])&&p[0]<(c[0]-a[0])*(p[1]-a[1])/(c[1]-a[1])+a[0])b=!b}return b}
for(const [ch,paths] of Object.entries(input)){
  const rings=paths.map(p=>({p,area:Math.abs(area(p)),parent:-1,depth:0}))
  for(let i=0;i<rings.length;i++){
    let best=Infinity
    for(let j=0;j<rings.length;j++)if(i!==j&&rings[j].area>rings[i].area&&rings[j].area<best&&inside(rings[i].p[0],rings[j].p)){rings[i].parent=j;best=rings[j].area}
  }
  for(const ring of rings){let parent=ring.parent;while(parent!==-1){ring.depth++;parent=rings[parent].parent}}
  const vertices=[],triangles=[],edges=[]
  for(let i=0;i<rings.length;i++){
    const outer=rings[i];if(outer.depth%2)continue
    const group=[outer,...rings.filter(r=>r.parent===i&&r.depth%2)]
    for(const [j,r] of group.entries())if((area(r.p)>0)!==(j===0))r.p.reverse()
    const base=vertices.length, flat=group.flatMap(r=>r.p);vertices.push(...flat)
    let off=base;for(const r of group){for(let j=0;j<r.p.length;j++)edges.push([off+j,off+(j+1)%r.p.length]);off+=r.p.length}
    const shapes=group.map(r=>r.p.map(p=>new Vector2(...p)))
    for(const tri of ShapeUtils.triangulateShape(shapes[0],shapes.slice(1))){
      const [a,b,c]=tri.map(k=>flat[k]),cross=(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);if(Math.abs(cross)<1e-10)continue
      if(cross<0)[tri[1],tri[2]]=[tri[2],tri[1]]
      triangles.push(tri.map(k=>k+base))
    }
  }
  if(!vertices.flat().every(Number.isFinite)||[...triangles,...edges].flat().some(i=>!Number.isInteger(i)||i<0||i>=vertices.length))throw Error('Invalid '+ch)
  output[ch]={vertices,triangles,edges}
  console.log(ch,vertices.length,triangles.length,edges.length)
}
fs.writeFileSync('assets/letters.json',JSON.stringify(output))
