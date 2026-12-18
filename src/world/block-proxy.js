import {entryDesign,entryRoof} from './districts/entry-roof.js'
import {balconyBay} from './architecture.js'
import {lakeshore} from './districts/lakeshore.js'
import {waterTower} from './districts/water-tower.js'
import {countryGround} from './districts/countryside.js'
import {riverBelt} from './districts/river-belt.js'
import {key,stream} from './world-seed.js'
import {componentKey,property} from './household.js'
import {treeSeed} from './vegetation/stand.js'
import {houseFinish,estateIdentity} from './districts/houses.js'
import {parkPavilion,pingPongTable,flowerBed,parkWall,parkPatch,textileMillProxy} from './districts/park.js'
import {hospital,cinema,school,flagPole,basketballHoop,schoolGate,civicShop,trafficLight,pointTower} from './districts/civic.js'
import {begin,finish,seeded,local,rand,pick,vary,box,flat,panel,quad,triangle,rod,PI,Q,TAU,M,FX,stride} from './geometry.js'
import {shopLayout} from './districts/highstreet.js'

function bilinear(c,x,z){
  const u=Math.max(0,Math.min(1,(x+18)/36)), v=Math.max(0,Math.min(1,(z+18)/36))
  return (1-u)*(1-v)*c[0]+u*(1-v)*c[1]+(1-u)*v*c[2]+u*v*c[3]
}

