import * as THREE from 'three';
import { OrbitControls } from '@/utils/orbit-controls';
import type { GeoBucket, UvIsland } from '@/services/geometry-service';
import type { TreeSettings, LeafTextureDef, TexKey } from '@/types/tree';

const V3 = THREE.Vector3;

/* the wood albedo: ONE chunk shared by the live shader and the baker, so what you see is what gets baked.
   lp/ln = flow-aligned triplanar frame of this branch; lp2/ln2 = the same point seen in the PARENT's frame;
   b.x = bark->branch mask, b.y = sawn end, b.z = weight of the parent frame. */
const WOOD = `uniform sampler2D tB,tR,tC;uniform float uS,uBN;
vec3 tri(sampler2D t,vec3 p,vec3 w){return texture2D(t,p.zy).rgb*w.x+texture2D(t,p.xy).rgb*w.z+texture2D(t,p.xz).rgb*w.y;}
void tw(vec3 lp,vec3 ln,out vec3 bk,out vec3 br){vec3 w=pow(abs(ln),vec3(4.));w/=w.x+w.y+w.z+1e-4;vec3 p=lp*uS;bk=pow(tri(tB,p,w),vec3(2.2));br=pow(tri(tR,p*1.7,w),vec3(2.2));}
vec3 wood(vec3 lp,vec3 ln,vec3 lp2,vec3 ln2,vec3 b){
 vec3 b1,r1,b2,r2;tw(lp,ln,b1,r1);tw(lp2,ln2,b2,r2);
 vec3 bk=mix(b1,b2,b.z),rr=mix(r1,r2,b.z);
 float m=smoothstep(.35,.65,b.x+(dot(bk,vec3(.333))-dot(rr,vec3(.333)))*uBN);
 vec3 a=mix(bk,rr,m);
 return mix(a,pow(texture2D(tC,.5+lp.xz*(1./.14)).rgb,vec3(2.2)),b.y);}`;

