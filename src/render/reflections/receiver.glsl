// Second camera attachment (RGBA8). Store the direction at the actual
// shaded point, including the sampled normal, wetness and lens distortion.
// Encoding zero as 128 keeps flat glass and perfectly level water exact.
const int ROAD=1,POOL=2,WINDOW=3,METAL=4,BOTTLE=5;
vec2 sidesOf(vec2 v){return mix(vec2(-1.),vec2(1.),greaterThanEqual(v,vec2(0.)));}
vec4 rayProperties(vec3 n,float rough,int kind){
  vec2 xy;
  int tag=kind;
  if(kind==ROAD||kind==POOL)xy=n.xz/.153;
  else if(kind==WINDOW&&max(abs(n.x),abs(n.z))>.999){
    // The four principal facade normals have a fine local codebook. A
    // sub-degree warp of the glass is visible even far from the building.
    bool alongX=abs(n.x)>abs(n.z);
    int faceID=alongX?(n.x>0.?1:2):(n.z>0.?3:4);
    tag+=8*faceID;
    xy=(alongX?n.zy:n.xy)/.043;
  }else{
    xy=n.xz/max(1.e-6,abs(n.x)+abs(n.y)+abs(n.z));
    if(n.y<0.)xy=(1.-abs(xy.yx))*sidesOf(xy);
  }
  return vec4((128.+127.*clamp(xy,-1.,1.))/255.,rough,float(tag)/255.);
}
// ROAD uses the high five bits for the vertical offset from the visible bed
// to the air/water interface. The low three bits still identify the receiver.
const float WATER_STEP=.002;
vec3 atWaterline(vec3 p,vec3 toEye,float depth){
  return p+toEye*(depth/max(.075,toEye.y));
}
int rayTag(vec4 extra){return int(floor(extra.a*255.+.5));}
int rayKind(vec4 extra){return rayTag(extra)&7;}
vec3 rayNormal(vec4 extra){
  vec2 q=(extra.xy*255.-128.)/127.;
  int tag=rayTag(extra),kind=tag&7;
  if(kind==ROAD||kind==POOL){
    q*=.153;
    return vec3(q.x,sqrt(max(0.,1.-dot(q,q))),q.y);
  }
  if(tag>=8){
    int side=tag>>3;
    q*=.043;
    float axial=sqrt(max(0.,1.-dot(q,q)))*((side&1)==1?1.:-1.);
    return side<=2?vec3(axial,q.y,q.x):vec3(q,axial);
  }
  float y=1.-abs(q.x)-abs(q.y);
  if(y<0.)q=(1.-abs(q.yx))*sidesOf(q);
  return normalize(vec3(q.x,y,q.y));
}
// Integer mapping gives the trace and reconstruction passes identical
// anchors even at half-texel boundaries and fractional display scales.
ivec2 rayPixel(ivec2 cell,ivec2 dims){
  return ((cell*2+1)*ivec2(uSize))/(dims*2);
}
