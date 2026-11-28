import * as THREE from 'three';
import type { TreeSettings, LeafTexture } from '@/types/tree';
import { BVS, BFS } from '@/engine/shaders';
import { shelf, clamp } from '@/utils/math';
import type { Batch, Island } from '@/engine/geometry';
import { mk } from '@/engine/geometry';

/** Texel density per island: thick wood (what you actually look at) gets more pixels than hair-thin twigs. */
export const islF = (o: Island): number =>
  o.type === 'tube' ? clamp(Math.sqrt(o.w / 6.2832 / 0.05), 0.6, 1.5) : o.type === 'cap' ? 1 : 0.7;

export interface BakeResult {
  t: THREE.CanvasTexture;
  islands: number;
  used: number;
  px: number;
}

export interface BakeCache {
  g: { p: number[]; n: number[]; uv: number[]; c: number[]; i: number[] };
  tex: THREE.CanvasTexture;
  islands: number;
  pk: { pos: Record<number, [number, number]>; h: number };
  d: number;
}

export let bakeCache: BakeCache | null = null;

/**
 * BAKE. Every band / strip / cap is unwrapped with true surface distances (even
 * texel density, also on flares) and packed into one atlas. Each island is then
 * rendered on its own, clipped to its atlas cell, from an EXTENDED grid: rows past
 * both ends and columns around the seam are generated from the same analytic
 * frame, so the gutter holds the real continuation of the bark (no dilation smear,
 * no seam line, mip-safe). (POC bakeWood)
 */
