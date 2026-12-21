// Open-block upper residential helper: deterministic descriptors, masked old
// shop roofs, coherent groups with seeded per-building offsets, finite
// geometry within pads, full-only collision covered by proxy culling.
import assert from 'node:assert/strict'
import {begin,finish,M,FX} from '../../src/world/geometry.js'
import {world,child} from '../../src/world/v3/seed.js'
import {buildCompoundSpec} from '../../src/world/v3/programs/spec.js'
import {commerceShopLayouts} from '../../src/world/v3/programs/commerce.js'
import {openBlockLayouts,emitOpenBlockUpper} from '../../src/world/v3/programs/open-block.js'

const makeComp=(seed,w,floors,corner,side)=>{
  const node=child(world(seed),'compound','commerce',0)
  const comp={node,id:node.id,kind:'commerce',cohort:seed%6,countyName:'东风',w,d:16.4,padY:0,frontage:120}
  comp.openBlock={id:`${node.id}/open`,seed:(seed*7919+13)>>>0,floors}
  if(corner)comp.corner={id:`${node.id}/corner`,seed:(seed*3571+5)>>>0,side}
  return comp
}
const render=(secs,proxy)=>{
  begin({diagnostics:false})
  for(const sec of secs)emitOpenBlockUpper(sec,proxy)
  return finish()
}
const tris=b=>b.meshes.reduce((n,m)=>n+m.index.length/3,0)
const bytes=b=>b.meshes.reduce((n,m)=>n+m.data.length*4,0)
const inLocalFrame=(sx,sz,hx,hz,c,s,ox,oz,yaw)=>{
  const cy=Math.cos(yaw),sy=Math.sin(yaw)
  const dx=sx-ox,dz=sz-oz
  const lx=dx*cy-dz*sy,lz=dx*sy+dz*cy
  const rc=c*cy+s*sy,rs=s*cy-c*sy
  return {lx,lz,ex:Math.abs(rc)*hx+Math.abs(rs)*hz,ez:Math.abs(rs)*hx+Math.abs(rc)*hz}
}

