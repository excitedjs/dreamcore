in vec3 vPosition,vNormal,vColor;
in vec2 vUv;
in vec4 vEdge;
in float vVisibility;
flat in vec3 vParams;
layout(location=0) out vec4 frag;
layout(location=1) out vec4 receiver;
uniform sampler2D uAtlas,uContact;
uniform float uStereo;
uniform int uContactCount;
uniform vec4 uContactBase[12],uContactAxis[12];
uniform sampler2D uShadow,uNearShadow;
uniform mat4 uNearVP;
uniform vec3 uNearCenter;
uniform float uShadowRes,uNearRes;

#ifdef V3_GROUND_CONTACT
uniform sampler2D uContactGround;
float localContactGround(vec2 position){
  ivec2 last=textureSize(uContactGround,0)-1;
  vec2 grid=clamp(position+81.5,vec2(0.),vec2(last));
  ivec2 a=ivec2(grid),b=min(a+1,last);
  vec2 t=fract(grid);
  float front=mix(texelFetch(uContactGround,a,0).r,texelFetch(uContactGround,ivec2(b.x,a.y),0).r,t.x);
  float back=mix(texelFetch(uContactGround,ivec2(a.x,b.y),0).r,texelFetch(uContactGround,b,0).r,t.x);
  return mix(front,back,t.y);
}
#endif

vec2 surfaceContact(vec3 p,float dist){
  if(dist>=66.||max(abs(p.x),abs(p.z))>=81.8)return vec2(1.,0.);
  float height=p.y;
#ifndef V3_GROUND_CONTACT
  if(height>=.875)return vec2(1.,0.);
#endif
  float contact=textureLod(uContact,p.xz/164.+.5,0.).r;
#ifdef V3_GROUND_CONTACT
  if(contact>=1.)return vec2(1.,0.);
  height-=localContactGround(p.xz);
#endif
  float weight=(1.-smoothstep(.173,.875,height))*(1.-smoothstep(40.,66.,dist));
  return vec2(contact,weight);
}