// North and west roads are owned by this tile. Unowned boundaries are
// continuous paving; sidewalks only taper where a real side road meets them.
function ground({lots}){
  const lot=lots[0],{b,front,j,kind,turn=j===1?2:0,corners}=lot
  const elev=lot.elev??0
  const hasSlope=!!corners&&(Math.max(...corners)-Math.min(...corners)>1e-4||Math.abs(corners[0]-elev)>1e-4)
  const relB=(x,z)=>hasSlope?bilinear(corners,x,z)-elev:0
  const north=(lot.north??Math.max(0,lot.back+18))>0,west=(lot.west??Math.max(0,lot.a+18))>0
  const eastRoad=(lot.east??0)>0,southRoad=(lot.south??0)>0
  const a=west?lot.a:-18,back=north?lot.back:-18,east=b,south=front
  const road=(a,b,c,d,arterial=false)=>{
    const scale=13/36, col=arterial?0x464744:0x838077
    for(const points of [[a,b,c],[c,d,a]])triangle(...points,col,M.asphalt,FX.wet,-.071,
      points.flatMap(([x,,z])=>[x*scale,z*scale]))
  }
  const roadPoint=(x,z)=>[x,-.071,z]
  const face=(a,b)=>quad([a[0],-.082,a[2]],[b[0],-.082,b[2]],[b[0],0,b[2]],[a[0],0,a[2]],0x817d70,M.stone)
  const rect=(left,right,top,bottom,col=0x83817a,mat=M.stone)=>{
    if(right>left&&bottom>top)flat((left+right)/2,0,(top+bottom)/2,right-left,bottom-top,col,mat,mat===M.stone?FX.wet:0)
  }
  if(lot.estate){
    const lane=lot.lane
    if(lane&&lane.width>0&&(lane.axis==='x'||lane.axis==='z')){
      const alongZ=lane.axis==='z',lo=Math.max(alongZ?a:back,lane.center-lane.width/2)
      const hi=Math.min(alongZ?east:south,lane.center+lane.width/2)
      if(lo<hi){
        if(alongZ){rect(a,lo,back,south);rect(lo,hi,back,south,0xa86c54);rect(hi,east,back,south)}
        else {rect(a,east,back,lo);rect(a,east,lo,hi,0xa86c54);rect(a,east,hi,south)}
      }else rect(a,east,back,south)
    }else rect(a,east,back,south)
  }else local((a+east)/2,0,(back+south)/2,turn*Q,()=>{
    const w=(turn&1)?south-back:east-a, d=(turn&1)?east-a:south-back
    const hw=w*.5, hd=d*.5
    if(lot.kind==='park'){
      // Exact same turn*Q oriented ground partitions as town-ground.js (zero 90° LOD flip!).
      const pv=lot.parkVariant??0
      const rectP=(x0,x1,z0,z1,col,mat)=>{
        if(x1>x0&&z1>z0)flat((x0+x1)*.5,0,(z0+z1)*.5,x1-x0,z1-z0,col,mat,mat===M.stone?FX.wet:0)
      }
      if(pv===0){
        const zSplit=hd*.22, xSplit=-hw*.22
        rectP(-hw,-1.35,-hd,zSplit,0x9b8e70,M.soil)
        rectP(-1.35,1.35,-hd,zSplit,0x87857c,M.stone)
        rectP(1.35,hw,-hd,zSplit,0x677c43,M.moss)
        rectP(-hw,xSplit,zSplit,hd,0x677c43,M.moss)
        rectP(xSplit,hw,zSplit,hd,0x9b8e70,M.soil)
      }else if(pv===1){
        const xL=Math.min(-1.5,-hw*.26), zE=Math.min(hd,-hd+5.2)
        rectP(-hw,xL,-hd,hd,0x687d44,M.moss)
        rectP(xL,-1.5,-hd,hd,0xa09174,M.soil)
        rectP(-1.5,1.5,-hd,zE,0x86847b,M.stone)
        rectP(-1.5,1.5,zE,hd,0xa09174,M.soil)
        rectP(1.5,hw,-hd,hd,0xa09174,M.soil)
      }else{
        rectP(-hw,-1.3,-hd,-1.1,0x667b42,M.moss)
        rectP(1.3,hw,-hd,-1.1,0x667b42,M.moss)
        rectP(-hw,-1.3,1.1,hd,0x667b42,M.moss)
        rectP(1.3,hw,1.1,hd,0x667b42,M.moss)
        rectP(-1.3,1.3,-hd,-1.1,0x88867d,M.stone)
        rectP(-1.3,1.3,1.1,hd,0x88867d,M.stone)
        rectP(-hw,hw,-1.1,1.1,0x88867d,M.stone)
      }
    }else if(lot.kind==='school'){
      const split=Math.max(-hd+4,hd-12.5)
      flat(0,0,(-hd+split)*.5,w,split+hd,0xa19276,M.soil)
      flat(0,0,(split+hd)*.5,w,hd-split,0x86847b,M.stone,FX.wet)
    }else{
      const depth=kind==='market'?3.82:3.24
      flat(0,0,(depth-d)/2,w,depth,0x797b77,M.stone,FX.wet)
      flat(0,0,depth/2,w,d-depth,0x83817a,M.stone,FX.wet)
    }
  })
  if(north&&!hasSlope)face([a,0,back],[east,0,back])
  if(west&&!hasSlope)face([a,0,south],[a,0,back])
  if(eastRoad&&!hasSlope)face([east,0,back],[east,0,south])
  if(southRoad&&!hasSlope)face([east,0,south],[a,0,south])
  const proxySkirt=(start,end,fixed,horizontal,signOut)=>{
    const n=4
    for(let i=0;i<n;i++){
      const t0=start+(end-start)*i/n, t1=start+(end-start)*(i+1)/n
      const y0=horizontal?relB(t0,fixed):relB(fixed,t0)
      const y1=horizontal?relB(t1,fixed):relB(fixed,t1)
      if(Math.max(Math.abs(y0),Math.abs(y1))<.02)continue
      if(y0<0||y1<0){
        const lo0=Math.min(0,y0)-.12, lo1=Math.min(0,y1)-.12
        if(horizontal){
          if(signOut>0)quad([t1,lo1,fixed],[t0,lo0,fixed],[t0,0,fixed],[t1,0,fixed],0x6f6b5f,M.stone)
          else quad([t0,lo0,fixed],[t1,lo1,fixed],[t1,0,fixed],[t0,0,fixed],0x6f6b5f,M.stone)
        }else{
          if(signOut>0)quad([fixed,lo0,t0],[fixed,lo1,t1],[fixed,0,t1],[fixed,0,t0],0x6f6b5f,M.stone)
          else quad([fixed,lo1,t1],[fixed,lo0,t0],[fixed,0,t0],[fixed,0,t1],0x6f6b5f,M.stone)
        }
      }
      if(y0>0||y1>0){
        const hi0=Math.max(0,y0)+.04, hi1=Math.max(0,y1)+.04
        if(horizontal){
          if(signOut>0)quad([t0,-.06,fixed],[t1,-.06,fixed],[t1,hi1,fixed],[t0,hi0,fixed],0x6f6b5f,M.stone)
          else quad([t1,-.06,fixed],[t0,-.06,fixed],[t0,hi0,fixed],[t1,hi1,fixed],0x6f6b5f,M.stone)
        }else{
          if(signOut>0)quad([fixed,-.06,t1],[fixed,-.06,t0],[fixed,hi0,t0],[fixed,hi1,t1],0x6f6b5f,M.stone)
          else quad([fixed,-.06,t0],[fixed,-.06,t1],[fixed,hi1,t1],[fixed,hi0,t0],0x6f6b5f,M.stone)
        }
      }
    }
  }
  if(hasSlope){
    if(!lot.sameS)proxySkirt(a,east,south,true,1)
    if(!lot.sameE)proxySkirt(back,south,east,false,1)
    if(!north&&!lot.sameN)proxySkirt(a,east,-18,true,-1)
    if(!west&&!lot.sameW)proxySkirt(back,south,-18,false,-1)
  }
  function street(horizontal,curb,from,to,startRoad,endRoad){
    const wide=curb+18>=3.9,arterial=curb+18>=5.4,width=wide?1.66:0
    if(hasSlope){
      const inner=curb-width, s0=horizontal?-18:from, s1=horizontal?18:to, swFrom=horizontal?a:from
      const pts=[s0], n=6, scale=13/36, col=arterial?0x464744:0x838077
      for(let i=1;i<n;i++)pts.push(s0+(s1-s0)*i/n)
      pts.push(s1)
      if(swFrom>s0+1e-4&&swFrom<s1-1e-4)pts.push(swFrom)
      pts.sort((x,y)=>x-y)
      const ts=pts.filter((v,k)=>k===0||v-pts[k-1]>1e-4)
      for(let i=1;i<ts.length;i++){
        const t0=ts[i-1], t1=ts[i], inSw=wide&&t0>=swFrom-1e-4, edgeIn=inSw?inner:curb
        if(horizontal){
          const y00=relB(t0,-18)-.071, y10=relB(t1,-18)-.071
          const y01=relB(t0,edgeIn)-.071, y11=relB(t1,edgeIn)-.071
          quad([t0,y01,edgeIn],[t1,y11,edgeIn],[t1,y10,-18],[t0,y00,-18],col,M.asphalt,FX.wet,-.071,
            [t0*scale,-18*scale,t1*scale,edgeIn*scale])
          if(inSw){
            const s00=relB(t0,inner), s10=relB(t1,inner), s01=relB(t0,curb), s11=relB(t1,curb)
            quad([t0,s01,curb],[t1,s11,curb],[t1,s10,inner],[t0,s00,inner],0x8a8780,M.stone,FX.wet)
            quad([t0,y01-.01,inner],[t1,y11-.01,inner],[t1,s10,inner],[t0,s00,inner],0x71695e,M.stone)
          }
          if(t0>=swFrom-1e-4){
            const e0=inSw?relB(t0,curb):y01, e1=inSw?relB(t1,curb):y11
            if(e0<0||e1<0)quad([t0,Math.min(0,e0)-.10,curb],[t1,Math.min(0,e1)-.10,curb],[t1,0,curb],[t0,0,curb],0x6f6b5f,M.stone)
            if(e0>0||e1>0)quad([t1,0,curb],[t0,0,curb],[t0,Math.max(0,e0),curb],[t1,Math.max(0,e1),curb],0x6f6b5f,M.stone)
          }
        }else{
          const y00=relB(-18,t0)-.071, y01=relB(-18,t1)-.071
          const y10=relB(edgeIn,t0)-.071, y11=relB(edgeIn,t1)-.071
          quad([-18,y01,t1],[edgeIn,y11,t1],[edgeIn,y10,t0],[-18,y00,t0],col,M.asphalt,FX.wet,-.071,
            [-18*scale,t0*scale,edgeIn*scale,t1*scale])
          if(inSw){
            const s00=relB(inner,t0), s01=relB(inner,t1), s10=relB(curb,t0), s11=relB(curb,t1)
            quad([inner,s01,t1],[curb,s11,t1],[curb,s10,t0],[inner,s00,t0],0x8a8780,M.stone,FX.wet)
            quad([inner,y11-.01,t1],[inner,y10-.01,t0],[inner,s00,t0],[inner,s01,t1],0x71695e,M.stone)
          }
          const e0=inSw?relB(curb,t0):y10, e1=inSw?relB(curb,t1):y11
          if(e0<0||e1<0)quad([curb,Math.min(0,e1)-.10,t1],[curb,Math.min(0,e0)-.10,t0],[curb,0,t0],[curb,0,t1],0x6f6b5f,M.stone)
          if(e0>0||e1>0)quad([curb,0,t0],[curb,0,t1],[curb,Math.max(0,e1),t1],[curb,Math.max(0,e0),t0],0x6f6b5f,M.stone)
        }
      }
      return
    }
    const start=from+(startRoad?.48:0),end=to-(endRoad?.48:0)
    const reach=t=>t<from-1e-8||t>to+1e-8?0:
      Math.max(0,Math.min(width,startRoad?t-start:width,endRoad?end-t:width))
    const stations=horizontal?[-18,18,from,to]:[from,to]
    if(wide){
      if(startRoad)stations.push(start,start+width)
      if(endRoad)stations.push(end-width,end)
    }
    stations.sort((a,b)=>a-b)
    const ts=stations.filter((t,i)=>i===0||t-stations[i-1]>1e-7)
    const p=(t,k=0,y=0)=>horizontal?[t,y,curb-k]:[curb-k,y,t]
    for(let i=1;i<ts.length;i++){
      const t=ts[i-1],u=ts[i],rt=reach(t),ru=reach(u)
      const A=p(t,rt,-.071),B=p(u,ru,-.071)
      const O=horizontal?roadPoint(t,-18):roadPoint(-18,t)
      const P=horizontal?roadPoint(u,-18):roadPoint(-18,u)
      if(horizontal)road(A,B,P,O,arterial);else road(B,A,O,P,arterial)
      if(rt||ru){
        const C=p(t,0),D=p(u,0),E=p(u,ru),F=p(t,rt)
        if(horizontal){
          quad(C,D,E,F,0x8a8780,M.stone,FX.wet)
          face(E,F)
        }else{
          quad(D,C,F,E,0x8a8780,M.stone,FX.wet)
          face(F,E)
        }
      }
    }
  }
  if(north)street(true,back,a,east,west||!!lot.westTaper,eastRoad||!!lot.eastTaper)
  if(west)street(false,a,back,south,north||!!lot.northTaper,southRoad||!!lot.southTaper)
}

