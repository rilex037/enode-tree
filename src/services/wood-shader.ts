/** The wood albedo chunk shared by the live shader and the baker — one source of truth. */
export const WOOD_SHADER = `uniform sampler2D tB,tR,tC;uniform float uS,uBN;
vec3 tri(sampler2D t,vec3 p,vec3 w){return texture2D(t,p.zy).rgb*w.x+texture2D(t,p.xy).rgb*w.z+texture2D(t,p.xz).rgb*w.y;}
void tw(vec3 lp,vec3 ln,out vec3 bk,out vec3 br){vec3 w=pow(abs(ln),vec3(4.));w/=w.x+w.y+w.z+1e-4;vec3 p=lp*uS;bk=pow(tri(tB,p,w),vec3(2.2));br=pow(tri(tR,p*1.7,w),vec3(2.2));}
vec3 wood(vec3 lp,vec3 ln,vec3 lp2,vec3 ln2,vec3 b){
 vec3 b1,r1,b2,r2;tw(lp,ln,b1,r1);tw(lp2,ln2,b2,r2);
 vec3 bk=mix(b1,b2,b.z),rr=mix(r1,r2,b.z);
 float m=smoothstep(.35,.65,b.x+(dot(bk,vec3(.333))-dot(rr,vec3(.333)))*uBN);
 vec3 a=mix(bk,rr,m);
 return mix(a,pow(texture2D(tC,.5+lp.xz*(1./.14)).rgb,vec3(2.2)),b.y);}`;

/** Triplanar normal mapping for bark / branch, in the same flow-aligned frames as the albedo (lp = this branch, lp2 = its parent).
 *  Needs derivatives (cotangent frame, no tangents in the mesh). uNM = 0 skips it. Live view only: the baker bakes albedo. */
export const WOOD_NORMAL = `uniform sampler2D tNB,tNR;uniform float uNM,uNS,uNY,uNL;varying vec3 vWP;
mat3 cot(vec3 N,vec3 p,vec2 uv){vec3 dp1=dFdx(p),dp2=dFdy(p);vec2 du1=dFdx(uv),du2=dFdy(uv);vec3 a=cross(dp2,N),b=cross(N,dp1);vec3 T=a*du1.x+b*du2.x,B=a*du1.y+b*du2.y;float i=inversesqrt(max(dot(T,T),dot(B,B))+1e-12);return mat3(T*i,B*i,N);}
vec3 nPlane(sampler2D t,vec2 u,vec3 N,vec3 wp){u*=uNS;vec3 s=texture2D(t,u).xyz*2.-1.;s.y*=uNY;
 vec2 ts=vec2(textureSize(t,0)),dx=dFdx(u)*ts,dy=dFdy(u)*ts;float lod=.5*log2(max(dot(dx,dx),dot(dy,dy))+1e-8);
 s.xy*=uNM*(1.+uNL*.35*max(lod,0.));return cot(N,wp,u)*normalize(s);}
vec3 nTri(sampler2D t,vec3 p,vec3 w,vec3 N,vec3 wp){return nPlane(t,p.zy,N,wp)*w.x+nPlane(t,p.xy,N,wp)*w.z+nPlane(t,p.xz,N,wp)*w.y;}
vec3 woodN(vec3 lp,vec3 ln,vec3 lp2,vec3 ln2,vec3 b,vec3 N,vec3 wp){
 vec3 w1=pow(abs(ln),vec3(4.));w1/=w1.x+w1.y+w1.z+1e-4;vec3 w2=pow(abs(ln2),vec3(4.));w2/=w2.x+w2.y+w2.z+1e-4;
 vec3 nb=mix(nTri(tNB,lp*uS,w1,N,wp),nTri(tNB,lp2*uS,w2,N,wp),b.z);
 vec3 nr=mix(nTri(tNR,lp*uS*1.7,w1,N,wp),nTri(tNR,lp2*uS*1.7,w2,N,wp),b.z);
 vec3 b1,r1,b2,r2;tw(lp,ln,b1,r1);tw(lp2,ln2,b2,r2);
 vec3 bk=mix(b1,b2,b.z),rr=mix(r1,r2,b.z);
 float m=smoothstep(.35,.65,b.x+(dot(bk,vec3(.333))-dot(rr,vec3(.333)))*uBN);
 return normalize(mix(normalize(mix(nb,nr,m)),N,b.y));}`;
