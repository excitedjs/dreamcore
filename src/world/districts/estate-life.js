import {entryDesign,entryRoof} from './entry-roof.js'
// Small compound fixtures, authored at ground level and facing local +Z.
import {M,FX,PI,box,quad,flat,panel,column,rod,solid,light,local,lod,
  seeded,rand,vary,hangingFabric,bladeLeaf} from '../geometry.js'
import {key} from '../world-seed.js'

const iron=0x535c58,wood=0x806347,brick=0x986d5b,plaster=0xb2a997
const variant=(v,n)=>((Math.trunc(Number.isFinite(v)?v:0)%n)+n)%n
const detail=(seed,tag,fn)=>seeded(key(seed>>>0,tag),fn)

function stool(x,z,color=0x896b4e){
  box(x,.46,z,.4,.07,.38,color,M.wood)
  for(const dx of [-.145,.145])for(const dz of [-.13,.13])
    box(x+dx,.225,z+dz,.045,.45,.045,0x735840,M.wood)
  solid(x,.24,z,.4,.48,.38)
}
function flask(x,y,z,col=0xa74635){
  column(x,y,z,.078,.29,col,M.paint,8,.06)
  column(x,y+.29,z,.055,.045,0xd9d1b7,M.iron,8)
  box(x+.085,y+.16,z,.045,.17,.035,0x403e39,M.iron)
}
function cup(x,y,z,col=0xd8d3bb){
  column(x,y,z,.06,.09,col,M.paint,8,.065)
  column(x,y+.089,z,.047,.005,0x574b3d,M.plain,8)
}
function flyer(x,y,z,w,h,tint=0xd4c9ad){
  panel(x,y,z,w,h,M.plain,tint)
  for(let n=0;n<3;n++)box(x,y+h*(.22-n*.18),z+.002,w*(n===1?.66:.8),.012,.003,0x8c7765,M.plain)
}

// A clay pot with several individually folded leaves; all foliage is real
// geometry rather than a billboard. The base is the only solid part.
function pottedPlant(x,z,seed){
  detail(seed,'potted-plant',()=>{
    const terra=rand()<.5?0x9d684a:0x85816d
    column(x,0,z,.105,.23,terra,M.plaster,8,.15)
    column(x,.22,z,.16,.045,terra,M.stone,8)
    column(x,.265,z,.127,.006,0x514c38,M.soil,8)
    solid(x,.13,z,.32,.26,.32)
    const tint=vary(rand()<.5?0x63824e:0x718b56)
    for(let k=0;k<5;k++){
      const a=k*PI*2/5+rand(-.22,.22),dx=Math.cos(a),dz=Math.sin(a)
      const y=.27+rand(0,.08),rise=rand(.2,.34),spread=rand(.13,.21)
      bladeLeaf([x,y,z],[x+dx*spread,y+rise,z+dz*spread],
        [-dz*.045,0,dx*.045],[0,.025,0],tint,.2,3)
    }
  })
}
function pillarVine(seed){
  detail(seed,'gate/vine',()=>lod(1,()=>{
    // Against the left pillar's outer face, clear of the passage and sign.
    let previous=[-2.39,.16,.434]
    for(let n=0;n<8;n++){
      const next=[-2.39+rand(-.075,.075),.40+n*.28,.435+rand(0,.012)]
      rod(previous,next,.012,0x65744a,M.wood,4,.009)
      const side=n%2?1:-1,reach=rand(.10,.18)
      const base=[next[0],next[1]-.06,.453],tip=[next[0]+side*reach,next[1]+.09,.47]
      bladeLeaf(base,tip,[0,.055,0],[0,0,.018],vary(0x668650),.18,3)
      previous=next
    }
  }))
}

