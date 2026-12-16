// All distances in metres in the path's local frame. The seed controls the
// bond, subsidence, damage and weeds without touching other assets' streams.
import {at,seeded,rand,vary,pick,pavingBlock,quad,triangle,M,FX} from './geometry.js'
import {tuft} from './props.js'

const clay=[0x777875,0x858581,0x757775,0x84817a,0x8c8a82,0x767673,0x797975,0x707474]
const stone=[0x96928a,0x8b8880,0x827f77,0x93918b,0x858481,0x908c83]
// Worn red-brown square tiles in straight courses on the raised walks.
const terracotta=[0xa6735a,0x946450,0x996957,0x9a705e,0xa07158,0x916250,0xa37a65,0x916757]
const patterns={
  brick:{w:.352,d:.182,colors:clay,stagger:true},
  stone:{w:.56,d:.335,colors:stone,stagger:true},
  square:{w:.30,d:.30,colors:terracotta,stagger:false}
}
const clamp=x=>Math.min(1,Math.max(0,x))

// Keep supports level under wheels, wall bases, tree surrounds and steps.
// Index in world space once, even when a lane includes several raised paths.
export function footingMask(plan){
  const sizes={marketArch:[3.23,.4],estateGate:[7.45,1.7],yardScene:[2.35,1.22],tree:[.81,.81],planters:[1.13,.55],lamp:[.28,.28],bench:[1.12,.4],
    iceCart:[2.06,1.1],shop:[5.41,5.21],bikeShed:[3.88,1.49],brickStores:[4.43,2.24],
    notice:[1.08,.36],washStand:[1.32,.73],bicycle:[1.04,.33],pot:[.31,.31],drain:[.31,.31],washing:[3.24,.21],
    marketStall:[1.95,1.35],marketTent:[2.05,1.68],deliveryTrike:[1.65,.78],busStop:[3.4,1.1],arcadeCorner:[8.5,7]}
  const bins=new Map(),key=(x,z)=>Math.floor(x/4)*65536+Math.floor(z/4)
  for(const {type,x,z,yaw=0,slots=7,depth=9.4,width=10,family} of plan){
    const size=type==='patchedWall'&&family!==undefined?[width/2,.28]:type==='house'?[1.8*slots+.13,depth*.5+.73]:
      type==='highStreet'?[width/2,5.4]:type==='oldLaneHouse'?[width/2,4.22]:sizes[type]
    if(!size)continue
    const [w,d]=size, c=Math.cos(yaw),s=Math.sin(yaw)
    const a=Math.abs(c)*w+Math.abs(s)*d+.68,b=Math.abs(c)*d+Math.abs(s)*w+.68
    const test=(u,v)=>Math.max(Math.abs(c*(u-x)-s*(v-z))-w,Math.abs(s*(u-x)+c*(v-z))-d)
    for(let i=Math.floor((x-a)/4);i<=Math.floor((x+a)/4);i++)
    for(let j=Math.floor((z-b)/4);j<=Math.floor((z+b)/4);j++){
      const k=i*65536+j
      if(!bins.has(k))bins.set(k,[])
      bins.get(k).push(test)
    }
  }
  return (x,z)=>{
    let free=1
    const tests=bins.get(key(x,z))
    if(tests)for(const f of tests)free=Math.min(free,clamp((f(x,z)-.16)*2.4))
    return free
  }
}

function shard(x,y,z,r){
  const hue=pick([0x73685a,0x88847a,0x9e8e77,0x675e51,0x795b48])
  const top=[x,y+r*.51,z],bottom=y-.003
  const pts=[[x-r,bottom,z+r*.38],[x+.42*r,bottom,z+r*.76],[x+r,bottom,z-.16*r],[x-.37*r,bottom,z-.69*r]]
  for(let i=0;i<4;i++)triangle(pts[i],pts[(i+1)%4],top,vary(hue))
}

