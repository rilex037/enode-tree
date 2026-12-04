import type { TreeLine, TreeSettings, LeafTextureDef, ViewTransform, LineHit, LineSample, EditorMode } from '@/types/tree';
import { GeometryService } from '@/services/geometry-service';

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const COL = '#d2b48c';

/** Which horizontal axis a view edits. */
export type ViewAxis = 'x' | 'z';

export interface EditorView {
  cv: HTMLCanvasElement;
  g: CanvasRenderingContext2D;
  E: ViewTransform;
  h: ViewAxis;
  m: { x: number; y: number };
}

/**
 * The two orthographic node views of the SAME 3D lines (FRONT edits x,y; SIDE edits z,y),
 * plus the leaf editor canvas. Everything (select, drag, draw, bind, insert, thickness)
 * works the same in both views.
 */
export class CanvasViewService {
  front!: EditorView;
  side!: EditorView;
  constructor(
    cv2: HTMLCanvasElement,
    cv3: HTMLCanvasElement,
    /** the leaf editor's pan/zoom: ONE object shared with the gestures (editor store), so what you click is what is drawn */
    private leafView: ViewTransform,
    private lines: () => TreeLine[],
    private settings: () => TreeSettings,
    private leafTextures: () => LeafTextureDef[],
    private leafSelected: () => number,
    private helpers: { byId: (id: number) => TreeLine | undefined; isFruit: (l: TreeLine) => boolean; isTube: (l: TreeLine) => boolean; isCut: (l: TreeLine) => boolean },
  ) {
    this.front = { cv: cv2, g: cv2.getContext('2d')!, E: { s: 70, ox: 0, oy: 0, init: 0 }, h: 'x', m: { x: 0, y: 0 } };
    this.side = { cv: cv3, g: cv3.getContext('2d')!, E: { s: 70, ox: 0, oy: 0, init: 0 }, h: 'z', m: { x: 0, y: 0 } };
  }

  w2s(x: number, y: number, v: EditorView = this.front): [number, number] {
    return [v.E.ox + x * v.E.s, v.E.oy - y * v.E.s];
  }

  s2w(x: number, y: number, v: EditorView = this.front): [number, number] {
    return [(x - v.E.ox) / v.E.s, (v.E.oy - y) / v.E.s];
  }

  private samp(l: TreeLine, v: EditorView): LineSample[] {
    const m = l.pts.length, h = v.h;
    if (m < 2) return l.pts.map((p, i) => ({ x: p[h] || 0, y: p.y, r: p.r, t: i }));
    const c = GeometryService.curve2(l);
    const o: LineSample[] = [];
    const N = (m - 1) * 10;
    const rs = l.pts.map((p) => p.r);
    const rf = this.helpers.isFruit(l) ? GeometryService.smoothR : GeometryService.lerpR;
    for (let i = 0; i <= N; i++) {
      const q = c.getPoint(i / N);
      o.push({ x: q[h], y: q.y, r: rf(rs, (i / N) * (m - 1)), t: (i / N) * (m - 1) });
    }
    return o;
  }

