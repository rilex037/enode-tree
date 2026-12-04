import { defaultSettings } from '@/stores/settings';
import { TEX_KEYS, type TreeLine, type TreeSettings, type LeafTextureDef, type TexKey, type ProjectFile } from '@/types/tree';
import type { useTreeStore } from '@/stores/tree';
import type { useSettingsStore } from '@/stores/settings';
import type { useLeafTextureStore } from '@/stores/textures';

type TreeStore = ReturnType<typeof useTreeStore>;
type SettingsStore = ReturnType<typeof useSettingsStore>;
type LeafStore = ReturnType<typeof useLeafTextureStore>;

interface Snapshot {
  L: TreeLine[];
  nid: number;
  sel: number;
  selPt: number;
  S: TreeSettings;
  lsel: number;
  LT: Array<{ u: number; ax: number; ay: number; rot: number; sc: number; f?: number; p?: number }>;
  tx: Record<TexKey, string>;
}

/**
 * Whole-document snapshots for undo/redo and project files: tree + settings +
 * leaf set + wood textures. One class so every consumer snapshots identically.
 */
export class DocumentService {
  constructor(
    private tree: TreeStore,
    private settings: SettingsStore,
    private leaf: LeafStore,
    private texUuid: () => Record<TexKey, string>,
    private restoreTex: (k: TexKey, uuid: string) => void,
  ) {}

  /** every leaf texture ever created, by uid: undo of "Remove leaf texture" must be able to bring it back */
  private allLeaf: Record<number, LeafTextureDef> = {};

  registerLeaf(def: LeafTextureDef): void {
    this.allLeaf[def.uid] = def;
  }

  snap(): string {
    const o: Snapshot = {
      L: this.tree.lines,
      nid: this.tree.nextId,
      sel: this.tree.selected,
      selPt: this.tree.selectedPt,
      S: { ...this.settings.$state } as TreeSettings,
      lsel: this.leaf.selected,
      LT: this.leaf.list.map((t) => ({ u: t.uid, ax: t.ax, ay: t.ay, rot: t.rot, sc: t.sc, f: t.fold, p: t.pinch })),
      tx: this.texUuid(),
    };
    return JSON.stringify(o);
  }

  load(s: string): void {
    const o = JSON.parse(s) as Snapshot;
    this.tree.lines = o.L;
    this.tree.nextId = o.nid;
    this.tree.selected = o.sel;
    this.tree.selectedPt = o.selPt;
    Object.assign(this.settings.$state, defaultSettings(), o.S);
    const restored = o.LT.map((q) => {
      const t = this.allLeaf[q.u];
      t.ax = q.ax;
      t.ay = q.ay;
      t.rot = q.rot;
      t.sc = q.sc;
      t.fold = q.f || 0;
      t.pinch = q.p || 0;
      return t;
    });
    this.leaf.list = restored;
    this.leaf.selected = Math.max(0, Math.min(o.lsel, restored.length - 1));
    const cur = this.texUuid();
    for (const k of TEX_KEYS) {
      if (cur[k] !== o.tx[k]) this.restoreTex(k, o.tx[k]);
    }
    if (this.tree.selected && !this.tree.byId(this.tree.selected)) {
      this.tree.selected = 0;
      this.tree.selectedPt = -1;
    }
    this.tree.dirty = true;
  }

  toProjectFile(texSrc: Record<TexKey, string | undefined>): ProjectFile {
    return {
      app: 'enode-tree',
      v: 8,
      S: { ...(this.settings.$state as TreeSettings) },
      L: this.tree.lines,
      nid: this.tree.nextId,
      tex: texSrc as ProjectFile['tex'],
      LT: this.leaf.list.map((t) => ({
        name: t.name,
        url: (t as LeafTextureDef & { url?: string }).url || (t.img as HTMLImageElement).src || '',
        ax: t.ax,
        ay: t.ay,
        rot: t.rot,
        sc: t.sc,
        fold: t.fold || 0,
        pinch: t.pinch || 0,
      })),
    };
  }

  loadProjectFile(o: ProjectFile): void {
    /* keys missing from older files fall back to defaults, so old projects load exactly as before */
    Object.assign(this.settings.$state, defaultSettings(), o.S);
    this.tree.lines = o.L;
    this.tree.nextId = o.nid;
    this.tree.selected = 0;
    this.tree.selectedPt = -1;
    this.leaf.selected = 0;
    this.tree.dirty = true;
  }
}
