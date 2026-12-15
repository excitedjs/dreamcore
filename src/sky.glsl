in vec2 vUV;
out vec4 frag;
void main(){
  vec3 v=normalize(worldPos(vUV,1.)-uEye);
  float up=max(v.y,.0);
  float az=atan(v.x,-v.z)/6.2831853, el=asin(clamp(up,0.,1.))*2./PI;
  float sd=max(0.,dot(v,uSun));
  float glow=pow(sd,7.),halo=pow(sd,100.);
  float drift=.00028*uTime;
  vec2 uv=vec2(az+.247+drift,1.-pow(el,.746));
  vec3 tex=texture(uCloudTex,uv).rgb;
  float density=1.-smoothstep(.027,.191,tex.b-tex.r);
  float clouds=sat(density*.926+(tex.r-.557)*1.28+.024);
  float greySky=texture(uGreyTex,vec2(az-.3+drift*2.7,1.-el)).r;
  float low=exp(-up*6.38);
  vec3 dayZenith=vec3(.031,.235,.445);
  vec3 zenith=mix(dayZenith,vec3(.036,.154,.33),uDusk);
  vec3 base=mix(zenith,mix(vec3(.7,.841,.903),vec3(1.08,.512,.312),uDusk),low);
  vec3 edges=vec3(1.18,1.222,1.18)*(.56+glow*.411);
  edges=mix(edges,vec3(1.12,.517,.341)*(.64+glow*.63),uDusk);
  vec3 sky=mix(base,edges,clouds*(.89+.105*tex.g));
  sky*=.27+.835*tex.g+.659*tex.r*tex.r;
  sky+=vec3(1.,.64,.35)*glow*(.089+.174*uDusk);
  sky+=vec3(1.,.6,.2)*halo*.623;
  float solar=smoothstep(-.018,.029,uSun.y);
  sky+=vec3(1.,.86,.62)*(.007/max(.0003,1.00021-sd))*smoothstep(.965,1.,sd)*solar;
  sky+=vec3(18.,15.,11.)*smoothstep(.99974,.99979,sd)*solar;
  vec3 night=mix(vec3(.0021,.006,.0175),vec3(.02,.037,.07),low);
  night+=vec3(.007,.012,.024)*clouds*(.46+low*.54);
  vec2 stars=vec2(az,el*.284)*1724.;
  float s=hash(floor(stars));
  float point=1.-smoothstep(.0,.51,length(fract(stars)-.5));
  night+=vec3(.42,.51,.61)*point*smoothstep(.996,1.,s)*(1.-clouds)*smoothstep(.12,.39,up);
  float daylight=uDay*(.58+.42*uDay);
  sky=mix(night,sky,daylight);
  // A small disc with a pixel-wide limb. Cloud and twilight attenuate the
  // moon before the overcast sky is composited, including its faint halo.
  float md=dot(v,uMoon),mr=.0098;
  vec3 right=normalize(cross(uMoon,vec3(0.,1.,0.)));
  vec3 top=normalize(cross(right,uMoon));
  vec2 q=vec2(dot(v,right),dot(v,top))/mr;
  float r=length(q);
  float limb=max(.001,.5*fwidth(r));
  float lunarVis=(1.-smoothstep(.02,.82,uDay))*(1.-smoothstep(.18,.91,uCloud))*(1.-.67*clouds);
  if(md>0. && lunarVis>.001){
    float rim=max(r-1.,0.);
    sky+=vec3(.61,.738,1.)*(.084*exp(-rim*1.42)+.017*exp(-rim*.18))*lunarVis;
    if(r<1.+limb){
      vec3 n=normalize(vec3(q,sqrt(max(0.,1.-r*r))));
      vec2 map=vec2(.5+atan(n.x,n.z)/(2.*PI),.5-asin(n.y)/PI);
      vec3 lunar=textureLod(uMoonTex,map,clamp(log2(236.*limb),0.,7.)).rgb;
      float shade=.47+.53*sat(dot(n,normalize(vec3(-.58,.42,.88))));
      float albedo=clamp((lunar.g-.59)*2.+.704,.24,1.28)*shade;
      vec3 moon=vec3(2.31,2.37,2.46)*albedo;
      sky=mix(sky,moon,lunarVis*(1.-smoothstep(1.-limb,1.+limb,r)));
    }
  }
  vec3 over=mix(vec3(.0069,.013,.024),vec3(.413,.518,.634),daylight)*(.26+greySky*1.23+low*.45);
  over+=vec3(.252,.173,.119)*glow*uDusk;
  sky=mix(sky,over,uCloud*.985);
  sky=mix(sky,horizon(v),.74*uMist);
  sky=mix(horizon(v),sky,smoothstep(-.06,.113,v.y));
  frag=vec4(encodeColor(sky),0.);
}
