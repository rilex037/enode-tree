<script setup lang="ts">
import { useMenus, type MenuDef } from '@/composables/use-menus';

defineProps<{ defs: MenuDef[] }>();
const emits = defineEmits<{
  (event: 'item', action: () => void): void;
}>();
const { openMenu, close, toggle, hover, isOn, enabled, labelOf } = useMenus();
defineExpose({ close });
</script>
<template>
  <span id="mbar">
    <div v-for="[name, items] in defs" :key="name" class="mi" :class="{ open: isOn(name) }">
      <button @click.stop="toggle(name)" @mouseenter="hover(name)">{{ name }}</button>
      <div class="dd">
        <template v-for="(it, idx) in items" :key="idx">
          <hr v-if="!it">
          <a v-else :class="{ off: !enabled(it) }" @click="close(); it.action && emits('item', it.action)">
            <span>{{ it.checked && it.checked() ? '✓ ' : '' }}{{ labelOf(it) }}</span>
            <i>{{ it.key || '' }}</i>
          </a>
        </template>
      </div>
    </div>
  </span>
</template>
