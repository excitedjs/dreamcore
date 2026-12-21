uniform vec2 uHorizonNoiseOffset;

vec3 regionalGround(vec3 p,vec3 n,vec3 dx,vec3 dy,float sunlight){
  vec2 world=p.xz+uHorizonNoiseOffset;
  vec2 broadScale=vec2(.0019,.0028);
  float stands=textureGrad(uNoise,world*broadScale,dx.xz*broadScale,dy.xz*broadScale).r;
  float mottling=textureGrad(uNoise,world.yx*.0071+.31,dx.zx*.0071,dy.zx*.0071).r;
  float steep=length(n.xz)/max(.2,n.y);
  float upland=smoothstep(9.,38.,p.y);
  vec2 sunward=normalize(uLight.xz+vec2(.0001,0.));
  float aspect=dot(n.xz,sunward);
  vec3 meadow=mix(vec3(.134,.181,.082),vec3(.249,.265,.137),mottling);
  float direct=max(0.,dot(n,uLight));
  vec3 meadowLight=uFill*(.66+.34*n.y)+uKey*direct*sunlight*.96+vec3(.032,.022,.013)*uDay;
  vec3 lowland=meadow*meadowLight;
  if(upland<.001)return lowland;

  // Group the canopy into irregular stands. A shift toward the light gives
  // one-sided crown highlights and dark gaps without planting distant meshes.
  vec2 crownUV=world*.043+.67,crownDX=dx.xz*.043,crownDY=dy.xz*.043;
  float crowns=textureGrad(uNoise,crownUV,crownDX,crownDY).r;
  float sunSide=textureGrad(uNoise,crownUV+sunward*.053,crownDX,crownDY).r;
  float crownShade=smoothstep(-.19,.20,crowns-sunSide);
  float woodField=.49*stands+.33*mottling+.18*crowns-.12*aspect;
  float wooded=smoothstep(.406,.53,woodField)*(1.-smoothstep(.76,1.65,steep));
  vec3 forest=mix(vec3(.024,.049,.026),vec3(.134,.192,.090),crownShade);

  // Weathered beds run along an inclined plane. Warping the texture and
  // restricting its exposure to patches avoids continuous elevation lines.
  vec2 along=vec2(.0048,.0019),dip=vec2(.069,-.052);
  vec2 bedding=vec2(dot(world,along)+(mottling-.5)*.23,
                   (p.y+dot(world,dip)+(stands-.5)*23.)*.025);
  vec2 bx=vec2(dot(dx.xz,along),(dx.y+dot(dx.xz,dip))*.025);
  vec2 by=vec2(dot(dy.xz,along),(dy.y+dot(dy.xz,dip))*.025);
  float fractures=textureGrad(uNoise,bedding,bx,by).r;
  float outcrop=.73*steep+(fractures-.5)*.68+(mottling-.47)*.56+(stands-.5)*.42;
  float exposed=smoothstep(.49,.64,outcrop)*smoothstep(.32,.69,steep);
  float ledge=smoothstep(.48,.66,fractures);
  float scree=.67*ledge+.17*crowns+.16*mottling;
  vec3 stone=mix(vec3(.212,.157,.098),vec3(.438,.372,.259),scree);
  vec3 highMeadow=meadow*mix(.55,1.06,stands)*mix(.71,1.17,mottling);
  vec3 albedo=mix(mix(highMeadow,forest,wooded),stone,exposed);
  float flank=smoothstep(-.44,.38,aspect);
  vec3 fill=uFill*mix(.46,.72,n.y)*mix(1.,.68,wooded*(1.-exposed));
  vec3 sun=uKey*direct*sunlight*mix(.51,1.22,flank);
  vec3 mountain=albedo*(fill+sun)+vec3(.003,.005,.006)*(1.-uDay);
  return mix(lowland,mountain,upland);
}

vec3 regionalWater(vec3 toEye){
  float elevation=max(0.,toEye.y);
  float grazing=pow(1.-elevation,3.);
  vec3 bed=mix(vec3(.044,.063,.059),vec3(.041,.083,.096),uDay);
  vec3 reflected=horizon(vec3(-toEye.x,elevation,-toEye.z));
  vec3 color=bed*(.47+.53*uDay)+reflected*(.075+.55*grazing);
  float glint=pow(max(0.,dot(reflect(-toEye,vec3(0.,1.,0.)),uLight)),72.);
  return color+uKey*(glint*.088*(1.-.59*uRain));
}
