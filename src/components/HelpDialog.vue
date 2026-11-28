<script setup lang="ts">
import { useEditorStore } from '@/stores/editorStore';

const editor = useEditorStore();
const emit = defineEmits<{ (event: 'close'): void }>();

const rows: [string, string][] = [
  ['Click dot, then empty space', 'Extend the line (tip dot) or start a branch from that dot'],
  ['Click on bark', 'Start a branch bound to the closest line (width follows the parent)'],
  ['Shift+click empty space', 'Fork from a tip instead of extending'],
  ['Ctrl+click a line', 'Insert a dot'],
  [
    'Fruit',
    'End branch with 3+ dots whose middle dot is fatter than both ends is detected as fruit (or Shape → fruit). The dots shape it; no leaves at its end. Texture: Textures → Fruit',
  ],
  ['Drag blue square', 'Thickness (a branch base thickens its parent)'],
  ['Del / Backspace', 'Delete dot or line'],
  ['Esc / Enter / right-click', 'Stop drawing, deselect'],
  ['Wheel · middle-drag · Space-drag', 'Zoom / pan the front view'],
  ['Ctrl+Z · Ctrl+Shift+Z / Ctrl+Y', 'Undo / redo (everything, incl. sliders and leaf setup)'],
  ['Ctrl+S · Ctrl+O · Ctrl+E', 'Save project · open project · export GLB'],
];
</script>

<template>
  <div
    v-if="editor.helpOpen"
    class="dlg fixed inset-0 z-[9] bg-[#0009] flex items-center justify-center p-3"
    @click.self="emit('close')"
  >
    <div class="box bg-[#242428] border border-etline rounded-lg p-3.5 w-[min(360px,100%)] max-h-full overflow-auto">
      <h3 class="m-0 mb-2 text-[13px]">Keyboard &amp; mouse</h3>
      <table class="border-collapse w-full mt-1.5">
        <tbody>
          <tr v-for="[a, b] in rows" :key="a" class="align-top">
            <td class="py-[3px] pr-3 text-etaccent whitespace-nowrap">{{ a }}</td>
            <td class="py-[3px]">{{ b }}</td>
          </tr>
        </tbody>
      </table>
      <button
        class="full w-full py-1 mt-2.5 rounded cursor-pointer bg-[#15151a] border border-etline text-ettext hover:bg-etline text-center"
        @click="emit('close')"
      >
        Close
      </button>
    </div>
  </div>
</template>
