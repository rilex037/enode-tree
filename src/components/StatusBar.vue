<script setup lang="ts">
defineProps<{ hint: string; polys: string }>();
</script>
<template>
  <div id="st"><span id="hint">{{ hint }}</span></div>
</template>
