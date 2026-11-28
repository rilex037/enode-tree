import { defineStore } from 'pinia';
import { ref, computed } from 'vue';
import type { LeafTexture, TexKey } from '@/types/tree';
import { TEX_NAMES } from '@/types/tree';
import { mkTex, mkTK, defaultTextures, leafProc, TXR, TexSource } from '@/engine/textures';
import { FS, VS } from '@/engine/shaders';
import * as THREE from 'three';

const LD = new THREE.Vector3(0.55, 0.75, 0.45).normalize();

/**
 * Textures + leaf set. Owns the four wood textures, the leaf texture list and the
 * THREE materials (one shared wood material M, fruit material FT, one per leaf).
 */
export const useTextureStore = defineStore('textureStore', () => {
  const tex = ref<Record<TexKey, THREE.Texture>>(defaultTextures());
  const DEF = { ...tex.value };

  const mat = (lf: number, tL: THREE.Texture | null = null): THREE.ShaderMaterial =>
    new THREE.ShaderMaterial({
      vertexShader: VS,
      fragmentShader: FS,
      side: lf ? THREE.DoubleSide : THREE.FrontSide,
      uniforms: {
        uL: { value: LD },
        uS: { value: 1 },
        uBN: { value: 0.7 },
        tB: { value: tex.value.b },
        tR: { value: tex.value.r },
        tC: { value: tex.value.c },
        tL: { value: tL },
        uLeaf: { value: lf },
      },
    });

  const M = mat(0);
  const FT = mat(2, tex.value.f);

  /* ---------- leaf textures ---------- */
  const LT = ref<LeafTexture[]>([]);
  const lsel = ref(0);
  const leafInit = ref(0); // leaf-editor view needs re-fit
  let uidn = 1;
  const ALLLT: Record<number, LeafTexture> = {};

  const newLT = (img: HTMLImageElement | HTMLCanvasElement, name: string): LeafTexture => {
    const t: LeafTexture = {
      uid: uidn++,
      name,
      img,
      tex: mkTex(img, true),
      mat: mat(1),
      url: '',
      ax: 0.5,
      ay: 0.03,
      rot: 0,
      sc: 1,
    };
    t.url = img instanceof HTMLCanvasElement ? img.toDataURL() : img.src;
    ALLLT[t.uid] = t;
    LT.value.push(t);
    return t;
  };

  const selectedLeaf = computed(() => LT.value[lsel.value]);

  const removeLeaf = (): void => {
    if (LT.value.length < 2) return;
    LT.value[lsel.value].mat.dispose();
    LT.value.splice(lsel.value, 1);
    lsel.value = Math.min(lsel.value, LT.value.length - 1);
    leafInit.value = 0;
  };

  const selectLeaf = (k: number): void => {
    lsel.value = k;
    leafInit.value = 0;
  };

  /* ---------- texture swapping ---------- */
  const allMats = (): THREE.ShaderMaterial[] => [M, FT, ...LT.value.map((t) => t.mat)];

  const setTex = (k: TexKey, t: THREE.Texture): void => {
    tex.value[k] = t;
    if (k === 'f') FT.uniforms.tL.value = t;
    else
      allMats().forEach((m) => {
        m.uniforms[k === 'b' ? 'tB' : k === 'r' ? 'tR' : 'tC'].value = t;
      });
  };

  const resetTex = (): void => {
    for (const k of ['b', 'r', 'c', 'f'] as TexKey[]) setTex(k, DEF[k]);
  };

  /** Reset one wood slot to its default texture (used when opening projects). */
  const resetSingleTex = (k: TexKey): void => setTex(k, DEF[k]);

  let pickTarget: TexKey = 'b';
  const pick = (k: TexKey, fileInput: HTMLInputElement): void => {
    pickTarget = k;
    fileInput.click();
  };

  /** Wire the hidden <input type=file> for wood textures (POC #fi.onchange). */
  const bindFileInput = (input: HTMLInputElement): void => {
    input.onchange = () => {
      const f = input.files?.[0];
      const k = pickTarget;
      input.value = '';
      if (!f) return;
      const fr = new FileReader();
      fr.onload = () => {
        const im = new Image();
        im.onload = () => {
          const t = mkTK(k, im as unknown as TexSource);
          (t as THREE.Texture & { src?: string }).src = fr.result as string;
          setTex(k, t);
        };
        im.src = fr.result as string;
      };
      fr.readAsDataURL(f);
    };
  };

  /** Load leaf PNGs from the hidden multi-file input (POC #fli.onchange). */
  const bindLeafInput = (
    input: HTMLInputElement,
    onAdd: (label: string) => void,
    onDone: () => void,
  ): void => {
    input.onchange = () => {
      const files = [...(input.files ?? [])];
      files.forEach((f) => {
        const fr = new FileReader();
        fr.onload = () => {
          const im = new Image();
          im.onload = () => {
            onAdd('Add leaf texture');
            newLT(im, f.name.replace(/\.[^.]+$/, ''));
            lsel.value = LT.value.length - 1;
            leafInit.value = 0;
            onDone();
          };
          im.src = fr.result as string;
        };
        fr.readAsDataURL(f);
      });
      input.value = '';
    };
  };

  /** Two default leaf sprites, as in the POC. */
  const addDefaultLeaves = (): void => {
    newLT(leafProc('#a6d65a', '#3f6a1f', 76), 'Leaf A');
    newLT(leafProc('#c9dc6a', '#6a8f2a', 100), 'Leaf B');
  };

  /* ---------- project snapshot hooks (used by treeStore) ---------- */
  const snapshotExtras = (): Record<string, unknown> => ({
    lsel: lsel.value,
    LT: LT.value.map((t) => ({ u: t.uid, ax: t.ax, ay: t.ay, rot: t.rot, sc: t.sc })),
    tx: { b: tex.value.b.uuid, r: tex.value.r.uuid, c: tex.value.c.uuid, f: tex.value.f.uuid },
  });

  const loadExtras = (o: Record<string, unknown>): void => {
    const list = (o.LT as Array<Record<string, number>>).map((q) => {
      const t = ALLLT[q.u] ?? {
        uid: q.u,
        name: '',
        img: new Image(),
        tex: mkTex(new Image(), true),
        mat: mat(1),
        url: '',
        ax: 0.5,
        ay: 0.03,
        rot: 0,
        sc: 1,
      };
      t.ax = q.ax;
      t.ay = q.ay;
      t.rot = q.rot;
      t.sc = q.sc;
      return t;
    });
    LT.value = list;
    lsel.value = Math.max(0, Math.min((o.lsel as number) ?? 0, LT.value.length - 1));
    const tx = o.tx as Record<string, string>;
    for (const k of ['b', 'r', 'c', 'f'] as TexKey[]) {
      if (tex.value[k].uuid !== tx[k]) setTex(k, TXR[tx[k]] ?? tex.value[k]);
    }
    leafInit.value = 0;
  };

  return {
    tex,
    M,
    FT,
    LT,
    lsel,
    leafInit,
    selectedLeaf,
    allMats,
    newLT,
    removeLeaf,
    selectLeaf,
    setTex,
    resetTex,
    resetSingleTex,
    pick,
    bindFileInput,
    bindLeafInput,
    addDefaultLeaves,
    snapshotExtras,
    loadExtras,
    texNames: TEX_NAMES,
  };
});
