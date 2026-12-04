<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useEditorStore } from '@/stores/editor';
import { useTreeStore } from '@/stores/tree';
import { parseNodes, serializeNodes } from '@/services/node-text-service';
import DotRadius from '@/components/DotRadius.vue';
import type { useAppDocument } from '@/composables/use-app-document';

const props = defineProps<{ doc: ReturnType<typeof useAppDocument> }>();
const emit = defineEmits<{ (e: 'back'): void }>();

const editor = useEditorStore();
const tree = useTreeStore();
const c2 = ref<HTMLCanvasElement | null>(null);
const c3 = ref<HTMLCanvasElement | null>(null);
const ta = ref<HTMLTextAreaElement | null>(null);
defineExpose({ c2, c3 });

/* ---- text view: the graph as plain text, live both ways ---- */
const text = ref('');
const err = ref<{ line: number; msg: string } | null>(null);
const focused = ref(false);
const note = ref('');
const canon = computed(() => serializeNodes(tree.lines));
const dots = computed(() => tree.lines.reduce((n, l) => n + l.pts.length, 0));

/* the text follows the graph (undo, redo, drawing…) except while you are typing in it */
watch([canon, () => editor.graphMode], () => {
  if (editor.graphMode === 'text' && !focused.value && !err.value) text.value = canon.value;
}, { immediate: true });

const apply = (): void => {
  const r = parseNodes(text.value);
  if ('error' in r) { err.value = r.error; return; }
  err.value = null;
  if (serializeNodes(r.lines) === canon.value) return;      // only comments / spacing changed: nothing to do
  props.doc.touch('nodetext', 'Edit node text');
  tree.applyLines(r.lines, r.nextId);
};
const onFocus = (): void => { focused.value = true; };
const onBlur = (): void => { focused.value = false; if (!err.value) text.value = canon.value; };

const flash = (m: string): void => { note.value = m; setTimeout(() => { if (note.value === m) note.value = ''; }, 1400); };
const copy = async (): Promise<void> => {
  try { await navigator.clipboard.writeText(text.value); flash('copied'); }
  catch { ta.value?.select(); document.execCommand('copy'); flash('copied'); }
};
const paste = async (): Promise<void> => {
  try {
    text.value = await navigator.clipboard.readText();
    apply();
    if (!err.value) text.value = canon.value;
  } catch { flash('clipboard blocked: click the text and press Ctrl+V'); ta.value?.focus(); }
};

const status = computed(() => err.value
  ? `✗ ${err.value.line ? 'line ' + err.value.line + ': ' : ''}${err.value.msg}`
  : note.value || `${tree.lines.length} lines · ${dots.value} dots`);

const setGraph = (m: 'graph' | 'text'): void => { err.value = null; editor.graphMode = m; };
const setSplit = (s: 'row' | 'col'): void => editor.setSplit(s);
const toggleSide = (): void => { editor.sideVisible = !editor.sideVisible; };
</script>
<template>
  <section id="np" :class="{ leaf: editor.mode === 'leaf', text: editor.graphMode === 'text', col: editor.split === 'col', noside: !editor.sideVisible }">
    <header class="nph">
      <template v-if="editor.mode === 'leaf'">
        <b>Branchlet editor</b><span class="sp"></span>
        <button @click="emit('back')">← Back to nodes</button>
      </template>
      <template v-else>
        <b>Nodes</b>
        <div class="seg">
          <button :class="{ on: editor.graphMode === 'graph' }" @click="setGraph('graph')">Graph</button>
          <button :class="{ on: editor.graphMode === 'text' }" @click="setGraph('text')">Text</button>
        </div>
        <template v-if="editor.graphMode === 'graph'">
          <div class="seg">
            <button :class="{ on: editor.split === 'row' }" title="Front and side next to each other" @click="setSplit('row')">▥</button>
            <button :class="{ on: editor.split === 'col' }" title="Front above side" @click="setSplit('col')">▤</button>
          </div>
          <button :class="{ tog: true, on: editor.sideVisible }" title="Show / hide the side (depth) view" @click="toggleSide">Side</button>
        </template>
        <template v-else>
          <button @click="copy">Copy</button>
          <button @click="paste">Paste</button>
        </template>
        <span class="sp"></span>
        <span v-if="editor.graphMode === 'text'" class="npinfo" :class="{ err: !!err }">{{ status }}</span>
      </template>
    </header>
    <div class="npb">
      <div id="ed">
        <span class="tag" id="edtag">{{ editor.mode === 'leaf' ? 'BRANCHLET' : 'FRONT' }}</span>
        <canvas id="c2" ref="c2"></canvas>
        <dot-radius v-if="editor.mode === 'tree'" :touch="doc.touch" />
      </div>
      <div id="sd">
        <span class="tag">SIDE · right = toward camera</span>
        <canvas id="c3" ref="c3"></canvas>
      </div>
      <textarea ref="ta" v-model="text" class="npt" spellcheck="false" autocomplete="off" wrap="off"
        @input="apply" @focus="onFocus" @blur="onBlur" @keydown.esc="($event.target as HTMLTextAreaElement).blur()"></textarea>
    </div>
  </section>
</template>
