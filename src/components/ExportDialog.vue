<script setup lang="ts">
import { ref } from 'vue';
import type { ExportOptions } from '@/types/tree';

defineProps<{ open: boolean }>();
const emits = defineEmits<{
  (event: 'close'): void;
  (event: 'export', options: ExportOptions): void;
}>();

const size = ref('2048');
const normal = ref('dx');
const strength = ref(2);
const runExport = (): void => {
  emits('export', { size: +size.value, normalDx: normal.value === 'dx', normalStrength: Math.max(0, +strength.value || 1) });
  emits('close');
};
</script>
<template>
  <div class="dlg" :class="{ on: open }">
    <div class="box">
      <h3>Export GLB</h3>
      <div class="row">Wood texture <select v-model="size" style="flex:1"><option value="1024">1024 × 1024</option><option value="2048">2048 × 2048</option><option value="4096">4096 × 4096</option></select></div>
      <div class="row">Normal map <select v-model="normal" style="flex:1"><option value="dx">DirectX / Vulkan (green down)</option><option value="gl">OpenGL / glTF spec (green up)</option></select></div>
      <div class="row">Normal strength <input v-model.number="strength" type="number" min="0" max="8" step="0.25" style="flex:1"></div>
      <div class="row">
        <button class="full" style="flex:1" @click="runExport">Export</button>
        <button class="full" style="flex:1" @click="emits('close')">Cancel</button>
      </div>
    </div>
  </div>
</template>
