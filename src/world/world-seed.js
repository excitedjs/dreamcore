// Child streams are addressed by role and location. Drawing a curtain cannot move the street.
export function key(seed,id){
  let n=seed
  for(let k=0;k<id.length;k++)n=Math.imul(n^id.charCodeAt(k),16777619)
  n=Math.imul(n^(n>>>16),0x7feb352d)
  n=Math.imul(n^(n>>>15),0x846ca68b)
  return (n^(n>>>16))>>>0
}
export function stream(seed){
  let n=seed
  const r=(a=0,b=1)=>{
    n=(Math.imul(n,1664525)+1013904223)>>>0
    return a+(b-a)*n/4294967296
  }
  r.pick=list=>list[Math.floor(r(0,list.length))]
  return r
}
