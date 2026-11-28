<script setup lang="ts">
import { computed } from 'vue';
import { useTreeStore } from '@/stores/treeStore';
import { useEditorStore } from '@/stores/editorStore';
import { useTextureStore } from '@/stores/textureStore';
import SliderRow from '@/components/SliderRow.vue';
import type { LineShape } from '@/types/tree';

const tree = useTreeStore();
const editor = useEditorStore();
const texs = useTextureStore();

const S = computed(() => tree.settings);

const hint = computed(() => {
  if (editor.mode === 'leaf')
    return 'Click / drag on the image: move the leaf anchor (stem base) · wheel: zoom · middle-drag or space+drag: pan · Esc: back';
  if (!tree.lines.length) return 'Click on the canvas to place the trunk base';
  if (tree.selPt >= 0)
    return 'Click empty space: extend (tip) or branch (mid dot) · Shift+click: fork from tip · drag blue square: thickness (parent follows) · Esc: stop';
  return 'Click on bark to start a branch (auto-binds to centre & parent width) · click a dot, then draw from it · Ctrl+click line: add dot';
});

const selectedRadius = computed(() => {
  const l = tree.selectedLine;
  const r = l && tree.selPt >= 0 && l.pts[tree.selPt] ? l.pts[tree.selPt].r : null;
  return r;
});

const setShape = (e: Event): void => {
  const l = tree.selectedLine;
  if (l) {
    tree.push('Change shape');
    l.shape = (e.target as HTMLSelectElement).value as LineShape;
    tree.markDirty();
  }
};

const onRadius = (v: number): void => {
  const l = tree.selectedLine;
  if (l && tree.selPt >= 0) {
    tree.touch('rr' + tree.sel + ':' + tree.selPt, 'Dot radius');
    tree.setRadius(l, tree.selPt, v);
    tree.markDirty();
  }
};

const onSetting = (key: keyof typeof S.value, label: string) => (v: number): void => {
  tree.touch('S.' + key, 'Change ' + label);
  tree.markDirty();
};

const onTint = (key: 'c1' | 'c2') => (e: Event): void => {
  tree.touch(key, 'Leaf tint');
  tree.settings[key] = (e.target as HTMLInputElement).value;
  tree.markDirty();
};

const onGhost = (e: Event): void => {
  tree.push('Toggle copies');
  tree.settings.ghost = +(e.target as HTMLInputElement).checked;
  tree.markDirty();
};

const anchorInfo = computed(() => {
  const t = texs.selectedLeaf;
  if (!t) return '–';
  const W = t.img.width,
    H = t.img.height;
  return `${Math.round(t.ax * W)}, ${Math.round((1 - t.ay) * H)} px (of ${W}×${H})`;
});

const onLeafKnob = (key: 'rot' | 'sc', label: string) => (v: number): void => {
  const t = texs.selectedLeaf;
  if (!t) return;
  tree.touch('T' + t.uid + key, 'Leaf ' + label);
  tree.markDirty();
};

const removeLeaf = (): void => {
  if (texs.LT.length < 2) return;
  tree.push('Remove leaf texture');
  texs.removeLeaf();
  tree.markDirty();
};
</script>

