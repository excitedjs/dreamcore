// Independent morphology audit of the planned commercial centre. Run with
// COMMERCIAL_BASELINE=1 to print the same measurements without enforcing the
// target thresholds while a zoning change is being developed.
// Baseline before the diamond refactor: all nine fixtures had zero primary
// storefronts on either cross arm, versus 98–152 m on each main-street arm.
// Its initial gate-slab-only home-width shares ranged 66–89% / 23–46% /
// 0–42%; the current audit measures each court's full frontage instead.
import assert from 'node:assert/strict'
import {world} from '../../src/world/v3/seed.js'
import {begin,finish} from '../../src/world/geometry.js'
import {countyPlan} from '../../src/world/v3/county.js'
import {nextCounty,settlementRank} from '../../src/world/v3/settlements.js'
import {townPlan} from '../../src/world/v3/plan.js'
import {streetV,crossStation} from '../../src/world/v3/alignment.js'
import {roadAt,urbanRoads} from '../../src/world/v3/roads.js'
import {compoundsInBounds} from '../../src/world/v3/zoning.js'
import {buildCompoundSpec} from '../../src/world/v3/programs/spec.js'
import {commerceShopLayouts,emitCommerceCompound} from '../../src/world/v3/programs/commerce.js'
import {shopLayout} from '../../src/world/districts/highstreet.js'

const baseline=process.env.COMMERCIAL_BASELINE==='1'
const failures=[]
function requireTarget(ok,message){if(!ok)failures.push(message)}
const sum=(a,fn)=>a.reduce((n,x)=>n+fn(x),0)
const round=x=>Math.round(x*10)/10

function marketNear(root){
  for(let d=1;d<=8;d++)for(const k of [-d,d])if(settlementRank(root,k,0)==='market')return k
  throw new Error('market fixture is missing')
}

// Use a real through intersection, not the nearest projected point on a
// crossing which ends at the main street. Do not infer it from pad density.
function throughCentre(root,k,j,c,plan,roads){
  const main=plan.streets.find(s=>s.v===120)
  if(!main)return null
  const pairs=[]
  for(const low of roads.crossings)for(const high of roads.crossings){
    if(low.bridge||high.bridge||low.to!==120||high.from!==120||Math.abs(low.endU-high.u)>1e-6)continue
    const u=(low.endU+high.u)/2
    if(u-main.lo<30||main.hi-u<30)continue
    pairs.push({u,v:streetV(root,j,u,120),low,high})
  }
  pairs.sort((a,b)=>Math.abs(a.u-c.seatU)-Math.abs(b.u-c.seatU)||a.u-b.u)
  return pairs[0]??null
}

// Work in the actual frontage frame. A classified shop must face its own
// street, close enough for its ground floor to be read from that street.
function frontageOf(root,j,p,crosses){
  const c=typeof p.frontage==='string'?crosses.get(p.frontage):null
  if(typeof p.frontage==='string'&&!c)return null
  if(!c&&!Number.isFinite(p.frontage))return null
  let u,v,tu,tv,half
  if(c){
    const station=crossStation(c,p.sv), inv=1/Math.hypot(1,station.du)
    u=station.u;v=p.sv;tu=station.du*inv;tv=inv;half=c.halfW
  }else{
    u=p.su;v=streetV(root,j,u,p.frontage)
    const slope=(streetV(root,j,u+1,p.frontage)-streetV(root,j,u-1,p.frontage))/2
    const inv=1/Math.hypot(1,slope)
    tu=inv;tv=slope*inv;half=p.frontage===120?4.2:2.6
  }
  const nu=-tv,nv=tu,side=(p.su-u)*nu+(p.sv-v)*nv
  const toward=-(p.faceU*nu+p.faceV*nv)*Math.sign(side)
  const rightU=p.faceV,rightV=-p.faceU
  const radius=(p.w*Math.abs(rightU*nu+rightV*nv)+p.d*Math.abs(p.faceU*nu+p.faceV*nv))/2
  const setback=Math.abs(side)-radius-half
  if(!(toward>.8&&setback>.5&&setback<15))return null
  return {u,v,tu,tv,side:Math.sign(side),cross:c}
}

