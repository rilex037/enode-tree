<script setup lang="ts">
import { computed, ref } from 'vue';
import type { ExportOptions } from '@/types/tree';

const props = defineProps<{ open: boolean; info?: string; busy?: boolean }>();
const emits = defineEmits<{
  (event: 'close'): void;
  (event: 'export', options: ExportOptions): void;
}>();

const bake = ref(true);
const atlas = ref(true);
const size = ref('2048');

const options = computed<ExportOptions>(() => ({ bake: bake.value, size: +size.value, atlas: atlas.value }));

const runExport = (): void => {
  emits('export', options.value);
};
</script>
<template>
  <div class="dlg" :class="{ on: open }">
    <div class="box">
      <h3>Export GLB</h3>
      <label><input type="checkbox" v-model="bake"> Bake wood into one UV + one texture</label>
      <div class="note">Unwraps every branch into UV islands and bakes the triplanar bark, the bark→branch joint blending and the cut ends into a single albedo texture.</div>
      <div class="row">Bake size <select v-model="size" style="flex:1"><option value="1024">1024 × 1024</option><option value="2048">2048 × 2048</option><option value="4096">4096 × 4096</option></select></div>
      <label><input type="checkbox" v-model="atlas"> Pack leaves into one atlas</label>
      <div class="note">All leaf PNGs go into one alpha-masked texture with one double-sided material, the usual way games ship foliage. Leaf lighting is not baked.</div>
      <div class="note">{{ props.info }}</div>
      <div class="row">
        <button class="full" style="flex:1" :disabled="props.busy" @click="runExport">Export</button>
        <button class="full" style="flex:1" @click="emits('close')">Cancel</button>
      </div>
    </div>
  </div>
</template>