<template>
  <!-- main (tree) panel -->
  <div
    v-if="editor.mode === 'tree'"
    class="absolute right-2 top-2 bottom-2 w-[190px] overflow-auto z-[3] flex flex-col gap-1.5 pointer-events-none"
  >
    <section class="sec">
      <h4 class="m-0 mb-1 text-xs">Stats</h4>
      <div id="tri">{{ tree.tris.toLocaleString() }} / {{ tree.budget.toLocaleString() }} tris</div>
      <div id="bar" class="h-[5px] bg-[#111] rounded-sm mt-1">
        <i
          class="block h-full rounded-sm"
          :style="{
            width: Math.min(100, (tree.tris / tree.budget) * 100) + '%',
            background: tree.tris > tree.budget ? '#e5484d' : '#5b9cf5',
          }"
        />
      </div>
    </section>

    <section class="sec">
      <h4 class="m-0 mb-1 text-xs">Selected line</h4>
      <div class="flex justify-between text-etmuted mt-[5px]"><span>Shape</span></div>
      <select id="ty" :value="tree.selectedLine?.shape ?? 'auto'" :disabled="!tree.selectedLine" class="w-full bg-[#15151a] text-ettext border border-etline rounded p-1 font-inherit" @change="setShape">
        <option>auto</option>
        <option>tube</option>
        <option>plane</option>
        <option>fruit</option>
      </select>
      <div class="flex justify-between text-etmuted mt-[5px]">
        <span>Dot radius</span><b class="font-normal text-ettext">{{ selectedRadius ? selectedRadius.toFixed(3) : '–' }}</b>
      </div>
      <input type="range" min="0.004" max="0.4" step="0.002" :value="selectedRadius ?? 0.05" class="w-full my-[2px] accent-etaccent" @input="onRadius(+($event.target as HTMLInputElement).value)" />
      <button
        class="full w-full mt-1.5 py-1 rounded cursor-pointer bg-[#15151a] border border-etline text-ettext hover:bg-etline text-center"
        @click="tree.selectedLine && (tree.push('Delete line'), tree.removeLine(tree.selectedLine.id))"
      >
        Delete line
      </button>
    </section>

    <section class="sec">
      <h4 class="m-0 mb-1 text-xs">Leaves</h4>
      <button
        class="full w-full py-1 mt-0 rounded cursor-pointer bg-[#15151a] border border-etline text-ettext hover:bg-etline text-center"
        @click="editor.setMode('leaf')"
      >
        Open leaf editor
      </button>
      <slider-row v-model="S.leaf" label="Size (m)" :min="0.04" :max="0.4" :step="0.01" @input="onSetting('leaf', 'Size (m)')" />
      <slider-row v-model="S.dens" label="Density" :min="0" :max="24" :step="1" @input="onSetting('dens', 'Density')" />
      <slider-row v-model="S.tilt" label="Random tilt °" :min="0" :max="90" :step="1" @input="onSetting('tilt', 'Random tilt °')" />
      <slider-row v-model="S.roll" label="Random roll °" :min="0" :max="180" :step="5" @input="onSetting('roll', 'Random roll °')" />
      <slider-row v-model="S.leafR" label="Leaf wood radius" :min="0.01" :max="0.08" :step="0.001" @input="onSetting('leafR', 'Leaf wood radius')" />
      <div class="flex gap-1.5 items-center mt-[5px] text-etmuted flex-wrap">
        Tint
        <input type="color" :value="S.c1" class="w-[34px] h-5 p-0 border border-etline bg-transparent" @input="onTint('c1')" />
        <input type="color" :value="S.c2" class="w-[34px] h-5 p-0 border border-etline bg-transparent" @input="onTint('c2')" />
      </div>
    </section>

    <section class="sec">
      <h4 class="m-0 mb-1 text-xs">Wood</h4>
      <slider-row v-model="S.tex" label="Texture tile (m)" :min="0.2" :max="3" :step="0.05" @input="onSetting('tex', 'Texture tile (m)')" />
      <slider-row v-model="S.blend" label="Bark→branch radius" :min="0.02" :max="0.2" :step="0.005" @input="onSetting('blend', 'Bark→branch radius')" />
      <slider-row v-model="S.jb" label="Joint blend length (m)" :min="0" :max="1" :step="0.05" @input="onSetting('jb', 'Joint blend length (m)')" />
      <slider-row v-model="S.collar" label="Joint collar" :min="0" :max="1" :step="0.05" @input="onSetting('collar', 'Joint collar')" />
      <slider-row v-model="S.bn" label="Blend texture influence" :min="0" :max="1.2" :step="0.05" @input="onSetting('bn', 'Blend texture influence')" />
    </section>

    <section class="sec">
      <h4 class="m-0 mb-1 text-xs">Canopy</h4>
      <label class="flex gap-1.5 items-center mt-[5px] text-etmuted flex-wrap cursor-pointer">
        <input type="checkbox" :checked="!!S.ghost" class="accent-etaccent" @change="onGhost" /> Auto front/back copies
      </label>
      <slider-row v-model="S.vary" label="Copy variation" :min="0" :max="1" :step="0.05" @input="onSetting('vary', 'Copy variation')" />
    </section>
  </div>

  <!-- leaf editor panel -->
  <div v-else class="absolute right-2 top-2 w-[190px] max-h-[calc(100%-16px)] overflow-auto z-[3] flex flex-col gap-1.5 pointer-events-none">
    <section class="sec">
      <h4 class="m-0 mb-1 text-xs">Leaf textures</h4>
      <div id="thumbs" class="flex flex-wrap gap-1">
        <div
          v-for="(t, k) in texs.LT"
          :key="t.uid"
          class="th w-11 h-11 border rounded p-0.5 cursor-pointer"
          :class="k === texs.lsel ? 'border-etaccent shadow-[0_0_0_1px_#5b9cf5]' : 'border-etline'"
          :title="t.name"
          @click="texs.selectLeaf(k)"
        >
          <img :src="t.url" alt="" class="w-full h-full object-contain pointer-events-none" />
        </div>
      </div>
      <div class="flex gap-1.5 mt-1.5">
        <button
          class="full flex-1 min-w-0 py-1 rounded cursor-pointer bg-[#15151a] border border-etline text-ettext hover:bg-etline text-center"
          @click="$emit('addLeaf')"
        >
          Add PNG…
        </button>
        <button
          class="full flex-1 min-w-0 py-1 rounded cursor-pointer bg-[#15151a] border border-etline text-ettext hover:bg-etline text-center"
          @click="removeLeaf"
        >
          Remove
        </button>
      </div>
    </section>

    <section class="sec">
      <h4 class="m-0 mb-1 text-xs">Selected texture</h4>
      <div class="flex justify-between text-etmuted mt-[5px]">
        <span>Anchor</span><b id="anc" class="font-normal text-ettext">{{ anchorInfo }}</b>
      </div>
      <slider-row
        v-if="texs.selectedLeaf"
        v-model="texs.selectedLeaf.rot"
        label="Rotate °"
        :min="-180"
        :max="180"
        :step="5"
        @input="onLeafKnob('rot', 'Rotate °')"
      />
      <slider-row
        v-if="texs.selectedLeaf"
        v-model="texs.selectedLeaf.sc"
        label="Size ×"
        :min="0.3"
        :max="3"
        :step="0.05"
        @input="onLeafKnob('sc', 'Size ×')"
      />
    </section>

    <section class="sec">
      <h4 class="m-0 mb-1 text-xs">How leaves sit</h4>
      <p class="text-etmuted mt-1">
        The anchor dot stays on the branch. Each leaf grows out along the surface normal of the wood it sits on, then
        tilts and rolls by the random amounts under <i>Leaves</i>. Every leaf picks one of the textures above at random
        and may mirror.
      </p>
      <button
        class="full w-full py-1 rounded cursor-pointer bg-[#15151a] border border-etline text-ettext hover:bg-etline text-center"
        @click="editor.setMode('tree')"
      >
        Back to tree
      </button>
    </section>
  </div>
</template>

<style scoped>
.sec {
  background: #202024ee;
  border: 1px solid #34343b;
  border-radius: 7px;
  padding: 8px 10px;
  pointer-events: auto;
  flex: none;
}
</style>
