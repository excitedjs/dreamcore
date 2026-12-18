// Exact fixed-point coordinates (Q = 1024 ticks/m), Euclidean tile arithmetic,
// and lossless quarter-turn transforms between survey space (U, V) and display space (x, z).
import {Q,TILE_SIZE,TILE_TICKS,MAX_SAFE_TILE} from './limits.js'

export function normZero(x){return x===0?0:x}

// Quantize metres to signed integer ticks (nearest, ties toward +Infinity; exact for integer tick multiples).
export function toQ(metres){
  if(!Number.isFinite(metres))throw new RangeError(`Non-finite coordinate: ${metres}`)
  const scaled=metres*Q
  return normZero(Number.isInteger(scaled)?scaled:Math.floor(scaled+0.5))
}

export function fromQ(ticks){
  return normZero(ticks/Q)
}

export function floorDiv(a,b){
  if(typeof a==='bigint'||typeof b==='bigint'){
    const A=BigInt(a), B=BigInt(b)
    if(B<=0n)throw new RangeError('Divisor must be positive')
    const q=A/B, r=A%B
    return r<0n?q-1n:q
  }
  if(b<=0)throw new RangeError('Divisor must be positive')
  return normZero(Math.floor(a/b))
}

export function euclidMod(a,b){
  if(typeof a==='bigint'||typeof b==='bigint'){
    const A=BigInt(a), B=BigInt(b)
    return ((A%B)+B)%B
  }
  return normZero(((a%b)+b)%b)
}

export function assertTileAddress(i,j,halo=0){
  if(!Number.isSafeInteger(i)||!Number.isSafeInteger(j))
    throw new RangeError(`Non-integer tile address: (${i}, ${j})`)
  if(Math.abs(i)+halo>MAX_SAFE_TILE||Math.abs(j)+halo>MAX_SAFE_TILE)
    throw new RangeError(`Tile address outside safe domain: (${i}, ${j})`)
}

// Create immutable world survey-to-display frame from home origin ticks (u0Q, v0Q) and quarter turn 0..3.
// Quarter-turn matrices match src/world/town.js rotation conventions:
// turn 0: (+du, +dv), turn 1: (+dv, -du), turn 2: (-du, -dv), turn 3: (-dv, +du)
export function createFrame(u0Q,v0Q,turn){
  const t=((turn%4)+4)%4
  const oU=normZero(Math.trunc(u0Q)), oV=normZero(Math.trunc(v0Q))
  return Object.freeze({
    u0Q:oU,v0Q:oV,turn:t,
    // Point transform: survey ticks -> display ticks.
    pointToDisplay(uQ,vQ){
      const du=uQ-oU, dv=vQ-oV
      if(t===0)return [normZero(du),normZero(dv)]
      if(t===1)return [normZero(dv),normZero(-du)]
      if(t===2)return [normZero(-du),normZero(-dv)]
      return [normZero(-dv),normZero(du)]
    },
    // Point inverse: display ticks -> survey ticks.
    pointToSurvey(xQ,zQ){
      let du,dv
      if(t===0){du=xQ;dv=zQ}
      else if(t===1){du=-zQ;dv=xQ}
      else if(t===2){du=-xQ;dv=-zQ}
      else{du=zQ;dv=-xQ}
      return [normZero(oU+du),normZero(oV+dv)]
    },
    // Vector transform (excludes origin translation).
    vecToDisplay(du,dv){
      if(t===0)return [normZero(du),normZero(dv)]
      if(t===1)return [normZero(dv),normZero(-du)]
      if(t===2)return [normZero(-du),normZero(-dv)]
      return [normZero(-dv),normZero(du)]
    },
    vecToSurvey(dx,dz){
      if(t===0)return [normZero(dx),normZero(dz)]
      if(t===1)return [normZero(-dz),normZero(dx)]
      if(t===2)return [normZero(-dx),normZero(-dz)]
      return [normZero(dz),normZero(-dx)]
    },
    // Half-open tile ownership [36i, 36(i+1)) x [36j, 36(j+1)) in display ticks.
    tileOfDisplay(xQ,zQ){
      return [floorDiv(xQ,TILE_TICKS),floorDiv(zQ,TILE_TICKS)]
    },
    tileBoundsDisplay(i,j){
      assertTileAddress(i,j)
      const x0=i*TILE_TICKS, z0=j*TILE_TICKS
      return Object.freeze({x0,x1:x0+TILE_TICKS,z0,z1:z0+TILE_TICKS,cx:x0+TILE_TICKS/2,cz:z0+TILE_TICKS/2})
    },
    // Exact local metres relative to tile center (x - cx) / Q.
    toTileLocalM(xQ,zQ,i,j){
      const cx=i*TILE_TICKS+TILE_TICKS/2, cz=j*TILE_TICKS+TILE_TICKS/2
      return [fromQ(xQ-cx),fromQ(zQ-cz)]
    },
    // Tile-local metres back to display ticks.
    fromTileLocalM(lx,lz,i,j){
      const cx=i*TILE_TICKS+TILE_TICKS/2, cz=j*TILE_TICKS+TILE_TICKS/2
      return [normZero(cx+toQ(lx)),normZero(cz+toQ(lz))]
    },
  })
}

// Exact 2D signed cross product (b-a) x (c-a) using BigInt to guarantee zero precision loss.
export function orient2D(ax,az,bx,bz,cx,cz){
  const dx1=BigInt(bx)-BigInt(ax), dz1=BigInt(bz)-BigInt(az)
  const dx2=BigInt(cx)-BigInt(ax), dz2=BigInt(cz)-BigInt(az)
  return dx1*dz2-dz1*dx2
}

export {TILE_SIZE,TILE_TICKS}
