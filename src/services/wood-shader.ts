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
