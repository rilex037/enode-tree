import * as THREE from 'three';
import type { TreeLine, TreeSettings, LeafTexture } from '@/types/tree';
import { isTube, isFruit, isCut, byId, curve2 } from '@/model/treeOps';
import { clamp, sm, lerpR, smoothR, rng } from '@/utils/math';

export const V3 = THREE.Vector3;
export const BUD = 10000;

/** Growable interleaved vertex soup for one draw batch (POC mk()). */
export interface Batch {
  p: number[]; // position
  n: number[]; // normal
  lp: number[]; // local triplanar frame pos
  ln: number[]; // local triplanar frame normal
  lp2: number[]; // parent frame pos
  ln2: number[]; // parent frame normal
  b: number[]; // masks x=bark->branch y=sawn z=parent weight
  c: number[]; // vertex colour
  uv: number[];
  lv: number[]; // island-local metres (x, y)
  li: number[]; // island index per vertex
  i: number[]; // indices
}

export const mk = (): Batch => ({ p: [], n: [], lp: [], ln: [], lp2: [], ln2: [], b: [], c: [], uv: [], lv: [], li: [], i: [] });

/** UV island of the current build: one per tube BAND / ribbon strip / sawn cap. */
export interface Island {
  type: 'tube' | 'cap' | 'rib';
  g?: Batch;
  rad?: number;
  w: number;
  h: number;
  cap?: boolean;
  rings?: number[];
  ru?: number[];
  rv?: number[];
  re?: number;
  bE?: number;
  w0?: number;
  off?: number;
}

export interface Joint {
  s: number;
  ang: number;
  size: number;
  Rp: number;
  bPar: number;
  pk: number;
}

export interface TubeBase extends Joint {
  pi: { rows: TubeRow[]; off: number } | null;
}

export interface TubeRow {
  p: THREE.Vector3;
  s: number;
  r: number;
  r0: number;
  b: number;
  w2: number;
  sv: number;
  N: THREE.Vector3;
  B: THREE.Vector3;
  T: THREE.Vector3;
}

export interface LeafSpawn {
  p: THREE.Vector3;
  n: THREE.Vector3;
  T: THREE.Vector3;
}

const mkR = (S: TreeSettings) => (r: number) => clamp((S.blend + 0.04 - r) / 0.08);

/**
 * The texture coordinates a point of a child's flare would have if it were part of
 * its PARENT's bark (same frame + offset as the parent's own rings).
 */
function parentMap(
  P: { rows: TubeRow[]; off: number },
  j0: number,
  X: number,
  Y: number,
  Z: number,
  nx: number,
  ny: number,
  nz: number,
): [number, number, number, number, number, number] {
  const rw = P.rows,
    j = rw[j0],
    sX = j.s + (X - j.p.x) * j.T.x + (Y - j.p.y) * j.T.y + (Z - j.p.z) * j.T.z;
  let k = j0;
  const dr = sX >= rw[k].s ? 1 : -1;
  while (k + dr >= 0 && k + dr < rw.length && Math.abs(rw[k + dr].s - sX) < Math.abs(rw[k].s - sX)) k += dr;
  const q = rw[k],
    dx = X - q.p.x,
    dy = Y - q.p.y,
    dz = Z - q.p.z;
  const x = dx * q.N.x + dy * q.N.y + dz * q.N.z,
    z = dx * q.B.x + dy * q.B.y + dz * q.B.z;
  const h = Math.hypot(x, z),
    kk = Math.min(4, q.r / Math.max(h, 1e-4));
  return [
    x * kk + P.off,
    sX + P.off * 3,
    z * kk,
    nx * q.N.x + ny * q.N.y + nz * q.N.z,
    nx * q.T.x + ny * q.T.y + nz * q.T.z,
    nx * q.B.x + ny * q.B.y + nz * q.B.z,
  ];
}

/**
 * One tube. o={R,cut,jt,base,out}: jt = collars of children on this copy,
 * base = joint of this tube on its parent (+ .pi = the parent copy's rows),
 * out = leaf spawn list.
 * The tube is cut into BANDS of similar radius; every band is its own UV island,
 * so a tapering trunk no longer reserves the width of its root flare along its whole length.
 */
