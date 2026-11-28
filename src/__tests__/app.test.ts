import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';
import { mount } from '@vue/test-utils';
import { setActivePinia, createPinia } from 'pinia';
import App from '@/App.vue';
import HelpDialog from '@/components/HelpDialog.vue';
import { useEditorStore } from '@/stores/editorStore';
import { useTreeStore } from '@/stores/treeStore';

// three.js WebGLRenderer cannot run in jsdom
vi.mock('@/engine/viewport', () => ({
  Viewport3d: vi.fn().mockImplementation(() => ({
    start: vi.fn(),
    size: vi.fn(),
    resetCam: vi.fn(),
    toggleGrid: vi.fn(),
    toggleWire: vi.fn(),
    regen: vi.fn(),
    dispose: vi.fn(),
    G: null,
    islands: [],
    ren: {},
  })),
}));

beforeAll(() => {
  setActivePinia(createPinia());
});

beforeEach(() => {
  // fresh document per test: mount(App) calls tree.sample(), so reset before
  const tree = useTreeStore();
  tree.lines = [];
  tree.nid = 1;
  tree.sel = 0;
  tree.selPt = -1;
  tree.H.length = 0;
  tree.Rd.length = 0;
});

describe('App', () => {
  it('mounts and renders the chrome', () => {
    const wrapper = mount(App, {
      global: {
        stubs: { teleport: true },
      },
      attachTo: document.body,
    });
    expect(wrapper.text()).toContain('Enode Tree');
    expect(wrapper.text()).toContain('v7.2');
    expect(wrapper.text()).toContain('Stats');
    expect(wrapper.text()).toContain('tris');
    expect(wrapper.find('canvas').exists()).toBe(true);
    wrapper.unmount();
  });

  it('status hint shows the trunk prompt on an empty document', () => {
    const wrapper = mount(App, { attachTo: document.body });
    expect(wrapper.text()).toContain('Click on the canvas to place the trunk base');
    wrapper.unmount();
  });
});

describe('HelpDialog', () => {
  it('lists all original shortcut rows', () => {
    const editor = useEditorStore();
    editor.helpOpen = true;
    const wrapper = mount(HelpDialog, { attachTo: document.body });
    const text = wrapper.text();
    for (const key of [
      'Click dot, then empty space',
      'Shift+click empty space',
      'Ctrl+click a line',
      'Del / Backspace',
      'Ctrl+Z',
      'Ctrl+S',
    ])
      expect(text).toContain(key);
    wrapper.unmount();
    editor.helpOpen = false;
  });
});
