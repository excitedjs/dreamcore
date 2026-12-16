import atlas from '../../../assets/atlas.json' with {type:'json'}
import {rand,vary,triangle,M,FX} from '../geometry.js'

// Sealed at -X and torn across +X. The two close stations near the middle
// are a high diagonal crease and its trough, both crossing the printed face.
const stations=[0,.052,.073,.112,.241,.383,.429,.579,.718,.837,1]
const lift=[0,0,0,.21,.37,1,.19,.56,.31,.64,.89]

export function discardedPacket(){
  const length=rand(.148,.186),width=rand(.086,.121)
  const ice=rand()<.5,ink=vary(ice?0x2e6580:0xa03929),stripe=ice?0xd9d8c6:0xe1ad49
  const [u,v,U,V]=ice?atlas.ad1:atlas.ad0
  const high=rand(.012,.023),slant=rand(-.063,.063),notch=Math.floor(rand(2,7))
  const rows=Array.from({length:9},(_,j)=>{
    const edge=j===0||j===8,t=j/8,arch=Math.sin(t*Math.PI)
    const crimp=rand(.0004,.0022),tear=j===notch?.863:rand(.913,.966)
    return stations.map((s,i)=>{
      let x=s,y=crimp,z=t
      if(i===0)x=.011
      if(i===1)y*=.53
      if(i>=3){
        // The two surfaces touch the ground along the crushed lateral folds.
        const tuck=edge?rand(0,.022):rand(-.025,.025)
        // Keep the last fold and tear on the same transverse guides,
        // including the narrow triangular sliver at the notch.
        z=i>=9?t:t+(j<4?tuck:-tuck)
        x=i===10?tear:s+(i>=4&&i<=8?slant*(t-.5):0)+rand(-.012,.012)
        y=edge?(i%3?rand(.0006,.0038):0):.0014+arch*high*lift[i]*rand(.62,1.34)
      }
      return [(x-.5)*length,y,(.5-z)*width]
    })
  })
  // Remap two pieces of the old soda poster (桔子 and the orange slices)
  // or use the ice-pop artwork. The ink follows each facet without decals.
  function print(i,j,fruit){
    const x=(j-1)/6
    const a=ice?3:fruit?6:3,b=ice?9:fruit?9:5
    const y=(stations[i]-stations[a])/(stations[b]-stations[a])
    const s=ice?.02+.96*x:fruit?.403+.58*x:.008+.49*x
    const t=ice?.01+.98*y:fruit?.716+.278*y:.083+.283*y
    return [u+s*(U-u),v+t*(V-v)]
  }
  for(let j=0;j<8;j++){
    const row=rows[j],next=rows[j+1]
    // A zigzag heat seal, with a raised tooth between each pair of valleys.
    const tooth=[-length/2,(row[0][1]+next[0][1])*.5+.0011,(row[0][2]+next[0][2])/2]
    const seal=vary(ink,j%2?.84:1.05)
    triangle(row[0],row[1],tooth,seal,M.plain,FX.paper)
    triangle(tooth,row[1],next[1],vary(seal,.81),M.plain,FX.paper)
    triangle(tooth,next[1],next[0],seal,M.plain,FX.paper)
    for(let i=1;i<10;i++){
      const a=row[i],b=row[i+1],c=next[i+1],d=next[i]
      const label=i>=3&&i<9&&j>=1&&j<7&&(ice||i!==5)
      if(label){
        const A=print(i,j,i>=6),B=print(i+1,j,i>=6),C=print(i+1,j+1,i>=6),D=print(i,j+1,i>=6)
        const fade=vary(ice?0xc6d0cc:0xe1c897,rand(.91,1.05))
        triangle(a,b,c,fade,M.print,FX.paper,0,[...A,...B,...C])
        triangle(c,d,a,fade,M.print,FX.paper,0,[...C,...D,...A])
      }else{
        const color=vary(i===1||i===5||i===9?stripe:ink,rand(.89,1.09))
        triangle(a,b,c,color,M.plain,FX.paper)
        triangle(c,d,a,color,M.plain,FX.paper)
      }
    }
  }
  // The lower film extends past the ragged upper lip. The rear of the
  // pocket is dark, turning silver where the exposed foil catches the light.
  const lining=rows.map((row,j)=>{
    if(!j||j===8)return row.slice(8)
    const x=j===notch?1:rand(.969,.998)
    return [[row[8][0],.0004,row[8][2]],[row[9][0],.0008,row[9][2]],
      [(x-.5)*length,rand(.0003,.0026),row[10][2]]]
  })
  for(let j=0;j<8;j++)for(let i=0;i<2;i++){
    const a=lining[j],b=lining[j+1],tint=i?0xaca99d:0x555348
    triangle(a[i],a[i+1],b[i+1],vary(tint),M.plain,FX.metal)
    triangle(b[i+1],b[i],a[i],vary(tint),M.plain,FX.metal)
  }
  // Close the underside up to the inner lip, leaving the mouth open.
  const rim=[...rows[0].slice(1,8),...lining.map(r=>r[0]),...rows[8].slice(1,8).reverse(),
    ...rows.slice(1,8).reverse().map(r=>r[1])]
  const foot=[0,0,0]
  for(let i=0;i<rim.length;i++)triangle(foot,rim[i],rim[(i+1)%rim.length],0x554e42,M.plain,FX.paper)
}