// Intersect a line segment with an oriented pad rectangle. A whole pad is
// treated as opaque, so this is a conservative visibility estimate (courts
// and school yards may in reality admit a view). The target's own pad is not
// an occluder. Check actual generated shop-front locations, not pad centres.
function blocksView(a,b,p){
  const x0=(a.u-p.su)*p.faceV-(a.v-p.sv)*p.faceU
  const z0=(a.u-p.su)*p.faceU+(a.v-p.sv)*p.faceV
  const dx=(b.u-a.u)*p.faceV-(b.v-a.v)*p.faceU
  const dz=(b.u-a.u)*p.faceU+(b.v-a.v)*p.faceV
  let lo=0,hi=1
  for(const [x,d,extent] of [[x0,dx,p.w/2],[z0,dz,p.d/2]]){
    if(Math.abs(d)<1e-12){if(Math.abs(x)>=extent)return false;continue}
    const x1=(-extent-x)/d,x2=(extent-x)/d
    lo=Math.max(lo,Math.min(x1,x2));hi=Math.min(hi,Math.max(x1,x2))
    if(lo>=hi)return false
  }
  return hi>0.001&&lo<0.999
}

function overlaps(a,b){
  const axes=p=>[[p.faceV,-p.faceU],[p.faceU,p.faceV]]
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]
  const aa=axes(a),bb=axes(b),delta=[b.su-a.su,b.sv-a.sv]
  for(const axis of [...aa,...bb]){
    const extent=(p,basis)=>(p.w*Math.abs(dot(axis,basis[0]))+p.d*Math.abs(dot(axis,basis[1])))/2
    if(Math.abs(dot(delta,axis))>=extent(a,aa)+extent(b,bb)-1e-6)return false
  }
  return true
}
function roadClearance(root,p){
  let min=Infinity
  const sample=(x,z)=>{
    const u=p.su+p.faceV*x+p.faceU*z,v=p.sv-p.faceU*x+p.faceV*z
    const road=roadAt(root,u,v)
    if(road.kind!=='none')min=Math.min(min,road.dist-road.halfW)
  }
  for(let i=0;i<=Math.ceil(p.w*2);i++)for(const z of [-p.d/2,p.d/2])
    sample(-p.w/2+p.w*i/Math.ceil(p.w*2),z)
  for(let i=0;i<=Math.ceil(p.d*2);i++)for(const x of [-p.w/2,p.w/2])
    sample(x,-p.d/2+p.d*i/Math.ceil(p.d*2))
  return min
}
const visibilityFixture={su:5,sv:0,faceU:0,faceV:1,w:2,d:2}
assert.ok(blocksView({u:0,v:0},{u:10,v:0},visibilityFixture))
assert.ok(!blocksView({u:0,v:3},{u:10,v:3},visibilityFixture))
assert.ok(overlaps(visibilityFixture,{...visibilityFixture,su:6}))
assert.ok(!overlaps(visibilityFixture,{...visibilityFixture,su:8}))
function layoutFrame(p,l){
  const s=Math.sin(l.syaw),c=Math.cos(l.syaw)
  return {su:p.su+p.faceV*l.sx+p.faceU*l.sz,sv:p.sv-p.faceU*l.sx+p.faceV*l.sz,
    faceU:p.faceV*s+p.faceU*c,faceV:-p.faceU*s+p.faceV*c,w:l.w,d:7}
}
function visibleFrom(centre,p,layouts,pads,allLayouts){
  for(const l of layouts)for(const x of [-.3*l.w,0,.3*l.w]){
    const {sx,sz,syaw}=l
    const lx=sx+Math.cos(syaw)*x+Math.sin(syaw)*3.5
    const lz=sz-Math.sin(syaw)*x+Math.cos(syaw)*3.5
    const target={u:p.su+p.faceV*lx+p.faceU*lz,v:p.sv-p.faceU*lx+p.faceV*lz}
    if(!pads.some(q=>q.id!==p.id&&blocksView(centre,target,q))&&
      !allLayouts.some(q=>q!==l&&blocksView(centre,target,layoutFrame(p,q))))return true
  }
  return false
}

