// History is already resolved at unjittered pixel centres. Reproject the
// current depth through the two unjittered camera matrices, then clip in YCoCg
// and reject newly uncovered pixels before blending.
in vec2 vUV;
uniform sampler2D uImage,uPrevious,uDepth,uMain;
uniform mat4 uReproject;
uniform float uHistory,uHistoryDepth;
out vec4 frag;
vec3 yCoCg(vec3 a){return vec3(dot(a,vec3(.25,.5,.25)),.5*(a.r-a.b),.5*a.g-.25*(a.r+a.b));}
vec3 rgb(vec3 a){return vec3(a.x+a.y-a.z,a.x+a.z,a.x-a.y-a.z);}
vec3 current(vec2 uv){return yCoCg(textureLod(uImage,uv,0.).rgb);}
void main(){
  vec4 now=textureLod(uImage,vUV,0.);
  float d=textureLod(uDepth,vUV,0.).r;
  vec4 clip=uReproject*vec4(vec3(vUV,d)*2.-1.,1.);
  vec2 uv=clip.xy*(.5/max(.001,clip.w))+.5;
  if(clip.w<.001||min(uv.x,uv.y)<.001||max(uv.x,uv.y)>.999){
    frag=now;return;
  }
  vec4 previous=textureLod(uPrevious,uv,0.);
  float z=exp2(now.a/uHistoryDepth)-1.;
  float expected=log2(1.+z*clip.w)*uHistoryDepth;
  float dz=abs(previous.a-expected);
  float confidence=1.-smoothstep(.004,.017,dz);
  vec2 px=1./uSize;
  vec3 c=yCoCg(now.rgb);
  vec3 x=current(vUV-vec2(px.x,0.)),y=current(vUV+vec2(px.x,0.));
  vec3 a=current(vUV-vec2(0.,px.y)),b=current(vUV+vec2(0.,px.y));
  vec3 lo=min(c,min(min(x,y),min(a,b))),hi=max(c,max(max(x,y),max(a,b)));
  if(uQuality>1.5){
    x=current(vUV-px);y=current(vUV+px);
    a=current(vUV+vec2(px.x,-px.y));b=current(vUV-vec2(px.x,-px.y));
    lo=mix(lo,min(lo,min(min(x,y),min(a,b))),.45);
    hi=mix(hi,max(hi,max(max(x,y),max(a,b))),.45);
  }
  vec3 history=yCoCg(previous.rgb);
  vec3 radius=(hi-lo)*.55+vec3(.019,.009,.009);
  vec3 center=(hi+lo)*.5;
  vec3 delta=history-center;
  vec3 rel=abs(delta)/radius;
  float extent=max(1.,max(rel.x,max(rel.y,rel.z)));
  vec3 constrained=rgb(center+delta/extent);
  float pixels=length((vUV-uv)*uSize);
  float w=confidence*uHistory/(1.+.039*pixels);
  if(textureLod(uMain,vUV,0.).a>.009)w*=.61;
  frag=vec4(mix(now.rgb,constrained,w),now.a);
}
