import { describe, it, expect } from 'vitest';
import { setActivePinia, createPinia } from 'pinia';
import { isFruit, isCut, isTube, relink, insAt, delLine, setR } from '@/model/treeOps';
import type { TreeLine } from '@/types/tree';

const line = (over: Partial<TreeLine> = {}): TreeLine => ({
  id: 1,
  parent: 0,
  pt: 0,
  k: 0.6,
  shape: 'auto',
  pts: [
    { x: 0, y: 0, r: 0.1 },
    { x: 0, y: 1, r: 0.05 },
  ],
  ...over,
});

describe('tree predicates', () => {
  it('isTube: plane is not a tube', () => {
    expect(isTube(line())).toBe(true);
    expect(isTube(line({ shape: 'plane' }))).toBe(false);
  });

  it('isFruit detects a swollen middle', () => {
    const L = [line({ id: 2, parent: 1, pts: [{ x: 0, y: 0, r: 0.02 }, { x: 0, y: 1, r: 0.09 }, { x: 0, y: 2, r: 0.02 }] }), line({ id: 1 })];
    expect(isFruit(L[0], L)).toBe(true);
  });

  it('isFruit requires no children', () => {
    const L = [
      line({ id: 1 }),
      line({ id: 2, parent: 1, pts: [{ x: 0, y: 0, r: 0.02 }, { x: 0, y: 1, r: 0.09 }, { x: 0, y: 2, r: 0.02 }] }),
      line({ id: 3, parent: 2 }),
    ];
    expect(isFruit(L[1], L)).toBe(false);
  });

  it('isFruit honours explicit shape', () => {
    const l = line({ shape: 'fruit', pts: [{ x: 0, y: 0, r: 0.02 }, { x: 0, y: 1, r: 0.02 }] });
    expect(isFruit(l, [])).toBe(true);
  });

  it('isCut marks thick endings', () => {
    const L = [line({ pts: [{ x: 0, y: 0, r: 0.1 }, { x: 0, y: 1, r: 0.05 }] })];
    expect(isCut(L[0], L)).toBe(true);
    const thin = line({ pts: [{ x: 0, y: 0, r: 0.1 }, { x: 0, y: 1, r: 0.005 }] });
    expect(isCut(thin, L)).toBe(false);
  });
});

describe('binding ops', () => {
  it('relink snaps child base onto parent curve', () => {
    const parent = line({ id: 1, pts: [{ x: 0, y: 0, r: 0.1 }, { x: 0, y: 2, r: 0.1 }] });
    const child = line({ id: 2, parent: 1, pt: 0.5, k: 0.5, pts: [{ x: 1, y: 1, r: 0.05 }, { x: 1, y: 1.5, r: 0.04 }] });
    relink([parent, child]);
    // x snaps onto the parent's curve; y is preserved for a straight vertical parent
    expect(child.pts[0].x).toBeCloseTo(0, 5);
    expect(child.pts[0].y).toBeGreaterThan(0);
    expect(child.pts[0].y).toBeLessThan(2);
    // child keeps its own shape: second dot moves by the same offset
    expect(child.pts[1].x - child.pts[0].x).toBeCloseTo(0, 5);
  });

  it('insAt inserts and remaps child anchors', () => {
    const parent = line({ id: 1, pts: [{ x: 0, y: 0, r: 0.1 }, { x: 0, y: 1, r: 0.08 }, { x: 0, y: 2, r: 0.06 }] });
    const child = line({ id: 2, parent: 1, pt: 1.5, pts: [{ x: 0, y: 1.5, r: 0.04 }, { x: 0.2, y: 1.6, r: 0.03 }] });
    const L = [parent, child];
    const idx = insAt(parent, L, 0.5, 0, 0.5, 0.09);
    expect(idx).toBe(1);
    expect(parent.pts.length).toBe(4);
    // anchor between old dots 0-1 at fraction .5 -> between new dots 0-2 (inserted at 1) at 1/ (t remap)
    expect(child.pt).toBeGreaterThan(1);
  });

  it('setR on child base adjusts k', () => {
    const parent = line({ id: 1, pts: [{ x: 0, y: 0, r: 0.1 }, { x: 0, y: 1, r: 0.1 }] });
    const child = line({ id: 2, parent: 1, pt: 0, pts: [{ x: 0, y: 0, r: 0.05 }, { x: 0, y: 0.5, r: 0.04 }] });
    setR(child, [parent, child], 0, 0.08);
    expect(child.k).toBeCloseTo(0.8, 2);
  });

  it('delLine removes descendants', () => {
    const a = line({ id: 1 });
    const b = line({ id: 2, parent: 1 });
    const c = line({ id: 3, parent: 2 });
    const d = line({ id: 4, parent: 1 });
    const { lines } = delLine([a, b, c, d], 2);
    expect(lines.map((l) => l.id)).toEqual([1, 4]);
  });
});

describe('tree store', () => {
  it('undo/redo round-trips the document', async () => {
    const { useTreeStore } = await import('@/stores/treeStore');
    setActivePinia(createPinia());
    const store = useTreeStore();
    store.newDoc();
    expect(store.lines.length).toBe(0);
    store.mkL(0, 0, [{ x: 0, y: 0, r: 0.14 }]);
    store.markDirty();
    expect(store.lines.length).toBe(1);
    store.undo();
    expect(store.lines.length).toBe(0);
    store.redo();
    expect(store.lines.length).toBe(1);
  });

  it('touch coalesces rapid same-key edits', async () => {
    const { useTreeStore } = await import('@/stores/treeStore');
    setActivePinia(createPinia());
    const store = useTreeStore();
    store.newDoc();
    const before = store.H.length;
    store.touch('S.leaf', 'Change Size (m)');
    store.touch('S.leaf', 'Change Size (m)');
    expect(store.H.length).toBe(before + 1);
    // a different key pushes a new step
    store.touch('S.dens', 'Change Density');
    expect(store.H.length).toBe(before + 2);
  });
});
