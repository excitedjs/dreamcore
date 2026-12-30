// Packed transferable exact structural support index + Int32 288x288 height raster (RFC §4.4).
// Queries the EXACT clipped structural triangles by barycentric interpolation inside 1 m spatial bins,
// returning exact height in metres, -Infinity for classified non-walkable surfaces, or null out-of-tile.
import {Q,TILE_SIZE,TILE_TICKS} from './limits.js'

export const NO_SUPPORT=-2147483648
export const KIND_WALKABLE=1
export const KIND_STAIR=2
export const KIND_NONWALKABLE=3

const BINS=TILE_SIZE // 36 bins of 1 m each per axis
const RASTER_N=288   // 12.5 cm resolution matching existing window.js heights raster

// Pack tile-local structural triangles (array of {tri:[[xQ,yQ,zQ]x3], passable, isStair})
// where xQ, zQ are relative to the tile center in [-18*Q, +18*Q].
export function packSupport(structuralTris,{raster=true}={}){
  const nTris=structuralTris.length
  // XZ stay on the exact integer lattice (±18,432 ticks). A graded
  // height can carry fractions of a tick: preserve the GPU vertex value.
  // Truncating that height can turn a millimetre-wide join into a cliff.
  const xyzQ=new Float32Array(nTris*9)
  const triIdx=new Uint32Array(nTris*3)
  const kind=new Uint8Array(nTris)
  const buckets=Array.from({length:BINS*BINS},()=>[])
  const halfQ=TILE_TICKS/2

  for(let i=0;i<nTris;i++){
    const {tri,passable=true,isStair=false}=structuralTris[i]
    let minX=Infinity, maxX=-Infinity, minZ=Infinity, maxZ=-Infinity
    for(let k=0;k<3;k++){
      const [xQ,yQ,zQ]=tri[k]
      xyzQ[i*9+k*3]=xQ
      xyzQ[i*9+k*3+1]=yQ
      xyzQ[i*9+k*3+2]=zQ
      triIdx[i*3+k]=i*3+k
      if(xQ<minX)minX=xQ; if(xQ>maxX)maxX=xQ
      if(zQ<minZ)minZ=zQ; if(zQ>maxZ)maxZ=zQ
    }
    kind[i]=!passable?KIND_NONWALKABLE:isStair?KIND_STAIR:KIND_WALKABLE
    const bx0=Math.max(0,Math.min(BINS-1,Math.floor((minX+halfQ)/Q)))
    const bx1=Math.max(0,Math.min(BINS-1,Math.floor((maxX+halfQ)/Q)))
    const bz0=Math.max(0,Math.min(BINS-1,Math.floor((minZ+halfQ)/Q)))
    const bz1=Math.max(0,Math.min(BINS-1,Math.floor((maxZ+halfQ)/Q)))
    for(let bz=bz0;bz<=bz1;bz++)for(let bx=bx0;bx<=bx1;bx++)buckets[bz*BINS+bx].push(i)
  }

  const binStart=new Uint32Array(BINS*BINS+1)
  let totalRefs=0
  for(let b=0;b<BINS*BINS;b++){binStart[b]=totalRefs;totalRefs+=buckets[b].length}
  binStart[BINS*BINS]=totalRefs
  const binTri=new Uint32Array(totalRefs)
  let ptr=0
  for(let b=0;b<BINS*BINS;b++)for(const t of buckets[b])binTri[ptr++]=t

  // Also build 288x288 Int32 millimetres diagnostic/compatibility raster sampled at cell centers.
  const packed={xyzQ,tri:triIdx,kind,binStart,binTri}
  if(raster)packed.heights=rasterizeSupport(packed)
  return packed
}

// Materialize the compatibility raster on demand when requested by a caller.
export function rasterizeSupport(packed){
  const heights=new Int32Array(RASTER_N*RASTER_N)
  const sampler=createSupportSampler(packed,0,0)
  for(let iz=0;iz<RASTER_N;iz++)for(let ix=0;ix<RASTER_N;ix++){
    const lx=-18+(ix+0.5)*TILE_SIZE/RASTER_N
    const lz=-18+(iz+0.5)*TILE_SIZE/RASTER_N
    const h=sampler(lx,lz)
    heights[iz*RASTER_N+ix]=Number.isFinite(h)?Math.round(h*1000):NO_SUPPORT
  }
  return heights
}

// Create a Walker-compatible surface sampler(x, z) for a tile placed at world offset (ox, oz).
// Enforces STRICT half-open ownership [-18, +18) x [-18, +18) so every seam point has ONE owner,
// and returns -Infinity for any uncovered interior point (NEVER null, preventing Walker 0-floor fallback!).
export function createSupportSampler(packed,ox=0,oz=0){
  const {xyzQ,kind,binStart,binTri}=packed
  const half=TILE_SIZE/2
  const eps=1e-6
  return function sampleSupport(x,z){
    const lx=x-ox, lz=z-oz
    if(lx<-half||lx>=half||lz<-half||lz>=half)return null
    const bx=Math.max(0,Math.min(BINS-1,Math.floor(lx+half)))
    const bz=Math.max(0,Math.min(BINS-1,Math.floor(lz+half)))
    const bi=bz*BINS+bx
    const pX=lx*Q, pZ=lz*Q
    let bestY=-Infinity, hitWalkable=false
    for(let idx=binStart[bi],end=binStart[bi+1];idx<end;idx++){
      const t=binTri[idx], base=t*9
      const ax=xyzQ[base], ay=xyzQ[base+1], az=xyzQ[base+2]
      const bx0=xyzQ[base+3], by0=xyzQ[base+4], bz0=xyzQ[base+5]
      const cx0=xyzQ[base+6], cy0=xyzQ[base+7], cz0=xyzQ[base+8]
      const den=(bx0-ax)*(cz0-az)-(bz0-az)*(cx0-ax)
      if(Math.abs(den)<1e-6)continue
      const wA=((bx0-pX)*(cz0-pZ)-(bz0-pZ)*(cx0-pX))/den
      const wB=((cx0-pX)*(az-pZ)-(cz0-pZ)*(ax-pX))/den
      const wC=1-wA-wB
      if(wA>=-eps&&wB>=-eps&&wC>=-eps){
        if(kind[t]!==KIND_NONWALKABLE){
          const y=(wA*ay+wB*by0+wC*cy0)/Q
          if(!hitWalkable||y>bestY){bestY=y;hitWalkable=true}
        }
      }
    }
    return hitWalkable?bestY:-Infinity
  }
}

export function transferListOf(packed){
  return [
    packed.xyzQ.buffer,
    packed.tri.buffer,
    packed.kind.buffer,
    packed.binStart.buffer,
    packed.binTri.buffer,
    ...(packed.heights?[packed.heights.buffer]:[]),
  ]
}
