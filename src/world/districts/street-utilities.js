import {PI,Q,local,box,block,solid,panel,column,rod,wire,rand,vary,M,FX} from '../geometry.js'
import {powerLines} from '../props.js'

const iron=0x41463f
function plate(x,z,yaw,name){
  local(x,0,z,yaw,()=>{
    column(0,0,0,.051,2.99,0x686763,M.iron)
    block(0,2.594,0,1.473,.506,.146,0x86877f,M.iron)
    for(const a of [0,PI])local(0,2.594,0,a,()=>panel(0,0,.078,1.453,.471,name))
  })
}

const pivot=3.015,hingeZ=.444,pierFace=.34
const hinges=[.471,1.396]

function gateLeaf(s){
  // Hinge plates sit on the street face. The knuckle clears even the
  // projecting masonry bands, including when the leaf is swung shut.
  for(const y of hinges){
    const x=s*pivot
    box(x,y,pierFace+.008,.078,.24,.016,iron,M.iron)
    for(const dy of [-.092,.092])
      rod([x,y+dy,.356],[x,y+dy,.365],.011,0x8a765b,M.iron,6)
    box(x,y-.039,.384,.037,.045,.056,iron,M.iron)
    column(x,y-.074,hingeZ,.032,.073,0x685548,M.iron,12)
    column(x,y-.001,hingeZ,.032,.076,iron,M.iron,12)
    column(x,y+.075,hingeZ,.021,.015,0x826759,M.iron,10)
  }
  local(s*pivot,0,hingeZ,-s*1.413,()=>{
    const start=.061,end=pivot-.012,width=end-start,mid=s*(start+end)/2
    for(const y of hinges)box(s*(start+.031)/2,y+.037,0,start-.031,.043,.021,iron,M.iron)
    // The pickets are welded to the rail faces. The painted kick plate
    // starts on the lower rail, so no bars cut through its visible skin.
    for(const y of [.246,1.226,1.524])box(mid,y,-.03,width,.071,.036,iron,M.iron)
    box(mid,.416,-.022,width,.269,.02,0x774938,M.paint)
    for(let k=0;k<=18;k++){
      const x=start+.028+k*(width-.056)/18
      box(s*x,.867,.012,k===0||k===18?.056:.036,1.573,.048,vary(iron),M.iron)
    }
    solid(mid,.867,-.006,width,1.573,.084)
  })
}

function gate(){
  const wallEnd=3.31+.684/2
  for(const s of [-1,1]){
    let base=0
    const masonry=top=>box(s*3.31,(base+top)/2,0,.684,top-base,.68,0x9c7258,M.redbrick,FX.wall)
    for(const y of [.25,1.92,2.23]){
      masonry(y-.036)
      const trim=s<0&&y<2?.0225:0
      box(s*(3.31-trim/2),y,0,.729-trim,.072,.714,0xafa387,M.stone)
      base=y+.036
    }
    masonry(2.328)
    solid(s*3.31,1.164,0,.729,2.328,.714)
    block(s*3.31,2.387,0,.833,.118,.807,0xb4aa95,M.stone)
    gateLeaf(s)
  }
  block(-(7.72+wallEnd)/2,.949,0,7.72-wallEnd,1.898,.36,0xad9079,M.brick,FX.wall)
  box(-(7.76+wallEnd)/2,1.971,0,7.76-wallEnd,.146,.45,0xb9b09c,M.stone)
  box(-5.69,1.282,.215,3.79,1.056,.07,0xc7bda7,M.tile)
  panel(-5.69,1.29,.252,3.59,.86,'gate')
  panel(3.31,1.53,.343,.425,.55,'ad3',0xbcaf8a)
}

export function marketArch({plate='marketSign'}={}){
  for(const s of [-1,1]){
    const x=s*2.84
    column(x,0,0,.102,4.62,0x783926,M.iron)
    block(x,.253,0,.39,.506,.39,0x96897a,M.stone)
    rod([x,2.444,0],[x-s*1.047,3.38,0],.04,iron,M.iron)
  }
  for(const y of [3.344,4.621])box(0,y,0,6.05,.104,.376,0x744033,M.iron)
  box(0,3.986,0,5.69,1.194,.177,0x864329,M.iron)
  for(const a of [0,PI])local(0,4,0,a,()=>panel(0,0,.095,5.43,1.139,plate,0xf8f0d3,FX.neon,.33))
}

export function streetUtilities(){
  local(0,0,37.93,0,gate)
  local(-51.91,0,30.49,-.058,marketArch)
  plate(3.1,45.78,-.28,'roadName')
  plate(48.17,8.17,-Q-.15,'laneName')
  // The long spans follow the kerb. Lower, irregular telephone cables
  // connect the distribution boxes below each cross-arm.
  const poles=[-71.41,-51.6,-29.59,-9.04,7.22,28.55,46.22,67.02]
  local(0,0,56.92,Q,()=>powerLines(0,poles,12.36))
  for(let i=1;i<poles.length;i++){
    const a=poles[i-1],b=poles[i]
    for(const [y,r] of [[5.57,.024],[5.41,.014],[7.91,.018]])
      wire([a,y,56.92],[b,y,56.92],rand(.48,1.24),r)
  }
  const spurs=[[-50.26,35.61],[-50.58,12.17],[-50.64,-4.25],[-50.76,-24.9],[-49.2,-44.5]]
  let prev=[poles[1],56.92]
  for(const [x,z] of spurs){
    column(x,0,z,.158,9.44,0x908b7c,M.stone,10,.096)
    block(x,.345,z,.362,.69,.37,0x696558,M.stone)
    box(x,9.06,z,1.69,.077,.075,iron,M.iron)
    for(const d of [-.716,-.23,.23,.716]){
      column(x+d,9.11,z,.066,.154,0xc5bda4,M.tile)
      wire([prev[0]+d,prev[1]===56.92?11.34:9.239,prev[1]],[x+d,9.239,z],rand(.447,.86))
    }
    wire([prev[0],5.48,prev[1]],[x,5.48,z],rand(.41,.95),.024)
    prev=[x,z]
  }
}
