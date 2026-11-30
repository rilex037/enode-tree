import { defineStore } from 'pinia';
import type { EditorMode, ViewTransform } from '@/types/tree';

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
    sideVisible: true,
    wireframe: false,
  }),
});