const toSectionLocal=(sec,x,z)=>{
  const c=Math.cos(sec.syaw),s=Math.sin(sec.syaw)
  const dx=x-sec.sx,dz=z-sec.sz
  return {lx:c*dx-s*dz,lz:s*dx+c*dz}
}
const renderOne=(sec,proxy)=>{
  begin({diagnostics:false})
  emitOpenBlockUpper(sec,proxy)
  return finish()
}
let fullPeak=0,proxyPeak=0,cases=0,sections=0
let gableCount=0,glassVerts=0,litVerts=0,litGlowSum=0,litMin=1,litMax=0
const fronts=new Set(),acSections=[],litTints=new Set()
for(const w of [19.8,22,24.4,27,30.6])for(const corner of [false,true])for(let seed=0;seed<8;seed++){
  for(const floors of [4,5,6]){
    const comp=makeComp(seed,w,floors,corner,seed%2?1:-1)
    const spec=buildCompoundSpec(comp)
    const layouts=commerceShopLayouts(comp,spec).layouts
    const secs=openBlockLayouts(comp,spec,layouts)
    sections+=secs.length
    assert.equal(secs.length,layouts.length)
    assert.deepEqual(secs,openBlockLayouts(comp,spec,layouts),'nondeterministic descriptors')
    const specNo=buildCompoundSpec({...comp,openBlock:undefined})
    assert.deepEqual(openBlockLayouts({...comp,openBlock:undefined},specNo,commerceShopLayouts({...comp,openBlock:undefined},specNo).layouts),[])
    assert.deepEqual(openBlockLayouts(comp,{...spec,kind:'market'},layouts),[])
    for(let i=0;i<secs.length;i++){
      const sec=secs[i],lay=layouts[i]
      assert.equal(sec.w,lay.w)
      assert.equal(sec.sx,lay.sx)
      assert.equal(sec.sz,lay.sz)
      assert.equal(sec.syaw,lay.syaw)
      assert.equal(sec.cornerWing,!!lay.cornerWing)
      assert.equal(sec.floors,floors)
      assert.equal(sec.upperFloors,floors-1)
      assert.ok(sec.baseY===4.394)
      // Front plane fully masks highStreet's old roof crown (max z≈3.92)
      // while staying inside the pad envelope.
      assert.ok(sec.front>=3.94&&sec.back<=-3.594,'shell does not mask old roof')
      assert.ok(sec.households>=1&&sec.households<=2,'households must stay 1-2')
      if(sec.ac)acSections.push(sec)
      fronts.add(sec.front.toFixed(2))
    }
    // Group coherence: shared floors/pitch/mat; seeded facade offsets vary.
    assert.ok(new Set(secs.map(s=>s.upperFloors)).size===1)
    assert.ok(new Set(secs.map(s=>s.pitch)).size===1)
    assert.ok(new Set(secs.map(s=>s.mat)).size===1)
    assert.ok(new Set(secs.map(s=>s.wall)).size>=1)
    assert.ok(secs.every(s=>s.mat!==M.tile),'striped tile palette should be replaced')
    // Gable ends: exposed primary-range ends only, both corner sides supported.
    const normals=secs.filter(s=>!s.cornerWing)
    assert.ok(normals.length>=2,'primary range should have at least two sections')
    const first=normals.reduce((a,b)=>a.sx<b.sx?a:b),last=normals.reduce((a,b)=>a.sx>b.sx?a:b)
    assert.ok(first.gables.includes(-1),'left end gable must be exposed')
    assert.ok(last.gables.includes(1),'right end gable must be exposed')
    for(const sec of secs){
      assert.ok(Array.isArray(sec.gables))
      assert.equal(new Set(sec.gables).size,sec.gables.length)
      for(const g of sec.gables)assert.ok(g===-1||g===1)
      if(sec.cornerWing)assert.equal(sec.gables.length,0,'wing has its own frontage')
      gableCount+=sec.gables.length
    }
    if(corner){
      const side=comp.corner.side
      const near=side>0?last:first,far=side>0?first:last
      assert.ok(near.gables.includes(side),`corner side ${side} primary end gable exposed`)
      assert.ok(far.gables.includes(-side),`opposite side ${-side} primary end gable exposed`)
    }

    const full=render(secs,false),proxy=render(secs,true)
    assert.deepEqual(full,render(secs,false),'nondeterministic full geometry')
    assert.deepEqual(proxy,render(secs,true),'nondeterministic proxy geometry')
    assert.equal(proxy.collision.length,0,'proxy must not add collision')
    assert.equal(proxy.levels.length,0)
    assert.equal(proxy.lights.length,0)
    assert.equal(full.levels.length,0)
    assert.equal(full.lights.length,0)
    assert.equal(full.collision.length,secs.length,'one upper OBB per section')
    // Full upper collision sits above the shop cornice, inside each shop
    // frame and inside the proxy culling volume.
    for(const c of full.collision){
      const [sx,sy,sz,hx,hy,hz,cx,cy]=c
      assert.ok(sy-hy>=comp.padY+2.72-1e-6,`upper solid below culling threshold ${sy-hy}`)
      let covered=false
      for(const lay of layouts){
        const lf=inLocalFrame(sx,sz,hx,hz,cx,cy,lay.sx,lay.sz,lay.syaw)
        if(Math.abs(lf.lx)+lf.ex<=lay.w*.5+.02&&Math.abs(lf.lz)+lf.ez<=3.54+.02)covered=true
      }
      assert.ok(covered,'upper collision outside shop footprint; proxy culling would duplicate it')
    }
    for(const [built,isProxy] of [[full,false],[proxy,true]]){
      for(const mesh of built.meshes)for(let i=0;i<mesh.data.length;i+=16){
        for(let k=0;k<16;k++)assert.ok(Number.isFinite(mesh.data[i+k]),'non-finite vertex')
        const x=mesh.data[i],y=mesh.data[i+1],z=mesh.data[i+2]
        assert.ok(Math.abs(x)<=w*.5+2e-5&&Math.abs(z)<=16.4*.5+2e-5,
          `helper geometry outside pad: ${x},${z}`)
        assert.ok(y>=comp.padY+4.394-1e-4,`helper geometry starts below handoff: ${y}`)
        if(isProxy)assert.ok(Math.round(mesh.data[i+12])!==FX.glass,'proxy must not emit FX.glass above shops')
      }
    }
    // Per-section geometry: gable detail only on exposed ends, neutral cladding
    // and street-facing casements present, non-gable sides stay flush.
    for(const sec of secs){
      const sf=renderOne(sec,false),sp=renderOne(sec,true)
      assert.equal(sp.collision.length,0,'proxy section adds no collision')
      const fullSide={'-1':{max:0,glass:0,clad:0},'1':{max:0,glass:0,clad:0}}
      for(const mesh of sf.meshes)for(let i=0;i<mesh.data.length;i+=16){
        const {lx}=toSectionLocal(sec,mesh.data[i],mesh.data[i+2])
        const side=lx>=0?1:-1,d=fullSide[side],al=Math.abs(lx)
        d.max=Math.max(d.max,al)
        const fx=Math.round(mesh.data[i+12]),mat=Math.round(mesh.data[i+11])
        if(fx===FX.glass&&al>sec.w*.5+.008)d.glass++
        if(mat===M.plaster&&al>sec.w*.5+.005)d.clad++
      }
      const proxySide={'-1':0,'1':0}
      for(const mesh of sp.meshes)for(let i=0;i<mesh.data.length;i+=16){
        const {lx}=toSectionLocal(sec,mesh.data[i],mesh.data[i+2])
        const side=lx>=0?1:-1
        proxySide[side]=Math.max(proxySide[side],Math.abs(lx))
      }
      for(const side of [-1,1]){
        const exposed=sec.gables.includes(side),d=fullSide[side]
        if(exposed){
          assert.ok(d.max>sec.w*.5+.008,`gable ${side} lacks detail`)
          assert.ok(d.max<=sec.w*.5+.30,`gable ${side} protrudes too far: ${d.max-sec.w*.5}`)
          assert.ok(d.glass>0,`gable ${side} lacks street-facing casements`)
          assert.ok(d.clad>0,`gable ${side} lacks neutral cladding`)
          assert.ok(proxySide[side]>sec.w*.5+.01,`proxy gable ${side} lacks windows`)
          assert.ok(proxySide[side]<=sec.w*.5+.025,`proxy gable ${side} protrudes ${proxySide[side]-sec.w*.5}`)
        }else{
          assert.ok(d.max<=sec.w*.5+.035,`non-gable side ${side} protrudes ${d.max-sec.w*.5}`)
          assert.equal(d.glass,0,`non-gable side ${side} has gable glass`)
          assert.ok(proxySide[side]<=sec.w*.5+.005,`proxy non-gable side ${side} protrudes`)
        }
      }
    }
    fullPeak=Math.max(fullPeak,tris(full))
    proxyPeak=Math.max(proxyPeak,tris(proxy))
    assert.ok(tris(proxy)<=260,`helper proxy ${tris(proxy)} triangles`)
    assert.ok(tris(full)<=6000,`helper full ${tris(full)} triangles`)
    assert.ok(bytes(full)<=600*1024,`helper full ${(bytes(full)/1024).toFixed(0)} KiB`)
    // Wall and glass appear at both LODs; full adds laundry/balcony detail.
    const fxs=new Map()
    for(const mesh of full.meshes)for(let i=0;i<mesh.data.length;i+=16){
      const fx=Math.round(mesh.data[i+12]);fxs.set(fx,(fxs.get(fx)||0)+1)
      if(fx===FX.glass){
        glassVerts++
        const glow=mesh.data[i+13]
        if(glow>0){
          litVerts++;litGlowSum+=glow
          litMin=Math.min(litMin,glow);litMax=Math.max(litMax,glow)
          litTints.add(`${Math.round(mesh.data[i+8]*255)},${Math.round(mesh.data[i+9]*255)},${Math.round(mesh.data[i+10]*255)}`)
        }
      }
    }
    assert.ok(fxs.get(FX.wall)>0&&fxs.get(FX.glass)>0)
    cases++
  }
}
assert.ok(fronts.size>=2,'seeded per-building front offsets should vary')
assert.ok(acSections.length>0&&acSections.length<sections*.25,
  `AC should stay rare: ${acSections.length}/${sections} sections`)
assert.ok(proxyPeak<=250,`proxy peak ${proxyPeak}`)
assert.ok(gableCount>0,'gable ends should be decorated')
const litRatio=litVerts/glassVerts,litAvg=litGlowSum/litVerts
assert.ok(litRatio>=.25&&litRatio<=.35,`lit room ratio ${(litRatio*100).toFixed(1)}%`)
assert.ok(litMin>=.85&&litMax<=.95,`lit glow range ${litMin.toFixed(2)}..${litMax.toFixed(2)}`)
assert.ok(litAvg>=.88&&litAvg<=.92,`lit glow average ${litAvg.toFixed(2)}`)
assert.ok(litTints.size>=3,`lit tint variety ${litTints.size}`)
console.log(`open-block passed ${cases} compounds; helper full peak ${fullPeak} tris, proxy peak ${proxyPeak} tris; AC ${acSections.length}/${sections} sections; gables ${gableCount}; lit ${(litRatio*100).toFixed(1)}% @ ${litAvg.toFixed(2)} (${litTints.size} tints)`)