// Probe real emitted shop colliders, including every return-wing entrance.
// Each ray samples the doorway and the forecourt with Walker's body radius.
function clearShopDoors(p,spec,layouts){
  begin({diagnostics:false})
  emitCommerceCompound(0,0,p,spec,0,false)
  const built=finish()
  for(const l of layouts){
    const d=shopLayout({...l.sh,family:l.sh.family%5}),a=Math.cos(l.syaw),b=Math.sin(l.syaw)
    for(const z of [3,3.5,4,4.5,5]){
      const x=l.sx+a*d.centre+b*z,v=l.sz-b*d.centre+a*z,y=p.padY+1
      const blocked=built.collision.some(box=>{
        const dx=x-box[0],dz=v-box[2],bx=dx*box[6]-dz*box[7],bz=dx*box[7]+dz*box[6]
        return Math.abs(bx)<box[3]+.26&&Math.abs(bz)<box[5]+.26&&y>box[1]-box[4]&&y<box[1]+box[4]
      })
      if(blocked)return false
    }
  }
  return true
}

const outerHighStreet={shops:0,homes:0}
function audit(seed,k,j,expected){
  const root=world(seed),rank=settlementRank(root,k,j),c=countyPlan(root,k,j),plan=townPlan(root,k,j)
  assert.equal(rank,expected,`fixture ${seed}/${k}/${j} rank changed`)
  const roads=urbanRoads(root,k,j,plan),centre=throughCentre(root,k,j,c,plan,roads)
  if(!centre){requireTarget(false,`${seed}/${k}/${j}: missing through crossroads`);return}
  const bounds=[c.seatU-550,c.seatU+550,c.seatV-550,c.seatV+550]
  const pads=compoundsInBounds(root,...bounds).filter(p=>p.id.startsWith(c.id+'/'))
  const courts=new Map()
  for(const p of pads)if(p.court){
    if(!courts.has(p.court.id))courts.set(p.court.id,[])
    courts.get(p.court.id).push(p)
  }
  if(rank==='county')for(const kind of ['school','hospital','factory'])
    requireTarget(pads.some(p=>p.large&&p.kind===kind),`${seed}/${k}/${j}: missing large ${kind} anchor`)
  for(const p of pads.filter(p=>p.kind==='commerce'||p.kind==='market')){
    assert.ok(p.w>0&&p.d>0&&Number.isFinite(p.su)&&Number.isFinite(p.sv)&&
      Math.abs(Math.hypot(p.faceU,p.faceV)-1)<1e-6,`invalid storefront footprint ${p.id}`)
    const margin=roadClearance(root,p)
    requireTarget(margin>=1.25-1e-6,`${seed}/${k}/${j}: storefront ${p.id} road clearance ${margin}`)
    for(const q of pads)if(p.id!==q.id)
      requireTarget(!overlaps(p,q),`${seed}/${k}/${j}: storefront ${p.id} overlaps ${q.id}`)
  }
  const crossMap=new Map(roads.crossings.map(x=>[x.id,x]))
  const facing=[]
  for(const p of pads){
    const retail=p.kind==='commerce'||p.kind==='market'
    const home=p.kind==='hamlet'||p.kind==='estate'&&(!p.court||p.court.gate)
    if(!retail&&!home)continue // Infill is reported, but cannot satisfy the targets.
    const front=frontageOf(root,j,p,crossMap)
    if(!front)continue
    const grid=Math.abs(front.u-centre.u)+Math.abs(front.v-streetV(root,j,front.u,120))
    // Inspect the actual aligned high-street frontage, not just its label.
    if(!k&&!j&&p.frontage===120&&Math.abs(front.u-centre.u)>=150&&Math.abs(front.u-centre.u)<200){
      if(retail)outerHighStreet.shops++
      if(home)outerHighStreet.homes++
    }
    let width=p.w,layouts=[],allLayouts=[],spec
    if(home&&p.court){
      // The one entrance represents the full court frontage. Project its
      // slabs onto the road and take their union's span instead of counting
      // only the width of the gate slab (or summing repeated rear rows).
      let lo=Infinity,hi=-Infinity
      for(const slab of courts.get(p.court.id)){
        const centre=slab.su*front.tu+slab.sv*front.tv
        const extent=(slab.w*Math.abs(slab.faceV*front.tu-slab.faceU*front.tv)+
          slab.d*Math.abs(slab.faceU*front.tu+slab.faceV*front.tv))/2
        lo=Math.min(lo,centre-extent);hi=Math.max(hi,centre+extent)
      }
      width=hi-lo
    }
    if(retail){
      spec=buildCompoundSpec(p)
      assert.ok(spec.shops.length>=2&&spec.shops.every(s=>s.sign&&s.width>0),`invalid real shop program ${p.id}`)
      allLayouts=commerceShopLayouts(p,spec).layouts
      layouts=allLayouts.filter(l=>!l.cornerWing)
      width=sum(spec.shops,s=>s.width)
    }
    facing.push({p,front,grid,retail,home,width,layouts,allLayouts,spec,frontage:p.frontage})
    // A corner return is a distinct storefront facing the main street; it
    // must contribute its real six metres, not its parent pad's width.
    for(const wing of allLayouts.filter(l=>l.cornerWing)){
      const f=layoutFrame(p,wing),u=f.su+f.faceU*3.5,v=f.sv+f.faceV*3.5
      const road=streetV(root,j,u,120),slope=(streetV(root,j,u+1,120)-streetV(root,j,u-1,120))/2
      const inv=1/Math.hypot(1,slope),normal=[-slope*inv,inv],delta=(road-v)*inv
      assert.ok(Math.abs(delta)-4.2>1.2&&Math.abs(delta)-4.2<15&&
        delta*(f.faceU*normal[0]+f.faceV*normal[1])>0,`corner return does not face the street ${p.id}`)
      const side=Math.sign(-delta)
      const returnFront={u,v:road,tu:inv,tv:slope*inv,side}
      const returnGrid=Math.abs(u-centre.u)
      facing.push({p,front:returnFront,grid:returnGrid,retail:true,home:false,width:wing.w,
        layouts:[wing],allLayouts,spec,frontage:120})
    }
  }
  const core=facing.filter(x=>x.grid<=115)
  const transition=facing.filter(x=>x.grid>115&&x.grid<=260)
  const outer=facing.filter(x=>x.grid>260&&x.grid<=410)
  const stats=group=>({shop:round(sum(group.filter(x=>x.retail),x=>x.width)),
    stores:group.filter(x=>x.retail).length,
    home:round(sum(group.filter(x=>x.home),x=>x.width)),
    homes:group.filter(x=>x.home).length})
  const inner=stats(core),mid=stats(transition),far=stats(outer)
  const share=s=>s.shop/(s.shop+s.home||1)
  const arms={west:[],east:[],south:[],north:[]}
  for(const x of facing.filter(x=>x.retail)){
    const {p,front}=x
    if(x.frontage===120){
      const d=front.u-centre.u
      if(Math.abs(d)<=100)arms[d<0?'west':'east'].push({...x,distance:Math.abs(d)})
    }else if(x.frontage===centre.low.id||x.frontage===centre.high.id){
      const d=front.v-centre.v
      if(Math.abs(d)<=100)arms[d<0?'south':'north'].push({...x,distance:Math.abs(d)})
    }
  }
  const armStats={}
  for(const [name,items] of Object.entries(arms)){
    const sides=[-1,1].map(s=>items.filter(x=>x.front.side===s))
    const visible=items.filter(x=>visibleFrom(centre,x.p,x.layouts,pads,x.allLayouts))
    armStats[name]={fronts:items.length,sides:sides.map(a=>a.length),width:round(sum(items,x=>x.width)),
      near:sides.map(a=>a.filter(x=>x.distance<=75).length),visible:visible.length,
      reach:round(visible.length?Math.max(...visible.map(x=>x.distance)):0)}
  }
  const sideStreet=facing.filter(x=>x.retail&&x.grid<=200&&x.frontage!==120&&
    x.frontage!==centre.low.id&&x.frontage!==centre.high.id)
  // Count actual homes around every arm, not empty edge lots. A courtyard
  // counts at most once per arm even when it contains multiple home slabs.
  // Residential buildings need not all have a street-facing entrance.
  const homeSets={west:new Set(),east:new Set(),south:new Set(),north:new Set()}
  const outerHomes=new Set()
  for(const p of pads.filter(p=>p.kind==='hamlet'||p.kind==='estate')){
    const du=p.su-centre.u, dv=p.sv-streetV(root,j,p.su,120)
    const grid=Math.abs(du)+Math.abs(dv)
    // A court's gate can lie in the preceding ring while its homes occupy
    // this one. Test actual residences here; keep the frontage-based share
    // above independent, so interior slabs do not inflate the retail ratio.
    if(p.sector!=='village'&&grid>260&&grid<=410)outerHomes.add(p.court?.id??p.id)
    if(grid<75||grid>320)continue
    const arm=Math.abs(du)>Math.abs(dv)?du<0?'west':'east':dv<0?'south':'north'
    homeSets[arm].add(p.court?.id??p.id)
  }
  const homeArms=Object.fromEntries(Object.entries(homeSets).map(([arm,ids])=>[arm,ids.size]))
  const infill=pads.filter(p=>p.kind==='infill'&&p.use==='shop').length
  const report={seed,k,j,rank,centre:{u:round(centre.u),v:round(centre.v)},
    arms:armStats,inner,mid,far,shares:[round(share(inner)*100),round(share(mid)*100),round(share(far)*100)],
    sideShops:sideStreet.length,sideWidth:round(sum(sideStreet,x=>x.width)),homeArms,
    outerHomeGroups:outerHomes.size,infillShops:infill}
  console.log(JSON.stringify(report))

  for(const [name,s] of Object.entries(armStats)){
    requireTarget(s.sides.every(n=>n>=1),`${seed}/${k}/${j}: ${name} lacks real facing storefronts on both sides`)
    requireTarget(s.width>=30,`${seed}/${k}/${j}: ${name} has only ${s.width}m of real storefront`)
    requireTarget(s.near.every(n=>n>=1),`${seed}/${k}/${j}: ${name} lacks a storefront within 75m on both sides`)
    requireTarget(s.visible>=1&&s.reach>=20,`${seed}/${k}/${j}: ${name} lacks a visible storefront at least 20m from the junction`)
  }
  requireTarget(sideStreet.length>=2&&sum(sideStreet,x=>x.width)>=24,`${seed}/${k}/${j}: weak side-street commerce`)
  const checkedDoors=new Set()
  for(const items of Object.values(arms))for(const x of items){
    if(checkedDoors.has(x.p.id))continue
    checkedDoors.add(x.p.id)
    requireTarget(clearShopDoors(x.p,x.spec,x.allLayouts),`${seed}/${k}/${j}: blocked shop entrance ${x.p.id}`)
  }
  requireTarget(checkedDoors.size>=8,`${seed}/${k}/${j}: too few real shop entrances checked`)
  for(const [arm,count] of Object.entries(homeArms))
    requireTarget(count>=1,`${seed}/${k}/${j}: ${arm} lacks a residential transition`)
  requireTarget(mid.stores>=2&&mid.homes>=2&&outerHomes.size>=2,`${seed}/${k}/${j}: transition lacks shops or real homes`)
  requireTarget(share(inner)>=.55&&share(inner)>share(mid)+.08&&share(mid)>share(far),
    `${seed}/${k}/${j}: commerce does not taper through occupied neighbourhoods`)
}

for(const seed of [0,42,731,5435]){
  const root=world(seed)
  audit(seed,0,0,'county')
  audit(seed,marketNear(root),0,'market')
}
const remote=world(42)
audit(42,nextCounty(remote,0,0,1),0,'county')
requireTarget(outerHighStreet.homes>=4&&outerHighStreet.shops>=2&&
  outerHighStreet.homes>=outerHighStreet.shops*.5,
  'high street lacks a mixed outer stretch '+JSON.stringify(outerHighStreet))
if(failures.length){
  console.error(`${failures.length} commercial-centre target failures:\n- ${failures.join('\n- ')}`)
  if(!baseline)assert.fail('commercial centre morphology targets not met')
}else console.log('v3 commercial centre: four arms, true storefronts, residential taper, visibility and clearance PASS')