function tube(
  g: Batch,
  gd: Batch,
  c: THREE.CatmullRomCurve3,
  rs: number[],
  off: number,
  o: {
    R: () => number;
    cut: boolean;
    jt: Joint[] | undefined;
    base: TubeBase | null;
    out: LeafSpawn[];
  },
  S: TreeSettings,
): { off: number; rows: TubeRow[] } {
  const R = o.R,
    len = c.getLength(),
    mr = Math.max(...rs),
    rad = mr > 0.1 ? 8 : mr > 0.05 ? 6 : 5,
    n = Math.max(3, Math.ceil(len * 5)),
    fr = c.computeFrenetFrames(n, false),
    ts = 1 / S.tex,
    bj = o.base,
    PI = bj && bj.pi;
  const jn = o.jt && o.jt.length;
  const bump = (s: number, a: number): number => {
    let d = 0;
    for (const J of o.jt!) {
      const da = Math.atan2(Math.sin(a - J.ang), Math.cos(a - J.ang)),
        sg = Math.max(J.size * 1.5, 0.03);
      d += J.size * 0.9 * S.collar * Math.exp(-((s - J.s) * (s - J.s)) / (2 * sg * sg) - (da * da) / 1.28);
    }
    return d;
  };
  let j0 = 0;
  if (PI) {
    let bd = 1e9;
    PI.rows.forEach((q, i) => {
      const dd = Math.abs(q.s - bj!.s);
      if (dd < bd) {
        bd = dd;
        j0 = i;
      }
    });
  }
  /* rows: centre, arc s, textured radius r (with flares), masks, and sv = true
     surface distance along the profile (the island's v: keeps texel density even on a flare) */
  const rows: TubeRow[] = [];
  let s = 0,
    pv: THREE.Vector3 | undefined,
    sv = 0,
    rp = 0;
  const mR = mkR(S);
  for (let i = 0; i <= n; i++) {
    const p = c.getPoint(i / n);
    if (pv) s += p.distanceTo(pv);
    pv = p;
    const r0 = lerpR(rs, (i / n) * (rs.length - 1));
    let r: number, b: number, w2 = 0;
    if (bj) {
      const Rp = bj.Rp,
        in0 = Math.min(r0 * 1.1, 0.8 * Rp),
        ex = Math.min(r0 * 1.8, Rp * 0.92);
      r = s < Rp ? in0 + (ex - in0) * sm(0, 1, s / Rp) : r0 + (ex - r0) * Math.exp(-(s - Rp) / Math.max(0.02, Rp * 0.45));
      const t = sm(0, 1, (s - Rp) / Math.max(0.01, S.jb));
      b = bj.bPar + (mR(r0) - bj.bPar) * t;
      w2 = 1 - t;
    } else {
      r = r0 * (1 + Math.exp(-s * 5));
      b = mR(r0);
    }
    if (i) sv += Math.hypot(s - rows[i - 1].s, r - rp);
    rp = r;
    rows.push({ p, s, r, r0, b, w2, sv, N: fr.normals[i], B: fr.binormals[i], T: fr.tangents[i] });
  }
  let acc = R();
  for (let i = 1; i <= n; i++) {
    const q = rows[i];
    if (q.r0 <= S.leafR && q.r0 > 0.006 && (!bj || q.s > bj.Rp + q.r0)) {
      acc += S.dens * (q.s - rows[i - 1].s);
      while (acc >= 1) {
        acc -= 1;
        const a = R() * 6.2832,
          ca = Math.cos(a),
          sa = Math.sin(a),
          nx = q.N.x * ca + q.B.x * sa,
          ny = q.N.y * ca + q.B.y * sa,
          nz = q.N.z * ca + q.B.z * sa;
        o.out.push({
          p: new V3(q.p.x + nx * q.r, q.p.y + ny * q.r, q.p.z + nz * q.r),
          n: new V3(nx, ny, nz),
          T: q.T,
        });
      }
    }
  }
  const bands: [number, number][] = [];
  if (mr < 0.03) bands.push([0, n]);
  else {
    const ratio = mr < 0.06 ? 2.2 : 1.4;
    let a = 0;
    while (a < n) {
      let b2 = a + 1,
        lo = Math.min(rows[a].r, rows[b2].r),
        hi = Math.max(rows[a].r, rows[b2].r);
      while (b2 < n && Math.max(hi, rows[b2 + 1].r) <= ratio * Math.min(lo, rows[b2 + 1].r)) {
        b2++;
        lo = Math.min(lo, rows[b2].r);
        hi = Math.max(hi, rows[b2].r);
      }
      bands.push([a, b2]);
      a = b2;
    }
  }
  const ring = (q: TubeRow, ii: number, svA: number): void => {
    const { p, s: qs, r, b, w2, N, B: Bn, T } = q;
    for (let j = 0; j <= rad; j++) {
      const a = (j / rad) * 6.2832,
        ca = Math.cos(a),
        sa = Math.sin(a),
        rx = N.x * ca + Bn.x * sa,
        ry = N.y * ca + Bn.y * sa,
        rz = N.z * ca + Bn.z * sa;
      let rr = r,
        nx = rx,
        ny = ry,
        nz = rz;
      if (jn) {
        rr += bump(qs, a);
        if (rr > r) {
          const e = 0.004,
            ds = (bump(qs + e, a) - bump(qs - e, a)) / (2 * e),
            da = (bump(qs, a + e) - bump(qs, a - e)) / (2 * e) / Math.max(rr, 0.01),
            px = -N.x * sa + Bn.x * ca,
            py = -N.y * sa + Bn.y * ca,
            pz = -N.z * sa + Bn.z * ca;
          nx -= T.x * ds + px * da;
          ny -= T.y * ds + py * da;
          nz -= T.z * ds + pz * da;
          const k = 1 / Math.hypot(nx, ny, nz);
          nx *= k;
          ny *= k;
          nz *= k;
        }
      }
      const X = p.x + rx * rr,
        Y = p.y + ry * rr,
        Z = p.z + rz * rr;
      g.p.push(X, Y, Z);
      g.n.push(nx, ny, nz);
      g.lp.push(r * ca + off, qs + off * 3, r * sa);
      g.ln.push(ca, 0, sa);
      g.b.push(b, 0, w2);
      if (PI && w2 > 0.001) {
        const m = parentMap(PI, j0, X, Y, Z, nx, ny, nz);
        g.lp2.push(m[0], m[1], m[2]);
        g.ln2.push(m[3], m[4], m[5]);
      } else {
        g.lp2.push(r * ca + off, qs + off * 3, r * sa);
        g.ln2.push(ca, 0, sa);
      }
      g.c.push(1, 1, 1);
      g.uv.push((j / rad) * Math.max(1, Math.round(6.283 * r * ts)), q.sv * ts);
      g.lv.push(a * r, q.sv - svA);
      g.li.push(ii);
    }
  };
  const ISlocal = IS;
  bands.forEach(([a, b2], bk) => {
    const cap = bk === bands.length - 1 && !o.cut,
      ii = ISlocal.length,
      svA = rows[a].sv,
      rm = Math.max(...rows.slice(a, b2 + 1).map((q) => q.r)),
      isl: Island = {
        type: 'tube',
        g,
        rad,
        w: 6.2832 * rm,
        h: rows[b2].sv - svA,
        cap,
        rings: [],
        ru: [],
        rv: [],
      };
    ISlocal.push(isl);
    for (let i = a; i <= b2; i++) {
      isl.rings!.push(g.p.length / 3);
      isl.ru!.push(rows[i].r);
      isl.rv!.push(rows[i].sv - svA);
      ring(rows[i], ii, svA);
    }
    if (cap) {
      const q = rows[n],
        T = q.T,
        rE = q.r,
        svc = q.sv - svA + rE * 0.8,
        ys = q.s + rE * 0.8 + off * 3;
      isl.rings!.push(g.p.length / 3);
      isl.ru!.push(rE);
      isl.rv!.push(svc);
      isl.h = svc;
      for (let j = 0; j <= rad; j++) {
        const a2 = (j / rad) * 6.2832,
          ca = Math.cos(a2),
          sa = Math.sin(a2);
        g.p.push(q.p.x + T.x * rE * 0.8, q.p.y + T.y * rE * 0.8, q.p.z + T.z * rE * 0.8);
        g.n.push(T.x, T.y, T.z);
        g.lp.push(ca * rE + off, ys, sa * rE);
        g.ln.push(ca, 0, sa);
        g.lp2.push(ca * rE + off, ys, sa * rE);
        g.ln2.push(ca, 0, sa);
        g.b.push(q.b, 0, 0);
        g.c.push(1, 1, 1);
        g.uv.push((j / rad) * Math.max(1, Math.round(6.283 * rE * ts)), (q.sv + rE * 0.8) * ts);
        g.lv.push(a2 * rE, svc);
        g.li.push(ii);
      }
    }
    for (let t = 0; t < isl.rings!.length - 1; t++)
      for (let j = 0; j < rad; j++) {
        const A0 = isl.rings![t] + j,
          B0 = isl.rings![t + 1] + j;
        g.i.push(A0, A0 + 1, B0, B0, A0 + 1, B0 + 1);
      }
  });
  if (o.cut) {
    const q = rows[n],
      { p, N, B: Bn, T } = q,
      re = q.r * 0.985,
      b0 = gd.p.length / 3,
      kb = ISlocal.length;
    ISlocal.push({ type: 'cap', w: 2 * re, h: 2 * re, re, rad, bE: q.b });
    for (const [rr, cu] of [
      [re, 0],
      [re * 0.86, 1],
    ] as [number, number][])
      for (let j = 0; j <= rad; j++) {
        const a = (j / rad) * 6.2832,
          x = Math.cos(a) * rr,
          z = Math.sin(a) * rr,
          nx = N.x * x + Bn.x * z,
          ny = N.y * x + Bn.y * z,
          nz = N.z * x + Bn.z * z;
        gd.p.push(p.x + nx, p.y + ny, p.z + nz);
        gd.n.push(T.x, T.y, T.z);
        gd.lp.push(x, 0, z);
        gd.ln.push(0, 1, 0);
        gd.lp2.push(x, 0, z);
        gd.ln2.push(0, 1, 0);
        gd.b.push(q.b, cu, 0);
        gd.c.push(1, 1, 1);
        gd.uv.push(0.5 + x / 0.14, 0.5 + z / 0.14);
        gd.lv.push(x + re, z + re);
        gd.li.push(kb);
      }
    const ci = b0 + 2 * (rad + 1);
    gd.p.push(p.x, p.y, p.z);
    gd.n.push(T.x, T.y, T.z);
    gd.lp.push(0, 0, 0);
    gd.ln.push(0, 1, 0);
    gd.lp2.push(0, 0, 0);
    gd.ln2.push(0, 1, 0);
    gd.b.push(q.b, 1, 0);
    gd.c.push(1, 1, 1);
    gd.uv.push(0.5, 0.5);
    gd.lv.push(re, re);
    gd.li.push(kb);
    for (let j = 0; j < rad; j++) {
      const a = b0 + j,
        b = a + rad + 1;
      gd.i.push(a, a + 1, b, a + 1, b + 1, b);
      const a2 = b0 + rad + 1 + j;
      gd.i.push(a2, a2 + 1, ci);
    }
  }
  return { off, rows };
}