// A short open gate leaf lies alongside the wall, not across the entrance.
function lattice(a,b,z,v){
  const x=(a+b)/2,w=b-a,h=v===2?1.72:1.88
  for(const y of [.14,h])box(x,y,z,w,.075,.075,iron,M.iron)
  for(let i=0;i<=8;i++){
    const X=a+w*i/8
    box(X,h/2,z,.042,h,.045,v===1?0x49635e:iron,M.iron)
  }
  if(v===1){
    for(const y of [.59,1.26])box(x,y,z,w,.035,.045,0x6e7770,M.iron)
  }else{
    // Diagonals repeat within each bay; they do not extend into the opening.
    for(let k=0;k<4;k++){
      const L=a+k*w/4,R=a+(k+1)*w/4
      rod([L,.58,z],[R,1.38,z],.014,iron,M.iron,4)
      rod([L,1.38,z],[R,.58,z],.014,iron,M.iron,4)
    }
  }
  solid(x,.96,z,w,1.92,.12)
}
function gatePillar(x,v,seed,family){
  const h=[3.08,3.42,2.87][v],face=v===1?0xaaa89b:0x998e7d
  box(x,h/2,0,.64,h,.83,family?.wall??face,family?.material??(v===2?M.brick:M.plaster),FX.wall)
  if(family)for(const y of [.42,h-.22])box(x,y,0,.704,.118,.89,family.entry,M.stone)
  box(x,.19,0,.72,.38,.91,0x77766c,M.stone)
  box(x,h-.08,0,.76,.16,.94,0x898679,M.stone)
  solid(x,h/2,0,.72,h,.91)
  detail(seed,'wear/'+x,()=>lod(1,()=>{
    for(let k=0;k<5;k++){
      const X=x+rand(-.24,.24),Y=rand(.45,h-.35)
      box(X,Y,.418,rand(.07,.18),rand(.04,.14),.008,vary(0x817267),M.brick)
    }
  }))
  box(x,h+.08,0,.38,.17,.38,0xc7bc9f,M.paint,FX.lamp,2)
  light(x,h+.16,0,1.5,0)
}
function porter(seed,{family,x,hand}){
  const tint=family?.wall??0xa99c8b,material=family?.material??M.plaster
  const trim=family?.frame??wood
  box(x,.13,0,3.12,.26,3.08,0x77756d,M.stone)
  box(x,1.25,-1.43,3.12,2.5,.22,tint,material,FX.wall)
  for(const sign of [-1,1]){
    box(x+sign*1.45,1.25,0,.22,2.5,2.7,tint,material,FX.wall)
    box(x+sign*1.37,1.62,1.43,.18,1.07,.22,tint,material,FX.wall)
  }
  box(x,.48,1.43,3.12,.96,.22,family?.base??brick,family?M.brick:M.redbrick)
  box(x,2.32,1.43,3.12,.36,.22,tint,material,FX.wall)
  // The central sliding sash is open, with fixed lights on either side.
  for(const side of [-1,1]){
    box(x+side*.687,1.62,1.41,.066,1.068,.095,trim,M.wood)
    panel(x+side*.999,1.62,1.41,.56,1.01,M.plain,0x657778,FX.glass)
    box(x+side*.999,1.81,1.439,.58,.035,.052,trim,M.wood)
  }
  for(const y of [1.102,2.105])box(x,y,1.43,2.56,.065,.11,trim,M.wood)
  box(x,1.03,1.17,2.64,.09,.46,0x81755f,M.wood)
  detail(seed,'porter/items',()=>{
    flask(x-.47*hand,1.08,1.12,rand()<.5?0xa74938:0x476f60)
    cup(x-.2*hand,1.08,1.14)
    box(x+.3*hand,1.12,1.1,.34,.07,.22,0x91816c,M.wood)
    box(x+.31*hand,1.17,1.1,.3,.035,.2,0xc8b997,M.plain)
  })
  stool(x+.91*hand,-.38)
  solid(x,1.27,0,3.12,2.54,3.1)
  lod(1,()=>{flyer(x-1.04,1.65,1.547,.25,.33);flyer(x+1.21,1.55,1.547,.22,.3,0xc5b29a)})
}

