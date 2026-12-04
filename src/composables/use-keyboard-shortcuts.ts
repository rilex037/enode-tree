import { useEditorStore } from '@/stores/editor';
import type { useAppDocument } from '@/composables/use-app-document';
import type { useEditorGestures } from '@/composables/use-editor-gestures';

export interface ShortcutActions {
  openProjectPicker: () => void;
  showExport: () => void;
  showHelp: () => void;
  saveProj: () => void;
  setMode: (m: 'tree' | 'leaf') => void;
  closeMenus: () => void;
  closeDialogs: () => void;
  menusOpen: () => boolean;
  dialogOpen: () => boolean;
}

/** Global keyboard shortcuts, faithful to the original: undo/redo, save/open/export, delete, escape/enter. */
export const useKeyboardShortcuts = (doc: ReturnType<typeof useAppDocument>, gestures: ReturnType<typeof useEditorGestures>, actions: ShortcutActions) => {
  const editor = useEditorStore();

  const onKeyDown = (e: KeyboardEvent): void => {
    const tg = (e.target as HTMLElement).tagName;
    const ctl = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    if ((tg === 'INPUT' || tg === 'SELECT') && !ctl) return;
    if (tg === 'TEXTAREA' && !(ctl && (k === 's' || k === 'o' || k === 'e'))) return;   /* the node text keeps its own keys */
    if (e.code === 'Space') { editor.spaceDown = true; return; }
    if (k === 'r' && !ctl && !e.altKey) { editor.rDown = true; return; }
    if (k === 'escape' && actions.menusOpen()) { actions.closeMenus(); return; }
    if (actions.dialogOpen()) {
      if (k === 'escape') actions.closeDialogs();
      return;
    }
    if (ctl && (k === 'z' || k === 'y')) {
      e.preventDefault();
      if (k === 'y' || e.shiftKey) doc.redoNow();
      else doc.undoNow();
      return;
    }
    if (ctl && k === 's') { e.preventDefault(); actions.saveProj(); return; }
    if (ctl && k === 'o') { e.preventDefault(); actions.openProjectPicker(); return; }
    if (ctl && k === 'e') { e.preventDefault(); actions.showExport(); return; }
    if (k === 'escape' && editor.mode === 'leaf') { actions.setMode('tree'); return; }
    if (editor.mode === 'leaf') return;
    if (k === 'escape' || k === 'enter') gestures.stop();
    else if (k === 'delete' || k === 'backspace') gestures.delSel();
  };

  const onKeyUp = (e: KeyboardEvent): void => {
    if (e.code === 'Space') editor.spaceDown = false;
    if (e.key.toLowerCase() === 'r') editor.rDown = false;
  };

  const bind = (): void => {
    addEventListener('keydown', onKeyDown);
    addEventListener('keyup', onKeyUp);
    addEventListener('blur', () => { editor.spaceDown = false; editor.rDown = false; });
  };

  return { bind };
};
