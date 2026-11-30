<script setup lang="ts">
import { onMounted, ref, computed } from 'vue';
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
import AppMenuBar from '@/components/AppMenuBar.vue';
import SettingsPanel from '@/components/SettingsPanel.vue';
import LeafTexturePanel from '@/components/LeafTexturePanel.vue';
import StatusBar from '@/components/StatusBar.vue';
import ExportDialog from '@/components/ExportDialog.vue';
import HelpDialog from '@/components/HelpDialog.vue';
import * as THREE from 'three';
import type { ExportOptions, TexKey } from '@/types/tree';

const tree = useTreeStore();
const settings = useSettingsStore();
const leafStore = useLeafTextureStore();
const textureStore = useTextureStore();
const editor = useEditorStore();

const c2 = ref<HTMLCanvasElement | null>(null);
const c3 = ref<HTMLCanvasElement | null>(null);
const glEl = ref<HTMLElement | null>(null);
const fileProj = ref<HTMLInputElement | null>(null);
const fileTex = ref<HTMLInputElement | null>(null);
const fileLeaf = ref<HTMLInputElement | null>(null);
const helpOpen = ref(false);
const exportOpen = ref(false);

const polys = ref('');
const exportInfo = ref('');
const exportBusy = ref(false);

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
  if (editor.mode === 'leaf') return 'Click / drag on the image: move the leaf anchor (stem base) · wheel: zoom · middle-drag or space+drag: pan · Esc: back';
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
    { label: 'Leaf editor', action: () => setMode(editor.mode === 'leaf' ? 'tree' : 'leaf'), key: '', enabled: 1, checked: () => editor.mode === 'leaf' },
    0,
    { label: 'Reset 3D camera', action: () => scene?.resetCamera() },
    { label: 'Side view', action: () => { editor.sideVisible = !editor.sideVisible; views.front.E.init = 0; views.side.E.init = 0; }, key: '', enabled: 1, checked: () => editor.sideVisible },
    { label: 'Reset front view', action: () => { views.front.E.init = 0; } },
    { label: 'Reset side view', action: () => { views.side.E.init = 0; } },
  ]],
  ['Textures', [
    { label: 'Bark texture…', action: () => pickTex('b') },
    { label: 'Branch texture…', action: () => pickTex('r') },
    { label: 'Cut-end texture…', action: () => pickTex('c') },
    { label: 'Fruit texture…', action: () => pickTex('f') },
    0,
    { label: 'Reset to default textures', action: resetTex },
  ]],
  ['Help', [
    { label: 'Keyboard & mouse', action: () => { helpOpen.value = true; } },
  ]],
]));

const wireframeOn = ref(false);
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
      const u = { b: 'tB', r: 'tR', c: 'tC' }[k];
      scene.allMaterials().forEach((m) => (m.uniforms[u].value = t));
    }
  }
  tree.dirty = true;
};

const resetTex = (): void => {
  doc.push('Reset textures');
  for (const k of ['b', 'r', 'c', 'f'] as TexKey[]) setTex(k, doc.textureService.defaultTex[k]);
};

const runExport = async (o: ExportOptions): Promise<void> => {
  if (!exporter) return;
  exportBusy.value = true;
  exportInfo.value = 'Baking… (the page freezes for a few seconds)';
  await new Promise((r) => setTimeout(r, 30));
  try {
    const t = await exporter.doExport(o);
    exportInfo.value = 'Exported: ' + t;
  } catch (e) {
    exportInfo.value = 'Export failed: ' + ((e as Error)?.message || String(e));
  }
  exportBusy.value = false;
};

let loopHandle = 0;

