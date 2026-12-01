<script setup lang="ts">
import { computed, ref } from 'vue';
import { useSettingsStore } from '@/stores/settings';
import { useTreeStore } from '@/stores/tree';
import { useEditorStore } from '@/stores/editor';
import type { LineShape, TreeSettings } from '@/types/tree';

const props = defineProps<{
  tris: string;
  /** touch('S.key', label): coalescing undo push, exactly the original's slider semantics */
  touch: (k: string, label: string) => void;
}>();
const emits = defineEmits<{
  (event: 'shape', shape: LineShape): void;
  (event: 'radius', r: number): void;
  (event: 'delete-line'): void;
  (event: 'open-leaf-editor'): void;
}>();

const settings = useSettingsStore();
const tree = useTreeStore();
const editor = useEditorStore();

/** the original's sl(): value label + range; oninput = touch('S.'+k) -> S[k]=v -> dirty=1 (full deterministic rebuild) */
interface SliderDef {
  key: 'leaf' | 'dens' | 'tilt' | 'roll' | 'nSoft' | 'leafR' | 'tex' | 'blend' | 'jb' | 'collar' | 'bn' | 'vary';
  label: string;
  min: number;
  max: number;
  step: number;
}

const leafSliders: SliderDef[] = [
  { key: 'leaf', label: 'Size (m)', min: 0.04, max: 0.4, step: 0.01 },
  { key: 'dens', label: 'Density', min: 0, max: 60, step: 1 },
  { key: 'tilt', label: 'Random tilt °', min: 0, max: 90, step: 1 },
  { key: 'roll', label: 'Random roll °', min: 0, max: 180, step: 5 },
  { key: 'nSoft', label: 'Normal softening', min: 0, max: 1, step: 0.05 },
  { key: 'leafR', label: 'Branchlet wood radius', min: 0.01, max: 0.08, step: 0.001 },
];
const woodSliders: SliderDef[] = [
  { key: 'tex', label: 'Texture tile (m)', min: 0.2, max: 3, step: 0.05 },
  { key: 'blend', label: 'Bark→branch radius', min: 0.02, max: 0.2, step: 0.005 },
  { key: 'jb', label: 'Joint blend length (m)', min: 0, max: 1, step: 0.05 },
  { key: 'collar', label: 'Joint collar', min: 0, max: 1, step: 0.05 },
  { key: 'bn', label: 'Blend texture influence', min: 0, max: 1.2, step: 0.05 },
];

const setSlider = (k: SliderDef['key'], label: string, e: Event): void => {
  const v = +((e.target as HTMLInputElement).value);
  props.touch('S.' + k, 'Change ' + label);
  (settings as unknown as Record<string, number>)[k] = v;
  tree.dirty = true;
};

const shapeSel = computed<LineShape>({
  get: () => (tree.current ? tree.current.shape : 'auto'),
  set: (v) => emits('shape', v),
});

const capc = ref(false);
const capn = ref(10000);

const selInfo = computed(() => {
  const l = tree.current;
  const r = l && tree.selectedPt >= 0 && l.pts[tree.selectedPt] ? l.pts[tree.selectedPt].r : null;
  return { has: !!l, radius: r };
});

