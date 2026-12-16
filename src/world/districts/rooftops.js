import {PI,local,seeded,rand,pick,box,panel,quad,rod,M,FX} from '../geometry.js'

// Added after house() has left its local frame. The +z facade of the background
// slabs faces the estate; its bays and storeys use the same pitch as house().
export function roofDetail(x,z,yaw,levels,slots,depth){
  const seed=(Math.imul(Math.round(x*100),73856093)^
    Math.imul(Math.round(z*100),19349663)^Math.imul(Math.round(yaw*1000),83492791))>>>0
  seeded(seed,()=>local(x,0,z,yaw,()=>{
    const h=levels*3.05, half=slots*3.6/2, front=depth/2
    const wash=pick([0xb0ae9e,0x899b89,0xa58b79,0xaca895])
    const trim=0x747c70
    // Three vertical stacks leave the other original windows unobstructed.
    for(const j of [2,Math.floor(slots/2),slots-3]){
      if(j<0||j>=slots)continue
      const bx=3.6*(j-(slots-1)/2), width=2.78
      const stackWash=rand()<.55?wash:pick([0xa7aa99,0x879989,0xb29a87])
      for(let floor=1;floor<levels;floor++){
        const y=floor*3.05, enclosed=rand()<.58
        const face=front+.91
        // The sill of the existing window is at y+0.79; the low balcony
        // wall stops below it, leaving the original window visible behind.
        box(bx,y+.08,front+.43,width,.16,1.02,0xaaa99b,M.stone)
        panel(bx,y+.43,face,width,.65,M.plaster,stackWash)
        for(const side of [-1,1]){
          const xx=bx+side*width/2
          // Side walls join the slab to the front panel.
          if(side>0)quad([xx,y+.12,front],[xx,y+.12,face],[xx,y+.76,face],[xx,y+.76,front],stackWash,M.plaster)
          else quad([xx,y+.12,face],[xx,y+.12,front],[xx,y+.76,front],[xx,y+.76,face],stackWash,M.plaster)
        }
        panel(bx,y+.79,face+.008,width,.06,M.iron,trim)
        if(enclosed){
          // Muted glazing, with a simple aluminium/painted steel frame.
          panel(bx,y+1.72,face,width,1.78,M.plain,0x81938c,FX.glass)
          for(const dx of [-.48,0,.48])panel(bx+dx*width,y+1.72,face+.012,.035,1.78,M.plain,trim)
          panel(bx,y+2.13,face+.014,width,.038,M.plain,trim)
        }else{
          for(const dx of [-.43,-.21,0,.21,.43])panel(bx+dx*width,y+1.12,face+.01,.025,.62,M.plain,trim)
          panel(bx,y+1.43,face+.012,width,.045,M.plain,trim)
        }
      }
    }
    // Rainwater downpipes lie between window bays, clear of the sills.
    for(const xx of [-half+1.78,half-1.78])
      rod([xx,.18,front+.15],[xx,h+.75,front+.15],.052,0x777d70,M.iron,5,.052,0,0,false)
    // Small condenser boxes sit in the gaps, never over the window panes.
    for(let floor=1;floor<levels;floor++)if(rand()<.55){
      const j=rand()<.5?3:slots-4, xx=3.6*(j-(slots-1)/2)+1.35, y=floor*3.05+.87
      box(xx,y,front+.3,.65,.43,.43,0xb5b8aa,M.paint)
      panel(xx-.09,y,front+.52,.34,.3,M.plain,0x626d67)
    }
    // Existing eaves already form a low parapet. Short raised end sections
    // and occasional aerials or a tank add a modest roof silhouette.
    if(rand()<.55){
      for(const side of [-1,1])box(side*(half-.8),h+1.03,front,.9,.25,.23,0x9a998b,M.stone)
    }
    const roof=h+1.52
    if(rand()<.48){
      const ax=rand(-half*.65,half*.65)
      rod([ax,roof,0],[ax,roof+2.2,0],.025,0x62665d,M.iron,4,.025,0,0,false)
      rod([ax-.7,roof+1.9,0],[ax+.7,roof+1.9,0],.018,0x62665d,M.iron,4,.018,0,0,false)
      for(const dx of [-.45,0,.45])rod([ax+dx,roof+1.9,-.3],[ax+dx,roof+1.9,.3],.014,0x62665d,M.iron,4,.014,0,0,false)
    }else if(rand()<.42){
      const tx=rand(-half*.6,half*.6)
      box(tx,roof+.36,0,1.35,.72,1.05,0x858b80,M.paint)
      box(tx,roof+.75,0,1.45,.08,1.15,0x777e73,M.stone)
    }
  }))
}
