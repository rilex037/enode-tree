import { describe, expect, it } from 'vitest';
import { GeometryService } from '@/services/geometry-service';
import { defaultSettings } from '@/stores/settings';
import type { LeafTextureDef, TreeLine, TreeSettings } from '@/types/tree';

const trunk = (): TreeLine => ({
  id: 1, parent: 0, pt: 0, k: 0.6, shape: 'auto',
  pts: [{ x: 0, y: 0, z: 0, r: 0.02 }, { x: 0, y: 1, z: 0, r: 0.02 }, { x: 0, y: 2, z: 0, r: 0.02 }],
});
const def = (): LeafTextureDef =>
  ({ uid: 1, name: 't', img: { width: 64, height: 128 }, ax: 0.5, ay: 0.03, rot: 0, sc: 1 } as unknown as LeafTextureDef);

const run = (S: Partial<TreeSettings>, lt: LeafTextureDef) => {
  const lines = [trunk()];
  const g = new GeometryService(
    () => lines,
    () => ({ ...defaultSettings(), ...S }),
    () => [lt],
    { byId: (id) => lines.find((l) => l.id === id), isFruit: () => false, isTube: () => true, isCut: () => true },
  );
  return g.build();
};

const cards = (b: ReturnType<typeof run>, vpc: number) => b.C[0].p.length / 3 / vpc;

describe('branchlets', () => {
  it('flat: 4 verts / 2 tris per card', () => {
    const b = run({ dens: 10 }, def());
    const n = cards(b, 4);
    expect(n).toBeGreaterThan(0);
    expect(Number.isInteger(n)).toBe(true);
    expect(b.C[0].i.length / 3).toBe(n * 2);
  });

  it('fold only: 6 verts / 4 tris per card', () => {
    const lt = def(); lt.fold = 40;
    const b = run({ dens: 10, nSoft: 0 }, lt);
    const n = cards(b, 6);
    expect(n).toBeGreaterThan(0);
    expect(b.C[0].i.length / 3).toBe(n * 4);
    expect(b.C[0].p.every((x) => Number.isFinite(x))).toBe(true);
  });

  it('pinch only: 8 verts / 6 tris per card', () => {
    const lt = def(); lt.pinch = -50;
    const b = run({ dens: 10, nSoft: 0 }, lt);
    const n = cards(b, 8);
    expect(n).toBeGreaterThan(0);
    expect(b.C[0].i.length / 3).toBe(n * 6);
    expect(b.C[0].p.every((x) => Number.isFinite(x))).toBe(true);
  });

  it('fold + pinch: 12 verts / 12 tris per card', () => {
    const lt = def(); lt.fold = 30; lt.pinch = 60;
    const b = run({ dens: 10, nSoft: 0 }, lt);
    const n = cards(b, 12);
    expect(n).toBeGreaterThan(0);
    expect(b.C[0].i.length / 3).toBe(n * 12);
    expect(b.C[0].n.every((x) => Number.isFinite(x))).toBe(true);
  });

  it('pinch bends the tip toward the front for +, back for -', () => {
    const tip = (pinch: number) => {
      const lt = def(); lt.pinch = pinch;
      const g = run({ dens: 10, tilt: 0, roll: 0, nSoft: 0 }, lt).C[0];
      /* first card: row 3 (tip) middle-ish vertex minus the same vertex of a flat card, projected on the card normal */
      return [g.p[3 * 6], g.p[3 * 6 + 1], g.p[3 * 6 + 2], g.n[0], g.n[1], g.n[2]];
    };
    const flat = (() => { const g = run({ dens: 10, tilt: 0, roll: 0, nSoft: 0 }, def()).C[0]; return [g.p[3 * 1], g.p[3 * 1 + 1], g.p[3 * 1 + 2]]; })();
    const up = tip(60), dn = tip(-60);
    const off = (t: number[]) => (t[0] - flat[0]) * t[3] + (t[1] - flat[1]) * t[4] + (t[2] - flat[2]) * t[5];
    expect(Math.sign(off(up))).toBe(-Math.sign(off(dn)));
    expect(Math.abs(off(up))).toBeGreaterThan(0.01);
  });

  it('ramps stay finite', () => {
    const b = run({ dens: 10, azMode: 'golden', pitchFrom: 80, pitchTo: -10, droopFrom: 0, droopTo: 60, scFrom: 0.6, scTo: 1.2 }, def());
    expect(b.C[0].p.length).toBeGreaterThan(0);
    expect(b.C[0].p.every((x) => Number.isFinite(x))).toBe(true);
    expect(b.C[0].n.every((x) => Number.isFinite(x))).toBe(true);
  });

  it('whorl: N per ring, flat cards stay quads', () => {
    const b = run({ dens: 10, azMode: 'whorl', whorlN: 5, hostMode: 'all' }, def());
    expect(cards(b, 4) % 5).toBe(0);
  });

  it('host filter: a line that is not the chosen one gets nothing', () => {
    const b = run({ hostMode: 'line', hostLine: 99, dens: 10 }, def());
    expect(b.C[0].p.length).toBe(0);
  });
});

