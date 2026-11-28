/** Shared math helpers (exact ports of the POC's inline functions). */

export const clamp = (v: number, a = 0, b = 1): number => Math.max(a, Math.min(b, v));

/** Smoothstep between a and b. */
export const sm = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a || 1e-9));
  return t * t * (3 - 2 * t);
};

/** Deterministic LCG rng, same constants as the POC. */
export const rng = (seed: number): (() => number) => {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
};

/** Linear interpolation along a radius array; f in dot-index space. */
export const lerpR = (rs: number[], f: number): number => {
  const k = Math.min(rs.length - 2, Math.max(0, Math.floor(f)));
  const t = f - k;
  return rs[k] * (1 - t) + rs[k + 1] * t;
};

/** Catmull-Rom interpolation along a radius array (fruit shaping); f in dot-index space. */
export const smoothR = (rs: number[], f: number): number => {
  const m = rs.length;
  const k = Math.min(m - 2, Math.max(0, Math.floor(f)));
  const t = clamp(f - k, 0, 1);
  const p0 = rs[Math.max(0, k - 1)];
  const p1 = rs[k];
  const p2 = rs[k + 1];
  const p3 = rs[Math.min(m - 1, k + 2)];
  return Math.max(
    0.002,
    0.5 *
      (2 * p1 +
        (-p0 + p2) * t +
        (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t +
        (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t),
  );
};

export interface ShelfItem {
  w: number;
  h: number;
}

export interface ShelfResult {
  /** position [x, y] per input index, or absent if it did not fit */
  pos: Record<number, [number, number]>;
  /** total packed height */
  h: number;
}

/**
 * Shelf packing of {w,h} boxes (pixels) into an S x S square (POC `shelf`).
 * Sorts by height and lays out rows left to right.
 */
export const shelf = (items: ShelfItem[], S: number): ShelfResult | null => {
  const it = items.map((o, k) => ({ k, w: o.w, h: o.h })).sort((a, b) => b.h - a.h);
  let x = 0;
  let y = 0;
  let rh = 0;
  const pos: Record<number, [number, number]> = {};
  for (const o of it) {
    if (x + o.w > S) {
      x = 0;
      y += rh;
      rh = 0;
    }
    if (y + o.h > S) return null;
    pos[o.k] = [x, y];
    x += o.w;
    rh = Math.max(rh, o.h);
  }
  return { pos, h: y + rh };
};
