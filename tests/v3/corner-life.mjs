// Real L-shaped commercial corners: both shop fronts, clear doors, one owner
// and an in-pad perpendicular return under arbitrary survey orientation.
import assert from 'node:assert/strict'
import atlas from '../../assets/atlas.json' with {type:'json'}
import {begin,finish,local,lod,seeded} from '../../src/world/geometry.js'
import {plateUV} from '../../src/world/plates.js'
import {world} from '../../src/world/v3/seed.js'
import {countyPlan} from '../../src/world/v3/county.js'
import {nextCounty} from '../../src/world/v3/settlements.js'
import {streetV} from '../../src/world/v3/alignment.js'
import {compoundsInBounds} from '../../src/world/v3/zoning.js'
import {shopLayout,highStreet} from '../../src/world/districts/highstreet.js'
import {buildCompoundSpec} from '../../src/world/v3/programs/spec.js'
import {commerceShopLayouts,emitCommerceCompound,emitCornerShopWrap,emitStoreLifeDetails} from '../../src/world/v3/programs/commerce.js'
import {openBlockLayouts} from '../../src/world/v3/programs/open-block.js'

let corners=0,seed731=0,sections=0,air=0
for(const [seed,neighbor] of [[0,false],[42,false],[731,false],[5435,false],[42,true]]){
  const root=world(seed),k=neighbor?nextCounty(root,0,0,1):0,c=countyPlan(root,k,0)
  const pads=compoundsInBounds(root,c.seatU-500,c.seatU+400,c.seatV-500,c.seatV+500)
    .filter(p=>p.id.startsWith(c.id+'/')&&p.corner)
  assert.ok(pads.length>=2,`missing real corners ${seed}/${k}`)
  for(const p of pads){
    assert.equal(p.kind,'commerce')
    assert.ok(p.openBlock&&p.openBlock.floors>=4&&p.openBlock.floors<=6)
    assert.ok(Math.abs(p.corner.side)===1)
    const spec=buildCompoundSpec(p), layouts=commerceShopLayouts(p,spec).layouts
    const upper=openBlockLayouts(p,spec,layouts)
    assert.equal(upper.length,layouts.length,'every shop wing needs a residential upper section')
    for(const section of upper){
      assert.equal(section.floors,p.openBlock.floors)
      assert.ok(section.households>=1&&section.households<=2)
      assert.ok(section.roofY>section.baseY+(section.floors-1)*2.7)
      sections++;if(section.ac)air++
    }
    const wings=layouts.filter(l=>l.cornerWing)
    assert.equal(wings.length,1,`one return wing on ${p.id}`)
    const wing=wings[0], sh=wing.sh
    begin({diagnostics:false})
    lod(1,()=>{emitCornerShopWrap(p,layouts);emitStoreLifeDetails(p,spec)})
    const added=finish(),addedBytes=added.meshes.reduce((n,m)=>n+m.data.length/16*65+m.index.byteLength,0)
    assert.ok(addedBytes<.20*1024*1024,`corner street detail ${addedBytes} bytes`)
    assert.equal(added.collision.length,0)
    for(const {data} of added.meshes)for(let i=0;i<data.length;i+=16)
      assert.ok(Math.abs(data[i])<=p.w/2+.001&&Math.abs(data[i+2])<=p.d/2+.001,
        `corner street detail outside pad ${p.id}`)
    const returnUpper=upper.find(section=>section.cornerWing)
    const bounds=section=>{
      const co=Math.cos(section.syaw),si=Math.sin(section.syaw)
      const x=section.sx+si*section.cz,z=section.sz+co*section.cz
      const ex=(Math.abs(co)*section.w+Math.abs(si)*section.d)/2
      const ez=(Math.abs(si)*section.w+Math.abs(co)*section.d)/2
      return [x-ex,x+ex,z-ez,z+ez]
    }
    const a=bounds(returnUpper)
    assert.ok(upper.some(section=>{
      if(section.cornerWing)return false
      const b=bounds(section)
      return Math.min(a[1],b[1])-Math.max(a[0],b[0])>0&&
        Math.min(a[3],b[3])-Math.max(a[2],b[2])>0&&
        Math.abs(returnUpper.pitch-section.pitch)<1e-9&&Math.abs(returnUpper.roofY-section.roofY)<.2
    }),`upper wings do not meet at a shared roof line ${p.id}`)
    assert.ok(layouts.filter(l=>!l.cornerWing).length>=2,'primary street needs shop fronts')
    assert.equal(wing.w,6)
    assert.ok(Math.abs(Math.abs(wing.syaw)-Math.PI/2)<1e-10)
    assert.ok(sh.sign&&sh.variant)
    // The return's body touches the primary wing at the inside elbow.
    assert.ok(Math.abs((wing.sz+wing.w/2)-(2.2-3.5))<.08,'separated L wings')

    const door=shopLayout({...sh,family:sh.family%5}),ct=Math.cos(wing.syaw),st=Math.sin(wing.syaw)
    const localPoint=(x,z)=>[wing.sx+ct*x+st*z,wing.sz-st*x+ct*z]
    const surveyPoint=(x,z)=>[p.su+p.faceV*x+p.faceU*z,p.sv-p.faceU*x+p.faceV*z]
    const [x,z]=localPoint(door.centre,3.6),[u,v]=surveyPoint(x,z)
    const slope=(streetV(root,0,u+1,120)-streetV(root,0,u-1,120))/2
    const delta=(streetV(root,0,u,120)-v)/Math.hypot(1,slope)
    const fu=p.faceV*st+p.faceU*ct,fv=-p.faceU*st+p.faceV*ct
    assert.ok(delta*fv>0,`return wing faces away from main street ${p.id}`)
    assert.ok(Math.abs(delta)-4.2>1.2&&Math.abs(delta)-4.2<15,`return sidewalk setback ${p.id}`)
    assert.ok(Math.abs(Math.hypot(fu,fv)-1)<1e-9)

    // Isolated real wing, including roofs, signage and stock, stays inside
    // the one pad for both full and proxy streaming.
    begin({diagnostics:false})
    local(wing.sx,0,wing.sz,wing.syaw,()=>seeded(sh.seed,()=>highStreet({
      width:sh.width,levels:sh.levels,style:sh.style,sign:sh.sign,variant:sh.variant,family:sh.family%5,seed:sh.seed,
    })))
    const isolated=finish()
    for(const {data} of isolated.meshes)for(let i=0;i<data.length;i+=16)
      assert.ok(Math.abs(data[i])<=p.w/2+1e-3&&Math.abs(data[i+2])<=p.d/2+1e-3,
        `corner wing mesh outside its pad ${p.id}`)

    begin({diagnostics:false});emitCommerceCompound(0,0,p,spec,0,false)
    const full=finish()
    const main=layouts.filter(l=>!l.cornerWing)
    const edge=p.corner.side>0?main.at(-1):main[0]
    const wallX=edge.sx+p.corner.side*(edge.sh.width/2-.052+.02)
    const [au,av,aU,aV]=atlas[edge.sh.sign]??plateUV[edge.sh.sign]
    let wallSign=0
    for(const {data} of full.meshes)for(let i=0;i<data.length;i+=16){
      if(Math.abs(data[i]-wallX)<.002&&data[i+3]*p.corner.side>.99&&
        Math.min(Math.abs(data[i+6]-au),Math.abs(data[i+6]-aU))<1e-5&&
        Math.min(Math.abs(data[i+7]-av),Math.abs(data[i+7]-aV))<1e-5)wallSign++
    }
    assert.ok(wallSign>=4,`missing signed shop wrap on ${p.id}`)
    for(const {data} of full.meshes)for(const n of data)assert.ok(Number.isFinite(n),`non-finite full vertex ${p.id}`)
    const fullTop=Math.max(...full.meshes.map(({data})=>{
      let top=-Infinity;for(let i=1;i<data.length;i+=16)top=Math.max(top,data[i]);return top
    }))
    assert.ok(fullTop>=p.padY+Math.min(...upper.map(a=>a.roofY))-.05,'missing residential upper floors')
    // Sample the centre of each doorway through the shop threshold and past
    // the awning; use real full-detail colliders, with a Walker-sized radius.
    for(const l of layouts){
      const d=shopLayout({...l.sh,family:l.sh.family%5}),a=Math.cos(l.syaw),b=Math.sin(l.syaw)
      for(const along of [3,3.5,4,4.5,5]){
        const X=l.sx+a*d.centre+b*along,Z=l.sz-b*d.centre+a*along,Y=p.padY+1
        const blocked=full.collision.some(box=>{
          const dx=X-box[0],dz=Z-box[2],bx=dx*box[6]-dz*box[7],bz=dx*box[7]+dz*box[6]
          return Math.abs(bx)<box[3]+.26&&Math.abs(bz)<box[5]+.26&&Y>box[1]-box[4]&&Y<box[1]+box[4]
        })
        assert.ok(!blocked,`blocked ${l.cornerWing?'return':'primary'} doorway ${p.id}`)
      }
    }
    begin({diagnostics:false});emitCommerceCompound(0,0,p,spec,0,true)
    const proxy=finish()
    assert.equal(proxy.collision.length,0)
    for(const {data} of proxy.meshes)for(const n of data)assert.ok(Number.isFinite(n),`non-finite proxy vertex ${p.id}`)
    const proxyTop=Math.max(...proxy.meshes.map(({data})=>{
      let top=-Infinity;for(let i=1;i<data.length;i+=16)top=Math.max(top,data[i]);return top
    }))
    assert.ok(proxyTop>=p.padY+Math.min(...upper.map(a=>a.roofY))-.05,'missing proxy upper floors')
    assert.ok(proxy.meshes.reduce((n,m)=>n+m.index.length/3,0)<1300,`corner proxy too large ${p.id}`)
    corners++;if(seed===731)seed731++
  }
}
assert.ok(seed731>=2&&corners>=10,'insufficient real corner coverage')
assert.ok(air<sections*.5,`AC is too frequent: ${air}/${sections} sections`)
console.log(`corner life PASS — ${corners} real L corners, ${seed731} on seed 731, AC ${air}/${sections} sections`)