/**
 * FRUIT = lathe around the line through its dots, closed at both ends, one texture
 * wrapped over the whole thing (image top = stem end).
 */
function fruit(g: Batch, c: THREE.CatmullRomCurve3, rs: number[]): void {
  const m = rs.length,
    len = c.getLength(),
    rmax = Math.max(...rs),
    rad = rmax > 0.05 ? 14 : rmax > 0.025 ? 10 : 8,
    N = clamp(Math.ceil((len / Math.max(rmax, 0.012)) * 1.5), 5, 10),
    fr = c.computeFrenetFrames(N, false),
    rr = (u: number) => smoothR(rs, u * (m - 1)),
    rows: Array<{ p: THREE.Vector3; r: number; N: THREE.Vector3; B: THREE.Vector3; T: THREE.Vector3; end: number }> = [];
  const p0 = c.getPoint(0),
    pe = c.getPoint(1),
    T0 = fr.tangents[0],
    Te = fr.tangents[N],
    r0 = rr(0),
    re = rr(1);
  rows.push({ p: p0.clone().addScaledVector(T0, -r0 * 0.35), r: 0, N: fr.normals[0], B: fr.binormals[0], T: T0, end: -1 });
  for (let i = 0; i <= N; i++)
    rows.push({ p: c.getPoint(i / N), r: rr(i / N), N: fr.normals[i], B: fr.binormals[i], T: fr.tangents[i], end: 0 });
  for (let k = 1; k <= 3; k++) {
    const th = (k / 3) * 1.5708;
    rows.push({
      p: pe.clone().addScaledVector(Te, re * 0.8 * Math.sin(th)),
      r: k === 3 ? 0 : re * Math.cos(th),
      N: fr.normals[N],
      B: fr.binormals[N],
      T: Te,
      end: k === 3 ? 1 : 0,
    });
  }
  const Rn = rows.length,
    P = rows.map((q) => {
      const a: THREE.Vector3[] = [];
      for (let j = 0; j <= rad; j++) {
        const an = (j / rad) * 6.2832,
          ca = Math.cos(an),
          sa = Math.sin(an);
        a.push(
          new V3(
            q.p.x + (q.N.x * ca + q.B.x * sa) * q.r,
            q.p.y + (q.N.y * ca + q.B.y * sa) * q.r,
            q.p.z + (q.N.z * ca + q.B.z * sa) * q.r,
          ),
        );
      }
      return a;
    });
  const ts = [0];
  for (let i = 1; i < Rn; i++) ts.push(ts[i - 1] + rows[i].p.distanceTo(rows[i - 1].p));
  const tot = ts[Rn - 1] || 1,
    base = g.p.length / 3;
  for (let i = 0; i < Rn; i++)
    for (let j = 0; j <= rad; j++) {
      const jj = j % rad,
        du = P[Math.min(i + 1, Rn - 1)][j].clone().sub(P[Math.max(i - 1, 0)][j]),
        dv = P[i][(jj + 1) % rad].clone().sub(P[i][(jj + rad - 1) % rad]),
        n = dv.cross(du);
      if (n.lengthSq() < 1e-12) n.copy(rows[i].T).multiplyScalar(rows[i].end < 0 ? -1 : 1);
      n.normalize();
      g.p.push(P[i][j].x, P[i][j].y, P[i][j].z);
      g.n.push(n.x, n.y, n.z);
      g.uv.push(j / rad, 1 - ts[i] / tot);
      g.c.push(1, 1, 1);
      g.lp.push(0, 0, 0);
      g.ln.push(0, 0, 1);
      g.b.push(0, 0, 0);
    }
  for (let i = 0; i < Rn - 1; i++)
    for (let j = 0; j < rad; j++) {
      const a = base + i * (rad + 1) + j,
        b = a + rad + 1;
      g.i.push(a, a + 1, b, b, a + 1, b + 1);
    }
}

