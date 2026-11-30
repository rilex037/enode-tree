import type { TreeLine, TreePoint } from '@/types/tree';

/** The default sample tree the app opens with. */
export class SampleTreeService {
  constructor(private mkLine: (parent: number, pt: number, pts: TreePoint[]) => TreeLine, private clear: () => void) {}

  /** rebuilds the starter tree: trunk + 4 branches + sub-branches + a root spur */
  createSample(): void {
    this.clear();
    const mkL = this.mkLine;
    const T = mkL(0, 0, [[0, 0, 0.16], [0.04, 1.1, 0.125], [0.05, 1.8, 0.105], [-0.04, 2.5, 0.085], [-0.02, 3.2, 0.06], [0, 3.9, 0.03]].map((a, i) => ({
      x: a[0], y: a[1], z: [0, 0.02, 0.05, 0.03, -0.02, 0][i], r: a[2],
    })));
    const br = (p: TreeLine, pt: number, o: Array<[number, number, number, number?]>, s = 1): TreeLine =>
      mkL(p.id, pt, [{ x: 0, y: 0, z: 0, r: 0.1 }, ...o.map((a) => ({ x: a[0] * s, y: a[1], z: a[3] || 0, r: 0.1 * a[2] }))]);
    const defs: Array<[number, number, Array<Array<number>>]> = [
      [2, 1, [[0.9, 0.5, 0.6, 0.35], [1.7, 0.8, 0.3, 0.7], [2.3, 1, 0.15, 0.8]]],
      [3, -1, [[0.8, 0.5, 0.6, -0.35], [1.5, 1.1, 0.3, -0.8], [2, 1.6, 0.15, -1]]],
      [1, -1, [[0.9, 0.45, 0.6, 0.5], [1.6, 0.5, 0.3, 1], [2.2, 0.7, 0.15, 1.3]]],
      [4, 1, [[0.7, 0.6, 0.6, -0.3], [1.3, 1.4, 0.3, -0.7], [1.7, 2, 0.15, -0.9]]],
    ];
    defs.forEach(([pt, s, o]) => {
      const b = br(T, pt, o as Array<[number, number, number, number]>, s);
      br(b, 1, [[0.2, 0.7, 0.6, 0.15], [0.1, 1.3, 0.15, 0.3]], s);
      br(b, 2, [[0.5, 0.5, 0.6, -0.2], [0.8, 1, 0.15, -0.4]], s);
    });
    br(T, 3, [[-0.42, 0.16, 0.55, 0.1], [-0.5, 0.26, 0.42, 0.2]]);
  }
}