// Small chips settle into the wash in a missing brick's socket. Keep the
// outline irregular and the exposed aggregate darker than a dry cut face.
function buriedChip(x,z,r,bed){
  const y=bed(x,z),phase=rand(0,6.28),top=[x,y+r*rand(.17,.41),z]
  const hue=pick([0x5d4f42,0x73634f,0x764f39,0x565047,0x655447])
  const pts=Array.from({length:6},(_,i)=>{
    const a=phase-i*Math.PI/3+rand(-.21,.21),d=r*rand(.52,1.08)
    return [x+d*Math.cos(a),y-.003,z+d*.67*Math.sin(a)]
  })
  for(let i=0;i<pts.length;i++)triangle(pts[i],pts[(i+1)%pts.length],top,vary(hue),M.stone)
}

// Young broad-leaved weeds appear in some of the more open joints.
function rosette(x,y,z,r){
  for(let j=0;j<7;j++){
    const a=j*2.4,l=r*rand(.57,1.08),c=Math.cos(a),s=Math.sin(a)
    const p=(t,h,w)=>[x+l*(t*c-w*s),y+l*h,z+l*(t*s+w*c)]
    const col=vary(pick([0x677733,0x89933e,0x68823c,0x5c6c36]))
    const tip=p(.83,rand(.31,.76),0),mid=p(.48,.62,0)
    for(const k of [-1,1]){
      const lip=p(.49,.51,k*.18)
      triangle(p(0,0,0),mid,lip,col)
      triangle(lip,mid,tip,vary(col,1.09))
    }
  }
}

// One leaning cross-joint is shared by its two neighbours. The same line
// locates heels on the walk and separates a pair of replacement pieces.
const joint=(x,z,X,Z)=>({x,z,slope:(X-x)/(Z-z)})
const across=(line,z)=>line.x+(z-line.z)*line.slope

