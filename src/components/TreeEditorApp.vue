<script setup lang="ts">
import NodeGraphPane from '@/components/NodeGraphPane.vue';
import { onMounted, ref, computed, watch, nextTick } from 'vue';
import { storeToRefs } from 'pinia';
import { useTreeStore } from '@/stores/tree';
import { useSettingsStore } from '@/stores/settings';
import { useLeafTextureStore, useTextureStore } from '@/stores/textures';
import { useUndoStore } from '@/stores/undo';
import { useEditorStore } from '@/stores/editor';
import { useAppDocument } from '@/composables/use-app-document';
import { useEditorGestures } from '@/composables/use-editor-gestures';
import { useKeyboardShortcuts } from '@/composables/use-keyboard-shortcuts';
import type { MenuDef } from '@/composables/use-menus';
import { SceneService } from '@/services/scene-service';
import { CanvasViewService } from '@/services/canvas-view-service';
import { GeometryService } from '@/services/geometry-service';
import { SampleTreeService } from '@/services/sample-tree-service';
import { BakeService, GlbExportService } from '@/services/bake-service';
import { WOOD_SHADER } from '@/services/wood-shader';
import { loadDefaultAssets, readImageFile } from '@/services/texture-loader';
import AppMenuBar from '@/components/AppMenuBar.vue';
import SettingsPanel from '@/components/SettingsPanel.vue';
import LeafTexturePanel from '@/components/LeafTexturePanel.vue';
import StatusBar from '@/components/StatusBar.vue';
import ExportDialog from '@/components/ExportDialog.vue';
import DimensionHud from '@/components/DimensionHud.vue';
import HelpDialog from '@/components/HelpDialog.vue';
import * as THREE from 'three';
import { TEX_KEYS, type ExportOptions, type TexKey } from '@/types/tree';

const tree = useTreeStore();
const settings = useSettingsStore();
const leafStore = useLeafTextureStore();
const textureStore = useTextureStore();
const editor = useEditorStore();

/* the unified node pane owns the front / side / leaf canvases */
const pane = ref<InstanceType<typeof NodeGraphPane> | null>(null);
const frontCanvas = (): HTMLCanvasElement => pane.value!.c2 as unknown as HTMLCanvasElement;
const sideCanvas = (): HTMLCanvasElement => pane.value!.c3 as unknown as HTMLCanvasElement;
const glEl = ref<HTMLElement | null>(null);
const fileProj = ref<HTMLInputElement | null>(null);
const fileTex = ref<HTMLInputElement | null>(null);
const fileLeaf = ref<HTMLInputElement | null>(null);
const helpOpen = ref(false);
const exportOpen = ref(false);

const polys = ref('');
const exportNote = ref('');

const doc = useAppDocument();

/* leaf materials: one shader material per leaf texture */
const leafMats = computed<import('three').ShaderMaterial[]>(() => leafStore.list.map((t) => (t as unknown as { mat: import('three').ShaderMaterial }).mat));

let views = null as unknown as CanvasViewService;

let geo = null as unknown as GeometryService;

let scene: SceneService | null = null;
let exporter: GlbExportService | null = null;

const gestures = useEditorGestures(() => views, doc);

const setMode = (m: 'tree' | 'leaf'): void => {
  editor.mode = m;
  editor.leaf.init = 0;
};

const hint = computed<string>(() => {
  if (exportNote.value) return exportNote.value;
  if (editor.mode === 'leaf') return 'Click / drag on the image: move the branchlet anchor (stem base) · wheel: zoom · middle-drag or space+drag: pan · Esc: back';
  if (!tree.lines.length) return 'Click on the canvas to place the trunk base';
  if (tree.selectedPt >= 0) return 'Click empty space: extend (tip) or branch (mid dot) · Shift+click: fork from tip · drag blue square: thickness (parent follows) · Esc: stop';
  return 'Click on bark to start a branch (auto-binds to centre & parent width) · click a dot, then draw from it · Ctrl+click line: add dot';
});

