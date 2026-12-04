import { defineStore } from 'pinia';
import type { EditorMode, ViewTransform } from '@/types/tree';

const pref = <T extends string>(k: string, def: T, ok: T[]): T => {
  try { const v = localStorage.getItem('enode.' + k) as T | null; return v && ok.includes(v) ? v : def; } catch { return def; }
};

export const useEditorStore = defineStore('editorStore', {
  state: () => ({
    mode: 'tree' as EditorMode,
    /** front view */
    front: { s: 70, ox: 0, oy: 0, init: 0 } as ViewTransform,
    /** side view (depth) */
    side: { s: 70, ox: 0, oy: 0, init: 0 } as ViewTransform,
    /** leaf editor view */
    leaf: { s: 1, ox: 0, oy: 0, init: 0 } as ViewTransform,
    /** mouse position per view, for the rubber-band line */
    mouseFront: { x: 0, y: 0 },
    mouseSide: { x: 0, y: 0 },
    spaceDown: false,
    /** R held: the wheel changes the radius of the selected dot */
    rDown: false,
    sideVisible: true,
    /** node pane: the two graph views, or the graph as text */
    graphMode: 'graph' as 'graph' | 'text',
    /** front and side next to each other (row) or stacked (col) */
    split: pref<'row' | 'col'>('split', 'row', ['row', 'col']),
    wireframe: false,
  }),
  actions: {
    setSplit(s: 'row' | 'col'): void {
      this.split = s;
      try { localStorage.setItem('enode.split', s); } catch { /* private mode */ }
    },
  },
});
