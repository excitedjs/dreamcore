import {FX,M,triangle,rand,seeded,vary,lod,local} from '../geometry.js'
import {grassFan} from '../vegetation/understory.js'

// Distance d increases from the curb towards the centre of the carriageway.
// The asphalt runs to the curb. Edge weight measures how much fine sediment
// can collect here. Locked points at drains and poles stay exactly on grade.
export function mudShoulder({a,b,curb,side,width,level,seed,openings=[],fixed=[]}){
  const count=Math.ceil((b-a)/.244),step=(b-a)/count,columns=[]
  const ease=t=>Math.max(0,Math.min(1,t))
  const zAt=d=>curb-side*d
  const emit=(p,q,r)=>{
    const uv=[p,q,r].flatMap(([x,,z])=>[x/2.75,z/2.75])
    triangle(p,q,r,0x62625e,M.asphalt,FX.wet,level,uv,[p[3],q[3],r[3]])
  }
  // Exact vertical intersection with the two triangles of the enclosing cell.
  function sample(x,z){
    const d=(curb-z)*side
    if(d<0||d>width||x<a||x>b)return null
    const i=Math.min(count-1,Math.floor((x-a)/step)),f=(x-a)/step-i
    const left=columns[i],right=columns[i+1]
    for(let k=0;k<left.length-1;k++){
      const p=left[k],q=right[k],r=right[k+1],s=left[k+1]
      const u=z-(q[2]*f+p[2]*(1-f))
      if(side*(z-(r[2]*f+s[2]*(1-f)))<0)continue
      if(side*(z-(r[2]*f+p[2]*(1-f)))>=0)
        return p[1]+f*(q[1]-p[1])+u*(r[1]-q[1])/(r[2]-q[2])
      return p[1]+f*(r[1]-p[1])+(z-(r[2]*f+p[2]*(1-f)))*(s[1]-p[1])/(s[2]-p[2])
    }
    return level
  }
  seeded(seed,()=>{
    const phase=rand(0,13),pits=[]
    for(let x=a+rand(1.5,5);x<b;x+=rand(3.5,9)){
      pits.push([x,rand(.32,.64),rand(1,3.1),rand(.026,.057)])
    }
    for(let i=0;i<=count;i++){
      const x=a+i*step
      let taper=1
      for(const [centre,half] of openings)taper=Math.min(taper,ease((Math.abs(x-centre)-half)/1.74))
      const swell=.73+.106*Math.sin(x*.62+phase)+.083*Math.sin(x*1.72)+rand(-.091,.091)
      const reach=width*(.025+.91*taper*swell)
      const crest=.012+.009*Math.sin(x*.91+phase)+rand(-.004,.004)
      const deposit=ease(.44+.35*Math.sin(x*1.19+phase)+.21*Math.sin(x*.44)+rand(-.128,.128))
      const stain=(.17+.74*deposit)*taper
      const lip=rand(.031,.121)
      const row=[0,.127,.312,.51,.716,.88,1].map((t,k)=>{
        const d=t*reach,z=zAt(d)
        let dy=crest*(1-t)**2+rand(-.009,.011)*Math.sin(Math.PI*t)
        for(const [u,v,r,h] of pits){
          const f=1-((x-u)/r)**2-((t-v)*2.38)**2
          if(f>0)dy-=f*f*h
        }
        const locked=fixed.some(([u,v,w,h])=>Math.abs(x-u)<w&&Math.abs(z-v)<h)
        const fines=(.49+.51*deposit)*taper*ease(1-d/(.025+stain))
        return [x,level+(locked||k===6?0:dy*taper),z,fines]
      })
      row.push([x,level,zAt(Math.min(width-.006,reach+lip)),0],[x,level,zAt(width),0])
      columns.push(row)
      if(!i)continue
      const prev=columns[i-1]
      for(let j=0;j<row.length-1;j++){
        const p=prev[j],q=row[j],r=row[j+1],s=prev[j+1]
        if(side>0){emit(p,q,r);emit(r,s,p)}
        else{emit(p,r,q);emit(r,p,s)}
      }
    }
    lod(1,()=>{
      for(let i=1;i<count;i++){
        const reach=(curb-columns[i][6][2])*side
        if(reach<.44||rand()>.29)continue
        const edge=rand()<.61,base=edge?rand(.14,.46):rand(.08,.25)
        const n=Math.floor(rand(2,9))
        for(let k=0;k<n;k++){
          const x=a+i*step+rand(-.203,.203),z=zAt(Math.max(.06,base+rand(-.15,.177)))
          const y=sample(x,z)
          if(y==null||fixed.some(([u,v,w,h])=>Math.abs(x-u)<w&&Math.abs(z-v)<h))continue
          if(!edge&&k===0&&rand()<.63){
            local(x,y-.015,z,rand(0,6),()=>grassFan(rand(.11,.29),rand(.081,.162),vary(0x737837)))
          }else{
            const r=rand(.012,.043),tone=vary(rand()<.28?0x8a6842:0x837768)
            const top=[x,y+r*.46,z],rim=[[-1,.3],[.3,.78],[1,-.1],[-.14,-.63]]
              .map(([a,b])=>[x+r*a,y-.012,z+r*b])
            for(let l=0;l<4;l++)triangle(top,rim[l],rim[(l+1)%4],tone,M.stone)
          }
        }
      }
    })
  })
  return sample
}