// Construct the face in the space of the four joint intersections. The
// normalized coordinates travel with it so the shader still sees its rim.
function block(cell,back,front,left,gap,w,d,wear,colors,stable,sink,patch,borders){
  const {x,z,y,right}=cell
  const corner=(edge,row,inset,offset)=>{
    let a=across(edge,row(x))+inset
    const b=row(a)+offset
    a=across(edge,b)+inset
    return [a,b]
  }
  const A=corner(left,front,gap,-gap),B=corner(right,front,-gap,-gap)
  const C=corner(right,back,-gap,gap),E=corner(left,back,gap,gap)
  // Settle each face on a plane. Rendering and walking share that plane.
  const sx=(sink(x-w,z)-sink(x+w,z))*.48,sz=(sink(x,z-d)-sink(x,z+d))*.48
  cell.sx=stable?0:(sx+rand(-.0028,.0028))/w
  cell.sz=stable?0:(sz+rand(-.0024,.0024))/d
  const tint=vary(patch||pick(colors),rand(.92-.23*clamp(wear),1.076+.21*clamp(wear))),u=rand(),v=rand()
  function vertex(a,b,dy=0,edge=a){
    const s=(a+1)/2,t=(b+1)/2
    const X=(A[0]+s*(B[0]-A[0]))*t+(E[0]+s*(C[0]-E[0]))*(1-t)
    const Z=(A[1]+s*(B[1]-A[1]))*t+(E[1]+s*(C[1]-E[1]))*(1-t)
    return [X,y+(X-x)*cell.sx+(Z-z)*cell.sz+dy,Z,edge,b]
  }
  const draw=(pts,color=tint)=>{
    if(cell.frayed){
      // Soil washes over the outer corners, leaving the inner end clean.
      for(const p of pts){
        const mud=clamp(.75-cell.frayed(p[0],p[2])*1.35+rand(-.19,.18))
        const mix=(c,m)=>Math.round(c+(m-c)*mud)
        p[5]=mix(color>>16,94)<<16|mix(color>>8&255,77)<<8|mix(color&255,56)
      }
    }
    if(cell.silt){
      // A smear climbs the side of a brick before the bed covers its crown.
      for(const p of pts){
        const film=clamp((cell.silt(p[0],p[2])-p[1]+.009)/.011)
        const tint=p[5]??color
        const fade=(n,target)=>Math.round(n+.82*film*(target-n))
        p[5]=fade(tint>>16,89)<<16|fade(tint>>8&255,70)<<8|fade(tint&255,49)
      }
    }
    // Small props can fit inside a missing corner. Retain just the projected
    // perimeter until placement ends, without making footsteps dip at joints.
    if(borders){
      const edge=Float32Array.from(pts.flatMap(p=>[p[0],p[2]]))
      if(borders.has(cell))borders.get(cell).push(edge)
      else borders.set(cell,[edge])
    }
    pavingBlock(pts,color,x,z,w,d,u,v)
  }
  // A narrow infill cut from a second stone has a straighter seam and a
  // different batch colour. Fractures are diagonal and settle independently.
  const infill=patch&&rand()<.48
  if(!stable&&(infill||rand()<wear*.165)){
    const a=infill?rand(-.44,.39):rand(-.78,.58),b=infill?a+rand(-.1,.1):rand(-.52,.79)
    const k=(infill?.005:.004)/w,drop=infill?-.002:-.005
    const p=vertex(a,1),q=vertex(b,-1)
    cell.cut=joint(p[0],p[2],q[0],q[2])
    cell.drop=drop
    draw([vertex(-1,1),vertex(a-k,1,0,1),vertex(b-k,-1,0,1),vertex(-1,-1)])
    draw([vertex(a+k,1,drop,-1),vertex(1,1,drop),vertex(1,-1,drop),vertex(b+k,-1,drop,-1)],
      infill?vary(pick(colors)):vary(tint,.89))
    return
  }
  const pts=[]
  // A last broken stone often ends halfway through a course. A diagonal
  // fracture can remove most of one end without moving its neighbour.
  const broken=cell.frayed&&cell.frayed(x,z)<.29&&rand()<.77
  const outer=broken&&cell.frayed(x-w,z)<cell.frayed(x+w,z)?-1:1
  const cut=broken?rand(-.49,.76):1
  for(const [a,b] of [[-1,1],[1,1],[1,-1],[-1,-1]]){
    if(broken&&a===outer){
      pts.push(vertex(a*Math.min(.96,cut+rand(-.26,.26)),b,0,a))
      continue
    }
    const chip=!broken&&(!stable||cell.frayed)&&rand()<wear*.42
    if(chip){
      const length=rand(.14,.86)*Math.min(w,d)
      const p=vertex(a*(1-length/w),b),q=vertex(a,b*(1-length*rand(.54,1.09)/d))
      if(a*b<0)pts.push(q,p)
      else pts.push(p,q)
    }else pts.push(vertex(a,b))
  }
  if(broken){
    const [p,q]=outer<0?[pts[0],pts[3]]:[pts[1],pts[2]]
    cell.end=joint(p[0],p[2],q[0],q[2])
    cell.outer=outer
  }
  draw(pts)
}

