// Survey nominal building footprints on a common, unrotated survey frame.
// Run: node tools/town-survey.mjs --seeds=42,731 [--source=/tmp/old] [--compare=/tmp/old --image=/tmp/town.png]
// The dimensions follow tests/density.mjs. Parks, pads, roads and movable stalls
// are deliberately excluded; each ground-floor rectangle is clipped at the window.
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'

const widths=[144,288,432]
const rect=(x,z,w,d,yaw=0,kind='')=>{
  const c=Math.cos(yaw),s=Math.sin(yaw)
  return {kind,points:[[-w/2,-d/2],[w/2,-d/2],[w/2,d/2],[-w/2,d/2]].map(([a,b])=>[x+c*a+s*b,z-s*a+c*b])}
}
function clip(points,axis,edge,sign){
  const out=[]
  for(let i=0;i<points.length;i++){
    const a=points[i],b=points[(i+1)%points.length], da=(a[axis]-edge)*sign,db=(b[axis]-edge)*sign
    if(da>=0)out.push(a)
    if((da<0&&db>0)||(da>0&&db<0)){
      const t=da/(da-db);out.push([a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])])
    }
  }
  return out
}
export function clippedArea(points,half){
  let p=points
  for(const [axis,edge,sign] of [[0,-half,1],[0,half,-1],[1,-half,1],[1,half,-1]])p=clip(p,axis,edge,sign)
  let sum=0
  for(let i=0;i<p.length;i++){const a=p[i],b=p[(i+1)%p.length];sum+=a[0]*b[1]-a[1]*b[0]}
  return Math.abs(sum)/2
}
async function moduleAt(root,path){return import(pathToFileURL(resolve(root,path)).href)}
export async function loadSurvey(root=process.cwd()){
  const [town,block,region,river,seed,county,zoning,spec,commerce,civic,roads,terrain]=await Promise.all([
    moduleAt(root,'src/world/town.js'),moduleAt(root,'src/world/block.js'),moduleAt(root,'src/world/region.js'),
    moduleAt(root,'src/world/districts/river-belt.js'),moduleAt(root,'src/world/v3/seed.js'),
    moduleAt(root,'src/world/v3/county.js'),moduleAt(root,'src/world/v3/zoning.js'),
    moduleAt(root,'src/world/v3/programs/spec.js'),moduleAt(root,'src/world/v3/programs/commerce.js'),
    moduleAt(root,'src/world/v3/programs/civic.js'),moduleAt(root,'src/world/v3/roads.js'),
    moduleAt(root,'src/world/v3/terrain.js'),
  ])
  return {town,block,region,river,seed,county,zoning,spec,commerce,civic,roads,terrain}
}
function legacyShape(p){
  switch(p.type){
    case 'highStreet':return [p.width-.16,7]
    case 'oldLaneHouse':return [p.width-.4,5.5]
    case 'house':return [p.slots*3.6,p.depth]
    case 'arcadeCorner':return [p.width-.32,13.3]
    case 'textileMill':return [56,20]
    case 'hospital':return p.large?[46,13.5]:[21,11]
    case 'cinema':return [21.6,19]
    case 'school':return p.large?[42,11.2]:[22,10.4]
    case 'civicShop':return [21.6,9.6]
    case 'pointTower':return [14.4,14.4]
    case 'brickStores':return [8.62,4.2]
    case 'bikeShed':return [7.6,2.73]
    default:return null
  }
}
export function legacySurvey(api,seed){
  const shapes=[],roads=[]
  // Larger than the 432m view to include structures with pivots outside it.
  for(let j=-9;j<=8;j++)for(let i=-9;i<=8;i++){
    const block=api.block.blockPlan(seed,i,j),x=(i+.5)*36,z=(j+.5)*36
    for(const p of block.plan){const dim=legacyShape(p);if(dim)shapes.push(rect(x+p.x,z+p.z,...dim,p.yaw??0,p.type))}
    for(const r of block.roads)roads.push(rect(x+r.x,z+r.z,r.width,r.length,0,'road'))
  }
  const waterAt=(x,z)=>{
    const i=Math.floor(x/36),j=Math.floor(z/36),s=api.region.survey(seed,i,j)
    if(s.kind!=='river')return false
    const [l,r]=api.river.riverProfile(s.waterSeed,z),local=x-(i+.5)*36
    return local>=l&&local<=r
  }
  return {shapes,roads,waterAt}
}
export function componentShapes(api,c){
  const spec=api.spec.buildCompoundSpec(c), items=[]
  const add=(x,z,w,d,yaw=0,kind=c.kind)=>items.push({x,z,w,d,yaw,kind})
  switch(c.kind){
    case 'infill':
      // The foundation includes a small setback; count the closed building
      // body once, in its local orientation, rather than the whole pad.
      if(!['shop','home','shed'].includes(c.use)||c.w<=.2||c.d<=.58)
        throw Error(`Invalid infill footprint: ${c.id}`)
      add(0,-.21,c.w-.20,c.d-.58,0,`infill/${c.use}`)
      break
    case 'estate':{
      const b=spec.building
      const x=c.court?(b.offset??0):(c.w<21.5?0:spec.layout==='staggeredYard'?1.4:spec.layout==='workUnitCourt'?-1.2:0)
      const z=c.court?(-c.d/2+(b.setback??1.4)+b.depth/2):(c.d<19?-2.3:-3.2)
      add(x,z,b.width??b.slots*3.6,b.depth)
      const shed=spec.props?.shed
      if(c.court&&shed)add(shed.x,shed.z,shed.width,shed.depth,shed.yaw,'bikeShed')
      if(!c.court){
        const wide=c.d>=19&&c.w>=23.5
        const mid=(z+b.depth*.5+(c.d*.5-1.55-1.65))*.5
        if(wide&&(spec.layout==='workUnitCourt'||spec.layout==='courtyardBar'&&spec.props.hasBikeShed))add(-6.3,mid,7.6,2.73,0,'bikeShed')
      }
      break
    }
    case 'commerce':case 'market':
      for(const {sh,sx,sz,syaw} of api.commerce.commerceShopLayouts(c,spec).layouts)add(sx,sz,sh.width-.16,7,syaw)
      // The fixed rear annex and store are actual covered buildings, not stalls.
      // A corner retains its smaller annex but replaces the other store with
      // the perpendicular shop return from commerceShopLayouts.
      if(c.kind==='commerce'&&c.corner&&api.commerce.rearBuildings){
        const rear=api.commerce.rearBuildings(c)
        add(rear.x,-5.2,rear.width,4.6,Math.PI)
      }else if(c.kind==='commerce'&&!c.corner){
        const rear=api.commerce.rearBuildings?.(c)??{x:-4.4,width:8.2,storeX:4.8}
        add(rear.x,-5.2,rear.width,4.6,Math.PI)
        add(rear.storeX,-5.4,8.62,4.2,Math.PI)
      }
      break
    case 'hamlet':
      for(const p of api.civic.hamletCottageLayouts(c,spec))add(p.cx,p.cz,p.w,5.5,p.cyaw)
      break
    case 'civicShop':add(0,-1.2,21.6,9.6);break
    case 'cinema':add(0,-1.4,21.6,19);break
    case 'school':
      add(0,c.large?-15.2:-6.6,c.large?42:22,c.large?11.2:10.4)
      add(c.large?-27:9.8,c.large?10:6.4,7.6,2.73,Math.PI/2,'bikeShed');break
    case 'hospital':
      add(0,c.large?-13.7:-1.8,c.large?46:21,c.large?13.5:11)
      if(c.large)for(const x of [-25.5,25.5])add(x,1.5,6.8,14)
      if(c.large&&api.civic.largeCampusAdditions){
        for(const p of api.civic.largeCampusAdditions('hospital'))add(p.x,p.z,p.w,p.d,p.yaw,p.kind)
      }else add(c.large?-25:(api.civic?.hospitalShedX??-8),c.large?14:6.2,7.6,2.73,0,'bikeShed')
      break
    case 'factory':
      add(c.large?-4:0,c.large?-9:-2,c.large?40:21.2,c.large?22:12.4)
      if(c.large&&api.civic.largeCampusAdditions){
        for(const p of api.civic.largeCampusAdditions('factory'))add(p.x,p.z,p.w,p.d,p.yaw,p.kind)
      }else add(c.large?-23:-7.2,c.large?14:6.6,7.6,2.73,0,'bikeShed')
      break
    case 'park':break
    default:throw Error(`Unknown compound kind ${c.kind}`)
  }
  return items.map(p=>{
    const fu=c.faceU??0,fv=c.faceV??1, yaw=Math.atan2(fu,fv)
    return rect(c.su+fv*p.x+fu*p.z,c.sv-fu*p.x+fv*p.z,p.w,p.d,yaw+p.yaw,p.kind)
  })
}
export function v3Survey(api,seed){
  const root=api.seed.world(seed),s=api.county.createSurvey(seed,root),{seatU:u,seatV:v}=s.home
  // Halo admits buildings whose center is outside the view but footprint crosses it.
  const compounds=api.zoning.compoundsInBounds(root,u-400,u+400,v-400,v+400)
  const shapes=compounds.flatMap(c=>componentShapes(api,c)).map(p=>({...p,points:p.points.map(([x,z])=>[x-u,z-v])}))
  const waterAt=(x,z)=>api.terrain.heightAt(root,x+u,z+v).wet
  const roadAt=(x,z)=>{const r=api.roads.roadAt(root,x+u,z+v);return r.kind!=='none'&&r.dist<=r.halfW}
  return {shapes,compounds,home:s.home,waterAt,roadAt}
}
export function metrics(data){
  const coverage=Object.fromEntries(widths.map(w=>[w,data.shapes.reduce((s,p)=>s+clippedArea(p.points,w/2),0)/(w*w)]))
  const inside=data.shapes.filter(p=>clippedArea(p.points,216)>0)
  const visible=inside.map(({points})=>{
    let p=points
    for(const [axis,edge,sign] of [[0,-216,1],[0,216,-1],[1,-216,1],[1,216,-1]])p=clip(p,axis,edge,sign)
    return p
  })
  const xs=visible.flatMap(p=>p.map(q=>q[0])),zs=visible.flatMap(p=>p.map(q=>q[1]))
  const extent=xs.length?[Math.max(...xs)-Math.min(...xs),Math.max(...zs)-Math.min(...zs)]:[0,0]
  // Area-weighted spread avoids letting one isolated outlying house make a
  // narrow urban ribbon look two-dimensional. Ignore footprint portions outside.
  const weighted=inside.map((p,i)=>{
    const area=clippedArea(p.points,216),v=visible[i]
    return {area,x:v.reduce((s,q)=>s+q[0],0)/v.length,z:v.reduce((s,q)=>s+q[1],0)/v.length}
  })
  const total=weighted.reduce((s,p)=>s+p.area,0)
  const meanX=weighted.reduce((s,p)=>s+p.area*p.x,0)/(total||1),meanZ=weighted.reduce((s,p)=>s+p.area*p.z,0)/(total||1)
  const varX=weighted.reduce((s,p)=>s+p.area*(p.x-meanX)**2,0)/(total||1)
  const varZ=weighted.reduce((s,p)=>s+p.area*(p.z-meanZ)**2,0)/(total||1)
  const spreadRatio=Math.max(varX,varZ)?Math.sqrt(Math.min(varX,varZ)/Math.max(varX,varZ)):0
  const courts=new Map(), kinds={}
  for(const c of data.compounds??[]){
    if(Math.abs(c.su-data.home.seatU)>216||Math.abs(c.sv-data.home.seatV)>216)continue
    kinds[c.kind]=(kinds[c.kind]??0)+1
    if(c.court){const group=courts.get(c.court.id)??[];group.push(c);courts.set(c.court.id,group)}
  }
  return {coverage,extent,anisotropy:Math.max(...extent)?Math.min(...extent)/Math.max(...extent):0,spreadRatio,buildings:inside.length,kinds,courts:[...courts.values()].map(a=>a.length).sort((a,b)=>b-a),campuses:(data.compounds??[]).filter(c=>c.large&&c.id.startsWith(data.home.id+'/')).map(c=>c.kind).sort()}
}
function fillPoly(ctx,p,project){ctx.beginPath();p.points.forEach((q,i)=>{const [x,y]=project(...q);if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y)});ctx.closePath();ctx.fill()}
async function diagram(current,old,seeds,path){
  const {createCanvas,GlobalFonts}=await import('@napi-rs/canvas')
  // Droid Sans Fallback provides CJK on the standard development image.
  GlobalFonts.registerFromPath('/usr/share/fonts/truetype/droid/DroidSansFallbackFull.ttf','TownCJK')
  GlobalFonts.registerFromPath('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf','TownLatin')
  const size=432,pad=36,head=54,foot=45,gap=20,W=3*(size+pad*2)+2*gap,H=2*(size+head+foot)+80
  const canvas=createCanvas(W,H),ctx=canvas.getContext('2d')
  ctx.fillStyle='#f5f1e8';ctx.fillRect(0,0,W,H)
  // The fallback CJK font contains no Latin glyphs; switch font per character.
  const label=(str,x,y,px)=>{for(const ch of str){ctx.font=`${px}px "${/[\p{Script=Han}\u3000-\u303f\uff00-\uffef]/u.test(ch)?'TownCJK':'TownLatin'}"`;ctx.fillText(ch,x,y);x+=ctx.measureText(ch).width}}
  for(let row=0;row<seeds.length;row++)for(let col=0;col<3;col++){
    const seed=seeds[row],data=col===0?legacySurvey(old,seed):v3Survey(col===1?old:current,seed)
    const x0=col*(size+pad*2+gap)+pad,y0=row*(size+head+foot)+head
    ctx.fillStyle='#29352f';label(`${['legacy 0bb1ac4','基线 v3 0bb1ac4','当前 v3'][col]}  ·  seed ${seed}`,x0,y0-18,19)
    ctx.fillStyle='#dce3cf';ctx.fillRect(x0,y0,size,size)
    ctx.save();ctx.beginPath();ctx.rect(x0,y0,size,size);ctx.clip()
    const project=(x,z)=>[x0+x+216,y0+z+216]
    // 3m point sampling is a visual approximation; road and river share the same scale.
    for(let z=-216;z<216;z+=3)for(let x=-216;x<216;x+=3){
      if(data.waterAt(x+1.5,z+1.5)){ctx.fillStyle='#8ab7bd';ctx.fillRect(x0+x+216,y0+z+216,3,3)}
      if(data.roadAt?.(x+1.5,z+1.5)){ctx.fillStyle='#838582';ctx.fillRect(x0+x+216,y0+z+216,3,3)}
    }
    if(data.roads){ctx.fillStyle='#838582';for(const p of data.roads)fillPoly(ctx,p,project)}
    const colors={estate:'#b16851',house:'#b16851',commerce:'#b98c51',market:'#b98c51',highStreet:'#b98c51',oldLaneHouse:'#d09a6c',hamlet:'#d09a6c',school:'#826d94',hospital:'#826d94',factory:'#795c54','infill/shop':'#b98c51','infill/home':'#b16851','infill/shed':'#795c54'}
    for(const p of data.shapes){ctx.fillStyle=colors[p.kind]??'#a47667';fillPoly(ctx,p,project)}
    ctx.restore();ctx.strokeStyle='#52635a';ctx.lineWidth=1;ctx.strokeRect(x0,y0,size,size)
    // Mark the two nested measurement windows; the outer border is 432m.
    ctx.save();ctx.strokeStyle='#ffffff';ctx.lineWidth=1.5;ctx.setLineDash([5,4])
    for(const w of [144,288])ctx.strokeRect(x0+(size-w)/2,y0+(size-w)/2,w,w)
    ctx.restore()
    for(const w of [144,288]){
      const x=x0+(size-w)/2+4,y=y0+(size-w)/2+15
      ctx.fillStyle='#38483c';ctx.fillRect(x-2,y-12,38,15);ctx.fillStyle='#ffffff';label(`${w}米`,x,y,10)
    }
    const m=metrics(data);ctx.fillStyle='#39473e'
    label(`建筑覆盖 144 / 288 / 432米　${widths.map(w=>(m.coverage[w]*100).toFixed(1)+'%').join(' / ')}`,x0,y0+23+size,13)
  }
  const legendY=H-25
  let lx=pad
  for(const [color,name] of [['#b16851','住宅'],['#b98c51','商业'],['#826d94','学校及医院'],['#795c54','工厂'],['#838582','车行道'],['#8ab7bd','水域']]){
    ctx.fillStyle=color;ctx.fillRect(lx,legendY-11,14,14);ctx.fillStyle='#39473e';label(name,lx+20,legendY,14);lx+=name.length*15+50
  }
  ctx.fillStyle='#39473e';label('每幅 432 × 432 米；道路与水域按 3 米取样',lx+8,legendY,14)
  await import('node:fs/promises').then(fs=>fs.writeFile(path,canvas.toBuffer('image/png')))
}
async function main(){
  const val=(key,fallback)=>process.argv.find(a=>a.startsWith(`--${key}=`))?.slice(key.length+3)??fallback
  const seeds=val('seeds','0,42,731,1998,2025').split(',').map(Number),root=val('source',process.cwd()),compare=val('compare',null)
  const current=await loadSurvey(root),old=compare?await loadSurvey(compare):null
  for(const seed of seeds){
    console.log(JSON.stringify({seed,legacy:metrics(legacySurvey(old??current,seed)),v3:metrics(v3Survey(current,seed)),...(old?{oldV3:metrics(v3Survey(old,seed))}:{})}))
  }
  const image=val('image',null)
  if(image){if(!old||seeds.length!==2)throw Error('--image requires --compare and exactly two seeds');await diagram(current,old,seeds,image)}
}
if(process.argv[1]&&resolve(process.argv[1])===resolve(new URL(import.meta.url).pathname))await main()
