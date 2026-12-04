/**
 * Node text: the whole node graph as plain text you can read, edit, copy and paste.
 *
 *   # comments start with # and run to the end of the line
 *   @1                      a line (trunk). Every line starts with  @id
 *     0 0 0 0.16            then one dot per row:  x y z r   (y up, z toward the camera, r = radius in metres)
 *     0.04 1.1 0.02 0.125
 *   @2 <1@2 k=0.5 tube      a branch bound to line 1 at dot 2:   <parent@dot   (dot may be fractional: <1@2.4)
 *     0 0 0 0.1                                                  k=  = base thickness ratio vs the parent (default 0.6)
 *     0.9 0.5 0.35 0.06                                          shape word (optional): tube | plane | fruit
 *
 * Whitespace, commas and indentation do not matter. A dot row may stop early: "x y" , "x y z" or "x y z r"
 * (missing z = 0, missing r = the previous radius tapered, so a hand-typed line is just a list of "x y").
 */
import type { LineShape, TreeLine } from '@/types/tree';

export interface NodeTextError { line: number; msg: string }
export type ParseResult = { ok: true; lines: TreeLine[]; nextId: number } | { ok: false; error: NodeTextError };

const SHAPES: LineShape[] = ['auto', 'tube', 'plane', 'fruit'];
const NUM = /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i;

/** shortest readable number: 3 decimals (4 for radii), no trailing zeros, never "-0" */
const fmt = (v: number, d = 3): string => {
  const m = 10 ** d;
  const r = Math.round((v || 0) * m) / m;
  return String(Object.is(r, -0) ? 0 : r);
};

export const HEADER = '# Enode nodes · @id [<parent@dot] [k=0.6] [tube|plane|fruit] · then one dot per row: x y z r  (y up, z toward camera)';

export const serializeNodes = (lines: TreeLine[]): string => {
  const out: string[] = [HEADER];
  for (const l of lines) {
    let h = '@' + l.id;
    if (l.parent) h += ` <${l.parent}@${fmt(l.pt, 3)}`;
    if (Math.abs(l.k - 0.6) > 1e-6) h += ` k=${fmt(l.k, 3)}`;
    if (l.shape && l.shape !== 'auto') h += ' ' + l.shape;
    out.push(h);
    for (const p of l.pts) out.push(`  ${fmt(p.x)} ${fmt(p.y)} ${fmt(p.z || 0)} ${fmt(p.r, 4)}`);
  }
  return out.join('\n') + '\n';
};

const fail = (line: number, msg: string): ParseResult => ({ ok: false, error: { line, msg } });

export const parseNodes = (text: string): ParseResult => {
  const lines: TreeLine[] = [];
  const byId = new Map<number, TreeLine>();
  let cur: TreeLine | null = null;
  let curLine = 0;
  const raw = text.split(/\r?\n/);

  for (let i = 0; i < raw.length; i++) {
    const ln = i + 1;
    const s = raw[i].replace(/#.*$/, '').trim();
    if (!s) continue;
    const tok = s.split(/[\s,]+/).filter(Boolean);

    if (tok[0].startsWith('@')) {
      if (cur && !cur.pts.length) return fail(curLine, `@${cur.id} has no dots`);
      let idTok = tok[0].slice(1);
      let rest = tok.slice(1);
      if (!idTok && rest.length) { idTok = rest[0]; rest = rest.slice(1); }   // "@ 5"
      if (!/^\d+$/.test(idTok)) return fail(ln, 'expected a whole number after @ (e.g. @3)');
      const id = +idTok;
      if (id < 1) return fail(ln, 'ids start at 1');
      if (byId.has(id)) return fail(ln, `id @${id} is used twice`);
      const l: TreeLine = { id, parent: 0, pt: 0, k: 0.6, shape: 'auto', pts: [] };
      for (const t of rest) {
        let m: RegExpMatchArray | null;
        if ((m = t.match(/^<(\d+)(?:@([-+]?[\d.]+))?$/))) {
          l.parent = +m[1];
          l.pt = m[2] === undefined ? 0 : +m[2];
          if (!Number.isFinite(l.pt)) return fail(ln, `bad dot index in "${t}"`);
        } else if ((m = t.match(/^k=(.+)$/i))) {
          if (!NUM.test(m[1])) return fail(ln, `k needs a number, got "${m[1]}"`);
          l.k = +m[1];
        } else if (SHAPES.includes(t.toLowerCase() as LineShape)) {
          l.shape = t.toLowerCase() as LineShape;
        } else {
          return fail(ln, `don't know "${t}" (expected <parent@dot, k=…, tube, plane or fruit)`);
        }
      }
      if (l.parent === id) return fail(ln, `@${id} cannot be bound to itself`);
      lines.push(l);
      byId.set(id, l);
      cur = l;
      curLine = ln;
      continue;
    }

    if (!cur) return fail(ln, 'dots must come after a line header like  @1');
    if (tok.length < 2 || tok.length > 4 || !tok.every((t) => NUM.test(t))) return fail(ln, `a dot is 2–4 numbers (x y [z [r]]), got "${s}"`);
    const n = tok.map(Number);
    const prev = cur.pts[cur.pts.length - 1];
    const r = n[3] ?? (prev ? Math.max(0.004, prev.r * (cur.parent ? 0.72 : 0.88)) : cur.parent ? 0.05 : 0.14);
    if (r <= 0) return fail(ln, 'radius must be above 0');
    cur.pts.push({ x: n[0], y: n[1], z: n[2] ?? 0, r });
  }
  if (cur && !cur.pts.length) return fail(curLine, `@${cur.id} has no dots`);

  /* parents must exist and not loop; order the lines parents-first (the editor binds in that order) */
  for (const l of lines) {
    if (l.parent && !byId.has(l.parent)) return fail(0, `@${l.id} is bound to @${l.parent}, which is not in the text`);
  }
  const done = new Set<number>();
  const ordered: TreeLine[] = [];
  const visit = (l: TreeLine, path: Set<number>): boolean => {
    if (done.has(l.id)) return true;
    if (path.has(l.id)) return false;
    path.add(l.id);
    if (l.parent && !visit(byId.get(l.parent)!, path)) return false;
    done.add(l.id);
    ordered.push(l);
    return true;
  };
  for (const l of lines) if (!visit(l, new Set())) return fail(0, `@${l.id} is part of a binding loop`);
  return { ok: true, lines: ordered, nextId: ordered.reduce((m, l) => Math.max(m, l.id), 0) + 1 };
};