function roof(w,d,h,rise,tint=0x565854){
  for(const s of [-1,1]){
    const a=w*s/2,b=d*s/2
    quad([-a,h,b],[a,h,b],[a,h+rise,0],[-a,h+rise,0],tint,M.roof)
    triangle([a,h,b],[a,h,-b],[a,h+rise,0],0x938978,M.brick)
  }
}

// Atlas panes pick up the existing glass response and night emission.
function windowPane(x,y,z,w,h){
  const lit=rand()<.3
  panel(x,y,z,w,h,'curtain'+Math.floor(rand(0,9)),lit?0xc5b69a:vary(0x7a8b88),FX.glass,lit?.72:0)
}

function house({slots=7,levels=4,depth=9.4,num=0,family,seed}){
  const w=3.6*slots,h=levels*3.05,gap=3.55
  const identity=family==null?null:estateIdentity(family)
  const [tint,mat]=family!=null?houseFinish(family,seed):pick([[0xc1baa5,M.plaster],[0xb2957c,M.brick],[0x995d47,M.redbrick],[0xccc4ae,M.plaster]])
  // Keep the through-passage open when a loaded neighbour is seen behind it.
  for(const s of [-1,1])box(s*(w+gap)*.25,1.52,0,(w-gap)/2,3.04,depth,tint,mat,FX.wall)
  box(0,(3.04+h)/2,0,w,h-3.04,depth,tint,mat,FX.wall)
  box(0,h+.24,0,w+.57,.48,depth+.64,0x999587,M.stone)
  if(family==null)roof(w+.58,depth+.42,h+.48,.81)
  else{
    const kind=identity.roof
    if(kind===0){
      box(0,h+.74,0,w,.52,depth,tint,mat)
      const rp=stream(key(seed,'proxy roof'))
      if(rp()<.68)flat(rp(-w*.22,w*.22),h+1.01,rp(-depth*.16,depth*.16),w*.26,depth*.38,0x525550,M.asphalt)
      if(rp()<.65)box(rp(-w*.28,w*.28),h+1.26,rp(-depth*.2,depth*.2),1.6,.46,.9,0x2e4358,M.plain,FX.glass)
    }else roof(w+.58,depth,h+.47,kind===1?.95:.61,kind===1?0x855d4e:0x606662)
    const r=stream(key(seed,'roof features')),type=Math.floor(r(0,3)),reach=w*.23
    box(r(-reach,reach),h+(kind?1.78:1.32),0,type===0?2.3:1.7,type===1?2.1:1.53,1.6,0x999587,M.stone)
  }
  for(const side of [-1,1])local(0,0,side*depth/2,side===1?0:PI,()=>{
    for(let i=0;i<slots;i++){
      const x=(i-(slots-1)/2)*3.6
      const projecting=side===1&&balconyBay(identity?.balconies,i,slots)
      for(let k=0;k<levels;k++){
        if(!k&&Math.abs(x)<2)continue
        const y=k*3.05,balcony=projecting&&k>0
        windowPane(x,y+1.55,.058,balcony?2.6:(identity?.window??1.95),balcony?2.05:1.66)
        if(balcony){
          box(x,y+.49,.69,3.18,1,1.39,vary(identity?.paint??0xaaa08c),M.brick,FX.wall)
          if(rand()<.58){
            windowPane(x,y+1.84,1.34,3.08,1.71)
            for(const s of [-1,1])local(x+s*1.54,y+1.84,.67,s*Q,()=>{
              panel(0,0,0,1.34,1.71,M.plain,0x677a76,FX.glass)
            })
          }
        }
      }
    }
  })
  for(const s of [-1,1]){
    local(s*w/2,0,0,s*Q,()=>{
      for(let k=0;k<levels;k++)for(const side of [-1,1])
        windowPane(side*2.92,3.05*k+1.73,.07,1.57,1.47)
      panel(0,h-2,.08,1.57,.97,family!=null?'unit'+(num%64):'no'+num%9)
    })
    if(family==null)for(const t of [-1,1])box(s*w*.281,h+1.12,t*2.745,.65,1.4,.64,0x9d8d74,M.brick)
  }
}

