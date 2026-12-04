import * as THREE from 'three';
import { GLTFExporter } from '@/utils/gltf-exporter';
import { coneUV, type GeoBucket, type UvIsland } from '@/services/geometry-service';
import type { TreeSettings, LeafTextureDef, TexKey, ExportOptions } from '@/types/tree';
import { WOOD_NORMAL } from '@/services/wood-shader';

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));

/** shelf packing of {w,h} boxes (pixels) into an S×S square; returns the position of every box or null */
export const shelf = (items: Array<{ w: number; h: number }>, S: number): { pos: Record<number, [number, number]>; h: number } | null => {
  const it = items.map((o, k) => ({ k, w: o.w, h: o.h })).sort((a, b) => b.h - a.h);
  let x = 0, y = 0, rh = 0;
  const pos: Record<number, [number, number]> = {};
  for (const o of it) {
    if (x + o.w > S) { x = 0; y += rh; rh = 0; }
    if (y + o.h > S) return null;
    pos[o.k] = [x, y];
    x += o.w;
    rh = Math.max(rh, o.h);
  }
  return { pos, h: y + rh };
};

/* texel density per island, roughly proportional to radius: trunks get the most pixels, hair-thin twigs the least */
const islF = (o: UvIsland): number => (o.type === 'tube' ? clamp(Math.pow(o.w / 6.2832 / 0.05, 0.8), 0.25, 2.5) : o.type === 'cap' ? 1 : 0.5);

const BVS = `attribute vec3 aLP,aLN,aLP2,aLN2,aB;varying vec3 vLP,vLN,vLP2,vLN2,vB;
void main(){vLP=aLP;vLN=aLN;vLP2=aLP2;vLN2=aLN2;vB=aB;gl_Position=vec4(position.xy*2.-1.,0.,1.);}`;

const BFS = `${'PLACEHOLDER_WOOD'}varying vec3 vLP,vLN,vLP2,vLN2,vB;
void main(){gl_FragColor=vec4(pow(wood(vLP,vLN,vLP2,vLN2,vB),vec3(1./2.2)),1.);}`;

/* normal pass: same islands, but the fragment also knows the true 3D position and normal of the surface. The tangent frame comes
   from the derivatives of position vs. atlas uv (= the frame a viewer derives for the exported mesh), so the result is a tangent-space map. */
const BVSN = `attribute vec3 aLP,aLN,aLP2,aLN2,aB,aP,aN;varying vec3 vLP,vLN,vLP2,vLN2,vB,vWP,vN;varying vec2 vUV;
void main(){vLP=aLP;vLN=aLN;vLP2=aLP2;vLN2=aLN2;vB=aB;vWP=aP;vN=aN;vUV=position.xy;gl_Position=vec4(position.xy*2.-1.,0.,1.);}`;

const BFSN = `PLACEHOLDER_WOOD${WOOD_NORMAL}varying vec3 vLP,vLN,vLP2,vLN2,vB,vN;varying vec2 vUV;uniform float uOn,uOut;
void main(){vec3 N=normalize(vN);vec3 q=vec3(0.,0.,1.);
 if(uOn>.5){vec3 n=woodN(vLP,vLN,vLP2,vLN2,vB,N,vWP);mat3 f=cot(N,vWP,vUV);q=normalize(vec3(dot(n,f[0]),dot(n,f[1]),dot(n,f[2])));}
 q.y*=uOut;gl_FragColor=vec4(q*.5+.5,1.);}`;

export interface BakeResult {
  t: THREE.CanvasTexture;
  /** tangent-space normal map of the bark / branch normal maps, null when none is loaded */
  n: THREE.CanvasTexture | null;
  islands: number;
  used: number;
  px: number;
}

export interface BakeCache {
  g: GeoBucket;
  tex: THREE.CanvasTexture;
  normalTex: THREE.CanvasTexture | null;
  islands: number;
  pk: { pos: Record<number, [number, number]>; h: number };
  d: number;
}

/**
 * BAKE. Every band / strip / cap is unwrapped with true surface distances (even texel
 * density, also on flares) and packed into one atlas. Each island is then rendered on
 * its own, clipped to its atlas cell, from an EXTENDED grid: rows past both ends and
 * columns around the seam are generated from the same analytic frame, so the gutter
 * holds the real continuation of the bark (no dilation smear, no seam line, mip-safe).
 */