describe('branchlet orientation + normals', () => {
  const tri = (b: ReturnType<typeof run>, k: number) => {
    const g = b.C[0], P = (i: number) => [g.p[3 * i], g.p[3 * i + 1], g.p[3 * i + 2]];
    const [a, b2, c] = [g.i[3 * k], g.i[3 * k + 1], g.i[3 * k + 2]].map(P);
    const u = [b2[0] - a[0], b2[1] - a[1], b2[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const w = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const n = [g.n[3 * g.i[3 * k]], g.n[3 * g.i[3 * k] + 1], g.n[3 * g.i[3 * k] + 2]];
    return w[0] * n[0] + w[1] * n[1] + w[2] * n[2];
  };
  for (const [fold, pinch] of [[0, 0], [40, 0], [-40, 0], [0, 50], [0, -50], [30, 60]]) {
    it(`winding agrees with stored normal (fold ${fold}, pinch ${pinch})`, () => {
      const lt = def(); lt.fold = fold; lt.pinch = pinch;
      const b = run({ dens: 10, nSoft: 0 }, lt);
      for (let k = 0; k < b.C[0].i.length / 3; k++) expect(tri(b, k)).toBeGreaterThan(0);
    });
  }
  it('rotate twists the card by exactly the slider angle, no saturation or flip at +-90', () => {
    const normal = (rot: number) => {
      const lt = def(); lt.rot = rot;
      const g = run({ dens: 10, tilt: 0, roll: 0, nSoft: 0 }, lt).C[0];
      const f = [g.n[0], g.n[1], g.n[2]], a = [g.p[0], g.p[1], g.p[2]], t = [g.p[3], g.p[4], g.p[5]];
      const d = [t[0] - a[0], t[1] - a[1], t[2] - a[2]], l = Math.hypot(...d);
      return { f, d: d.map((x) => x / l) };
    };
    const n0 = normal(0);
    const twist = (rot: number) => {
      const { f } = normal(rot), a = n0.f, d = n0.d;
      const c = [a[1] * f[2] - a[2] * f[1], a[2] * f[0] - a[0] * f[2], a[0] * f[1] - a[1] * f[0]];
      return Math.atan2(c[0] * d[0] + c[1] * d[1] + c[2] * d[2], a[0] * f[0] + a[1] * f[1] + a[2] * f[2]) * 180 / Math.PI;
    };
    /* the stored normal is oriented outward, so it may be negated: compare the card plane (mod 180) */
    const wrap = (x: number) => ((x % 180) + 270) % 180 - 90;
    for (const r of [-30, -60, -89, -90, -91, -120, 45, 90, 135]) expect(wrap(twist(r) - r)).toBeCloseTo(0, 0);
  });
});
