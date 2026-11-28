import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { useTreeStore } from '@/stores/treeStore';
import { useTextureStore } from '@/stores/textureStore';
import { useEditorStore } from '@/stores/editorStore';
import { build, geo, setIS, IS, type Batch, type BuildResult } from '@/engine/geometry';
import type { TreeLine, TreeSettings, LeafTexture } from '@/types/tree';

/**
 * Owns the THREE renderer, scene, camera and the rebuild loop. The Vue component
 * just provides the container element; everything three-related lives here.
 */
export class Viewport3d {
  ren: THREE.WebGLRenderer;
  sc = new THREE.Scene();
  cam: THREE.PerspectiveCamera;
  oc: OrbitControls;
  grid: THREE.GridHelper;
  tree = new THREE.Group();
  G: BuildResult | null = null;
  private ro: ResizeObserver;
  private raf = 0;
  private onTris?: (tris: number, budget: number) => void;
  private onIns?: (ins: Record<number, unknown>) => void;

  constructor(container: HTMLElement, onTris?: (tris: number, budget: number) => void, onIns?: (ins: Record<number, unknown>) => void) {
    this.onTris = onTris;
    this.onIns = onIns;
    this.ren = new THREE.WebGLRenderer({ antialias: true });
    this.ren.setPixelRatio(Math.min(2, devicePixelRatio));
    container.appendChild(this.ren.domElement);
    this.sc.background = new THREE.Color(0x1b1c20);
    this.cam = new THREE.PerspectiveCamera(38, 1, 0.05, 100);
    this.cam.position.set(5, 3.5, 7.5);
    this.oc = new OrbitControls(this.cam, this.ren.domElement);
    this.oc.target.set(0, 2, 0);
    this.oc.enableDamping = true;
    this.grid = new THREE.GridHelper(14, 14, 0x3a3a42, 0x2a2a30);
    this.sc.add(this.grid);
    this.sc.add(this.tree);
    this.ro = new ResizeObserver(() => this.size(container));
    this.ro.observe(container);
    this.size(container);
  }

  size(container: HTMLElement): void {
    const r = container.getBoundingClientRect();
    if (!r.width) return;
    this.ren.setSize(r.width, r.height);
    this.cam.aspect = r.width / r.height;
    this.cam.updateProjectionMatrix();
  }

  resetCam(): void {
    this.cam.position.set(5, 3.5, 7.5);
    this.oc.target.set(0, 2, 0);
    this.oc.update();
  }

  toggleGrid(): void {
    this.grid.visible = !this.grid.visible;
  }

  toggleWire(): boolean {
    const ts = useTextureStore();
    const wire = !ts.allMats()[0].wireframe;
    ts.allMats().forEach((m) => (m.wireframe = wire));
    return wire;
  }

  /** Rebuild geometry when the document is dirty (POC regen). */
  regen(L: TreeLine[], S: TreeSettings, LT: LeafTexture[]): void {
    const ts = useTextureStore();
    const treeStore = useTreeStore();
    treeStore.relinkNow();
    this.tree.children.forEach((m) => (m as THREE.Mesh).geometry.dispose());
    this.tree.clear();
    setIS([]);
    this.G = build(L, S, LT);
    const G = this.G;
    const add = (g: Batch, m: THREE.Material) => {
      if (g.i.length) this.tree.add(new THREE.Mesh(geo(g, true), m));
    };
    add(G.A, ts.M);
    add(G.D, ts.M);
    add(G.B, ts.M);
    add(G.F, ts.FT);
    G.C.forEach((g, k) => {
      if (g.i.length) this.tree.add(new THREE.Mesh(geo(g, true), LT[k].mat));
    });
    const tris =
      (G.A.i.length + G.B.i.length + G.D.i.length + G.F.i.length + G.C.reduce((a, g) => a + g.i.length, 0)) / 3;
    ts.allMats().forEach((m) => {
      m.uniforms.uS.value = 1 / S.tex;
      m.uniforms.uBN.value = S.bn;
    });
    treeStore.tris = tris;
    treeStore.dirty = 0;
    this.onTris?.(tris, treeStore.budget);
    this.onIns?.(this.G.ins as unknown as Record<number, unknown>);
  }

  /** rAF loop: rebuild when dirty, render always. draw2d is called by the front editor. */
  start(onFrame: () => void): void {
    const treeStore = useTreeStore();
    const ts = useTextureStore();
    const loop = () => {
      this.raf = requestAnimationFrame(loop);
      if (treeStore.dirty) this.regen(treeStore.lines, treeStore.settings, ts.LT);
      onFrame();
      this.oc.update();
      this.ren.render(this.sc, this.cam);
    };
    loop();
  }

  get islands(): typeof IS {
    return IS;
  }

  dispose(): void {
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.ren.dispose();
  }
}
