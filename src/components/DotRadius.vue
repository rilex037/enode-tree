<script setup lang="ts">
import { computed } from 'vue';
import { useTreeStore } from '@/stores/tree';

const props = defineProps<{ touch: (k: string, label: string) => void }>();
const tree = useTreeStore();

/* log scale: 1 mm .. 45 cm, so thin twigs and the trunk both get fine control */
const R0 = 0.001, R1 = 0.45;
const dot = computed(() => {
  const l = tree.current;
  return l && tree.selectedPt >= 0 ? l.pts[tree.selectedPt] : null;
});
const pos = computed(() => (dot.value ? (Math.log(dot.value.r / R0) / Math.log(R1 / R0)) * 1000 : 0));
const onInput = (e: Event): void => {
  const l = tree.current;
  if (!l || tree.selectedPt < 0) return;
  props.touch('rr' + tree.selected + ':' + tree.selectedPt, 'Dot radius');
  tree.setR(l, tree.selectedPt, R0 * Math.pow(R1 / R0, +(e.target as HTMLInputElement).value / 1000));
  tree.dirty = true;
};
</script>
<template>
  <div v-if="dot" class="dotr" title="Radius of the selected dot (R + wheel in the view)">
    <b>{{ (dot.r * 100).toFixed(1) }}<i>cm</i></b>
    <input type="range" min="0" max="1000" step="1" :value="pos" @input="onInput">
    <span>R + wheel</span>
  </div>
</template>
