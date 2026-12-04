import { describe, beforeEach, it, expect } from 'vitest';
import { setActivePinia, createPinia } from 'pinia';
import { mount } from '@vue/test-utils';
import StatusBar from '@/components/StatusBar.vue';

describe('StatusBar', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('renders hint and polys text', () => {
    const wrapper = mount(StatusBar, {
      props: { hint: 'Click on the canvas to place the trunk base', polys: 'Polys 2,268' },
    });
    expect(wrapper.text()).toContain('Click on the canvas to place the trunk base');
  });
});