export class BakeService {
  bakeCache: BakeCache | null = null;

  constructor(
    private renderer: THREE.WebGLRenderer,
    private islands: () => UvIsland[],
    private built: () => BuiltRef,
    private settings: () => TreeSettings,
    private tex: Record<TexKey, THREE.Texture>,
    private woodShader: string,
  ) {}

  /** dxOut: write the normal map in the DirectX / Vulkan convention (green down), else OpenGL / glTF (green up).
   *  nStrength: multiplies the slope of the baked normals; downsampling the triplanar detail onto the atlas flattens it, this puts it back. */
  bakeWood(size: number, matOverride?: THREE.ShaderMaterial, dxOut = false, nStrength = 1): BakeResult {
    const S = this.settings();
    const IS = this.islands();
    const { A, B, D } = this.built();
    const ss = size >= 4096 ? 1 : 2;
    const RZ = size * ss, pad = 6 * ss;
    const parts = [A, B, D];
    const F = IS.map(islF);
    if (!parts.some((g) => g.i.length)) throw new Error('nothing to bake');
    const area = IS.reduce((a, o, k) => a + o.w * o.h * F[k] * F[k], 0) || 1;
    let d = Math.sqrt((RZ * RZ * 0.6) / area), pk;
    const cw = (o: UvIsland, k: number) => Math.max(2, Math.ceil(o.w * d * F[k])) + pad * 2;
    const ch = (o: UvIsland, k: number) => Math.max(2, Math.ceil(o.h * d * F[k])) + pad * 2;
    for (let t = 0; t < 140; t++) {
      pk = shelf(IS.map((o, k) => ({ w: cw(o, k), h: ch(o, k) })), RZ);
      if (pk) break;
      d *= 0.96;
    }
    if (!pk) throw new Error('UV packing failed');
    /* the mesh that gets exported: same vertices, UVs from the packing */
    const out = mkBucketExport();
    let vo = 0;
    for (const g of parts) {
      const m = g.p.length / 3;
      for (let i = 0; i < m; i++) {
        const k = g.li[i], o = IS[k], q = pk.pos[k], dk = d * F[k];
        out.uv.push((q[0] + pad + g.lv[2 * i] * dk) / RZ, (RZ - q[1] - pad - o.h * dk + g.lv[2 * i + 1] * dk) / RZ);
        for (let e = 0; e < 3; e++) { out.p.push(g.p[3 * i + e]); out.n.push(g.n[3 * i + e]); out.c.push(g.c[3 * i + e]); }
      }
      for (const t of g.i) out.i.push(t + vo);
      vo += m;
    }
    const bm = matOverride || new THREE.ShaderMaterial({
      vertexShader: BVS,
      fragmentShader: BFS.replace('PLACEHOLDER_WOOD', this.woodShader),
      side: THREE.DoubleSide,
      depthTest: false,
      depthWrite: false,
      uniforms: { tB: { value: this.tex.b }, tR: { value: this.tex.r }, tC: { value: this.tex.c }, uS: { value: 1 / S.tex }, uBN: { value: S.bn } },
    });
    const flat = (t: THREE.Texture): boolean => !!(t as { flat?: boolean }).flat;
    const withNormal = S.nm > 0.001 && !(flat(this.tex.bN) && flat(this.tex.rN));
    const nm = withNormal ? new THREE.ShaderMaterial({
      vertexShader: BVSN,
      fragmentShader: BFSN.replace('PLACEHOLDER_WOOD', this.woodShader),
      side: THREE.DoubleSide,
      depthTest: false,
      depthWrite: false,
      uniforms: { tB: { value: this.tex.b }, tR: { value: this.tex.r }, tC: { value: this.tex.c }, tNB: { value: this.tex.bN }, tNR: { value: this.tex.rN }, uS: { value: 1 / S.tex }, uBN: { value: S.bn }, uNM: { value: S.nm }, uOn: { value: 0 }, uOut: { value: dxOut ? -1 : 1 } },
    }) : null;
    const mkRT = (): THREE.WebGLRenderTarget => new THREE.WebGLRenderTarget(RZ, RZ, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false, stencilBuffer: false });
    const rt = mkRT();
    const rtN = withNormal ? mkRT() : null;
    const sc2 = new THREE.Scene(), cam2 = new THREE.Camera();
    const ac = this.renderer.autoClear;
    this.renderer.autoClear = false;
    rt.scissorTest = false;
    this.renderer.setRenderTarget(rt);
    this.renderer.setClearColor(0, 0);
    this.renderer.clear();
    if (rtN) { this.renderer.setRenderTarget(rtN); this.renderer.clear(); }
    for (let k = 0; k < IS.length; k++) {
      const o = IS[k], dk = d * F[k], q = pk.pos[k];
      const W = cw(o, k), H2 = ch(o, k);
      const padM = (pad + 2) / dk;
      const X: number[] = [], LP: number[] = [], LN: number[] = [], LP2: number[] = [], LN2: number[] = [], B: number[] = [], I: number[] = [], AP: number[] = [], AN: number[] = [];
      const Vx = (u: number, v: number): number => X.push((q[0] + pad + u * dk) / RZ, (RZ - q[1] - pad - o.h * dk + v * dk) / RZ, 0);
      if (o.type === 'tube') {
        const g = o.g!, rad = o.rad!, nr = o.rings!.length;
        const rmin = Math.max(Math.min(...o.ru!), (o.w / 6.2832 / 40));
        const jlo = -Math.ceil((padM * rad) / (6.2832 * rmin)) - 1;
        /* cone unrolling: the sector is the same width at every row, padding only has to go a little past its edges */
        const jhi = rad + Math.ceil(((o.cone ? padM : o.w + padM) * rad) / (6.2832 * rmin)) + 1;
        const C = jhi - jlo + 1;
        /* pad rows continue the surface past the island: lp is extrapolated from the two end rings (so a flare keeps flaring and the
           texture matches the neighbouring band at the border); a closed cap end just repeats */
        const ext = nr >= 2;
        const gap = (t: number, t2: number): number => Math.min(1, (padM * 1.2) / Math.max(Math.abs(o.rv![t] - o.rv![t2]), 1e-6));
        const rl = [
          { t: 0, v: o.rv![0] - padM * 1.2, dy: -padM * 1.2, t2: 1, f: ext ? gap(0, 1) : 0, pad: ext },
          ...o.rings!.map((_, t) => ({ t, v: o.rv![t], dy: 0, t2: t, f: 0, pad: false })),
          { t: nr - 1, v: o.rv![nr - 1] + padM * 1.2, dy: o.cap ? 0 : padM * 1.2, t2: nr - 2, f: ext && !o.cap ? gap(nr - 1, nr - 2) : 0, pad: ext && !o.cap },
        ];
        const cm = o.cone;
        for (const re of rl) {
          const base = o.rings![re.t], ru = o.ru![re.t];
          /* ring radius for the cone mapping: real rows use their own, pad rows follow the cone */
          const rEff = !cm || re.v === o.rv![re.t] ? ru : cm.kk * (cm.rho0 + cm.sg * (re.v - cm.rv0));
          for (let j = jlo; j <= jhi; j++) {
            const id = base + (((j % rad) + rad) % rad);
            const id2 = o.rings![re.t2] + (((j % rad) + rad) % rad);
            const ang = (j / rad) * 6.2832;
            if (cm) Vx(...coneUV(cm, re.v, rEff, ang)); else Vx(ang * ru, re.v);
            const ex = (a: number[], k: number): number => (re.pad ? a[3 * id + k] + (a[3 * id + k] - a[3 * id2 + k]) * re.f : a[3 * id + k] + (k === 1 ? re.dy : 0));
            LP.push(ex(g.lp, 0), ex(g.lp, 1), ex(g.lp, 2));
            LN.push(g.ln[3 * id], g.ln[3 * id + 1], g.ln[3 * id + 2]);
            LP2.push(ex(g.lp2, 0), ex(g.lp2, 1), ex(g.lp2, 2));
            LN2.push(g.ln2[3 * id], g.ln2[3 * id + 1], g.ln2[3 * id + 2]);
            B.push(g.b[3 * id], g.b[3 * id + 1], g.b[3 * id + 2]);
            AP.push(g.p[3 * id], g.p[3 * id + 1], g.p[3 * id + 2]);
            AN.push(g.n[3 * id], g.n[3 * id + 1], g.n[3 * id + 2]);
          }
        }
        for (let r = 0; r < rl.length - 1; r++) {
          for (let c = 0; c < C - 1; c++) {
            const a = r * C + c, b = a + C;
            I.push(a, a + 1, b, b, a + 1, b + 1);
          }
        }
      } else if (o.type === 'cap') {
        const re = o.re!, rad = o.rad!;
        const rings: Array<[number, number]> = [[(re + padM) * 1.5, 0], [re, 0], [re * 0.86, 1], [0, 1]];
        for (const [rr, cu] of rings) {
          for (let j = 0; j <= rad; j++) {
            const a = (j / rad) * 6.2832, x = Math.cos(a) * rr, z = Math.sin(a) * rr;
            Vx(x + re, z + re);
            LP.push(x, 0, z); LN.push(0, 1, 0); LP2.push(x, 0, z); LN2.push(0, 1, 0);
            B.push(o.bE!, cu, 0);
            AP.push(0, 0, 0); AN.push(0, 0, 1);
          }
        }
        for (let r = 0; r < 3; r++) {
          for (let j = 0; j < rad; j++) {
            const a = r * (rad + 1) + j, b = a + rad + 1;
            I.push(a, a + 1, b, a + 1, b + 1, b);
          }
        }
      } else {
        for (const [u, v] of [[-padM, -padM], [o.w + padM, -padM], [o.w + padM, o.h + padM], [-padM, o.h + padM]] as Array<[number, number]>) {
          Vx(u, v);
          LP.push(u - o.w0! + o.off!, v + o.off! * 3, 0);
          LN.push(0, 0, 1);
          LP2.push(u - o.w0! + o.off!, v + o.off! * 3, 0);
          LN2.push(0, 0, 1);
          B.push(1, 0, 0);
          AP.push(0, 0, 0); AN.push(0, 0, 1);
        }
        I.push(0, 1, 2, 0, 2, 3);
      }
      const bg = new THREE.BufferGeometry();
      const at = (n: string, a: number[]): void => { bg.setAttribute(n, new THREE.Float32BufferAttribute(a, 3)); };
      at('position', X); at('aLP', LP); at('aLN', LN); at('aLP2', LP2); at('aLN2', LN2); at('aB', B); at('aP', AP); at('aN', AN);
      bg.setIndex(I);
      const mesh = new THREE.Mesh(bg, bm);
      mesh.frustumCulled = false;
      sc2.clear();
      sc2.add(mesh);
      rt.scissor.set(q[0], RZ - q[1] - H2, W, H2);
      rt.scissorTest = true;
      this.renderer.setRenderTarget(rt);
      this.renderer.render(sc2, cam2);
      if (nm && rtN) {
        /* only tubes carry a real surface frame; caps and ribbons stay flat */
        nm.uniforms.uOn.value = o.type === 'tube' ? 1 : 0;
        mesh.material = nm;
        rtN.scissor.set(q[0], RZ - q[1] - H2, W, H2);
        rtN.scissorTest = true;
        this.renderer.setRenderTarget(rtN);
        this.renderer.render(sc2, cam2);
      }
      bg.dispose();
    }
    this.renderer.setRenderTarget(null);
    this.renderer.setClearColor(0, 1);
    this.renderer.autoClear = ac;
    const px = new Uint8Array(RZ * RZ * 4);
    this.renderer.readRenderTargetPixels(rt, 0, 0, RZ, RZ, px);
    rt.dispose();
    if (!matOverride) bm.dispose();
    let normalTex: THREE.CanvasTexture | null = null;
    if (rtN) {
      const pn = new Uint8Array(RZ * RZ * 4);
      this.renderer.readRenderTargetPixels(rtN, 0, 0, RZ, RZ, pn);
      rtN.dispose();
      nm!.dispose();
      const cn = document.createElement('canvas');
      cn.width = cn.height = size;
      const cx = cn.getContext('2d')!;
      const imn = cx.createImageData(size, size);
      const dn = imn.data;
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const o = ((size - 1 - y) * size + x) * 4;
          let r = 0, g2 = 0, b = 0, n = 0;
          for (let sy = 0; sy < ss; sy++) {
            for (let sx = 0; sx < ss; sx++) {
              const q = ((y * ss + sy) * RZ + x * ss + sx) * 4;
              if (pn[q + 3]) { r += pn[q]; g2 += pn[q + 1]; b += pn[q + 2]; n++; }
            }
          }
          /* texels outside every island: flat normal */
          if (n) {
            let vx = (r / n / 255) * 2 - 1, vy = (g2 / n / 255) * 2 - 1, vz = (b / n / 255) * 2 - 1;
            vx *= nStrength; vy *= nStrength;
            const l = Math.hypot(vx, vy, vz) || 1;
            dn[o] = ((vx / l) * 0.5 + 0.5) * 255; dn[o + 1] = ((vy / l) * 0.5 + 0.5) * 255; dn[o + 2] = ((vz / l) * 0.5 + 0.5) * 255;
          } else { dn[o] = 128; dn[o + 1] = 128; dn[o + 2] = 255; }
          dn[o + 3] = 255;
        }
      }
      cx.putImageData(imn, 0, 0);
      normalTex = new THREE.CanvasTexture(cn);
      normalTex.anisotropy = 8;
    }
    const cv = document.createElement('canvas');
    cv.width = cv.height = size;
    const ctx = cv.getContext('2d')!;
    const im = ctx.createImageData(size, size);
    const dt = im.data;
    let tr = 0, tg = 0, tb = 0, tn = 0;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const o = ((size - 1 - y) * size + x) * 4;
        let r = 0, g2 = 0, b = 0, n = 0;
        for (let sy = 0; sy < ss; sy++) {
          for (let sx = 0; sx < ss; sx++) {
            const q = ((y * ss + sy) * RZ + x * ss + sx) * 4;
            if (px[q + 3]) { r += px[q]; g2 += px[q + 1]; b += px[q + 2]; n++; }
          }
        }
        if (n) { dt[o] = r / n; dt[o + 1] = g2 / n; dt[o + 2] = b / n; dt[o + 3] = 255; tr += dt[o]; tg += dt[o + 1]; tb += dt[o + 2]; tn++; }
      }
    }
    const mr = tn ? tr / tn : 100, mg = tn ? tg / tn : 80, mb = tn ? tb / tn : 60;
    for (let i = 0; i < dt.length; i += 4) {
      if (!dt[i + 3]) { dt[i] = mr; dt[i + 1] = mg; dt[i + 2] = mb; dt[i + 3] = 255; }
    }
    ctx.putImageData(im, 0, 0);
    const t = new THREE.CanvasTexture(cv);
    t.anisotropy = 8;
    this.bakeCache = { g: out, tex: t, normalTex, islands: IS.length, pk, d };
    return { t, n: normalTex, islands: IS.length, used: Math.round((pk.h / RZ) * 100), px: Math.round(d / ss) };
  }

  /** leaf atlas: all leaf images in one texture (alpha-masked cards, one material) */
  leafAtlas(LT: LeafTextureDef[], C: GeoBucket[]): { g: ReturnType<typeof mkBucketExport>; t: THREE.CanvasTexture; size: number } {
    const pad = 8;
    const ims = LT.map((t) => ({ t, w: t.img.width, h: t.img.height }));
    let W = 256, sc = 1, pk;
    for (;;) {
      pk = shelf(ims.map((o) => ({ w: Math.ceil(o.w * sc) + pad * 2, h: Math.ceil(o.h * sc) + pad * 2 })), W);
      if (pk) break;
      if (W < 4096) W *= 2;
      else if (sc > 0.02) sc *= 0.8;
      else throw new Error('leaf textures too large for a 4096 atlas');
    }
    const cv = document.createElement('canvas');
    cv.width = cv.height = W;
    const g = cv.getContext('2d')!;
    const rect = ims.map((o, k) => ({ x: pk.pos[k][0] + pad, y: pk.pos[k][1] + pad, w: Math.round(o.w * sc), h: Math.round(o.h * sc) }));
    rect.forEach((r, k) => {
      const im = ims[k].t.img as CanvasImageSource;
      g.imageSmoothingQuality = 'high';
      g.save();
      g.beginPath();
      g.rect(r.x - pad, r.y - pad, r.w + 2 * pad, r.h + 2 * pad);
      g.clip();
      /* edge padding: the leaf repeated around the cell, clipped to this cell's own box */
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) g.drawImage(im, r.x + dx * r.w, r.y + dy * r.h, r.w, r.h);
      }
      g.restore();
    });
    const t = new THREE.CanvasTexture(cv);
    t.anisotropy = 8;
    const o = mkBucketExport();
    C.forEach((c, k) => {
      const r = rect[k], b0 = o.p.length / 3, m = c.p.length / 3;
      for (let i = 0; i < m; i++) {
        o.p.push(c.p[3 * i], c.p[3 * i + 1], c.p[3 * i + 2]);
        o.n.push(c.n[3 * i], c.n[3 * i + 1], c.n[3 * i + 2]);
        o.c.push(c.c[3 * i], c.c[3 * i + 1], c.c[3 * i + 2]);
        o.uv.push((r.x + c.uv[2 * i] * r.w) / W, 1 - (r.y + (1 - c.uv[2 * i + 1]) * r.h) / W);
      }
      for (const q of c.i) o.i.push(q + b0);
    });
    return { g: o, t, size: W };
  }
}

