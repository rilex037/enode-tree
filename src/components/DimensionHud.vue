<script setup lang="ts">
defineProps<{ h: number; w: number }>();
const fmt = (v: number): string => v.toFixed(1) + 'm';
</script>
<template>
  <svg v-if="h > 0" class="hud" width="92" height="76" viewBox="0 0 92 76" fill="none" stroke="#fff" stroke-width="1" stroke-linecap="round" stroke-linejoin="round">
    <!-- one solid shape: tree -->
    <path d="M24 74 V64 H17 L24 54 H19 L24 44 H21 L26 34 L31 44 H28 L33 54 H28 L35 64 H28 V74 Z" fill="#fff" stroke="none" />
    <!-- width, above -->
    <path d="M17 26 H35 M17 23 V29 M35 23 V29" />
    <text x="26" y="19" fill="#fff" stroke="none" font-size="9" text-anchor="middle" font-family="system-ui,sans-serif">{{ fmt(w) }}</text>
    <!-- height, right -->
    <path d="M46 34 V74 M43 34 H49 M43 74 H49" />
    <text x="53" y="58" fill="#fff" stroke="none" font-size="9" font-family="system-ui,sans-serif">{{ fmt(h) }}</text>
  </svg>
</template>
<style>
.hud{position:absolute;left:12px;bottom:12px;pointer-events:none;z-index:2}
</style>