export function footpath({width=3,length=10,seed=1,surface='brick',damage=.32,grass=1,kerbSide=0,frontage=null,borders=null,mud=0,settle=null},support=()=>1){
  if(!Number.isFinite(width)||!Number.isFinite(length)||width<.3||length<.3||
     !Number.isInteger(seed)||!Object.hasOwn(patterns,surface)||![-1,0,1].includes(kerbSide)||!(damage>=0&&damage<=1)||
     !Number.isFinite(grass)||grass<0||!Number.isFinite(mud)||mud<0||mud>1)throw Error('Invalid footpath dimensions, seed or finish')
  const pattern=patterns[surface],W=width/2,D=length/2
  const nx=Math.max(1,Math.round(width/pattern.w)),nz=Math.max(1,Math.round(length/pattern.d))
  const sx=width/nx,sz=length/nz,datum=at(0,0,0)[1]
  const pits=[]
  if(!settle)seeded(seed^0x2ad4d97,()=>{
    const count=Math.max(1,Math.round(length*width/8.4))
    for(let i=0;i<count;i++){
      const x=rand(-W*.94,W*.94),z=rand(-D*.97,D*.97)
      const r=rand(.63,1.46)
      pits.push({x,z,r,d:r*rand(.62,1.48),h:rand(.031,.059),k:rand(-.6,.6)})
    }
  })
  function xz(x,z){
    const [a,,b]=at(x,0,z)
    return [a,b]
  }
  const available=(x,z)=>support(...xz(x,z))
  // A slumped patch spans multiple courses. Keep a watertight subgrade even
  // where a whole brick is absent. At full wetness water stops below the crown.
  const bands=Array.from({length:Math.ceil(length)},(_,i)=>pits.filter(p=>Math.abs(p.z+D-i-.5)<p.d+1.4))
  function sink(x,z){
    let drop=settle?settle(x,z):0
    for(const p of bands[Math.min(bands.length-1,Math.max(0,Math.floor(z+D)))]){
      const a=(x-p.x)/p.r,b=(z-p.z)/p.d+a*p.k
      const f=1-a*a-b*b
      if(f>0)drop=Math.max(drop,f*f*p.h)
    }
    // The course bedded against the kerb stays on grade. Ease back into
    // the sunken parts of the walk across the next course.
    const apron=kerbSide?clamp((W-kerbSide*x-sx)/sx):1
    return drop*apron*clamp(Math.min(W-Math.abs(x),D-Math.abs(z))*4)*available(x,z)
  }
  const step=mud?.061:surface==='stone'?.32:.19,gw=Math.ceil(width/step),gd=Math.ceil(length/step)
  // Keep the exposed bed close to grade at shop counters. At a broken
  // edge it rises into the chips and covers parts of the sloping blocks.
  const bed=frontage||mud?new Float32Array((gw+1)*(gd+1)):null
  const drift=seeded(seed^0x514a,()=>rand(0,6.283))
  // Windrows spread in from the verges. Foot traffic clears a wandering
  // central strip. Fine variations let individual corners emerge through it.
  function sediment(x,z,depth){
    const trail=Math.min(.54,W*.16)*Math.sin(z*1.27+drift)
    const verge=clamp((Math.abs(x-trail)-Math.min(.97,W*.32))/Math.min(2.63,W*.59))
    const bank=clamp(1-(W-Math.abs(x))/.92)
    const drifted=.18*Math.sin(x*2.16+z*2.35+drift)+.15*Math.cos(x*4.32-z*2.57)
      +.073*Math.sin(x*9.43+z*6.14+drift)+.041*Math.cos(x*12.1-z*14.23)
    const load=.267+.36*verge+drifted+.26*clamp(depth/.034)
    return mud*(.016*clamp(load)+bank*.006)
  }
  function bedHeight(x,z){
    const a=clamp((x+W)/width)*gw,b=clamp((z+D)/length)*gd
    const i=Math.min(gw-1,Math.floor(a)),j=Math.min(gd-1,Math.floor(b))
    const k=j*(gw+1)+i,u=a-i,v=b-j
    return u+v<1?bed[k]*(1-u-v)+u*bed[k+1]+v*bed[k+gw+1]:
      bed[k+gw+2]*(u+v-1)+(1-v)*bed[k+1]+(1-u)*bed[k+gw+1]
  }
  seeded(seed^0x64d9274,()=>{
    let previous
    for(let j=0;j<=gd;j++){
      const z=-D+j*length/gd,row=[]
      for(let i=0;i<=gw;i++){
        const x=-W+i*width/gw
        const depth=sink(x,z)
        let y=-.0105-rand(0,.004)-depth
        if(mud){
          const lift=sediment(x,z,depth)
          // At full deposition even exposed joints are partly packed. The
          // bed still follows the local subsidence under the whole course.
          y=Math.max(y+available(x,z)*lift,-.0145+.0065*mud-depth)
          if(i===0||i===gw)y*=1-mud
        }
        if(frontage){
          const margin=frontage.margin(x,z),exposed=clamp(1-margin/.64)
          const rough=available(x,z),shore=clamp(1-Math.abs(margin)/.38)
          y+=(-.0016+rough*rand(-.012,.003)-y)*exposed+shore*rand(-.0015,.0075)
          if((i===0&&kerbSide>0)||(i===gw&&kerbSide<0))y=0
        }
        if(bed)bed[j*(gw+1)+i]=y
        row.push([x,y,z])
        if(i&&j){
          const a=row[i-1],b=row[i],c=previous[i],d=previous[i-1]
          quad(a,b,c,d,0x72563a,M.soil,FX.earth,datum,[a[0]/1.4,d[2]/1.4,b[0]/1.4,a[2]/1.4])
        }
      }
      previous=row
    }
  })
  // RayWorld uses this footprint as the section's proxy for secondary rays.
  // Visible paving and soil carry the same datum for water depth evaluation.
  quad([-W,0,D],[W,0,D],[W,0,-D],[-W,0,-D],0x594936,M.plain,FX.rainwater,datum,[-W/1.87,-D/1.87,W/1.87,D/1.87])
  // Keep the curvature low enough that straight edges on staggered rows
  // deviate by less than the mortar reveal, even on a broad repair slab.
  const rows=[],repairs=[],warp=clamp(damage*2.52)
  const phase=seeded(seed^0x381cc,()=>{
    const colors=surface==='square'?[0x898a80,0xb49b77,0x786e62]:[0xb19a7d,0x9e7156,0x657277]
    for(let i=0;i<Math.round(width*length/7.5);i++){
      repairs.push({x:rand(-W*.87,W*.87),z:rand(-D*.91,D*.91),
        w:rand(.42,.87),d:rand(.36,.78),tint:pick(colors)})
    }
    return rand(0,6.283)
  })
  function course(base){
    if(!warp||Math.abs(base)===D)return ()=>base
    const amplitude=Math.min(.021,sz*.098)*warp,angle=phase+1.46*base
    return x=>base+amplitude*Math.sin(.46*x/sx+angle)
  }
  seeded(seed^0x193b8,()=>{
    let back=course(-D)
    for(let j=0;j<nz;j++){
      const front=course(j===nz-1?D:-D+(j+1)*sz+rand(-.018,.018)*sz)
      const shift=pattern.stagger&&j%2?rand(.46,.54):0
      const row={front,stones:[]},mid=-D+(j+.5)*sz
      const nearby=repairs.filter(p=>Math.abs(mid-p.z)<p.d)
      const repair=x=>nearby.find(p=>((x-p.x)/p.w)**2+((mid-p.z)/p.d)**2<1)
      let left=joint(-W,back(-W),-W,front(-W))
      for(let i=0;i<nx+shift;i++){
        const id=seed^Math.imul(j+1,374761393)^Math.imul(i+1,668265263)
        const last=i+1-shift>=nx,kerb=kerbSide===-1&&i===0||kerbSide===1&&last
        const seam=last?W:-W+(i+1-shift+(pattern.stagger?rand(-.034,.034):rand(-.006,.006)))*sx
        let right=joint(seam,back(seam),seam,front(seam))
        if(warp&&!last&&!(kerbSide===-1&&i===0||kerbSide===1&&i+2-shift>=nx)){
          // Shared sweep along the path, then a small individual skew.
          // Leave short end cuts full size beside boundaries.
          const offset=seeded(id^0xc2a1,()=>rand(-.045,.045))
          const turn=seeded(id^0x4757,()=>rand(-.044,.044))
          const patch=i>0&&i+2-shift<nx&&repair(seam)?(i%2?-.137:.137):0
          const x=seam+sx*warp*(.088*Math.sin(mid*1.94+phase+seam)+offset+patch)
          const a=x-turn*sx*warp,b=x+turn*sx*warp
          right=joint(a,back(a),b,front(b))
        }
        const x=(across(left,mid)+across(right,mid))*.5,z=(back(x)+front(x))*.5
        const gap=rand(.0028,.0057),w=(across(right,z)-across(left,z))*.5-gap,d=(front(x)-back(x))*.5-gap
        const free=available(x,z),drop=sink(x,z),side=clamp(1-(W-Math.abs(x))/.63)
        const stable=free<.5||kerb
        const margin=frontage?frontage.margin(x,z):Infinity
        const frayed=margin<.55&&!kerb&&frontage.props(...xz(x,z))>.5?frontage.margin:null
        const wear=damage*(.73+.53*side+drop*26)+(frayed?.81:0)
        const patch=warp&&seeded(id^0x1991c,rand)<warp?repair(x)?.tint:0
        // Settling one block under a newly placed object must not shift the
        // bond or change the other side of the street.
        const chance=rand()
        const missing=frayed?margin<seeded(id^0xda27,()=>rand(-.24,.21)):
          chance<wear*(.018+drop*4.6)&&!stable&&!patch
        const roll=rand(-.004,.0025)
        const settlement=frayed?clamp(1-margin/.55)*seeded(id^0xe67,()=>rand(.001,.012)):0
        const y=stable?0:roll-drop-settlement
        const cell={right,x,z,y:missing?-.012-drop:y,sx:0,sz:0,missing,frayed,silt:mud?bedHeight:null}
        if(!missing)seeded(id^0x679fb,()=>block(cell,back,front,left,gap,w,d,wear,pattern.colors,stable,sink,patch,borders))
        row.stones.push(cell)
        seeded(id,()=>{
          if(mud&&missing){
            seeded(id^0x938de,()=>{
              const count=Math.floor(rand(2,8))
              for(let f=0;f<count;f++)buriedChip(x+rand(-.81,.81)*w,z+rand(-.74,.74)*d,rand(.009,.032),bedHeight)
            })
          }else if(missing&&(!frontage||margin>-.46&&free>.5)){
            for(let f=0;f<(frontage?3:5);f++){
              const a=x+rand(-.76,.76)*w,b=z+rand(-.7,.7)*d
              shard(a,bed?bedHeight(a,b):-.011-sink(a,b),b,frontage?rand(.009,.024):rand(.012,.038))
            }
          }
          // Grass roots lie on the actual joint, occasionally in an open socket.
          const chance=(.019+side*.27+(1-free)*.076+(missing?.42:0))*grass*(frontage&&margin<-.45?.08:1)
          if(rand()<chance&&free>0&&j<nz-1&&drop<.024){
            const a=x+rand(-.55,.55)*w
            const height=rand(.081,.169)*(1+side*.69)
            for(let k=0;k<3;k++){
              const u=a+rand(-.24,.24)*w,b=missing?z:front(u)
              const y=bed?bedHeight(u,b)-.001:-.013-sink(u,b)
              tuft(u,y,b,height*rand(.53,1.13))
              if(k===1&&rand()<.55)rosette(u,y,b,height*.62)
            }
          }
        })
        left=right
      }
      rows.push(row)
      back=front
    }
  })
  return (x,z,exact=false)=>{
    if(Math.abs(x)>W||Math.abs(z)>D)return null
    let j=Math.min(nz-1,Math.max(0,Math.floor((z+D)/sz)))
    if(j>0&&z<rows[j-1].front(x))j--
    if(j<nz-1&&z>rows[j].front(x))j++
    const cell=rows[j].stones.find(s=>x<=across(s.right,z))
    if(bed&&(cell.missing||cell.end&&(x-across(cell.end,z))*cell.outer>1e-5))return datum+bedHeight(x,z)
    if(exact&&borders&&!cell.missing){
      const inside=borders.get(cell)?.some(poly=>{
        for(let i=0,j=poly.length-2;i<poly.length;j=i,i+=2){
          if((poly[i]-poly[j])*(z-poly[j+1])>(poly[i+1]-poly[j+1])*(x-poly[j]))return false
        }
        return true
      })
      if(!inside)return bed?datum+bedHeight(x,z):null
    }
    const dip=cell.cut&&x>across(cell.cut,z)?cell.drop:0
    const crown=cell.y+(x-cell.x)*cell.sx+(z-cell.z)*cell.sz+dip
    return datum+(mud?Math.max(crown,bedHeight(x,z)):crown)
  }
}
