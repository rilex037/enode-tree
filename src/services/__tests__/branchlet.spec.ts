import { describe, expect, it } from 'vitest';
import { GeometryService } from '@/services/geometry-service';
import { defaultSettings } from '@/stores/settings';
import type { LeafTextureDef, TreeLine, TreeSettings } from '@/types/tree';

const trunk = (): TreeLine => ({
  id: 1, parent: 0, pt: 0, k: 0.6, shape: 'auto',
  pts: [{ x: 0, y: 0, z: 0, r: 0.2 }, { x: 0, y: 1, z: 0, r: 0.15 }, { x: 0, y: 2, z: 0, r: 0.1 }],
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

describe('branchlets', () => {
  it('fold: 6 verts / 4 tris per card, finite', () => {
    const lt = def(); lt.fold = 40;
    const b = run({ dens: 0, countN: 7 }, lt);
    expect(b.C[0].p.length / 3).toBe(7 * 6);
    expect(b.C[0].i.length / 3).toBe(7 * 4);
    expect(b.C[0].p.every((x) => Number.isFinite(x))).toBe(true);
  });

  it('default settings: flat quads, no placement change', () => {
    const b = run({ dens: 0 }, def());
    expect(b.C[0].p.length).toBe(0);
  });

  it('count at the top dot with golden angle and ramps stays 2 tris per card', () => {
    const b = run({ dens: 0, countN: 15, countDot: -1, azMode: 'golden', pitchFrom: 80, pitchTo: -10, droopFrom: 0, droopTo: 60, scFrom: 0.6, scTo: 1.2 }, def());
    expect(b.C[0].p.length / 3).toBe(15 * 4);
    expect(b.C[0].i.length / 3).toBe(15 * 2);
    expect(b.C[0].p.every((x) => Number.isFinite(x))).toBe(true);
    expect(b.C[0].n.every((x) => Number.isFinite(x))).toBe(true);
  });

  it('whorl: N per ring, flat cards stay quads', () => {
    const b = run({ dens: 10, azMode: 'whorl', whorlN: 5, hostMode: 'all' }, def());
    const quads = b.C[0].p.length / 12;
    expect(quads % 5).toBe(0);
  });

  it('host filter: a line that is not the chosen one gets nothing', () => {
    const b = run({ countN: 4, hostMode: 'line', hostLine: 99, dens: 0 }, def());
    expect(b.C[0].p.length).toBe(0);
  });
});
