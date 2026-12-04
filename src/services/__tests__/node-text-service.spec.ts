import { describe, expect, it } from 'vitest';
import { parseNodes, serializeNodes } from '../node-text-service';
import type { TreeLine } from '@/types/tree';

const sample = (): TreeLine[] => [
  { id: 1, parent: 0, pt: 0, k: 0.6, shape: 'auto', pts: [{ x: 0, y: 0, z: 0, r: 0.16 }, { x: 0.04, y: 1.1, z: 0.02, r: 0.125 }, { x: 0, y: 3.9, z: 0, r: 0.03 }] },
  { id: 2, parent: 1, pt: 1.5, k: 0.5, shape: 'tube', pts: [{ x: 0.02, y: 1.5, z: 0, r: 0.05 }, { x: 0.9, y: 2, z: -0.4, r: 0.03 }] },
  { id: 7, parent: 2, pt: 1, k: 0.6, shape: 'fruit', pts: [{ x: 0.9, y: 2, z: -0.4, r: 0.01 }, { x: 0.92, y: 1.8, z: -0.4, r: 0.05 }, { x: 0.94, y: 1.6, z: -0.4, r: 0.02 }] },
];

describe('node text', () => {
  it('round-trips a graph', () => {
    const t = serializeNodes(sample());
    const r = parseNodes(t);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.nextId).toBe(8);
      expect(serializeNodes(r.lines)).toBe(t);
      expect(r.lines[1]).toMatchObject({ id: 2, parent: 1, pt: 1.5, k: 0.5, shape: 'tube' });
    }
  });

  it('is forgiving: commas, comments, no indentation, short dot rows', () => {
    const r = parseNodes('# hi\n@1\n0,0\n0, 2  # up\n@2 <1@1\n0 2\n1 3 0.5\n');
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.lines[0].pts[1]).toMatchObject({ x: 0, y: 2, z: 0 });
      expect(r.lines[0].pts[0].r).toBe(0.14);
      expect(r.lines[1].pts[1]).toMatchObject({ x: 1, y: 3, z: 0.5 });
      expect(r.lines[1].parent).toBe(1);
    }
  });

  it('orders parents before children', () => {
    const r = parseNodes('@2 <1\n0 0\n1 1\n@1\n0 0\n0 2\n');
    expect(r.ok && r.lines.map((l) => l.id)).toEqual([1, 2]);
  });

  it('reports the line of a mistake', () => {
    expect(parseNodes('@1\n0 0\nabc def\n')).toMatchObject({ ok: false, error: { line: 3 } });
    expect(parseNodes('0 0\n')).toMatchObject({ ok: false, error: { line: 1 } });
    expect(parseNodes('@1\n0 0\n@1\n0 0\n')).toMatchObject({ ok: false, error: { line: 3 } });
    expect(parseNodes('@1 <9\n0 0\n')).toMatchObject({ ok: false });
    expect(parseNodes('@1 <2\n0 0\n@2 <1\n0 0\n')).toMatchObject({ ok: false });
    expect(parseNodes('@1 flarb\n0 0\n')).toMatchObject({ ok: false, error: { line: 1 } });
    expect(parseNodes('@1\n')).toMatchObject({ ok: false });
  });
});
