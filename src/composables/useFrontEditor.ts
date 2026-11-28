import { ref } from 'vue';
import type { TreeLine } from '@/types/tree';
import { useTreeStore } from '@/stores/treeStore';
import { useTextureStore } from '@/stores/textureStore';
import { useEditorStore } from '@/stores/editorStore';
import { isTube, isFruit, isCut, byId } from '@/model/treeOps';
import { sampLine } from '@/engine/geometry';
import { PointMapper } from '@/utils/pointMapper';
import { clamp } from '@/utils/math';

const COL = '#d2b48c';

/** Nearest-point query result against a line's sampled polyline. */
interface Near {
  l: TreeLine;
  d: number;
  t: number;
  x: number;
  y: number;
  r: number;
}

type Drag =
  | { m: 'pan'; x: number; y: number }
  | { m: 'anc' }
  | { m: 'rad'; pu?: number }
  | { m: 'dot'; pu?: number }
  | null;

/**
 * The 2D front (tree) / leaf-anchor editor: canvas drawing plus all pointer
 * interactions (draw, extend, fork, insert dot, drag thickness, pan, zoom).
 * Ports the POC's 2D editor block verbatim in behaviour.
 */
export const useFrontEditor = () => {
  const tree = useTreeStore();
  const texs = useTextureStore();
  const editor = useEditorStore();

  const canvasEl = ref<HTMLCanvasElement | null>(null);
  const mouse = ref({ x: 0, y: 0 });
  const ED = new PointMapper(70, 0, 0, false); // front view
  const LE = new PointMapper(1, 0, 0, false); // leaf view
  let drag: Drag = null;

  const pos = (e: PointerEvent | WheelEvent): [number, number] => {
    const rc = canvasEl.value!.getBoundingClientRect();
    return [e.clientX - rc.left, e.clientY - rc.top];
  };

  /* ---------- hit testing (POC near / hitLine / nearestWood / hitDot) ---------- */

  const near = (l: TreeLine, px: number, py: number): Near | null => {
    const s = sampLine(l, tree.lines);
    let best: Near | null = null,
      bd = 1e9;
    for (let i = 0; i < s.length - 1; i++) {
      const [ax, ay] = ED.w2s(s[i].x, s[i].y),
        [bx, by] = ED.w2s(s[i + 1].x, s[i + 1].y),
        dx = bx - ax,
        dy = by - ay,
        q = clamp(((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)),
        d = Math.hypot(px - ax - dx * q, py - ay - dy * q);
      if (d < bd) {
        bd = d;
        const a = s[i],
          b = s[i + 1];
        best = {
          l,
          d,
          t: a.t + (b.t - a.t) * q,
          x: a.x + (b.x - a.x) * q,
          y: a.y + (b.y - a.y) * q,
          r: a.r + (b.r - a.r) * q,
        };
      }
    }
    return best;
  };

  const hitLine = (px: number, py: number): Near | null => {
    let b: Near | null = null;
    for (const l of tree.lines) {
      if (l.pts.length < 2) continue;
      const n = near(l, px, py);
      if (n && n.d < 6 && (!b || n.d < b.d)) b = n;
    }
    return b;
  };

  const nearestWood = (px: number, py: number): Near | null => {
    let b: Near | null = null,
      bs = 24;
    for (const l of tree.lines) {
      if (l.pts.length < 2 || !isTube(l) || isFruit(l, tree.lines)) continue;
      const n = near(l, px, py)!,
        s = n.d - n.r * ED.s;
      if (s < bs) {
        bs = s;
        b = n;
      }
    }
    return b;
  };

  const hitDot = (px: number, py: number): [TreeLine, number] | null => {
    const h: [TreeLine, number][] = [];
    for (const l of tree.lines)
      l.pts.forEach((p, k) => {
        const [x, y] = ED.w2s(p.x, p.y);
        if (Math.hypot(px - x, py - y) < 8) h.push([l, k]);
      });
    if (!h.length) return null;
    h.sort((a, b) => (a[1] === 0 && a[0].parent ? 1 : 0) - (b[1] === 0 && b[0].parent ? 1 : 0));
    const i = h.findIndex((a) => a[0].id === tree.sel && a[1] === tree.selPt);
    return h[(i + 1) % h.length];
  };

  /* ---------- editing actions (POC bindStart / emptyClick / stop) ---------- */

  const bindStart = (w: Near): void => {
    tree.push('New branch');
    const p = w.l;
    let k = Math.min(p.pts.length - 1, Math.round(w.t));
    const q = p.pts[k],
      [ax, ay] = ED.w2s(q.x, q.y),
      [bx, by] = ED.w2s(w.x, w.y);
    if (Math.hypot(ax - bx, ay - by) >= 12) k = tree.insertAt(p, w.t, w.x, w.y, w.r);
    const d = p.pts[k],
      c = tree.mkL(p.id, k, [{ x: d.x, y: d.y, r: d.r * 0.6 }]);
    tree.selectLine(c.id, 0);
  };

  const emptyClick = (px: number, py: number, shift: boolean): void => {
    const [wx, wy] = ED.s2w(px, py),
      l = tree.selectedLine;
    if (l && tree.selPt >= 0) {
      tree.push('Draw');
      const p = l.pts[tree.selPt];
      if (tree.selPt === l.pts.length - 1 && !shift) {
        l.pts.push({ x: wx, y: wy, r: Math.max(0.005, p.r * (l.parent ? 0.72 : 0.88)) });
        tree.setSelPt(tree.selPt + 1);
      } else {
        const c = tree.mkL(l.id, tree.selPt, [
          { x: p.x, y: p.y, r: p.r * 0.6 },
          { x: wx, y: wy, r: p.r * 0.43 },
        ]);
        tree.selectLine(c.id, 1);
      }
      tree.markDirty();
      return;
    }
    const w = nearestWood(px, py);
    if (w) {
      bindStart(w);
      return;
    }
    if (!tree.lines.length) {
      tree.push('Place trunk');
      const c = tree.mkL(0, 0, [{ x: wx, y: Math.abs(wy) < 0.3 ? 0 : wy, r: 0.14 }]);
      tree.selectLine(c.id, 0);
      return;
    }
    tree.selectLine(0, -1);
  };

  /* ---------- leaf anchor ---------- */

  const setAnc = (px: number, py: number): void => {
    const t = texs.selectedLeaf;
    if (!t) return;
    t.ax = clamp((px - LE.ox) / (t.img.width * LE.s));
    t.ay = 1 - clamp((py - LE.oy) / (t.img.height * LE.s));
    tree.markDirty();
  };

  /* ---------- pointer events (POC pointerdown/move/up, contextmenu, wheel) ---------- */

  const onContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
    if (editor.mode !== 'leaf') tree.stopDrawing();
  };

  const onPointerDown = (e: PointerEvent): void => {
    const cv = canvasEl.value!;
    cv.setPointerCapture(e.pointerId);
    const [px, py] = pos(e);
    if (e.button === 1 || editor.space || e.button === 2) {
      drag = { m: 'pan', x: px, y: py };
      return;
    }
    if (e.button !== 0) return;
    if (editor.mode === 'leaf') {
      tree.push('Move leaf anchor');
      drag = { m: 'anc' };
      setAnc(px, py);
      return;
    }
    const l = tree.selectedLine;
    if (l && tree.selPt >= 0 && isTube(l)) {
      const p = l.pts[tree.selPt],
        [x, y] = ED.w2s(p.x, p.y);
      if (Math.hypot(px - x - p.r * ED.s, py - y) < 7) {
        drag = { m: 'rad' };
        return;
      }
    }
    const hd = hitDot(px, py);
    if (hd) {
      tree.selectLine(hd[0].id, hd[1]);
      drag = { m: 'dot' };
      return;
    }
    const h = hitLine(px, py);
    if (h) {
      if (e.ctrlKey || e.metaKey) {
        tree.push('Insert dot');
        const idx = tree.insertAt(h.l, h.t, h.x, h.y, h.r);
        tree.selectLine(h.l.id, idx);
      } else if (h.l.id === tree.sel && tree.selPt < 0 && isTube(h.l)) bindStart(h);
      else tree.selectLine(h.l.id, -1);
      return;
    }
    emptyClick(px, py, e.shiftKey);
  };

  const onPointerMove = (e: PointerEvent): void => {
    const [px, py] = pos(e);
    mouse.value = { x: px, y: py };
    if (!drag) return;
    if (drag.m === 'pan') {
      const o = editor.mode === 'leaf' ? LE : ED;
      o.ox += px - drag.x;
      o.oy += py - drag.y;
      drag.x = px;
      drag.y = py;
      return;
    }
    if (drag.m === 'anc') {
      setAnc(px, py);
      return;
    }
    const l = tree.selectedLine;
    if (!l) return;
    if (!drag.pu) {
      tree.push(drag.m === 'rad' ? 'Dot thickness' : 'Move dot');
      drag.pu = 1;
    }
    if (drag.m === 'dot') {
      if (tree.selPt === 0 && l.parent) {
        const n = near(byId(tree.lines, l.parent)!, px, py);
        if (n) l.pt = n.t;
      } else {
        const [wx, wy] = ED.s2w(px, py);
        l.pts[tree.selPt].x = wx;
        l.pts[tree.selPt].y = wy;
      }
      tree.markDirty();
    } else {
      const p = l.pts[tree.selPt];
      tree.setRadius(l, tree.selPt, (px - ED.w2s(p.x, p.y)[0]) / ED.s);
      tree.markDirty();
    }
  };

  const onPointerUp = (): void => {
    drag = null;
  };

  const onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    const f = e.deltaY < 0 ? 1.12 : 1 / 1.12,
      [px, py] = pos(e);
    if (editor.mode === 'leaf') {
      if (!drag) LE.zoomAt(px, py, f);
      return;
    }
    if (!drag) ED.zoomAt(px, py, f);
  };

  /* ---------- drawing (POC draw2d / drawLeaf) ---------- */

  const prepCanvas = (): [CanvasRenderingContext2D, number, number] => {
    const cv = canvasEl.value!,
      rc = cv.getBoundingClientRect(),
      dp = devicePixelRatio,
      w = rc.width,
      h = rc.height;
    if (cv.width !== ((w * dp) | 0) || cv.height !== ((h * dp) | 0)) {
      cv.width = (w * dp) | 0;
      cv.height = (h * dp) | 0;
    }
    const g = cv.getContext('2d')!;
    g.setTransform(dp, 0, 0, dp, 0, 0);
    return [g, w, h];
  };

  const draw2d = (): void => {
    const [g2, w, h] = prepCanvas();
    if (!ED.init && w) ED.fit(w, h);
    g2.fillStyle = '#1b1b1f';
    g2.fillRect(0, 0, w, h);
    g2.lineWidth = 1;
    g2.strokeStyle = '#25252b';
    g2.beginPath();
    const st = ED.s;
    for (let x = ED.ox % st; x < w; x += st) {
      g2.moveTo(x, 0);
      g2.lineTo(x, h);
    }
    for (let y = ED.oy % st; y < h; y += st) {
      g2.moveTo(0, y);
      g2.lineTo(w, y);
    }
    g2.stroke();
    g2.strokeStyle = '#4a4a54';
    g2.beginPath();
    g2.moveTo(0, ED.oy);
    g2.lineTo(w, ED.oy);
    g2.stroke();
    if (!tree.lines.length) {
      g2.fillStyle = '#6b6b75';
      g2.textAlign = 'center';
      g2.fillText('Click to place the trunk base', w / 2, h / 2);
      g2.textAlign = 'left';
    }
    for (const l of tree.lines) {
      const s = sampLine(l, tree.lines),
        on = l.id === tree.sel,
        tb = isTube(l),
        c = isFruit(l, tree.lines) ? '#ee8a62' : tb ? COL : '#7fbf5a';
      if (tb && s.length > 1) {
        g2.fillStyle = c + (on ? '50' : '2c');
        g2.beginPath();
        const Ls: [number, number][] = [],
          Rs: [number, number][] = [];
        s.forEach((q, i) => {
          const a = s[Math.max(0, i - 1)],
            b = s[Math.min(s.length - 1, i + 1)],
            dx = b.x - a.x,
            dy = b.y - a.y,
            d = Math.hypot(dx, dy) || 1,
            nx = (-dy / d) * q.r,
            ny = (dx / d) * q.r;
          Ls.push(ED.w2s(q.x + nx, q.y + ny));
          Rs.push(ED.w2s(q.x - nx, q.y - ny));
        });
        [...Ls, ...Rs.reverse()].forEach((p, i) => (i ? g2.lineTo(...p) : g2.moveTo(...p)));
        g2.closePath();
        g2.fill();
      }
      g2.strokeStyle = on ? '#fff' : c;
      g2.lineWidth = on ? 2 : 1.2;
      g2.setLineDash(tb ? [] : [5, 4]);
      g2.beginPath();
      s.forEach((q, i) => {
        const p = ED.w2s(q.x, q.y);
        if (i) g2.lineTo(...p);
        else g2.moveTo(...p);
      });
      g2.stroke();
      g2.setLineDash([]);
      if (isCut(l, tree.lines) && l.pts.length > 1) {
        const a = l.pts[l.pts.length - 2],
          b = l.pts[l.pts.length - 1],
          [x, y] = ED.w2s(b.x, b.y),
          dx = b.x - a.x,
          dy = b.y - a.y,
          d = Math.hypot(dx, dy) || 1,
          m = Math.max(7, b.r * ED.s * 1.4);
        g2.strokeStyle = '#f0c060';
        g2.lineWidth = 3;
        g2.lineCap = 'round';
        g2.beginPath();
        g2.moveTo(x - (dy / d) * m, y - (dx / d) * m);
        g2.lineTo(x + (dy / d) * m, y + (dx / d) * m);
        g2.stroke();
      }
      l.pts.forEach((p, k) => {
        const [x, y] = ED.w2s(p.x, p.y),
          o = on && k === tree.selPt;
        if (!on && k === 0 && l.parent) return;
        g2.fillStyle = o ? '#5b9cf5' : '#111';
        g2.strokeStyle = o ? '#fff' : c;
        g2.lineWidth = 1.5;
        g2.beginPath();
        g2.arc(x, y, o ? 5 : 3.5, 0, 6.3);
        g2.fill();
        g2.stroke();
        if (o && tb) {
          const hx = x + p.r * ED.s;
          g2.strokeStyle = '#5b9cf5';
          g2.lineWidth = 1;
          g2.beginPath();
          g2.moveTo(x, y);
          g2.lineTo(hx, y);
          g2.stroke();
          g2.fillStyle = '#5b9cf5';
          g2.fillRect(hx - 3, y - 3, 6, 6);
        }
      });
    }
    const l = tree.selectedLine;
    if (l && tree.selPt >= 0 && !drag && mouse.value.x) {
      const [x, y] = ED.w2s(l.pts[tree.selPt].x, l.pts[tree.selPt].y);
      g2.strokeStyle = '#5b9cf5aa';
      g2.setLineDash([3, 4]);
      g2.beginPath();
      g2.moveTo(x, y);
      g2.lineTo(mouse.value.x, mouse.value.y);
      g2.stroke();
      g2.setLineDash([]);
    }
  };

  const drawLeaf = (): void => {
    const [g2, w, h] = prepCanvas();
    const t = texs.selectedLeaf;
    if (!t) return;
    g2.fillStyle = '#1b1b1f';
    g2.fillRect(0, 0, w, h);
    const W = t.img.width,
      H = t.img.height,
      iw = W * LE.s,
      ih = H * LE.s;
    if (!LE.init && w) {
      LE.s = Math.min((w - 40) / W, (h - 40) / H);
      LE.ox = (w - W * LE.s) / 2;
      LE.oy = (h - H * LE.s) / 2;
      LE.init = true;
    }
    g2.imageSmoothingEnabled = LE.s < 3;
    const cs = 16 * LE.s;
    g2.fillStyle = '#2a2a30';
    g2.fillRect(LE.ox, LE.oy, iw, ih);
    g2.fillStyle = '#3b3b44';
    for (let y = 0, k = 0; y < ih; y += cs, k++)
      for (let x = k % 2 ? cs : 0; x < iw; x += cs * 2)
        g2.fillRect(LE.ox + x, LE.oy + y, Math.min(cs, iw - x), Math.min(cs, ih - y));
    g2.drawImage(t.img as CanvasImageSource, LE.ox, LE.oy, iw, ih);
    const ax = LE.ox + t.ax * iw,
      ay = LE.oy + (1 - t.ay) * ih,
      ro = (t.rot * Math.PI) / 180,
      ux = -Math.sin(ro),
      uy = -Math.cos(ro);
    g2.strokeStyle = '#9fd06a';
    g2.lineWidth = 2;
    g2.beginPath();
    g2.moveTo(ax, ay);
    g2.lineTo(ax + ux * 46, ay + uy * 46);
    g2.stroke();
    g2.fillStyle = '#9fd06a';
    g2.beginPath();
    g2.moveTo(ax + ux * 56, ay + uy * 56);
    g2.lineTo(ax + ux * 42 - uy * 6, ay + uy * 42 + ux * 6);
    g2.lineTo(ax + ux * 42 + uy * 6, ay + uy * 42 - ux * 6);
    g2.closePath();
    g2.fill();
    g2.strokeStyle = '#5b9cf566';
    g2.lineWidth = 1;
    g2.beginPath();
    g2.moveTo(LE.ox, ay);
    g2.lineTo(LE.ox + iw, ay);
    g2.moveTo(ax, LE.oy);
    g2.lineTo(ax, LE.oy + ih);
    g2.stroke();
    g2.fillStyle = '#111';
    g2.strokeStyle = '#fff';
    g2.lineWidth = 3;
    g2.beginPath();
    g2.arc(ax, ay, 6, 0, 6.3);
    g2.fill();
    g2.stroke();
    g2.strokeStyle = '#5b9cf5';
    g2.lineWidth = 1.5;
    g2.beginPath();
    g2.arc(ax, ay, 6, 0, 6.3);
    g2.stroke();
    g2.fillStyle = '#8b8b95';
    g2.font = '11px system-ui,sans-serif';
    g2.fillText(`${t.name}  ·  anchor ${Math.round(t.ax * W)}, ${Math.round((1 - t.ay) * H)} px`, 8, h - 8);
  };

  const resetFrontView = (): void => {
    ED.init = false;
  };
  const resetLeafView = (): void => {
    LE.init = false;
  };

  return {
    canvasEl,
    mouse,
    ED,
    LE,
    onContextMenu,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onWheel,
    draw2d,
    drawLeaf,
    resetFrontView,
    resetLeafView,
  };
};
