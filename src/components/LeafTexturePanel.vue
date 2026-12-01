<script setup lang="ts">
import { useLeafTextureStore } from '@/stores/textures';
import { useEditorStore } from '@/stores/editor';
import { useTreeStore } from '@/stores/tree';

const props = defineProps<{
  /** touch(k, label): coalescing undo push, the original's tsl() semantics */
  touch: (k: string, label: string) => void;
}>();
const emits = defineEmits<{
  (event: 'add-png'): void;
  (event: 'remove'): void;
  (event: 'select', index: number): void;
  (event: 'back'): void;
}>();

const leafStore = useLeafTextureStore();
const editor = useEditorStore();
const tree = useTreeStore();

/** the original's tsl(): touch('T'+uid+key) -> t[key]=v -> dirty=1 */
const onLeafSlider = (key: 'rot' | 'sc' | 'fold', label: string, e: Event): void => {
  const t = leafStore.current;
  if (!t) return;
  props.touch(`T${t.uid}${key}`, `Branchlet ${label}`);
  t[key] = +((e.target as HTMLInputElement).value);
  tree.dirty = true;
};

const leafUrl = (t: { img: HTMLImageElement | HTMLCanvasElement }): string => {
  if ('src' in t.img) return (t.img as HTMLImageElement).src;
  return (t.img as HTMLCanvasElement).toDataURL();
};
</script>
<template>
  <div id="lpanel" :class="{ on: editor.mode === 'leaf' }">
    <div class="sec">
      <h4>Branchlets</h4>
      <div id="thumbs">
        <div
          v-for="(t, k) in leafStore.list"
          :key="t.uid"
          class="th"
          :class="{ on: k === leafStore.selected }"
          :title="t.name"
          @click="emits('select', k)"
        ><img :src="leafUrl(t)" alt=""></div>
      </div>
      <div class="row">
        <button class="full" id="ladd" style="flex:1;min-width:0" @click="emits('add-png')">Add PNG…</button>
        <button class="full" id="ldel" style="flex:1;min-width:0" @click="emits('remove')">Remove</button>
      </div>
    </div>
    <div class="sec">
      <h4>Selected branchlet</h4>
      <div class="r">Anchor<b id="anc">–</b></div>
      <div class="r">Rotate °<b>{{ leafStore.current?.rot ?? 0 }}</b></div>
      <input type="range" min="-180" max="180" step="5" :value="leafStore.current?.rot ?? 0" @input="onLeafSlider('rot', 'Rotate °', $event)">
      <div class="r">Size ×<b>{{ leafStore.current?.sc ?? 1 }}</b></div>
      <input type="range" min="0.3" max="3" step="0.05" :value="leafStore.current?.sc ?? 1" @input="onLeafSlider('sc', 'Size ×', $event)">
      <div class="r">Fold °<b>{{ leafStore.current?.fold ?? 0 }}</b></div>
      <input type="range" min="-90" max="90" step="5" :value="leafStore.current?.fold ?? 0" @input="onLeafSlider('fold', 'Fold °', $event)">
      <div class="note" style="margin-top:0">Hinges the card on its centre line: + cups it toward the front, − folds it outward like a roof. 0 = flat.</div>
    </div>
    <div class="sec">
      <h4>How branchlets sit</h4>
      <div class="note">The anchor dot stays on the branch. Each branchlet grows out along the surface normal of the wood it sits on, then tilts and rolls by the random amounts under <i>Branchlets</i>. Placement options (azimuth, count at a dot, ramps, host filter) are under <i>Branchlet placement</i>. Every branchlet picks one of the cards above at random and may mirror.</div>
      <button class="full" id="lback" @click="emits('back')">Back to tree</button>
    </div>
  </div>
</template>
