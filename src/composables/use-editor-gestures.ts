import { useTreeStore } from '@/stores/tree';
import { useEditorStore } from '@/stores/editor';
import { useUndoStore } from '@/stores/undo';
import type { CanvasViewService, EditorView } from '@/services/canvas-view-service';
import type { useAppDocument } from '@/composables/use-app-document';
import type { EditorMode, TreeLine } from '@/types/tree';
import * as THREE from 'three';

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));

type DragState = { m: 'pan' | 'anc' | 'rad' | 'dot'; v: EditorView; x?: number; y?: number; pu?: boolean } | null;

/** The full 2D editor gesture set shared by the front and side views. */
export const useEditorGestures = (getViews: () => CanvasViewService, doc: ReturnType<typeof useAppDocument>) => {
  const views = { get w2s() { return getViews().w2s.bind(getViews()); }, get s2w() { return getViews().s2w.bind(getViews()); }, get near() { return getViews().near.bind(getViews()); }, get hitLine() { return getViews().hitLine.bind(getViews()); }, get nearestWood() { return getViews().nearestWood.bind(getViews()); }, get hitDot() { return getViews().hitDot.bind(getViews()); } } as unknown as CanvasViewService;
  const tree = useTreeStore();
  const editor = useEditorStore();
  const undo = useUndoStore();

  let drag: DragState = null;

  const setR = (l: TreeLine, i: number, r: number): void => {
    r = clamp(r, 0.004, 0.45);
    if (i === 0 && l.parent) {
      const p = tree.byId(l.parent);
      if (p) {
        const R = CanvasLerpR(p.pts.map((q) => q.r), l.pt);
        let k = Math.max(0.08, r / R);
        if (k > 0.85) {
          k = 0.85;
          const need = r / 0.85;
          [Math.floor(l.pt), Math.ceil(l.pt)].forEach((j) => {
            if (p.pts[j]) p.pts[j].r = Math.max(p.pts[j].r, need);
          });
        }
        l.k = k;
      }
    } else {
      l.pts[i].r = r;
    }
  };

  const CanvasLerpR = (rs: number[], f: number): number => {
    const k = Math.min(rs.length - 2, Math.max(0, Math.floor(f)));
    const t = f - k;
    return rs[k] * (1 - t) + rs[k + 1] * t;
  };

  /** a new dot placed in view v: the axis that view cannot see keeps the previous dot's value */
  const npt = (p: { x: number; y: number; z?: number }, wh: number, wy: number, v: EditorView, r: number): { x: number; y: number; z: number; r: number } => {
    if (v.h === 'x') return { x: wh, y: wy, z: (p.z || 0) + (Math.random() - 0.5) * 0.3 * Math.hypot(wh - p.x, wy - p.y), r };
    return { x: p.x, y: wy, z: wh, r };
  };

  const insAt = (l: { pts: Array<{ x: number; y: number; z?: number; r: number }>; id: number }, t: number, _x: number, _y: number, r: number): number => {
    const k = Math.min(l.pts.length - 2, Math.floor(t));
    const f = t - k;
    const curve = CurveOf(l);
    const q = curve.getPoint(t / (l.pts.length - 1));
    l.pts.splice(k + 1, 0, { x: q.x, y: q.y, z: q.z, r });
    tree.lines.forEach((c) => {
      if (c.parent === l.id) {
        const ck = Math.floor(c.pt), cf = c.pt - ck;
        if (ck > k) c.pt += 1;
        else if (ck === k && c.pt !== k) c.pt = cf < f ? k + cf / f : k + 1 + (cf - f) / (1 - f);
      }
    });
    return k + 1;
  };

  const CurveOf = (l: { pts: Array<{ x: number; y: number; z?: number }> }): THREE.CatmullRomCurve3 =>
    new THREE.CatmullRomCurve3(
      l.pts.map((a) => new THREE.Vector3(a.x, a.y, a.z || 0)),
      false,
      'centripetal',
    );

  const bindStart = (w: { l: TreeLine; x: number; y: number; t: number; r: number }, v: EditorView): void => {
    doc.push('New branch');
    const p = w.l;
    let k = Math.min(p.pts.length - 1, Math.round(w.t));
    const q = p.pts[k];
    const [ax, ay] = views.w2s(q[v.h] || 0, q.y, v);
    const [bx, by] = views.w2s(w.x, w.y, v);
    if (Math.hypot(ax - bx, ay - by) >= 12) k = insAt(p, w.t, 0, 0, w.r);
    const d = p.pts[k];
    const c = tree.mkLine(p.id, k, [{ x: d.x, y: d.y, z: d.z || 0, r: d.r * 0.6 }]);
    tree.selected = c.id;
    tree.selectedPt = 0;
    tree.dirty = true;
  };

  const emptyClick = (px: number, py: number, shift: boolean, v: EditorView, mode: EditorMode): void => {
  console.log('[emptyClick] push history check');
    const [wh, wy] = views.s2w(px, py, v);
    const l = tree.current;
    if (l && tree.selectedPt >= 0) {
      doc.push('Draw');
      const p = l.pts[tree.selectedPt];
      if (tree.selectedPt === l.pts.length - 1 && !shift) {
        l.pts.push(npt(p, wh, wy, v, Math.max(0.005, p.r * (l.parent ? 0.72 : 0.88))));
        tree.selectedPt++;
      } else {
        const c = tree.mkLine(l.id, tree.selectedPt, [{ x: p.x, y: p.y, z: p.z || 0, r: p.r * 0.6 }, npt(p, wh, wy, v, p.r * 0.43)]);
        tree.selected = c.id;
        tree.selectedPt = 1;
      }
      tree.dirty = true;
      return;
    }
    const w = views.nearestWood(px, py, v);
    if (w) { bindStart(w, v); return; }
    if (!tree.lines.length) {
      doc.push('Place trunk');
      const y0 = Math.abs(wy) < 0.3 ? 0 : wy;
      const c = tree.mkLine(0, 0, [v.h === 'x' ? { x: wh, y: y0, z: 0, r: 0.14 } : { x: 0, y: y0, z: wh, r: 0.14 }]);
      tree.selected = c.id;
      tree.selectedPt = 0;
      tree.dirty = true;
      return;
    }
    tree.selected = 0;
    tree.selectedPt = -1;
    tree.dirty = true;
  };

  const stop = (): void => {
    const l = tree.current;
    if (l && l.pts.length < 2) tree.lines = tree.lines.filter((x) => x !== l);
    tree.selected = 0;
    tree.selectedPt = -1;
    tree.dirty = true;
  };

  const setAnc = (px: number, py: number, LT: Array<{ ax: number; ay: number; img: { width: number; height: number } }>, lsel: number, LE: { s: number; ox: number; oy: number }): void => {
    const t = LT[lsel];
    if (!t) return;
    t.ax = clamp((px - LE.ox) / (t.img.width * LE.s));
    t.ay = 1 - clamp((py - LE.oy) / (t.img.height * LE.s));
    tree.dirty = true;
  };

  const attach = (v: EditorView, front: EditorView, getLT: () => Array<{ ax: number; ay: number; img: HTMLImageElement | HTMLCanvasElement }>, lsel: () => number): void => {
    const cv = v.cv;
    const pos = (e: { clientX: number; clientY: number }): [number, number] => {
      const rc = cv.getBoundingClientRect();
      return [e.clientX - rc.left, e.clientY - rc.top];
    };
    cv.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (editor.mode !== 'leaf') stop();
    });
    cv.addEventListener('pointerdown', (e) => {
      try { cv.setPointerCapture(e.pointerId); } catch { /* synthetic events have no active pointer */ }
      const [px, py] = pos(e);
      if (e.button === 1 || editor.spaceDown || e.button === 2) { drag = { m: 'pan', v, x: px, y: py }; return; }
      if (e.button !== 0) return;
      if (editor.mode === 'leaf') {
        if (v === front) {
          doc.push('Move leaf anchor');
          drag = { m: 'anc', v };
          setAnc(px, py, getLT(), lsel(), editor.leaf);
        }
        return;
      }
      const l = tree.current;
      if (l && tree.selectedPt >= 0 && tree.isTube(l)) {
        const p = l.pts[tree.selectedPt];
        const [x, y] = views.w2s(p[v.h] || 0, p.y, v);
        if (Math.hypot(px - x - p.r * v.E.s, py - y) < 7) { drag = { m: 'rad', v }; return; }
      }
      const hd = views.hitDot(px, py, tree.selected, tree.selectedPt, v);
      if (hd) { tree.selected = hd[0].id; tree.selectedPt = hd[1]; drag = { m: 'dot', v }; tree.dirty = true; return; }
      const h = views.hitLine(px, py, v);
      if (h) {
        if (e.ctrlKey || e.metaKey) {
          doc.push('Insert dot');
          tree.selectedPt = insAt(h.l, h.t, 0, 0, h.r);
          tree.selected = h.l.id;
        } else if (h.l.id === tree.selected && tree.selectedPt < 0 && tree.isTube(h.l)) {
          bindStart(h, v);
        } else {
          tree.selected = h.l.id;
          tree.selectedPt = -1;
        }
        tree.dirty = true;
        return;
      }
      emptyClick(px, py, e.shiftKey, v, editor.mode);
    });
    cv.addEventListener('pointermove', (e) => {
      const [px, py] = pos(e);
      v.m = { x: px, y: py };
      if (!drag || drag.v !== v) return;
      if (drag.m === 'pan') {
        const o = editor.mode === 'leaf' ? editor.leaf : v.E;
        o.ox += px - (drag.x ?? px);
        o.oy += py - (drag.y ?? py);
        drag.x = px; drag.y = py;
        return;
      }
      if (drag.m === 'anc') { setAnc(px, py, getLT(), lsel(), editor.leaf); return; }
      const l = tree.current;
      if (!l) return;
      if (!drag.pu) { doc.push(drag.m === 'rad' ? 'Dot thickness' : 'Move dot'); drag.pu = true; }
      if (drag.m === 'dot') {
        if (tree.selectedPt === 0 && l.parent) {
          const n = views.near(tree.byId(l.parent)!, px, py, v);
          if (n) l.pt = n.t;
        } else {
          const [wh, wy] = views.s2w(px, py, v);
          (l.pts[tree.selectedPt] as { x: number; z?: number })[v.h] = wh;
          l.pts[tree.selectedPt].y = wy;
        }
        tree.dirty = true;
      } else {
        const p = l.pts[tree.selectedPt];
        setR(l, tree.selectedPt, (px - views.w2s(p[v.h] || 0, p.y, v)[0]) / v.E.s);
        tree.dirty = true;
      }
    });
    cv.addEventListener('pointerup', () => { drag = null; });
    cv.addEventListener('pointerleave', () => { v.m = { x: 0, y: 0 }; });
    cv.addEventListener('wheel', (e) => {
      e.preventDefault();
      const f = e.deltaY < 0 ? 1.12 : 1 / 1.12;
      const [px, py] = pos(e);
      if (editor.mode === 'leaf') {
        if (v === front && !drag) {
          editor.leaf.ox = px - (px - editor.leaf.ox) * f;
          editor.leaf.oy = py - (py - editor.leaf.oy) * f;
          editor.leaf.s *= f;
        }
        return;
      }
      if (!drag) {
        v.E.ox = px - (px - v.E.ox) * f;
        v.E.oy = py - (py - v.E.oy) * f;
        v.E.s *= f;
      }
    }, { passive: false });
  };

  const delSel = (): void => {
    const l = tree.current;
    if (!l) return;
    doc.push('Delete');
    if (tree.selectedPt >= 0 && !(tree.selectedPt === 0 && l.parent) && l.pts.length > 2) {
      l.pts.splice(tree.selectedPt, 1);
      tree.lines.forEach((c) => {
        if (c.parent === l.id) {
          if (c.pt > tree.selectedPt) c.pt--;
          else if (c.pt === tree.selectedPt) c.pt = Math.max(0, tree.selectedPt - 1);
        }
      });
      tree.selectedPt = Math.min(tree.selectedPt, l.pts.length - 1);
      tree.dirty = true;
    } else tree.deleteLine(l.id);
  };

  return { attach, stop, delSel, dragRef: () => drag };
};
