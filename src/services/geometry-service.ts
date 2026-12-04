import * as THREE from 'three';
import type { TreeLine, TreeSettings, LeafTextureDef, LineShape } from '@/types/tree';

const V3 = THREE.Vector3;
import { clamp, sm, lerpR as lerpRu, smoothR as smoothRu } from '@/utils/math';

const cropCache = new WeakMap<object, [number, number, number, number]>();
/** opaque bounds of a branchlet image as [x0, y0, x1, y1] in UV (0..1, y up), so cards do not carry transparent margins
 *  (they would still count in every bounding box and make the tree look like it floats). Falls back to the full image. */
export const opaqueBox = (img: { width: number; height: number }): [number, number, number, number] => {
  const hit = cropCache.get(img);
  if (hit) return hit;
  let box: [number, number, number, number] = [0, 0, 1, 1];
  try {
    const w = img.width, h = img.height;
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const c = cv.getContext('2d', { willReadFrequently: true })!;
    c.drawImage(img as unknown as CanvasImageSource, 0, 0);
    const d = c.getImageData(0, 0, w, h).data;
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (d[(y * w + x) * 4 + 3] > 16) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      }
    }
    if (x1 >= x0 && y1 >= y0) box = [Math.max(0, x0 - 1) / w, 1 - Math.min(h, y1 + 2) / h, Math.min(w, x1 + 2) / w, 1 - Math.max(0, y0 - 1) / h];
  } catch { /* no canvas: keep the full image */ }
  cropCache.set(img, box);
  return box;
};

/** Raw buffer soup: one flat mesh per material bucket. */
export interface GeoBucket {
  p: number[]; n: number[]; lp: number[]; ln: number[]; lp2: number[]; ln2: number[];
  b: number[]; c: number[]; uv: number[]; lv: number[]; li: number[]; i: number[];
}

export const mkBucket = (): GeoBucket => ({ p: [], n: [], lp: [], ln: [], lp2: [], ln2: [], b: [], c: [], uv: [], lv: [], li: [], i: [] });

/** One UV island of the current build: a tube band, a ribbon strip or a sawn cap. */
/** A tube band that widens or narrows is unrolled like a cone (rows become arcs around the apex), not as straight rows:
 *  straight rows shear the quads by up to ~5x on a trunk flare. rho = distance from the apex of ring at rv. */
export interface ConeMap { sg: number; kk: number; rho0: number; rv0: number; ox: number; oy: number }

export const coneUV = (c: ConeMap, rv: number, r: number, a: number): [number, number] => {
  const rho = Math.max(c.rho0 + c.sg * (rv - c.rv0), 1e-4);
  const th = ((a - Math.PI) * r) / rho;
  return [rho * Math.sin(th) - c.ox, c.sg * rho * Math.cos(th) - c.oy];
};

/** cone unrolling for a band described by its rings (r = textured radius, v = distance along the surface), or null for near-cylinders */
const coneFor = (specs: Array<{ r: number; v: number }>, rad: number): { cm: ConeMap; w: number; h: number } | null => {
  const f = specs[0], l = specs[specs.length - 1];
  const dv = l.v - f.v;
  const kk = dv > 1e-6 ? (l.r - f.r) / dv : 0;
  if (Math.abs(kk) < 0.04) return null;
  const cm: ConeMap = { sg: Math.sign(kk), kk: Math.abs(kk), rho0: f.r / Math.abs(kk), rv0: f.v, ox: 0, oy: 0 };
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const sp of specs) {
    for (let j = 0; j <= rad; j++) {
      const [x, y] = coneUV(cm, sp.v, sp.r, (j / rad) * 6.2832);
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
  }
  cm.ox = x0; cm.oy = y0;
  return { cm, w: x1 - x0, h: y1 - y0 };
};

export interface UvIsland {
  type: 'tube' | 'rib' | 'cap';
  cone?: ConeMap;
  w: number;
  h: number;
  g?: GeoBucket;
  rad?: number;
  cap?: boolean;
  rings?: number[];
  ru?: number[];
  rv?: number[];
  re?: number;
  rad2?: number;
  bE?: number;
  w0?: number;
  off?: number;
}

interface Row {
  p: THREE.Vector3; s: number; r: number; r0: number; b: number; w2: number;
  sv: number; N: THREE.Vector3; B: THREE.Vector3; T: THREE.Vector3;
}

interface CurveInfo {
  c: THREE.CatmullRomCurve3; n: number; m: number; P: THREE.Vector3[];
  rs: number[]; fr: { normals: THREE.Vector3[]; binormals: THREE.Vector3[]; tangents: THREE.Vector3[] };
  ar: number[];
}

/** curve info enriched with the tube's rows + UV offset (for parentMap of children) */
interface BuiltTube extends CurveInfo {
  rows: Row[];
  off: number;
}

interface Joint {
  s: number; ang: number; size: number; Rp: number; bPar: number; pk: number;
}

interface LeafSpawn {
  p: THREE.Vector3; n: THREE.Vector3; T: THREE.Vector3;
  /** where it came from: tube row, ribbon, branch tip */
  kind?: 'row' | 'rib' | 'tip';
  /** host line + instance, and order along that host (for the first→last ramps) */
  key?: string; k?: number;
}

const GOLDEN = 2.399963229728653;

/** unit vector around axis T at azimuth a (stable reference, so azimuths line up along a host) */
const azDir = (T: THREE.Vector3, a: number): THREE.Vector3 => {
  const ref = Math.abs(T.y) < 0.9 ? new V3(0, 1, 0) : new V3(1, 0, 0);
  const u = new V3().crossVectors(ref, T).normalize();
  const v = new V3().crossVectors(T, u);
  return u.multiplyScalar(Math.cos(a)).addScaledVector(v, Math.sin(a)).normalize();
};

