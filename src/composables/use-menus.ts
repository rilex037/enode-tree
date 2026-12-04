import { ref, onMounted, onBeforeUnmount } from 'vue';

export interface MenuItem {
  label: string | (() => string);
  action: () => void;
  key?: string;
  enabled?: number | (() => boolean) | boolean;
  checked?: () => boolean;
}

export type MenuDef = [string, Array<MenuItem | 0>];

/** Menu bar behavior: click to open, hover to switch, outside click closes, ✓ checkmarks. */
export const useMenus = () => {
  const openMenu = ref<string | null>(null);

  const close = (): void => { openMenu.value = null; };
  const toggle = (name: string): void => {
    openMenu.value = openMenu.value === name ? null : name;
  };
  const hover = (name: string): void => {
    if (openMenu.value && openMenu.value !== name) openMenu.value = name;
  };
  const isOn = (name: string): boolean => openMenu.value === name;
  const enabled = (it: MenuItem): boolean => {
    if (it.enabled === undefined || it.enabled === 1) return true;
    if (typeof it.enabled === 'function') return it.enabled();
    return !!it.enabled;
  };
  const labelOf = (it: MenuItem): string => (typeof it.label === 'function' ? it.label() : it.label);

  const onPointerDown = (e: PointerEvent): void => {
    if (!(e.target as HTMLElement).closest('.mi')) close();
  };

  onMounted(() => document.addEventListener('pointerdown', onPointerDown, true));
  onBeforeUnmount(() => document.removeEventListener('pointerdown', onPointerDown, true));

  return { openMenu, close, toggle, hover, isOn, enabled, labelOf };
};