// PCSS. Search the linear orthographic light-space depths for blockers,
// then filter a disc subtending the solar diameter at the receiver. The
// receiver-plane gradient suppresses self-shadow along slanted surfaces.
float penumbra(sampler2D tex,vec3 sc,float resolution,vec3 n,mat4 vp,vec3 span,float angle){
  vec3 nl=mat3(vp)*n*span*.5;
  vec2 slope=-nl.xy*sign(nl.z)/max(.13,abs(nl.z))*span.xy/span.z;
  vec2 rot=vec2(cos(angle),sin(angle));
  mat2 spiral=mat2(-.73736888,.67549029,-.67549029,-.73736888);
  float separation=0.,blockers=0.;
  for(int k=0;k<12;k++){
    float u=float(k)/12.;
    vec2 delta=rot*(.138*u*u)/span.xy;
    float z=textureLod(tex,sc.xy+delta,0.).x;
    float gap=(sc.z+dot(slope,delta)-z)*span.z;
    if(gap>.014){
      float w=1.-.52*u;
      separation+=min(28.,gap)*w;
      blockers+=w;
    }
    rot=spiral*rot;
  }
  float radius=separation/max(1.,blockers)*(.0059+.007*uCloud+.00141*uDusk);
  float lit=pcf(tex,sc.xy,sc.z,vec2(resolution));
  if(radius<.38*span.x/resolution)return lit;
  vec2 scale=vec2(.385/resolution)+min(.191,radius)/span.xy;
  for(int j=0;j<20;j++){
    vec2 offset=rot*scale*sqrt((float(j)+.5)/20.);
    float bias=clamp(dot(slope,offset),-.0023,.0023);
    lit+=testDepth(tex,sc+vec3(offset,bias));
    rot=spiral*rot;
  }
  return lit/21.;
}
float shadowKernel(sampler2D tex,vec3 sc,float resolution,float radius,bool hard,vec3 n,mat4 vp,vec3 span){
  if(max(abs(sc.x-.5),abs(sc.y-.5))>.499||sc.z<.0||sc.z>.999)return 1.;
  if(hard)return pcf(tex,sc.xy,sc.z,vec2(resolution));
  vec2 uv=sc.xy*resolution;
  if(uQuality>2.5){
    float a=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))+uFrame*.61803399);
    return penumbra(tex,sc,resolution,n,vp,span,2.*PI*a);
  }
  float r=fract(52.982*fract(dot(floor(uv*1.4),vec2(.06711056,.00583715))))*PI;
  vec2 a=vec2(cos(r),sin(r))*(radius/resolution),b=vec2(-a.y,a.x);
  float lit=pcf(tex,sc.xy,sc.z,vec2(resolution))*2.;
  lit+=pcf(tex,sc.xy+a,sc.z,vec2(resolution))+pcf(tex,sc.xy-a,sc.z,vec2(resolution));
  lit+=pcf(tex,sc.xy+b,sc.z,vec2(resolution))+pcf(tex,sc.xy-b,sc.z,vec2(resolution));
  return lit/6.;
}
float occlusion(vec3 pos,vec3 n,float diffuse,float dist){
  float farMix=(uQuality<.5)?1.:smoothstep(13.,17.8,length(pos-uNearCenter));
  float slope=1.-diffuse;
  bool high=uQuality>2.5;
  float farLight=1.,nearLight=1.;
  if(farMix>.0){
    vec3 sc=(uLightVP*vec4(pos+n*(high?.019+.026*slope:.033+.038*slope),1.)).xyz*.5+.5;
    sc.z-=high?.000056:.000086;
    farLight=shadowKernel(uShadow,sc,uShadowRes,1.051,uQuality<.5||dist>59.,n,uLightVP,vec3(207.,181.,349.85));
  }
  if(farMix<1.){
    vec3 sc=(uNearVP*vec4(pos+n*(high?.005+.013*slope:.009+.023*slope),1.)).xyz*.5+.5;
    sc.z-=high?.000024:.000035;
    nearLight=shadowKernel(uNearShadow,sc,uNearRes,1.21,false,n,uNearVP,vec3(38.,38.,284.9));
  }
  return mix(nearLight,farLight,farMix);
}
float exposed(vec3 p){
  vec3 c=(uRoofVP*vec4(p,1.)).xyz*.5+.5;
  if(max(abs(c.x-.5),abs(c.y-.5))>.499||c.z<0.||c.z>1.)return 1.;
  // A roof texel covers 16.6 cm. Filter the shelter decisions, not the
  // raw depths, so runoff under branches never steps in square patches.
  vec2 res=vec2(textureSize(uRoof,0));
  float z=c.z-.017;
  if(uQuality<.5)return pcf(uRoof,c.xy,z,res);
  vec2 d=vec2(.00213,.00358),e=vec2(d.y,-d.x);
  return .25*(pcf(uRoof,c.xy+d,z,res)+pcf(uRoof,c.xy-d,z,res)
             +pcf(uRoof,c.xy+e,z,res)+pcf(uRoof,c.xy-e,z,res));
}
void main(){
  vec3 p=vPosition;
  // Keep weathering and puddles fixed to their block during origin shifts.
  vec3 site=p;
  if(uDistrict.z>0.)site.xz=mod(p.xz+uDistrict.xy+576.,1152.)-576.;
  vec3 toEye=uEye-p;
  float dist=length(toEye);
  vec3 V=toEye/max(dist,.001);
  vec3 N=normalize(vNormal);
  int mat=int(round(vParams.x)),fx=int(round(vParams.y));
  float emission=vParams.z;
  bool leaf=fx==4||fx==5||fx==15||fx==21||fx==26;
  if(fx==15)N=normalize(vec3(N.x*.5,.814,N.z*.5));
  if((!leaf||fx==21)&&dot(N,V)<0.)N=-N;
  vec3 face=N,albedo=vColor;
  float rough=.79,micro=.0,reliefHeight=.5,recess=1.;
  vec3 dx=dFdx(p),dy=dFdy(p);
  vec2 du=dFdx(vUv),dv=dFdy(vUv);
  vec2 de=dFdx(vEdge.xy),df=dFdy(vEdge.xy);
  float pixel=max(length(dx),length(dy));
  // Proxy bough cards share atlas coverage with the shadow/depth pass.
  if(fx==26&&texture(uAtlas,proxyFoliageUV(vUv)).a<.35)discard;
  if(fx==22){
    vec3 cr=cross(dx,dy);
    float cr2=dot(cr,cr);
    if(cr2>1.e-12){
      vec3 geo=cr*inversesqrt(cr2);
      if(abs(geo.y)<.5)N=face=dot(geo,V)<0.?-geo:geo;
    }
  }
  if(fx==16){
    vec3 cr=cross(dx,dy);
    float cr2=dot(cr,cr);
    if(cr2>1.e-12){
      N=face=cr*inversesqrt(cr2);
      if(dot(N,V)<0.)N=face=-N;
    }
    float selvage=smoothstep(.913,.928,vEdge.y)*(1.-smoothstep(.951,.968,vEdge.y));
    float weave=.029*sin(vEdge.x*31.3+emission);
    albedo*=1.+weave-.189*selvage;
  }
  if(fx==19&&emission>.0){
    rough=barkSample(site,dx,dy,face,dist,emission,albedo,N).z;
  }else if(mat>=0&&mat<18){
    mat3 frame=basis(face,dx,dy,du,dv);
    vec4 ns=materialSample(mat,vUv,du,dv,site,V*frame,dist,albedo);
    // White glazed housing uses the tile relief with a plain glaze.
    // Printed stripes are appropriate on the small balcony inserts only.
    if(mat==14&&fx==10&&min(vColor.r,min(vColor.g,vColor.b))>.72)
      albedo=mix(vColor,albedo,.14);
    N=normalize(face+frame[0]*ns.x-frame[1]*ns.y);
    rough=ns.z;
    reliefHeight=ns.w;
  }else if(mat==-2){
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
    vec4 texel=textureGrad(uAtlas,at,du,dv);
    if(texel.a<.413)discard;
    albedo*=texel.rgb;
  }
  if(uDistrict.z>0.&&mat==4&&face.y>.75&&p.y<.01){
    // Continuous turf over the little facets of a meadow or a bank.
    vec2 ground=site.xz;
    float growth=pathNoise(ground,dx.xz,dy.xz,.028);
    float cover=pathNoise(ground+.06*growth,dx.xz,dy.xz,.138);
    float sand=pathNoise(ground,dx.xz,dy.xz,1.42);
    float silt=1.-smoothstep(-.44,-.185,p.y+.15*(cover-.5));
    float grassMix=smoothstep(.32,.69,growth*.55+cover*.31+sand*.14);
    vec3 bed=mix(vec3(.229,.17,.089),vec3(.091,.074,.053),silt);
    vec3 turf=albedo*mix(vec3(.71,.66,.52),vec3(.33,.44,.32),grassMix);
    albedo=mix(turf,bed,silt+.31*(1.-silt)*(1.-grassMix))*(.8+.43*sand);
    rough=.91-.35*silt;
  }
  if(fx==22||fx==23){
    // At stereo resolution thin paver skirts can become isolated black
    // pixels. Their existing dark vertex tint still defines the joints.
    if(fx==22&&abs(face.y)<.5){
      if(uStereo<.5)albedo*=vec3(.47,.43,.39);
    }
    else pathFinish(site,dx,dy,vEdge.xy,vParams.z,pixel,fx,albedo,N,rough);
  }
  if(fx==21){
    // Leaves are thin two-sided surfaces. Fade the midrib and curved
    // secondary veins as soon as they approach the pixel footprint.
    vec2 st=vec2(abs(vUv.x-.5),vUv.y);
    float footprint=max(length(du),length(dv));
    float ridge=1.-smoothstep(.004,.023+footprint,st.x);
    float side=abs(fract((st.y+.456*st.x+.29*st.x*st.x)*6.)-.5);
    float vein=(1.-smoothstep(.008,.048+3.*footprint,side))*(1.-st.x*1.87);
    float detail=1.-smoothstep(.018,.083,footprint);
    albedo*=1.03-.18*st.y+.08*st.x;
    if(emission<.32)albedo*=vec3(.875,.816,.578);
    albedo+=vec3(.172,.14,.052)*detail*(ridge+.44*vein);
    rough=.47;
  }
  if(fx==26){
    // Broad variation within a distant bough, keeping the low-frequency
    // shading tied to the card instead of adding a noisy screen-space grain.
    vec2 a=vUv-vec2(.28,.71),b=vUv-vec2(.73,.46);
    float light=max(1.-smoothstep(.015,.24,dot(a,a)),1.-smoothstep(.015,.24,dot(b,b)));
    albedo*=.91+.14*light;
  }
  if(fx==15)albedo*=1.18-vUv.y*.579;
  if(fx==17)rough=.127;
  if(fx==18)rough=.527;
  if(fx==25){
    // Work in the coordinates of the creased paper. Filter the narrow
    // printed band out at distance and feather the uneven burn in ash.
    vec2 st=vUv+vec2(1.3,2.7)*vColor.g;
    float fibres=pathNoise(st,du,dv,10.);
    float grain=pathNoise(st,du,dv,4.);
    float stain=pathNoise(st,du,dv,1.);
    float aa=clamp(max(abs(du.x),abs(dv.x)),.006,.16);
    float joint=vUv.x-.516+.026*(stain-.5);
    vec3 cork=albedo*(.81+.29*grain+.18*(fibres-.5));
    cork+=.11*smoothstep(.62,.78,fibres);
    cork*=1.-.44*(1.-smoothstep(.0,.016+aa,abs(joint+.023)));
    vec3 paper=vec3(.694,.657,.565)*(.83+.23*stain+.14*grain);
    albedo=mix(cork,paper,smoothstep(-aa,aa,joint));
    float burnt=vUv.x+.20*(stain-.5)+.105*(grain-.5)+.073*(fibres-.5);
    albedo*=1.-vec3(.29,.45,.58)*smoothstep(.66,.85,burnt);
    vec3 ash=vec3(.155,.145,.129)+vec3(.307)*smoothstep(.26,.78,grain*.38+fibres*.62);
    albedo=mix(albedo,ash,smoothstep(.78-aa,.89+aa,burnt));
    albedo*=.90+.19*stain;
    rough=.87-.13*uWet;
  }
  if(fx==13)skylineFacade(vUv,vParams.z,albedo,emission);
  if(fx==10){
    vec2 coord=vec2((face.z*face.z*site.x+face.x*face.x*site.z),p.y);
    float streak=field(coord*vec2(.19,.0097));
    float dirt=field(coord*vec2(.04,.027));
    float height=sat(1.-p.y*.74+.49*(dirt-.45));
    float age=smoothstep(.34,.82,streak)*smoothstep(.34,.81,dirt);
    float drip=smoothstep(.58,.78,field(coord*vec2(.56,.026)))*smoothstep(.31,.71,streak);
    albedo*=1.-vec3(.312,.241,.224)*height-.172*age-.093*drip;
    albedo*=1.+.181*(dirt-.47);
    // Runoff follows the cladding down to a capillary damp line. The base
    // coat fails in islands, exposing the mortar and old brick underneath.
    if(abs(face.y)<.24&&dist<78.){
      float band=field(coord*vec2(.137,.115)+.17);
      float fine=textureLod(uNoise,coord*.871,max(0.,log2(max(pixel*227.,.01)))).r;
      float loss=band*.49+dirt*.32+fine*.18+.18*drip+.21*height+.09*(reliefHeight-.5);
      float fade=1.-smoothstep(49.,78.,dist);
      float bleed=smoothstep(.43,.77,loss)*(1.-smoothstep(.12,1.56,p.y));
      albedo*=1.-fade*(vec3(.56,.44,.49)*bleed+.34*drip+.23*age);
      if(mat==3||mat==4||mat==14||mat==12){
        float aa=.014+min(.043,pixel*.45);
        float strip=smoothstep(.687-aa,.687+aa,loss)*fade;
        float flake=smoothstep(.742-aa,.742+aa,loss)*fade;
        vec3 under=vec3(.38,.323,.26)*(.72+.63*fine);
        albedo=mix(albedo,under,strip);
        if(flake>.001){
          if(mat==3){
            // Failed plaster can reveal the brick behind it. Glazed tile,
            // paint and moss instead expose a neutral cement bedding; red
            // brick showing through every finish makes unrelated facades
            // look as though they share the same damaged surface.
            vec2 brick=coord*vec2(.472,.463);
            vec3 clay=textureGrad(uMaps,vec3(brick,6.),vec2(dot(dx.xz,face.zx),dx.y)*.47,vec2(dot(dy.xz,face.zx),dy.y)*.47).rgb*uScale[6];
            albedo=mix(albedo,clamp(clay,.5,1.9)*vec3(.342,.174,.105),flake);
          }else{
            vec3 bedding=vec3(.37,.35,.31)*(.76+.48*fine+.16*(reliefHeight-.5));
            albedo=mix(albedo,bedding,flake);
          }
        }
        albedo*=1.-.167*strip*(1.-flake);
        rough=mix(rough,.91,strip);
      }
    }
    rough=max(.22,rough-.18*(uRain+.5*uWet)*age);
  }
  if((fx==20||fx==12||mat==13)&&dist<51.){
    // Sunswept print, soot on the fabric folds, oxidised roller shutters.
    vec2 st=vec2(dot(site.xz,face.zx)+site.z*.13,p.y+site.x*.064);
    float grime=field(st*vec2(.44,.067))*.66+field(st*.21)*.34;
    float bleach=smoothstep(.54,.88,grime);
    albedo=mix(albedo,vec3(.39,.321,.22),bleach*(fx==12?.21:.35));
    albedo*=.67+.42*grime;
    if(mat==13)albedo*=1.-vec3(.27,.48,.54)*smoothstep(.41,.7,grime)*sat(1.7-p.y);
  }
  bool street=fx==2&&mat==1&&face.y>.67;
#ifdef V3_GROUND_CONTACT
  if(fx==2&&mat==2&&face.y>.8)yardFinish(site.xz,dx.xz,dy.xz,albedo,rough);
#endif
  float fines=street&&vParams.z<-.02?vEdge.x:0.;
  float mud=0.;
  if(street){
#ifdef V3_GROUND_CONTACT
    // Lateral coordinate runs from -1 to 1 across a road ribbon. Intersections
    // have no kerb coordinate. Dust remains between the two tyre tracks.
    float lane=abs(vEdge.x);
    float dirt=pathNoise(site.xz,dx.xz,dy.xz,.26);
    fines=smoothstep(.80,.997,lane+.085*(dirt-.5))*(.26+.67*dirt);
#endif
    mud=oxidisedAsphalt(site.xz,dx.xz,dy.xz,pixel,fines,albedo);
    rough=max(rough,.81);
#ifdef V3_GROUND_CONTACT
    float wheel=1.-smoothstep(.037,.13,abs(abs(lane-.46)-.21));
    albedo*=1.-wheel*.083*(.42+dirt);
    rough-=wheel*.047;
#endif
  }
  if(!street&&fx<22&&dist<26.&&mat>=-1&&fx!=3&&fx!=1&&fx!=13&&fx!=16&&!leaf&&uQuality>.5){
    float rim=edgeNormal(vEdge,de,df,dx,dy,face,pixel,mat,N);
    if(rim>0.){
      float wear=rim*(.32+.68*field((site.xy+site.zy)*.71));
      rough=mix(rough,.367,wear*.76);
      albedo+=wear*(mat==10||mat==12?.091:.044);
    }
  }
  float cover=0.,puddle=0.,lift=0.,deep=0.;
  bool path=fx==22||fx==23;
  vec3 waterN=vec3(0.,1.,0.);
  if(path&&uWet>.003){
    float wet=uWet*(dist<48.?.28+.72*exposed(p):1.);
    float low=smoothstep(-.004,.026,vParams.z-p.y);
    float stain=field(site.xz*.079);
    cover=smoothstep(.05,.96,wet+.29*(stain-.52)+.22*low);
    // Heights are relative to this path, including raised or rotated walks.
    float h=vParams.z-p.y-.015-.071*(1.-uWet)*(1.-uWet);
    if(h>-.031){
      float depth=h-pavingRelief(site,dx,dy,reliefHeight,fx);
      // A dark damp fringe extends past the contact line. Only a continuous
      // film reflects the sky sharply, with a smooth transition over grit.
      float available=smoothstep(.09,.23,uWet);
      float fringe=smoothstep(-.016,.001,depth)*available;
      cover=max(cover,.97*fringe);
      float aa=min(.004,.5*(abs(dx.y)+abs(dy.y)));
      puddle=smoothstep(-.0006-aa,.0045+aa,depth)*available;
      deep=smoothstep(.0,.017,depth);
      if(puddle>0.){
        lift=clamp(round(h/WATER_STEP),0.,31.);
        vec3 hit=atWaterline(p,V,lift*WATER_STEP);
        waterN=waterNormal(hit.xz+(site.xz-p.xz),dist,.69*puddle+.31*deep,false);
        // Bend the thin film around exposed grit and masonry. The centre
        // of the puddle reflects independently of the normal of the bed.
        float lip=(1.-smoothstep(.001,.006,depth))*puddle;
        vec2 slope=clamp(.39*face.xz+.13*N.xz,vec2(-.084),vec2(.084));
        waterN=normalize(waterN+lip*vec3(slope.x,0.,slope.y));
      }
      // Attenuate the submerged material over the optical path in water.
      float thickness=available*max(.0,depth)/sqrt(.438+.562*V.y*V.y);
      vec3 transmission=exp(-vec3(44.,51.,64.)*thickness);
      albedo=mix(vec3(.164,.143,.113),albedo,transmission);
      albedo*=1.-.18*fringe*(1.-puddle);
      N=normalize(mix(N,waterN,puddle));
    }
    albedo*=1.-cover*(fx==23?.412:.30);
    rough=mix(mix(rough,.36,cover),.092+.06*uRain,puddle);
    micro=mix(.19*cover*max(face.y,0.),1.,puddle);
  }else if(fx==2&&face.y>.77&&uWet>.004){
    vec2 st=site.xz;
    float h=field(st*.0181)*.49+field(st*.0465)*.252+field(st*.116)*.136+field(st*.314)*.071+field(st*.631)*.051;
    float wet=uWet;
    if(dist<68.)wet*=.118+.882*exposed(p);
    float edge=wet*.284+.261;
    if(street){
      float pocket=vParams.z<-.02?smoothstep(.008,.045,vParams.z-p.y):0.;
      edge-=.146*(1.-smoothstep(.64,.98,wet));
      edge+=.184*pocket+.031*mud;
    }
    float basin=h+.038*(dot(albedo,vec3(.333))-.29)+.080*(reliefHeight-.5);
    float rim=field(st*.411+p.y*.731)-.5;
    basin+=rim*.019;
    float depth=smoothstep(.001,.123,edge-basin);
    puddle=(1.-smoothstep(edge-.029,edge+.016,basin))*smoothstep(.26,.632,wet);
    cover=smoothstep(.0,.72,wet)*sat(.19+1.25*(1.-h));
    if(street)cover*=.37+.57*smoothstep(.59,.96,wet)+.34*mud;
    albedo*=1.-.226*cover-.236*puddle;
    rough=mix(rough,.382,cover*.731);
    rough=mix(rough,mix(.242,.114,depth),puddle);
    N=normalize(mix(N,face,puddle*(.871+.113*depth)));
    micro=max(.0,puddle*(.589+.39*depth+.052*rim)+(1.-puddle)*cover*(.117+.149*(1.-rough)));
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
    nl=fx==21?.174+.736*nl:fx==4||fx==26?.279+.674*nl:.593;
    shadow=.109+.891*shadow;
  }
  float metal=fx==6?.8:mat==10?.173:.0;
  vec3 F0=mix(vec3(path?mix(.036,.021,cover):fx==2?.027:fx==17?.058:.036),base,metal);
  vec3 spec=vec3(.0);
  if(!leaf&&nl>0.&&shadow>.0&&fx!=1){
    spec=directSpecular(N,V,nv,nl,rough,F0);
  }
  float cloudLight=sunTransmission(p);
  shadow*=cloudLight;
  vec3 diffuse=uFill*max(.089,ao)*(.679+.319*N.y);
  diffuse+=vec3(1.,.713,.438)*(.041+ir.y*1.37)*(.028+.828*uDay);
  if(uSun.y>.001&&dist<93.&&uQuality>.5){
    vec3 scatter=bouncedSun(p+face*.597,face);
    diffuse+=scatter*uKey*mix(.166,1.,cloudLight)*(.41+.59*ao)*(1.-smoothstep(57.,93.,dist));
  }
  vec3 lit=vec3(0.);
  if(uPracticalCount>0&&fx!=3&&fx!=7&&fx!=12){
    vec2 covered;
    lit=lampDirect(p,N,V,rough,base,covered);
    ir.zw=max(ir.zw*.223,ir.zw-covered);
  }
  vec3 localLight=vec3(1.,.533,.216)*ir.z+vec3(.824,.968,.849)*ir.w;
  diffuse+=localLight*(.019+uLamps*1.102);
  diffuse*=corner;
  vec3 reflected=reflect(-V,N);
  float envShape=.31+.69*sat(.57+.52*reflected.y);
  vec3 env=uFill*envShape*ao+localLight*(.037+.76*uLamps);
  vec3 specularSky=env*(F0+(1.-F0)*fres)*(1.-rough*.875)*corner;
  if(fx==2||fx>=22)specularSky*=.78-.68*puddle;
  vec3 direct=uKey*shadow*(.927+.073*vVisibility);
  vec3 color=base*(diffuse+direct*nl)*(1.-metal*.59)+spec*direct+specularSky;
  if(fx==17){
    // Tinted glass scatters little diffuse light. At grazing angles the
    // path through the glass lengthens and the reflected scene dominates.
    float transmission=.19+.61*nv*nv;
    color=base*diffuse*transmission+base*direct*nl*.14+spec*direct+specularSky;
    color+=base*transmission*(uFill*.32+localLight*.22);
  }
  if(leaf){
    float transmission=pow5(sat(dot(-V,uLight)));
    float thin=sat(albedo.g*1.62);
    color+=base*(.011+.157*uDay);
    color+=(base*vec3(1.4,1.17,.68)+vec3(.145,.086,.014))*thin*transmission*shadow*uKey*1.42;
    color*=.835+.23*max(N.y,0.);
  }
  if(fx==21){
    float back=sat(dot(-N,uLight));
    vec3 through=vec3(1.38,1.09,.52)*base;
    color+=through*back*direct*.78+base*uFill*.13;
    if(emission<.32)color*=.69+.31*max(N.y,.0);
    color+=direct*nl*directSpecular(N,V,nv,nl,rough,vec3(.023))*.68;
  }
  if(fx==20)color+=base*uKey*.48*max(0.,dot(-N,uLight))*shadow;
  if(fx==16)color+=base*uKey*.324*max(0.,dot(-N,uLight))*shadow;
  if(fx==13)color+=vec3(.31,.202,.097)*emission*uLamps;
  if(fx==1)color=windowInterior(base,recess,emission,fres);
  else if(fx==3)color+=base*emission*(.893*uLamps+.019);
  else if(fx==9)color+=base*(emission+.107)*(.23+.77*uDay);
  else if(fx==12)color+=base*emission*(.126+.671*uLamps);
  else if(fx==7){
    color=basin(site,V,dist,pixel,shadow,localLight);
    micro=1.;
  }
  vec2 contact=surfaceContact(p,dist);
  if(contact.y>0.){
    color*=1.-contact.y*(1.-contact.x*contact.x)*.899;
    if(fx!=7)micro*=1.-.51*contact.y*(1.-contact.x);
  }
  color+=lit*(.61+.34*corner);
  // Continue the same rock and vegetation across the proxy boundary.
  // Mix in the regional slope material on nearby high ground as well.
  if(uTerrainHorizon>.5){
    float edge=smoothstep(uDistrict.z-48.,uDistrict.z-2.,max(abs(p.x),abs(p.z)));
    if(fx==7&&edge>0.)color=mix(color,regionalWater(V),edge);
    if((mat==4||mat==8)&&face.y>.28){
      float slope=smoothstep(17.,41.,p.y)*smoothstep(.15,.39,length(face.xz));
      float weight=max(edge,.76*slope);
      if(weight>0.)color=mix(color,regionalGround(p,face,dx,dy,shadow),weight);
    }
  }
  // Analytic occlusion below small objects. The narrow core darkens the
  // point of contact, the wider penumbra fades across adjacent stones.
  if(path&&dist<6.75&&face.y>.65&&uContactCount>0){
    float shade=0.;
    for(int i=0;i<uContactCount;i++){
      vec4 start=uContactBase[i],axis=uContactAxis[i];
      vec3 q=p-start.xyz;
      q.xz-=axis.xy*sat(dot(q.xz,axis.xy)*axis.z);
      float d2=dot(q,q)*start.w;
      if(d2<10.)shade=max(shade,axis.w*(.66*exp2(-4.5*d2)+.22*exp2(-.72*d2)));
    }
    color*=1.-shade;
    micro*=1.-.74*shade;
  }
  receiver=vec4(0.);
  float amount=0.;
  if(uReflect>.5){
    if(fx==7||micro>.002){
      bool pool=fx==7;
      vec3 surface=path&&puddle>0.?waterN:waterNormal(site.xz,dist,micro,pool);
      float edge=pow5(1.-sat(dot(V,surface)));
      float blur=pool?.032:mix(.324,.049,micro)+uRain*.049;
      amount=pool?.169+.798*edge:micro*(.082+.822*edge);
      if(path)amount=mix(amount,.088+.092*deep+.81*edge,puddle);
      receiver=rayProperties(surface,blur,pool?POOL:ROAD);
      receiver.a+=lift*(8./255.);
    }else if(fx==1){
      vec2 st=vec2(dot(site,cross(vec3(0.,1.,0.),face)),p.y);
      float stain=field(st*vec2(.519,.091));
      float beads=uRain*smoothstep(.661,.936,field(st*vec2(1.87,.973)+vec2(0.,uTime*.047)));
      vec3 tangent=cross(vec3(0.,1.,0.),face);
      vec3 glassN=normalize(face+tangent*(stain-.5)*.006+vec3(0.,.012*beads,0.));
      receiver=rayProperties(glassN,.052+.036*stain+.058*beads,WINDOW);
      amount=(.143+.694*fres)*(.87+.21*stain+.26*beads);
    }else if(fx==17||fx==6||(mat==10&&rough<.474)){
      bool bottle=fx==17;
      float gloss=bottle?.095:clamp(rough*.611,.092,.499);
      amount=bottle?.079+.78*fres:(.135+.462*fres)*(1.-.762*gloss);
      if(fx!=6&&!bottle)amount*=.36;
      color=max(vec3(0.),color-specularSky*(bottle?.84:.71));
      receiver=rayProperties(N,gloss,bottle?BOTTLE:METAL);
    }
  }
  if(amount<=.006)receiver=vec4(0.);
  frag=vec4(encodeColor(color),sat(amount));
}