function cottage({width,style}){
  const h=rand(3.035,3.37),w=width-.4,tall=style===1||style===3
  const upper=style===3?w*.624:w,x=(upper-w)/2
  const brick=style===1||style===2,tint=vary(brick?0x98634e:0xc3bba6)
  const frame=pick([0x365e56,0x49675c,0x774739,0x665442,0x506265])
  const eaves=h+(tall?rand(2.81,3.05):0)
  box(0,h/2,0,w,h,5.5,tint,brick?M.redbrick:M.plaster,FX.wall)
  if(tall)box(x,(h+eaves)/2,0,upper,eaves-h,5.5,vary(style===3?0x98634e:0xc3bba6),
    style===3?M.redbrick:M.plaster,FX.wall)
  local(x,0,0,0,()=>roof(upper+.34,6.16,eaves-.13,rand(1.04,1.56)))
  panel(-w*.22,1.17,2.8,style===2?2.63:1.36,2.34,M.wood,frame)
  windowPane(w*.22,1.54,2.8,1.7,1.33)
  for(const s of [-1,1]){
    if(tall)windowPane(x+upper*s*.24,h+1.45,2.8,upper*.253,1.4)
    local(0,0,-2.8,PI,()=>windowPane(s*w*.23,1.63,0,1.3,1.25))
  }
}