const onCapChange = (e: Event): void => {
  props.touch('capc', 'Poly limit');
  settings.cap = (e.target as HTMLInputElement).checked ? 1 : 0;
  tree.dirty = true;
};
const onCapN = (e: Event): void => {
  props.touch('capn', 'Poly limit');
  const v = +((e.target as HTMLInputElement).value) || 10000;
  settings.capN = Math.max(200, v);
  tree.dirty = true;
};
const onGhost = (e: Event): void => {
  props.touch('gh', 'Toggle copies');
  settings.ghost = (e.target as HTMLInputElement).checked ? 1 : 0;
  tree.dirty = true;
};
type NumKey = 'whorlN' | 'countN' | 'countDot' | 'scFrom' | 'scTo' | 'pitchFrom' | 'pitchTo' | 'droopFrom' | 'droopTo' | 'hostDMin' | 'hostDMax' | 'hostLine';
const setNum = (key: NumKey, label: string, e: Event): void => {
  const v = +((e.target as HTMLInputElement).value);
  if (Number.isNaN(v)) return;
  props.touch('S.' + key, label);
  settings[key] = v;
  tree.dirty = true;
};
const setSel = (key: 'azMode' | 'hostMode', label: string, e: Event): void => {
  props.touch('S.' + key, label);
  (settings as unknown as Record<string, string>)[key] = (e.target as HTMLSelectElement).value;
  tree.dirty = true;
};
const useSelectedLine = (): void => {
  props.touch('S.hostLine', 'Host line');
  settings.hostLine = tree.selected;
  tree.dirty = true;
};
const S = settings as unknown as TreeSettings;
const onBaseFlare = (e: Event): void => {
  props.touch('S.baseFlare', 'Trunk base flare');
  settings.baseFlare = (e.target as HTMLInputElement).checked;
  tree.dirty = true;
};
const onTint = (which: 'c1' | 'c2', e: Event): void => {
  props.touch(which, 'Branchlet tint');
  (settings as unknown as Record<string, string>)[which] = (e.target as HTMLInputElement).value;
  tree.dirty = true;
};
</script>
<template>
  <div id="panel" :class="{ off: editor.mode === 'leaf' }">
    <div class="sec">
      <h4>Stats</h4>
      <div style="font-size:13px">{{ props.tris }}</div>
      <label class="row"><input v-model="capc" @change="onCapChange" type="checkbox" id="capc"> Cap at <input v-model.number="capn" @input="onCapN" type="number" id="capn" min="500" step="500"></label>
    </div>
    <div class="sec">
      <h4>Selected line</h4>
      <div class="r">Shape</div>
      <select id="ty" v-model="shapeSel" :disabled="!selInfo.has">
        <option>auto</option><option>tube</option><option>plane</option><option>fruit</option>
      </select>
      <div class="r">Dot radius<b id="rv">{{ selInfo.radius ? selInfo.radius.toFixed(3) : '–' }}</b></div>
      <input type="range" id="rr" min="0.004" max="0.4" step="0.002" :value="selInfo.radius ?? 0.05" @input="emits('radius', +($event.target as HTMLInputElement).value)">
      <button class="full" id="dl" @click="emits('delete-line')">Delete line</button>
    </div>
    <div class="sec">
      <h4>Branchlets</h4>
      <button class="full" id="le2" style="margin-top:0" @click="emits('open-leaf-editor')">Open branchlet editor</button>
      <div v-for="s in leafSliders" :key="s.key" class="sl">
        <div class="r">{{ s.label }}<b>{{ settings[s.key] }}</b></div>
        <input type="range" :min="s.min" :max="s.max" :step="s.step" :value="settings[s.key]" @input="setSlider(s.key, s.label, $event)">
      </div>
      <div class="row">Tint <input type="color" id="t1" :value="settings.c1" @input="onTint('c1', $event)"><input type="color" id="t2" :value="settings.c2" @input="onTint('c2', $event)"></div>
    </div>
    <div class="sec">
      <h4>Branchlet placement</h4>
      <div class="r">Azimuth</div>
      <select :value="S.azMode" @change="setSel('azMode', 'Azimuth mode', $event)">
        <option value="random">random</option><option value="golden">golden angle</option><option value="whorl">whorl</option>
      </select>
      <label v-if="S.azMode === 'whorl'" class="row">Per ring <input type="number" min="1" max="24" step="1" :value="S.whorlN" @input="setNum('whorlN', 'Whorl count', $event)"></label>
      <div class="r">Count at a dot</div>
      <label class="row">N <input type="number" min="0" max="200" step="1" :value="S.countN" @input="setNum('countN', 'Count at dot', $event)"> dot <input type="number" min="-1" step="1" :value="S.countDot" title="-1 = last (top) dot" @input="setNum('countDot', 'Count dot', $event)"></label>
      <div class="note" style="margin-top:0">dot −1 = top. Counted on every host line below.</div>
      <div class="r">Ramp first → last</div>
      <label class="row">Scale × <input type="number" min="0.1" max="4" step="0.1" :value="S.scFrom" @input="setNum('scFrom', 'Ramp scale', $event)"> → <input type="number" min="0.1" max="4" step="0.1" :value="S.scTo" @input="setNum('scTo', 'Ramp scale', $event)"></label>
      <label class="row">Pitch ° <input type="number" min="-90" max="90" step="5" :value="S.pitchFrom" @input="setNum('pitchFrom', 'Ramp pitch', $event)"> → <input type="number" min="-90" max="90" step="5" :value="S.pitchTo" @input="setNum('pitchTo', 'Ramp pitch', $event)"></label>
      <label class="row">Droop ° (tilt) <input type="number" min="0" max="150" step="5" :value="S.droopFrom" @input="setNum('droopFrom', 'Ramp droop', $event)"> → <input type="number" min="0" max="150" step="5" :value="S.droopTo" @input="setNum('droopTo', 'Ramp droop', $event)"></label>
      <div class="note" style="margin-top:0">Pitch turns the branchlet from sideways (0) toward the host's tip direction (90). Droop bends it toward the ground.</div>
      <div class="r">Host</div>
      <select :value="S.hostMode" @change="setSel('hostMode', 'Host filter', $event)">
        <option value="all">all lines</option><option value="tips">tips only</option><option value="depth">depth range</option><option value="line">specific line</option>
      </select>
      <label v-if="S.hostMode === 'depth'" class="row">Depth <input type="number" min="0" max="20" step="1" :value="S.hostDMin" @input="setNum('hostDMin', 'Host depth', $event)"> – <input type="number" min="0" max="20" step="1" :value="S.hostDMax" @input="setNum('hostDMax', 'Host depth', $event)"></label>
      <div v-if="S.hostMode === 'depth'" class="note" style="margin-top:0">trunk = 0, its branches = 1, …</div>
      <label v-if="S.hostMode === 'line'" class="row">Line id <input type="number" min="0" step="1" :value="S.hostLine" @input="setNum('hostLine', 'Host line', $event)"></label>
      <button v-if="S.hostMode === 'line'" class="full" :disabled="!selInfo.has" @click="useSelectedLine">Use selected line</button>
    </div>
    <div class="sec">
      <h4>Wood</h4>
      <label class="row" style="margin-top:0"><input type="checkbox" :checked="S.baseFlare" @change="onBaseFlare"> Trunk base flare</label>
      <div v-for="s in woodSliders" :key="s.key" class="sl">
        <div class="r">{{ s.label }}<b>{{ settings[s.key] }}</b></div>
        <input type="range" :min="s.min" :max="s.max" :step="s.step" :value="settings[s.key]" @input="setSlider(s.key, s.label, $event)">
      </div>
    </div>
    <div class="sec">
      <h4>Canopy</h4>
      <label class="row"><input type="checkbox" id="gh" :checked="!!settings.ghost" @change="onGhost"> Auto front/back copies</label>
      <div class="sl">
        <div class="r">Copy variation<b>{{ settings.vary }}</b></div>
        <input type="range" min="0" max="1" step="0.05" :value="settings.vary" @input="setSlider('vary', 'Copy variation', $event)">
      </div>
    </div>
  </div>
</template>
