import * as THREE from 'three';
import { clamp } from '@/utils/math';
import type { TreeLine } from '@/types/tree';

/* ---------- predicates (POC comments preserved) ---------- */

/** thin branches used to fall back to flat ribbons, which read as stretched tapes: now they are real tubes */
export const isTube = (l: TreeLine): boolean => l.shape !== 'plane';

/** fruit: an END branch of 3+ dots whose middle dot swells past both ends (or Shape = fruit). The whole line is the fruit, so its dots shape it. */
export const isFruit = (l: TreeLine, L: TreeLine[]): boolean => {
  if (l.shape === 'fruit') return l.pts.length > 1;
  if (l.shape !== 'auto' || !l.parent || l.pts.length < 3 || L.some((c) => c.parent === l.id)) return false;
  const r = l.pts.map((p) => p.r);
  return Math.max(...r.slice(1, -1)) >= 1.25 * Math.max(r[0], r[r.length - 1]);
};

/** a branch that ends while still thick gets a sawn end; hair-thin tips taper naturally */
export const isCut = (l: TreeLine, L: TreeLine[]): boolean =>
  l.pts.length > 1 && l.pts[l.pts.length - 1].r > 0.02 && !isFruit(l, L);

/* ---------- lookups ---------- */

export const byId = (L: TreeLine[], id: number): TreeLine | undefined => L.find((l) => l.id === id);

/* ---------- binding ---------- */

export const curve2 = (l: TreeLine): THREE.CatmullRomCurve3 =>
  new THREE.CatmullRomCurve3(
    l.pts.map((a) => new THREE.Vector3(a.x, a.y, 0)),
    false,
    'centripetal',
  );

/**
 * Re-anchor every child's first dot onto its parent curve and rescale its radii so
 * k (radius ratio) holds (POC relink).
 */
export const relink = (L: TreeLine[]): void => {
  const cc: Record<number, THREE.CatmullRomCurve3> = {};
  for (const l of L) {
    if (!l.parent) continue;
    const p = byId(L, l.parent);
    if (!p) {
      l.parent = 0;
      continue;
    }
    const m = p.pts.length;
    if (m < 2) continue;
    l.pt = clamp(l.pt, 0, m - 1);
    const c = cc[p.id] || (cc[p.id] = curve2(p)),
      q = c.getPoint(l.pt / (m - 1)),
      R = lerpRs(p.pts.map((a) => a.r), l.pt),
      p0 = l.pts[0],
      dx = q.x - p0.x,
      dy = q.y - p0.y;
    if (dx || dy) l.pts.forEach((a) => ((a.x += dx), (a.y += dy)));
    const f = (Math.max(0.004, l.k * R) || 0.004) / p0.r;
    if (Math.abs(f - 1) > 1e-6) l.pts.forEach((a) => (a.r = Math.max(0.003, a.r * f)));
  }
};

const lerpRs = (rs: number[], f: number): number => {
  const k = Math.min(rs.length - 2, Math.max(0, Math.floor(f)));
  const t = f - k;
  return rs[k] * (1 - t) + rs[k + 1] * t;
};

/**
 * Set a dot radius; the first dot of a child drives its k ratio and can thicken the
 * parent dots it sits between (POC setR).
 */
export const setR = (l: TreeLine, L: TreeLine[], i: number, r: number): void => {
  r = clamp(r, 0.004, 0.45);
  if (i === 0 && l.parent) {
    const p = byId(L, l.parent)!;
    const R = lerpRs(p.pts.map((q) => q.r), l.pt);
    let k = Math.max(0.08, r / R);
    if (k > 0.85) {
      k = 0.85;
      const need = r / 0.85;
      ;[Math.floor(l.pt), Math.ceil(l.pt)].forEach((j) =>
        setR(p, L, j, Math.max(p.pts[j].r, need)),
      );
    }
    l.k = k;
  } else {
    l.pts[i].r = r;
  }
};

/**
 * Insert a dot at fractional index t; children dot anchors are re-mapped to keep
 * their position on the curve (POC insAt). Returns the integer index of the new dot.
 */
export const insAt = (
  l: TreeLine,
  L: TreeLine[],
  t: number,
  x: number,
  y: number,
  r: number,
): number => {
  const k = Math.min(l.pts.length - 2, Math.floor(t)),
    f = t - k;
  l.pts.splice(k + 1, 0, { x, y, r });
  L.forEach((c) => {
    if (c.parent === l.id) {
      const ck = Math.floor(c.pt),
        cf = c.pt - ck;
      if (ck > k) c.pt += 1;
      else if (ck === k && c.pt !== k) c.pt = cf < f ? k + cf / f : k + 1 + (cf - f) / (1 - f);
    }
  });
  return k + 1;
};

/** Delete a line and all its descendants (POC delLine). */
export const delLine = (L: TreeLine[], id: number): { lines: TreeLine[]; changed: boolean } => {
  const kill = new Set<number>([id]);
  L.forEach((l) => {
    if (kill.has(l.parent)) kill.add(l.id);
  });
  return { lines: L.filter((l) => !kill.has(l.id)), changed: kill.size > 0 };
};

/**
 * Delete the selected dot (or the whole line); children anchors shift down
 * (POC delSel). Returns the new selPt, or null if the line was removed.
 */
export const delDot = (l: TreeLine, L: TreeLine[], selPt: number): number | null => {
  if (!(selPt >= 0 && !(selPt === 0 && l.parent) && l.pts.length > 2)) return null;
  l.pts.splice(selPt, 1);
  L.forEach((c) => {
    if (c.parent === l.id) {
      if (c.pt > selPt) c.pt--;
      else if (c.pt === selPt) c.pt = Math.max(0, selPt - 1);
    }
  });
  return Math.min(selPt, l.pts.length - 1);
};

/** The demo tree the POC opens with (POC sample). */
export const sampleDoc = (mkL: MakeLine): void => {
  const T = mkL(0, 0, [
    [0, 0, 0.16],
    [0.04, 1.1, 0.125],
    [0.05, 1.8, 0.105],
    [-0.04, 2.5, 0.085],
    [-0.02, 3.2, 0.06],
    [0, 3.9, 0.03],
  ].map((a) => ({ x: a[0], y: a[1], r: a[2] })));
  const br = (p: TreeLine, pt: number, o: number[][], s = 1) =>
    mkL(p.id, pt, [{ x: 0, y: 0, r: 0.1 }, ...o.map((a) => ({ x: a[0] * s, y: a[1], r: 0.1 * a[2] }))]);
  ;[
    [2, 1, [[0.9, 0.5, 0.6], [1.7, 0.8, 0.3], [2.3, 1, 0.15]]],
    [3, -1, [[0.8, 0.5, 0.6], [1.5, 1.1, 0.3], [2, 1.6, 0.15]]],
    [1, -1, [[0.9, 0.45, 0.6], [1.6, 0.5, 0.3], [2.2, 0.7, 0.15]]],
    [4, 1, [[0.7, 0.6, 0.6], [1.3, 1.4, 0.3], [1.7, 2, 0.15]]],
  ].forEach(([pt, s, o]) => {
    const b = br(T, pt as number, o as number[][], s as number);
    br(b, 1, [[0.2, 0.7, 0.6], [0.1, 1.3, 0.15]], s as number);
    br(b, 2, [[0.5, 0.5, 0.6], [0.8, 1, 0.15]], s as number);
  });
  br(T, 3, [
    [-0.42, 0.16, 0.55],
    [-0.5, 0.26, 0.42],
  ]);
};

export type MakeLine = (parent: number, pt: number, pts: { x: number; y: number; r: number }[]) => TreeLine;