function shops(item){
  const {width:w,levels,style,sign,family,seed,variant}=item,{wall,mat,paint,opening}=shopLayout(item)
  const structure=family==null?null:componentKey(seed,'flat structure')
  const pitch=structure===null?2.98:property(structure,'floor pitch')(2.85,3.1),h=4.22+(levels-1)*pitch
  box(0,h/2,0,w-.16,h,7,wall,mat,FX.wall)
  if(variant==='shutter')panel(0,1.38,3.56,opening,2.66,M.shutter,0x8f928b)
  else panel(0,1.38,3.56,opening,2.66,'shelf',0x817c73,FX.shop,.38)
  panel(0,3.53,3.79,w-.34,1.29,sign??'street'+style,0xe4ddc9,FX.neon,.63)
  const a=w/2-.27
  quad([-a,2.34,4.9],[a,2.34,4.9],[a,2.8,3.5],[-a,2.8,3.5],paint,M.paint,FX.canvas)
  panel(0,2.24,4.9,w-.54,.2,M.paint,paint,FX.canvas)
  const n=Math.max(2,Math.round(w/3.18)),span=w/n
  const bay=Math.floor(structure===null?rand(0,n):property(structure,'kitchen bay')(0,n))
  const hasBay=(structure===null?rand():property(structure,'bay presence')())<.53
  for(let i=0;i<n;i++)for(let k=1;k<levels;k++){
    const x=(i+.5-n/2)*span,y=4.22+(k-1)*pitch
    const out=(hasBay||k===1)&&i===bay
    if(out)box(x,y+1.46,3.98,span-.68,2.51,.96,0x9e9279,M.brick,FX.wall)
    windowPane(x,y+1.75,out?4.52:3.55,Math.min(2.18,span-.85),1.52)
    local(0,0,-3.55,PI,()=>windowPane(-x,y+1.75,0,1.61,1.36))
  }
  box(0,h+.12,0,w,.25,7.35,0xa19c90,M.stone)
  const roofDraw=family==null?rand:stream(componentKey(seed,'roof'))
  if(roofDraw()<.48)roof(w-.1,7.22,h+.25,roofDraw(.76,1.26),0x65645b)
  else{
    panel(0,h+.49,3.48,w-.08,.52,mat,wall)
    if(roofDraw()<.79)box(w*(roofDraw()<.5?-.22:.22),h+1.24,1.73,w*.41,2.01,2.6,0x9b8475,M.brick)
  }
}