const menus = computed<MenuDef[]>(() => ([
  ['File', [
    { label: 'New', action: () => { doc.newDoc(); } },
    { label: 'Open project…', action: () => fileProj.value?.click(), key: 'Ctrl+O' },
    { label: 'Save project', action: () => doc.saveProj(), key: 'Ctrl+S' },
    0,
    { label: 'Export GLB…', action: () => { exportOpen.value = true; }, key: 'Ctrl+E' },
  ]],
  ['Edit', [
    { label: () => 'Undo' + (undoLabels.value.undo ? ' ' + undoLabels.value.undo : ''), action: () => doc.undoNow(), key: 'Ctrl+Z', enabled: () => canUndo.value },
    { label: () => 'Redo' + (undoLabels.value.redo ? ' ' + undoLabels.value.redo : ''), action: () => doc.redoNow(), key: 'Ctrl+Shift+Z', enabled: () => canRedo.value },
    0,
    { label: 'Delete selection', action: () => gestures.delSel(), key: 'Del', enabled: () => !!tree.selected && editor.mode === 'tree' },
    { label: 'Deselect / stop drawing', action: () => gestures.stop(), key: 'Esc', enabled: () => !!tree.selected },
  ]],
  ['View', [
    { label: 'Wireframe', action: () => { scene?.toggleWire(); }, key: '', enabled: 1, checked: () => wireframeOn.value },
    { label: 'Grid', action: () => { if (scene) scene.grid.visible = !scene.grid.visible; }, key: '', enabled: 1, checked: () => !!scene?.grid.visible },
    { label: 'Dimensions', action: () => { showDims.value = !showDims.value; }, key: '', enabled: 1, checked: () => showDims.value },
    { label: 'Branchlet editor', action: () => setMode(editor.mode === 'leaf' ? 'tree' : 'leaf'), key: '', enabled: 1, checked: () => editor.mode === 'leaf' },
    0,
    { label: 'Reset 3D camera', action: () => scene?.resetCamera() },
    { label: 'Node text', action: () => { editor.graphMode = editor.graphMode === 'text' ? 'graph' : 'text'; }, key: '', enabled: 1, checked: () => editor.graphMode === 'text' },
    { label: 'Side view', action: () => { editor.sideVisible = !editor.sideVisible; }, key: '', enabled: 1, checked: () => editor.sideVisible },
    { label: 'Stack front above side', action: () => editor.setSplit(editor.split === 'col' ? 'row' : 'col'), key: '', enabled: 1, checked: () => editor.split === 'col' },
    { label: 'Reset front view', action: () => { views.front.E.init = 0; } },
    { label: 'Reset side view', action: () => { views.side.E.init = 0; } },
  ]],
  ['Textures', [
    { label: 'Bark texture…', action: () => pickTex('b') },
    { label: 'Branch texture…', action: () => pickTex('r') },
    { label: 'Cut-end texture…', action: () => pickTex('c') },
    { label: 'Fruit texture…', action: () => pickTex('f') },
    0,
    { label: 'Bark normal map…', action: () => pickTex('bN') },
    { label: 'Branch normal map…', action: () => pickTex('rN') },
    0,
    { label: 'Reset to default textures', action: resetTex },
  ]],
  ['Help', [
    { label: 'Keyboard & mouse', action: () => { helpOpen.value = true; } },
  ]],
]));

const wireframeOn = ref(false);
const showDims = ref(true);
const dims = ref({ h: 0, w: 0 });
const canUndo = ref(false);
const canRedo = ref(false);
const undoLabels = ref<{ undo: string; redo: string }>({ undo: '', redo: '' });

const shortcuts = useKeyboardShortcuts(doc, gestures, {
  openProjectPicker: () => fileProj.value?.click(),
  showExport: () => { exportOpen.value = true; },
  showHelp: () => { helpOpen.value = true; },
  saveProj: () => doc.saveProj(),
  setMode,
  closeMenus: () => { openMenuName.value = null; },
  closeDialogs: () => { exportOpen.value = false; helpOpen.value = false; },
  menusOpen: () => !!openMenuName.value,
  dialogOpen: () => exportOpen.value || helpOpen.value,
});
const openMenuName = ref<string | null>(null);

let texTarget: TexKey = 'b';
const pickTex = (k: TexKey): void => {
  texTarget = k;
  fileTex.value?.click();
};

const setTex = (k: TexKey, t: import('three').Texture): void => {
  textureStore.setTex(k, t);
  if (scene) {
    if (k === 'f') scene.fruitMat.uniforms.tL.value = t;
    else {
      const u = { b: 'tB', r: 'tR', c: 'tC', bN: 'tNB', rN: 'tNR' }[k];
      scene.allMaterials().forEach((m) => (m.uniforms[u].value = t));
    }
  }
  tree.dirty = true;
};

doc.hooks.applyTex = setTex;
const resetTex = (): void => {
  doc.push('Reset textures');
  for (const k of TEX_KEYS) setTex(k, doc.textureService.defaultTex[k]);
};

const runExport = async (o: ExportOptions): Promise<void> => {
  if (!exporter) return;
  exportNote.value = 'Exporting… (the page freezes for a few seconds)';
  await new Promise((r) => setTimeout(r, 50));
  try {
    exportNote.value = 'Exported: ' + (await exporter.doExport(o));
  } catch (e) {
    exportNote.value = 'Export failed: ' + ((e as Error)?.message || String(e));
  }
  setTimeout(() => { exportNote.value = ''; }, 10000);
};

