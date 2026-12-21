// Check commerce geometry and deterministic shop layouts independently of zoning.
import assert from 'node:assert/strict'
import atlas from '../../assets/atlas.json' with {type:'json'}
import {begin,finish,M,FX} from '../../src/world/geometry.js'
import {plateUV} from '../../src/world/plates.js'
import {shopSilhouette} from '../../src/world/districts/highstreet.js'
import {world,child} from '../../src/world/v3/seed.js'
import {buildCompoundSpec} from '../../src/world/v3/programs/spec.js'
import {commerceShopLayouts,emitCommerceCompound} from '../../src/world/v3/programs/commerce.js'

function checkFoundation(built,w,d,proxy,{yaw=0,padY=0,lx=0,lz=0}={}){
  const faces=new Map([['front',new Set()],['rear',new Set()],['left',new Set()],['right',new Set()]])
  const near=(a,b)=>Math.abs(a-b)<1e-4
  const c=Math.cos(yaw),s=Math.sin(yaw)
  for(const {data} of built.meshes)for(let i=0;i<data.length;i+=16){
    const dx=data[i]-lx,dz=data[i+2]-lz,x=c*dx-s*dz,z=s*dx+c*dz,y=data[i+1]-padY
    const nx=c*data[i+3]-s*data[i+5],nz=s*data[i+3]+c*data[i+5],ny=data[i+4]
    if(y<-.001)assert.ok(Math.abs(x)<=w/2+1e-4&&Math.abs(z)<=d/2+1e-4,
      `foundation/apron extends outside ${w}x${d}: ${x},${y},${z}`)
    if(near(Math.abs(x),w/2)&&near(Math.abs(z),d/2)&&near(y,0))
      assert.ok(ny<.99,'nominal foundation must not emit a horizontal cap')
    if(near(Math.abs(x),w/2)&&near(Math.abs(z),d/2)&&near(y,.004))
      assert.ok(ny<.99,'old terrace surface remains')
    if(!(near(y,0)||near(y,-1.5))||!near(Math.abs(x),w/2)||!near(Math.abs(z),d/2))continue
    const key=nz>.99?'front':nz<-.99?'rear':nx>.99?'right':nx<-.99?'left':null
    if(key)faces.get(key).add(`${Math.sign(x)},${Math.sign(z)},${near(y,0)?'top':'bottom'}`)
  }
  for(const [face,vertices] of faces)assert.equal(vertices.size,4,`missing retaining face ${face}`)
  if(proxy)assert.equal(built.levels.length,0,'proxy must not add ground support')
  else assert.ok(built.levels.some(b=>near(b[0],lx)&&near(b[1],padY)&&near(b[2],lz)&&
    near(b[3],w/2)&&near(b[4],d/2)),'missing nominal walkable support')
}

