import { defineStore } from 'pinia';
import type { LeafTextureDef, TexKey } from '@/types/tree';
import { TextureService } from '@/services/texture-service';

/** Bark / branch / cut-end / fruit canvas generators + THREE textures + swap registry. */
export const useTextureStore = defineStore('textureStore', {
  state: () => ({
    /** live wood textures per slot */
    tex: {} as Record<TexKey, import('three').Texture>,
    defaults: {} as Record<TexKey, import('three').Texture>,
    /** texture lookup by uuid for undo restore */
    registry: {} as Record<string, import('three').Texture>,
    target: 'b' as TexKey,
  }),
  actions: {
    init(T: TextureService): void {
      this.tex = T.tex;
      this.defaults = { ...T.tex };
      this.registry = T.registry;
    },
    syncDefaults(T: TextureService): void {
      this.defaults = { ...T.tex };
    },
    setTex(k: TexKey, t: import('three').Texture): void {
      this.tex[k] = t;
    },
  },
});

export const useLeafTextureStore = defineStore('leafTextureStore', {
  state: () => ({
    list: [] as LeafTextureDef[],
    selected: 0,
    uid: 1,
  }),
  getters: {
    current(state): LeafTextureDef | undefined {
      return state.list[state.selected];
    },
  },
  actions: {
    add(def: LeafTextureDef): void {
      this.list.push(def);
      this.selected = this.list.length - 1;
    },
    removeSelected(): void {
      if (this.list.length < 2) return;
      this.list.splice(this.selected, 1);
      this.selected = Math.min(this.selected, this.list.length - 1);
    },
  },
});
