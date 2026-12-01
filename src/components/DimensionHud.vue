<script setup lang="ts">
defineProps<{ h: number; w: number }>();
const fmt = (v: number): string => v.toFixed(1) + 'm';
</script>
<template>
  <svg v-if="h > 0" class="hud" width="150" height="124" viewBox="0 0 150 124" fill="none" stroke="#fff" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round">
    <!-- generic tree -->
    <g opacity="0.9">
      <path d="M40 112 V92" stroke-width="3" />
      <path d="M40 94 L18 94 L40 66 L62 94 Z" />
      <path d="M40 74 L24 74 L40 48 L56 74 Z" />
    </g>
    <!-- width: line above the tree -->
    <path d="M14 30 H66 M14 26 V34 M66 26 V34" />
    <text x="40" y="22" fill="#fff" stroke="none" font-size="11" text-anchor="middle" font-family="system-ui,sans-serif">{{ fmt(w) }}</text>
    <!-- height: line right of the tree -->
    <path d="M92 46 V112 M88 46 H96 M88 112 H96" />
    <path d="M89 52 L92 46 L95 52 M89 106 L92 112 L95 106" />
    <text x="100" y="82" fill="#fff" stroke="none" font-size="11" font-family="system-ui,sans-serif">{{ fmt(h) }}</text>
  </svg>
</template>
<style>
.hud{position:absolute;left:12px;bottom:12px;pointer-events:none;z-index:2}
</style>
