import {FX,M,lod,quad,triangle} from '../geometry.js'
import {clipWallToTile} from './clip.js'
import {fromQ,toQ} from './frame.js'
import {ROAD_LIFT} from './roads.js'
import {child,pick,unit} from './seed.js'
import {heightAt} from './terrain.js'

// The masonry and iron use the same palette as Dongfeng's canal. Dimensions
// are overlays of the certified v3 parapet, deck and pier faces.
const COPING=[0xa19b8c,0xa6a091,0xa8a18f,0xa29e91]
const ASHLAR=[0x8e897b,0x8a8679,0x969083,0x8c8b80,0x928b7b]
const IRON=0x5b6259, MORTAR=0x757165
const METERS_PER_GRAIN=1.64

function detailFaces(frame,bounds){
  const point=([x,z],y)=>[fromQ(x-bounds.cx),fromQ(y),fromQ(z-bounds.cz)]
  const display=(u,v)=>frame.pointToDisplay(toQ(u),toQ(v))
  const wall=(a,b,lowA,lowB,highA,highB,col,mat,fx=0,tex=0)=>{
    const qa=display(...a), qb=display(...b)
    const face=clipWallToTile({a:qa,b:qb,yLoA:toQ(lowA),yLoB:toQ(lowB),yHiA:toQ(highA),yHiB:toQ(highB)},bounds)
    if(!face)return
    const {a:pa,b:pb,yLoA,yLoB,yHiA,yHiB}=face
    const along=p=>tex+fromQ(Math.hypot(p[0]-qa[0],p[1]-qa[1]))/METERS_PER_GRAIN
    const height=y=>tex-fromQ(y-toQ(lowA))/METERS_PER_GRAIN
    const s=along(pa),t=along(pb)
    // The station-relative UVs carry across clipped faces without false joints.
    const p=point(pa,yLoA), q=point(pb,yLoB), r=point(pb,yHiB), l=point(pa,yHiA)
    if(yLoA===yLoB&&yHiA===yHiB){
      quad(p,q,r,l,col,mat,fx,0,[s,height(yHiA),t,height(yLoA)])
    }else{
      triangle(p,q,r,col,mat,fx,0,[s,height(yLoA),t,height(yLoB),t,height(yHiB)])
      triangle(r,l,p,col,mat,fx,0,[t,height(yHiB),s,height(yHiA),s,height(yLoA)])
    }
  }
  const side=(u,a,b,lo,hi,sign,col,mat,fx=0,tex=0)=>{
    const va=sign<0?a:b, vb=sign<0?b:a
    wall([u,va],[u,vb],lo,lo,hi,hi,col,mat,fx,tex)
  }
  const end=(v,a,b,lo,hi,sign,col,mat,fx=0,tex=0)=>{
    const ua=sign>0?a:b, ub=sign>0?b:a
    wall([ua,v],[ub,v],lo,lo,hi,hi,col,mat,fx,tex)
  }
  const top=(u0,u1,v0,v1,y,col,mat,fx=0,tex=0)=>{
    const [ax,az]=display(u0,v0), [bx,bz]=display(u1,v1)
    const ox=Math.min(ax,bx), oz=Math.min(az,bz)
    const a=Math.max(ox,bounds.x0), b=Math.min(Math.max(ax,bx),bounds.x1)
    const c=Math.max(oz,bounds.z0), d=Math.min(Math.max(az,bz),bounds.z1)
    if(a>=b||c>=d)return
    const h=toQ(y), u=x=>tex+fromQ(x-ox)/METERS_PER_GRAIN, v=z=>tex-fromQ(z-oz)/METERS_PER_GRAIN
    quad(point([a,d],h),point([b,d],h),point([b,c],h),point([a,c],h),col,mat,fx,0,
      [u(a),v(c),u(b),v(d)])
  }
  const cap=(u0,u1,v0,v1,lo,hi,col,mat,fx=0,tex=0,openEnds=false)=>{
    top(u0,u1,v0,v1,hi,col,mat,fx,tex)
    side(u0,v0,v1,lo,hi,-1,col,mat,fx,tex)
    side(u1,v0,v1,lo,hi,1,col,mat,fx,tex)
    if(!openEnds){
      end(v0,u0,u1,lo,hi,-1,col,mat,fx,tex)
      end(v1,u0,u1,lo,hi,1,col,mat,fx,tex)
    }
  }
  const overlaps=(u0,u1,v0,v1)=>{
    const [a,b]=display(u0,v0), [c,d]=display(u1,v1)
    return Math.min(a,c)<bounds.x1&&Math.max(a,c)>bounds.x0&&Math.min(b,d)<bounds.z1&&Math.max(b,d)>bounds.z0
  }
  return {wall,side,top,cap,overlaps}
}

function stoneCourse(node,side,course,a,b,write){
  let left=a
  for(let index=0;left<b;index++){
    const first=index===0&&(course&1)?.71:1.65
    const next=left+first+unit(node,'stoneLength',side,course,index)*.88
    const right=next>b-.38?b:next
    const gap=.005+unit(node,'stoneJoint',side,course,index)*.008
    write(left+gap,right-gap,index,unit(node,'stoneGrain',side,course,index))
    left=right
  }
}

