import {quad,ground,M} from '../../geometry.js'

// Streets and forecourts have a single continuous top in the ground mesh.
// The building needs retaining faces only. Its nominal floor also travels
// with the collision halo when the building is owned by a distant tile.
export function retainingFoundation(w,d,proxy,depth=1.5,col=0x736f65){
  proxyBox(0,-depth/2,0,w,depth,d,col,M.stone,0,{top:false,bottom:false})
  if(!proxy)ground(0,0,0,w,d)
}

// Omit only surfaces buried inside masonry or resting on the ground.
export function proxyBox(x,y,z,w,h,d,col,mat,fx=0,{top=true,bottom=true,back=true}={}){
  const a=x-w/2,b=x+w/2,c=y-h/2,e=y+h/2,f=z-d/2,g=z+d/2
  quad([a,c,g],[b,c,g],[b,e,g],[a,e,g],col,mat,fx)
  if(back)quad([b,c,f],[a,c,f],[a,e,f],[b,e,f],col,mat,fx)
  quad([b,c,g],[b,c,f],[b,e,f],[b,e,g],col,mat,fx)
  quad([a,c,f],[a,c,g],[a,e,g],[a,e,f],col,mat,fx)
  if(top)quad([a,e,g],[b,e,g],[b,e,f],[a,e,f],col,mat,fx)
  if(bottom)quad([a,c,f],[b,c,f],[b,c,g],[a,c,g],col,mat,fx)
}
