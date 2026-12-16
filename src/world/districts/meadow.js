import {TAU,rand,pick,vary,seeded,lod,box,flat,triangle,M,FX} from '../geometry.js'
import {tree,bush} from '../props.js'

// Fine understory comes in clusters, with smaller and drier stalks at the
// perimeter. The triangles carry root-to-tip UVs for light and wind response.
const uv=[0,1,1,1,.5,0]
function grass(x,y,z,h,dry){
  const c=dry?pick([0x998950,0xaba36b,0x968052]):pick([0x5b7335,0x778444,0x687635,0x7a8e46,0x8b9954,0x6d7b45])
  const count=rand(5,10)|0
  for(let j=0;j<count;j++){
    const a=rand(0,TAU),dx=Math.sin(a),dz=Math.cos(a)
    const offset=rand(.005,.093),width=rand(.005,.015)
    const length=h*rand(.52,1.15)
    const lean=length*rand(.078,.653)
    const xx=x+offset*dx,zz=z+offset*dz
    triangle([xx-dz*width,y,zz+dx*width],[xx+dz*width,y,zz-dx*width],
             [xx+dx*lean,y+length,zz+dz*lean],vary(c),M.plain,FX.blade,0,uv)
  }
}
function edging(x,z,w,d,top){
  for(let along of [true,false]){
    const len=along?d:w
    const n=Math.ceil(len/1.16)
    for(let side of [-1,1])for(let k=0;k<n;k++){
      const center=(k+.5)*len/n-len*.5
      const X=along?x+side*w*.5:x+center,Z=along?z+center:z+side*d*.5
      const high=top+rand(.035,.057)
      box(X,high*.5,Z,along?.093:len/n-.015,high,along?len/n-.015:.096,vary(0x857c69),M.stone)
    }
  }
}
function plantBed(x,z,w,d,top,clumps,height=.22){
  lod(2,()=>{
    for(let i=0;i<clumps;i++){
      let u=rand(-.5,.5),v=rand(-.5,.5)
      if(i%5===0)u=(u<0?-1:1)*.496
      const X=x+(w-.21)*u, Z=z+(d-.20)*v
      const growth=.62+.23*Math.sin(X*4.16+Z)+.19*Math.sin(Z*4.048-X*2.894)
      const size=height*(.41+growth)*rand(.55,1.12)
      const dry=rand()<.145||growth<.292
      for(let n=0;n<2;n++)grass(X+rand(-.076,.076),top-.008,Z+rand(-.075,.075),size,dry)
    }
  })
}
export function meadow(){
  seeded(224862,()=>{
    for(const [x,z,w,d] of [[-8.531,12.452,3.329,11.414],[-8.522,32.832,3.418,12.962],[9.279,33.272,5.448,12.62]]){
      edging(x,z,w,d,.075)
      plantBed(x,z,w,d,.075,Math.round(w*d*7.61))
      for(let i=0;i<4;i++)bush(x+rand(-.26,.26)*w,.068,z+rand(-.4,.4)*d,rand(.59,.93))
    }
    // Street plane trees frame the approach to the tower on the avenue.
    for(const [x,z,h,w] of [[-6.79,-9.63,10.4,1.09],[-6.81,-23.36,8.81,1.22],[-6.97,-44.24,11.75,1.1],
        [-7.02,-62.67,10.3,1.1],[6.78,-9.87,9.6,.97],[6.76,-30.29,8.8,.87],[6.67,-52.29,11.3,1.2]]){
      flat(x,.071,z,1.57,1.93,0x978767,M.soil)
      edging(x,z,1.57,1.93,.071)
      plantBed(x,z,1.57,1.93,.071,38,.207)
      tree(x,z,h,w)
    }
    for(const [x,z,w,d] of [[13.39,-18.685,9.45,16],[12.172,-60.912,8.559,11.351],
      [-39.7,13.85,20.23,12.214],[42,7.687,25,4.178],[45,39.076,29,4.707]]){
      plantBed(x,z,w,d,.02,94,.231)
    }
    // Beyond the gate and above the dressing rooms, taller trees overlap
    // the rectangular outlines of the background blocks.
    for(const [x,z,h] of [[-24,82,12.3],[-12,81.4,9.6],[4,81.4,13.7],[16,80.8,12.23],[24,82.3,9.43],
      [81.6,-45,14.4],[82,-39,12.7],[81.2,-26,13.55],[82,-58,11.5]]){
      tree(x,z,h,1.08,true)
    }
  })
}
