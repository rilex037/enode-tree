import { defineStore } from 'pinia';
import * as THREE from 'three';
import { clamp, lerpR } from '@/utils/math';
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
    /** thickness of dot i of line l. A branch's BASE dot is bound to its parent: it sets the ratio k, and a base
     *  fatter than 85% of the parent thickens the parent's dots too (recursively), exactly like the original. */
    setR(l: TreeLine, i: number, r: number): void {
      r = clamp(r, 0.001, 0.45);
      const p = i === 0 && l.parent ? this.byId(l.parent) : undefined;
      if (p) {
        const R = lerpR(p.pts.map((q) => q.r), l.pt);
        let k = Math.max(0.08, r / R);
        if (k > 0.85) {
          k = 0.85;
          const need = r / 0.85;
          [Math.floor(l.pt), Math.ceil(l.pt)].forEach((j) => {
            if (p.pts[j]) this.setR(p, j, Math.max(p.pts[j].r, need));
          });
        }
        l.k = k;
      } else {
        l.pts[i].r = r;
      }
    },
    /** keeps every bound branch glued to its parent: base dot on the parent's 3D curve, radii follow the parent (k * parent thickness).
     *  Also gives pre-side-view projects their depth once. Runs before every rebuild. */
    relink(): void {
      this.lines.forEach((l, i) => {
        if (l.pts.some((p) => p.z == null)) {
          let d = 0;
          let pp = l.pts[0];
          l.pts.forEach((p) => {
            d += Math.hypot(p.x - pp.x, p.y - pp.y);
            pp = p;
            p.z = l.parent ? Math.sin(d * 3 + i) * 0.06 * d : Math.sin(p.y * 1.3) * 0.1;
          });
        }
      });
      const cc: Record<number, THREE.CatmullRomCurve3> = {};
      for (const l of this.lines) {
        if (!l.parent) continue;
        const p = this.byId(l.parent);
        if (!p) { l.parent = 0; continue; }
        const m = p.pts.length;
        if (m < 2) continue;
        l.pt = clamp(l.pt, 0, m - 1);
        const c = cc[p.id] || (cc[p.id] = new THREE.CatmullRomCurve3(p.pts.map((a) => new THREE.Vector3(a.x, a.y, a.z || 0)), false, 'centripetal'));
        const q = c.getPoint(l.pt / (m - 1));
        const R = lerpR(p.pts.map((a) => a.r), l.pt);
        const p0 = l.pts[0];
        const dx = q.x - p0.x, dy = q.y - p0.y, dz = q.z - (p0.z || 0);
        if (dx || dy || dz) l.pts.forEach((a) => { a.x += dx; a.y += dy; a.z = (a.z || 0) + dz; });
        const f = Math.max(0.001, l.k * R) / p0.r;
        if (Math.abs(f - 1) > 1e-6) l.pts.forEach((a) => { a.r = Math.max(0.001, a.r * f); });
      }
    },
    /** replace the whole graph (node text); keeps the selection when it still exists */
    applyLines(lines: TreeLine[], nextId: number): void {
      this.lines = lines;
      this.nextId = nextId;
      const l = this.selected ? this.byId(this.selected) : undefined;
      if (!l) { this.selected = 0; this.selectedPt = -1; }
      else if (this.selectedPt >= l.pts.length) this.selectedPt = -1;
      this.dirty = true;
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
