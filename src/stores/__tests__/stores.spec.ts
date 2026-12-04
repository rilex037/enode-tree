import { describe, beforeEach, it, expect } from 'vitest';
import { setActivePinia, createPinia } from 'pinia';
import { useTreeStore } from '@/stores/tree';
import { useSettingsStore } from '@/stores/settings';
import { useUndoStore } from '@/stores/undo';

describe('treeStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('creates lines with incremental ids', () => {
    const tree = useTreeStore();
    const a = tree.mkLine(0, 0, [{ x: 0, y: 0, z: 0, r: 0.14 }]);
    const b = tree.mkLine(a.id, 1, [{ x: 0, y: 0, z: 0, r: 0.06 }]);
    expect(a.id).toBe(1);
    expect(b.id).toBe(2);
    expect(tree.lineCount).toBe(2);
    expect(b.parent).toBe(a.id);
  });

  it('detects fruit by dot radii on an end branch', () => {
    const tree = useTreeStore();
    const trunk = tree.mkLine(0, 0, [
      { x: 0, y: 0, z: 0, r: 0.16 },
      { x: 0, y: 1, z: 0, r: 0.1 },
    ]);
    const fruit = tree.mkLine(trunk.id, 1, [
      { x: 0, y: 1, z: 0, r: 0.02 },
      { x: 0, y: 1.3, z: 0, r: 0.08 },
      { x: 0, y: 1.6, z: 0, r: 0.02 },
    ]);
    expect(tree.isFruit(fruit)).toBe(true);
    expect(tree.isCut(fruit)).toBe(false);
  });

  it('deleteLine removes the line and its children', () => {
    const tree = useTreeStore();
    const a = tree.mkLine(0, 0, [{ x: 0, y: 0, z: 0, r: 0.14 }, { x: 0, y: 1, z: 0, r: 0.06 }]);
    tree.mkLine(a.id, 1, [{ x: 0, y: 1, z: 0, r: 0.03 }, { x: 0.5, y: 1.5, z: 0, r: 0.02 }]);
    tree.deleteLine(a.id);
    expect(tree.lineCount).toBe(0);
    expect(tree.selected).toBe(0);
  });
});

describe('settingsStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('starts with the documented defaults', () => {
    const s = useSettingsStore();
    expect(s.leaf).toBeCloseTo(0.16);
    expect(s.dens).toBe(14);
    expect(s.c1).toBe('#dfe9cf');
    expect(s.tilt).toBe(35);
  });
});

describe('undoStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('push/pop/redo with labels', () => {
    const u = useUndoStore();
    u.push('{"a":1}', 'Draw');
    expect(u.canUndo).toBe(true);
    const e = u.popUndo(() => '{"a":2}');
    expect(e?.label).toBe('Draw');
    expect(u.canRedo).toBe(true);
    const r = u.popRedo(() => '{"a":1}');
    expect(r?.label).toBe('Draw');
    expect(u.canUndo).toBe(true);
    expect(u.canRedo).toBe(false);
  });

  it('touch coalesces the same key within 800ms', () => {
    const u = useUndoStore();
    u.touch('slider', 'A', () => 's1');
    u.touch('slider', 'A', () => 's2');
    u.touch('slider', 'A', () => 's3');
    expect(u.history.length).toBe(1);
    u.touch('other', 'B', () => 's4');
    expect(u.history.length).toBe(2);
  });
});
