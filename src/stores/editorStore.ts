import { defineStore } from 'pinia';
import { ref, computed } from 'vue';

export type EditorMode = 'tree' | 'leaf';

/**
 * Editor UI state: current mode (front tree editor vs leaf anchor editor),
 * view toggles and the status-bar hint.
 */
export const useEditorStore = defineStore('editorStore', () => {
  const mode = ref<EditorMode>('tree');
  const wire = ref(false);
  const gridVisible = ref(true);
  const space = ref(0); // space-drag pan modifier
  const exportOpen = ref(false);
  const helpOpen = ref(false);

  const isLeaf = computed(() => mode.value === 'leaf');

  const setMode = (m: EditorMode): void => {
    mode.value = m;
  };

  const toggleMode = (): void => {
    mode.value = mode.value === 'leaf' ? 'tree' : 'leaf';
  };

  return {
    mode,
    wire,
    gridVisible,
    space,
    exportOpen,
    helpOpen,
    isLeaf,
    setMode,
    toggleMode,
  };
});
