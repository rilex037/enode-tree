import { defineStore } from 'pinia';
import type { UndoEntry } from '@/types/tree';

/** Whole-document snapshots (tree + settings + leaf set + textures), labelled.
 *  Drags and slider moves coalesce into one step via touch(). */
export const useUndoStore = defineStore('undoStore', {
  state: () => ({
    history: [] as UndoEntry[],
    redoStack: [] as UndoEntry[],
    lastKey: '',
    lastTime: 0,
  }),
  getters: {
    canUndo: (state) => state.history.length > 0,
    canRedo: (state) => state.redoStack.length > 0,
    lastLabel: (state) => state.history[state.history.length - 1]?.label,
    redoLabel: (state) => state.redoStack[state.redoStack.length - 1]?.label,
  },
  actions: {
    push(snap: string, label: string): void {
      this.history.push({ s: snap, label: label || 'Edit' });
      if (this.history.length > 200) this.history.shift();
      this.redoStack = [];
      this.lastKey = '';
    },
    /** coalesce repeated slider/drag events of the same key into one history step */
    touch(key: string, label: string, snap: () => string): void {
      const now = performance.now();
      if (key !== this.lastKey || now - this.lastTime > 800) this.push(snap(), label);
      this.lastKey = key;
      this.lastTime = now;
    },
    popUndo(snap: () => string): UndoEntry | null {
      if (!this.history.length) return null;
      const e = this.history.pop()!;
      this.redoStack.push({ s: snap(), label: e.label });
      return e;
    },
    popRedo(snap: () => string): UndoEntry | null {
      if (!this.redoStack.length) return null;
      const e = this.redoStack.pop()!;
      this.history.push({ s: snap(), label: e.label });
      return e;
    },
    resetKey(): void {
      this.lastKey = '';
    },
  },
});