// A streaming transition must keep the same shop name, roof profile and
// occupied upper floors. Inspect emitted vertices in each storefront's frame.
let ridges=0,sheds=0
function checkFacade(mesh,{sh,sx,sz,syaw},proxy){
  const {bays,ridge,shed}=shopSilhouette(sh)
  const [u,v,U,V]=atlas[sh.sign]??plateUV[sh.sign]
  const c=Math.cos(syaw),s=Math.sin(syaw)
  const signs=new Set()
  let front=0,rear=0,roof=0
  for(const {data:d} of mesh.meshes)for(let i=0;i<d.length;i+=16){
    const dx=d[i]-sx,dz=d[i+2]-sz,x=c*dx-s*dz,z=s*dx+c*dz,y=d[i+1]
    if(Math.abs(x)>sh.width/2+.001)continue
    if(d[i+11]===M.print&&d[i+12]===FX.neon&&z>3.5&&z<3.9&&d[i+5]>.99){
      const a=d[i+6],b=d[i+7]
      if(Math.min(Math.abs(a-u),Math.abs(a-U))<1e-5&&Math.min(Math.abs(b-v),Math.abs(b-V))<1e-5)
        signs.add([a,b].join(','))
    }
    if(proxy&&d[i+12]===FX.glass&&y>4.22){
      if(z>3.5)front++
      if(z< -3.5)rear++
    }
    if(ridge&&d[i+11]===M.roof&&Math.abs(y-ridge)<.001&&Math.abs(z)<.001&&
      Math.abs(Math.abs(x)-(sh.width/2-.05))<.001)roof++
    if(shed&&d[i+11]===M.iron&&Math.abs(y-(shed.y+shed.h+.424))<.001&&
      Math.abs(z-(shed.front-2.751))<.001&&Math.abs(x-(shed.x+shed.w/2+.292))<.001)roof++
  }
  const label=sh.sign+' '+(proxy?'far':'near')
  assert.equal(signs.size,4,label+' fascia')
  if(ridge||shed)assert.ok(roof>0,label+' roof')
  if(proxy){
    if(ridge)ridges++
    if(shed)sheds++
    assert.equal(front,4*bays*(sh.levels-1),label+' front glazing')
    assert.equal(rear,4*bays*(sh.levels-1),label+' rear glazing')
  }
}
let maxFull=0,maxProxy=0,maxMarketProxy=0
for(const kind of ['commerce','market'])for(const w of [19.8,22,24.4,27,30.6])for(let seed=0;seed<12;seed++){
  const node=child(world(seed),'compound',kind,0)
  const comp={node,id:node.id,kind,cohort:seed%6,countyName:'东风',w,d:16.4,padY:0}
  if(kind==='commerce')comp.frontage=seed%2?'urban/cross/0/0/120/0':120
  const spec=buildCompoundSpec(comp)
  assert.deepEqual(spec,buildCompoundSpec(comp))
  assert.equal(spec.shops.length,w>=22?3:2)
  assert.equal(new Set(spec.shops.map(s=>s.sign)).size,spec.shops.length)
  const {totalW,layouts}=commerceShopLayouts(comp,spec)
  assert.ok(totalW<=w-.8)
  for(const sh of layouts)assert.ok(sh.w>=5)
  for(const proxy of [false,true]){
    begin({diagnostics:false})
    emitCommerceCompound(0,0,comp,spec,0,proxy)
    const mesh=finish()
    checkFoundation(mesh,w,comp.d,proxy)
    for(const layout of layouts)checkFacade(mesh,layout,proxy)
    const triangles=mesh.meshes.reduce((n,m)=>n+m.index.length/3,0)
    if(proxy){
      maxProxy=Math.max(maxProxy,triangles)
      if(kind==='market'){
        maxMarketProxy=Math.max(maxMarketProxy,triangles)
        const threshold=[]
        for(const {data} of mesh.meshes)for(let i=0;i<data.length;i+=16)
          if(data[i+11]===M.floor&&Math.abs(data[i+1]-.092)<.001&&
            Math.abs(data[i+2]-.464)<=.625)threshold.push(data[i])
        assert.ok(threshold.some(x=>Math.abs(x+totalW/2)<.001)&&
          threshold.some(x=>Math.abs(x-totalW/2)<.001),
          `market proxy lacks continuous shop threshold: width ${w}, seed ${seed}`)
      }
      assert.equal(mesh.collision.length,0)
    }
    else {
      maxFull=Math.max(maxFull,triangles);assert.ok(mesh.collision.length>0)
      assert.ok(mesh.levels.every(b=>b[1]>=-.001),'old lowered apron support remains')
      for(const {sh,sx,sz,syaw} of layouts){
        const tx=sx+Math.sin(syaw)*3.064,tz=sz+Math.cos(syaw)*3.064
        assert.ok(mesh.levels.some(b=>Math.abs(b[0]-tx)<1e-5&&Math.abs(b[1]-.092)<1e-5&&
          Math.abs(b[2]-tz)<1e-5&&Math.abs(b[3]-(sh.width-1.22)/2)<1e-5&&
          Math.abs(b[4]-1.248/2)<1e-5),'missing shop threshold support')
      }
    }
  }
}
// Civic shops share the foundation contract at their fixed 23.2 x 14.8 pad.
for(const proxy of [false,true])for(let seed=0;seed<6;seed++){
  const node=child(world(seed),'compound','civicShop',0)
  const comp={node,id:node.id,kind:'civicShop',cohort:seed%6,countyName:'东风',w:23.2,d:14.8,padY:0}
  begin({diagnostics:false});emitCommerceCompound(0,0,comp,buildCompoundSpec(comp),0,proxy)
  checkFoundation(finish(),comp.w,comp.d,proxy)
}
for(const kind of ['commerce','market','civicShop'])for(const proxy of [false,true]){
  const node=child(world(42),'compound',kind,0),w=kind==='civicShop'?23.2:24.4,d=kind==='civicShop'?14.8:16.4
  const comp={node,id:node.id,kind,cohort:2,countyName:'东风',w,d,padY:3.2}
  begin({diagnostics:false});emitCommerceCompound(12,-9,comp,buildCompoundSpec(comp),.71,proxy)
  checkFoundation(finish(),w,d,proxy,{yaw:.71,padY:comp.padY,lx:12,lz:-9})
}
assert.ok(ridges>0&&sheds>0,'exercise both tiled ridges and rooftop extensions')
assert.ok(maxFull*4<250000,`four full compounds: ${maxFull*4} triangles`)
assert.ok(maxProxy*4<3500,`four proxy compounds: ${maxProxy*4} triangles`)
assert.ok(maxMarketProxy<=300,`market proxy exceeded 300 triangles: ${maxMarketProxy}`)
console.log(`isolated commerce/market passed; max per compound full=${maxFull}, proxy=${maxProxy} triangles`)

