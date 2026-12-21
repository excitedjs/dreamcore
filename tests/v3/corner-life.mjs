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
import {ecologyInBounds} from '../../src/world/v3/ecology.js'
import {shopLayout,highStreet,thresholdDepth} from '../../src/world/districts/highstreet.js'
import {buildCompoundSpec} from '../../src/world/v3/programs/spec.js'
import {commerceShopLayouts,emitCommerceCompound,emitCornerShopWrap,emitStoreLifeDetails} from '../../src/world/v3/programs/commerce.js'
import {openBlockLayouts} from '../../src/world/v3/programs/open-block.js'
import {emitInfill} from '../../src/world/v3/programs/infill.js'
import {blocksSidewalk,roadRibbonsInBounds,SIDEWALK_W} from '../../src/world/v3/roads.js'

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

// Seed 1998 used to place infill shops directly in front of two L returns.
// Trace each real return door to its actual unblocked sidewalk rail and test
// the emitted infill colliders, independently of other street obstacles.
{
  const root=world(1998),county=countyPlan(root,0,0)
  const pads=compoundsInBounds(root,county.seatU-300,county.seatU+300,county.seatV-300,county.seatV+300)
    .filter(p=>p.id.startsWith(county.id+'/'))
  const {ribbons}=roadRibbonsInBounds(root,county.seatU-330,county.seatU+330,county.seatV-330,county.seatV+330)
  const trunk=ribbons.find(r=>r.id==='trunk/ew/0')
  assert.ok(trunk,'seed 1998 needs the real main street')
  const cross=(a,b)=>a[0]*b[1]-a[1]*b[0]
  const minus=(a,b)=>[a[0]-b[0],a[1]-b[1]]
  function sidewalkDistance(point,normal){
    let nearest=Infinity
    for(let i=1;i<trunk.pts.length;i++)for(const side of [-1,1]){
      const a=trunk.pts[i-1],b=trunk.pts[i]
      if(!(a.isUrban||b.isUrban)||side*(a.nx*normal[0]+a.nv*normal[1])>=-.35||blocksSidewalk(trunk,a,b,side))continue
      const edge=p=>[p.u+side*p.nx*(p.halfW+SIDEWALK_W),p.v+side*p.nv*(p.halfW+SIDEWALK_W)]
      const start=edge(a),segment=minus(edge(b),start),delta=minus(start,point),den=cross(normal,segment)
      if(Math.abs(den)<1e-8)continue
      const run=cross(delta,segment)/den,t=cross(delta,normal)/den
      if(run>0&&t>=0&&t<=1)nearest=Math.min(nearest,run)
    }
    return nearest
  }
  const returns=pads.filter(p=>p.kind==='commerce'&&p.corner)
  assert.ok(returns.some(p=>p.id.includes('/s6:sectors9:oldStreet/'))&&
    returns.some(p=>p.id.includes('/s6:sectors7:newTown/')),'missing the two seed 1998 corner fixtures')
  let rays=0
  for(const p of returns){
    const wing=commerceShopLayouts(p,buildCompoundSpec(p)).layouts.find(l=>l.cornerWing)
    assert.ok(wing,`missing return ${p.id}`)
    // Space released by moving infill must not be reclaimed by wild
    // vegetation. In 1998 a shrub grew through the photo studio paving.
    const eco=ecologyInBounds(root,p.su-36,p.su+36,p.sv-36,p.sv+36,pads)
    for(const q of [...eco.trees,...eco.rocks,...eco.shrubs]){
      const u=q.u-p.su,v=q.v-p.sv
      const x=(u*p.faceV-v*p.faceU)*p.corner.side-p.w/2
      const z=u*p.faceU+v*p.faceV-wing.sz
      assert.ok(x<=0||x>=12||Math.abs(z)>=wing.w/2,`wild growth on return paving ${q.id}`)
    }
    const {centre,door}=shopLayout({...wing.sh,family:wing.sh.family%5})
    const co=Math.cos(wing.syaw),si=Math.sin(wing.syaw)
    const normal=[co*p.faceU+si*p.faceV,co*p.faceV-si*p.faceU]
    const obstacles=pads.filter(q=>q.kind==='infill'&&Math.hypot(q.su-p.su,q.sv-p.sv)<35).map(q=>{
      begin({diagnostics:false})
      emitInfill(0,0,q,buildCompoundSpec(q),0,false)
      return {q,boxes:finish().collision}
    })
    for(const fraction of [-.3,-.15,0,.15,.3]){
      const left=centre+fraction*door
      const x=wing.sx+co*left+si*thresholdDepth,z=wing.sz-si*left+co*thresholdDepth
      const start=[p.su+p.faceV*x+p.faceU*z,p.sv-p.faceU*x+p.faceV*z]
      const run=sidewalkDistance(start,normal)
      assert.ok(run>.4&&run<14,`return must face a real sidewalk ${p.id}`)
      for(const {q,boxes} of obstacles)for(let distance=.1;distance<run;distance+=.025){
        const u=start[0]+normal[0]*distance-q.su,v=start[1]+normal[1]*distance-q.sv
        const lx=u*q.faceV-v*q.faceU,lz=u*q.faceU+v*q.faceV
        for(const [bx,by,bz,hw,hh,hd,c,s] of boxes){
          if(p.padY+1<=by-hh||p.padY+1>=by+hh)continue
          const dx=lx-bx,dz=lz-bz,xx=c*dx-s*dz,zz=s*dx+c*dz
          const gapX=Math.max(0,Math.abs(xx)-hw),gapZ=Math.max(0,Math.abs(zz)-hd)
          assert.ok(Math.hypot(gapX,gapZ)>=.255,
            `infill ${q.id} blocks return ${p.id} at ${distance.toFixed(2)}m`)
        }
      }
      rays++
    }
  }
  assert.ok(rays>=10,'return approach coverage must not be vacuous')
}
console.log(`corner life PASS — ${corners} real L corners, ${seed731} on seed 731, AC ${air}/${sections} sections`)
