// Bake the lettering as paint, so the storefronts work on machines without CJK fonts.
import fs from 'node:fs'
import {createCanvas,loadImage,GlobalFonts} from '@napi-rs/canvas'
import {streetSigns} from './street-signs.mjs'
for(const [path,alias] of [
  ['/System/Library/Fonts/Hiragino Sans GB.ttc','SimHei'],
  ['/System/Library/Fonts/Supplemental/Songti.ttc','KaiTi']
])if(fs.existsSync(path))GlobalFonts.registerFromPath(path,alias)
import sharp from 'sharp'
import {get} from './choose.mjs'
import {HDRLoader} from 'three/addons/loaders/HDRLoader.js'
import {FloatType} from 'three'
let seed=3987
const rand=()=> (seed=Math.imul(48271,seed)>>>0)/4294967296
fs.mkdirSync('work',{recursive:true})
const items=[]
function make(id,w,h,paint){
  const c=createCanvas(w,h), g=c.getContext('2d')
  paint(g,w,h)
  items.push({id,w,h,c})
}
function type(g,text,x,y,sz,color,width,face='SimHei',stroke=0){
  g.fillStyle=color;g.strokeStyle=color;g.lineWidth=stroke
  g.font=sz+'px "'+face+'"'
  g.textAlign='center';g.textBaseline='middle'
  const chars=[...text]
  if(chars.every(c=>c.charCodeAt(0)<128)){
    g.fillText(text,x,y,width)
    return
  }
  chars.forEach((ch,i)=>{
    const px=x+((i+.5)/chars.length-.5)*width
    if(stroke)g.strokeText(ch,px,y)
    g.fillText(ch,px,y)
  })
}
const red='#ae251d', blue='#175476',verd='#166c60',paper='#f4e8c9'
function patina(g,w,h,amt=.09){
  const l=g.createLinearGradient(0,0,0,h)
  l.addColorStop(0,'#29170238');l.addColorStop(.09,'#29170200');l.addColorStop(.85,'#29170200');l.addColorStop(1,'#4d311825')
  g.fillStyle=l;g.fillRect(0,0,w,h)
  for(let i=0;i<w*h/110;i++){
    g.fillStyle=rand()<.6?'rgba(39,25,8,'+(rand()*amt)+')':'rgba(252,238,203,'+(rand()*amt*2)+')'
    g.fillRect(rand()*w,rand()*h,1+rand()**5*7,1+rand()**4*8)
  }
}
function border(g,w,h,color,i=7,s=3){
  g.strokeStyle=color;g.lineWidth=s;g.strokeRect(i,i,w-i*2,h-i*2)
}
function board(id,txt,width,height,bg,fg,face='SimHei',fontsize=.69,frame=true){
  make(id,width,height,(g,w,h)=>{
    if(bg){g.fillStyle=bg;g.fillRect(0,0,w,h)}
    if(frame&&bg)border(g,w,h,fg,6,2)
    const size=Math.min(h*fontsize,w*.86/txt.length)
    if(bg&&size>60)type(g,txt,w*.502,h*.545,size,'#39140b88',w*.91,face,size*.048)
    type(g,txt,w*.5,h*.514,size,fg,w*.91,face,size*.042)
    if(bg)patina(g,w,h,.22)
  })
}
board('shopSign','红星商店',990,232,'#a7241b','#ffe4a0','SimHei',.77)
board('clinic','东风照相馆',820,164,'#174957','#f3d49d','KaiTi',.78)
board('video','光明录像厅',798,166,'#82322f','#f5dfaa','SimHei')
board('barber','大众理发店',738,165,verd,paper,'KaiTi')
board('pool','工 人 游 泳 池'.replaceAll(' ',''),1024,212,'#166183','#fff3cf','SimHei',.74)
board('school','东风子弟小学',792,128,'#144553','#fff0c4','KaiTi',.76)
board('motto','好好学习  天天向上',1430,156,'#b1271a','#ffe4a0','KaiTi',.83,false)
board('slogan','发展体育运动  增强人民体质',1600,122,'#b22b21','#fff1cf','SimHei',.78,false)
board('banner','欢迎同学们回家',1024,128,'#ae2015','#ffe8ad','SimHei',.76,false)
board('gate','东风新村',822,197,null,'#c33421','SimHei',.81)
board('factory','东风机械厂',824,152,null,'#bb2f20','SimHei',.87)
board('star','★',192,192,null,'#ca2817','SimHei',.86)
board('tower','东风',398,212,null,'#b22820','KaiTi',.88)
board('fridge','冰  棍',490,123,'#dae6dc','#104f9d','SimHei',.78)
board('room','传 达 室',410,118,'#efdfc3','#993d23')
board('box','东风汽水',300,94,'#90351a','#eac282')
board('stop','东风新村',332,110,blue,paper)
board('post','邮 政',238,76,'#206342','#ffce65')
board('safety','水深 1.8 米',480,112,'#fff1cf','#bc2117')
board('alley','梧 桐 里',400,110,verd,paper)
board('courtTitle','宣传栏',308,74,'#9c2317',paper)
board('enter','一 单 元',270,81,'#244268',paper)
board('stairs','楼梯 ↑',224,84,verd,paper)
board('bikes','存 车 处',360,86,blue,paper)
board('door','福',148,148,'#b01819','#f1b642','KaiTi',.82,false)
board('years','一九八三',396,108,null,'#a83826','KaiTi',.78)
for(let i=0;i<9;i++)board('no'+i,(i+1)+'栋',186,120,blue,paper,'SimHei',.72)
for(let i=0;i<4;i++)board('class'+i,'五年级（'+['一','二','三','四'][i]+'）班',386,83,paper,'#303334')
function vertical(id,str,fg,bg){
  make(id,182,620,(g,w,h)=>{
    g.fillStyle=bg;g.fillRect(0,0,w,h)
    border(g,w,h,fg,6,4)
    const d=(h-26)/str.length
    Array.from(str).forEach((ch,i)=>type(g,ch,w*.5,(i+.52)*d+13,Math.min(138,d*.82),fg,w,'SimHei',6))
    patina(g,w,h,.25)
  })
}
vertical('cold','冷饮',red,'#fff1c9')
vertical('phone','公用电话',paper,red)
vertical('snack','副食百货',blue,'#fff5d6')
vertical('pooltag','售票处',paper,blue)
vertical('tailor','缝纫店',paper,'#346856')
make('bus',378,524,(g,w,h)=>{
  g.fillStyle='#ede6d7';g.fillRect(0,0,w,h)
  g.fillStyle=blue;g.fillRect(0,0,w,78)
  type(g,'东风新村',190,44,47,paper,342)
  type(g,'16',70,142,79,red,117,'Arial')
  type(g,'火车站 → 少年宫',239,139,29,blue,235)
  type(g,'首班  05:40     末班  21:30',188,201,22,blue,337)
  const stops=['火车站','市医院','汽修厂','东风新村','纺织路','人民公园','胜利桥','少年宫']
  stops.forEach((word,i)=>{
    g.fillStyle=i===3?red:blue;g.fillRect(19+i*45,247,39,10)
    for(let j=0;j<word.length;j++) type(g,word[j],38+i*45,290+j*33,28,i===3?red:blue,36)
  })
  type(g,'市公共汽车公司',190,478,23,blue,310)
  border(g,w,h,blue,4,6);patina(g,w,h)
})
make('notice',600,453,(g,w,h)=>{
  g.fillStyle='#d8cfa6';g.fillRect(0,0,w,h)
  type(g,'暑假通知',301,52,53,'#ac2216',376,'KaiTi',2)
  g.fillStyle='#9a2b16';g.fillRect(25,96,w-50,4)
  const lines=['各位同学及家长：','  暑假自七月一日开始。请大家','注意安全，坚持参加晨练，不要','独自在深水区游泳。','  九月一日，请按时返校。','              东风子弟小学','          一九九八年六月三十日']
  for(let i=0;i<lines.length;i++){
    g.font='30px KaiTi';g.textAlign='left';g.fillStyle='#2d322e';g.fillText(lines[i],36,152+i*43)
  }
  g.strokeStyle='#ac23188c';g.lineWidth=5;g.beginPath();g.arc(450,365,60,0,Math.PI*2);g.stroke()
  type(g,'★',450,368,47,'#ac2318a3',48)
  patina(g,w,h)
})
make('chalk',1050,380,(g,w,h)=>{
  g.fillStyle='#163e35';g.fillRect(0,0,w,h)
  type(g,'最后一课',520,63,63,'#f3f0d7',332,'KaiTi')
  type(g,'同学们，暑假快乐！',504,193,84,'#ede4ad',803,'KaiTi')
  type(g,'六月三十日    星期二    晴',794,323,26,'#efeee0',420,'KaiTi')
  for(let i=0;i<130;i++){
    g.fillStyle='#ffffff05'; g.fillRect(rand()*w,rand()*h,rand()*250,rand()*15)
  }
  patina(g,w,h)
})
make('grille',256,256,(g,w,h)=>{
  g.fillStyle='#858781';g.fillRect(0,0,w,h)
  g.fillStyle='#242828';g.beginPath();g.arc(125,128,120,0,Math.PI*2);g.fill()
  for(let i=0;i<7;i++){
    g.save();g.translate(125,128);g.rotate(i*.897)
    g.fillStyle='#545650';g.beginPath();g.ellipse(5,67,21,47,.24,0,Math.PI*2);g.fill();g.restore()
  }
  for(let i=3;i<=120;i+=7){g.strokeStyle='#9a9c8f';g.lineWidth=2.4;g.beginPath();g.arc(125,128,i,0,Math.PI*2);g.stroke()}
  for(let i=0;i<5;i++){g.fillStyle='#85877c';g.fillRect(15+i*53,9,3.6,239)}
  patina(g,w,h)
})
make('clock',320,320,(g,w,h)=>{
  g.fillStyle='#3d4444';g.beginPath();g.arc(160,160,159,0,Math.PI*2);g.fill()
  g.fillStyle='#faf2d0';g.beginPath();g.arc(160,160,145,0,Math.PI*2);g.fill()
  for(let i=0;i<60;i++){
    const a=i*Math.PI/30
    g.save();g.translate(160,160);g.rotate(a);g.fillStyle='#1e2b2e'
    g.fillRect(-1,-141,i%5?2:4,i%5?7:15);g.restore()
    if(i%5===0)type(g,String(i/5||12),160+Math.sin(a)*105,161-Math.cos(a)*105,32,'#1b292d',42,'Arial')
  }
})
make('chain',192,192,(g,w,h)=>{
  g.strokeStyle='#c7c8bf';g.lineWidth=5
  g.beginPath();g.moveTo(0,0);g.lineTo(w,h);g.moveTo(w,0);g.lineTo(0,h);g.stroke()
})
make('drain',320,180,(g,w,h)=>{
  g.fillStyle='#464544';g.fillRect(0,0,w,h);border(g,w,h,'#242628',5,6)
  for(let j=0;j<2;j++)for(let i=0;i<14;i++){
    g.fillStyle='#151618';g.fillRect(17+i*21,19+j*78,12,64)
  }
  patina(g,w,h,.38)
})
make('grass',510,336,(g,w,h)=>{
  for(let i=0;i<160;i++){
    const x=w*(.18+rand()*.64),y=h*(.98+rand()*.06),dx=(rand()-.5)*w*.39,dy=-h*(.18+.74*rand()**2)*(1-.45*Math.abs(x/w-.5))
    const c=g.createLinearGradient(x,y,x+dx,y+dy)
    c.addColorStop(0,'#252a13');c.addColorStop(.6,rand()>.6?'#62742b':'#819132');c.addColorStop(1,rand()>.75?'#ceba68':'#bcc85a')
    g.fillStyle=c;g.beginPath();g.moveTo(x-4,y);g.quadraticCurveTo(x+dx*.13-6,y+dy*.84,x+dx,y+dy);g.quadraticCurveTo(x+dx*.13+6,y+dy*.84,x+4,y);g.fill()
  }
})
make('shirt',238,265,(g,w,h)=>{
  g.fillStyle='#ddd9cb';g.beginPath();g.moveTo(7,61);g.lineTo(65,9);g.lineTo(94,4);g.quadraticCurveTo(120,37,145,4)
  g.lineTo(171,9);g.lineTo(232,61);g.lineTo(205,104);g.lineTo(177,85);g.lineTo(184,250);g.quadraticCurveTo(129,262,55,250)
  g.lineTo(61,84);g.lineTo(29,104);g.closePath();g.fill()
  g.globalCompositeOperation='source-atop'
  for(let i=0;i<8;i++){g.fillStyle='#76777935';g.fillRect(rand()*190+40,0,1+rand()*10,h)}
})
make('leaf',128,128,(g,w,h)=>{
  g.fillStyle='#e6bb58';g.beginPath();g.moveTo(6,118);g.quadraticCurveTo(22,21,122,7);g.quadraticCurveTo(105,95,6,118);g.fill()
  g.strokeStyle='#886c30';g.beginPath();g.moveTo(3,122);g.lineTo(104,25);g.stroke()
})
make('net',1024,512,(g,w,h)=>{
  g.lineWidth=2;g.strokeStyle='#adbeb9'
  for(let i=-h;i<=w+h;i+=32){g.beginPath();g.moveTo(i,0);g.lineTo(i+h,h);g.moveTo(i,0);g.lineTo(i-h,h);g.stroke()}
})
const poster=await loadImage('tools/art/posters.png'),room=await loadImage('tools/art/interiors.png')
for(let i=0;i<9;i++)make('curtain'+i,341,341,(g,w,h)=>g.drawImage(room,418*(i%3)+4,418*Math.floor(i/3)+4,410,410,0,0,w,h))
for(let i=0;i<6;i++) make('ad'+i,344,518,(g,w,h)=>g.drawImage(poster,418*(i%3)+2,627*Math.floor(i/3)+3,414,621,0,0,w,h))
const shop=await loadImage('tools/art/shop.png')
make('shelf',1440,960,(g,w,h)=>g.drawImage(shop,0,0,w,h))
streetSigns({make,board,type,border,patina})
const size=4096,heightUsed=4096,atlas=createCanvas(size,heightUsed),ctx=atlas.getContext('2d'),rects={}
let rows=[]
for(let {id,w,h,c} of items.sort((a,b)=>b.h-a.h)){
 let row=rows.find(row=>row.h>=h&&row.x+w+8<=size)
 if(!row){row={y:rows.reduce((a,{h})=>a+h+12,6),x:6,h}; rows.push(row)}
 let {x,y}=row
 if(y+h+5>heightUsed)throw Error('atlas full '+id+' '+y)
 ctx.drawImage(c,x,y)
 rects[id]=[x+.75,y+.75,x+w-.75,y+h-.75].map((v,i)=>v/(i%2?heightUsed:size))
 row.x+=w+12
}
console.log('Atlas rows',rows)
fs.writeFileSync('assets/atlas.json',JSON.stringify(rects))
await sharp(atlas.toBuffer('image/png')).webp({quality:88,alphaQuality:94,effort:5}).toFile('assets/atlas.webp')
await sharp('assets/atlas.webp').resize(1024).flatten({background:'#333333'}).jpeg().toFile('work/atlas-preview.jpg')
if(process.argv.includes('--atlas-only'))process.exit(0)
await sharp('tools/art/canopy.png').resize(768,768).webp({quality:85,alphaQuality:90}).toFile('assets/canopy.webp')
const sk='kloofendal_overcast_puresky'
const source=await get('https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/2k/'+sk+'_2k.hdr','work/overcast.hdr')
const {data,width,height}=new HDRLoader().setDataType(FloatType).parse(source.buffer.slice(source.byteOffset,source.byteOffset+source.byteLength))
const dst=Buffer.alloc(width*height/2)
let mean=0
for(let i=0;i<dst.length;i++)mean+=data[i*4+1]/dst.length
for(let i=0;i<dst.length;i++)dst[i]=Math.max(10,Math.min(252,Math.round(data[i*4+1]/mean*120)))
await sharp(dst,{raw:{width,height:height/2,channels:1}}).webp({quality:88}).toFile('assets/overcast.webp')
