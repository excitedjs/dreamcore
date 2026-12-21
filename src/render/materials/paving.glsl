// Weathering in metre space runs across the bond. A separate local coordinate
// keeps chipped lips, mineral deposits and joint vegetation on individual blocks.
float pathNoise(vec2 p,vec2 dx,vec2 dy,float freq){
  return textureGrad(uNoise,p*freq,dx*freq,dy*freq).r;
}
void pathFinish(vec3 p,vec3 dx,vec3 dy,vec2 edge,float datum,float pixel,int fx,
                inout vec3 albedo,inout vec3 normal,inout float rough){
  vec2 st=p.xz;
  float stain=pathNoise(st,dx.xz,dy.xz,.074);
  float soil=pathNoise(st+stain*.041,dx.xz,dy.xz,.312);
  float grain=pathNoise(st,dx.xz,dy.xz,2.49);
  // Sub-millimetre mineral grains remain visible on a close inspection.
  // Fade them by projected pixel size before they can alias in motion.
  if(pixel<.0018){
    float nearWeight=1.-smoothstep(.00028,.0018,pixel);
    float grit=pathNoise(st,dx.xz,dy.xz,88.)-.5;
    float sand=pathNoise(st,dx.xz,dy.xz,317.)-.5;
    float pores=smoothstep(.16,.46,grit*.68+sand*.58);
    albedo*=1.+nearWeight*(.23*grit+.35*sand-.31*pores);
    normal=normalize(normal+vec3(grit,0.,sand)*(.28*nearWeight));
  }
  float sunken=smoothstep(.002,.033,datum-p.y);
  float clump=.32*stain+.45*soil+.23*grain;
  if(fx==23){
    float clay=smoothstep(.26,.76,clump);
    albedo=mix(vec3(.216,.156,.105),vec3(.52,.409,.268),clay)*(.56+albedo.g*1.13);
    rough=.89-.21*uWet;
    // Foot traffic kneads coarse grit into the clay. The interpolated wear
    // field is shared across faces. Break it up at the scale of patches,
    // gravel and sand before using it for both colour and surface relief.
    if(edge.x>.001){
      vec2 warp=vec2(stain,soil)-.5;
      float fines=pathNoise(st+.13*warp,dx.xz,dy.xz,.62);
      float sand=pathNoise(st,dx.xz,dy.xz,8.3);
      float wash=.53*(stain-.5)+.39*(soil-.5)+.37*(fines-.5)+.26*(grain-.5)+.23*(sand-.5);
      float pack=smoothstep(.04,.53,edge.x)*smoothstep(.13,.79,edge.x+wash);
      vec2 uv=(st+.064*warp)/2.8;
      vec3 stone=textureGrad(uMaps,vec3(uv,7.),dx.xz/2.8,dy.xz/2.8).rgb*uScale[7];
      vec4 surface=textureGrad(uNorm,vec3(uv,7.),dx.xz/2.8,dy.xz/2.8);
      vec3 grit=vec3(.445,.397,.333)*clamp(stone,.53,1.54);
      float pits=smoothstep(.62,.87,grain*.48+sand*.52);
      grit*=.913+.146*fines+.23*(sand-.5)-.32*pits;
      albedo=mix(albedo,grit,pack*.87);
      normal=normalize(mix(normal,vec3((surface.x-.5)*1.23,1.,(.5-surface.y)*1.23),pack*.72));
      rough=mix(rough,.68+.19*surface.z,pack);
    }
    return;
  }
  // The top ring and the skirt share positions, not a rounded shading normal.
  // A slightly eroded pale rim catches light above a much darker fracture.
  float joint=1.-max(abs(edge.x),abs(edge.y));
  float worn=joint+.076*(soil-.5)+.072*(grain-.5);
  float rim=(1.-smoothstep(.003,.089,worn))*(1.-smoothstep(.024,.097,pixel));
  vec2 tilt=sign(edge)*smoothstep(.87,1.,abs(edge));
  normal=normalize(normal+vec3(tilt.x,0.,tilt.y)*rim*.57);
  float scale=.743+.287*stain+.134*(grain-.5);
  albedo=albedo*scale+vec3(.068,.057,.039)*rim*(.31+soil);
  float moss=smoothstep(.54,.73,clump+.071*stain)*(1.-smoothstep(.03,.32,joint));
  float dirt=smoothstep(.48,.73,clump+sunken*.25+rim*.061);
  albedo*=1.-vec3(.232,.25,.285)*dirt;
  float silt=smoothstep(.54,.79,clump+.39*sunken+.095*rim);
  albedo=mix(albedo,vec3(.382,.288,.192)*(.57+.72*grain),silt*.65);
  albedo=mix(albedo,vec3(.237,.232,.124)*(.59+grain),moss*.66);
  rough=clamp(rough+.086*rim+.128*dirt,.45,.97);
}