function ribbon(g: Batch, c: THREE.CatmullRomCurve3, w0: number, fa: number, off: number, S: TreeSettings): void {
  const len = c.getLength(),
    n = Math.max(2, Math.ceil(len * 6)),
    fr = c.computeFrenetFrames(n, false),
    base = g.p.length / 3,
    ts = 1 / S.tex;
  let s = 0,
    pv: THREE.Vector3 | undefined;
  const rows: Array<[THREE.Vector3, THREE.Vector3, number, THREE.Vector3, number]> = [];
  for (let i = 0; i <= n; i++) {
    const p = c.getPoint(i / n);
    if (pv) s += p.distanceTo(pv);
    pv = p;
    const w = w0 * (1 - (0.6 * i) / n),
      D = fa ? (fr.binormals[i] as THREE.Vector3) : (fr.normals[i] as THREE.Vector3),
      nr = D.clone().cross(fr.tangents[i]).normalize();
    rows.push([p, D, w, nr, s]);
  }
  for (const side of [1, -1]) {
    const ii = IS.length;
    IS.push({ type: 'rib', w: 2 * w0, h: len, w0, off });
    for (const [p, D, w, nr, qs] of rows)
      for (const e of [-1, 1]) {
        g.p.push(p.x + D.x * w * e, p.y + D.y * w * e, p.z + D.z * w * e);
        g.n.push(nr.x * side, nr.y * side, nr.z * side);
        g.lp.push(e * w + off, qs + off * 3, 0);
        g.ln.push(0, 0, 1);
        g.b.push(1, 0, 0);
        g.c.push(1, 1, 1);
        g.uv.push((e + 1) * w * ts, qs * ts);
        g.lv.push(e * w + w0, qs);
        g.li.push(ii);
      }
  }
  const h = (n + 1) * 2;
  for (let side = 0; side < 2; side++)
    for (let i = 0; i < n; i++) {
      const a = base + side * h + i * 2;
      if (side) g.i.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      else g.i.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
}

/** Per-line 3D curve + frames (pass 1 of build). */
interface CurveInfo {
  c: THREE.CatmullRomCurve3;
  n: number;
  m: number;
  P: THREE.Vector3[];
  rs: number[];
  fr: { normals: THREE.Vector3[]; binormals: THREE.Vector3[]; tangents: THREE.Vector3[] };
  ar: number[];
}

/** Instance (copy) of a line: transform, scale, orientation, parent-copy key. */
interface Instance {
  m: THREE.Matrix4 | null;
  s: number;
  q: THREE.Quaternion | null;
  u: number;
  dir: THREE.Vector3;
  pk: number;
  w?: ((p: THREE.Vector3) => THREE.Vector3) | null;
  j?: Joint | null;
}

/** UV islands of the current build. */
export let IS: Island[] = [];
export const setIS = (v: Island[]): void => {
  IS = v;
};

export interface BuildResult {
  A: Batch; // tubes (bark+branches)
  B: Batch; // ribbons (plane lines)
  D: Batch; // cut ends
  F: Batch; // fruit
  C: Batch[]; // leaves, one per leaf texture
  ins?: Record<number, Instance[]>; // per-line copy transforms (debug/tests)
}

/**
 * Build all geometry from the document (POC build()).
 * Pass 1: 3D curves + frames; pass 2: instances (main + optional side copies) and
 * their joints; pass 3: meshes; then leaves within the triangle budget.
 */
export function build(
  L: TreeLine[],
  S: TreeSettings,
  LT: LeafTexture[],
): BuildResult & { ins: Record<number, Instance[]> } {
  const R = rng(6872),
    A = mk(),
    B = mk(),
    D = mk(),
    Fg = mk(),
    C = LT.map(() => mk()),
    cv: Record<number, CurveInfo> = {},
    ins: Record<number, Instance[]> = {},
    jt: Record<number, Joint[][]> = {},
    leaves: LeafSpawn[] = [];
  const col = [new THREE.Color(S.c1).convertSRGBToLinear(), new THREE.Color(S.c2).convertSRGBToLinear()];
  /* pass 1: 3D curves + frames */
  L.forEach((l, i) => {
    if (l.pts.length < 2) return;
    const par = l.parent && cv[l.parent];
    let z0 = 0;
    if (par) z0 = par.c.getPoint(clamp(l.pt / (par.m - 1))).z;
    let d = 0,
      pp = l.pts[0];
    const P = l.pts.map((p) => {
      d += Math.hypot(p.x - pp.x, p.y - pp.y);
      pp = p;
      return new V3(p.x, p.y, !l.parent ? Math.sin(p.y * 1.3) * 0.1 : z0 + Math.sin(d * 3 + i) * 0.06 * d);
    });
    const c = new THREE.CatmullRomCurve3(P, false, 'centripetal'),
      n = Math.max(3, Math.ceil(c.getLength() * 5));
    cv[l.id] = { c, n, m: P.length, P, rs: l.pts.map((p) => p.r), fr: c.computeFrenetFrames(n, false), ar: c.getLengths(n) };
  });
  /* a joint = where a child leaves its parent: arc position, azimuth in the parent
     frame, size, parent radius + parent bark mask */
  const joint = (pid: number, u: number, dir: THREE.Vector3, size: number, ps: number, pk: number): Joint | null => {
    const F = cv[pid];
    if (!F) return null;
    const i = clamp(Math.round(u * F.n), 0, F.n),
      Rp = lerpR(F.rs, u * (F.rs.length - 1)) * ps,
      J: Joint = {
        s: F.ar[i] * ps,
        ang: Math.atan2(dir.dot(F.fr.binormals[i]), dir.dot(F.fr.normals[i])),
        size,
        Rp,
        bPar: mkR(S)(Rp),
        pk,
      };
    jt[pid] = jt[pid] || ([] as Joint[][]);
    jt[pid][pk] = jt[pid][pk] || ([] as Joint[]);
    jt[pid][pk].push(J);
    return J;
  };
  /* pass 2: instances (main + optional side copies) and their joints */
  function ghosts(l: TreeLine, pl: TreeLine): Instance[] {
    const o: Instance[] = [],
      F = cv[pl.id],
      E = cv[l.id];
    if (!S.ghost || isCut(l, L) || isFruit(l, L) || pl.pts.length < 2 || !F) return o;
    const pc = F.c,
      prs = F.rs,
      len = pc.getLength(),
      u = clamp(l.pt / (F.m - 1)),
      r0 = l.pts[0].r,
      v = S.vary,
      d0 = E.P[1].clone().sub(E.P[0]),
      A0 = pc.getPoint(u);
    /* every copy gets its OWN orientation: where it leaves the trunk (azimuth), a
       small height shift, pitch (lifts / droops), roll (turns its bending plane),
       size and a progressive bend: so the copies are individual branches, not
       rotated duplicates. Variation scales all of it. */
    for (const g of [1, -1]) {
      const th = g * 1.57 + (R() - 0.5) * 2 * 0.6 * v,
        dz = g * 0.03 * (0.5 + v) + (R() - 0.5) * 0.1 * v,
        u2 = clamp(u + dz / len),
        A2 = pc.getPoint(u2),
        ax = pc.getTangent(u2).normalize(),
        s = Math.max(0.45, Math.min(1 - 0.35 * v * R(), (0.85 * lerpR(prs, u2 * (F.m - 1))) / r0)),
        q1 = new THREE.Quaternion().setFromAxisAngle(ax, th),
        d1 = d0.clone().applyQuaternion(q1).normalize(),
        qr = new THREE.Quaternion().setFromAxisAngle(d1, (R() - 0.5) * 2 * 0.9 * v),
        hz = d1.clone().addScaledVector(ax, -d1.dot(ax));
      if (hz.lengthSq() < 1e-6) hz.set(1, 0, 0).addScaledVector(ax, -ax.x);
      hz.normalize();
      const pa = new V3().crossVectors(ax, hz).normalize(),
        qp = new THREE.Quaternion().setFromAxisAngle(pa, (R() - 0.5) * 2 * 0.45 * v),
        q = qp.multiply(qr).multiply(q1),
        kap = (R() - 0.5) * 2 * 0.3 * v,
        m = new THREE.Matrix4()
          .compose(A2, q, new V3(s, s, s))
          .multiply(new THREE.Matrix4().makeTranslation(-A0.x, -A0.y, -A0.z)),
        w =
          Math.abs(kap) > 0.01
            ? (p: THREE.Vector3) => {
                const d = p.clone().sub(A2),
                  L2 = d.length();
                return d.applyAxisAngle(pa, kap * L2).add(A2);
              }
            : null;
      o.push({ m, s, q, u: u2, dir: d0.clone().applyQuaternion(q), w, pk: 0 });
    }
    return o;
  }
  for (const l of L) {
    if (l.pts.length < 2) continue;
    const pl = l.parent && byId(L, l.parent),
      F = cv[l.id],
      pm = pl && cv[pl.id] ? cv[pl.id].m : 1,
      d0 = F.P[1].clone().sub(F.P[0]),
      u0 = pl ? l.pt / (pm - 1) : 0;
    /* copies of a deeper branch are rigid copies of their parent's copy (same
       transform, same joint); only branches on the root get their own front/back copies */
    let list: Instance[];
    if (!pl) list = [{ m: null, s: 1, q: null, u: u0, dir: d0.clone(), pk: 0 }];
    else if (pl.parent && ins[pl.id])
      list = ins[pl.id].map((o, k) => ({ m: o.m, s: o.s, q: o.q, w: o.w, u: u0, dir: d0.clone(), pk: k }));
    else
      list = [
        { m: null, s: 1, q: null, u: u0, dir: d0.clone(), pk: 0 },
        ...ghosts(l, pl).map((o) => Object.assign({ pk: 0 }, o)),
      ];
    list.forEach((o) => {
      const ps = pl && pl.parent && ins[pl.id] ? ins[pl.id][o.pk].s : 1;
      o.j = pl && cv[pl.id] ? joint(pl.id, o.u, o.dir, l.pts[0].r * o.s, ps, o.pk) : null;
    });
    ins[l.id] = list;
  }
  /* pass 3: meshes */
  const TI: Record<number, Array<{ rows: TubeRow[]; off: number } | undefined>> = {};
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
        : F.c,
        rs = l.pts.map((p) => p.r * o.s);
      if (isFruit(l, L)) {
        fruit(Fg, c, rs);
        return;
      }
      if (!isTube(l)) {
        const w = clamp(l.pts[0].r * 1.8, 0.025, 0.07) * o.s,
          cnt = Math.round(c.getLength() * S.dens); /* density 0 = bare tree (autumn / winter) */
        ribbon(B, c, w, 0, R() * 9, S);
        ribbon(B, c, w, 1, R() * 9, S);
        for (let k = 0; k < cnt; k++) {
          const t = 0.2 + (0.8 * (k + 1)) / cnt,
            T = c.getTangent(t),
            n = new V3(R() - 0.5, R() - 0.5, R() - 0.5);
          n.addScaledVector(T, -n.dot(T)).normalize();
          leaves.push({ p: c.getPoint(t), n, T });
        }
        return;
      }
      const bj = o.j
        ? Object.assign({}, o.j, {
            pi: l.parent && TI[l.parent] ? TI[l.parent][o.j.pk] ?? null : null,
          })
        : null;
      TI[l.id][ki] = tube(A, D, c, rs, R() * 5, { R, cut: isCut(l, L) && !o.m, jt: jt[l.id] && jt[l.id][ki], base: bj, out: leaves }, S);
      if (!isCut(l, L) && l.pts[l.pts.length - 1].r * o.s < 0.03) {
        const p = c.getPoint(1),
          T = c.getTangent(1);
        for (let k = 0; k < Math.round(S.dens / 3); k++) {
          const n = new V3(R() - 0.5, R() - 0.5, R() - 0.5);
          n.addScaledVector(T, -n.dot(T)).normalize();
          n.multiplyScalar(0.9).addScaledVector(T, 0.5).normalize();
          leaves.push({ p, n, T });
        }
      }
    });
  }
  const gt = (g: Batch) => g.i.length / 3,
    max = Math.max(0, Math.floor((BUD - gt(A) - gt(B) - gt(D) - gt(Fg)) / 2)),
    keep = leaves.length > max ? max / leaves.length : 1;
  /* leaf = textured quad pivoting on its anchor; grows along the parent surface normal, then random tilt + roll */
  for (const o of leaves) {
    if (keep < 1 && R() > keep) continue;
    const t = LT[(R() * LT.length) | 0],
      g = C[LT.indexOf(t)],
      n = o.n,
      T = o.T;
    const t1 = T.clone().addScaledVector(n, -T.dot(n));
    if (t1.lengthSq() < 1e-6) t1.set(1, 0, 0).addScaledVector(n, -n.x);
    t1.normalize();
    const t2 = new V3().crossVectors(n, t1);
    const tl = (S.tilt * Math.PI) / 180 * R(),
      ph = R() * 6.2832,
      d = n
        .clone()
        .multiplyScalar(Math.cos(tl))
        .addScaledVector(t1, Math.sin(tl) * Math.cos(ph))
        .addScaledVector(t2, Math.sin(tl) * Math.sin(ph))
        .normalize();
    let f = new V3().crossVectors(d, t1);
    if (f.lengthSq() < 1e-6) f.crossVectors(d, t2);
    f.normalize();
    const ro = ((S.roll * Math.PI) / 180) * (R() * 2 - 1) + (t.rot * Math.PI) / 180;
    f.multiplyScalar(Math.cos(ro))
      .addScaledVector(new V3().crossVectors(d, f), Math.sin(ro))
      .normalize();
    const sd = new V3().crossVectors(f, d).normalize(),
      sz = S.leaf * t.sc * (0.7 + R() * 0.6),
      W = (sz * t.img.width) / t.img.height;
    let u0 = -t.ax * W,
      u1 = (1 - t.ax) * W;
    if (R() < 0.5) {
      const q = u0;
      u0 = -u1;
      u1 = -q;
    }
    const v0 = -t.ay * sz,
      v1 = (1 - t.ay) * sz,
      b0 = g.p.length / 3,
      cc = col[0].clone().lerp(col[1], R()).multiplyScalar(0.85 + R() * 0.3),
      sh = [0.6, 1, 1, 1.15],
      px = o.p.x - n.x * 0.004,
      py = o.p.y - n.y * 0.004,
      pz = o.p.z - n.z * 0.004;
    ;[
      [u0, v0, 0, 0],
      [u0, v1, 0, 1],
      [u1, v1, 1, 1],
      [u1, v0, 1, 0],
    ].forEach((q, k) => {
      g.p.push(px + sd.x * q[0] + d.x * q[1], py + sd.y * q[0] + d.y * q[1], pz + sd.z * q[0] + d.z * q[1]);
      g.n.push(f.x, f.y, f.z);
      g.c.push(cc.r * sh[k], cc.g * sh[k], cc.b * sh[k]);
      g.lp.push(0, 0, 0);
      g.ln.push(0, 0, 1);
      g.b.push(0, 0, 0);
      g.uv.push(q[2], q[3]);
    });
    g.i.push(b0, b0 + 1, b0 + 2, b0, b0 + 2, b0 + 3);
  }
  return { A, B, D, F: Fg, C, ins };
}