let loopHandle = 0;

/* any change of the pane layout (split, text view, side on/off, leaf editor) refits the views to their new size */
watch(() => [editor.split, editor.graphMode, editor.sideVisible, editor.mode], async () => {
  await nextTick();
  if (!views) return;
  views.front.E.init = 0;
  views.side.E.init = 0;
  editor.leaf.init = 0;
});

onMounted(async () => {
  /* default textures are bundled files in src/assets/textures (see manifest.json); the procedural ones stay as the fallback */
  const assets = await loadDefaultAssets();
  doc.textureService.applyLoaded(assets.wood);
  textureStore.syncDefaults(doc.textureService);

  /* services are constructed here: template refs (canvases, #gl) exist only after mount */
  views = new CanvasViewService(
    frontCanvas(),
    sideCanvas(),
    editor.leaf,
    () => tree.lines,
    () => ({ ...(settings.$state as import('@/types/tree').TreeSettings) }),
    () => leafStore.list,
    () => leafStore.selected,
    { byId: (id) => tree.byId(id), isFruit: (l) => tree.isFruit(l), isTube: (l) => tree.isTube(l), isCut: (l) => tree.isCut(l) },
  );
  geo = new GeometryService(
    () => tree.lines,
    () => ({ ...(settings.$state as import('@/types/tree').TreeSettings) }),
    () => leafStore.list,
    { byId: (id) => tree.byId(id), isFruit: (l) => tree.isFruit(l), isTube: (l) => tree.isTube(l), isCut: (l) => tree.isCut(l) },
  );
  scene = new SceneService(
    glEl.value!,
    textureStore.tex as unknown as Record<TexKey, import('three').Texture>,
    () => ({ ...(settings.$state as import('@/types/tree').TreeSettings) }),
    () => leafMats.value,
  );

  const bake = new BakeService(
    scene.renderer,
    () => geo.islands,
    () => scene!.G!,
    () => ({ ...(settings.$state as import('@/types/tree').TreeSettings) }),
    textureStore.tex as unknown as Record<TexKey, import('three').Texture>,
    WOOD_SHADER,
  );
  exporter = new GlbExportService(
    bake,
    (g, full) => scene!.geo(g, full),
    () => scene!.G!,
    () => leafStore.list,
    textureStore.tex as unknown as Record<TexKey, import('three').Texture>,
  );

  /* default leaf textures + materials via the scene's shader */
  doc.defaultLeafTextures(
    (t) => mkLeafMat(t),
    (img) => doc.textureService.mkTex(img, true),
    assets?.leaves,
  );

  new SampleTreeService((l, n) => tree.applyLines(l, n)).createSample();

  /* keep the renderer sized to its container, like the original ResizeObserver */
  const doSize = (): void => scene?.resize();
  doSize();
  const ro = new ResizeObserver(doSize);
  ro.observe(glEl.value!);

  gestures.attach(views.front, views.front, () => leafStore.list as unknown as Array<{ ax: number; ay: number; img: HTMLImageElement | HTMLCanvasElement }>, () => leafStore.selected);
  gestures.attach(views.side, views.front, () => leafStore.list as unknown as Array<{ ax: number; ay: number; img: HTMLImageElement | HTMLCanvasElement }>, () => leafStore.selected);
  shortcuts.bind();

  /* file inputs */
  fileProj.value?.addEventListener('change', async (e) => {
    const f = (e.target as HTMLInputElement).files?.[0];
    (e.target as HTMLInputElement).value = '';
    if (!f) return;
    try {
      await doc.openProj(f, mkLeafMat, (img) => doc.textureService.mkTex(img, true), (k, img) => doc.textureService.mkTK(k, img), setTex, () => { editor.leaf.init = 0; });
    } catch (err) {
      alert('Could not open project: ' + ((err as Error)?.message || err));
    }
  });
  fileTex.value?.addEventListener('change', (e) => {
    const f = (e.target as HTMLInputElement).files?.[0];
    const k = texTarget;
    (e.target as HTMLInputElement).value = '';
    if (!f) return;
    readImageFile(f).then(({ img, src }) => {
      doc.push('Change texture');
      const t = doc.textureService.mkTK(k, img);
      (t as { src?: string }).src = src;
      setTex(k, t);
    }).catch((err) => alert((err as Error).message));
  });
  fileLeaf.value?.addEventListener('change', (e) => {
    const files = Array.from(((e.target as HTMLInputElement).files || []));
    files.forEach((f) => {
      readImageFile(f).then(({ img }) => {
        doc.push('Add branchlet');
        const tex = doc.textureService.mkTex(img, true);
        const def = doc.mkLeafTexture(img, f.name.replace(/\.[^.]+$/, ''), tex, mkLeafMat(tex));
        leafStore.add(def as never);
        editor.leaf.init = 0;
      }).catch((err) => alert((err as Error).message));
    });
    (e.target as HTMLInputElement).value = '';
  });

  /* render loop: rebuild on dirty, then draw both views + 3D */
  const loop = (): void => {
    if (tree.dirty) {
      relinkAndRegen();
    }
    if (editor.mode === 'leaf') {
      views.drawLeaf(frontCanvas(), views.front.g, document.getElementById('anc'));
    } else {
      views.drawView(views.front, tree.selected, tree.selectedPt, gestures.dragRef(), editor.mode);
      views.drawView(views.side, tree.selected, tree.selectedPt, gestures.dragRef(), editor.mode);
    }
    scene?.render();
    canUndo.value = canUndoS.value;
    canRedo.value = canRedoS.value;
    undoLabels.value = { undo: undoS.lastLabel || '', redo: undoS.redoLabel || '' };
    loopHandle = requestAnimationFrame(loop);
  };
  loopHandle = requestAnimationFrame(loop);
});

