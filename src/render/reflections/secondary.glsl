// Evaluate the first hit facing the receiver. No recursive reflection: a
// reflected window shows its interior, and a lamp returns its own emission.
float reflectedShadow(vec3 p,vec3 n,float nl){
  float bias=.019+.053*(1.-nl);
  vec4 q=vec4(p+n*bias+uLight*.016,1.);
  vec3 sc=(uLightVP*q).xyz*.5+.5;
  if(any(greaterThan(abs(sc-.5),vec3(.499))))return 1.;
  if(uQuality>1.5&&length(p-uNearCenter)<16.){
    vec3 closeSC=(uNearVP*vec4(p+n*(.27*bias)+uLight*.006,1.)).xyz*.5+.5;
    return pcf(uNearShadow,closeSC.xy,closeSC.z,vec2(textureSize(uNearShadow,0)));
  }
  return pcf(uShadow,sc.xy,sc.z,vec2(textureSize(uShadow,0)));
}
vec3 shadeHit(RayHit hit,vec3 p,vec3 d){
  vec3 albedo=hit.color,N=hit.normal;
  int mat=hit.mat,fx=hit.fx;
  float emission=hit.param;
  if(mat>=0&&mat<18){
    // Use the ray cone for mip selection. Screen derivatives are undefined
    // across discontinuities such as the gaps in a canopy.
    float lod=clamp(log2(max(.0001,hit.level*float(textureSize(uMaps,0).x))),0.,9.);
    vec3 texel=textureLod(uMaps,vec3(hit.uv,float(mat)),lod).rgb*uScale[mat];
    if(mat>=16){
      float value=dot(texel,vec3(.63,.327,.043));
      texel=mix(vec3(1.),clamp(mix(vec3(value),texel,.115),.46,1.636),mat==16?.56:.397);
    }
    if(fx==19&&hit.param>0.){
      float lime=.866*(1.-smoothstep(hit.param-.045,hit.param+.045,p.y));
      albedo=mix(albedo,vec3(.784,.775,.696),lime)*(.592+.408*smoothstep(.062,.47,p.y));
      texel=mix(texel,vec3(1.),.236*lime);
    }
    if(mat==14&&fx==10&&min(albedo.r,min(albedo.g,albedo.b))>.72)
      texel=mix(vec3(1.),texel,.14);
    albedo*=texel;
    if(fx==2)albedo*=1.-.279*uWet;
  }
  if(fx==13)skylineFacade(hit.uv,hit.param,albedo,emission);
  vec3 base=sq(clamp(albedo,.009,1.));
  if(fx==1){
    float edge=pow(1.-sat(-dot(N,d)),5.);
    return windowInterior(base,.91,emission,edge);
  }
  vec4 ir=probe(p+N*.51);
  float ao=ir.x;
  vec3 indirect=uFill*max(.089,ao)*(.679+.319*N.y);
  indirect+=vec3(1.,.713,.438)*(.041+ir.y*1.37)*(.028+.828*uDay);
  float cloud=sunTransmission(p);
  if(uSun.y>.001&&ao>.001)indirect+=bouncedSun(p+N*.597,N)*uKey*mix(.166,1.,cloud)*(.41+.59*ao);
  vec3 lamps=vec3(0.);
  if(uPracticalCount>0&&fx!=3&&fx!=12&&hit.t<36.){
    vec2 covered;
    lamps=lampDirect(p,N,-d,fx==6?.305:.627,base,covered);
    ir.zw=max(ir.zw*.223,ir.zw-covered);
  }
  indirect+=(vec3(1.,.533,.216)*ir.z+vec3(.824,.968,.849)*ir.w)*(.019+1.102*uLamps);
  float nl=sat(dot(N,uLight));
  bool leaf=fx==4||fx==5||fx==15||fx==21;
  float vis=(leaf||nl>0.)?reflectedShadow(p,N,nl):0.;
  if(leaf){
    nl=fx==21?.174+.736*nl+.61*max(0.,dot(-N,uLight)):fx==4?.279+.674*nl:.593;
    vis=.109+.891*vis;
  }
  vec3 direct=uKey*(vis*cloud);
  vec3 color=base*(indirect+nl*direct)+lamps;
  if(leaf){
    color+=base*(.011+.157*uDay);
    color+=(base*vec3(1.4,1.17,.68)+vec3(.145,.086,.014))*sat(albedo.g*1.62)*pow(sat(dot(d,uLight)),5.)*direct*1.42;
    color*=.835+.23*max(N.y,0.);
  }
  if(fx==3)color+=base*emission*(.893*uLamps+.019);
  else if(fx==9)color+=base*(emission+.107)*(.23+.77*uDay);
  else if(fx==12)color+=base*emission*(.126+.671*uLamps);
  else if(fx==13)color+=vec3(.31,.202,.097)*emission*uLamps;
  return color;
}
