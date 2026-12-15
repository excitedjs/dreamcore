// UV derivatives are taken on the original unwrapped face. Sampling after a
// random offset or a relief intersection must not change the mip level.
uniform sampler2DArray uMaps,uNorm;
uniform sampler2D uPaving,uRoof,uGlass;
uniform vec4 uPaneA,uPaneB,uWindowClip;
uniform vec2 uPaneBlend;
uniform float uMirror;
uniform mat4 uRoofVP;
uniform vec3 uScale[18];
float pow5(float x){float y=x*x;return x*y*y;}
vec3 unitVector(vec3 a){return a*inversesqrt(max(1.e-26,dot(a,a)));}
mat3 basis(vec3 face,vec3 x,vec3 y,vec2 ds,vec2 dt){
  float s=sign(ds.x*dt.y-ds.y*dt.x);
  vec3 t=unitVector(x*dt.y-y*ds.y)*s;
  vec3 b=unitVector(y*ds.x-x*dt.x)*s;
  return mat3(t,b,face);
}
float field(vec2 p){return textureLod(uNoise,p,0.).r;}
vec2 tileShift(float k){return fract(k*vec2(.35721,.76109)+vec2(.358,.216));}
float altitude(vec2 coord,vec2 shift,float m,float weight,float level){
  float a=textureLod(uNorm,vec3(coord,m),level).a;
  if(weight>.001)a=mix(a,textureLod(uNorm,vec3(coord+shift,m),level).a,weight);
  return a;
}
// Ray / height-field intersection in tangent space. Compensation for the
// mean elevation leaves details aligned with the edges of the actual mesh.
vec2 relief(vec2 start,vec2 shift,float m,float weight,vec3 v,float amount,float level){
  float layers=uQuality>2.5?mix(28.,13.,v.z):mix(12.,6.,v.z)+3.*(uQuality-1.);
  vec2 ray=-v.xy*(amount/max(.23,v.z));
  float stepSize=1./layers;
  vec2 from=start-ray*.492;
  float before=1.,t=0.,delta=1.;
  for(int k=0;k<32;k++){
    delta=1.-t-altitude(from+ray*t,shift,m,weight,level);
    if(delta<=0.||t>=1.)break;
    before=delta;
    t+=stepSize;
  }
  float hit=t+stepSize*delta/max(1.e-5,before-delta);
  return from+ray*clamp(hit,0.,1.);
}
vec4 materialSample(int mat,vec2 uv,vec2 du,vec2 dv,vec3 p,vec3 vt,float dist,bool mirror,inout vec3 albedo){
  float m=float(mat);
  bool scatter=mat==0||mat==3||mat==4||mat==7||mat==8||mat==15;
  vec2 offset=vec2(0.);
  float blend=0.;
  if(scatter&&!mirror&&(uQuality>.5||dist<23.)){
    vec2 fieldUV=uv*vec2(.093,.079)+vec2(.217,.627);
    float variant=field(fieldUV)*3.27+field(fieldUV*.382)*2.46;
    vec2 a=tileShift(floor(variant));
    offset=tileShift(floor(variant)+1.)-a;
    uv+=a;
    blend=smoothstep(.132,.868,fract(variant));
  }
  float texDeriv=max(dot(du,du),dot(dv,dv));
  if(!mirror&&uQuality>.5&&dist<9.5&&mat!=10&&mat!=11&&mat!=13&&mat!=14){
    float height=mat>=16?.00185:mat==0?.0046:mat==1?.0038:mat==2?.005:mat==3?.0022:mat==5?.0047:mat==6?.0093:mat==9?.0086:mat==12?.0016:.0046;
    height*=smoothstep(.051,.253,vt.z)*(1.-smoothstep(4.4,9.5,dist));
    float res=float(textureSize(uNorm,0).x);
    float lod=clamp(.5*log2(texDeriv*res*res)-.7,.0,3.);
    uv=relief(uv,offset,m,blend,vt,height,lod);
  }
  vec3 sampleCoord=vec3(uv,m);
  vec3 color=textureGrad(uMaps,sampleCoord,du,dv).rgb;
  if(blend>.001){
    vec3 other=textureGrad(uMaps,vec3(uv+offset,m),du,dv).rgb;
    color=mix(color,other,blend);
  }
  vec3 corrected=color*uScale[mat];
  if(mat>=16){
    // The dark varnish map has little blue energy. Keep its grain without
    // amplifying quantisation or tinting freshly worn edges turquoise.
    float wood=dot(corrected,vec3(.63,.327,.043));
    corrected=mix(vec3(1.),clamp(mix(vec3(wood),corrected,.115),.46,1.636),mat==16?.56:.397);
  }
  albedo*=corrected;
  vec4 data=vec4(.5,.5,.78,.5);
  if(!mirror&&dist<72.){
    data=textureGrad(uNorm,sampleCoord,du,dv);
    if(blend>.001)data=mix(data,textureGrad(uNorm,vec3(uv+offset,m),du,dv),blend);
    float strength=mat>=16?.438:mat==9?1.06:mat==0?.87:mat==3?.43:mat==6?.94:.757;
    data.xy=(data.xy*2.-1.)*strength;
    data.z=clamp(data.z,.217,.965);
    if(mat>=16)data.z=clamp(data.z*.89,.28,.79);
    if(mat==10||mat==12)data.z=clamp(data.z*.77,.26,.81);
    // Independent high-frequency grain, sampled in the original tangent space.
    if(dist<14.&&uQuality>.5&&mat!=14&&mat!=11&&mat!=13){
      float freq=mat==0?8.76:mat==6?3.67:5.38;
      vec4 detail=textureGrad(uNorm,vec3(uv*freq,mat==9?9.:0.),du*freq,dv*freq);
      float k=1.-smoothstep(7.8,14.,dist);
      data.xy+=(detail.xy-.5)*k*(mat==0?.566:mat==10||mat==12?.136:.257);
      data.z=clamp(data.z+(detail.z-.58)*.121*k,.218,.957);
      albedo*=1.+k*(detail.a-.52)*(mat==0?.172:.093);
    }
    data.xy*=1.-smoothstep(58.,72.,dist);
  }else data.xy=vec2(0.);
  return data;
}
// Continuous world-space bark over the Y-junctions. Project from three
// axes to keep the grain unbroken as a limb turns through horizontal.
vec4 barkSample(vec3 p,vec3 dx,vec3 dy,vec3 face,float dist,float lime,inout vec3 albedo,inout vec3 normal){
  vec3 w=face*face;w=w*w*w;w/=max(.0001,dot(w,vec3(1.)));
  vec3 freq=vec3(.797,-.597,.84);
  vec3 xyz=p*freq,gx=dx*freq,gy=dy*freq;
  vec3 u=textureGrad(uMaps,vec3(xyz.zy,9.),gx.zy,gy.zy).rgb;
  vec3 v=textureGrad(uMaps,vec3(xyz.xz,9.),gx.xz,gy.xz).rgb;
  vec3 z=textureGrad(uMaps,vec3(xyz.xy,9.),gx.xy,gy.xy).rgb;
  vec3 value=(u*w.x+v*w.y+z*w.z)*uScale[9];
  float grooves=.5;
  if(uMirror<.5&&dist<44.){
    vec4 a=textureGrad(uNorm,vec3(xyz.zy,9.),gx.zy,gy.zy);
    vec4 b=textureGrad(uNorm,vec3(xyz.xz,9.),gx.xz,gy.xz);
    vec4 c=textureGrad(uNorm,vec3(xyz.xy,9.),gx.xy,gy.xy);
    vec3 tilt=vec3(0.,a.y-.5,a.x-.5)*w.x+vec3(b.x-.5,0.,.5-b.y)*w.y+vec3(c.x-.5,c.y-.5,0.)*w.z;
    normal=normalize(face+1.56*(tilt-face*dot(tilt,face))*(1.-smoothstep(23.,44.,dist)));
    grooves=dot(vec3(a.w,b.w,c.w),w);
  }
  float stain=field(p.xy*vec2(.243,.076)+p.z*.25);
  float chip=field(p.zy*.727+p.x*.615);
  float dry=smoothstep(.263,.572,grooves+chip*.232+stain*.165);
  float border=lime+.029*(chip-.5)+.086*(stain-.5)+.014*sin(9.*p.x+3.*p.z);
  float coat=(1.-smoothstep(border-.016,border+.017,p.y))*(.348+.632*dry);
  albedo=mix(albedo,vec3(.784,.775,.696),coat)*mix(vec3(1.),value,1.014-.236*coat);
  albedo*=vec3(.903+.19*stain,.906+.214*stain,.898+.168*stain);
  albedo*=.592+.408*smoothstep(.062,.33+.25*chip,p.y);
  return vec4(0.,0.,.832-.209*stain*uWet,grooves);
}
float mainRoad(vec3 p,vec3 dx,vec3 dy,inout vec3 albedo,inout vec4 ns){
  vec2 st=p.xz;
  float side=abs(st.x);
  float reach=(1.-smoothstep(3.91,4.09,side))*smoothstep(-74.,-71.88,st.y)*(1.-smoothstep(44.64,47.23,st.y));
  if(reach<=0.)return 0.;
  vec2 size=vec2(124.*416./4096.,124.);
  vec2 warp=vec2(field(st*.341),field(st.yx*.316))-.5;
  vec2 survey=(st+warp*.026+vec2(0.,75.))/size+vec2(.5,0.);
  vec3 mask=textureGrad(uPaving,survey,dx.xz/size,dy.xz/size).rgb;
  float chip=field(st*.67)-.5;
  float seal=smoothstep(.057,.813,mask.r+chip*.114)*reach;
  float fissure=smoothstep(.0,.787,mask.g)*reach;
  float gutter=smoothstep(2.45,4.197,side+.571*warp.x+.27*chip)*reach;
  float track=mask.b*reach;
  float grit=field(st*.066)*.772+.228*field(st*.016);
  albedo*=mix(vec3(1.),vec3(.969,.989,1.017)*(.981+.274*(grit-.5)),reach);
  if(seal>.001){
    vec3 tar=textureGrad(uMaps,vec3(st/2.77,1.),dx.xz/2.77,dy.xz/2.77).rgb*uScale[1];
    vec4 tarNormal=textureGrad(uNorm,vec3(st/2.77,1.),dx.xz/2.77,dy.xz/2.77);
    albedo=mix(albedo,vec3(.318,.326,.327)*tar,seal*.843);
    ns=mix(ns,vec4(tarNormal.xy*2.-1.,tarNormal.zw),seal*.72);
  }
  albedo*=1.-vec3(.238,.226,.253)*gutter-vec3(.105,.102,.093)*track-.615*fissure;
  ns.z=max(.204,ns.z-track*.125);
  return .087*seal+.131*fissure+.072*gutter+.025*track;
}
// A short rounded arc along exposed edges of coping, frames, enamels and rails.
float edgeNormal(vec4 edge,vec2 de,vec2 df,vec3 dx,vec3 dy,vec3 face,float pixel,int mat,inout vec3 N){
  float width=min(edge.z,edge.w);
  float radius=clamp(width*.16,.0017,mat==10||mat==12?.0081:.019);
  float weight=1.-smoothstep(radius*.98,radius*4.6,pixel);
  vec2 remaining=edge.zw-abs(edge.xy);
  if(width<1.e-5||weight<.001||min(remaining.x,remaining.y)>radius)return 0.;
  vec2 f=1.-smoothstep(vec2(0.),vec2(radius),remaining);
  vec2 normal=sign(edge.xy)*f*weight;
  mat3 localFrame=basis(face,dx,dy,de,df);
  N=normalize(N+(localFrame[0]*normal.x+localFrame[1]*normal.y)*.858);
  return max(f.x,f.y)*weight;
}
// Correlated Smith visibility and Trowbridge-Reitz normal distribution.
// A finite light source keeps grazing reflections stable at small roughness.
vec3 directSpecular(vec3 N,vec3 V,float nv,float nl,float rough,vec3 reflectance){
  vec3 halfV=unitVector(V+uLight);
  float nh=sat(dot(N,halfV)),vh=sat(dot(V,halfV));
  float a=max(.041,rough*rough);
  float a2=a*a+.00071;
  float d=(nh*a2-nh)*nh+1.;
  float D=a2/max(1.e-6,d*d);
  float gv=nl*sqrt(nv*nv*(1.-a2)+a2);
  float gl=nv*sqrt(nl*nl*(1.-a2)+a2);
  float vis=.5/max(.002,gv+gl);
  vec3 F=reflectance+(1.-reflectance)*pow5(1.-vh);
  return min(vec3(5.7),F*vis*D*nl);
}
// The roof depth field acts as a height field for the skylight reflected by
// windows. March the reflected direction until it meets a roof or a canopy.
float visibleSky(vec3 p,vec3 R){
  float sky=smoothstep(-.14,.456,R.y);
  if(sky<=.002||uQuality<.5)return sky;
  vec3 coord=(uRoofVP*vec4(p,1.)).xyz*.5+.5;
  vec3 stepDir=(uRoofVP*vec4(R,0.)).xyz*.5;
  for(int i=0;i<6;i++){
    float t=1.22+float(i*i)*1.22;
    vec3 q=coord+stepDir*t;
    float blocked=q.z-textureLod(uRoof,q.xy,0.).r;
    if(min(q.x,q.y)>.0&&max(q.x,q.y)<1.)sky*=1.-smoothstep(.003,.029,blocked)*.772;
  }
  return sky;
}
vec3 glazing(vec3 p,vec3 face,vec3 V,float nv,float fres,vec3 room,float recess,float emission,float shade){
  vec3 R=reflect(-V,face);
  float sky=visibleSky(p+face*.31,R);
  vec4 cloud=cloudsAt(cloudDirection(p,R));
  vec3 reflection=mix(vec3(.034,.063,.066),vec3(.167,.366,.575)+cloud.r*vec3(.574,.454,.336),sky);
  reflection=mix(reflection,vec3(.42,.311,.217),sky*uDusk*.71);
  reflection*=(.017+.899*uDay)*(.53+.47*shade);
  float on=smoothstep(.121,.985,uLamps*1.23+emission*.426-.274);
  float gloss=.204+.766*fres;
  if(uMirror<.5&&uPaneBlend.x>.0){
    vec2 alignment=vec2(dot(face,uPaneA.xyz),dot(face,uPaneB.xyz));
    vec2 planeDistance=abs(vec2(dot(vec4(p,1.),uPaneA),dot(vec4(p,1.),uPaneB)));
    vec2 match=smoothstep(vec2(.978),vec2(.999),alignment)*(1.-smoothstep(vec2(.076),vec2(.219),planeDistance))*uPaneBlend;
    float influence=max(match.x,match.y)*(1.-smoothstep(22.,32.,length(p-uEye)));
    if(influence>.001){
      vec2 uv=gl_FragCoord.xy/uSize;
      vec2 warp=vec2(field(p.xy*.171+p.z*.041),field(p.yz*.192+p.x*.063))-.5;
      uv+=warp*.0023;
      uv.y=.5*(clamp(uv.y,.001,.999)+(match.x>match.y?0.:1.));
      vec3 scene=decodeColor(textureLod(uGlass,uv,0.).rgb);
      reflection=mix(reflection,scene*vec3(.895,.982,1.),influence*.935);
      gloss=mix(gloss,.131+.72*fres,influence);
    }
  }
  vec2 st=vec2(dot(p,cross(vec3(0.,1.,0.),face)),p.y);
  float grime=field(st*vec2(.519,.091));
  float beads=field(st*vec2(1.87,.973)+vec2(.0,uTime*.047));
  float rain=uRain*smoothstep(.661,.936,beads);
  vec3 behind=room*(uFill*.706+vec3(.101,.122,.141)*uDay);
  behind+=(room*.813+vec3(.231,.158,.083))*vec3(1.39,.889,.429)*on*emission;
  vec3 glass=reflection*gloss*(.87+.21*grime+.55*rain);
  glass+=pow(sat(dot(R,uLight)),218.)*uKey*1.23*shade;
  return behind*(1.-.66*fres)*recess+glass+vec3(.024,.021,.016)*uDay*grime*grime;
}
