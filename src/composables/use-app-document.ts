import { useTreeStore } from '@/stores/tree';
import { useSettingsStore } from '@/stores/settings';
import { useLeafTextureStore, useTextureStore } from '@/stores/textures';
import { useEditorStore } from '@/stores/editor';
import { useUndoStore } from '@/stores/undo';
import { DocumentService } from '@/services/document-service';
import { TextureService } from '@/services/texture-service';
import { leafProc } from '@/services/texture-service';
import * as THREE from 'three';
import type { TexKey, LeafTextureDef, ProjectFile } from '@/types/tree';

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

  const texUuid = (): Record<TexKey, string> => ({
    b: textureStore.tex.b.uuid,
    r: textureStore.tex.r.uuid,
    c: textureStore.tex.c.uuid,
    f: textureStore.tex.f.uuid,
  });
  const restoreTex = (k: TexKey, uuid: string): void => {
    const t = textureService.registry[uuid];
    if (t) textureStore.setTex(k, t);
  };

  const doc = new DocumentService(tree, settings, leafStore, texUuid, restoreTex);

  const push = (label: string): void => undo.push(doc.snap(), label);
  const touch = (k: string, label: string): void => undo.touch(k, label, () => doc.snap());

  const undoNow = (): void => {
    const e = undo.popUndo(() => doc.snap());
    if (e) doc.load(e.s);
  };
  const redoNow = (): void => {
    const e = undo.popRedo(() => doc.snap());
    if (e) doc.load(e.s);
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
      tex,
      mat,
      url: img instanceof HTMLCanvasElement ? (img as HTMLCanvasElement).toDataURL() : img.src,
    };
    return def;
  };

  const newDoc = (): void => {
    push('New');
    tree.clear();
  };

  const saveProj = (): void => {
    const texSrc: Record<TexKey, string | undefined> = { b: undefined, r: undefined, c: undefined, f: undefined };
    const o: ProjectFile = doc.toProjectFile(texSrc);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(o)], { type: 'application/json' }));
    a.download = 'enode-tree.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  };

  const openProj = async (file: File, mkMat: (t: THREE.Texture) => THREE.ShaderMaterial, mkTexOf: (img: HTMLImageElement) => THREE.Texture, applyTex: (k: TexKey, t: THREE.Texture) => void, rebuildLeafPanel: () => void): Promise<void> => {
    const txt = await file.text();
    const o = JSON.parse(txt) as ProjectFile;
    if (o.app !== 'enode-tree') throw new Error('not an Enode Tree project');
    const ld = (u: string): Promise<HTMLImageElement> =>
      new Promise((ok, no) => {
        const im = new Image();
        im.onload = () => ok(im);
        im.onerror = () => no(new Error('image failed to load'));
        im.src = u;
      });
    const lts = await Promise.all((o.LT || []).map((q) => ld(q.url)));
    const txs: Partial<Record<TexKey, HTMLImageElement>> = {};
    for (const k of ['b', 'r', 'c', 'f'] as TexKey[]) {
      if (o.tex && o.tex[k]) txs[k] = await ld(o.tex[k]!);
    }
    push('Open project');
    doc.loadProjectFile(o);
    if (lts.length) {
      leafStore.list = [];
      o.LT.forEach((q, i) => {
        const tex = mkTexOf(lts[i]);
        const def = mkLeafTexture(lts[i], q.name, tex, mkMat(tex));
        def.ax = q.ax; def.ay = q.ay; def.rot = q.rot; def.sc = q.sc;
        leafStore.list.push(def);
      });
      leafStore.selected = 0;
    }
    for (const k of ['b', 'r', 'c', 'f'] as TexKey[]) {
      if (txs[k]) applyTex(k, mkTexOf(txs[k]!));
    }
    editor.leaf.init = 0;
    rebuildLeafPanel();
  };

  const defaultLeafTextures = (mkMat: (t: THREE.Texture) => THREE.ShaderMaterial, mkTexOf: (img: HTMLCanvasElement) => THREE.Texture): void => {
    const mk = (img: HTMLCanvasElement, name: string): LeafTextureDef => {
      const tex = mkTexOf(img);
      return mkLeafTexture(img, name, tex, mkMat(tex));
    };
    leafStore.list = [
      mk(leafProc('#a6d65a', '#3f6a1f', 76), 'Leaf A'),
      mk(leafProc('#c9dc6a', '#6a8f2a', 100), 'Leaf B'),
    ];
    leafStore.selected = 0;
  };

  return { doc, push, touch, undoNow, redoNow, newDoc, saveProj, openProj, defaultLeafTextures, textureService, mkLeafTexture };
};