// Two wings and a short arc keep the corner hotel's rounded skyline.
function corner({width=17}){
  const w=width-4.881,d=9.12,r=3.61,h=5.62+6*2.94
  local(width/2-4.58,0,2.42,0,()=>{
    box(-w/2,h/2,(r-d)/2,w,h,d+r,0xc0b6a3,M.tile,FX.wall)
    box(r/2,h/2,-d/2,r,h,d,0xc0b6a3,M.tile,FX.wall)
    box(-w*.596,h+1.09,-d*.594,5,2.18,3.46,0xa59f90,M.tile)
    const edge=(i,y)=>[r*Math.sin(i*Q/5),y,r*Math.cos(i*Q/5)]
    for(let i=0;i<5;i++){
      quad(edge(i,0),edge(i+1,0),edge(i+1,h),edge(i,h),vary(0x4eb3a0),M.plain,FX.glass,.075)
      quad(edge(i,h),edge(i+1,h),edge(i+1,h+.95),edge(i,h+.95),0xb26155,M.paint)
      triangle([0,h+.95,0],edge(i,h+.95),edge(i+1,h+.95),0x938c7c,M.stone)
    }
    local(0,0,0,Q/2,()=>panel(0,14.756,3.83,1.93,10.17,'hotel',0xffeed4,FX.neon,.93))
    for(const side of [0,1]){
      const span=side?d:w,sign=side?'bank':'pharmacy',bays=side?3:4
      local(side?r:-w/2,0,side?-d/2:r,side*Q,()=>{
        panel(0,1.53,.055,span,3.05,'shelf',0x565f57,FX.shop,.22)
        panel(0,4.09,.1,span,2.18,sign,0xe4daba,FX.neon,.58)
        panel(0,h+.37,.055,span,.77,M.paint,0xb26155)
        for(let k=0;k<6;k++)for(let i=0;i<bays;i++)
          windowPane(span*((i+.5)/bays-.5),7.389+k*2.94,.07,1.94,1.62)
      })
      local(side?-w:(r-w)/2,0,side?(r-d)/2:-d,side?-Q:PI,()=>{
        const count=side?4:5
        for(let k=0;k<6;k++)for(let i=0;i<count;i++)
          windowPane((span+r)*((i+.5)/count-.5),7.24+k*2.94,.065,1.46,1.48)
      })
    }
  })
}

// Match the species-specific height draw in stand.js. Irregular lobes have
// actual volume and cover the branch tips from every viewing direction.
const forms={
  plane:[.95,1.102,.29],poplar:[1.246,1.513,.142],pagoda:[.837,1.078,.37],
  camphor:[.807,1.124,.326],willow:[.942,1.18,.356]
}
function tree({height=7,width=1,species='plane'}){
  const [min,max,reach]=forms[species],age=rand(.859,1.165),h=height*rand(min,max)
  const phase=rand(0,TAU),slender=species==='poplar'
  const spread=Math.min(2.7,h*Math.max(.22,reach)*width*age)
  const tint=vary(slender?0x66783d:0x526634),fork=[0,h*.245,0]
  rod([0,0,0],[0,h*.72,0],height*.024,0x70634f,M.bark,5,height*.008,0,0,false)
  for(let i=0;i<6;i++){
    const a=phase+i*2.39996,l=i?spread*rand(.46,.82):0
    const x=Math.cos(a)*l,z=Math.sin(a)*l,r=spread*rand(.64,.90)
    const y=i?h*rand(slender?.44:.50,.72):h*.80,ry=h*rand(.13,.19)
    if(i)rod(fork,[x,y,z],.065,0x675643,M.bark,3,.022,0,0,false)
    const top=[x+.09*r,y+ry,z],bottom=[x,y-ry*.85,z-.12*r]
    const ring=[]
    for(let k=0;k<7;k++){
      const t=k*TAU/7+a,radius=r*rand(.82,1.20)
      ring.push([x+radius*Math.cos(t),y+ry*rand(-.30,.30),z+radius*Math.sin(t)])
    }
    for(let k=0;k<7;k++){
      const p=ring[k],q=ring[(k+1)%7]
      triangle(q,p,top,vary(tint,rand(.92,1.18)),M.moss)
      triangle(p,q,bottom,vary(tint,rand(.68,.94)),M.moss)
    }
  }
}

