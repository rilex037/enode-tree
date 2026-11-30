<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useEditorStore } from '@/stores/editor';

const props = defineProps<{ tag: string; canvasId: string }>();
const editor = useEditorStore();
const cv = ref<HTMLCanvasElement | null>(null);

onMounted(() => {
  // canvas element is provided to parent services through the ref
});
defineExpose({ canvas: cv });
</script>
<template>
  <div id="ed" :class="{ leaf: editor.mode === 'leaf' && props.tag === 'FRONT' }">
    <span class="tag" id="edtag">{{ editor.mode === 'leaf' ? 'LEAF' : props.tag }}</span>
    <canvas :id="props.canvasId" ref="cv"></canvas>
  </div>
</template>
