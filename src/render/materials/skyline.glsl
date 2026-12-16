// Metre-space facade details for the distant factory and residential district.
void skylineFacade(vec2 uv, float family, inout vec3 albedo, inout float emission){
  bool factory=family>1.5;
  vec2 pitch=factory?vec2(3.8,3.7):vec2(3.1,3.05);
  vec2 cell=floor(uv/pitch), f=fract(uv/pitch);
  float id=fract(sin(dot(cell,vec2(127.1,311.7))+family*37.7)*43758.5453);
  vec3 wall=factory?vec3(.64,.59,.51):mix(vec3(.71,.69,.63),vec3(.75,.72,.65),family);
  // Larger horizontal factory glazing; residential windows sit within plaster.
  vec2 lo=factory?vec2(.10,.23):vec2(.20,.23);
  vec2 hi=factory?vec2(.90,.76):vec2(.78,.78);
  float inside=step(lo.x,f.x)*step(f.x,hi.x)*step(lo.y,f.y)*step(f.y,hi.y);
  float frame=step(lo.x+.025,f.x)*step(f.x,hi.x-.025)*step(lo.y+.025,f.y)*step(f.y,hi.y-.025);
  float mullion=1.-step(.018,abs(f.x-.49));
  if(factory)mullion=max(mullion,1.-step(.014,abs(f.y-.5)));
  vec3 glass=mix(vec3(.21,.27,.27),vec3(.36,.40,.38),id);
  if(id>.90)glass=vec3(.52,.43,.31);
  vec3 opening=mix(vec3(.48,.48,.43),glass,frame*(1.-mullion));
  albedo=mix(wall,opening,inside);
  // Floor ledges and the occasional balcony band add period depth at a distance.
  if(!factory && family>.5 && f.y<.18 && f.y>.13)albedo*=.76;
  emission=frame*(1.-mullion)*smoothstep(.846,.944,id)*(.44+.48*fract(id*87.3));
}
