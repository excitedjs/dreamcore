// Reserved blank shelves on the 4096px atlas. The worker only needs UVs.
// The browser draws this finite set of enamel signs once per texture load.
export const stems=['红星','友谊','纺织','花园','东风','解放','工农','向阳','新桥','胜利','人民','光明','新华','建设','文化','水塔','长青','跃进','朝阳','延安']
export const plates=[]
for(const [k,name] of stems.entries())for(const [i,category] of ['estate','bazaar'].entries()){
  plates.push({id:category+k,text:name+(i?'菜场':'新村'),x:1696+240*(k%10),y:640+64*(Math.floor(k/10)+i*2),
    w:240,h:64,ink:i?'#ffedb7':'#732e20',base:i?'#934328':'#e0d4ab'})
}
for(let i=0;i<64;i++)plates.push({id:'unit'+i,text:String(i+1)+'号',x:i%32*128,y:3968+64*Math.floor(i/32),
  w:128,h:64,ink:'#f0e8bf',base:'#36596a'})
// Additional 1990s county-town civic & commercial enamel signboards painted into
// verified transparent shelves on the 4096px atlas without touching baked Dongfeng UVs.
const civicSpecs=[
  // Row A: x=1696..4096, y=896 (10 × 240×64)
  ['hospitalCounty','县人民医院','#982f28','#ded4ba',1696,896],
  ['hospitalClinic','卫生院','#982f28','#ded4ba',1936,896],
  ['cinemaPeople','人民电影院','#e7d6b2','#80372e',2176,896],
  ['cinemaCulture','工人文化宫','#f0dfb6','#853129',2416,896],
  ['schoolFirst','第一小学','#8b3027','#ded4ba',2656,896],
  ['schoolCentral','中心小学','#8b3027','#ded4ba',2896,896],
  ['civicPost','中国邮电','#e8ddbf','#315b46',3136,896],
  ['civicCoop','供销合作社','#f0e3c0','#8d3326',3376,896],
  ['civicBooks','新华书店','#992e24','#e5dec6',3616,896],
  ['civicPostal','中国邮政','#e8ddbf','#2e5d44',3856,896],
  // Row B: x=2456..3896, y=3896 (6 × 240×64)
  ['hospitalOpd','门诊部','#982f28','#e4dec8',2456,3896],
  ['hospitalEr','急诊','#a62b22','#e8e1cc',2696,3896],
  ['cinemaTicket','售票处','#f2e5c4','#6b2f27',2936,3896],
  ['civicTele','长途电话','#e8ddbf','#355f4d',3176,3896],
  ['civicParcels','信函包裹','#315b46','#ded6be',3416,3896],
  ['parkGate','街心公园','#8a3528','#ddd2b6',3656,3896],
  // Row C: x=2968..3928, y=536 (4 × 240×64)
  ['cinemaShows','今日放映','#f5e6b8','#3a545e',2968,536],
  ['schoolMotto','好好学习 天天向上','#f3e6c4','#943228',3208,536],
  ['civicGoods','农资日杂','#2b4d61','#ddd4b9',3448,536],
  ['civicNews','报刊零售','#8d3326','#e1d7ba',3688,536],
  // Row D: x=2456..3416, y=3824 (4 × 240×64, inside verified free band [2456,3816..3960))
  ['shopProduce','蔬菜副食','#f0e6c2','#3b634b',2456,3824],
  ['shopTailor','裁缝铺','#e8dcba','#5b3b4e',2696,3824],
  ['cinemaPoster0','新龙门客栈','#f7e4a8','#7d2822',2936,3824],
  ['cinemaPoster1','庐山恋 晚七点','#f5ead0','#2c4e66',3176,3824]
]
for(const [id,text,ink,base,x,y] of civicSpecs){
  plates.push({id,text,x,y,w:240,h:64,ink,base})
}
export const plateUV=Object.fromEntries(plates.map(({id,x,y,w,h})=>[id,
  [x+4,y+4,x+w-4,y+h-4].map(p=>p/4096)]))
export function paintPlates(image,compact=false,extra=null){
  const canvas=document.createElement('canvas')
  const scale=compact?.5:1
  canvas.width=canvas.height=4096*scale
  const ctx=canvas.getContext('2d')
  if(scale!==1)ctx.scale(scale,scale)
  ctx.drawImage(image,0,0,4096,4096)
  ctx.textAlign='center';ctx.textBaseline='middle'
  for(const {text,x,y,w,h,ink,base} of plates){
    ctx.fillStyle=base;ctx.fillRect(x,y,w,h)
    ctx.strokeStyle=ink;ctx.lineWidth=1.5
    ctx.strokeRect(x+7,y+7,w-14,h-14)
    ctx.fillStyle=ink
    const len=text.length
    const fontSize=w>128?(len>6?26:len>4?34:40):34
    ctx.font='bold '+fontSize+'px "STSong","STKaiti","KaiTi","SimSun","Noto Serif CJK SC",serif'
    const step=(w-22)/len
    for(let i=0;i<len;i++)ctx.fillText(text[i],x+w/2+(i-(len-1)/2)*step,y+h*.53,step*.96)
  }
  // Optional seeded-world art occupies a separately audited transparent
  // shelf. The baked and legacy paths do not provide this argument.
  if(extra)ctx.drawImage(extra.image,...extra.rect)
  return canvas
}
