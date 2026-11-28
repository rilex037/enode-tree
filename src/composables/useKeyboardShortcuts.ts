import { onMounted, onBeforeUnmount } from 'vue';
import { useTreeStore } from '@/stores/treeStore';
import { useEditorStore } from '@/stores/editorStore';
import { useProjectFile } from '@/composables/useProjectFile';

/**
 * Global keyboard shortcuts (POC keydown/keyup listeners). Menu state is read
 * through injected callbacks so this composable stays decoupled from the menu bar.
 */
export const useKeyboardShortcuts = (opts: {
  closeMenus: () => boolean; // returns true if a menu was open
  anyDialogOpen: () => boolean;
  closeDialogs: () => void;
}) => {
  const tree = useTreeStore();
  const editor = useEditorStore();
  const project = useProjectFile();

  const onKeyDown = (e: KeyboardEvent): void => {
    const tg = (e.target as HTMLElement).tagName;
    const ctl = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    if ((tg === 'INPUT' || tg === 'SELECT') && !ctl) return;
    if (e.code === 'Space') {
      editor.space = 1;
      return;
    }
    if (k === 'escape' && opts.closeMenus()) return;
    if (opts.anyDialogOpen()) {
      if (k === 'escape') opts.closeDialogs();
      return;
    }
    if (ctl && (k === 'z' || k === 'y')) {
      e.preventDefault();
      if (k === 'y' || e.shiftKey) tree.redo();
      else tree.undo();
      return;
    }
    if (ctl && k === 's') {
      e.preventDefault();
      project.saveProj();
      return;
    }
    if (ctl && k === 'o') {
      e.preventDefault();
      project.openProj();
      return;
    }
    if (ctl && k === 'e') {
      e.preventDefault();
      editor.exportOpen = true;
      return;
    }
    if (k === 'escape' && editor.mode === 'leaf') {
      editor.setMode('tree');
      return;
    }
    if (editor.mode === 'leaf') return;
    if (k === 'escape' || k === 'enter') tree.stopDrawing();
    else if (k === 'delete' || k === 'backspace') tree.deleteSelection();
  };

  const onKeyUp = (e: KeyboardEvent): void => {
    if (e.code === 'Space') editor.space = 0;
  };

  onMounted(() => {
    addEventListener('keydown', onKeyDown);
    addEventListener('keyup', onKeyUp);
  });
  onBeforeUnmount(() => {
    removeEventListener('keydown', onKeyDown);
    removeEventListener('keyup', onKeyUp);
  });
};