function parapet(faces,br,node,y,side){
  const a=fromQ(toQ(br.bridgeV0))+.04, b=fromQ(toQ(br.bridgeV1))-.04
  const center=fromQ(toQ(br.us+side*(br.halfW+.12)))
  const exterior=center+side*.125, interior=center-side*.123
  const capY=y+fromQ(toQ(.65))

  // Recessed mortar, a low fascia, and staggered ashlar. The outward face
  // continues under the deck; the inward face starts above the driving surface.
  faces.side(exterior,a,b,y-.390,capY,side,MORTAR,M.stone)
  faces.side(interior,a,b,y+.018,capY,-side,MORTAR,M.stone)
  stoneCourse(node,side,0,a,b,(v0,v1,_i,tex)=>{
    faces.side(exterior+side*.006,v0,v1,y-.383,y-.182,side,0x817b6e,M.stone,0,tex)
  })
  for(let course=1;course<=3;course++){
    const lo=y-.173+(course-1)*.266, hi=lo+.258
    stoneCourse(node,side,course,a,b,(v0,v1,i,tex)=>{
      const tone=pick(node,ASHLAR,'stoneTone',side,course,i)
      faces.side(exterior+side*.006,v0,v1,lo,hi,side,tone,M.stone,0,tex)
      if(hi>y+.025)faces.side(interior-side*.005,v0,v1,Math.max(y+.025,lo),hi,-side,tone,M.stone,0,tex)
    })
  }
  stoneCourse(node,side,4,a,b,(v0,v1,i,tex)=>{
    const tone=pick(node,COPING,'copingTone',side,i)
    faces.cap(center-.128,center+.128,v0,v1,capY-.018,capY+.032,tone,M.stone,FX.wet,tex)
  })

  // Posts and the low iron handrail stay directly over the existing barrier.
  const inset=1.05, count=Math.round((b-a-2*inset)/3.84)
  const station=i=>a+inset+i*(b-a-2*inset)/count
  for(let i=0;i<=count;i++){
    const v=station(i), col=pick(node,ASHLAR,'postTone',side,i)
    faces.cap(center-.084,center+.084,v-.092,v+.092,capY+.026,capY+.335,col,M.stone)
    faces.cap(center-.104,center+.104,v-.112,v+.112,capY+.332,capY+.382,0xa09a8b,M.stone,FX.wet)
    if(i<count)faces.cap(center-.019,center+.019,v+.082,station(i+1)-.082,capY+.243,capY+.285,IRON,M.iron,0,0,true)
    if(i%3!==1)continue
    // Rain runs out through a slot in the outer fascia, staining the mortar below.
    const lean=(unit(node,'dripLean',side,i)-.5)*.15
    const stain=exterior+side*.013
    const p0=v-.082, p1=v+.071
    const left=side<0?p0:p1, right=side<0?p1:p0
    faces.wall([stain,left],[stain,right],y-.376,y-.332+lean*.25,y-.104,y-.094,0x777568,M.stone,FX.wet,i*.13)
    faces.side(stain+side*.003,v-.049,v+.049,y-.128,y-.093,side,0x565750,M.iron)
  }
}

function pierWaterline(faces,survey,br,node,y){
  const {root,frame}=survey
  const u=fromQ(toQ(br.us)), sideways=frame.turn%2!==0
  // The certified piers use display-aligned boxes. Use their actual faces
  // and the local water stage, including where the channel leaves the bridge axis.
  for(const dv of [-24,-12,0,12,24]){
    const v=fromQ(toQ(br.axisV+dv))
    const hu=sideways?.6:2.8, hv=sideways?2.8:.6
    if(!faces.overlaps(u-hu-.015,u+hu+.015,v-hv-.015,v+hv+.015))continue
    const center=heightAt(root,u,v)
    if(center.bedY>=y-.65)continue
    faces.cap(u-hu-.012,u+hu+.012,v-hv-.012,v+hv+.012,y-.46,y-.314,0x807d71,M.stone)
    for(const sign of [-1,1]){
      for(let i=0;i<7;i++){
        const a=-2.8+i*.8, b=a+.8
        const off=sign*.605
        const coords=t=>sideways?[u+off,v+t]:[u+t,v+off]
        const [aa,bb]=sign===(sideways?-1:1)?[a,b]:[b,a]
        const p=coords(aa), q=coords(bb)
        const hp=heightAt(root,...p), hq=heightAt(root,...q)
        if(!hp.wet||!hq.wet||Math.max(hp.stageY,hq.stageY)>y-.76)continue
        const tint=pick(node,[0x676953,0x6d6c59,0x706d5d],'pierDamp',dv,sign,i)
        const lift=.09+.17*unit(node,'pierDampHeight',dv,sign,i)
        faces.wall(p,q,hp.stageY-.035,hq.stageY-.035,hp.stageY+lift,hq.stageY+lift*.79,tint,M.moss,FX.wet,i*.2)
      }
    }
  }
}

export function emitBridgeLife(survey,bounds,bridges){
  if(!bridges.length)return
  const {root,frame}=survey, faces=detailFaces(frame,bounds)
  lod(1,()=>{
    for(const br of bridges){
      if(!faces.overlaps(br.us-br.halfW-.3,br.us+br.halfW+.3,br.bridgeV0,br.bridgeV1))continue
      const address=br.id.split('/').slice(1).map(id=>id==='urban'?id:Number(id))
      const node=child(root,'bridgeLife',...address)
      const y=fromQ(toQ(br.deckY)+toQ(ROAD_LIFT))
      for(const side of [-1,1])parapet(faces,br,node,y,side)
      const width=br.halfW-.12
      for(const v of [br.bridgeV0+.34,br.bridgeV1-.34]){
        faces.top(br.us-width,br.us+width,v-.017,v+.017,y+.007,0x4a4944,M.asphalt,FX.wet)
      }
      pierWaterline(faces,survey,br,node,y)
    }
  })
}
