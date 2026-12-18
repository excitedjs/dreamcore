// L0 Regional Geology & Climate continuous field (4608 m knot pitch, smoothstep interpolation).
// Pure function of (root, U, V) — never imports settlements, roads, buildings or geometry.
import {child,unit,bits} from './seed.js'
import {floorDiv,euclidMod} from './frame.js'
import {REGION_PITCH} from './limits.js'

const clamp=(x,a,b)=>x<a?a:x>b?b:x
export const smooth=t=>{const u=clamp(t,0,1);return u*u*(3-2*u)}
export const mix=(a,b,t)=>a+(b-a)*t

// Pinned polynomial value-noise over signed integer lattice knots (zero engine-dependent Math.sin branches).
export function latticeVal(node,role,ix,iz){
  return unit(node,role,ix,iz)*2-1
}

export function smoothNoise2D(node,role,U,V,pitch){
  const gx=U/pitch, gz=V/pitch
  const ix=Math.floor(gx), iz=Math.floor(gz)
  const tx=smooth(gx-ix), tz=smooth(gz-iz)
  const v00=latticeVal(node,role,ix,iz)
  const v10=latticeVal(node,role,ix+1,iz)
  const v01=latticeVal(node,role,ix,iz+1)
  const v11=latticeVal(node,role,ix+1,iz+1)
  return mix(mix(v00,v10,tx),mix(v01,v11,tx),tz)
}

export function regionNode(root,rx,rz){
  return child(root,'region',rx,rz)
}

export function geoClimateNode(root,kx,kz){
  const rx=floorDiv(kx,4), rz=floorDiv(kz,4)
  const sx=euclidMod(kx,4), sz=euclidMod(kz,4)
  return child(regionNode(root,rx,rz),'geoClimate',sx,sz)
}

const ROCK_TYPES=Object.freeze(['sandstone','shale','granite','alluvium'])
const knotCache=new Map()

function knotProps(root,kx,kz){
  const ck=`${root.id}/${kx}/${kz}`
  const hit=knotCache.get(ck)
  if(hit){knotCache.delete(ck);knotCache.set(ck,hit);return hit}
  const n=geoClimateNode(root,kx,kz)
  const strike=unit(n,'strike',0)*Math.PI
  const res=Object.freeze({
    kx,kz,
    strike,
    ca:Math.cos(strike),
    sa:Math.sin(strike),
    hardness:unit(n,'hardness',0),
    rainfall:unit(n,'rain',0),
    moisture:unit(n,'moisture',0),
    agSuit:unit(n,'ag',0),
    rangeAmp:22+19*unit(n,'amp',0), // 22..41 m
    rockIdx:bits(n,'rockType',0)&3,
  })
  if(knotCache.size>=128)knotCache.delete(knotCache.keys().next().value)
  knotCache.set(ck,res)
  return res
}

export function geologyAt(root,U,V){
  const gx=U/REGION_PITCH, gz=V/REGION_PITCH
  const kx=Math.floor(gx), kz=Math.floor(gz)
  const tx=smooth(gx-kx), tz=smooth(gz-kz)
  const p00=knotProps(root,kx,kz), p10=knotProps(root,kx+1,kz)
  const p01=knotProps(root,kx,kz+1), p11=knotProps(root,kx+1,kz+1)
  const bi=f=>mix(mix(p00[f],p10[f],tx),mix(p01[f],p11[f],tx),tz)
  const w00=(1-tx)*(1-tz), w10=tx*(1-tz), w01=(1-tx)*tz, w11=tx*tz
  const weights=[0,0,0,0]
  weights[p00.rockIdx]+=w00; weights[p10.rockIdx]+=w10; weights[p01.rockIdx]+=w01; weights[p11.rockIdx]+=w11
  let dom=0
  for(let k=1;k<4;k++)if(weights[k]>weights[dom])dom=k
  return {
    hardness:bi('hardness'),
    rainfall:bi('rainfall'),
    moisture:bi('moisture'),
    agSuit:bi('agSuit'),
    rangeAmp:bi('rangeAmp'),
    rock:ROCK_TYPES[dom],
    rockWeights:weights,
    // Expose the 4 compact-support knots with fixed orientations so terrain blends scalar fields cleanly
    // with ZERO atan2 branch cuts and ZERO unbounded coordinate-rotation frequency!
    knots:[
      {...p00,w:w00},
      {...p10,w:w10},
      {...p01,w:w01},
      {...p11,w:w11},
    ],
  }
}