function shelter({type,style=0}){
  const tent=type==='marketTent',stall=type==='marketStall',bus=type==='busStop'
  const x=tent?2.017:stall?1.88:bus?3.34:3.8,z=tent?1.64:stall?1.184:bus?1.04:1.37
  const h=tent?2.39:stall?2.31:bus?2.49:2.14
  const col=tent?(style?0xb9322c:0xe77e27):stall?[0x789daa,0x66866d,0xc08e62][style%3]:bus?0x43756a:0x858c86
  if(tent){
    const apex=[0,h+.96,0],corners=[[-x,h,z],[x,h,z],[x,h,-z],[-x,h,-z]]
    for(let i=0;i<4;i++)triangle(corners[i],corners[(i+1)%4],apex,col,M.paint,FX.canvas)
  }else if(stall||bus)roof(x*2,z*2,h,.34,col)
  else quad([-x,h,z],[x,h,z],[x,h+.41,-z],[-x,h+.41,-z],col,M.roof)
  for(const s of [-1,1])for(const t of [-1,1])
    rod([x*s*.952,0,z*t*.94],[x*s*.952,h+(t<0&&type==='bikeShed'?.406:0),z*t*.94],.058,0x6b6050,M.iron,3,.058,0,0,false)
  if(tent||stall)box(0,.485,.36,2.98,.97,.91,0x946842,M.wood)
  else panel(0,1.03,-z*.94,x*1.87,1.79,M.wood,bus?0x788875:0x786650)
}

// Preserve the thin silhouette at both ends of a full-detail wire span.
function streetLine({before=true,after=true,slope=0}){
  const h=12.44
  for(const z of [-5,13]){
    const base=.14,tip=.083,y0=z*slope
    for(let i=0;i<4;i++)local(0,y0,z,i*Q,()=>{
      quad([-base,0,base],[base,0,base],[tip,h+.23,tip],[-tip,h+.23,tip],0x968f7f,M.stone)
    })
    for(const y of [h-.26,h-1.3])box(0,y0+y,z,2.16,.117,.14,0x49443a,M.iron)
  }
  for(const x of [-.97,.97,.64]){
    const low=x===.64,y=h-(low?1.04:0),sag=low?.84:.58
    const point=(z,t)=>[x,y+z*slope-4*sag*t*(1-t),z]
    const points=[point(-18,5/18),point(-14,.5),point(-5,1),point(4,.5),point(13,1),point(18,5/18)]
    for(let i=before?1:3;i<(after?points.length:5);i++){
      const a=points[i-1],b=points[i]
      quad(a,b,[x,b[1]+.036,b[2]],[x,a[1]+.036,a[2]],0x292926)
    }
  }
}

