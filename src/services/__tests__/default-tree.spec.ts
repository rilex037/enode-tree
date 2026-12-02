import { describe, it, expect } from 'vitest';
import { DEFAULT_TREE, SampleTreeService } from '@/services/sample-tree-service';
import { parseNodes, serializeNodes } from '@/services/node-text-service';
import type { TreeLine } from '@/types/tree';

describe('default tree', () => {
  it('parses', () => {
    const r = parseNodes(DEFAULT_TREE);
    expect('error' in r).toBe(false);
    if ('error' in r) return;
    expect(r.lines.length).toBe(16);
    expect(r.lines.find((l) => l.id === 17)?.parent).toBe(15);
    expect(r.lines[0].parent).toBe(0);
  });

  it('round-trips through the node text', () => {
    const r = parseNodes(DEFAULT_TREE);
    if ('error' in r) throw new Error('parse');
    const again = parseNodes(serializeNodes(r.lines));
    if ('error' in again) throw new Error('reparse');
    expect(serializeNodes(again.lines)).toBe(serializeNodes(r.lines));
  });

  it('SampleTreeService hands the lines to the tree', () => {
    let got: TreeLine[] = [];
    let next = 0;
    new SampleTreeService((l, n) => { got = l; next = n; }).createSample();
    expect(got.length).toBe(16);
    expect(next).toBe(18);
  });
});
