import { defineStore } from 'pinia';
import type { TreeSettings } from '@/types/tree';

export const defaultSettings = (): TreeSettings => ({
  bn: 0.7,
  nm: 1,
  ghost: 0,
  vary: 0.6,
  tex: 0.8,
  blend: 0.06,
  jb: 0.25,
  collar: 0.5,
  leaf: 0.16,
  dens: 14,
  cap: 0,
  capN: 10000,
  tilt: 35,
  roll: 180,
  leafR: 0.035,
  c1: '#dfe9cf',
  c2: '#ffffff',
  azMode: 'random',
  whorlN: 5,
  scFrom: 1,
  scTo: 1,
  pitchFrom: 0,
  pitchTo: 0,
  nSoft: 0.6,
  droopFrom: 0,
  droopTo: 0,
  hostMode: 'all',
  hostDMin: 0,
  hostDMax: 9,
  hostLine: 0,
  baseFlare: true,
});

export const useSettingsStore = defineStore('settingsStore', {
  state: (): TreeSettings => defaultSettings(),
});