/** one front/back copy of a branch (ghost copies) */
interface Instance {
  m: THREE.Matrix4 | null; s: number; q: THREE.Quaternion | null; u: number;
  dir: THREE.Vector3; pk: number; w: ((p: THREE.Vector3) => THREE.Vector3) | null;
  j: Joint | null;
}

const rng = (seed: number) => {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
};

/** bark->branch mask value from a radius, driven by the "Bark→branch radius" slider */
const mkRFor = (blend: number) => (r: number) => clamp((blend + 0.04 - r) / 0.08);

export class GeometryService {
  islands: UvIsland[] = [];
  lastTrim = false;

  constructor(
    private lines: () => TreeLine[],
    private settings: () => TreeSettings,
    private leafTextures: () => LeafTextureDef[],
    private helpers: { byId: (id: number) => TreeLine | undefined; isFruit: (l: TreeLine) => boolean; isTube: (l: TreeLine) => boolean; isCut: (l: TreeLine) => boolean },
  ) {}

  /** texture coordinates a point of a child's flare would have if it were part of its PARENT's bark (same frame + offset as the parent's own rings) */
  private parentMap(P: Pick<BuiltTube, 'rows' | 'off'>, j0: number, X: number, Y: number, Z: number, nx: number, ny: number, nz: number): number[] {
    const rw = P.rows, j = rw[j0];
    const sX = j.s + ((X - j.p.x) * j.T.x + (Y - j.p.y) * j.T.y + (Z - j.p.z) * j.T.z);
    let k = j0;
    const dr = sX >= rw[k].s ? 1 : -1;
    while (k + dr >= 0 && k + dr < rw.length && Math.abs(rw[k + dr].s - sX) < Math.abs(rw[k].s - sX)) k += dr;
    const q = rw[k], dx = X - q.p.x, dy = Y - q.p.y, dz = Z - q.p.z;
    let x = dx * q.N.x + dy * q.N.y + dz * q.N.z;
    let z = dx * q.B.x + dy * q.B.y + dz * q.B.z;
    const h = Math.hypot(x, z), kk = Math.min(4, q.r / Math.max(h, 1e-4));
    return [
      x * kk + P.off,
      sX + P.off * 3,
      z * kk,
      nx * q.N.x + ny * q.N.y + nz * q.N.z,
      nx * q.T.x + ny * q.T.y + nz * q.T.z,
      nx * q.B.x + ny * q.B.y + nz * q.B.z,
    ];
  }