/** Turn a Batch into a BufferGeometry (POC geo). */
export function geo(g: Batch, full: boolean): THREE.BufferGeometry {
  const q = new THREE.BufferGeometry(),
    f = (k: string, a: number[], n: number) => q.setAttribute(k, new THREE.Float32BufferAttribute(a, n));
  f('position', g.p, 3);
  f('normal', g.n, 3);
  f('uv', g.uv, 2);
  f('color', g.c, 3);
  if (full) {
    f('aLP', g.lp, 3);
    f('aLN', g.ln, 3);
    f('aLP2', g.lp2.length == g.lp.length ? g.lp2 : g.lp, 3);
    f('aLN2', g.ln2.length == g.ln.length ? g.ln2 : g.ln, 3);
    f('aB', g.b, 3);
  }
  q.setIndex(g.i);
  return q;
}

/** 2D sampling for the front editor (POC samp). */
export const sampLine = (
  l: TreeLine,
  L: TreeLine[],
): Array<{ x: number; y: number; r: number; t: number }> => {
  const m = l.pts.length;
  if (m < 2) return l.pts.map((p, i) => ({ x: p.x, y: p.y, r: p.r, t: i }));
  const c = curve2(l),
    o: Array<{ x: number; y: number; r: number; t: number }> = [],
    N = (m - 1) * 10,
    rs = l.pts.map((p) => p.r),
    rf = isFruit(l, L) ? smoothR : lerpR;
  for (let i = 0; i <= N; i++) {
    const q = c.getPoint(i / N);
    o.push({ x: q.x, y: q.y, r: rf(rs, (i / N) * (m - 1)), t: (i / N) * (m - 1) });
  }
  return o;
};
