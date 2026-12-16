import assert from 'node:assert/strict'
import {begin,finish,local,seeded,stride,FX} from '../src/world/geometry.js'
import {lakeshore,shoreDistance,shoreStop,landing} from '../src/world/districts/lakeshore.js'
import {Walker} from '../src/simulation/navigation.js'

function draw(seed,col,row,proxy=false){
  begin()
  let sample
  seeded(seed,()=>local(col*36+18,0,row*36+18,0,()=>{sample=lakeshore({seed,col,row},proxy)}))
  return {...finish(),sample}
}
for(const seed of [0,1,42,0xffffffff]){
  const tiles=[]
  for(let row=0;row<5;row++)for(let col=0;col<6;col++){
    const full=draw(seed,col,row),proxy=draw(seed,col,row,true)
    tiles.push(full)
    const count=w=>w.meshes.reduce((n,m)=>n+m.index.length/3,0)
    assert(count(full)<20000,`full ${col},${row} has ${count(full)}`)
    assert(count(proxy)<1500,`proxy ${col},${row} has ${count(proxy)}`)
    assert.equal(proxy.collision.length,0)
    for(const {data,index} of full.meshes){
      assert(data.every(Number.isFinite)&&index.every(i=>i<data.length/stride))
      for(let i=0;i<data.length;i+=stride){
        assert(data[i]>=col*36-1e-5&&data[i]<=col*36+36+1e-5)
        assert(data[i+2]>=row*36-1e-5&&data[i+2]<=row*36+36+1e-5)
      }
    }
    for(let z=-18;z<=18;z+=3)for(let x=-18;x<=18;x+=3)
      assert(Math.abs(full.sample(x,z)-proxy.sample(x,z))<1e-8)
    assert.equal(full.sample(18.01,0),null)
    const stop=shoreStop(seed,col,row)
    if(stop){
      const [x,z]=stop
      assert(x>=-17.5&&x<=17.5&&z>=-17.5&&z<=17.5)
      assert(full.sample(x,z)>-.48)
    }
  }
  for(let row=0;row<5;row++)for(let col=0;col<6;col++){
    const t=tiles[row*6+col]
    for(let v=-18;v<=18;v+=.75){
      if(col<5)assert(Math.abs(t.sample(18,v)-tiles[row*6+col+1].sample(-18,v))<1e-7)
      if(row<4)assert(Math.abs(t.sample(v,18)-tiles[(row+1)*6+col].sample(v,-18))<1e-7)
    }
  }
  const [x,z]=landing(seed),col=Math.floor(x/36),row=Math.floor(z/36),tile=tiles[row*6+col]
  assert(shoreDistance(seed,x,z)<-1)
  assert.equal(tile.sample(x-(col*36+18),z-(row*36+18)),.08)
  assert(shoreDistance(seed,0,z)>8&&shoreDistance(seed,216,z)>8)
  assert(shoreDistance(seed,x,0)>8&&shoreDistance(seed,x,180)>8)
  const surfaces=tiles.map((t,i)=>{const cx=(i%6)*36+18,cz=Math.floor(i/6)*36+18;return (x,z)=>t.sample(x-cx,z-cz)})
  const walker=new Walker({collision:tiles.flatMap(t=>t.collision),levels:[],surfaces,travelLimit:500})
  for(let row=0;row<5;row++)for(let col=0;col<6;col++){
    const stop=shoreStop(seed,col,row)
    if(!stop)continue
    const X=col*36+18+stop[0],Z=row*36+18+stop[1],y=tiles[row*6+col].sample(...stop)
    const [a,,b]=walker.resolve(X,Z,y)
    assert(Math.hypot(a-X,b-Z)<1e-6,`Unsafe shore stop in ${col},${row}`)
  }
  const [rx,,rz]=walker.resolve(x,z,.08)
  assert(Math.hypot(rx-x,rz-z)<1e-6,'Landing is obstructed')
  let X=x,Y=.08,Z=z
  for(let i=0;i<80;i++){
    const [a,b,c]=walker.resolve(X+.09,Z,Y)
    if(b>=Y-.44){X=a;Y=b;Z=c}
  }
  assert(X-x<3&&Y>-.3,'Walker must stop at the end of the jetty')
  const waterBoxes=tiles.flatMap(t=>t.collision)
  assert(waterBoxes.some(([a,,b,w,,d])=>{
    const X=x+8
    return shoreDistance(seed,X,z)<-4&&Math.abs(X-a)<w&&Math.abs(z-b)<d
  }),'Open water must have collision')
  assert(tiles.some(t=>t.meshes.some(m=>{for(let i=12;i<m.data.length;i+=stride)if(m.data[i]===FX.pool)return true;return false})))
}
console.log('Lake seams, proxy budget, terrain, water collision, and landing passed')
