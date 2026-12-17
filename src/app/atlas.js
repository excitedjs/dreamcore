import {shoreDistance} from '../world/districts/lakeshore.js'
import {journeys} from '../world/journeys.js'
import {survey} from '../world/region.js'
import {blockSize,compass} from '../world/town.js'
import {riverProfile} from '../world/districts/river-belt.js'

const colours={flats:'#c2a078',corner:'#ac7056',shops:'#b17e61',cottages:'#c5ac83',
  market:'#ca8562',village:'#b3ac7e',river:'#aebc90'}
const types={center:'老城',street:'商街',estate:'院门',lane:'楼间',chess:'街坊',market:'早市',bridge:'河桥',lake:'湖湾',village:'乡村',
  fields:'稻田',next:'下一城',prev:'上一城'}

// The guide follows the intercity road left to right, independent of the
// player's heading. Only query the regional plan, never generate mesh data.
export function drawAtlas(canvas,container,stream,walker,travel){
  const {seed,a,b}=stream
  const {toWorld,fromWorld}=compass(seed)
  const {home,next,stops}=journeys(seed,a,b,{neighbours:true})
  const [u,v]=fromWorld(a+walker.x/blockSize,b+walker.z/blockSize)
  const ctx=canvas.getContext('2d',{willReadFrequently:true}),W=canvas.width,H=canvas.height
  const scale=W/(next.i-home.i+22),left=home.i-13,top=home.j-H/scale/2
  const X=x=>scale*(x-left),Y=z=>scale*(z-top)
  const roads=[]
  for(let j=Math.floor(top);j<=top+H/scale;j++)for(let i=left;i<left+W/scale;i++){
    const {kind,id,west,north,waterSeed,lake}=survey(seed,i,j)
    const x=X(i),y=Y(j)
    ctx.fillStyle=colours[kind]??['#bfbd8d','#ccca98','#c8c794','#c0c39a','#d2cb9d'][id%5]
    ctx.fillRect(Math.floor(x),Math.floor(y),Math.ceil(scale)+1,Math.ceil(scale)+1)
    if(kind==='lake'){
      ctx.fillStyle='#a6b388'
      ctx.fillRect(x,y,scale+1,scale+1)
      ctx.fillStyle='#528b91'
      for(let t=0;t<scale;t++)for(let q=0;q<scale;q++){
        if(shoreDistance(lake.id,(i-lake.i+q/scale)*36,(j-lake.j+t/scale)*36)<0)ctx.fillRect(x+q,y+t,1.45,1.45)
      }
    }else if(kind==='river'){
      ctx.beginPath()
      for(const sign of [0,1])for(let h=0;h<=8;h++){
        const t=j+(sign?8-h:h)/8
        const bank=riverProfile(waterSeed,t*blockSize)[sign]
        ctx.lineTo(X(i+.5+bank/blockSize),Y(t))
      }
      ctx.fillStyle='#5c9393';ctx.fill()
    }else if(kind==='fields'){
      ctx.fillStyle='#f5e1a452'
      ctx.fillRect(x,y+scale*(.28+id%5/9),scale,1)
      ctx.fillRect(x+scale*(.22+id%3/4),y,1,scale)
    }else{
      ctx.fillStyle='#79543755'
      for(let k=0;k<(kind==='village'?1:3);k++)ctx.fillRect(x+scale*(.17+k*.25),y+scale*.18,scale*.15,scale*(.35+(id>>>k)%5*.064))
    }
    if(north)roads.push([x,y,north,scale+.7,0])
    if(west)roads.push([x,y,west,0,scale+.7])
  }
  for(const pass of [1,0]){
    ctx.fillStyle=pass?'#967c54':'#fbefd0'
    for(const [x,y,w,dx,dy] of roads){
      const d=w/36*scale
      ctx.fillRect(x-pass,y-pass,(dx||d)+2*pass,(dy||d)+2*pass)
    }
  }
  const line=Y(home.j+.061)
  ctx.strokeStyle='#a65333';ctx.lineWidth=3;ctx.setLineDash([8,6])
  ctx.beginPath();ctx.moveTo(X(home.i),line);ctx.lineTo(X(next.i),line);ctx.stroke()
  ctx.setLineDash([])
  function dot(x,y,col,r){
    ctx.beginPath();ctx.arc(x,y,r,0,2*Math.PI)
    ctx.fillStyle=col;ctx.fill();ctx.lineWidth=3;ctx.strokeStyle='#fff5d7';ctx.stroke()
  }
  let base=null
  canvas._atlasCleanup=()=>{
    base=null
    canvas.onclick=null
    container.replaceChildren()
  }
  const labels=[]
  function paint(code=''){
    if(code&&base)ctx.putImageData(base,0,0)
    const placed=[]
    for(const {label,u,v,code:id} of [...stops].sort((a,b)=>Number(b.code===code)-Number(a.code===code))){
      const x=X(u),y=Y(v)
      if(id!==code&&!['center','next','lake','village','bridge'].includes(id))continue
      if(x<15||x>W-15||y<16||y>H-16)continue
      const focus=code===id,city=id==='center'||id==='next'
      const col=focus?'#973f28':city?'#264a43':'#48645b'
      ctx.font=city?'600 30px serif':'500 23px sans-serif'
      ctx.textAlign='center';ctx.textBaseline='middle'
      const width=ctx.measureText(label).width+32,h=city?51:39
      let tx,ty
      const side=id==='village'||id==='lake'?1:-1
      for(const [dx,dy] of [[0,61*side],[0,-61*side],[94,53*side],[-94,53*side],[110,-64*side],[-110,-64*side],[0,120*side]]){
        tx=Math.max(width/2+4,Math.min(W-width/2-4,x+dx))
        ty=Math.max(h/2+6,Math.min(H-h/2-6,y+dy))
        if(!placed.some(p=>Math.abs(p.tx-tx)<(width+p.width)/2+12&&Math.abs(p.ty-ty)<(h+p.h)/2+9))break
      }
      placed.push({tx,ty,width,h})
      ctx.strokeStyle=col;ctx.lineWidth=2
      ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(tx,ty);ctx.stroke()
      ctx.fillStyle=col;ctx.fillRect(tx-width/2,ty-h/2,width,h)
      ctx.fillStyle='#fff3d5';ctx.fillText(label,tx,ty+1)
      dot(x,y,col,7)
      if(!code)labels.push({tx,ty,width,h,id})
    }
    dot(X(u),Y(v),'#cc472a',10)
    ctx.fillStyle='#2a473e';ctx.font='20px sans-serif';ctx.textAlign='left'
    ctx.fillRect(25,H-25,scale*200/blockSize,4)
    ctx.fillText('200 米',25,H-45)
  }
  base=ctx.getImageData(0,0,W,H)
  paint()
  container.replaceChildren()
  for(const stop of stops){
    const button=document.createElement('button'),name=document.createElement('b'),detail=document.createElement('small')
    const meters=Math.round(Math.hypot(u-stop.u,v-stop.v)*blockSize)
    button.dataset.stop=stop.code
    name.textContent=stop.label
    detail.textContent=(types[stop.code]??'邻里')+' · '+(meters<1000?meters+' 米':(meters/1000).toFixed(1)+' 公里')
    button.append(name,detail)
    button.onclick=()=>travel(stop)
    button.onmouseenter=button.onfocus=()=>paint(stop.code)
    button.onmouseleave=button.onblur=()=>paint('reset')
    container.append(button)
  }
  canvas.onclick=event=>{
    const x=event.offsetX*W/canvas.clientWidth,y=event.offsetY*H/canvas.clientHeight
    const marker=labels.find(p=>Math.abs(x-p.tx)<=p.width/2&&Math.abs(y-p.ty)<=p.h/2)
    if(marker)return travel(stops.find(s=>s.code===marker.id))
    const i=Math.floor(left+x/scale),j=Math.floor(top+y/scale)
    const [a,b]=toWorld(i,j),site=survey(seed,i,j)
    if(site.kind==='lake'){
      const lake=journeys(seed,...toWorld(site.lake.i-8,site.lake.j-3)).stops.find(p=>p.code==='lake')
      if(lake)return travel(lake)
    }
    travel({a,b,label:site.name})
  }
}