// Both sides of the market arch read correctly from their own approach.
for(const yaw of [0,Math.PI/2,Math.PI,3*Math.PI/2])for(const proxy of [false,true]){
  const node=child(world(731),'compound','market',0)
  const comp={node,id:node.id,kind:'market',cohort:3,countyName:'东风',w:24.4,d:16.4,padY:0}
  const spec=buildCompoundSpec(comp)
  begin({diagnostics:false})
  emitCommerceCompound(0,0,comp,spec,yaw,proxy)
  const built=finish(), c=Math.cos(yaw),s=Math.sin(yaw)
  for(const [side,z] of [['front',7.76],['back',7.44]]){
    const vertices=[]
    for(const m of built.meshes){
      const d=m.data
      for(let i=0;i<d.length;i+=16){
        const x=c*d[i]-s*d[i+2], zz=s*d[i]+c*d[i+2]
        const nx=c*d[i+3]-s*d[i+5],nz=s*d[i+3]+c*d[i+5]
        if(Math.abs(zz-z)<.002&&Math.abs(Math.abs(x)-1.7)<.002&&Math.abs(d[i+1]-3.24)<.002&&Math.round(d[i+11])===M.print)
          vertices.push({x,u:d[i+6],nx,nz})
      }
    }
    assert.equal(vertices.length,2,`${side} arch plate vertices at yaw ${yaw}`)
    vertices.sort((a,b)=>a.x-b.x)
    assert.ok(side==='front'?vertices[0].u<vertices[1].u:vertices[0].u>vertices[1].u,`${side} arch plate mirrored`)
    for(const v of vertices)assert.ok(Math.abs(v.nx)<.01&&(side==='front'?v.nz>.99:v.nz<-.99),`${side} plate faces wrong way`)
  }
}

// Laundry hangs clear of the pad, with two grounded supports outside solid geometry.
for(const w of [19.8,22,24.4,27,30.6])for(let seed=0;seed<12;seed++){
  const node=child(world(seed),'compound','commerce',0)
  const comp={node,id:node.id,kind:'commerce',cohort:seed%6,countyName:'东风',w,d:16.4,padY:0}
  const spec=buildCompoundSpec(comp), storeX=w/2-5, angle=.08
  begin({diagnostics:false})
  emitCommerceCompound(0,0,comp,spec,0,false)
  const built=finish(),cloth=[]
  for(const m of built.meshes){
    const d=m.data
    for(let i=0;i<d.length;i+=16)
      if(Math.round(d[i+12])===FX.cloth&&Math.abs(d[i]-storeX)<1.9&&Math.abs(d[i+2]+2.6)<.36&&d[i+1]<2.3)cloth.push([d[i],d[i+1],d[i+2]])
  }
  assert.ok(cloth.length>0,`Missing rear laundry at width ${w}, seed ${seed}`)
  assert.ok(Math.min(...cloth.map(v=>v[1]))>.5,`Laundry touches paving at width ${w}, seed ${seed}`)
  for(const [x,y,z] of cloth)for(const b of built.collision){
    const dx=x-b[0],dz=z-b[2],bx=dx*b[6]-dz*b[7],bz=dx*b[7]+dz*b[6]
    assert.ok(!(Math.abs(bx)<b[3]&&Math.abs(bz)<b[5]&&Math.abs(y-b[1])<b[4]),`Laundry intersects a solid at width ${w}, seed ${seed}`)
  }
  for(const x of [-1.6,1.6]){
    const px=storeX+Math.cos(angle)*x,pz=-2.6-Math.sin(angle)*x
    const ends=new Set()
    for(const m of built.meshes){
      const d=m.data
      for(let i=0;i<d.length;i+=16){
        if(Math.round(d[i+11])!==M.iron||Math.abs(d[i]-px)>.06||Math.abs(d[i+2]-pz)>.06)continue
        if(Math.abs(d[i+1])<.001)ends.add('bottom')
        if(Math.abs(d[i+1]-2.25)<.001)ends.add('top')
      }
    }
    assert.deepEqual([...ends].sort(),['bottom','top'],`Laundry support missing at width ${w}, seed ${seed}`)
    assert.ok(built.levels.some(b=>{
      const dx=px-b[0],dz=pz-b[2],bx=dx*b[5]-dz*b[6],bz=dx*b[6]+dz*b[5]
      return Math.abs(b[1])<.01&&Math.abs(bx)<b[3]&&Math.abs(bz)<b[4]
    }),`Laundry pole lacks ground support at width ${w}, seed ${seed}`)
    for(const b of built.collision){
      const dx=px-b[0],dz=pz-b[2],bx=dx*b[6]-dz*b[7],bz=dx*b[7]+dz*b[6]
      const overlaps=Math.abs(bx)<b[3]+.035&&Math.abs(bz)<b[5]+.035&&b[1]-b[4]<2.25&&b[1]+b[4]>0
      assert.ok(!overlaps,`Laundry support intersects a solid at width ${w}, seed ${seed}`)
    }
  }
}
console.log('Market plate orientation and raised rear laundry checks passed')