const undoS = useUndoStore();
const canUndoS = computed(() => undoS.canUndo);
const canRedoS = computed(() => undoS.canRedo);

const mkLeafMat = (t: import('three').Texture): import('three').ShaderMaterial => {
  const mat = scene!.woodMat.clone() as import('three').ShaderMaterial;
  mat.uniforms = {
    ...(scene!.woodMat.uniforms as Record<string, { value: unknown }>),
    tL: { value: t },
    uLeaf: { value: 1 },
  };
  mat.side = THREE.DoubleSide;
  return mat;
};

const onShapeSel = (shape: import('@/types/tree').LineShape): void => {
  doc.push('Change shape');
  const l = tree.current;
  if (l) { l.shape = shape; tree.dirty = true; }
};
/** leaf panel: thumb select / remove, matching the original's buildLP() handlers */
const onSelectLeafTexture = (k: number): void => {
  leafStore.selected = k;
  editor.leaf.init = 0;
};
/** leaf slider undo hook (same touch() semantics as the settings panel sliders) */
const onLeafSliderTouch = (k: string, label: string): void => {
  doc.touch(k, label);
};
const onRemoveLeafTexture = (): void => {
  if (leafStore.list.length < 2) return;
  doc.push('Remove branchlet');
  const t = leafStore.list[leafStore.selected] as unknown as { mat: import('three').ShaderMaterial };
  t.mat?.dispose?.();
  leafStore.removeSelected();
  editor.leaf.init = 0;
  tree.dirty = true;
};
const onDeleteLine = (): void => {
  if (tree.selected) {
    doc.push('Delete line');
    tree.deleteLine(tree.selected);
  }
};

const relinkAndRegen = (): void => {
  tree.relink();
  const built = geo.build();
  const tris = scene!.regen(built, geo.islands, leafMats.value, geo.lastTrim);
  dims.value = { ...scene!.dims };
  polys.value = 'Polys ' + tris.toLocaleString() + (geo.lastTrim ? '  ·  leaves trimmed to the limit' : '');
  tree.dirty = false;
};
</script>
<template>
  <div id="app">
    <div id="menu">
      <app-menu-bar :defs="menus" @item="(fn) => fn()" />
      <span class="sp" style="flex:1"></span>
    </div>
    <node-graph-pane ref="pane" :doc="doc" @back="setMode('tree')" />
    <div id="vw">
      <span class="tag">3D</span>
      <div id="gl" ref="glEl"></div>
      <dimension-hud v-if="showDims" :h="dims.h" :w="dims.w" />
      <settings-panel :tris="polys" :touch="doc.touch" @shape="onShapeSel" @delete-line="onDeleteLine" @open-leaf-editor="setMode('leaf')" />
      <leaf-texture-panel :touch="onLeafSliderTouch" @add-png="() => fileLeaf?.click()" @remove="onRemoveLeafTexture" @select="onSelectLeafTexture" @back="setMode('tree')" />
    </div>
    <status-bar :hint="hint" :polys="polys" />
  </div>
  <export-dialog :open="exportOpen" @close="exportOpen = false" @export="runExport" />
  <help-dialog :open="helpOpen" @close="helpOpen = false" />
  <input type="file" id="fproj" accept=".json,application/json" ref="fileProj" hidden>
  <input type="file" id="fi" accept="image/*" ref="fileTex" hidden>
  <input type="file" id="fli" accept="image/png,image/webp,image/*" multiple ref="fileLeaf" hidden>
</template>