  /** one tube. jt = collars of children on this copy, base = joint of this tube on its parent, out = leaf spawn list. */
  private tube(g: GeoBucket, gd: GeoBucket, c: THREE.CatmullRomCurve3, rs: number[], off: number, o: { R: () => number; cut: boolean; jt: Joint[] | undefined; base: (Joint & { pi: Pick<BuiltTube, 'rows' | 'off'> | null }) | null; out: LeafSpawn[] }): { off: number; rows: Row[] } {
    const S = this.settings();
    const mkR = mkRFor(S.blend);
    const R = o.R;
    const len = c.getLength(), mr = Math.max(...rs);
    const rad = mr > 0.1 ? 8 : mr > 0.05 ? 6 : 5;
    const n = Math.max(3, Math.ceil(len * 5));
    const fr = c.computeFrenetFrames(n, false);
    const ts = 1 / S.tex;
    const bj = o.base, PI = bj && bj.pi;
    const jn = o.jt && o.jt.length;
    const bump = (s: number, a: number): number => {
      let d = 0;
      for (const J of o.jt || []) {
        const da = Math.atan2(Math.sin(a - J.ang), Math.cos(a - J.ang));
        const sg = Math.max(J.size * 1.5, 0.03);
        d += J.size * 0.9 * S.collar * Math.exp(-(((s - J.s) * (s - J.s)) / (2 * sg * sg)) - (da * da) / 1.28);
      }
      return d;
    };
    let j0 = 0;
    if (PI) {
      let bd = 1e9;
      PI.rows.forEach((q, i) => {
        const dd = Math.abs(q.s - bj!.s);
        if (dd < bd) { bd = dd; j0 = i; }
      });
    }
    /* rows: centre, arc s, textured radius r (with flares), masks, and sv = true surface distance along the profile */
    const rows: Row[] = [];
    let s = 0, pv: THREE.Vector3 | null = null, sv = 0, rp = 0;
    for (let i = 0; i <= n; i++) {
      const p = c.getPoint(i / n);
      if (pv) s += p.distanceTo(pv);
      pv = p;
      const r0 = GeometryService.lerpR(rs, (i / n) * (rs.length - 1));
      let r: number, b: number, w2 = 0;
      if (bj) {
        const Rp = bj.Rp;
        const in0 = Math.min(r0 * 1.1, 0.8 * Rp);
        const ex = Math.min(r0 * 1.8, Rp * 0.92);
        r = s < Rp ? in0 + (ex - in0) * sm(0, 1, s / Rp) : r0 + (ex - r0) * Math.exp(-(s - Rp) / Math.max(0.02, Rp * 0.45));
        const t = sm(0, 1, (s - Rp) / Math.max(0.01, S.jb));
        b = bj.bPar + (mkR(r0) - bj.bPar) * t;
        w2 = 1 - t;
      } else {
        r = S.baseFlare ? r0 * (1 + Math.exp(-s * 5)) : r0;
        b = mkR(r);
      }
      if (i) sv += Math.hypot(s - rows[i - 1].s, r - rp);
      rp = r;
      rows.push({ p, s, r, r0, b, w2, sv, N: fr.normals[i], B: fr.binormals[i], T: fr.tangents[i] });
    }
    /* leaf spawn: hair-thin sections past the joint emit leaves along the bark */
    let acc = R();
    const whorl = S.azMode === 'whorl', WN = Math.max(1, Math.round(S.whorlN || 1));
    const rate = whorl ? S.dens / WN : S.dens;
    let kk = 0, wr = 0;
    for (let i = 1; i <= n; i++) {
      const q = rows[i];
      if (q.r0 <= S.leafR && q.r0 > Math.min(0.006, S.leafR * 0.3) && (!bj || q.s > bj.Rp + q.r0)) {
        acc += rate * (q.s - rows[i - 1].s);
        while (acc >= 1) {
          acc -= 1;
          const angs: number[] = [];
          if (whorl) {
            /* a ring: WN branchlets at the same spot, every other ring rotated half a step */
            for (let j = 0; j < WN; j++) angs.push((wr * Math.PI) / WN + (j * 6.2832) / WN);
            wr++;
          } else if (S.azMode === 'golden') angs.push(kk++ * GOLDEN);
          else angs.push(R() * 6.2832);
          for (const a of angs) {
            const ca = Math.cos(a), sa = Math.sin(a);
            const nx = q.N.x * ca + q.B.x * sa, ny = q.N.y * ca + q.B.y * sa, nz = q.N.z * ca + q.B.z * sa;
            o.out.push({ p: new V3(q.p.x + nx * q.r, q.p.y + ny * q.r, q.p.z + nz * q.r), n: new V3(nx, ny, nz), T: q.T, kind: 'row' });
          }
        }
      }
    }
    /* the tube is cut into BANDS of similar radius; every band is its own UV island */
    const bands: Array<[number, number]> = [];
    if (mr < 0.03) bands.push([0, n]);
    else {
      const ratio = mr < 0.06 ? 2.2 : 1.4;
      let a = 0;
      while (a < n) {
        let b2 = a + 1;
        let lo = Math.min(rows[a].r, rows[b2].r), hi = Math.max(rows[a].r, rows[b2].r);
        while (b2 < n && Math.max(hi, rows[b2 + 1].r) <= ratio * Math.min(lo, rows[b2 + 1].r)) {
          b2++; lo = Math.min(lo, rows[b2].r); hi = Math.max(hi, rows[b2].r);
        }
        bands.push([a, b2]); a = b2;
      }
    }
    const ring = (q: Row, ii: number, svA: number, cm: ConeMap | undefined): void => {
      const { p, s: sq, r, b, w2, N, B: Bn, T } = q;
      for (let j = 0; j <= rad; j++) {
        const a = (j / rad) * 6.2832, ca = Math.cos(a), sa = Math.sin(a);
        const rx = N.x * ca + Bn.x * sa, ry = N.y * ca + Bn.y * sa, rz = N.z * ca + Bn.z * sa;
        let rr = r, nx = rx, ny = ry, nz = rz;
        if (jn) {
          rr += bump(sq, a);
          if (rr > r) {
            /* tilt the normal with the slope of the collar bump */
            const e = 0.004;
            const ds = (bump(sq + e, a) - bump(sq - e, a)) / (2 * e);
            const da = (bump(sq, a + e) - bump(sq, a - e)) / (2 * e) / Math.max(rr, 0.01);
            const px = -N.x * sa + Bn.x * ca, py = -N.y * sa + Bn.y * ca, pz = -N.z * sa + Bn.z * ca;
            nx -= T.x * ds + px * da; ny -= T.y * ds + py * da; nz -= T.z * ds + pz * da;
            const k = 1 / Math.hypot(nx, ny, nz);
            nx *= k; ny *= k; nz *= k;
          }
        }
        const X = p.x + rx * rr, Y = p.y + ry * rr, Z = p.z + rz * rr;
        g.p.push(X, Y, Z); g.n.push(nx, ny, nz);
        /* texture frame: textured radius r (no collar bump), this ROW's arc length sq (flow direction) */
        g.lp.push(r * ca + off, sq + off * 3, r * sa);
        g.ln.push(ca, 0, sa);
        g.b.push(b, 0, w2);
        if (PI && w2 > 0.001) {
          const m = this.parentMap(PI, j0, X, Y, Z, nx, ny, nz);
          g.lp2.push(m[0], m[1], m[2]); g.ln2.push(m[3], m[4], m[5]);
        } else {
          g.lp2.push(r * ca + off, sq + off * 3, r * sa); g.ln2.push(ca, 0, sa);
        }
        g.c.push(1, 1, 1);
        g.uv.push((j / rad) * Math.max(1, Math.round(6.283 * r * ts)), q.sv * ts);
        g.lv.push(...(cm ? coneUV(cm, q.sv - svA, r, a) : [a * r, q.sv - svA])); g.li.push(ii);
      }
    };
    bands.forEach(([a, b2], bk) => {
      const cap = bk === bands.length - 1 && !o.cut;
      const ii = this.islands.length, svA = rows[a].sv;
      const rm = Math.max(...rows.slice(a, b2 + 1).map((q) => q.r));
      const specs = rows.slice(a, b2 + 1).map((q) => ({ r: q.r, v: q.sv - svA }));
      const qE = rows[n], rE = qE.r, svc = qE.sv - svA + rE * 0.8;
      if (cap) specs.push({ r: rE, v: svc });
      const cn = coneFor(specs, rad);
      const cm = cn?.cm;
      const isl: UvIsland = { type: 'tube', g, rad, w: cn ? cn.w : 6.2832 * rm, h: cn ? cn.h : specs[specs.length - 1].v, cap, rings: [], ru: [], rv: [], cone: cm };
      this.islands.push(isl);
      for (let i = a; i <= b2; i++) {
        isl.rings!.push(g.p.length / 3); isl.ru!.push(rows[i].r); isl.rv!.push(rows[i].sv - svA);
        ring(rows[i], ii, svA, cm);
      }
      if (cap) {
        const q = qE, T = q.T;
        const ys = q.s + rE * 0.8 + off * 3;
        isl.rings!.push(g.p.length / 3); isl.ru!.push(rE); isl.rv!.push(svc);
        for (let j = 0; j <= rad; j++) {
          const a2 = (j / rad) * 6.2832, ca = Math.cos(a2), sa = Math.sin(a2);
          g.p.push(q.p.x + T.x * rE * 0.8, q.p.y + T.y * rE * 0.8, q.p.z + T.z * rE * 0.8);
          g.n.push(T.x, T.y, T.z);
          g.lp.push(ca * rE + off, ys, sa * rE); g.ln.push(ca, 0, sa);
          g.lp2.push(ca * rE + off, ys, sa * rE); g.ln2.push(ca, 0, sa);
          g.b.push(q.b, 0, 0); g.c.push(1, 1, 1);
          g.uv.push((j / rad) * Math.max(1, Math.round(6.283 * rE * ts)), (q.sv + rE * 0.8) * ts);
          g.lv.push(...(cm ? coneUV(cm, svc, rE, a2) : [a2 * rE, svc])); g.li.push(ii);
        }
      }
      for (let t = 0; t < isl.rings!.length - 1; t++) {
        for (let j = 0; j < rad; j++) {
          const A0 = isl.rings![t] + j, B0 = isl.rings![t + 1] + j;
          g.i.push(A0, A0 + 1, B0, B0, A0 + 1, B0 + 1);
        }
      }
    });
    if (o.cut) {
      const q = rows[n], { p, N, B: Bn, T } = q;
      const re = q.r * 0.985, b0 = gd.p.length / 3, kb = this.islands.length;
      this.islands.push({ type: 'cap', w: 2 * re, h: 2 * re, re, rad, bE: q.b });
      for (const [rr, cu] of [[re, 0], [re * 0.86, 1]] as Array<[number, number]>) {
        for (let j = 0; j <= rad; j++) {
          const a = (j / rad) * 6.2832, x = Math.cos(a) * rr, z = Math.sin(a) * rr;
          const nx = N.x * x + Bn.x * z, ny = N.y * x + Bn.y * z, nz = N.z * x + Bn.z * z;
          gd.p.push(p.x + nx, p.y + ny, p.z + nz);
          gd.n.push(T.x, T.y, T.z);
          gd.lp.push(x, 0, z); gd.ln.push(0, 1, 0);
          gd.lp2.push(x, 0, z); gd.ln2.push(0, 1, 0);
          gd.b.push(q.b, cu, 0); gd.c.push(1, 1, 1);
          gd.uv.push(0.5 + x / 0.14, 0.5 + z / 0.14);
          gd.lv.push(x + re, z + re); gd.li.push(kb);
        }
      }
      const ci = b0 + 2 * (rad + 1);
      gd.p.push(p.x, p.y, p.z); gd.n.push(T.x, T.y, T.z);
      gd.lp.push(0, 0, 0); gd.ln.push(0, 1, 0);
      gd.lp2.push(0, 0, 0); gd.ln2.push(0, 1, 0);
      gd.b.push(q.b, 1, 0); gd.c.push(1, 1, 1);
      gd.uv.push(0.5, 0.5); gd.lv.push(re, re); gd.li.push(kb);
      for (let j = 0; j < rad; j++) {
        const a = b0 + j, b = a + rad + 1;
        gd.i.push(a, a + 1, b, a + 1, b + 1, b);
        const a2 = b0 + rad + 1 + j;
        gd.i.push(a2, a2 + 1, ci);
      }
    }
    return { off, rows };
  }

