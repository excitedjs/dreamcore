in vec3 vPosition,vNormal,vColor;
in vec2 vUv;
in vec4 vEdge;
in float vVisibility;
flat in vec3 vParams;
out vec4 frag;
uniform sampler2D uAtlas,uLeaf,uContact;
uniform sampler3D uIrr;
uniform sampler2DShadow uShadow,uNearShadow;
uniform mat4 uNearVP;
uniform vec3 uNearCenter;
uniform float uShadowRes,uNearRes;

float shadowKernel(sampler2DShadow tex,vec3 sc,float resolution,float radius,bool hard){
  if(max(abs(sc.x-.5),abs(sc.y-.5))>.499||sc.z<.0||sc.z>.999)return 1.;
  float centre=texture(tex,sc);
  if(hard)return centre;
  vec2 uv=sc.xy*resolution;
  float r=fract(52.982*fract(dot(floor(uv*1.4),vec2(.06711056,.00583715))))*PI;
  vec2 a=vec2(cos(r),sin(r))*(radius/resolution),b=vec2(-a.y,a.x);
  float lit=centre*2.;
  lit+=texture(tex,sc+vec3(a,0.))+texture(tex,sc-vec3(a,0.));
  lit+=texture(tex,sc+vec3(b,0.))+texture(tex,sc-vec3(b,0.));
  return lit/6.;
}
float occlusion(vec3 pos,vec3 n,float diffuse,float dist){
  float farMix=(uMirror>.5||uQuality<.5)?1.:smoothstep(13.,17.8,length(pos-uNearCenter));
  float slope=1.-diffuse;
  float farLight=1.,nearLight=1.;
  if(farMix>.0){
    vec3 sc=(uLightVP*vec4(pos+n*(.033+.038*slope),1.)).xyz*.5+.5;
    sc.z-=.000086;
    farLight=shadowKernel(uShadow,sc,uShadowRes,1.051,uMirror>.5||uQuality<.5||dist>59.);
  }
  if(farMix<1.){
    vec3 sc=(uNearVP*vec4(pos+n*(.009+.023*slope),1.)).xyz*.5+.5;
    sc.z-=.000035;
    nearLight=shadowKernel(uNearShadow,sc,uNearRes,1.21,false);
  }
  return mix(nearLight,farLight,farMix);
}
float skyWorld(vec3 p){
  return sat(1.-length(max(vec3(0.),abs(p-vec3(0.,12.,0.))-vec3(78.5,11.5,78.5)))/3.5);
}
vec4 probe(vec3 pos){
  vec3 uvw=(pos+vec3(82.,.085,82.))/vec3(164.,25.5,164.);
  vec4 gi=textureLod(uIrr,uvw,0.);
  gi.yzw*=gi.yzw;
  gi.zw=gi.zw/max(vec2(.038),1.-gi.zw);
  return mix(vec4(.84,.053,0.,0.),gi,skyWorld(pos));
}
float exposed(vec3 p){
  vec3 c=(uRoofVP*vec4(p,1.)).xyz*.5+.5;
  vec2 d=vec2(.00213,.00358);
  vec4 h=vec4(textureLod(uRoof,c.xy+d,0.).r,textureLod(uRoof,c.xy-d,0.).r,
              textureLod(uRoof,c.xy+vec2(d.y,-d.x),0.).r,textureLod(uRoof,c.xy-vec2(d.y,-d.x),0.).r);
  return dot(vec4(.25),smoothstep(vec4(c.z-.023),vec4(c.z-.011),h));
}
void main(){
  vec3 p=vPosition;
  if(uMirror>1.5){if(dot(vec4(p,1.),uWindowClip)<.037)discard;}
  else if(uMirror>.5&&p.y<.102)discard;
  vec3 toEye=uEye-p;
  float dist=length(toEye);
  vec3 V=toEye/max(dist,.001);
  vec3 N=normalize(vNormal);
  int mat=int(round(vParams.x)),fx=int(round(vParams.y));
  float emission=vParams.z;
  bool leaf=fx==4||fx==5||fx==15;
  if(fx==15)N=normalize(vec3(N.x*.5,.814,N.z*.5));
  if(!leaf&&dot(N,V)<0.)N=-N;
  vec3 face=N,albedo=vColor;
  float rough=.79,micro=.0,reliefHeight=.5,depression=0.,recess=1.;
  vec3 dx=dFdx(p),dy=dFdy(p);
  vec2 du=dFdx(vUv),dv=dFdy(vUv);
  vec2 de=dFdx(vEdge.xy),df=dFdy(vEdge.xy);
  float pixel=max(length(dx),length(dy));
  if(fx==16){
    N=face=normalize(cross(dx,dy));
    if(dot(N,V)<0.)N=face=-N;
    float selvage=smoothstep(.913,.928,vEdge.y)*(1.-smoothstep(.951,.968,vEdge.y));
    float weave=.029*sin(vEdge.x*31.3+emission);
    albedo*=1.+weave-.189*selvage;
  }
  if(mat>=0){
    mat3 frame=basis(face,dx,dy,du,dv);
    vec4 ns=materialSample(mat,vUv,du,dv,p,V*frame,dist,uMirror>.5,albedo);
    if(mat==0&&fx==2&&abs(p.y)<.001&&(uQuality>.5||dist<46.))depression=mainRoad(p,dx,dy,albedo,ns);
    N=normalize(face+frame[0]*ns.x-frame[1]*ns.y);
    rough=ns.z;
    reliefHeight=ns.w;
  }else if(mat<-1){
    vec4 texel;
    if(mat==-2){
      vec2 at=vUv;
      if(fx==1&&min(vEdge.z,vEdge.w)>.001&&dist<62.){
        // Trace through the glazing into a shallow box. Curtains move behind
        // the sash while side reveals become visible at oblique angles.
        vec3 view=V*basis(face,dx,dy,de,df);
        vec2 ray=-view.xy/max(.085,view.z);
        vec2 walls=(vEdge.zw-sign(ray)*vEdge.xy)/max(vec2(.0001),abs(ray));
        float back=clamp(.28*vEdge.w,.064,.339)*(1.-smoothstep(43.,62.,dist));
        float stop=min(back,min(walls.x,walls.y));
        vec2 coord=clamp(vEdge.xy+ray*stop,-.984*vEdge.zw,.984*vEdge.zw);
        float det=de.x*df.y-de.y*df.x;
        vec2 gx=(du*df.y-dv*de.y)*sign(det)/max(abs(det),1.e-12);
        vec2 gy=(dv*de.x-du*df.x)*sign(det)/max(abs(det),1.e-12);
        at+=gx*(coord.x-vEdge.x)+gy*(coord.y-vEdge.y);
        vec2 reveal=vEdge.zw-abs(vEdge.xy);
        recess=(.327+.673*smoothstep(back*.74,back+.00001,stop+.00001))*(.47+.53*smoothstep(.012,.126,min(reveal.x,reveal.y)));
      }
      texel=textureGrad(uAtlas,at,du,dv);
    }else texel=textureGrad(uLeaf,vUv,du,dv);
    if(texel.a<.413)discard;
    albedo*=texel.rgb;
  }
  if(fx==15)albedo*=1.18-vUv.y*.579;
  if(fx==13)skylineFacade(vUv,vParams.z,albedo,emission);
  if(fx==10){
    vec2 coord=vec2((face.z*face.z*p.x+face.x*face.x*p.z),p.y);
    float streak=field(coord*vec2(.19,.0097));
    float dirt=field(coord*vec2(.04,.027));
    float height=sat(1.-p.y*.74+.49*(dirt-.45));
    float age=smoothstep(.34,.82,streak)*smoothstep(.34,.81,dirt);
    float drip=smoothstep(.58,.78,field(coord*vec2(.56,.026)))*smoothstep(.31,.71,streak);
    albedo*=1.-vec3(.312,.241,.224)*height-.172*age-.093*drip;
    albedo*=1.+.181*(dirt-.47);
    rough=max(.22,rough-.18*(uRain+.5*uWet)*age);
  }
  if(uMirror<.5&&dist<26.&&mat>=-1&&fx!=3&&fx!=1&&fx!=13&&fx!=16&&uQuality>.5){
    float rim=edgeNormal(vEdge,de,df,dx,dy,face,pixel,mat,N);
    if(rim>0.){
      float wear=rim*(.32+.68*field((p.xy+p.zy)*.71));
      rough=mix(rough,.367,wear*.76);
      albedo+=wear*(mat==10||mat==12?.091:.044);
    }
  }
  float cover=0.,puddle=0.;
  if(fx==2&&face.y>.77&&uWet>.004){
    vec2 st=p.xz;
    float h=field(st*.0181)*.49+field(st*.0465)*.252+field(st*.116)*.136+field(st*.314)*.071+field(st*.631)*.051;
    float wet=uWet;
    if(uMirror<.5&&dist<68.){
      if(uQuality>.5)wet*=.118+.882*exposed(p);
      else {
        vec3 top=(uRoofVP*vec4(p,1.)).xyz*.5+.5;
        wet*=mix(.15,1.,step(top.z-.02,textureLod(uRoof,top.xy,0.).r));
      }
    }
    float edge=wet*.294+.263;
    float basin=h+.038*(dot(albedo,vec3(.333))-.29)+.080*(reliefHeight-.5)-depression;
    puddle=(1.-smoothstep(edge-.024,edge+.011,basin))*smoothstep(.26,.632,wet);
    cover=smoothstep(.0,.72,wet)*sat(.19+1.25*(1.-h)+depression);
    albedo*=1.-.226*cover-.236*puddle;
    rough=mix(rough,.382,cover*.731);
    rough=mix(rough,.131,puddle);
    N=normalize(mix(N,face,puddle*.978));
    micro=max(.0,puddle*.99+(1.-puddle)*cover*(.132+.141*(1.-rough)));
  }
  albedo=clamp(albedo,vec3(.009),vec3(1.));
  vec3 base=albedo*albedo;
  vec4 ir=probe(p+face*.534);
  float corner=mix(.729,1.,vVisibility);
  float ao=ir.x;
  float nv=max(.038,abs(dot(V,N)));
  float fres=pow5(1.-nv);
  float nl=max(dot(N,uLight),0.);
  float shadow=occlusion(p,face,sat(dot(face,uLight)),dist);
  if(leaf){
    nl=fx==4?.279+.674*max(nl,.0):.593;
    shadow=.109+.891*shadow;
  }
  float metal=fx==6?.8:mat==10?.173:.0;
  vec3 F0=mix(vec3(fx==2?.027:.036),base,metal);
  vec3 spec=vec3(.0);
  if(!leaf&&nl>0.&&shadow>.0&&fx!=1){
    spec=directSpecular(N,V,nv,nl,rough,F0);
  }
  vec3 diffuse=uFill*max(.089,ao)*(.679+.319*N.y);
  diffuse+=vec3(1.,.713,.438)*(.041+ir.y*1.37)*(.028+.828*uDay);
  if(p.x< -21.6 && p.x> -70.1 && p.z< -62.36 && p.z> -71.15 && p.y<7.3){
    float toWindow=abs(p.z+66.775)*.228;
    diffuse+=vec3(.131,.153,.164)*(.513+toWindow)*(.039+.826*uDay);
  }
  vec3 localLight=vec3(1.,.533,.216)*ir.z+vec3(.824,.968,.849)*ir.w;
  diffuse+=localLight*(.019+uLamps*1.102);
  diffuse*=corner;
  vec3 reflected=reflect(-V,N);
  float envShape=.31+.69*sat(.57+.52*reflected.y);
  vec3 env=uFill*envShape*ao+localLight*(.037+.76*uLamps);
  vec3 specularSky=env*(F0+(1.-F0)*fres)*(1.-rough*.875)*corner;
  if(fx==2)specularSky*=.78-.68*puddle;
  float cloudLight=1.;
  if(uQuality>.5&&uMirror<.5&&uSun.y>.02&&shadow>.02){
    // Project receivers back onto the same cloud field used to draw the sun.
    vec3 ray=normalize(uSun+vec3(p.x,0.,p.z)*(uSun.y/1490.));
    vec4 cloud=cloudsAt(ray);
    float strength=mix(.144,.438,smoothstep(.17,.69,uSun.y));
    cloudLight-=strength*(1.-uCloud*.77)*(cloud.x-cloud.y*.31);
  }
  vec3 direct=uKey*shadow*(.927+.073*vVisibility)*cloudLight;
  vec3 color=base*(diffuse+direct*nl)*(1.-metal*.59)+spec*direct+specularSky;
  if(leaf){
    float transmission=pow5(sat(dot(-V,uLight)));
    float thin=sat(albedo.g*1.62);
    color+=base*(.011+.157*uDay);
    color+=(base*vec3(1.4,1.17,.68)+vec3(.145,.086,.014))*thin*transmission*shadow*uKey*1.42;
    color*=.835+.23*max(N.y,0.);
  }
  if(fx==16)color+=base*uKey*.324*max(0.,dot(-N,uLight))*shadow;
  if(fx==13)color+=vec3(.31,.202,.097)*emission*uLamps;
  if(fx==1)color=glazing(p,face,V,nv,fres,base,recess,emission,shadow);
  else if(fx==3)color+=base*emission*(.893*uLamps+.019);
  else if(fx==9)color+=base*(emission+.107)*(.23+.77*uDay);
  else if(fx==12)color+=base*emission*(.126+.671*uLamps);
  else if(fx==7){
    float wave=field(p.xz*.256+uTime*.019)+field(p.zx*.53-uTime*.023);
    float caustic=pow(1.-abs(sin(4.*wave)),2.);
    vec2 grout=abs(fract(p.xz*5.)-.5);
    float tile=1.-.25*smoothstep(.457,.485,max(grout.x,grout.y));
    color=vec3(.014,.279,.321)*(.54+.395*caustic)*tile*(uFill+uKey*.27*shadow)+localLight*(.007+.088*uLamps);
    micro=1.4;
  }
  if(p.y<.875&&dist<66.&&max(abs(p.x),abs(p.z))<81.8){
    float contact=textureLod(uContact,p.xz/164.+.5,0.).r;
    float weight=(1.-smoothstep(.173,.875,p.y))*(1.-smoothstep(40.,66.,dist));
    if(p.z< -59.36&&p.x< -14.9&&p.x> -70.5)weight=1.-smoothstep(.52,.96,p.y);
    color*=1.-weight*(1.-contact*contact)*.899;
    micro*=1.-.51*weight*(1.-contact);
  }
  color=air(color,p,V,dist);
  frag=vec4(encodeColor(color),micro*.68);
}
