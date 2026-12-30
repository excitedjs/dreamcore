in vec2 vUV;
out vec4 frag;
uniform sampler2D uImage;
uniform float uStereo;
float luma(vec3 c){return dot(c,vec3(.299,.587,.114));}
vec3 sampleColor(vec2 uv){return texture(uImage,uv).rgb;}
vec3 aa(vec2 uv){
  vec2 pixel=1./uSize;
  vec3 center=sampleColor(uv);
  float nw=luma(sampleColor(uv+pixel*vec2(-1.,-1.)));
  float ne=luma(sampleColor(uv+pixel*vec2(1.,-1.)));
  float sw=luma(sampleColor(uv+pixel*vec2(-1.,1.)));
  float se=luma(sampleColor(uv+pixel*vec2(1.,1.)));
  float L=luma(center);
  float low=min(L,min(min(nw,ne),min(sw,se))),high=max(L,max(max(nw,ne),max(sw,se)));
  if(high-low<max(.056,high*.122)){
    float delta=L-(nw+ne+sw+se)*.25;
    return center+clamp(delta*.217,-.014,.014);
  }
  vec2 dir=vec2(-nw-ne+sw+se,nw+sw-ne-se);
  float reduce=max(.006,(nw+ne+sw+se)*.027);
  dir=clamp(dir/(min(abs(dir.x),abs(dir.y))+reduce),-6.,6.)*pixel;
  vec3 a=.5*(sampleColor(uv+dir*-.16667)+sampleColor(uv+dir*.16667));
  vec3 b=.5*a+.25*(sampleColor(uv+dir*.5)+sampleColor(uv-dir*.5));
  float ll=luma(b);
  vec3 aa=ll>high||ll<low?a:b;
  return mix(center,aa,uQuality>.5?.52:.913);
}
void main(){
  vec3 col=aa(vUV);
  if(uStereo<.5){
    float grain=hash(gl_FragCoord.xy+floor(uTime*17.));
    col+=(grain-.5)*.016;
  }
  frag=vec4(col,1.);
}
