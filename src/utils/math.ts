export const clamp = (v: number, a = 0, b = 1): number => Math.max(a, Math.min(b, v));

/** smoothstep between a and b */
export const sm = (a: number, b: number, x: number): number => {
  x = clamp((x - a) / ((b - a) || 1e-9));
  return x * x * (3 - 2 * x);
};

/** linear radius profile through the dots, f = dot index + fraction */
export const lerpR = (rs: number[], f: number): number => {
  const k = Math.min(rs.length - 2, Math.max(0, Math.floor(f)));
  const t = f - k;
  return rs[k] * (1 - t) + rs[k + 1] * t;
};

/** smooth (Catmull-Rom) radius profile through the dots: fruit are shaped by their dots */
export const smoothR = (rs: number[], f: number): number => {
  const m = rs.length;
  const k = Math.min(m - 2, Math.max(0, Math.floor(f)));
  const t = clamp(f - k, 0, 1);
  const p0 = rs[Math.max(0, k - 1)], p1 = rs[k], p2 = rs[k + 1], p3 = rs[Math.min(m - 1, k + 2)];
  return Math.max(0.002, 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t));
};