export function bakeWood(
  IS: Island[],
  parts: Batch[],
  tex: { b: THREE.Texture; r: THREE.Texture; c: THREE.Texture },
  S: TreeSettings,
  ren: THREE.WebGLRenderer,
  size: number,
  matOverride?: THREE.ShaderMaterial,
): BakeResult {
  const ss = size >= 4096 ? 1 : 2,
    RZ = size * ss,
    pad = 6 * ss,
    F = IS.map(islF);
  if (!parts.some((g) => g.i.length)) throw new Error('nothing to bake');
  const area = IS.reduce((a, o, k) => a + o.w * o.h * F[k] * F[k], 0) || 1;
  let d = Math.sqrt((RZ * RZ * 0.6) / area),
    pk: { pos: Record<number, [number, number]>; h: number } | null = null;
  const cw = (o: Island, k: number) => Math.max(2, Math.ceil(o.w * d * F[k])) + pad * 2,
    ch = (o: Island, k: number) => Math.max(2, Math.ceil(o.h * d * F[k])) + pad * 2;
  for (let t = 0; t < 140; t++) {
    pk = shelf(
      IS.map((o, k) => ({ w: cw(o, k), h: ch(o, k) })),
      RZ,
    );
    if (pk) break;
    d *= 0.96;
  }
  if (!pk) throw new Error('UV packing failed');
  /* the mesh that gets exported: same vertices, UVs from the packing */
  const out = { p: [] as number[], n: [] as number[], uv: [] as number[], c: [] as number[], i: [] as number[] };
  let vo = 0;
  for (const g of parts) {
    const m = g.p.length / 3;
    for (let i = 0; i < m; i++) {
      const k = g.li[i],
        o = IS[k],
        q = pk.pos[k],
        dk = d * F[k];
      out.uv.push(
        (q[0] + pad + g.lv[2 * i] * dk) / RZ,
        (RZ - q[1] - pad - o.h * dk + g.lv[2 * i + 1] * dk) / RZ,
      );
      for (let e = 0; e < 3; e++) {
        out.p.push(g.p[3 * i + e]);
        out.n.push(g.n[3 * i + e]);
        out.c.push(g.c[3 * i + e]);
      }
    }
    for (const t of g.i) out.i.push(t + vo);
    vo += m;
  }
  const bm =
    matOverride ||
    new THREE.ShaderMaterial({
      vertexShader: BVS,
      fragmentShader: BFS,
      side: THREE.DoubleSide,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tB: { value: tex.b },
        tR: { value: tex.r },
        tC: { value: tex.c },
        uS: { value: 1 / S.tex },
        uBN: { value: S.bn },
      },
    });
  const rt = new THREE.WebGLRenderTarget(RZ, RZ, {
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      depthBuffer: false,
      stencilBuffer: false,
    }),
    sc2 = new THREE.Scene(),
    cam2 = new THREE.Camera(),
    ac = ren.autoClear;
  ren.autoClear = false;
  rt.scissorTest = false;
  ren.setRenderTarget(rt);
  ren.setClearColor(0, 0);
  ren.clear();
  for (let k = 0; k < IS.length; k++) {
    const o = IS[k],
      dk = d * F[k],
      q = pk.pos[k],
      W = cw(o, k),
      H2 = ch(o, k),
      padM = (pad + 2) / dk,
      X: number[] = [],
      LP: number[] = [],
      LN: number[] = [],
      LP2: number[] = [],
      LN2: number[] = [],
      B: number[] = [],
      I: number[] = [];
    const Vx = (u: number, v: number) => X.push((q[0] + pad + u * dk) / RZ, (RZ - q[1] - pad - o.h * dk + v * dk) / RZ, 0);
    if (o.type === 'tube') {
      const g = o.g!,
        rad = o.rad!,
        nr = o.rings!.length,
        rmin = Math.max(Math.min(...o.ru!), o.w / 6.2832 / 40),
        jlo = -Math.ceil((padM * rad) / (6.2832 * rmin)) - 1,
        jhi = rad + Math.ceil(((o.w + padM) * rad) / (6.2832 * rmin)) + 1,
        C = jhi - jlo + 1;
      const rl = [
        { t: 0, v: o.rv![0] - padM * 1.2, dy: -padM * 1.2 },
        ...o.rings!.map((_, t) => ({ t, v: o.rv![t], dy: 0 })),
        { t: nr - 1, v: o.rv![nr - 1] + padM * 1.2, dy: o.cap ? 0 : padM * 1.2 },
      ];
      for (const re of rl) {
        const base = o.rings![re.t];
        for (let j = jlo; j <= jhi; j++) {
          const id = base + (((j % rad) + rad) % rad);
          Vx(((j / rad) * 6.2832 * o.ru![re.t]) as number, re.v);
          LP.push(g.lp[3 * id], g.lp[3 * id + 1] + re.dy, g.lp[3 * id + 2]);
          LN.push(g.ln[3 * id], g.ln[3 * id + 1], g.ln[3 * id + 2]);
          LP2.push(g.lp2[3 * id], g.lp2[3 * id + 1] + re.dy, g.lp2[3 * id + 2]);
          LN2.push(g.ln2[3 * id], g.ln2[3 * id + 1], g.ln2[3 * id + 2]);
          B.push(g.b[3 * id], g.b[3 * id + 1], g.b[3 * id + 2]);
        }
      }
      for (let r = 0; r < rl.length - 1; r++)
        for (let c = 0; c < C - 1; c++) {
          const a = r * C + c,
            b = a + C;
          I.push(a, a + 1, b, b, a + 1, b + 1);
        }
    } else if (o.type === 'cap') {
      const re = o.re!,
        rad = o.rad!,
        rings: [number, number][] = [
          [(re + padM) * 1.5, 0],
          [re, 0],
          [re * 0.86, 1],
          [0, 1],
        ];
      for (const [rr, cu] of rings)
        for (let j = 0; j <= rad; j++) {
          const a = (j / rad) * 6.2832,
            x = Math.cos(a) * rr,
            z = Math.sin(a) * rr;
          Vx(x + re, z + re);
          LP.push(x, 0, z);
          LN.push(0, 1, 0);
          LP2.push(x, 0, z);
          LN2.push(0, 1, 0);
          B.push(o.bE!, cu, 0);
        }
      for (let r = 0; r < 3; r++)
        for (let j = 0; j < rad; j++) {
          const a = r * (rad + 1) + j,
            b = a + rad + 1;
          I.push(a, a + 1, b, a + 1, b + 1, b);
        }
    } else {
      for (const [u, v] of [
        [-padM, -padM],
        [o.w + padM, -padM],
        [o.w + padM, o.h + padM],
        [-padM, o.h + padM],
      ] as [number, number][]) {
        Vx(u, v);
        LP.push(u - o.w0! + o.off!, v + o.off! * 3, 0);
        LN.push(0, 0, 1);
        LP2.push(u - o.w0! + o.off!, v + o.off! * 3, 0);
        LN2.push(0, 0, 1);
        B.push(1, 0, 0);
      }
      I.push(0, 1, 2, 0, 2, 3);
    }
    const bg = new THREE.BufferGeometry(),
      at = (n: string, a: number[]) => bg.setAttribute(n, new THREE.Float32BufferAttribute(a, 3));
    at('position', X);
    at('aLP', LP);
    at('aLN', LN);
    at('aLP2', LP2);
    at('aLN2', LN2);
    at('aB', B);
    bg.setIndex(I);
    const mesh = new THREE.Mesh(bg, bm);
    mesh.frustumCulled = false;
    sc2.clear();
    sc2.add(mesh);
    rt.scissor.set(q[0], RZ - q[1] - H2, W, H2);
    rt.scissorTest = true;
    ren.setRenderTarget(rt);
    ren.render(sc2, cam2);
    bg.dispose();
  }
  ren.setRenderTarget(null);
  ren.setClearColor(0, 1);
  ren.autoClear = ac;
  const px = new Uint8Array(RZ * RZ * 4);
  ren.readRenderTargetPixels(rt, 0, 0, RZ, RZ, px);
  rt.dispose();
  if (!matOverride) bm.dispose();
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const ctx = cv.getContext('2d')!,
    im = ctx.createImageData(size, size),
    dt = im.data;
  let tr = 0,
    tg = 0,
    tb = 0,
    tn = 0;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const o = ((size - 1 - y) * size + x) * 4;
      let r = 0,
        g = 0,
        b = 0,
        n = 0;
      for (let sy = 0; sy < ss; sy++)
        for (let sx = 0; sx < ss; sx++) {
          const q = ((y * ss + sy) * RZ + x * ss + sx) * 4;
          if (px[q + 3]) {
            r += px[q];
            g += px[q + 1];
            b += px[q + 2];
            n++;
          }
        }
      if (n) {
        dt[o] = r / n;
        dt[o + 1] = g / n;
        dt[o + 2] = b / n;
        dt[o + 3] = 255;
        tr += dt[o];
        tg += dt[o + 1];
        tb += dt[o + 2];
        tn++;
      }
    }
  /* unused atlas area: average bark colour, so far mip levels never bleed black */
  const mr = tn ? tr / tn : 100,
    mg = tn ? tg / tn : 80,
    mb = tn ? tb / tn : 60;
  for (let i = 0; i < dt.length; i += 4)
    if (!dt[i + 3]) {
      dt[i] = mr;
      dt[i + 1] = mg;
      dt[i + 2] = mb;
      dt[i + 3] = 255;
    }
  ctx.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(cv);
  t.encoding = THREE.sRGBEncoding;
  t.anisotropy = 8;
  bakeCache = { g: out, tex: t, islands: IS.length, pk, d };
  return { t, islands: IS.length, used: Math.round((pk.h / RZ) * 100), px: Math.round(d / ss) };
}

