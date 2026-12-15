in vec3 vPosition,vNormal,vColor;
in vec2 vUv;
flat in vec3 vParams;
out vec4 frag;
uniform sampler2D uAtlas,uLeaf,uContact;
uniform sampler2DArray uMaps,uNorm;
uniform sampler3D uIrr;
uniform sampler2DShadow uShadow;
uniform vec3 uScale[16];
uniform float uMirror,uShadowRes;

float occlusion(vec3 pos,vec3 n,float diffuse){
  vec4 proj=uLightVP*vec4(pos+n*(.047+.047*(1.-diffuse)),1.);
  vec3 sc=(proj.xyz/proj.w)*.5+.5;
  if(max(abs(sc.x-.5),abs(sc.y-.5))>.499||sc.z<.0||sc.z>.999)return 1.;
  sc.z-=.000113;
  if(uMirror>.5||uQuality<.5||length(uEye-pos)>55.)return texture(uShadow,sc);
  float radius=1.13/uShadowRes;
  vec2 uv=sc.xy*uShadowRes;
  float r=fract(52.982*fract(dot(floor(uv*1.4),vec2(.06711056,.00583715))))*PI;
  vec2 a=vec2(cos(r),sin(r))*radius,b=vec2(-a.y,a.x);
  float lit=texture(uShadow,sc)*2.;
  lit+=texture(uShadow,sc+vec3(a,0.))+texture(uShadow,sc-vec3(a,0.));
  lit+=texture(uShadow,sc+vec3(b,0.))+texture(uShadow,sc-vec3(b,0.));
  return lit/6.;
}
vec3 tangentNormal(vec3 N, vec3 dp1, vec3 dp2,vec2 d1,vec2 d2,vec2 nm){
  vec3 a=cross(dp2,N),b=cross(N,dp1);
  vec3 T=a*d1.x+b*d2.x,B=a*d1.y+b*d2.y;
  float scale=inversesqrt(max(max(dot(T,T),dot(B,B)),1.e-16));
  return normalize(N+(T*nm.x-B*nm.y)*scale);
}
float skyWorld(vec3 p){
  return sat(1.-length(max(vec3(0.),abs(p-vec3(0.,12.,0.))-vec3(78.5,11.5,78.5)))/3.5);
}
vec4 probe(vec3 pos){
  vec3 uvw=(pos+vec3(82.,.085,82.))/vec3(164.,25.5,164.);
  vec4 gi=texture(uIrr,uvw);
  gi.yzw*=gi.yzw;
  gi.zw=gi.zw/max(vec2(.038),1.-gi.zw);
  return mix(vec4(.84,.053,0.,0.),gi,skyWorld(pos));
}
void main(){
  vec3 p=vPosition;
  if(uMirror>.5 && p.y<.102) discard;
  vec3 toEye=uEye-p;
  float dist=length(toEye);
  vec3 V=toEye/max(dist,.001);
  vec3 N=normalize(vNormal);
  int mat=int(round(vParams.x)),fx=int(round(vParams.y));
  float emission=vParams.z;
  bool leaf=fx==4||fx==5;
  if(!leaf&&dot(N,V)<0.)N=-N;
  vec3 face=N;
  vec3 albedo=vColor;
  float rough=.79, micro=.0;
  vec2 bumps=vec2(0.);
  vec3 dx=dFdx(p),dy=dFdy(p);
  vec2 du=dFdx(vUv),dv=dFdy(vUv);
  if(mat>=0){
    vec3 sampleUV=vec3(vUv,float(mat));
    vec3 data=texture(uMaps,sampleUV).rgb*uScale[mat];
    albedo*=data;
    if(dist<70.&&uMirror<.5){
      vec3 normalMap=texture(uNorm,sampleUV).rgb;
      bumps=normalMap.xy*2.-1.;
      rough=clamp(normalMap.z,.23,.98);
      float amp=mat==9?.88:mat==0?.84:mat==3?.32:.68;
      N=tangentNormal(N,dx,dy,du,dv,bumps*amp);
    }
  }else if(mat<-1){
    vec4 texel;
    if(mat==-2)texel=texture(uAtlas,vUv);
    else texel=texture(uLeaf,vUv);
    if(texel.a<.413)discard;
    albedo*=texel.rgb;
  }
  if(fx==10){
    // Damp footings, rain streaks and mineral stains on plaster.
    vec2 coord=vec2((face.z*face.z*p.x+face.x*face.x*p.z),p.y);
    float streak=noise(coord*vec2(.19,.0097));
    float dirt=noise(coord*vec2(.04,.027));
    float height=clamp(1.-p.y*.74+.49*(dirt-.45),.0,1.);
    float age=smoothstep(.34,.82,streak)*smoothstep(.34,.81,dirt);
    albedo*=1.-vec3(.28,.223,.212)*height-.145*age;
  }
  float cover=0.,puddle=0.;
  if(fx==2&&face.y>.77){
    // Irregular pools merge as the wetness reservoir fills and break up as it drains.
    vec2 st=p.xz;
    float h=noise(st*.0181)*.497+noise(st*.0465)*.252+noise(st*.116)*.133+noise(st*.314)*.072+noise(st*.631)*.046;
    float edge=uWet*.298+.281;
    float basin=h+.082*(dot(albedo,vec3(.333))-.29);
    puddle=(1.-smoothstep(edge-.024,edge+.007,basin))*smoothstep(.22,.59,uWet);
    cover=smoothstep(.0,.72,uWet)*sat(.27+1.31*(1.-h));
    albedo*=1.-.239*cover-.267*puddle;
    rough=mix(rough,.33,cover*.77);
    rough=mix(rough,.089,puddle);
    N=normalize(mix(N,face,puddle*.981));
    micro=max(.0,puddle*.965+(1.-puddle)*cover*(.146+.158*(1.-rough)));
  }
  albedo=clamp(albedo,vec3(.009),vec3(1.));
  vec3 base=albedo*albedo;
  vec4 ir=probe(p+face*.534);
  float ao=ir.x;
  float nw=max(dot(N,uLight),0.);
  float shadow=occlusion(p,face,nw);
  if(leaf){
    nw=fx==4?.42+.58*max(nw,.0):.68;
    shadow=.17+.83*shadow;
  }
  float refl=max(0.,dot(reflect(-uLight,N),V));
  float spec=pow(refl,mix(186.,3.,rough*rough))*(1.-rough)*.183;
  float fres=pow(1.-abs(dot(V,N)),5.);
  if(fx==6)spec+=.56*pow(refl,42.);
  if(fx==2)spec+=pow(refl,122.)*cover*.52+pow(refl,570.)*puddle*3.19;
  vec3 diffuse=uFill*max(.099,ao)*(.679+.319*N.y);
  diffuse+=vec3(1.,.713,.438)*(.041+ir.y*1.37)*(.028+.828*uDay);
  diffuse+=uKey*shadow*nw;
  // Indirect window light in the shadow of the school gallery.
  if(p.x< -21.6 && p.x> -70.1 && p.z< -62.36 && p.z> -71.15 && p.y<7.3){
    float toWindow=abs(p.z+66.775)*.228;
    diffuse+=vec3(.131,.153,.164)*(.513+toWindow)*(.039+.826*uDay);
  }
  vec3 localLight=vec3(1.,.533,.216)*ir.z+vec3(.824,.968,.849)*ir.w;
  diffuse+=localLight*(.019+uLamps*1.102);
  vec3 color=base*diffuse+spec*shadow*uKey;
  if(leaf){
    color+=base*(.013+.226*uDay)+vec3(.4,.202,.032)*pow(max(dot(-V,uLight),0.),5.)*shadow*uDay;
    color*=.8+.24*max(N.y,0.);
  }
  if(fx==1){
    // Exterior sky reflection over a separate image of the room behind the sash.
    vec3 R=reflect(-V,face);
    float sky=smoothstep(-.36,.68,R.y);
    vec3 reflection=mix(vec3(.026,.052,.057),vec3(.326,.49,.65),sky*sky)*(.017+.972*uDay);
    float on=smoothstep(.1,.99,uLamps*1.22+emission*.565-.26);
    color=base*(uFill*.92+vec3(.096,.122,.127)*uDay)+reflection*(.445+fres*.624);
    color+=pow(max(0.,dot(R,uLight)),52.)*uKey*.74;
    color+=(base*.83+vec3(.291,.21,.127))*vec3(1.54,.942,.403)*on*emission;
  }else if(fx==3)color+=base*emission*(.893*uLamps+.019);
  else if(fx==9)color+=base*(emission+.107)*(.23+.77*uDay);
  else if(fx==12)color+=base*emission*(.126+.671*uLamps);
  else if(fx==7){
    float wave=noise(p.xz*.256+uTime*.019)+noise(p.zx*.53-uTime*.023);
    float caustic=pow(1.-abs(sin(4.*wave)),2.);
    vec2 grout=abs(fract(p.xz*5.)-.5);
    float tile=1.-.25*smoothstep(.457,.485,max(grout.x,grout.y));
    color=vec3(.014,.279,.321)*(.54+.395*caustic)*tile*(uFill+uKey*.27*shadow)+localLight*(.007+.088*uLamps);
    micro=1.4;
  }
  if(p.y<.875&&dist<66.&&max(abs(p.x),abs(p.z))<81.8){
    float contact=texture(uContact,p.xz/164.+.5).r;
    float weight=(1.-smoothstep(.173,.875,p.y))*(1.-smoothstep(40.,66.,dist));
    if(p.z< -59.36&&p.x< -14.9&&p.x> -70.5) weight=1.-smoothstep(.52,.96,p.y);
    color*=1.-weight*(1.-contact*contact)*.899;
    micro*=1.-.51*weight*(1.-contact);
  }
  color=air(color,p,V,dist);
  frag=vec4(encodeColor(color),micro*.68);
}
