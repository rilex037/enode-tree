/**
 * GLSL shaders, ported verbatim from the POC.
 *
 * The wood albedo is ONE chunk shared by the live shader and the baker, so what you
 * see is what gets baked. lp/ln = flow-aligned triplanar frame of this branch;
 * lp2/ln2 = the same point seen in the PARENT's frame (bark flows from parent into
 * the joint); b.x = bark->branch mask, b.y = sawn end, b.z = weight of the parent frame.
 */
export const WOOD = `uniform sampler2D tB,tR,tC;uniform float uS,uBN;
vec3 tri(sampler2D t,vec3 p,vec3 w){return texture2D(t,p.zy).rgb*w.x+texture2D(t,p.xy).rgb*w.z+texture2D(t,p.xz).rgb*w.y;}
void tw(vec3 lp,vec3 ln,out vec3 bk,out vec3 br){vec3 w=pow(abs(ln),vec3(4.));w/=w.x+w.y+w.z+1e-4;vec3 p=lp*uS;bk=pow(tri(tB,p,w),vec3(2.2));br=pow(tri(tR,p*1.7,w),vec3(2.2));}
vec3 wood(vec3 lp,vec3 ln,vec3 lp2,vec3 ln2,vec3 b){
 vec3 b1,r1,b2,r2;tw(lp,ln,b1,r1);tw(lp2,ln2,b2,r2);
 vec3 bk=mix(b1,b2,b.z),rr=mix(r1,r2,b.z);
 float m=smoothstep(.35,.65,b.x+(dot(bk,vec3(.333))-dot(rr,vec3(.333)))*uBN);
 vec3 a=mix(bk,rr,m);
 return mix(a,pow(texture2D(tC,.5+lp.xz*(1./.14)).rgb,vec3(2.2)),b.y);}`;

export const VS = `attribute vec3 aLP,aLN,aLP2,aLN2,aB,color;varying vec3 vLP,vLN,vLP2,vLN2,vB,vN,vC;varying vec2 vUv;
void main(){vLP=aLP;vLN=aLN;vLP2=aLP2;vLN2=aLN2;vB=aB;vC=color;vUv=uv;vN=normalize(mat3(modelMatrix)*normal);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;

export const FS = `${WOOD}uniform sampler2D tL;uniform vec3 uL;uniform float uLeaf;varying vec3 vLP,vLN,vLP2,vLN2,vB,vN,vC;varying vec2 vUv;
void main(){vec3 n=normalize(vN),a=vC;
 if(uLeaf>.5){vec4 t=texture2D(tL,vUv);if(uLeaf<1.5&&t.a<.5)discard;a*=pow(t.rgb,vec3(2.2));if(!gl_FrontFacing)n=-n;}
 else a=wood(vLP,vLN,vLP2,vLN2,vB);
 float d=max(dot(n,uL),0.);vec3 c=a*(d*vec3(1.,.9,.75)*2.+mix(vec3(.12,.1,.08),vec3(.35,.45,.6),n.y*.5+.5));
 if(uLeaf>.5&&uLeaf<1.5)c+=a*max(-dot(n,uL),0.)*.45;
 c=c*(2.51*c+.03)/(c*(2.43*c+.59)+.14);gl_FragColor=vec4(pow(c,vec3(1./2.2)),1.);}`;

/** Baker shaders: evaluate the wood albedo for the unwrapped island grid. */
export const BVS = `attribute vec3 aLP,aLN,aLP2,aLN2,aB;varying vec3 vLP,vLN,vLP2,vLN2,vB;
void main(){vLP=aLP;vLN=aLN;vLP2=aLP2;vLN2=aLN2;vB=aB;gl_Position=vec4(position.xy*2.-1.,0.,1.);}`;

export const BFS = `${WOOD}varying vec3 vLP,vLN,vLP2,vLN2,vB;
void main(){gl_FragColor=vec4(pow(wood(vLP,vLN,vLP2,vLN2,vB),vec3(1./2.2)),1.);}`;
