<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref } from 'vue';

defineProps<{ sideVisible: boolean }>();
const emits = defineEmits<{
  (event: 'ready', el: HTMLElement): void;
}>();
const gl = ref<HTMLDivElement | null>(null);

let resizeObserver: ResizeObserver | null = null;
const emitSize = (): void => {
  if (gl.value) emits('ready', gl.value);
};

onMounted(() => {
  if (gl.value) {
    emits('ready', gl.value);
    resizeObserver = new ResizeObserver(emitSize);
    resizeObserver.observe(gl.value);
  }
});
onBeforeUnmount(() => {
  resizeObserver?.disconnect();
});
</script>
<template>
  <div id="vw">
    <span class="tag">3D</span>
    <div id="gl" ref="gl"></div>
  </div>
</template>
