// Hand-set shop fascia, street plates and timetable for the outer streets.
// Keep text on the baked atlas so it remains legible in the offline file.
export function streetSigns({make,board,type,border,patina}){
  const ivory='#ffedc4',blue='#1c495c',red='#9d3023',jade='#1a5a52'
  const names=[
    ['永新家电维修','#224773',ivory,'彩电　冰箱　收录机　　上门服务'],
    ['老周面馆',red,'#ffdd96','手工面　馄饨　家常小炒'],
    ['春风理发店',jade,ivory,'剪发　烫发　焗油'],
    ['建国车行','#283c59','#f8e3ab','自行车修配　零件零售'],
    ['红霞布店','#7e2839',ivory,'棉布　绸缎　来料加工'],
    ['晨光文具店','#315c42','#ffe5aa','文化用品　学生用品']
  ]
  names.forEach(([name,bg,fg,subtitle],i)=>make('street'+i,896,224,(g,w,h)=>{
    g.fillStyle=bg;g.fillRect(0,0,w,h)
    border(g,w,h,fg,7,2)
    if(i%2)border(g,w,h,fg,13,1)
    const face=i%3===1?'KaiTi':'SimHei',size=name.length===6?117:131
    type(g,name,452,94,size,'#291808a3',805,face,5)
    type(g,name,448,87,size,fg,805,face,4)
    type(g,subtitle,448,186,29,fg,470,'SimHei')
    g.fillStyle=fg
    for(const x of [42,704])g.fillRect(x,185,150,2)
    patina(g,w,h,.29)
  }))
  // The vertical letters sit on the curved glass, without a painted backing.
  make('hotel',150,750,(g,w)=>{
    ;[...'金都大酒店'].forEach((ch,i)=>{
      type(g,ch,78,80+149*i,118,'#5d431e',124,'SimHei',9)
      type(g,ch,74,74+149*i,118,'#ffdc76',124,'SimHei',5)
    })
  })
  const frontages=[
    ['pharmacy','怀仁堂大药房','#125647',ivory],['office','华科办公','#135098','#fff8e0'],
    ['bank','城市信用社','#e7dfcc','#176358'],['food','家常菜馆','#b92e1d','#ffee9d'],
    ['radio','新声电器','#1d426f',ivory],['noodle','清真牛肉拉面','#1d624e',ivory],
    ['photo','东风照相馆','#134875',ivory],['supply','日用百货批发','#b33031',ivory],
    ['wash','洁美干洗店','#3265a1','#ffffe0'],['electric','五金交电','#b82922','#ffda78'],
    ['book','新知书店','#e3ded2','#9d2d28'],['clothes','大众服装店','#1c5383',ivory],
    ['phone','唐飞通讯','#1d5595',ivory],['bun','老郑灌汤包','#ab2d1e','#ffda8a'],
    ['locks','自行车修配','#215454',ivory]
  ]
  for(const [label,txt,bg,fg] of frontages)board(label,txt,624,156,bg,fg,'SimHei',.726,false)
  // Small painted sandwich boards at the edge of each awning.
  const specials=['家电维修','水饺面条','理发烫发','补胎打气','清仓甩卖','复印打字']
  for(const [i,label] of specials.entries())make('offer'+i,216,344,(g,w,h)=>{
    const fg=i%2?'#ffe886':'#b4281e',bg=i%2?'#b33021':'#e3d7b0'
    g.fillStyle=bg;g.fillRect(0,0,w,h)
    border(g,w,h,fg,7,4)
    type(g,label.slice(0,2),108,106,87,fg,177,'SimHei',3)
    type(g,label.slice(2),108,222,87,fg,177,'SimHei',3)
    type(g,'欢迎光临',108,303,26,fg,153)
    patina(g,w,h,.52)
  })
  const produce=['苹果 1.20','鲜菜 五角','旧货 回收']
  produce.forEach((item,i)=>make('price'+i,252,120,(g,w,h)=>{
    g.fillStyle=['#cfac75','#d5b786','#b99360'][i];g.fillRect(0,0,w,h)
    g.save();g.translate(125,62);g.rotate(-.046)
    type(g,item,0,0,43,'#44241c',229,'KaiTi',2)
    g.fillStyle='#983628';g.fillRect(-52,31,158,3);g.restore()
    patina(g,w,h,.55)
  }))
  const flyers=[['招工','包吃住'],['急售','二手房'],['出租','门面房'],['疏通','下水道'],['开锁','配钥匙'],['搬家','小件运输']]
  flyers.forEach(([a,b],i)=>make('flyer'+i,128,169,(g,w,h)=>{
    g.fillStyle=['#dc9484','#dfb553','#e6dac4','#d5d3bf','#c1b697','#e2d7a6'][i]
    g.fillRect(0,0,w,h)
    type(g,a,64,37,48,'#2d251f',112,'SimHei',2)
    type(g,b,64,89,26,'#722b22',106,'SimHei',1)
    for(let k=0;k<4;k++){
      g.fillStyle='#463e39'
      g.fillRect(12,115+k*6,k===3?69:104,2)
    }
    for(let k=0;k<5;k++)g.clearRect(k*24+8,144+k%3,3,27)
    patina(g,w,h,.6)
  }))
  board('busName','东风新村站',760,152,jade,ivory)
  make('busRoute',288,480,(g,w,h)=>{
    g.fillStyle='#e1dfc9';g.fillRect(0,0,w,h)
    g.fillStyle=jade;g.fillRect(0,0,w,103)
    type(g,'东风新村',144,54,53,ivory,246,'SimHei',2)
    const lines=['人民桥','客运站','百货大楼','东风新村','纺织厂','北门']
    for(let i=0;i<6;i++){
      const y=208+i*36,col=i===3?red:blue
      g.fillStyle=col;g.beginPath();g.arc(42,y,7,0,7);g.fill()
      if(i<5)g.fillRect(40,y,3,36)
      type(g,lines[i],159,y,26,col,168)
    }
    type(g,'7路',144,149,49,red,113,'SimHei',1)
    type(g,'首车 5:40   末车 20:30',144,444,19,blue,237)
    border(g,w,h,jade,4,5);patina(g,w,h,.27)
  })
  board('marketSign','和平菜场',750,171,'#e1ce9e',red,'KaiTi',.76)
  board('roadName','纺织路',445,140,'#185771',ivory)
  board('laneName','青石巷',445,140,blue,ivory)
  board('cotton','市第二棉纺织厂',1170,172,'#d9c8a6',red,'SimHei',.81)
  board('workshop','修鞋　配钥匙',535,121,'#eee4cf','#993120')
}
