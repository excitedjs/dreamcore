in vec2 vUV;
uniform sampler2D uMain,uDepth;
uniform vec3 uSunScreen;
out vec4 frag;
void main(){
  vec2 v=vUV,d=vec2(3.1)/uSize;
  vec3 lit=vec3(0.);
  for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++){
    vec3 c=decodeColor(texture(uMain,v+vec2(x,y)*d).rgb);
    float luma=dot(c,vec3(.25,.611,.139));
    lit+=min(vec3(8.),c)*smoothstep(.58,1.67,luma);
  }
  float shaft=0.;
  if(uSunScreen.z>0.&&uCloud<.99&&uSun.y>0.){
    vec2 stepDir=(uSunScreen.xy-v)*.0395;
    vec2 pos=v+stepDir*hash(gl_FragCoord.xy);
    for(int i=0;i<22;i++){
      if(min(pos.x,pos.y)>.0&&max(pos.x,pos.y)<1.)
        shaft+=step(.999995,texture(uDepth,pos).r);
      pos+=stepDir;
    }
    shaft*=.04545;
    shaft*=exp(-length((uSunScreen.xy-v)*vec2(1.6,1.))*3.1)*uDay*(1.-uCloud)*smoothstep(.0,.071,uSun.y);
  }
  frag=vec4(encodeColor(lit/9.),shaft);
}
