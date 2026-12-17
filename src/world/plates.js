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
export const plateUV=Object.fromEntries(plates.map(({id,x,y,w,h})=>[id,
  [x+4,y+4,x+w-4,y+h-4].map(p=>p/4096)]))
export function paintPlates(image,compact=false){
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
    ctx.font='bold '+(w>128?40:34)+'px "STKaiti","KaiTi","SimSun",serif'
    const step=(w-25)/text.length
    for(let i=0;i<text.length;i++)ctx.fillText(text[i],x+w/2+(i-(text.length-1)/2)*step,y+h*.53,step)
  }
  return canvas
}
