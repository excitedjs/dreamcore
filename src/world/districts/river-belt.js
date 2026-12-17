import {M,FX,TAU,seeded,rand,pick,vary,quad,triangle,flat,box,rod,wire,solid,at,local} from '../geometry.js'
import {grassFan} from '../vegetation/understory.js'
import {key,stream} from '../world-seed.js'

const edge=18, water=-.48, road=-.071, step=.75
const lakePeriod=18
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x))
const smooth=x=>{x=clamp(x,0,1);return x*x*(3-2*x)}
const phase=(seed,salt)=>{
  let x=(seed^salt)>>>0
  x=Math.imul(x^(x>>>16),0x7feb352d)
  x=Math.imul(x^(x>>>15),0x846ca68b)
  return ((x^(x>>>16))>>>0)/4294967296*TAU
}

// Each 18-row cell contains one seed-jittered reach. Checking neighbouring
// cells gives the closest center on both sides of zero, including negative rows.
function reach(seed,cell){
  let x=(seed^Math.imul(cell,0x9e3779b1)^0x6d2b79f5)>>>0
  x=Math.imul(x^(x>>>16),0x7feb352d)
  x=Math.imul(x^(x>>>15),0x846ca68b)
  return cell*lakePeriod+3+(((x^(x>>>16))>>>0)%12)
}
export function lakeRow(seed,nearRow){
  const cell=Math.floor(nearRow/lakePeriod)
  let best=reach(seed>>>0,cell-1)
  for(let i=cell;i<=cell+1;i++){
    const candidate=reach(seed>>>0,i)
    if(Math.abs(candidate-nearRow)<Math.abs(best-nearRow))best=candidate
  }
  return best
}

export function riverProfile(seed,globalZ){
  const p=phase(seed,0x9e3779b9),q=phase(seed,0x85ebca6b)
  const centerRow=lakeRow(seed,(globalZ-18)/36)
  const lake=smooth(1-Math.abs(globalZ-(centerRow*36+18))/100)
  const center=(2.15*Math.sin(globalZ/95+p)+.85*Math.sin(globalZ/39+q))*(1-.78*lake)
  const width=7.6+2.1*(.5+.5*Math.sin(globalZ/58+q))+
    1.3*(.5+.5*Math.sin(globalZ/23+p))+17.1*lake
  const half=Math.min(width/2,15.15-Math.abs(center))
  // Small asymmetric coves soften the long bends without introducing row seams.
  const leftRipple=.17*Math.sin(globalZ/3.8+p)+.09*Math.sin(globalZ/1.9+q)
  const rightRipple=.17*Math.sin(globalZ/4.6+q)+.09*Math.sin(globalZ/2.1+p)
  return [clamp(center-half+leftRipple,-15.35,15.35),clamp(center+half+rightRipple,-15.35,15.35)]
}

// Interpolate the very same stations used to tessellate the visible banks.
function stationTable(seed,row){
  return Array.from({length:49},(_,i)=>riverProfile(seed,row*36+i*step))
}
function sampleStation(table,z){
  const n=Math.min(47,Math.max(0,Math.floor((z+edge)/step)))
  const t=clamp((z+edge-n*step)/step,0,1)
  const A=table[n],B=table[n+1]
  return [A[0]+(B[0]-A[0])*t,A[1]+(B[1]-A[1])*t]
}
function slopeHeight(x,left,right){
  const distance=x<left?left-x:x>right?x-right:0
  return water+(0-water)*clamp(distance/1.25,0,1)
}
function strip(a,b,c,d,color,mat,fx=0){quad(a,b,c,d,color,mat,fx)}

