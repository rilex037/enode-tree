import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import type { LeafTexture, TexKey, TreeSettings } from '@/types/tree';
import { geo, type Batch } from '@/engine/geometry';
import { bakeWood, leafAtlas, bakeCache } from '@/engine/bake';
import type { Island } from '@/engine/geometry';

export interface ExportOptions {
  bake: boolean;
  size: number;
  atlas: boolean;
}

export interface ExportContext {
  IS: Island[];
  G: { A: Batch; B: Batch; D: Batch; F: Batch; C: Batch[] };
  LT: LeafTexture[];
  tex: Record<TexKey, THREE.Texture>;
  S: TreeSettings;
  ren: THREE.WebGLRenderer;
}

const saveBlob = (bl: Blob): void => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(bl);
  a.download = 'enode-tree.glb';
  a.click();
};

/** Export the tree as a GLB (POC doExport). Returns a summary string. */
export function doExport(o: ExportOptions, ctx: ExportContext): Promise<string> {
  const { G, LT, tex, S, ren, IS } = ctx;
  const g = new THREE.Group(),
    std = (map: THREE.Texture, x: THREE.MeshStandardMaterialParameters = {}) =>
      new THREE.MeshStandardMaterial(Object.assign({ map, roughness: 1 }, x)),
    add = (d: Batch, name: string, m: THREE.Material) => {
      if (!d.i.length) return;
      const mesh = new THREE.Mesh(geo(d, false), m);
      mesh.name = name;
      g.add(mesh);
    },
    info: string[] = [];
  if (o.bake) {
    const r = bakeWood(IS, [G.A, G.B, G.D], tex as { b: THREE.Texture; r: THREE.Texture; c: THREE.Texture }, S, ren, o.size);
    add(bakeCache!.g as unknown as Batch, 'wood', std(bakeCache!.tex));
    info.push(
      `wood baked into one ${o.size}×${o.size} texture, ${r.islands} UV islands, ${r.used}% of the atlas used`,
    );
  } else {
    add(G.A, 'bark', std(tex.b));
    add(G.B, 'twigs', std(tex.r));
    add(G.D, 'cut ends', std(tex.c));
    info.push('wood unbaked (cylindrical UVs, 3 materials)');
  }
  if (G.F.i.length) {
    add(G.F, 'fruit', std(tex.f));
    info.push('fruit: own mesh + texture');
  }
  if (o.atlas) {
    const a = leafAtlas(LT, G.C);
    add(a.g, 'leaves', std(a.t, { alphaTest: 0.5, side: THREE.DoubleSide, vertexColors: true }));
    info.push(`leaves: ${LT.length} texture(s) packed into one ${a.size}×${a.size} atlas, alpha-masked`);
  } else
    G.C.forEach((d, k) =>
      add(d, 'leaves ' + (k + 1), std(LT[k].tex, { alphaTest: 0.5, side: THREE.DoubleSide, vertexColors: true })),
    );
  return new Promise((ok, no) => {
    try {
      new GLTFExporter().parse(
        g,
        (buf) => {
          try {
            saveBlob(new Blob([buf as ArrayBuffer], { type: 'model/gltf-binary' }));
            ok(info.join(' · '));
          } catch (e) {
            no(e);
          }
        },
        { binary: true },
      );
    } catch (e) {
      no(e);
    }
  });
}
