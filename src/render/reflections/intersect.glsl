// Closest-hit traversal in world space. Node links are texel addresses in an
// unsigned texture, so neither the floating-point framebuffer nor screen edges
// restrict which geometry a reflection can see.
uniform highp usampler2D uRayTree;
uniform highp sampler2DArray uLeaf,uMaps;
uniform sampler2D uAtlas;
uniform vec3 uScale[18];
uniform int uNodeLimit;
struct RayHit{
  float t;
  vec3 normal;
  vec3 color;
  vec2 uv;
  float level;
  float param;
  int mat;
  int fx;
};
uvec4 recordAt(uint address){
  return texelFetch(uRayTree,ivec2(int(address&2047u),int(address>>11u)),0);
}
vec3 rayRGB(uint value){
  return vec3(uvec3(value,value>>8u,value>>16u)&uvec3(255u))*(1./255.);
}
float boxEntry(uint address,vec3 origin,vec3 invDir,out uvec2 links){
  uvec4 lo=recordAt(address),hi=recordAt(address+1u);
  links=uvec2(lo.w,hi.w);
  vec3 a=(uintBitsToFloat(lo.xyz)-origin)*invDir;
  vec3 b=(uintBitsToFloat(hi.xyz)-origin)*invDir;
  vec3 front=min(a,b),back=max(a,b);
  float enter=max(0.,max(front.x,max(front.y,front.z)));
  float leave=min(back.x,min(back.y,back.z));
  return leave>=enter?enter:1.e6;
}
void roundEnd(vec3 rel,vec3 d,float radius,inout float dist,inout vec3 normal){
  float b=dot(rel,d);
  vec3 nearest=rel-d*b;
  float disc=radius*radius-dot(nearest,nearest);
  if(disc<0.)return;
  float t=-b-sqrt(disc);
  if(t>.002&&t<dist){
    normal=rel+t*d;
    dist=t;
  }
}
// A conical section with two rounded ends follows the generator's radii.
// Project onto the plane perpendicular to the segment to solve the quadratic.
bool woodIntersection(vec3 rel,vec3 d,vec3 axis,vec2 radii,inout float best,out vec3 normal){
  float invLenSq=1./max(1.e-10,dot(axis,axis));
  float s=dot(rel,axis)*invLenSq,ds=dot(d,axis)*invLenSq;
  vec3 p=rel-axis*s,v=d-axis*ds;
  float taper=radii.y-radii.x;
  float r=radii.x+s*taper,dr=taper*ds;
  float a=dot(v,v)-dr*dr,b=dot(p,v)-r*dr,c=dot(p,p)-r*r;
  float disc=b*b-a*c,dist=best;
  normal=vec3(0.,1.,0.);
  if(disc>=0.&&abs(a)>1.e-9){
    float t=(-b-sqrt(disc))/a;
    float u=s+t*ds;
    if(u>=0.&&u<=1.&&t>.002&&t<dist){
      normal=p+t*v-axis*((r+t*dr)*taper*invLenSq);
      dist=t;
    }
  }
  roundEnd(rel,d,radii.x,dist,normal);
  roundEnd(rel-axis,d,radii.y,dist,normal);
  if(dist>=best)return false;
  normal=normalize(normal);
  best=dist;
  return true;
}
void testPrimitive(uint address,vec3 origin,vec3 d,float eyeRange,float cone,inout RayHit hit){
  uvec4 a=recordAt(address),b=recordAt(address+1u),c=recordAt(address+2u);
  vec3 start=uintBitsToFloat(a.xyz);
  vec3 rel=origin-start;
  vec3 e=uintBitsToFloat(b.xyz),f=uintBitsToFloat(c.xyz);
  uint shape=a.w>>24u;
  int mat=int(b.w&255u)-3,fx=int((b.w>>8u)&255u);
  float param=unpackHalf2x16(b.w).y;
  uvec4 info=recordAt(address+3u);
  if(mat==-3&&uQuality>1.5){
    // Intersect the wind-deformed triangle. The BVH already encloses the
    // swept leaf, so neither the topology nor the texture needs rebuilding.
    vec2 root=windOffset(start,canopyPower(param,unpackHalf2x16(c.w).y),uTime,uRain);
    vec2 tipB=windOffset(start+e,canopyPower(param,unpackHalf2x16(info.x).y),uTime,uRain);
    vec2 tipC=windOffset(start+f,canopyPower(param,unpackHalf2x16(info.y).y),uTime,uRain);
    rel.xz-=root;
    e.xz+=tipB-root;
    f.xz+=tipC-root;
  }
  float t=hit.t;
  vec3 n;
  vec2 bc=vec2(0.);
  if(shape==2u){
    if(!woodIntersection(rel,d,e,f.xy,t,n))return;
  }else{
    // Moller-Trumbore for triangles. The affine quad variant extends the
    // same parameterisation across the second half of the parallelogram.
    vec3 h=cross(d,f);
    float determinant=dot(e,h);
    if(abs(determinant)<1.e-9)return;
    float invDet=1./determinant;
    bc.x=dot(rel,h)*invDet;
    if(bc.x<-.00002||bc.x>1.00002)return;
    vec3 q=cross(rel,e);
    bc.y=dot(d,q)*invDet;
    if(bc.y<-.00002||bc.y>1.00002||(shape==0u&&bc.x+bc.y>1.00002))return;
    t=dot(f,q)*invDet;
    if(t<=.002||t>=hit.t)return;
    n=normalize(cross(e,f));
  }
  if(dot(n,d)>0.)n=-n;
  vec2 uv;
  if(shape==2u){
    vec3 p=origin+d*t;
    uv=vec2(abs(n.x)>abs(n.z)?p.z:p.x,-p.y)*vec2(.79,.61);
  }else{
    vec2 uvA,uvB,uvC;
    if(mat==-2){
      uvA=unpackUnorm2x16(c.w);
      uvB=unpackUnorm2x16(info.x);
      uvC=unpackUnorm2x16(info.y);
    }else{
      uvA=unpackHalf2x16(c.w);
      uvB=unpackHalf2x16(info.x);
      uvC=unpackHalf2x16(info.y);
    }
    uv=uvA+bc.x*(uvB-uvA)+bc.y*(uvC-uvA);
  }
  vec3 albedo=rayRGB(a.w);
  float footprint=max(.00001,(eyeRange+t)*cone*uintBitsToFloat(info.w));
  if(mat==-3){
    // Reject transparent fragments before accepting a nearest hit. Gaps
    // between leaves show the wall, sky, or further leaves behind the branch.
    float lod=clamp(log2(footprint*float(textureSize(uLeaf,0).x)),0.,4.8);
    vec4 texel=textureLod(uLeaf,vec3(uv,param),lod);
    if(texel.a<.413)return;
    albedo*=texel.rgb/max(texel.a,.01);
    n=normalize(rayRGB(info.z)*2.-1.);
  }else if(mat==-2){
    float lod=clamp(log2(footprint*float(textureSize(uAtlas,0).x)),0.,3.);
    vec4 texel=textureLod(uAtlas,uv,lod);
    if(texel.a<.413)return;
    albedo*=texel.rgb;
  }
  hit.t=t;hit.normal=n;hit.color=albedo;hit.uv=uv;
  hit.level=footprint;hit.mat=mat;hit.fx=fx;hit.param=param;
}
// The CPU bounds the tree to 27 levels and four records per leaf. Descend
// front to back, retaining the entry distance of each unvisited sibling.
// The visit budget bounds a pixel's cost in an unusually dense thicket.
bool traceGeometry(vec3 origin,vec3 d,float eyeRange,float cone,out RayHit hit,out bool complete){
  hit=RayHit(190.,vec3(0.,1.,0.),vec3(0.),vec2(0.),0.,0.,-1,-1);
  complete=true;
  vec3 invDir=mix(vec3(-1.),vec3(1.),greaterThanEqual(d,vec3(0.)))/max(abs(d),vec3(1.e-8));
  uvec2 links;
  if(boxEntry(0u,origin,invDir,links)>=hit.t)return false;
  uvec3 pending[28];
  int depth=0;
  for(int visit=0;visit<192;visit++){
    // A queued node can still hide a closer occluder. Only publish a
    // closest hit once all siblings with cheaper entry distances are done.
    if(visit>=uNodeLimit){complete=false;return false;}
    if((links.y&0x80000000u)!=0u){
      int amount=int(links.y&255u);
      for(int i=0;i<4;i++){
        if(i>=amount)break;
        testPrimitive(links.x+uint(i)*4u,origin,d,eyeRange,cone,hit);
      }
    }else{
      uvec2 left,right;
      float a=boxEntry(links.x,origin,invDir,left);
      float b=boxEntry(links.y,origin,invDir,right);
      if(min(a,b)<hit.t){
        if(max(a,b)<hit.t&&depth<28){
          pending[depth]=uvec3(a<=b?right:left,floatBitsToUint(max(a,b)));
          depth++;
        }
        links=a<=b?left:right;
        continue;
      }
    }
    bool resume=false;
    for(int j=0;j<28;j++){
      if(depth==0)break;
      depth--;
      uvec3 item=pending[depth];
      if(uintBitsToFloat(item.z)<hit.t){
        links=item.xy;resume=true;break;
      }
    }
    if(!resume)break;
  }
  return hit.fx>=0;
}