onMounted(() => {
  /* services are constructed here: template refs (canvases, #gl) exist only after mount */
  views = new CanvasViewService(
    c2.value!,
    c3.value!,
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
    (t) => scene!.woodMat.cloneWithTexture ? (scene!.woodMat.cloneWithTexture(t) as import('three').ShaderMaterial) : mkLeafMat(t),
    (img) => doc.textureService.mkTex(img, true),
  );

  new SampleTreeService((p, pt, pts) => tree.mkLine(p, pt, pts), () => tree.clear()).createSample();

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
      await doc.openProj(f, mkLeafMat, (img) => doc.textureService.mkTex(img, true), setTex, () => { editor.leaf.init = 0; });
    } catch (err) {
      alert('Could not open project: ' + ((err as Error)?.message || err));
    }
  });
  fileTex.value?.addEventListener('change', (e) => {
    const f = (e.target as HTMLInputElement).files?.[0];
    const k = texTarget;
    (e.target as HTMLInputElement).value = '';
    if (!f) return;
    const fr = new FileReader();
    fr.onload = () => {
      const im = new Image();
      im.onload = () => {
        doc.push('Change texture');
        const t = doc.textureService.mkTK(k, im);
        (t as { src?: string }).src = fr.result as string;
        setTex(k, t);
      };
      im.src = fr.result as string;
    };
    fr.readAsDataURL(f);
  });
  fileLeaf.value?.addEventListener('change', (e) => {
    const files = Array.from(((e.target as HTMLInputElement).files || []));
    files.forEach((f) => {
      const fr = new FileReader();
      fr.onload = () => {
        const im = new Image();
        im.onload = () => {
          doc.push('Add leaf texture');
          const tex = doc.textureService.mkTex(im, true);
          const def = doc.mkLeafTexture(im, f.name.replace(/\.[^.]+$/, ''), tex, mkLeafMat(tex));
          leafStore.add(def as never);
          editor.leaf.init = 0;
        };
        im.src = fr.result as string;
      };
      fr.readAsDataURL(f);
    });
    (e.target as HTMLInputElement).value = '';
  });

  /* render loop: rebuild on dirty, then draw both views + 3D */
  const loop = (): void => {
    if (tree.dirty) {
      relinkAndRegen();
    }
    if (editor.mode === 'leaf') {
      views.drawLeaf(c2.value!, views.front.g, document.getElementById('anc'));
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

const relink = (): void => {
  /* projects from before the side view have no depth: give them the old gentle wobble once */
  tree.lines.forEach((l, i) => {
    if (l.pts.some((p) => p.z == null)) {
      let d = 0;
      let pp = l.pts[0];
      l.pts.forEach((p) => {
        d += Math.hypot(p.x - pp.x, p.y - pp.y);
        pp = p;
        p.z = l.parent ? Math.sin(d * 3 + i) * 0.06 * d : Math.sin(p.y * 1.3) * 0.1;
      });
    }
  });
  tree.lines.forEach((l) => {
    if (!l.parent) return;
    const p = tree.byId(l.parent);
    if (!p) { l.parent = 0; return; }
    const m = p.pts.length;
    if (m < 2) return;
    l.pt = Math.max(0, Math.min(l.pt, m - 1));
    const c = CanvasCurve(p);
    const q = c.getPoint(l.pt / (m - 1));
    const R = GeometryService.lerpR(p.pts.map((a) => a.r), l.pt);
    const p0 = l.pts[0];
    const dx = q.x - p0.x, dy = q.y - p0.y, dz = q.z - p0.z;
    if (dx || dy || dz) l.pts.forEach((a) => { a.x += dx; a.y += dy; a.z += dz; });
    const f = Math.max(0.004, l.k * R) / p0.r;
    if (Math.abs(f - 1) > 1e-6) l.pts.forEach((a) => { a.r = Math.max(0.003, a.r * f); });
  });
};

const CanvasCurve = (p: { pts: Array<{ x: number; y: number; z?: number }> }): import('three').CatmullRomCurve3 =>
  new THREE.CatmullRomCurve3(p.pts.map((a) => new THREE.Vector3(a.x, a.y, a.z || 0)), false, 'centripetal');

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
  doc.push('Remove leaf texture');
  const t = leafStore.list[leafStore.selected] as unknown as { mat: import('three').ShaderMaterial };
  t.mat?.dispose?.();
  leafStore.removeSelected();
  editor.leaf.init = 0;
  tree.dirty = true;
};
const onRadiusSel = (r: number): void => {
  const l = tree.current;
  if (l && tree.selectedPt >= 0) {
    doc.touch('rr' + tree.selected + ':' + tree.selectedPt, 'Dot radius');
    const g = gestures;
    void g;
    setRadiusOf(l, tree.selectedPt, r);
    tree.dirty = true;
  }
};
const setRadiusOf = (l: import('@/types/tree').TreeLine, i: number, r: number): void => {
  const p = tree.byId(l.parent);
  const clampN = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
  const rr = clampN(r, 0.004, 0.45);
  if (i === 0 && p) {
    const R = GeometryService.lerpR(p.pts.map((q) => q.r), l.pt);
    let k = Math.max(0.08, rr / R);
    if (k > 0.85) {
      k = 0.85;
      const need = rr / 0.85;
      [Math.floor(l.pt), Math.ceil(l.pt)].forEach((j) => {
        if (p.pts[j]) p.pts[j].r = Math.max(p.pts[j].r, need);
      });
    }
    l.k = k;
  } else {
    l.pts[i].r = rr;
  }
};
const onDeleteLine = (): void => {
  if (tree.selected) {
    doc.push('Delete line');
    tree.deleteLine(tree.selected);
  }
};

const relinkAndRegen = (): void => {
  relink();
  const built = geo.build();
  const tris = scene!.regen(built, geo.islands, leafMats.value, geo.lastTrim);
  polys.value = 'Polys ' + tris.toLocaleString() + (geo.lastTrim ? '  ·  leaves trimmed to the limit' : '');
  tree.dirty = false;
};
</script>
<template>
  <div id="app" :class="{ noside: !editor.sideVisible }">
    <div id="menu">
      <span id="brand">Enode Tree <b>v7.3</b></span>
      <app-menu-bar :defs="menus" @item="(fn) => fn()" />
      <span class="sp" style="flex:1"></span>
    </div>
    <div id="ed">
      <span class="tag" id="edtag">{{ editor.mode === 'leaf' ? 'LEAF' : 'FRONT' }}</span>
      <canvas id="c2" ref="c2"></canvas>
    </div>
    <div id="sd">
      <span class="tag">SIDE · right = toward camera</span>
      <canvas id="c3" ref="c3"></canvas>
    </div>
    <div id="vw">
      <span class="tag">3D</span>
      <div id="gl" ref="glEl"></div>
    </div>
    <settings-panel :tris="polys" :touch="doc.touch" @shape="onShapeSel" @radius="onRadiusSel" @delete-line="onDeleteLine" @open-leaf-editor="setMode('leaf')" />
    <leaf-texture-panel :touch="onLeafSliderTouch" @add-png="() => fileLeaf?.click()" @remove="onRemoveLeafTexture" @select="onSelectLeafTexture" @back="setMode('tree')" />
    <status-bar :hint="hint" :polys="polys" />
  </div>
  <export-dialog :open="exportOpen" :info="exportInfo" :busy="exportBusy" @close="exportOpen = false" @export="runExport" />
  <help-dialog :open="helpOpen" @close="helpOpen = false" />
  <input type="file" id="fproj" accept=".json,application/json" ref="fileProj" hidden>
  <input type="file" id="fi" accept="image/*" ref="fileTex" hidden>
  <input type="file" id="fli" accept="image/png,image/webp,image/*" multiple ref="fileLeaf" hidden>
</template>
