<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import { useEditorStore } from '@/stores/editorStore';
import type { ExportContext } from '@/engine/exporter';
import { doExport } from '@/engine/exporter';

const editor = useEditorStore();
const emit = defineEmits<{ (event: 'close'): void }>();

const props = defineProps<{ ctx: () => ExportContext | null }>();

const obake = ref(true);
const osize = ref('2048');
const oatlas = ref(true);
const oinfo = ref('');
const busy = ref(false);

const go = (): void => {
  const ctx = props.ctx();
  if (!ctx) return;
  busy.value = true;
  oinfo.value = 'Baking… (the page freezes for a few seconds)';
  setTimeout(() => {
    doExport({ bake: obake.value, size: +osize.value, atlas: oatlas.value }, ctx)
      .then((t) => (oinfo.value = 'Exported: ' + t), (e: unknown) => (oinfo.value = 'Export failed: ' + ((e as Error)?.message ?? e)))
      .finally(() => (busy.value = false));
  }, 30);
};
</script>

<template>
  <div
    v-if="editor.exportOpen"
    class="dlg fixed inset-0 z-[9] bg-[#0009] flex items-center justify-center p-3"
    @click.self="emit('close')"
  >
    <div class="box bg-[#242428] border border-etline rounded-lg p-3.5 w-[min(360px,100%)] max-h-full overflow-auto">
      <h3 class="m-0 mb-2 text-[13px]">Export GLB</h3>
      <label class="flex gap-1.5 items-center mt-2.5 cursor-pointer">
        <input v-model="obake" type="checkbox" class="accent-etaccent" /> Bake wood into one UV + one texture
      </label>
      <p class="text-etmuted mt-1">
        Unwraps every branch into UV islands and bakes the triplanar bark, the bark→branch joint blending and the cut
        ends into a single albedo texture.
      </p>
      <div class="flex gap-1.5 items-center mt-2.5 text-etmuted flex-wrap">
        Bake size
        <select v-model="osize" class="flex-1 min-w-0 bg-[#15151a] text-ettext border border-etline rounded p-1 font-inherit">
          <option value="1024">1024 × 1024</option>
          <option value="2048">2048 × 2048</option>
          <option value="4096">4096 × 4096</option>
        </select>
      </div>
      <label class="flex gap-1.5 items-center mt-2.5 cursor-pointer">
        <input v-model="oatlas" type="checkbox" class="accent-etaccent" /> Pack leaves into one atlas
      </label>
      <p class="text-etmuted mt-1">
        All leaf PNGs go into one alpha-masked texture with one double-sided material, the usual way games ship
        foliage. Leaf lighting is not baked.
      </p>
      <p class="text-etmuted mt-1">{{ oinfo }}</p>
      <div class="flex gap-1.5 mt-2.5">
        <button
          class="full flex-1 py-1 rounded cursor-pointer bg-[#15151a] border border-etline text-ettext hover:bg-etline text-center"
          :disabled="busy"
          @click="go"
        >
          Export
        </button>
        <button
          class="full flex-1 py-1 rounded cursor-pointer bg-[#15151a] border border-etline text-ettext hover:bg-etline text-center"
          @click="emit('close')"
        >
          Cancel
        </button>
      </div>
    </div>
  </div>
</template>