// Local height around the waterline in metres. The chipped stone surface
// breaks up the contact line from several centimetres down to individual
// grains. World coordinates keep the pattern still while the rain recedes.
float pavingRelief(vec3 p,vec3 dx,vec3 dy,float relief,int fx){
  vec2 st=p.xz;
  float worn=pathNoise(st,dx.xz,dy.xz,.86)-.5;
  float grit=pathNoise(st+.034*worn,dx.xz,dy.xz,3.53)-.5;
  float pores=pathNoise(st,dx.xz,dy.xz,10.8)-.5;
  float height=.016*worn+.007*grit+.003*pores+.004*(relief-.5);
  // Silt in the narrow joints wicks moisture before free water collects.
  return fx==23?.004+height*.65:height;
}

// Fatigue cracking follows weak parts of the wearing course. Warp distances
// in metres before looking up the nearest two fracture cells. At a distance,
// integrate the width of the fissure over the pixel rather than thickening it.
vec2 crackCentre(vec2 cell){
  vec3 p=fract(cell.xyx*vec3(.11369,.13787,.09987));
  p+=dot(p,p.yzx+19.19);
  return .059+.882*fract((p.xx+p.yz)*p.zy);
}
float fractureLine(vec2 q,float pitch,float width,float px){
  vec2 cell=floor(q),uv=fract(q);
  float first=8.,second=8.;
  for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){
    vec2 off=vec2(i,j);
    vec2 v=off+crackCentre(cell+off)-uv;
    float d=dot(v,v);
    second=min(second,max(first,d));
    first=min(first,d);
  }
  float delta=(sqrt(second)-sqrt(first))*pitch*.5;
  float aa=max(.00085,px*.33);
  return (1.-smoothstep(max(0.,width-aa),width+aa,delta))*min(1.,1.58*width/aa);
}
float oxidisedAsphalt(vec2 st,vec2 dx,vec2 dy,float px,float fines,inout vec3 albedo){
  float dust=pathNoise(st,dx,dy,.062);
  float aggregate=pathNoise(st+8.,dx,dy,1.7);
  float flake=pathNoise(st.yx,dx.yx,dy.yx,6.8);
  float stain=pathNoise(st.yx,dx.yx,dy.yx,.51);
  // The pavement remains pale between storms. Runoff leaves dark silt
  // at the curb, breaking into specks, with bare aggregate in between.
  float sediment=smoothstep(.36,.61,fines+.54*(stain-.5)+.85*(aggregate-.5)+.43*(flake-.5));
  sediment*=smoothstep(.001,.145,fines);
  vec3 worn=albedo*vec3(.79,.773,.75)+vec3(.234,.221,.206);
#ifdef V3_GROUND_CONTACT
  // Old asphalt is visible through its dust. Isolated runs have been
  // resealed; use the same boundary for binder colour and fracture loss.
  float course=pathNoise(st+.19*vec2(stain,aggregate),dx,dy,.107);
  float repair=1.-smoothstep(.267,.344,course+.16*(stain-.5)+.09*(flake-.5));
  worn*=.87+.18*(dust-.5)-.21*repair;
#endif
  float grain=.07*(aggregate-.5)+.13*(flake-.5);
  albedo=worn*(.915+.156*dust)+grain;
  if(px<.072){
    vec2 wave=vec2(stain,1.-pathNoise(st,dx,dy,.39))-.5;
    vec2 chips=vec2(aggregate,flake)-.5;
    vec2 q=st+.112*wave+.032*chips;
    float tired=pathNoise(st+.194*wave,dx,dy,.097);
    float fatigue=smoothstep(.41,.68,.82*tired+.18*stain);
    float thickness=.002+.0047*aggregate+.0021*fatigue;
    float seam=fractureLine(q*vec2(1.43,1.97),.56,thickness,px);
    float splits=0.;
    if(fatigue>.046&&px<.032&&uQuality>.5){
      vec2 micro=q+chips*.013+wave*.057;
      splits=fractureLine(micro*vec2(5.77,6.62)+.244,.161,thickness*.57,px);
    }
    float network=max(seam*smoothstep(.31,.61,tired+.34*(aggregate-.42)),splits*fatigue);
#ifdef V3_GROUND_CONTACT
    network*=(1.-repair)*smoothstep(.34,.63,.62*tired+.26*stain+.12*aggregate);
#endif
    albedo*=1.-.51*network*(1.-smoothstep(.023,.072,px));
  }
  albedo=mix(albedo,vec3(.252,.214,.18)+grain+.12*stain,sediment*.91);
  return sediment;
}

#ifdef V3_GROUND_CONTACT
// Compacted grit and the edges of successive cement patches in the
// unclaimed strips between property lines, alleys and the public walk.
void yardFinish(vec2 st,vec2 dx,vec2 dy,inout vec3 color,inout float rough){
  float damp=pathNoise(st,dx,dy,.061);
  float dirt=pathNoise(st.yx,dx.yx,dy.yx,.224);
  float coarse=pathNoise(st,dx,dy,1.03);
  float grit=pathNoise(st,dx,dy,14.);
  float broken=.56*damp+.27*dirt+.17*coarse+.095*(grit-.5);
  float clay=smoothstep(.53,.65,broken);
  float wash=smoothstep(.41,.77,damp+.31*(coarse-.5));
  color*=1.-vec3(.11,.13,.18)*wash;
  color=mix(color,vec3(.414,.335,.255)*(.57+.56*coarse+.29*grit),clay*.82);
  rough=mix(rough,.91,clay);
}
#endif