  near(l: TreeLine, px: number, py: number, v: EditorView = this.front): LineHit | null {
    const s = this.samp(l, v);
    let best: LineHit | null = null, bd = 1e9;
    for (let i = 0; i < s.length - 1; i++) {
      const [ax, ay] = this.w2s(s[i].x, s[i].y, v);
      const [bx, by] = this.w2s(s[i + 1].x, s[i + 1].y, v);
      const dx = bx - ax, dy = by - ay;
      const q = clamp(((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1));
      const d = Math.hypot(px - ax - dx * q, py - ay - dy * q);
      if (d < bd) {
        bd = d;
        const a = s[i], b = s[i + 1];
        best = { l, d, t: a.t + (b.t - a.t) * q, x: a.x + (b.x - a.x) * q, y: a.y + (b.y - a.y) * q, r: a.r + (b.r - a.r) * q };
      }
    }
    return best;
  }

  hitLine(px: number, py: number, v: EditorView = this.front): LineHit | null {
    let b: LineHit | null = null;
    for (const l of this.lines()) {
      if (l.pts.length < 2) continue;
      const n = this.near(l, px, py, v);
      if (n && n.d < 6 && (!b || n.d < b.d)) b = n;
    }
    return b;
  }

  nearestWood(px: number, py: number, v: EditorView = this.front): LineHit | null {
    let b: LineHit | null = null, bs = 24;
    for (const l of this.lines()) {
      if (l.pts.length < 2 || !this.helpers.isTube(l) || this.helpers.isFruit(l)) continue;
      const n = this.near(l, px, py, v);
      if (!n) continue;
      const s = n.d - n.r * v.E.s;
      if (s < bs) { bs = s; b = n; }
    }
    return b;
  }

  hitDot(px: number, py: number, sel: number, selPt: number, v: EditorView = this.front): [TreeLine, number] | null {
    const h: Array<[TreeLine, number]> = [];
    for (const l of this.lines()) {
      l.pts.forEach((p, k) => {
        const [x, y] = this.w2s(p[v.h] || 0, p.y, v);
        if (Math.hypot(px - x, py - y) < 8) h.push([l, k]);
      });
    }
    if (!h.length) return null;
    h.sort((a, b) => ((a[1] === 0 && a[0].parent ? 1 : 0) - (b[1] === 0 && b[0].parent ? 1 : 0)));
    const i = h.findIndex((a) => a[0].id === sel && a[1] === selPt);
    return h[(i + 1) % h.length];
  }

  /** in the SIDE view only the selected line, its parents and its children are drawn solid */
  relSet(cur: TreeLine | undefined, sel: number): Set<number> | null {
    if (!cur) return null;
    const s = new Set<number>([cur.id]);
    let l: TreeLine | undefined = cur;
    while (l && l.parent) {
      s.add(l.parent);
      l = this.helpers.byId(l.parent);
    }
    const add = (id: number): void => {
      for (const c of this.lines()) {
        if (c.parent === id && !s.has(c.id)) { s.add(c.id); add(c.id); }
      }
    };
    add(cur.id);
    return s;
  }

  drawView(v: EditorView, sel: number, selPt: number, drag: unknown, mode: EditorMode): void {
    const { cv, g, E } = v;
    const rc = cv.getBoundingClientRect(), dp = devicePixelRatio;
    const w = rc.width, h = rc.height;
    if (!w || !h) return;
    if (cv.width !== (w * dp | 0) || cv.height !== (h * dp | 0)) { cv.width = w * dp | 0; cv.height = h * dp | 0; }
    if (!E.init) {
      if (w < 2 || h < 2) return;
      E.ox = w / 2;
      E.oy = h - 50;
      E.s = Math.min(70, (h - 90) / 5.2);
      E.init = 1;
    }
    const H = (p: { x?: number; z?: number; y: number; r: number }) => p[v.h] || 0;
    const side = v === this.side;
    g.setTransform(dp, 0, 0, dp, 0, 0);
    g.fillStyle = '#1b1b1f';
    g.fillRect(0, 0, w, h);
    g.lineWidth = 1;
    g.strokeStyle = '#25252b';
    g.beginPath();
    const st = E.s;
    for (let x = E.ox % st; x < w; x += st) { g.moveTo(x, 0); g.lineTo(x, h); }
    for (let y = E.oy % st; y < h; y += st) { g.moveTo(0, y); g.lineTo(w, y); }
    g.stroke();
    g.strokeStyle = '#4a4a54';
    g.beginPath();
    g.moveTo(0, E.oy); g.lineTo(w, E.oy); g.stroke();
    g.strokeStyle = '#34343c';
    g.setLineDash([4, 5]);
    g.beginPath();
    g.moveTo(E.ox, 0); g.lineTo(E.ox, h); g.stroke();
    g.setLineDash([]);
    const L = this.lines();
    if (!L.length && !side) {
      g.fillStyle = '#6b6b75'; g.textAlign = 'center';
      g.fillText('Click to place the trunk base', w / 2, h / 2);
      g.textAlign = 'left';
    }
    if (side) {
      g.fillStyle = '#5c5c66'; g.font = '11px system-ui,sans-serif';
      g.textAlign = 'left'; g.fillText('← back', 8, h - 8);
      g.textAlign = 'right'; g.fillText('front →', w - 8, h - 8);
      g.textAlign = 'left';
    }
    const rel = side ? this.relSet(L.find((l) => l.id === sel), sel) : null;
    for (const l of L) {
      const s = this.samp(l, v);
      const on = l.id === sel, tb = this.helpers.isTube(l);
      const c = this.helpers.isFruit(l) ? '#ee8a62' : tb ? COL : '#7fbf5a';
      g.globalAlpha = rel && !rel.has(l.id) ? 0.28 : 1;
      if (tb && s.length > 1) {
        g.fillStyle = c + (on ? '50' : '2c');
        g.beginPath();
        const Ls: Array<[number, number]> = [], Rs: Array<[number, number]> = [];
        s.forEach((q, i) => {
          const a = s[Math.max(0, i - 1)], b = s[Math.min(s.length - 1, i + 1)];
          const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1;
          const nx = (-dy / d) * q.r, ny = (dx / d) * q.r;
          Ls.push(this.w2s(q.x + nx, q.y + ny, v));
          Rs.push(this.w2s(q.x - nx, q.y - ny, v));
        });
        [...Ls, ...Rs.reverse()].forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
        g.closePath();
        g.fill();
      }
      g.strokeStyle = on ? '#fff' : c;
      g.lineWidth = on ? 2 : 1.2;
      g.setLineDash(tb ? [] : [5, 4]);
      g.beginPath();
      s.forEach((q, i) => {
        const p = this.w2s(q.x, q.y, v);
        if (i) g.lineTo(p[0], p[1]);
        else g.moveTo(p[0], p[1]);
      });
      g.stroke();
      g.setLineDash([]);
      if (this.helpers.isCut(l) && l.pts.length > 1) {
        const a = l.pts[l.pts.length - 2], b = l.pts[l.pts.length - 1];
        const [x, y] = this.w2s(H(b), b.y, v);
        const dx = H(b) - H(a), dy = b.y - a.y, d = Math.hypot(dx, dy) || 1;
        const m2 = Math.max(7, b.r * E.s * 1.4);
        g.strokeStyle = '#f0c060'; g.lineWidth = 3; g.lineCap = 'round';
        g.beginPath();
        g.moveTo(x - (dy / d) * m2, y - (dx / d) * m2);
        g.lineTo(x + (dy / d) * m2, y + (dx / d) * m2);
        g.stroke();
      }
      l.pts.forEach((p, k) => {
        const [x, y] = this.w2s(H(p), p.y, v);
        const o = on && k === selPt;
        if (!on && k === 0 && l.parent) return;
        g.fillStyle = o ? '#5b9cf5' : '#111';
        g.strokeStyle = o ? '#fff' : c;
        g.lineWidth = 1.5;
        g.beginPath();
        g.arc(x, y, o ? 5 : 3.5, 0, 6.3);
        g.fill(); g.stroke();
      });
    }
    g.globalAlpha = 1;
    const l = L.find((q) => q.id === sel);
    if (l && selPt >= 0 && !drag && v.m.x > 0) {
      const [x, y] = this.w2s(H(l.pts[selPt]), l.pts[selPt].y, v);
      g.strokeStyle = '#5b9cf5aa';
      g.setLineDash([3, 4]);
      g.beginPath();
      g.moveTo(x, y); g.lineTo(v.m.x, v.m.y); g.stroke();
      g.setLineDash([]);
    }
  }

  /** the leaf editor canvas: image + checkerboard + anchor crosshair */
  drawLeaf(cv2: HTMLCanvasElement, g2: CanvasRenderingContext2D, anchorEl: HTMLElement | null): void {
    const rc = cv2.getBoundingClientRect(), dp = devicePixelRatio;
    const w = rc.width, h = rc.height;
    if (cv2.width !== (w * dp | 0) || cv2.height !== (h * dp | 0)) { cv2.width = w * dp | 0; cv2.height = h * dp | 0; }
    const t = this.leafTextures()[this.leafSelected()];
    if (!t) return;
    const LE = this.leafView;
    g2.setTransform(dp, 0, 0, dp, 0, 0);
    g2.fillStyle = '#1b1b1f';
    g2.fillRect(0, 0, w, h);
    const W = t.img.width, Hi = t.img.height;
    const iw = W * LE.s, ih = Hi * LE.s;
    if (!LE.init && w) { LE.s = Math.min((w - 40) / W, (h - 40) / Hi); LE.ox = (w - W * LE.s) / 2; LE.oy = (h - Hi * LE.s) / 2; LE.init = 1; }
    g2.imageSmoothingEnabled = LE.s < 3;
    const cs = 16 * LE.s;
    g2.fillStyle = '#2a2a30';
    g2.fillRect(LE.ox, LE.oy, iw, ih);
    g2.fillStyle = '#3b3b44';
    for (let y = 0, k = 0; y < ih; y += cs, k++) {
      for (let x = k % 2 ? cs : 0; x < iw; x += cs * 2) {
        g2.fillRect(LE.ox + x, LE.oy + y, Math.min(cs, iw - x), Math.min(cs, ih - y));
      }
    }
    g2.drawImage(t.img as CanvasImageSource, LE.ox, LE.oy, iw, ih);
    const ax = LE.ox + t.ax * iw, ay = LE.oy + (1 - t.ay) * ih;
    const ro = t.rot * Math.PI / 180, ux = -Math.sin(ro), uy = -Math.cos(ro);
    g2.strokeStyle = '#9fd06a'; g2.lineWidth = 2;
    g2.beginPath(); g2.moveTo(ax, ay); g2.lineTo(ax + ux * 46, ay + uy * 46); g2.stroke();
    g2.fillStyle = '#9fd06a';
    g2.beginPath();
    g2.moveTo(ax + ux * 56, ay + uy * 56);
    g2.lineTo(ax + ux * 42 - uy * 6, ay + uy * 42 + ux * 6);
    g2.lineTo(ax + ux * 42 + uy * 6, ay + uy * 42 - ux * 6);
    g2.closePath(); g2.fill();
    g2.strokeStyle = '#5b9cf566'; g2.lineWidth = 1;
    g2.beginPath();
    g2.moveTo(LE.ox, ay); g2.lineTo(LE.ox + iw, ay);
    g2.moveTo(ax, LE.oy); g2.lineTo(ax, LE.oy + ih);
    g2.stroke();
    g2.fillStyle = '#111'; g2.strokeStyle = '#fff'; g2.lineWidth = 3;
    g2.beginPath(); g2.arc(ax, ay, 6, 0, 6.3); g2.fill(); g2.stroke();
    g2.strokeStyle = '#5b9cf5'; g2.lineWidth = 1.5;
    g2.beginPath(); g2.arc(ax, ay, 6, 0, 6.3); g2.stroke();
    g2.fillStyle = '#8b8b95'; g2.font = '11px system-ui,sans-serif';
    g2.fillText(`${t.name}  ·  anchor ${Math.round(t.ax * W)}, ${Math.round((1 - t.ay) * Hi)} px`, 8, h - 8);
    if (anchorEl) anchorEl.textContent = `${Math.round(t.ax * W)}, ${Math.round((1 - t.ay) * Hi)} px (of ${W}×${Hi})`;
  }
}
