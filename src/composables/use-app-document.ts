import { markRaw } from 'vue';
import { useTreeStore } from '@/stores/tree';
import { useSettingsStore } from '@/stores/settings';
import { useLeafTextureStore, useTextureStore } from '@/stores/textures';
import { useEditorStore } from '@/stores/editor';
import { useUndoStore } from '@/stores/undo';
import { DocumentService } from '@/services/document-service';
import { TextureService } from '@/services/texture-service';
import { leafProc } from '@/services/texture-service';
import * as THREE from 'three';
import { TEX_KEYS, type TexKey, type LeafTextureDef, type ProjectFile } from '@/types/tree';
import { loadImage } from '@/services/texture-loader';

/**
 * The document composable: owns the DocumentService (snapshots), wires undo/redo
 * into the stores, creates leaf textures, and handles project open/save.
 */
export const useAppDocument = () => {
  const tree = useTreeStore();
  const settings = useSettingsStore();
  const leafStore = useLeafTextureStore();
  const textureStore = useTextureStore();
  const editor = useEditorStore();
  const undo = useUndoStore();

  const textureService = new TextureService();
  textureStore.init(textureService);

  const texUuid = (): Record<TexKey, string> =>
    Object.fromEntries(TEX_KEYS.map((k) => [k, textureStore.tex[k].uuid])) as Record<TexKey, string>;
  /** the app component plugs in the function that also repoints the scene's uniforms */
  const hooks: { applyTex: ((k: TexKey, t: THREE.Texture) => void) | null } = { applyTex: null };
  const restoreTex = (k: TexKey, uuid: string): void => {
    const t = textureService.registry[uuid];
    if (!t) return;
    if (hooks.applyTex) hooks.applyTex(k, t);
    else textureStore.setTex(k, t);
  };

  const doc = new DocumentService(tree, settings, leafStore, texUuid, restoreTex);

  const push = (label: string): void => undo.push(doc.snap(), label);
  const touch = (k: string, label: string): void => undo.touch(k, label, () => doc.snap());

  const undoNow = (): void => {
    const e = undo.popUndo(() => doc.snap());
    if (e) { doc.load(e.s); editor.leaf.init = 0; }
  };
  const redoNow = (): void => {
    const e = undo.popRedo(() => doc.snap());
    if (e) { doc.load(e.s); editor.leaf.init = 0; }
  };

  const mkLeafTexture = (img: HTMLImageElement | HTMLCanvasElement, name: string, tex: THREE.Texture, mat: THREE.ShaderMaterial): LeafTextureDef => {
    const def: LeafTextureDef & { tex: THREE.Texture; mat: THREE.ShaderMaterial; url: string } = {
      uid: leafStore.uid++,
      name,
      img,
      ax: 0.5,
      ay: 0.03,
      rot: 0,
      sc: 1,
      tex: markRaw(tex),
      mat: markRaw(mat),
      url: img instanceof HTMLCanvasElement ? (img as HTMLCanvasElement).toDataURL() : img.src,
    };
    doc.registerLeaf(def);
    return def;
  };

  const newDoc = (): void => {
    push('New');
    tree.clear();
  };

  const saveProj = (): void => {
    const texSrc = Object.fromEntries(TEX_KEYS.map((k) => [k, undefined])) as Record<TexKey, string | undefined>;
    /* only textures the user loaded carry their source; the procedural defaults are rebuilt on open */
    for (const k of TEX_KEYS) texSrc[k] = (textureStore.tex[k] as unknown as { src?: string }).src;
    const o: ProjectFile = doc.toProjectFile(texSrc);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(o)], { type: 'application/json' }));
    a.download = 'enode-tree.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  };

  const openProj = async (file: File, mkMat: (t: THREE.Texture) => THREE.ShaderMaterial, mkLeafTexOf: (img: HTMLImageElement) => THREE.Texture, mkWoodTexOf: (k: TexKey, img: HTMLImageElement) => THREE.Texture, applyTex: (k: TexKey, t: THREE.Texture) => void, rebuildLeafPanel: () => void): Promise<void> => {
    const txt = await file.text();
    const o = JSON.parse(txt) as ProjectFile;
    if (o.app !== 'enode-tree') throw new Error('not an Enode Tree project');
    const ld = loadImage;
    const lts = await Promise.all((o.LT || []).map((q) => ld(q.url)));
    const txs: Partial<Record<TexKey, HTMLImageElement>> = {};
    for (const k of TEX_KEYS) {
      if (o.tex && o.tex[k]) txs[k] = await ld(o.tex[k]!);
    }
    push('Open project');
    doc.loadProjectFile(o);
    if (lts.length) {
      leafStore.list = [];
      o.LT.forEach((q, i) => {
        const tex = mkLeafTexOf(lts[i]);
        const def = mkLeafTexture(lts[i], q.name, tex, mkMat(tex));
        def.ax = q.ax; def.ay = q.ay; def.rot = q.rot; def.sc = q.sc; def.fold = q.fold || 0; def.pinch = q.pinch || 0;
        leafStore.list.push(def);
      });
      leafStore.selected = 0;
    }
    for (const k of TEX_KEYS) {
      if (txs[k]) {
        const t = mkWoodTexOf(k, txs[k]!);
        (t as unknown as { src?: string }).src = o.tex[k];
        applyTex(k, t);
      } else applyTex(k, textureService.defaultTex[k]);   /* not in the file: back to the default */
    }
    editor.leaf.init = 0;
    rebuildLeafPanel();
  };

  /** default branchlets: the images from public/textures when they loaded, else the procedural ones */
  const defaultLeafTextures = (mkMat: (t: THREE.Texture) => THREE.ShaderMaterial, mkTexOf: (img: HTMLCanvasElement | HTMLImageElement) => THREE.Texture, loaded: Array<{ name: string; img: HTMLImageElement }> = []): void => {
    const mk = (img: HTMLCanvasElement | HTMLImageElement, name: string): LeafTextureDef => {
      const tex = mkTexOf(img);
      return mkLeafTexture(img, name, tex, mkMat(tex));
    };
    leafStore.list = loaded.length
      ? loaded.map((l) => mk(l.img, l.name))
      : [mk(leafProc('#a6d65a', '#3f6a1f', 76), 'Leaf A'), mk(leafProc('#c9dc6a', '#6a8f2a', 100), 'Leaf B')];
    leafStore.selected = 0;
  };

  return { doc, hooks, push, touch, undoNow, redoNow, newDoc, saveProj, openProj, defaultLeafTextures, textureService, mkLeafTexture };
};