// A few open planks and a low, pointed hull sit at the actual waterline.
function skiff(x,z,shore,heightAt,seed){
  const n=8, length=3.25, tint=stream(seed)(.94,1.06)
  const point=(i,s,upper)=>{
    const t=2*i/n-1, w=.48*(1-Math.pow(Math.abs(t),1.7))+.04
    return [x+s*w*(upper?1:.66),water+(upper?.24:-.12)+.12*Math.pow(Math.abs(t),4),z+t*length/2]
  }
  for(let i=0;i<n;i++)for(const side of [-1,1]){
    const a=point(i,side,false),b=point(i+1,side,false),c=point(i+1,side,true),d=point(i,side,true)
    if(side<0)quad(a,b,c,d,vary(0x684b37,tint),M.wood)
    else quad(b,a,d,c,vary(0x76543c,tint),M.wood)
    rod(d,c,.027,vary(0x473d2d,tint),M.wood,4,.027,0,0,false)
  }
  for(const dz of [-.68,.25,.84])box(x,water+.105,z+dz,.70,.045,.19,vary(0x9b7751,tint),M.wood)
  const postX=shore+1.02,postY=heightAt(postX,z+2)
  rod([postX,postY-.08,z+2],[postX,postY+.42,z+2],.055,0x6c5940,M.wood,5)
  wire([x+.2,water+.25,z+1.5],[postX,postY+.33,z+2],.08,.012,0xa18d6b,6)
}

// Tiny embedded stones and mud patches follow the same interpolated slope as
// the ground; each corner samples its own height so nothing hovers above it.
function pebble(x,z,r,heightAt){
  const color=vary(pick([0x777969,0x89877a,0x6f7165,0x9b9883]))
  const corners=[]
  for(let i=0;i<6;i++){
    const a=i*TAU/6,d=r*rand(.72,1.08),u=x+Math.cos(a)*d,v=z+Math.sin(a)*d*.7
    corners.push([u,heightAt(u,v)-.012,v])
  }
  const top=[x,heightAt(x,z)+r*rand(.24,.46),z]
  for(let i=0;i<6;i++)triangle(corners[(i+1)%6],corners[i],top,color,M.stone)
}
function mudPatch(x,z,r,heightAt){
  const color=vary(pick([0x7d765b,0x898064,0x6f7155,0x94886b]),rand(.94,1.06))
  const points=[]
  for(let i=0;i<7;i++){
    const a=i*TAU/7,d=r*rand(.72,1.12),u=x+Math.cos(a)*d,v=z+Math.sin(a)*d*1.25
    points.push([u,heightAt(u,v)+.007,v])
  }
  const middle=[x,heightAt(x,z)+.008,z]
  for(let i=0;i<7;i++)triangle(middle,points[(i+1)%7],points[i],color,M.plain)
}
function lily(x,z,r){
  const y=water+.014,angle=rand(0,TAU),col=vary(pick([0x657e47,0x768a50,0x526e46]))
  const rim=a=>[x+Math.cos(a+angle)*r,y,z+Math.sin(a+angle)*r*.73]
  for(let i=0;i<7;i++)triangle([x,y,z],rim((i+1)*TAU/8),rim(i*TAU/8),col)
}

