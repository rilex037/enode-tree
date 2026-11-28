import { defineStore } from 'pinia';
import { ref, computed } from 'vue';
import type { TreeLine, TreeSettings, LeafTexture } from '@/types/tree';
import { DEFAULT_SETTINGS } from '@/types/tree';
import * as ops from '@/model/treeOps';
import { clamp } from '@/utils/math';

const BUD = 10000;

/**
 * The document store: lines, selection, settings, undo/redo.
 * Snapshots are whole-document (tree + settings + leaf set + textures), labelled;
 * drags and slider moves coalesce into one step (POC push/touch).
 */
export const useTreeStore = defineStore('treeStore', () => {
  /* ---------- document ---------- */
  const lines = ref<TreeLine[]>([]);
  const nid = ref(1);
  const sel = ref(0);
  const selPt = ref(-1);
  const settings = ref<TreeSettings>({ ...DEFAULT_SETTINGS });
  const dirty = ref(1); // 1 = rebuild needed
  const tris = ref(0);

  const selectedLine = computed(() => ops.byId(lines.value, sel.value));
  const budget = BUD;

  /* ---------- undo / redo ---------- */
  const H = ref<{ s: string; label: string }[]>([]);
  const Rd = ref<{ s: string; label: string }[]>([]);
  let lastK = '';
  let lastT = 0;

  // Filled by the app at startup: snapshot needs the leaf/texture registries.
  let snapshotExtras: () => Record<string, unknown> = () => ({});
  let loadExtras: (o: Record<string, unknown>) => void = () => {};

  /** Wire in the leaf/texture snapshot hooks (set by useLeafStore wiring in main). */
  const bindSnapshotHooks = (
    snap: () => Record<string, unknown>,
    load: (o: Record<string, unknown>) => void,
  ) => {
    snapshotExtras = snap;
    loadExtras = load;
  };

  const snap = (): string =>
    JSON.stringify({
      L: lines.value,
      nid: nid.value,
      sel: sel.value,
      selPt: selPt.value,
      S: settings.value,
      ...snapshotExtras(),
    });

  const push = (label = 'Edit'): void => {
    H.value.push({ s: snap(), label });
    if (H.value.length > 200) H.value.shift();
    Rd.value = [];
    lastK = '';
  };

  /** Coalescing push: same key within 800 ms merges into one history step. */
  const touch = (k: string, label?: string): void => {
    const n = performance.now();
    if (k !== lastK || n - lastT > 800) push(label);
    lastK = k;
    lastT = n;
  };

  const load = (s: string): void => {
    const o = JSON.parse(s);
    lines.value = o.L;
    nid.value = o.nid;
    sel.value = o.sel;
    selPt.value = o.selPt;
    Object.assign(settings.value, o.S);
    loadExtras(o);
    if (sel.value && !ops.byId(lines.value, sel.value)) {
      sel.value = 0;
      selPt.value = -1;
    }
    lastK = '';
    dirty.value = 1;
  };

  const undo = (): void => {
    if (!H.value.length) return;
    const e = H.value.pop()!;
    Rd.value.push({ s: snap(), label: e.label });
    load(e.s);
  };

  const redo = (): void => {
    if (!Rd.value.length) return;
    const e = Rd.value.pop()!;
    H.value.push({ s: snap(), label: e.label });
    load(e.s);
  };

  const undoLabel = computed(() => (H.value.length ? H.value[H.value.length - 1].label : ''));
  const redoLabel = computed(() => (Rd.value.length ? Rd.value[Rd.value.length - 1].label : ''));

  /* ---------- document editing ---------- */

  const markDirty = (): void => {
    dirty.value = 1;
  };

  const mkL = (parent: number, pt: number, pts: { x: number; y: number; r: number }[]): TreeLine => {
    const l: TreeLine = { id: nid.value++, parent, pt, k: 0.6, shape: 'auto', pts };
    lines.value.push(l);
    return l;
  };

  const newDoc = (): void => {
    push('New');
    lines.value = [];
    nid.value = 1;
    sel.value = 0;
    selPt.value = -1;
    dirty.value = 1;
  };

  const sample = (): void => {
    lines.value = [];
    nid.value = 1;
    ops.sampleDoc(mkL);
    dirty.value = 1;
  };

  const selectLine = (id: number, pt = -1): void => {
    sel.value = id;
    selPt.value = pt;
    dirty.value = 1;
  };

  const setSelPt = (pt: number): void => {
    selPt.value = pt;
  };

  const removeLine = (id: number): void => {
    const { lines: kept } = ops.delLine(lines.value, id);
    lines.value = kept;
    sel.value = 0;
    selPt.value = -1;
    dirty.value = 1;
  };

  /** Delete selection: a dot when possible, otherwise the line (POC delSel). */
  const deleteSelection = (): void => {
    const l = selectedLine.value;
    if (!l) return;
    push('Delete');
    const rest = ops.delDot(l, lines.value, selPt.value);
    if (rest === null) {
      removeLine(l.id);
    } else {
      selPt.value = rest;
      dirty.value = 1;
    }
  };

  /** Stop drawing; a single-dot scratch line is discarded (POC stop). */
  const stopDrawing = (): void => {
    const l = selectedLine.value;
    if (l && l.pts.length < 2) lines.value = lines.value.filter((x) => x !== l);
    sel.value = 0;
    selPt.value = -1;
    dirty.value = 1;
  };

  /* thin wrappers so components don't import ops directly with 3 args */
  const relinkNow = (): void => ops.relink(lines.value);
  const setRadius = (l: TreeLine, i: number, r: number): void => ops.setR(l, lines.value, i, r);
  const insertAt = (l: TreeLine, t: number, x: number, y: number, r: number): number =>
    ops.insAt(l, lines.value, t, x, y, r);
  const lineIsFruit = (l: TreeLine): boolean => ops.isFruit(l, lines.value);
  const lineIsCut = (l: TreeLine): boolean => ops.isCut(l, lines.value);

  const clampedSelPt = computed(() =>
    selectedLine.value ? clamp(selPt.value, -1, selectedLine.value.pts.length - 1) : -1,
  );

  return {
    lines,
    nid,
    sel,
    selPt,
    settings,
    dirty,
    tris,
    budget,
    selectedLine,
    clampedSelPt,
    H,
    Rd,
    undoLabel,
    redoLabel,
    bindSnapshotHooks,
    push,
    touch,
    undo,
    redo,
    load,
    markDirty,
    mkL,
    newDoc,
    sample,
    selectLine,
    setSelPt,
    removeLine,
    deleteSelection,
    stopDrawing,
    relinkNow,
    setRadius,
    insertAt,
    lineIsFruit,
    lineIsCut,
  };
});

/** Leaf registry type used by the snapshot hooks (avoids a circular import). */
export type LeafSnapshot = { LT: LeafTexture[]; lsel: number; tx: Record<string, string> };
