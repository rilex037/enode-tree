import { defineStore } from 'pinia';
import { ref, computed } from 'vue';
import type { TreeLine, TreePoint, LineShape } from '@/types/tree';

export const useTreeStore = defineStore('treeStore', {
  state: () => ({
    lines: [] as TreeLine[],
    nextId: 1,
    selected: 0,
    selectedPt: -1,
    dirty: true,
  }),
  getters: {
    byId: (state) => (id: number): TreeLine | undefined =>
      state.lines.find((l) => l.id === id),
    current(state): TreeLine | undefined {
      return state.lines.find((l) => l.id === state.selected);
    },
    lineCount: (state) => state.lines.length,
  },
  actions: {
    mkLine(parent: number, pt: number, pts: TreePoint[]): TreeLine {
      const line: TreeLine = {
        id: this.nextId++,
        parent,
        pt,
        k: 0.6,
        shape: 'auto',
        pts,
      };
      this.lines.push(line);
      return line;
    },
    deleteLine(id: number): void {
      const kill = new Set<number>([id]);
      this.lines.forEach((l) => {
        if (kill.has(l.parent)) kill.add(l.id);
      });
      this.lines = this.lines.filter((l) => !kill.has(l.id));
      this.selected = 0;
      this.selectedPt = -1;
      this.dirty = true;
    },
    /** lines with 3+ dots whose middle swells past both ends, on an END branch, read as fruit */
    isFruit(l: TreeLine): boolean {
      if (l.shape === 'fruit') return l.pts.length > 1;
      if (l.shape !== 'auto' || !l.parent || l.pts.length < 3) return false;
      if (this.lines.some((c) => c.parent === l.id)) return false;
      const rs = l.pts.map((p) => p.r);
      const mid = Math.max(...rs.slice(1, -1));
      return mid >= 1.25 * Math.max(rs[0], rs[rs.length - 1]);
    },
    isTube(l: TreeLine): boolean {
      return l.shape !== 'plane';
    },
    /** a branch that ends while still thick gets a sawn end */
    isCut(l: TreeLine): boolean {
      return (
        l.pts.length > 1 &&
        l.pts[l.pts.length - 1].r > 0.02 &&
        !this.isFruit(l)
      );
    },
    clear(): void {
      this.lines = [];
      this.nextId = 1;
      this.selected = 0;
      this.selectedPt = -1;
      this.dirty = true;
    },
  },
});
