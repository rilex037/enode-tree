<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount } from 'vue';
import { useTreeStore } from '@/stores/treeStore';
import { useEditorStore } from '@/stores/editorStore';
import { useTextureStore } from '@/stores/textureStore';
import { useProjectFile } from '@/composables/useProjectFile';
import { useFrontEditor } from '@/composables/useFrontEditor';
import type { TexKey } from '@/types/tree';

/** One menu entry: [label (may be dynamic), action, shortcut hint, enabled getter, checked getter]. */
type MenuItem =
  | [string | (() => string), () => void, string?, (() => boolean | number)?, (() => boolean)?]
  | 0;

const tree = useTreeStore();
const editor = useEditorStore();
const texs = useTextureStore();
const project = useProjectFile();
const front = useFrontEditor();

const emit = defineEmits<{
  (event: 'export'): void;
  (event: 'help'): void;
  (event: 'resetCam'): void;
}>();

const woodFileInput = ref<HTMLInputElement | null>(null);
const leafFileInput = ref<HTMLInputElement | null>(null);
onMounted(() => {
  if (woodFileInput.value) texs.bindFileInput(woodFileInput.value);
  if (leafFileInput.value) texs.bindLeafInput(leafFileInput.value, () => undefined, () => tree.markDirty());
});

const MENUS = (): [string, MenuItem[]][] => [
  [
    'File',
    [
      ['New', () => tree.newDoc()],
      ['Open project…', () => project.openProj(), 'Ctrl+O'],
      ['Save project', () => project.saveProj(), 'Ctrl+S'],
      0,
      ['Export GLB…', () => emit('export'), 'Ctrl+E'],
    ],
  ],
  [
    'Edit',
    [
      [
        () => 'Undo' + (tree.H.length ? ' ' + tree.H[tree.H.length - 1].label : ''),
        () => tree.undo(),
        'Ctrl+Z',
        () => !!tree.H.length,
      ],
      [
        () => 'Redo' + (tree.Rd.length ? ' ' + tree.Rd[tree.Rd.length - 1].label : ''),
        () => tree.redo(),
        'Ctrl+Shift+Z',
        () => !!tree.Rd.length,
      ],
      0,
      ['Delete selection', () => tree.deleteSelection(), 'Del', () => !!tree.sel && editor.mode === 'tree'],
      ['Deselect / stop drawing', () => tree.stopDrawing(), 'Esc', () => !!tree.sel],
    ],
  ],
  [
    'View',
    [
      ['Wireframe', () => toggleWire(), '', () => true, () => wire.value],
      ['Grid', () => toggleGrid(), '', () => true, () => grid.value],
      ['Leaf editor', () => editor.toggleMode(), '', () => true, () => editor.mode === 'leaf'],
      0,
      ['Reset 3D camera', () => emit('resetCam')],
      ['Reset front view', () => front.resetFrontView()],
    ],
  ],
  [
    'Textures',
    [
      ['Bark texture…', () => texs.pick('b' as TexKey, woodFileInput.value!)],
      ['Branch texture…', () => texs.pick('r' as TexKey, woodFileInput.value!)],
      ['Cut-end texture…', () => texs.pick('c' as TexKey, woodFileInput.value!)],
      ['Fruit texture…', () => texs.pick('f' as TexKey, woodFileInput.value!)],
      0,
      [
        'Reset to default textures',
        () => {
          tree.push('Reset textures');
          texs.resetTex();
          tree.markDirty();
        },
      ],
    ],
  ],
  ['Help', [['Keyboard & mouse', () => emit('help')]]],
];

const wire = ref(false);
const grid = ref(true);
const toggleWire = (): boolean => {
  wire.value = !wire.value;
  texs.allMats().forEach((m) => (m.wireframe = wire.value));
  return wire.value;
};
const toggleGrid = (): boolean => {
  grid.value = !grid.value;
  return grid.value;
};
const resetCam = (): void => emit('resetCam');

let openM: HTMLElement | null = null;
const closeMenus = (): boolean => {
  const was = !!openM;
  document.querySelectorAll('.mi.open').forEach((m) => m.classList.remove('open'));
  openM = null;
  return was;
};
const openMenu = (m: HTMLElement, items: MenuItem[]): void => {
  closeMenus();
  m.classList.add('open');
  openM = m;
  fillMenu(m, items);
};
const fillMenu = (dd2: HTMLElement, items: MenuItem[]): void => {
  const dd = dd2.querySelector('.dd') as HTMLElement;
  dd.innerHTML = '';
  for (const it of items) {
    if (!it) {
      dd.appendChild(document.createElement('hr'));
      continue;
    }
    const [lab, fn, key, en, chk] = it;
    const a = document.createElement('a');
    const on = en === undefined || (typeof en === 'function' ? !!en() : !!en);
    if (!on) a.className = 'off';
    a.innerHTML = `<span>${chk && chk() ? '✓ ' : ''}${typeof lab === 'function' ? lab() : lab}</span><i>${key || ''}</i>`;
    a.onclick = () => {
      closeMenus();
      fn();
    };
    dd.appendChild(a);
  }
};
const onMenuClick = (e: MouseEvent, m: HTMLElement, items: MenuItem[]): void => {
  e.stopPropagation();
  openM === m ? closeMenus() : openMenu(m, items);
};
const onMenuEnter = (m: HTMLElement, items: MenuItem[]): void => {
  if (openM && openM !== m) openMenu(m, items);
};
const onDocPointerDown = (e: PointerEvent): void => {
  if (!(e.target as HTMLElement).closest('.mi')) closeMenus();
};

defineExpose({ closeMenus });
onMounted(() => document.addEventListener('pointerdown', onDocPointerDown, true));
onBeforeUnmount(() => document.removeEventListener('pointerdown', onDocPointerDown, true));
</script>

<template>
  <div id="mbar" class="flex gap-px">
    <input ref="woodFileInput" type="file" accept="image/*" hidden />
    <input ref="leafFileInput" type="file" accept="image/png,image/webp,image/*" multiple hidden />
    <div v-for="[name, items] in MENUS()" :key="name" class="mi relative">
      <button
        class="px-2.5 py-1 rounded"
        @click="onMenuClick($event, ($event.currentTarget as HTMLElement).closest('.mi') as HTMLElement, items)"
        @mouseenter="onMenuEnter(($event.currentTarget as HTMLElement).closest('.mi') as HTMLElement, items)"
      >
        {{ name }}
      </button>
      <div class="dd"></div>
    </div>
  </div>
</template>

<style scoped>
.mi > button:hover {
  background: #34343b;
}
.mi.open > button {
  background: #34343b;
}
.dd {
  display: none;
  position: absolute;
  left: 0;
  top: 100%;
  min-width: 230px;
  background: #26262b;
  border: 1px solid #34343b;
  border-radius: 6px;
  padding: 4px;
  z-index: 30;
  box-shadow: 0 10px 28px #000a;
  white-space: nowrap;
}
.mi.open > .dd {
  display: block;
}
.dd :deep(a) {
  display: flex;
  justify-content: space-between;
  gap: 22px;
  padding: 5px 10px;
  border-radius: 4px;
  cursor: pointer;
  color: #d4d4d8;
}
.dd :deep(a):hover {
  background: #5b9cf5;
  color: #fff;
}
.dd :deep(a.off) {
  opacity: 0.38;
  pointer-events: none;
}
.dd :deep(a i) {
  font-style: normal;
  color: #8b8b95;
}
.dd :deep(a:hover i) {
  color: #dbe8ff;
}
.dd :deep(hr) {
  border: 0;
  border-top: 1px solid #34343b;
  margin: 4px 2px;
}
</style>
