<script setup lang="ts">
import { ref, onMounted, nextTick } from 'vue';
import { useTreeStore } from '@/stores/treeStore';
import { useTextureStore } from '@/stores/textureStore';
import { useEditorStore } from '@/stores/editorStore';
import { useFrontEditor } from '@/composables/useFrontEditor';
import { useKeyboardShortcuts } from '@/composables/useKeyboardShortcuts';
import { Viewport3d } from '@/engine/viewport';
import type { ExportContext } from '@/engine/exporter';
import MenuBar from '@/components/MenuBar.vue';
import SidePanels from '@/components/SidePanels.vue';
import ExportDialog from '@/components/ExportDialog.vue';
import HelpDialog from '@/components/HelpDialog.vue';

const tree = useTreeStore();
const texs = useTextureStore();
const editor = useEditorStore();
const front = useFrontEditor();
const glEl = ref<HTMLElement | null>(null);
const menuBar = ref<InstanceType<typeof MenuBar> | null>(null);
// template ref for the 2D editor canvas (binds to the composable's ref)
const edCanvas = front.canvasEl;
let vp: Viewport3d | null = null;

useKeyboardShortcuts({
  closeMenus: () => menuBar.value?.closeMenus() ?? false,
  anyDialogOpen: () => editor.exportOpen || editor.helpOpen,
  closeDialogs: () => {
    editor.exportOpen = false;
    editor.helpOpen = false;
  },
});

onMounted(async () => {
  texs.addDefaultLeaves();
  // wire the undo/redo snapshot hooks to the texture store
  tree.bindSnapshotHooks(texs.snapshotExtras, (o) => texs.loadExtras(o));
  tree.sample();
  await nextTick();
  if (glEl.value) {
    vp = new Viewport3d(glEl.value);
    vp.start(() => {
      if (editor.mode === 'leaf') front.drawLeaf();
      else front.draw2d();
    });
  }
});

const exportContext = (): ExportContext | null =>
  vp && vp.G
    ? { IS: vp.islands, G: vp.G, LT: texs.LT, tex: texs.tex, S: tree.settings, ren: vp.ren }
    : null;

const triggerLeafAdd = (): void => {
  // click the hidden multi-file input inside the menu bar
  const input = menuBar.value?.$el.querySelector('input[multiple]') as HTMLInputElement | null;
  input?.click();
};
</script>

<template>
  <div class="grid h-full" :class="editor.isLeaf ? 'app-grid-leaf' : 'app-grid-tree'">
    <!-- menu bar -->
    <div
      class="min-h-[30px] bg-[#222226] border-b border-black flex flex-wrap items-center gap-y-0.5 px-1.5 py-0.5 whitespace-nowrap"
      :class="editor.isLeaf ? 'col-span-1' : 'col-span-2'"
    >
      <span class="font-semibold mr-2 flex-none">Enode Tree <b class="text-etaccent font-semibold">v7.2</b></span>
      <menu-bar ref="menuBar" @export="editor.exportOpen = true" @help="editor.helpOpen = true" @reset-cam="vp?.resetCam()" />
      <span class="flex-1"></span>
    </div>

    <!-- 2D editor -->
    <div class="relative overflow-hidden min-w-0 min-h-0 border-black" :class="editor.isLeaf ? 'border-r-0 border-b' : 'border-r'">
      <span class="tag absolute left-2 top-1.5 text-etmuted text-[11px] pointer-events-none z-[2]">
        {{ editor.isLeaf ? 'LEAF' : 'FRONT' }}
      </span>
      <canvas
        ref="edCanvas"
        class="absolute inset-0 w-full h-full block"
        :class="{ 'cursor-crosshair': editor.mode === 'tree' }"
        @contextmenu="front.onContextMenu"
        @pointerdown="front.onPointerDown"
        @pointermove="front.onPointerMove"
        @pointerup="front.onPointerUp"
        @wheel="front.onWheel"
      />
    </div>

    <!-- 3D viewport -->
    <div class="relative overflow-hidden min-w-0 min-h-0">
      <span class="tag absolute left-2 top-1.5 text-etmuted text-[11px] pointer-events-none z-[2]">3D</span>
      <div ref="glEl" class="absolute inset-0"></div>
      <side-panels @add-leaf="triggerLeafAdd" />
    </div>

    <!-- status bar -->
    <div class="bg-[#222226] border-t border-black flex items-center px-2.5 text-etmuted whitespace-nowrap overflow-x-auto col-span-2">
      <span>{{
        editor.mode === 'leaf'
          ? 'Click / drag on the image: move the leaf anchor (stem base) · wheel: zoom · middle-drag or space+drag: pan · Esc: back'
          : !tree.lines.length
            ? 'Click on the canvas to place the trunk base'
            : tree.selPt >= 0
              ? 'Click empty space: extend (tip) or branch (mid dot) · Shift+click: fork from tip · drag blue square: thickness (parent follows) · Esc: stop'
              : 'Click on bark to start a branch (auto-binds to centre & parent width) · click a dot, then draw from it · Ctrl+click line: add dot'
      }}</span>
    </div>
  </div>

  <export-dialog :ctx="exportContext" @close="editor.exportOpen = false" />
  <help-dialog @close="editor.helpOpen = false" />
</template>

<style>
.app-grid-tree {
  grid-template: auto minmax(0, 1fr) 24px / minmax(260px, 30%) 1fr;
}
.app-grid-leaf {
  grid-template: auto minmax(0, 1fr) 24px / minmax(0, 1fr);
}

@media (max-width: 720px) {
  .app-grid-tree {
    grid-template: auto minmax(110px, 34%) minmax(0, 1fr) 24px / minmax(0, 1fr);
  }
  #app > div:first-child {
    grid-column: 1 !important;
  }
}
</style>