export function riverBelt(item,proxy=false){
  const seed=item.seed>>>0,row=item.row??0,north=item.north??0
  const base=at(0,0,0)[1],roadEnd=-edge+north
  // The column seed controls shared shore shape. A row seed then addresses
  // independent roles and individual sites, so edits to one cannot move another.
  const rowSeed=key(seed,`river:${row}`),role=name=>key(rowSeed,name)
  const table=stationTable(seed,row)
  const outline=z=>sampleStation(table,z)
  const terrain=(x,z)=>{
    if(Math.abs(x)>edge||Math.abs(z)>edge)return null
    if(north>0&&z<=roadEnd)return base+road
    if(x>=-17.5&&x<=-16.6)return base+.004
    const [l,r]=outline(z)
    return base+slopeHeight(x,l,r)
  }
  // Include the road edge as a station, without affecting the profile sampling.
  const cuts=Array.from({length:49},(_,i)=>-edge+i*step)
  if(north>0&&!cuts.some(z=>Math.abs(z-roadEnd)<1e-8))cuts.push(roadEnd)
  cuts.sort((a,b)=>a-b)
  for(let i=1;i<cuts.length;i++){
    const a=cuts[i-1],b=cuts[i],[l,r]=outline(a),[L,R]=outline(b)
    const A=[-edge,l-1.25,l-.82,l-.32,l,r,r+.32,r+.82,r+1.25,edge]
    const B=[-edge,L-1.25,L-.82,L-.32,L,R,R+.32,R+.82,R+1.25,edge]
    const heights=[0,0,water*(1-.82/1.25),water*(1-.32/1.25),water,
      water,water*(1-.32/1.25),water*(1-.82/1.25),0,0]
    const bands=[0x777e58,0x7d805b,0x8d8667,0x79745b,0x526d63,
      0x79745b,0x8d8667,0x7d805b,0x777e58]
    // Variation is tied to global coordinates, so neighboring tiles agree.
    const tone=.96+.045*Math.sin((row*36+18+(a+b)/2)/5.7+phase(seed,0x8393))
    for(let j=0;j<9;j++){
      if(north>0&&b<=roadEnd+1e-8&&j!==4)continue
      const color=j===4?bands[j]:vary(bands[j],tone)
      strip([A[j],heights[j],a],[B[j],heights[j],b],
        [B[j+1],heights[j+1],b],[A[j+1],heights[j+1],a],
        color,j===4?M.plain:j===0||j===8?M.moss:M.soil,j===4?FX.pool:0)
    }
    if(!proxy&&!(north>0&&b<=roadEnd+1e-8)){
      // Overlap adjacent volumes slightly, but never occupy the outer bank path.
      const left=clamp(Math.min(l,L)-.08,-15.45,15.45),right=clamp(Math.max(r,R)+.08,-15.45,15.45)
      solid((left+right)/2,.35,(a+b)/2,right-left,2.1,b-a,false)
    }
  }
  if(north>0){
    // Flat road matches neighbouring urban roads in UV phase and wetness datum.
    const uvScale=13/36
    quad([-edge,road,-edge+north],[edge,road,-edge+north],[edge,road,-edge],[-edge,road,-edge],
      0x696865,M.asphalt,FX.wet,road,[-edge*uvScale,-edge*uvScale,edge*uvScale,(-edge+north)*uvScale])
    const [l0,r0]=outline(-edge),[l1,r1]=outline(roadEnd)
    const left=Math.max(-15.45,Math.min(l0,l1)-.4),right=Math.min(15.45,Math.max(r0,r1)+.4)
    const width=right-left,center=(left+right)/2
    const bridgeTint=stream(role('bridge'))(.96,1.04)
    // A continuous slab seals the road and carries a pair of low parapets.
    box(center,road-.155,-edge+north/2,width,.30,north,vary(0x777467,bridgeTint),M.stone)
    // Seal both road edges against the land while leaving the water opening
    // beneath the bridge. The slab itself closes the upper part of that gap.
    const cut=1.25*(road-water)/(-water),bottom=road-.30
    const bottomCut=1.25*(bottom-water)/(-water)
    for(const [z,L,R,sign] of [[-edge,l0,r0,-1],[roadEnd,l1,r1,1]]){
      const seams=[-edge,L-1.25,L-cut,L-bottomCut,L,R,R+bottomCut,R+cut,R+1.25,edge]
      for(let i=1;i<seams.length;i++){
        if(i===5)continue // open channel
        const a=seams[i-1],b=seams[i],ya=slopeHeight(a,L,R),yb=slopeHeight(b,L,R)
        const above=ya>=road-1e-8&&yb>=road-1e-8
        const below=ya<=bottom+1e-8&&yb<=bottom+1e-8
        if(!above&&!below)continue
        const low=above?road:Math.min(ya,bottom),high=above?ya:bottom
        const lowB=above?road:Math.min(yb,bottom),highB=above?yb:bottom
        const A=[a,low,z],B=[b,lowB,z],C=[b,highB,z],D=[a,high,z]
        if(sign>0)quad(A,B,C,D,vary(0x7d7c6d,bridgeTint),M.stone)
        else quad(B,A,D,C,vary(0x7d7c6d,bridgeTint),M.stone)
      }
    }
    if(!proxy){
      for(const x of [left+width*.24,left+width*.76])
        box(x,water-.16,-edge+north/2,.52,.68,Math.max(.6,north-.35),vary(0x6c6e60,bridgeTint),M.stone)
    }
    for(const z of [-edge+.13,roadEnd-.13]){
      if(!proxy){
        solid(center,.50,z,width,1.15,.22)
        box(center,road+.09,z,width,.18,.22,vary(0x77766a,bridgeTint),M.stone)
        box(center,road+.78,z,width,.13,.22,vary(0xa19c88,bridgeTint),M.stone)
        const count=Math.ceil(width/2.25),dx=width/count
        for(let i=0;i<=count;i++){
          const x=left+dx*i
          box(x,road+.43,z,.17,.80,.23,vary(0x8c897c,bridgeTint),M.stone)
          box(x,road+.86,z,.22,.08,.25,vary(0xaaa491,bridgeTint),M.stone)
          if(i<count){
            box(x+dx/2,road+.31,z,dx-.17,.11,.13,vary(0x878779,bridgeTint),M.stone)
            box(x+dx/2,road+.57,z,dx-.17,.11,.13,vary(0x939184,bridgeTint),M.stone)
            for(let j=1;j<=3;j++)box(x+dx*j/4,road+.44,z,.065,.28,.10,vary(0x969486,bridgeTint),M.stone)
          }
        }
      }else box(center,.42,z,width,.10,.12,0x716d59,M.wood)
    }
  }
  // An unbroken packed-earth towpath stays outside every water collision.
  const pathStart=north>0?roadEnd:-edge
  if(pathStart<edge)flat(-17.05,.004,(pathStart+edge)/2,.9,edge-pathStart,0x9b967a,M.soil)
  if(!proxy){
    const heightAt=(x,z)=>{const [l,r]=outline(z);return slopeHeight(x,l,r)}
    // Uneven colonies leave open mud between lush fans. All roots are on the
    // sampled slope and well inside the tile, towpath and future tree strip.
    for(let group=0;group<68;group++)seeded(key(role('reeds'),String(group)),()=>{
      const z=rand(Math.max(-16.7,roadEnd+(north?1.1:0)),16.7),side=rand()<.5?-1:1
      const [l,r]=outline(z),bank=side<0?l:r,offset=rand(.25,1.6)
      for(let j=0,n=2+Math.floor(rand(0,3));j<n;j++)seeded(key(role('reed-plants'),`${group}:${j}`),()=>{
        const v=z+rand(-.38,.38),u=bank+side*offset+rand(-.18,.18)
        if(u<-16.45||u>17.1||v<-17.3||v>17.3)return
        const size=rand(.35,.75),height=rand(.28,.88)
        const color=vary(pick([0x687a3d,0x788b47,0x879650,0x9a9c59,0x617544]),rand(.88,1.12))
        local(u,heightAt(u,v)-.025,v,rand(0,TAU),()=>grassFan(size,height,color))
      })
    })
    for(let i=0;i<48;i++)seeded(key(role('shore-sites'),String(i)),()=>{
      const z=rand(Math.max(-17,roadEnd+(north?.7:0)),17),side=rand()<.5?-1:1
      const [l,r]=outline(z),bank=side<0?l:r,x=bank+side*rand(.45,1.05)
      if(x<-16.15||x>17.15)return
      const mudSize=rand(.13,.28),stoneSite=stream(key(role('stone-sites'),String(i)))
      const hasStone=stoneSite()<.57,stoneSize=stoneSite(.07,.16)
      seeded(key(role('mud'),String(i)),()=>mudPatch(x,z,mudSize,heightAt))
      if(hasStone)seeded(key(role('stones'),String(i)),()=>pebble(x+side*.15,z,stoneSize,heightAt))
    })
    const boatZ=8,[bl,br]=outline(boatZ),[bl0,br0]=outline(boatZ-2),[bl1,br1]=outline(boatZ+2)
    const hasBoat=br-bl>12&&Math.min(br0-bl0,br1-bl1)>11.5&&br<14.5&&Math.min(br0,br1)>br-.6
    for(let i=0;i<38;i++)seeded(key(role('lily-sites'),String(i)),()=>{
      const z=rand(Math.max(-17,roadEnd+(north?.5:0)),17),[l,r]=outline(z)
      const side=rand()<.5?-1:1,x=side<0?l+rand(.4,1.5):r-rand(.4,1.5)
      const radius=rand(.10,.22)
      if(hasBoat&&Math.abs(z-boatZ)<2.5&&x>br-2.3)return
      if(x-radius>l&&x+radius<r)seeded(key(role('lilies'),String(i)),()=>lily(x,z,radius))
    })
    if(hasBoat)skiff(br-1.2,boatZ,br,heightAt,role('boat'))
  }
  return terrain
}