// The open route occupies |x| < 1.85 over the entire depth. All lower
// structures and their collision volumes stay to either side of that route.
export function estateGate(item={}){
  const seed=item.seed>>>0,design=entryDesign(item),{v,hand,family}=design
  detail(seed,'estate/gate',()=>{
    // Low, faded boundary wall; the exposed end reaches the tile connection.
    box(-6.1*hand,.85,0,2.6,1.7,.4,family?.base??brick,M.brick)
    box(-6.1*hand,1.72,0,2.6,.08,.46,0x938a7c,M.stone)
    solid(-6.1*hand,.85,0,2.6,1.7,.46)
    gatePillar(-2.25,v,seed,family);gatePillar(2.25,v,seed,family)
    lattice(hand>0?-4.8:-4.28,-2.61,-.08,v);lattice(2.61,hand>0?4.28:4.8,-.08,v)
    porter(seed,design)
    entryRoof(item,design)
    pillarVine(seed)
    detail(seed,'gate/age',()=>lod(1,()=>{
      for(let n=0;n<5;n++){
        const x=-7.1+n*.48+rand(-.07,.07)
        flat(x*hand,1.764,rand(-.11,.11),rand(.13,.29),rand(.05,.12),vary(0x777d5c),M.moss)
      }
      for(const x of [-4.4,-3.35,3.18,4.02])
        box(x*hand,rand(.25,1.4),-.035,.045,rand(.08,.16),.012,vary(0x80624e),M.iron)
    }))
    detail(seed,'gate/pot',()=>{if(rand()<.65)pottedPlant(-5.15*hand,.68,seed)})
    lod(1,()=>{
      flyer(-6.8*hand,1.12,.208,.31,.42)
      flyer(-5.77*hand,1.18,.208,.25,.32,0xcabca1)
      box(-6.2*hand,.48,.206,.42,.11,.008,0x746353,M.moss)
    })
  })
}

