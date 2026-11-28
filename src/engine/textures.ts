import * as THREE from 'three';
import type { TexKey } from '@/types/tree';

/**
 * Procedural canvas textures, ported from the POC. Every generator returns a
 * 256x256 canvas that is then wrapped in a THREE.Texture by mkTex.
 */

/** Bark / branch: vertical streaks over a base colour + speckle noise. */
export const proc = (base: string, dark: string, n: number, wd: number, seed: number): HTMLCanvasElement => {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = base;
  g.fillRect(0, 0, 256, 256);
  let s = seed;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < n; i++) {
    const x = r() * 256,
      w = wd * (0.4 + r() * 1.4),
      a = 0.12 + r() * 0.35,
      ph = r() * 6.28,
      k = 1 + ((r() * 3) | 0);
    g.strokeStyle = dark.replace('A', String(a));
    g.lineWidth = w;
    for (const o of [-256, 0, 256]) {
      g.beginPath();
      for (let y = 0; y <= 256; y += 8) {
        const px = x + o + Math.sin((y / 256) * 6.283 * k + ph) * 4;
        if (y) g.lineTo(px, y);
        else g.moveTo(px, y);
      }
      g.stroke();
    }
  }
  for (let i = 0; i < 2500; i++) {
    g.fillStyle = `rgba(${r() > 0.5 ? '255,230,200' : '0,0,0'},${r() * 0.07})`;
    g.fillRect(r() * 256, r() * 256, 1 + r() * 2, 3 + r() * 10);
  }
  return c;
};

/** Cut wood: concentric growth rings around the centre, some radial cracks, dark bark rim. */
export const cutProc = (): HTMLCanvasElement => {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  let s = 7;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  g.fillStyle = '#d9c196';
  g.fillRect(0, 0, 256, 256);
  for (let rad = 5; rad < 124; ) {
    g.strokeStyle = `rgba(122,86,48,${0.22 + r() * 0.3})`;
    g.lineWidth = 1 + r() * 2.6;
    g.beginPath();
    g.arc(128, 128, rad, 0, 6.2832);
    g.stroke();
    rad += 4 + r() * 7;
  }
  for (let i = 0; i < 5; i++) {
    const a = r() * 6.2832,
      l = 50 + r() * 60;
    g.strokeStyle = 'rgba(70,45,25,.55)';
    g.lineWidth = 1.2;
    g.beginPath();
    g.moveTo(128 + Math.cos(a) * 8, 128 + Math.sin(a) * 8);
    g.lineTo(128 + Math.cos(a + 0.09) * l, 128 + Math.sin(a + 0.09) * l);
    g.stroke();
  }
  for (let i = 0; i < 900; i++) {
    g.fillStyle = `rgba(${r() > 0.5 ? '255,240,210' : '60,40,20'},${r() * 0.12})`;
    g.fillRect(r() * 256, r() * 256, 1 + r() * 2, 1 + r() * 2);
  }
  g.strokeStyle = '#4a3a2c';
  g.lineWidth = 16;
  g.beginPath();
  g.arc(128, 128, 122, 0, 6.2832);
  g.stroke();
  return c;
};

/** Default leaf sprites (transparent PNG style) used until you load your own. */
export const leafProc = (top: string, bot: string, w: number): HTMLCanvasElement => {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!,
    gr = g.createLinearGradient(0, 20, 0, 230);
  gr.addColorStop(0, top);
  gr.addColorStop(1, bot);
  g.fillStyle = gr;
  g.beginPath();
  g.moveTo(128, 14);
  g.bezierCurveTo(128 + w, 70, 128 + w * 0.9, 170, 128, 226);
  g.bezierCurveTo(128 - w * 0.9, 170, 128 - w, 70, 128, 14);
  g.fill();
  g.strokeStyle = '#5a6b2a';
  g.lineWidth = 5;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(128, 222);
  g.lineTo(128, 248);
  g.stroke();
  g.strokeStyle = 'rgba(40,70,20,.45)';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(128, 18);
  g.lineTo(128, 224);
  g.stroke();
  g.lineWidth = 1.1;
  for (let y = 42; y < 205; y += 21) {
    const len = w * 0.8 * (1 - Math.abs(y - 120) / 150);
    for (const s of [1, -1]) {
      g.beginPath();
      g.moveTo(128, y);
      g.quadraticCurveTo(128 + s * len * 0.5, y - 10, 128 + s * len, y - 22);
      g.stroke();
    }
  }
  return c;
};

/** Fruit skin: warm gradient (image top = stem end), streaks and lenticels, tileable around. */
export const fruitProc = (): HTMLCanvasElement => {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!,
    gr = g.createLinearGradient(0, 0, 0, 256);
  ;[
    [0, '#5a4a22'],
    [0.07, '#c9b04a'],
    [0.2, '#c63a2c'],
    [0.55, '#b02a24'],
    [0.85, '#c8402e'],
    [0.96, '#d9a44c'],
    [1, '#6b4a22'],
  ].forEach(([o, k]) => gr.addColorStop(o as number, k as string));
  g.fillStyle = gr;
  g.fillRect(0, 0, 256, 256);
  let s = 21;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 70; i++) {
    const x = r() * 256,
      w = 2 + r() * 7,
      y0 = r() * 120,
      y1 = y0 + 60 + r() * 120;
    g.strokeStyle = `rgba(${r() > 0.5 ? '255,210,120' : '70,10,10'},${0.05 + r() * 0.12})`;
    g.lineWidth = w;
    for (const o of [-256, 0, 256]) {
      g.beginPath();
      g.moveTo(x + o, y0);
      g.lineTo(x + o + (r() - 0.5) * 10, y1);
      g.stroke();
    }
  }
  for (let i = 0; i < 260; i++) {
    g.fillStyle = `rgba(255,235,190,${0.25 + r() * 0.4})`;
    g.beginPath();
    g.arc(r() * 256, 30 + r() * 190, 0.6 + r() * 1.1, 0, 6.3);
    g.fill();
  }
  return c;
};

/** Registry of live textures by uuid, so undo snapshots can restore them (POC TXR). */
export const TXR: Record<string, THREE.Texture> = {};

export const mkTex = (src: TexSource, leaf = false): THREE.Texture => {
  const t = new THREE.Texture(src);
  t.wrapS = t.wrapT = leaf ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  t.anisotropy = 8;
  if (leaf) t.encoding = THREE.sRGBEncoding;
  t.needsUpdate = true;
  TXR[t.uuid] = t;
  return t;
};

export type TexSource = HTMLImageElement | HTMLCanvasElement;

export const mkTK = (k: TexKey, src: TexSource): THREE.Texture => {
  const t = mkTex(src);
  if (k === 'f') t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
};

/** The four default wood textures. */
export const defaultTextures = (): Record<TexKey, THREE.Texture> => ({
  b: mkTex(proc('#4a3a2c', 'rgba(15,10,6,A)', 70, 5, 11)),
  r: mkTex(proc('#6b5a42', 'rgba(30,22,12,A)', 90, 2.4, 5)),
  c: mkTex(cutProc()),
  f: mkTK('f', fruitProc()),
});