// Silhouettes keep the entrance open and avoid adding distant collisions.
function estateGate(item){
  const design=entryDesign(item),{hand,x,family}=design
  const h=[3.08,3.42,2.87][design.v],tint=family?.wall??0xa99c8b
  for(const u of [-2.25,2.25])box(u,h*.5,0,.64,h,.83,tint,M.plaster)
  box(-6.1*hand,.85,0,2.6,1.7,.4,family?.base??0x986d5b,M.brick)
  box(x,1.25,0,3.12,2.5,3.08,tint,M.plaster)
  entryRoof(item,design,true)
  for(const x of [-3.7*hand,3.45*hand]){
    box(x,.96,0,1.7,.08,.07,0x535c58,M.iron)
    box(x,1.75,0,1.7,.08,.07,0x535c58,M.iron)
  }
}
function marketArch({plate='marketSign'}){
  for(const x of [-2.84,2.84])box(x,2.31,0,.2,4.62,.2,0x783926,M.iron)
  box(0,3.986,0,5.69,1.194,.177,0x864329,M.iron)
  for(const angle of [0,PI])local(0,4,0,angle,()=>panel(0,0,.095,5.43,1.139,plate,0xf8f0d3,FX.neon,.33))
}
function yardScene({variant=0}){
  const v=((Math.trunc(variant)%4)+4)%4
  if(v===0){
    box(0,.42,0,.26,.84,.26,0x88877c,M.stone)
    box(0,.84,0,1.12,.08,.82,0xa4a092,M.stone)
    for(const x of [-1.15,1])box(x,.24,.15,.4,.48,.38,0x896b4e,M.wood)
  }else if(v===2){
    for(const x of [-1.7,1.7])box(x,1.1,0,.08,2.2,.08,0x6c6c60,M.iron)
    box(0,2.15,0,3.4,.07,.07,0x6c6c60,M.iron)
    panel(0,1.49,.01,1.55,1.06,M.plain,0xc2bcb0,FX.fabric)
  }else{
    box(0,.5,0,1.6,1,.8,v===1?0x5a5751:0x847363,M.wood)
    box(1.2,.22,0,.65,.44,.56,0x9d8870,M.wood)
  }
}

const models={
  streetLine,
  lakeshore:item=>lakeshore(item,true),
  waterTower:item=>waterTower(item,true),
  countryGround:item=>countryGround(item,true),riverBelt:item=>riverBelt(item,true),
  parkPavilion:item=>parkPavilion(item,true),pingPongTable:item=>pingPongTable(item,true),
  flowerBed:item=>flowerBed(item,true),parkWall:item=>parkWall(item,true),parkPatch:item=>parkPatch(item,true),
  hospital:item=>hospital(item,true),cinema:item=>cinema(item,true),school:item=>school(item,true),
  flagPole:item=>flagPole(item,true),basketballHoop:item=>basketballHoop(item,true),
  schoolGate:item=>schoolGate(item,true),civicShop:item=>civicShop(item,true),
  trafficLight:item=>trafficLight(item,true),pointTower:item=>pointTower(item,true),
  textileMill:()=>textileMillProxy(),
  townGround:ground,estateGate,gate:estateGate,marketArch,yardScene,house,oldLaneHouse:cottage,highStreet:shops,arcadeCorner:corner,tree,
  bikeShed:shelter,busStop:shelter,marketStall:shelter,marketTent:shelter,
  brickStores(){
    box(0,1.19,-.14,8.62,2.38,3.88,0xa47760,M.brick,FX.wall)
    quad([-4.38,2.38,2.12],[4.38,2.38,2.12],[4.38,2.67,-2.12],[-4.38,2.67,-2.12],0x7c8380,M.roof)
    for(const x of [-2.82,0,2.82])panel(x,1.09,1.88,1.54,2.05,M.wood,0x5d6256)
  },
  patchedWall({width}){box(0,1.18,0,width,2.36,.28,0xa28e77,M.brick,FX.wall)},
  lamp(){
    rod([0,0,0],[0,4.34,0],.085,0x6c7266,M.iron,4,.062,0,0,false)
    rod([0,4.34,0],[0,4.4,1.24],.093,0x787970,M.iron,3,.087,0,0,false)
  }
}

// The renderer culls a distant block as a whole. Collect the geometry
// builder's spatial bins into one draw with no per-object render state.
export function blockProxy(plan){
  return seeded(0,()=>{
    begin()
    for(const item of plan){
      const {type,x,y=0,z,yaw=0,seed=treeSeed(x,z)}=item
      if(Object.hasOwn(models,type))seeded(seed,()=>local(x,y,z,yaw,()=>models[type](item)))
    }
    const world=finish(),meshes=world.meshes
    if(meshes.length>1){
      const data=new Float32Array(meshes.reduce((n,m)=>n+m.data.length,0))
      const Index=data.length/stride>65535?Uint32Array:Uint16Array
      const index=new Index(meshes.reduce((n,m)=>n+m.index.length,0))
      let offset=0,k=0
      for(const mesh of meshes){
        data.set(mesh.data,offset)
        const start=offset/stride
        for(const i of mesh.index)index[k++]=start+i
        offset+=mesh.data.length
      }
      world.meshes=[{data,index,detail:0}]
    }
    world.surfaces=[]
    return world
  })
}