const VS = `attribute vec3 aLP,aLN,aLP2,aLN2,aB,color;varying vec3 vLP,vLN,vLP2,vLN2,vB,vN,vC;varying vec2 vUv;
void main(){vLP=aLP;vLN=aLN;vLP2=aLP2;vLN2=aLN2;vB=aB;vC=color;vUv=uv;vN=normalize(mat3(modelMatrix)*normal);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;

const FS = `${WOOD}uniform sampler2D tL;uniform vec3 uL;uniform float uLeaf;varying vec3 vLP,vLN,vLP2,vLN2,vB,vN,vC;varying vec2 vUv;
void main(){vec3 n=normalize(vN),a=vC;
 if(uLeaf>.5){vec4 t=texture2D(tL,vUv);if(uLeaf<1.5&&t.a<.5)discard;a*=pow(t.rgb,vec3(2.2));if(!gl_FrontFacing)n=-n;}
 else a=wood(vLP,vLN,vLP2,vLN2,vB);
 float d=max(dot(n,uL),0.);vec3 c=a*(d*vec3(1.,.9,.75)*2.+mix(vec3(.12,.1,.08),vec3(.35,.45,.6),n.y*.5+.5));
 if(uLeaf>.5&&uLeaf<1.5)c+=a*max(-dot(n,uL),0.)*.45;
 c=c*(2.51*c+.03)/(c*(2.43*c+.59)+.14);gl_FragColor=vec4(pow(c,vec3(1./2.2)),1.);}`;

const LD = new V3(0.55, 0.75, 0.45).normalize();

export interface BuiltMeshes {
  A: GeoBucket; B: GeoBucket; D: GeoBucket; F: GeoBucket; C: GeoBucket[];
}

export class SceneService {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly controls: OrbitControls;
  readonly grid: THREE.GridHelper;
  readonly woodMat: THREE.ShaderMaterial;
  readonly fruitMat: THREE.ShaderMaterial;
  tree = new THREE.Group();
  /** tree size in metres: height from the pivot (trunk base) to the highest point, and the wider of the X / Z extents */
  dims = { h: 0, w: 0 };
  /** export / measuring pivot: the base of the trunk, on the ground. Set by the app. */
  pivot: () => THREE.Vector3 = () => new V3();
  G: BuiltMeshes | null = null;
  tris = 0;

  constructor(
    container: HTMLElement,
    private tex: Record<TexKey, THREE.Texture>,
    private settings: () => TreeSettings,
    private leafMaterials: () => THREE.ShaderMaterial[],
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    container.appendChild(this.renderer.domElement);
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x1b1c20);
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.05, 100);
    this.camera.position.set(5, 3.5, 7.5);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(0, 2, 0);
    this.controls.enableDamping = true;
    this.grid = new THREE.GridHelper(14, 14, 0x3a3a42, 0x2a2a30);
    this.scene.add(this.grid);
    this.woodMat = this.mat(0, null);
    this.fruitMat = this.mat(2, tex.f);
    this.scene.add(this.tree);
  }

  private mat(lf: number, tL: THREE.Texture | null): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      vertexShader: VS,
      fragmentShader: FS,
      side: lf ? THREE.DoubleSide : THREE.FrontSide,
      uniforms: {
        uL: { value: LD },
        uS: { value: 1 },
        uBN: { value: this.settings().bn },
        tB: { value: this.tex.b },
        tR: { value: this.tex.r },
        tC: { value: this.tex.c },
        tL: { value: tL || null },
        uLeaf: { value: lf },
      },
    });
  }

  allMaterials(): THREE.ShaderMaterial[] {
    return [this.woodMat, this.fruitMat, ...this.leafMaterials()];
  }

  geo(g: GeoBucket, full: boolean): THREE.BufferGeometry {
    const q = new THREE.BufferGeometry();
    const f = (k: string, a: number[], n: number) => q.setAttribute(k, new THREE.Float32BufferAttribute(a, n));
    f('position', g.p, 3);
    f('normal', g.n, 3);
    f('uv', g.uv, 2);
    f('color', g.c, 3);
    if (full) {
      f('aLP', g.lp, 3);
      f('aLN', g.ln, 3);
      f('aLP2', g.lp2.length === g.lp.length ? g.lp2 : g.lp, 3);
      f('aLN2', g.ln2.length === g.ln.length ? g.ln2 : g.ln, 3);
      f('aB', g.b, 3);
    }
    q.setIndex(g.i);
    return q;
  }

  regen(built: BuiltMeshes, islands: UvIsland[], leafMats: THREE.ShaderMaterial[], lastTrim: boolean): number {
    const S = this.settings();
    this.tree.children.forEach((m) => (m as THREE.Mesh).geometry.dispose());
    this.tree.clear();
    this.G = built;
    const { A, B, D, F, C } = built;
    ([[A, this.woodMat], [D, this.woodMat], [B, this.woodMat], [F, this.fruitMat]] as Array<[GeoBucket, THREE.ShaderMaterial]>).forEach(([g, m]) => {
      if (g.i.length) this.tree.add(new THREE.Mesh(this.geo(g, true), m));
    });
    C.forEach((g, k) => {
      if (g.i.length) this.tree.add(new THREE.Mesh(this.geo(g, true), leafMats[k]));
    });
    this.tris = (A.i.length + B.i.length + D.i.length + F.i.length + C.reduce((a, g) => a + g.i.length, 0)) / 3;
    this.allMaterials().forEach((m) => {
      m.uniforms.uS.value = 1 / S.tex;
      m.uniforms.uBN.value = S.bn;
    });
    this.measure();
    return this.tris;
  }

  private measure(): void {
    const box = new THREE.Box3().setFromObject(this.tree);
    if (box.isEmpty()) { this.dims = { h: 0, w: 0 }; return; }
    this.dims = { h: Math.max(0, box.max.y - this.pivot().y), w: Math.max(box.max.x - box.min.x, box.max.z - box.min.z) };
  }

  resize(): void {
    const r = (this.renderer.domElement.parentElement as HTMLElement).getBoundingClientRect();
    if (!r.width) return;
    this.renderer.setSize(r.width, r.height);
    this.camera.aspect = r.width / r.height;
    this.camera.updateProjectionMatrix();
  }

  render(): void {
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  toggleWire(): boolean {
    const wire = !this.tree.children.some((m) => (m as THREE.Mesh).material && ((m as THREE.Mesh).material as THREE.ShaderMaterial).wireframe);
    this.allMaterials().forEach((m) => (m.wireframe = wire));
    return wire;
  }

  resetCamera(): void {
    this.camera.position.set(5, 3.5, 7.5);
    this.controls.target.set(0, 2, 0);
    this.controls.update();
  }
}