function chess(seed){
  // Concrete table, painted xiangqi board and mismatched low stools.
  box(-.15,.39,0,.24,.78,.24,0x88877c,M.stone)
  box(-.15,.79,0,1.12,.08,.82,0xa4a092,M.stone)
  solid(-.15,.42,0,1.12,.84,.82)
  flat(-.15,.835,0,.79,.62,0xc5aa78,M.wood)
  for(let i=0;i<9;i++)flat(-.51+i*.09,.841,0,.009,.56,0x57483b,M.plain)
  for(let j=0;j<10;j++)flat(-.15,.842,-.28+j*.062,.72,.009,0x57483b,M.plain)
  stool(-1.18,.15);stool(.92,.15,0x7c624d)
  detail(seed,'chess/pieces',()=>lod(1,()=>{
    for(let i=0;i<16;i++){
      const x=-.46+(i%8)*.09,z=(i<8?-.19:.19)+rand(-.012,.012)
      column(x,.844,z,.026,.012,i%2?0x714438:0xd7c08f,M.wood,6)
    }
    cup(-.52,.84,.29);cup(.17,.84,.29,0xb8c6b0)
  }))
}
function coal(seed){
  // Perforated honeycomb briquettes in several uneven, used stacks.
  for(let x=0;x<4;x++)for(let z=0;z<2;z++){
    const count=2+Math.floor(rand(0,3))
    for(let y=0;y<count;y++){
      const X=-1.58+x*.29,Z=-.56+z*.31,Y=y*.13
      column(X,Y,Z,.13,.125,0x383936,M.plain,8)
      lod(1,()=>{for(const dx of [-.045,.045])for(const dz of [-.045,.045])
        flat(X+dx,Y+.126,Z+dz,.025,.025,0x1e211e,M.plain)})
    }
  }
  solid(-1.14,.27,-.4,1.18,.54,.66)
  column(.58,0,0,.34,.56,0x77786d,M.iron,10)
  column(.58,.55,0,.38,.07,0x4a4b46,M.iron,10)
  box(.58,.19,.337,.25,.18,.04,0x343530,M.iron)
  solid(.58,.32,0,.76,.64,.76)
  column(.58,.63,0,.25,.12,0x555852,M.iron,10)
  box(1.18,.16,-.55,.45,.32,.4,0x8e7459,M.wood)
  solid(1.18,.16,-.55,.45,.32,.4)
  // A towel and a storage crate make the shared cooking corner feel used.
  box(1.88,.74,-.73,.05,1.48,.05,0x7d7768,M.wood)
  box(1.55,1.45,-.73,.7,.045,.045,0x817565,M.wood)
  solid(1.88,.74,-.73,.08,1.48,.08)
  local(1.53,1.43,-.72,0,()=>hangingFabric(0,.7,.4,.43,0xbab8a5,false,.8))
  detail(seed,'coal/details',()=>lod(1,()=>{
    flask(1.17,.32,-.55,0x71866d)
    rod([.92,.7,.06],[1.28,.87,.18],.018,0x544638,M.wood,5)
  }))
}
function laundry(seed){
  // A compact frame and three cloth pieces, with washing on the ground.
  for(const x of [-1.69,1.69]){
    box(x,.85,-.57,.07,1.7,.07,0x777b6f,M.iron)
    box(x,.04,-.57,.42,.08,.36,0x888a7e,M.stone)
    solid(x,.85,-.57,.12,1.7,.12)
  }
  box(0,1.68,-.57,3.44,.065,.065,0x7c8072,M.iron)
  detail(seed,'laundry/cloth',()=>{
    for(const [x,w,h,c] of [[-1.04,.62,.67,0xbec8bd],[-.14,.7,.78,0x7c9c9b],[.78,.68,.61,0xc9b7a2]])
      local(0,1.67,-.55,0,()=>hangingFabric(x,3.4,w,h,vary(c,rand(.93,1.07)),false,rand(0,6)))
  })
  column(.12,0,.38,.42,.16,0x809391,M.paint,12,.45)
  column(.12,.16,.38,.37,.015,0x4f716c,M.plain,12)
  solid(.12,.09,.38,.9,.18,.9)
  box(-.93,.16,.36,.62,.32,.48,0x9a8e7c,M.stone)
  lod(1,()=>{box(-.93,.34,.36,.5,.05,.36,0xd1c5af,M.plain);cup(-.89,.37,.36,0x7b9d8a)})
}
function recycling(seed){
  box(-1.35,.28,-.35,1.1,.56,.72,0x927052,M.wood)
  for(const x of [-1.8,-.9])box(x,.3,.02,.08,.55,.04,0x6d5340,M.wood)
  box(.06,.21,-.34,1.05,.42,.74,0x7b6e55,M.wood)
  box(.03,.45,-.34,1.08,.07,.76,0x998164,M.wood)
  solid(-1.35,.28,-.35,1.1,.56,.72);solid(.06,.25,-.34,1.08,.5,.76)
  detail(seed,'recycling/bottles',()=>{
    for(let i=0;i<8;i++){
      const x=-1.75+(i%4)*.27,z=-.58+Math.floor(i/4)*.35,y=.56
      const col=[0x647e60,0x8a8d71,0x6a8580][Math.floor(rand(0,3))]
      column(x,y,z,.065,.22,col,M.plain,7,.05,FX.bottle)
      column(x,y+.22,z,.027,.07,col,M.plain,6,.024,FX.bottle)
    }
  })
  for(let i=0;i<3;i++)box(1.25,.08+i*.07,.12,.8,.06,.59,i===1?0x9a8062:0xb09a79,M.plain)
  box(1.24,.28,.12,.75,.04,.03,0x6b5d4a,M.wood)
  solid(1.25,.14,.12,.8,.28,.59)
  lod(1,()=>{
    box(.05,.51,-.34,.69,.06,.52,0xc9b895,M.plain)
    for(let i=0;i<4;i++)box(.05,.545,-.54+i*.13,.6,.004,.012,0x8e816c,M.plain)
  })
}

export function yardScene(item={}){
  const seed=item.seed>>>0,v=variant(item.variant,4)
  detail(seed,'estate/yard/'+v,()=>[chess,coal,laundry,recycling][v](seed))
  detail(seed,'estate/yard/pot/'+v,()=>{if(rand()<.72)pottedPlant(1.88,.66,key(seed,'yard/'+v))})
}