/**
 * Leaf atlas: all leaf images in one texture (the usual game approach:
 * alpha-masked cards, one material). (POC leafAtlas)
 */
export function leafAtlas(LT: LeafTexture[], C: Batch[]): { g: Batch; t: THREE.CanvasTexture; size: number } {
  const pad = 8,
    ims = LT.map((t) => ({ t, w: t.img.width, h: t.img.height }));
  let W = 256,
    sc = 1,
    pk: { pos: Record<number, [number, number]>; h: number } | null = null;
  for (;;) {
    pk = shelf(
      ims.map((o) => ({ w: Math.ceil(o.w * sc) + pad * 2, h: Math.ceil(o.h * sc) + pad * 2 })),
      W,
    );
    if (pk) break;
    if (W < 4096) W *= 2;
    else if (sc > 0.02) sc *= 0.8;
    else throw new Error('leaf textures too large for a 4096 atlas');
  }
  const cv = document.createElement('canvas');
  cv.width = cv.height = W;
  const g = cv.getContext('2d')!,
    rect = ims.map((o, k) => ({
      x: pk!.pos[k][0] + pad,
      y: pk!.pos[k][1] + pad,
      w: Math.round(o.w * sc),
      h: Math.round(o.h * sc),
    }));
  rect.forEach((r, k) => {
    const im = ims[k].t.img as CanvasImageSource;
    g.imageSmoothingQuality = 'high';
    g.save();
    g.beginPath();
    g.rect(r.x - pad, r.y - pad, r.w + 2 * pad, r.h + 2 * pad);
    g.clip(); /* edge padding: the leaf repeated around the cell, clipped to this cell's own box */
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) g.drawImage(im, r.x + dx * r.w, r.y + dy * r.h, r.w, r.h);
    g.restore();
  });
  const t = new THREE.CanvasTexture(cv);
  t.encoding = THREE.sRGBEncoding;
  t.anisotropy = 8;
  const o = mk();
  C.forEach((c, k) => {
    const r = rect[k],
      b0 = o.p.length / 3,
      m = c.p.length / 3;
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
