import { useTreeStore } from '@/stores/treeStore';
import { useTextureStore } from '@/stores/textureStore';
import { mkTK, TexSource } from '@/engine/textures';
import type { ProjectFile, TexKey } from '@/types/tree';

/**
 * Save / open .json project files (POC saveProj / #fproj.onchange), including
 * custom wood textures and leaf sets stored as data URLs.
 */
export const useProjectFile = () => {
  const tree = useTreeStore();
  const texs = useTextureStore();

  const saveProj = (): void => {
    const o: ProjectFile = {
      app: 'enode-tree',
      v: 7,
      S: tree.settings,
      L: tree.lines,
      nid: tree.nid,
      tex: {},
      LT: texs.LT.map((t) => ({ name: t.name, url: t.url, ax: t.ax, ay: t.ay, rot: t.rot, sc: t.sc })),
    };
    for (const k of ['b', 'r', 'c', 'f'] as TexKey[]) {
      const src = (texs.tex[k] as THREE.Texture & { src?: string }).src;
      if (src) o.tex[k] = src;
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(o)], { type: 'application/json' }));
    a.download = 'enode-tree.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  };

  const openProj = (): void => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.onchange = () => {
      const f = input.files?.[0];
      if (!f) return;
      f.text().then(async (txt) => {
        try {
          const o = JSON.parse(txt) as ProjectFile;
          if (o.app !== 'enode-tree') throw new Error('not an Enode Tree project');
          const ld = (u: string) =>
            new Promise<HTMLImageElement>((ok, no) => {
              const im = new Image();
              im.onload = () => ok(im);
              im.onerror = () => no(new Error('image failed to load'));
              im.src = u;
            });
          const lts = await Promise.all((o.LT || []).map((q) => ld(q.url)));
          const txs: Partial<Record<TexKey, HTMLImageElement>> = {};
          for (const k of ['b', 'r', 'c', 'f'] as TexKey[])
            if (o.tex && o.tex[k]) txs[k] = await ld(o.tex[k]);
          tree.push('Open project');
          Object.assign(tree.settings, o.S);
          tree.lines = o.L;
          tree.nid = o.nid;
          tree.selectLine(0, -1);
          if (lts.length) {
            texs.LT.splice(0, texs.LT.length);
            o.LT.forEach((q, i) => {
              const t = texs.newLT(lts[i], q.name);
              t.ax = q.ax;
              t.ay = q.ay;
              t.rot = q.rot;
              t.sc = q.sc;
            });
          }
          for (const k of ['b', 'r', 'c', 'f'] as TexKey[]) {
            if (txs[k]) {
              const t = mkTK(k, txs[k] as TexSource);
              (t as THREE.Texture & { src?: string }).src = o.tex![k];
              texs.setTex(k, t);
            } else texs.resetSingleTex(k);
          }
          texs.lsel = 0;
          texs.leafInit = 0;
          tree.markDirty();
        } catch (err) {
          alert('Could not open project: ' + (err as Error).message);
        }
      });
    };
    input.click();
  };

  return { saveProj, openProj };
};