export interface BuiltRef {
  A: GeoBucket; B: GeoBucket; D: GeoBucket; F: GeoBucket; C: GeoBucket[];
}

const mkBucketExport = (): GeoBucket => ({ p: [], n: [], lp: [], ln: [], lp2: [], ln2: [], b: [], c: [], uv: [], lv: [], li: [], i: [] });

/** GLB export: bake + atlas + GLTF write, as a promise of the info line. */
export class GlbExportService {
  constructor(
    private bake: BakeService,
    private geoOf: (g: GeoBucket, full: boolean) => THREE.BufferGeometry,
    private built: () => BuiltRef,
    private leafTextures: () => LeafTextureDef[],
    private tex: Record<TexKey, THREE.Texture>,
  ) {}

  doExport(o: ExportOptions): Promise<string> {
    const g = new THREE.Group();
    const G = this.built();
    const std = (map: THREE.Texture, x: Partial<THREE.MeshStandardMaterialParameters> = {}): THREE.MeshStandardMaterial =>
      new THREE.MeshStandardMaterial(Object.assign({ map, roughness: 1 } as THREE.MeshStandardMaterialParameters, x));
    /* no pivot logic: the origin is the editor origin (on the ground); drawing the trunk there is up to the node graph */
    const add = (d: GeoBucket, name: string, m: THREE.Material): void => {
      if (!d.i.length) return;
      const mesh = new THREE.Mesh(this.geoOf(d, false), m);
      mesh.name = name;
      g.add(mesh);
    };
    const info: string[] = [];
    const r = this.bake.bakeWood(o.size, undefined, o.normalDx, o.normalStrength);
    add(this.bake.bakeCache!.g, 'wood', std(this.bake.bakeCache!.tex, r.n ? { normalMap: r.n } : {}));
    info.push(`wood ${o.size}×${o.size}${r.n ? (o.normalDx ? ' + normal (DirectX)' : ' + normal (OpenGL)') : ''}, ${r.islands} UV islands, ${r.used}% used`);
    if (G.F.i.length) add(G.F, 'fruit', std(this.tex.f));
    const a = this.bake.leafAtlas(this.leafTextures(), G.C);
    add(a.g, 'leaves', std(a.t, { alphaTest: 0.5, side: THREE.DoubleSide, vertexColors: true }));
    info.push(`leaves ${a.size}×${a.size}`);
    return new Promise((ok, no) => {
      try {
        new GLTFExporter().parse(g, (buf: ArrayBuffer) => {
          try {
            const a = document.createElement('a');
            a.href = URL.createObjectURL(new Blob([buf], { type: 'model/gltf-binary' }));
            a.download = 'enode-tree.glb';
            a.click();
            ok(info.join(' · '));
          } catch (e) { no(e); }
        }, { binary: true } as Record<string, unknown>);
      } catch (e) { no(e); }
    });
  }
}