  /** FRUIT = lathe around the line through its dots, closed at both ends, one texture wrapped over the whole thing */
  private fruit(g: GeoBucket, c: THREE.CatmullRomCurve3, rs: number[]): void {
    const m = rs.length, len = c.getLength(), rmax = Math.max(...rs);
    const rad = rmax > 0.05 ? 14 : rmax > 0.025 ? 10 : 8;
    const N = clamp(Math.ceil(len / Math.max(rmax, 0.012) * 1.5), 5, 10);
    const fr = c.computeFrenetFrames(N, false);
    const rr = (u: number) => GeometryService.smoothR(rs, u * (m - 1));
    const rows: Array<{ p: THREE.Vector3; r: number; N: THREE.Vector3; B: THREE.Vector3; T: THREE.Vector3; end: number }> = [];
    const p0 = c.getPoint(0), pe = c.getPoint(1);
    const T0 = fr.tangents[0], Te = fr.tangents[N];
    const r0 = rr(0), re = rr(1);
    rows.push({ p: p0.clone().addScaledVector(T0, -r0 * 0.35), r: 0, N: fr.normals[0], B: fr.binormals[0], T: T0, end: -1 });
    for (let i = 0; i <= N; i++) rows.push({ p: c.getPoint(i / N), r: rr(i / N), N: fr.normals[i], B: fr.binormals[i], T: fr.tangents[i], end: 0 });
    for (let k = 1; k <= 3; k++) {
      const th = (k / 3) * 1.5708;
      rows.push({ p: pe.clone().addScaledVector(Te, re * 0.8 * Math.sin(th)), r: k === 3 ? 0 : re * Math.cos(th), N: fr.normals[N], B: fr.binormals[N], T: Te, end: k === 3 ? 1 : 0 });
    }
    const Rn = rows.length;
    const P = rows.map((q) => {
      const a: THREE.Vector3[] = [];
      for (let j = 0; j <= rad; j++) {
        const an = (j / rad) * 6.2832, ca = Math.cos(an), sa = Math.sin(an);
        a.push(new V3(q.p.x + (q.N.x * ca + q.B.x * sa) * q.r, q.p.y + (q.N.y * ca + q.B.y * sa) * q.r, q.p.z + (q.N.z * ca + q.B.z * sa) * q.r));
      }
      return a;
    });
    const ts2 = [0];
    for (let i = 1; i < Rn; i++) ts2.push(ts2[i - 1] + rows[i].p.distanceTo(rows[i - 1].p));
    const tot = ts2[Rn - 1] || 1;
    const base = g.p.length / 3;
    for (let i = 0; i < Rn; i++) {
      for (let j = 0; j <= rad; j++) {
        const jj = j % rad;
        const du = P[Math.min(i + 1, Rn - 1)][j].clone().sub(P[Math.max(i - 1, 0)][j]);
        const dv = P[i][(jj + 1) % rad].clone().sub(P[i][(jj + rad - 1) % rad]);
        const n = dv.cross(du);
        if (n.lengthSq() < 1e-12) n.copy(rows[i].T).multiplyScalar(rows[i].end < 0 ? -1 : 1);
        n.normalize();
        g.p.push(P[i][j].x, P[i][j].y, P[i][j].z);
        g.n.push(n.x, n.y, n.z);
        g.uv.push(j / rad, 1 - ts2[i] / tot);
        g.c.push(1, 1, 1);
        g.lp.push(0, 0, 0); g.ln.push(0, 0, 1); g.b.push(0, 0, 0);
      }
    }
    for (let i = 0; i < Rn - 1; i++) {
      for (let j = 0; j < rad; j++) {
        const a = base + i * (rad + 1) + j, b = a + rad + 1;
        g.i.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
  }

  /** flat ribbon for plane-shape lines */
  private ribbon(g: GeoBucket, c: THREE.CatmullRomCurve3, w0: number, fa: number, off: number): void {
    const S = this.settings();
    const len = c.getLength(), n = Math.max(2, Math.ceil(len * 6));
    const fr = c.computeFrenetFrames(n, false);
    const base = g.p.length / 3;
    const ts = 1 / S.tex;
    let s = 0, pv: THREE.Vector3 | null = null;
    const rows: Array<[THREE.Vector3, THREE.Vector3, number, THREE.Vector3, number]> = [];
    for (let i = 0; i <= n; i++) {
      const p = c.getPoint(i / n);
      if (pv) s += p.distanceTo(pv);
      pv = p;
      const w = w0 * (1 - (0.6 * i) / n);
      const D = fa ? fr.binormals[i] : fr.normals[i];
      const nr = D.clone().cross(fr.tangents[i]).normalize();
      rows.push([p, D, w, nr, s]);
    }
    for (const side of [1, -1]) {
      const ii = this.islands.length;
      this.islands.push({ type: 'rib', w: 2 * w0, h: len, w0, off });
      for (const [p, D, w, nr, sr] of rows) {
        for (const e of [-1, 1]) {
          g.p.push(p.x + D.x * w * e, p.y + D.y * w * e, p.z + D.z * w * e);
          g.n.push(nr.x * side, nr.y * side, nr.z * side);
          g.lp.push(e * w + off, sr + off * 3, 0); g.ln.push(0, 0, 1);
          g.b.push(1, 0, 0); g.c.push(1, 1, 1);
          g.uv.push((e + 1) * w * ts, sr * ts);
          g.lv.push(e * w + w0, sr); g.li.push(ii);
        }
      }
    }
    const h = (n + 1) * 2;
    for (let side = 0; side < 2; side++) {
      for (let i = 0; i < n; i++) {
        const a = base + side * h + i * 2;
        if (side) g.i.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
        else g.i.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
  }

  /** full mesh build: {A,B,D,F,C} buckets = wood, ribbons, cut ends, fruit, leaves-per-texture */
  build(): { A: GeoBucket; B: GeoBucket; D: GeoBucket; F: GeoBucket; C: GeoBucket[] } {
    this.islands = [];
    const S = this.settings();
    const L = this.lines();
    /* re-seed per build (like the original): slider-triggered rebuilds regenerate the identical tree */
    const R = rng(6872);
    const A = mkBucket(), B = mkBucket(), D = mkBucket(), Fg = mkBucket();
    const C = this.leafTextures().map(() => mkBucket());
    const cv: Record<number, CurveInfo> = {};
    const ins: Record<number, Instance[]> = {};
    const jt: Record<string, Joint[][]> = {};
    const leaves: LeafSpawn[] = [];
    /* host filter: depth (trunk = 0) and terminal lines */
    const byId: Record<number, TreeLine> = {};
    L.forEach((l) => { byId[l.id] = l; });
    const depthOf = (l: TreeLine): number => {
      let d = 0, q: TreeLine | undefined = l;
      while (q && q.parent && d < 64) { q = byId[q.parent]; d++; }
      return d;
    };
    const hostOk = (l: TreeLine, kind: LeafSpawn['kind']): boolean => {
      switch (S.hostMode) {
        case 'tips': return kind === 'tip';
        case 'depth': { const d = depthOf(l); return d >= S.hostDMin && d <= S.hostDMax; }
        case 'line': return l.id === S.hostLine;
        default: return true;
      }
    };
    const addSp = (l: TreeLine, ki: number, sp: LeafSpawn): void => {
      if (!hostOk(l, sp.kind)) return;
      sp.key = l.id + ':' + ki;
      leaves.push(sp);
    };
    const azOf = (k: number): number => {
      if (S.azMode === 'golden') return k * GOLDEN;
      if (S.azMode === 'whorl') { const N = Math.max(1, Math.round(S.whorlN || 1)); return ((k % N) * 6.2832) / N + (Math.floor(k / N) * Math.PI) / N; }
      return R() * 6.2832;
    };
    const col = [new THREE.Color(S.c1), new THREE.Color(S.c2)];
    const helpers = this.helpers;

    /* pass 1: 3D curves + frames */
    L.forEach((l) => {
      if (l.pts.length < 2) return;
      const P = l.pts.map((p) => new V3(p.x, p.y, p.z || 0));
      const c = new THREE.CatmullRomCurve3(P, false, 'centripetal');
      const n = Math.max(3, Math.ceil(c.getLength() * 5));
      cv[l.id] = { c, n, m: P.length, P, rs: l.pts.map((p) => p.r), fr: c.computeFrenetFrames(n, false), ar: c.getLengths(n) };
    });

    /* a joint = where a child leaves its parent: arc position, azimuth, size, parent radius + bark mask */
    const mkR = mkRFor(S.blend);
    const joint = (pid: number, u: number, dir: THREE.Vector3, size: number, ps: number, pk: number): Joint | null => {
      const F = cv[pid];
      if (!F) return null;
      const i = clamp(Math.round(u * F.n), 0, F.n);
      const Rp = GeometryService.lerpR(F.rs, u * (F.rs.length - 1)) * ps;
      const J: Joint = { s: F.ar[i] * ps, ang: Math.atan2(dir.dot(F.fr.binormals[i]), dir.dot(F.fr.normals[i])), size, Rp, bPar: mkR(Rp), pk };
      ((jt[pid] || (jt[pid] = []))[pk] || (jt[pid][pk] = [])).push(J);
      return J;
    };

    /* pass 2: instances (main + optional side copies) and their joints */
    const ghosts = (l: TreeLine, pl: TreeLine): Instance[] => {
      const o: Instance[] = [];
      const F = cv[pl.id], E = cv[l.id];
      if (!S.ghost || helpers.isCut(l) || helpers.isFruit(l) || pl.pts.length < 2 || !F) return o;
      const pc = F.c, prs = F.rs, len = pc.getLength();
      const u = clamp(l.pt / (F.m - 1));
      const r0 = l.pts[0].r, v = S.vary as number;
      const d0 = E.P[1].clone().sub(E.P[0]);
      const A0 = pc.getPoint(u);
      /* every copy gets its OWN orientation: azimuth at the trunk, height shift, pitch, roll, size, progressive bend */
      for (const g of [1, -1]) {
        const th = g * 1.57 + (R() - 0.5) * 2 * 0.6 * v;
        const dz = g * 0.03 * (0.5 + v) + (R() - 0.5) * 0.1 * v;
        const u2 = clamp(u + dz / len);
        const A2 = pc.getPoint(u2);
        const ax = pc.getTangent(u2).normalize();
        const s = Math.max(0.45, Math.min(1 - 0.35 * v * R(), 0.85 * GeometryService.lerpR(prs, u2 * (F.m - 1)) / r0));
        const q1 = new THREE.Quaternion().setFromAxisAngle(ax, th);
        const d1 = d0.clone().applyQuaternion(q1).normalize();
        const qr = new THREE.Quaternion().setFromAxisAngle(d1, (R() - 0.5) * 2 * 0.9 * v);
        const hz = d1.clone().addScaledVector(ax, -d1.dot(ax));
        if (hz.lengthSq() < 1e-6) hz.set(1, 0, 0).addScaledVector(ax, -ax.x);
        hz.normalize();
        const pa = new V3().crossVectors(ax, hz).normalize();
        const qp = new THREE.Quaternion().setFromAxisAngle(pa, (R() - 0.5) * 2 * 0.45 * v);
        const q = qp.multiply(qr).multiply(q1);
        const kap = (R() - 0.5) * 2 * 0.3 * v;
        const m = new THREE.Matrix4().compose(A2, q, new V3(s, s, s)).multiply(new THREE.Matrix4().makeTranslation(-A0.x, -A0.y, -A0.z));
        const w = Math.abs(kap) > 0.01
          ? (p: THREE.Vector3) => {
              const d = p.clone().sub(A2);
              const L2 = d.length();
              return d.applyAxisAngle(pa, kap * L2).add(A2);
            }
          : null;
        o.push({ m, s, q, u: u2, dir: d0.clone().applyQuaternion(q), pk: 0, w, j: null });
      }
      return o;
    };

    for (const l of L) {
      if (l.pts.length < 2) continue;
      const pl = l.parent ? helpers.byId(l.parent) : undefined;
      const F = cv[l.id];
      const pm = pl && cv[pl.id] ? cv[pl.id].m : 1;
      const d0 = F.P[1].clone().sub(F.P[0]);
      const u0 = pl ? l.pt / (pm - 1) : 0;
      /* copies of a deeper branch are rigid copies of their parent's copy; only root branches get front/back copies */
      let list: Instance[];
      if (!pl) list = [{ m: null, s: 1, q: null, u: u0, dir: d0.clone(), pk: 0, w: null, j: null }];
      else if (pl.parent && ins[pl.id]) list = ins[pl.id].map((o, k) => ({ ...o, u: u0, dir: d0.clone(), pk: k, j: null }));
      else list = [{ m: null, s: 1, q: null, u: u0, dir: d0.clone(), pk: 0, w: null, j: null }, ...ghosts(l, pl).map((o) => ({ ...o, pk: 0 }))];
      list.forEach((o) => {
        const ps = pl && pl.parent && ins[pl.id] ? ins[pl.id][o.pk].s : 1;
        o.j = pl && cv[pl.id] ? joint(pl.id, o.u, o.dir, l.pts[0].r * o.s, ps, o.pk) : null;
      });
      ins[l.id] = list;
    }

    /* pass 3: meshes */
    const TI: Record<number, Array<{ off: number; rows: Row[] } | null>> = {};
    for (const l of L) {
      if (l.pts.length < 2) continue;
      const F = cv[l.id];
      TI[l.id] = [];
      ins[l.id].forEach((o, ki) => {
        const c = o.m
          ? new THREE.CatmullRomCurve3(
              F.P.map((q) => {
                const v = q.clone().applyMatrix4(o.m!);
                return o.w ? o.w(v) : v;
              }),
              false,
              'centripetal',
            )
          : F.c;
        const rs = l.pts.map((p) => p.r * o.s);
        if (helpers.isFruit(l)) { this.fruit(Fg, c, rs); return; }
        if (!helpers.isTube(l)) {
          const w = clamp(l.pts[0].r * 1.8, 0.025, 0.07) * o.s;
          const cnt = Math.round(c.getLength() * S.dens);
          this.ribbon(B, c, w, 0, R() * 9);
          this.ribbon(B, c, w, 1, R() * 9);
          for (let k = 0; k < cnt; k++) {
            const t = 0.2 + (0.8 * (k + 1)) / cnt;
            const T = c.getTangent(t);
            const n = new V3(R() - 0.5, R() - 0.5, R() - 0.5);
            n.addScaledVector(T, -n.dot(T)).normalize();
            if (S.azMode !== 'random') n.copy(azDir(T, azOf(k)));
            addSp(l, ki, { p: c.getPoint(t), n, T, kind: 'rib' });
          }
          return;
        }
        const loc: LeafSpawn[] = [];
        const bj = o.j ? { ...o.j, pi: l.parent && TI[l.parent] ? TI[l.parent][o.j.pk] : null } : null;
        TI[l.id][ki] = this.tube(A, D, c, rs, R() * 5, { R, cut: helpers.isCut(l) && !o.m, jt: jt[l.id] && jt[l.id][ki], base: bj, out: loc });
        loc.forEach((sp) => addSp(l, ki, sp));
        if (!helpers.isCut(l) && l.pts[l.pts.length - 1].r * o.s < 0.03) {
          const p = c.getPoint(1), T = c.getTangent(1);
          for (let k = 0; k < Math.round(S.dens / 3); k++) {
            const n = new V3(R() - 0.5, R() - 0.5, R() - 0.5);
            n.addScaledVector(T, -n.dot(T)).normalize();
            if (S.azMode !== 'random') n.copy(azDir(T, azOf(k)));
            n.multiplyScalar(0.9).addScaledVector(T, 0.5).normalize();
            addSp(l, ki, { p, n, T, kind: 'tip' });
          }
        }
      });
    }

    const gt = (g: GeoBucket) => g.i.length / 3;
    const LT = this.leafTextures();
    /* tris per card: (cols-1) * (rows-1) * 2, cols = 3 when folded, rows = 4 when pinched */
    const tpl = LT.length ? LT.reduce((a, t) => a + (t.fold ? 2 : 1) * (t.pinch ? 3 : 1) * 2, 0) / LT.length : 2;
    const max = S.cap ? Math.max(0, Math.floor(((S.capN as number) - gt(A) - gt(B) - gt(D) - gt(Fg)) / tpl)) : 1e9;
    /* order along each host, for the first→last ramps */
    const cnt: Record<string, number> = {};
    for (const o of leaves) { const k = o.key as string; o.k = cnt[k] = (cnt[k] ?? -1) + 1; }
    const lr = (a: number, b: number, u: number): number => a + (b - a) * u;
    const keep = leaves.length > max ? max / leaves.length : 1;
    this.lastTrim = keep < 1;
    /* crown centre, for the softened (volume) normals */
    const cen = new V3();
    for (const o of leaves) cen.add(o.p);
    if (leaves.length) cen.divideScalar(leaves.length);
    const soft = clamp(S.nSoft ?? 0.6, 0, 1);

    /* leaf = textured quad pivoting on its anchor; grows along the parent surface normal, then random tilt + roll */
    for (const o of leaves) {
      if (keep < 1 && R() > keep) continue;
      const t = LT[(R() * LT.length) | 0];
      if (!t) continue;
      const g = C[LT.indexOf(t)];
      const T = o.T;
      const tot = cnt[o.key as string] as number;
      const ru = tot > 1 ? (o.k as number) / (tot - 1) : 0;
      let n = o.n;
      const pitch = lr(S.pitchFrom, S.pitchTo, ru);
      if (pitch !== 0) {
        /* pitch: turn the growth direction from the surface normal toward the host's axis */
        const tp = T.clone().addScaledVector(n, -T.dot(n));
        if (tp.lengthSq() > 1e-8) { const a = (pitch * Math.PI) / 180; n = n.clone().multiplyScalar(Math.cos(a)).addScaledVector(tp.normalize(), Math.sin(a)).normalize(); }
      }
      const t1 = T.clone().addScaledVector(n, -T.dot(n));
      if (t1.lengthSq() < 1e-6) t1.set(1, 0, 0).addScaledVector(n, -n.x);
      t1.normalize();
      const t2 = new V3().crossVectors(n, t1);
      const tl = (S.tilt * Math.PI / 180) * R(), ph = R() * 6.2832;
      const d = n.clone().multiplyScalar(Math.cos(tl)).addScaledVector(t1, Math.sin(tl) * Math.cos(ph)).addScaledVector(t2, Math.sin(tl) * Math.sin(ph)).normalize();
      const droop = (lr(S.droopFrom, S.droopTo, ru) * Math.PI) / 180;
      if (droop !== 0) {
        /* droop: rigid tilt of the whole flat card toward the ground (no extra geometry) */
        const ax = new V3().crossVectors(d, new V3(0, 1, 0));
        if (ax.lengthSq() > 1e-6) { ax.normalize(); d.applyAxisAngle(ax, new V3().crossVectors(ax, d).y < 0 ? droop : -droop); }
      }
      let f = new V3().crossVectors(d, t1);
      if (f.lengthSq() < 1e-6) f.crossVectors(d, t2);
      f.normalize();
      const ro = (S.roll * Math.PI / 180) * (R() * 2 - 1) + t.rot * Math.PI / 180;
      /* twist the card about its growth axis d. The cross product must be taken BEFORE f is scaled:
         scaling f first made the sin term shrink by cos, so the twist saturated at 45° and flipped at ±90°. */
      const fd = new V3().crossVectors(d, f);
      f.multiplyScalar(Math.cos(ro)).addScaledVector(fd, Math.sin(ro)).normalize();
      const sd = new V3().crossVectors(f, d).normalize();
      const sz = S.leaf * t.sc * (0.7 + R() * 0.6) * lr(S.scFrom, S.scTo, ru);
      const W = (sz * t.img.width) / t.img.height;
      const [cx0, cy0, cx1, cy1] = opaqueBox(t.img);
      const mirror = R() < 0.5;
      /* card = the opaque part of the image only; mirroring flips the image about the anchor */
      const ua = (cx0 - t.ax) * W, ub = (cx1 - t.ax) * W;
      const u0 = mirror ? -ub : ua, u1 = mirror ? -ua : ub;
      const uL = mirror ? cx1 : cx0, uR = mirror ? cx0 : cx1;
      const v0 = (cy0 - t.ay) * sz, v1 = (cy1 - t.ay) * sz;
      /* softened normal: card normal blended toward "outward from the crown axis + a bit up".
         The card's front (winding + normal) is the side that faces outward, so the blend never cancels. */
      const ns = new V3(o.p.x - cen.x, 0, o.p.z - cen.z);
      if (ns.lengthSq() < 1e-8) ns.set(o.n.x, 0, o.n.z);
      if (ns.lengthSq() < 1e-8) ns.set(0, 1, 0); else { ns.normalize(); ns.y = 0.4; ns.normalize(); }
      const fr = f.dot(ns) < 0 ? -1 : 1;
      const sn = (v: THREE.Vector3): THREE.Vector3 => v.clone().multiplyScalar(fr).lerp(ns, soft).normalize();
      const b0 = g.p.length / 3;
      const cc = col[0].clone().lerp(col[1], R()).multiplyScalar(0.85 + R() * 0.3);
      const sh = [0.6, 1, 1, 1.15];
      const px = o.p.x - n.x * 0.004, py = o.p.y - n.y * 0.004, pz = o.p.z - n.z * 0.004;
      const fold = ((t.fold || 0) * Math.PI) / 180, pinch = ((t.pinch || 0) * Math.PI) / 180;
      if (fold !== 0 || pinch !== 0) {
        /* grid card. fold hinges the halves on the centre line (3 columns), pinch bends the card along its length
           (4 rows, so the curve is not blocky). both 0 = the flat 2-tri quad below. */
        const cols = fold !== 0 ? 3 : 2, rows = pinch !== 0 ? 4 : 2;
        const cf = Math.cos(fold), sf = Math.sin(fold);
        const Wc = (cx1 - cx0) * W;
        const uc = ((mirror ? t.ax - (cx0 + cx1) / 2 : (cx0 + cx1) / 2 - t.ax)) * W;
        const len = v1 - v0, kb = pinch / Math.max(v1, 1e-6);
        for (let r = 0; r < rows; r++) {
          const v = v0 + (len * r) / (rows - 1);
          /* bend starts at the anchor (v = 0): below it the card stays straight */
          const a = pinch !== 0 && v > 0 ? kb * v : 0;
          const ca = Math.cos(a), sa = Math.sin(a);
          const along = a !== 0 ? sa / kb : v, out = a !== 0 ? (1 - ca) / kb : 0;
          /* row frame: growth axis d_r and front f_r */
          const fr_ = f.clone().multiplyScalar(ca).addScaledVector(d, -sa);
          const nl = sn(fr_.clone().multiplyScalar(cf).addScaledVector(sd, sf)), nr = sn(fr_.clone().multiplyScalar(cf).addScaledVector(sd, -sf)), nc = sn(fr_);
          for (let c = 0; c < cols; c++) {
            const hh = (c / (cols - 1) - 0.5) * Wc;
            const u = uc + hh * cf, z = Math.abs(hh) * sf;
            g.p.push(
              px + sd.x * u + d.x * along + f.x * out + fr_.x * z,
              py + sd.y * u + d.y * along + f.y * out + fr_.y * z,
              pz + sd.z * u + d.z * along + f.z * out + fr_.z * z,
            );
            const nn = c === 0 ? nl : c === cols - 1 ? nr : nc;
            g.n.push(nn.x, nn.y, nn.z);
            const sc = (0.6 + (1.15 - 0.6) * (c / (cols - 1))) * (1 - r / (rows - 1)) + r / (rows - 1);
            g.c.push(cc.r * sc, cc.g * sc, cc.b * sc);
            g.lp.push(0, 0, 0); g.ln.push(0, 0, 1); g.b.push(0, 0, 0);
            g.uv.push(uL + (uR - uL) * (c / (cols - 1)), cy0 + (cy1 - cy0) * (r / (rows - 1)));
          }
        }
        /* (0,1,3) winds toward -f, so the front-facing side (fr = +1) needs the reversed order */
        for (let r = 0; r < rows - 1; r++) {
          for (let c = 0; c < cols - 1; c++) {
            const a = b0 + r * cols + c, b = a + 1, c2 = a + cols, d2 = c2 + 1;
            if (fr > 0) g.i.push(a, c2, b, b, c2, d2); else g.i.push(a, b, c2, b, d2, c2);
          }
        }
        continue;
      }
      const nf = sn(f);
      [[u0, v0, uL, cy0], [u0, v1, uL, cy1], [u1, v1, uR, cy1], [u1, v0, uR, cy0]].forEach((q, k) => {
        g.p.push(px + sd.x * q[0] + d.x * q[1], py + sd.y * q[0] + d.y * q[1], pz + sd.z * q[0] + d.z * q[1]);
        g.n.push(nf.x, nf.y, nf.z);
        g.c.push(cc.r * sh[k], cc.g * sh[k], cc.b * sh[k]);
        g.lp.push(0, 0, 0); g.ln.push(0, 0, 1); g.b.push(0, 0, 0);
        g.uv.push(q[2], q[3]);
      });
      if (fr > 0) g.i.push(b0, b0 + 1, b0 + 2, b0, b0 + 2, b0 + 3); else g.i.push(b0, b0 + 2, b0 + 1, b0, b0 + 3, b0 + 2);
    }
    return { A, B, D, F: Fg, C };
  }

  static curve2(p: TreeLine): THREE.CatmullRomCurve3 {
    return new THREE.CatmullRomCurve3(
      p.pts.map((a) => new V3(a.x, a.y, a.z || 0)),
      false,
      'centripetal',
    );
  }

  static lerpR(rs: number[], f: number): number {
    return lerpRu(rs, f);
  }

  /** smooth radius profile through the dots (Catmull-Rom): fruit are shaped by their dots */
  static smoothR(rs: number[], f: number): number {
    return smoothRu(rs, f);
  }
}
