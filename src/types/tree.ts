/** A control dot of a line in the front (x/y) view; r = radius in metres. */
export interface TreePoint {
  x: number;
  y: number;
  r: number;
}

export type LineShape = 'auto' | 'tube' | 'plane' | 'fruit';

/**
 * One branch / trunk / fruit: a chain of dots bound to a parent line.
 * pt = dot index (may be fractional) the branch springs from; k = radius ratio to the parent.
 */
export interface TreeLine {
  id: number;
  parent: number; // 0 = root / no parent
  pt: number;
  k: number;
  shape: LineShape;
  pts: TreePoint[];
}

/** All sliders of the left panel (S in the POC). */
export interface TreeSettings {
  bn: number; // blend texture influence
  ghost: number; // auto front/back copies
  vary: number; // copy variation
  tex: number; // texture tile (m)
  blend: number; // bark->branch radius
  jb: number; // joint blend length (m)
  collar: number; // joint collar
  leaf: number; // leaf size (m)
  dens: number; // leaf density
  tilt: number; // random tilt deg
  roll: number; // random roll deg
  leafR: number; // leaf wood radius
  c1: string; // leaf tint low
  c2: string; // leaf tint high
}

export const DEFAULT_SETTINGS: TreeSettings = {
  bn: 0.7,
  ghost: 1,
  vary: 0.6,
  tex: 0.8,
  blend: 0.06,
  jb: 0.25,
  collar: 0.5,
  leaf: 0.16,
  dens: 10,
  tilt: 35,
  roll: 180,
  leafR: 0.035,
  c1: '#dfe9cf',
  c2: '#ffffff',
};

/** A leaf texture: image, THREE texture/material, anchor + placement knobs. */
export interface LeafTexture {
  uid: number;
  name: string;
  img: HTMLImageElement | HTMLCanvasElement;
  tex: THREE.Texture;
  mat: THREE.ShaderMaterial;
  url: string;
  /** anchor (stem base) in image UV: 0 = left/bottom, 1 = right/top */
  ax: number;
  ay: number;
  rot: number; // rotation deg
  sc: number; // size multiplier
}

/** Saved project file format. */
export interface ProjectFile {
  app: 'enode-tree';
  v: number;
  S: TreeSettings;
  L: TreeLine[];
  nid: number;
  tex: Partial<Record<'b' | 'r' | 'c' | 'f', string>>;
  LT: Array<Pick<LeafTexture, 'name' | 'url' | 'ax' | 'ay' | 'rot' | 'sc'>>;
}

/** Which wood slot a texture belongs to. */
export type TexKey = 'b' | 'r' | 'c' | 'f';

export const TEX_NAMES: Record<TexKey, string> = {
  b: 'bark',
  r: 'branch',
  c: 'cut-end',
  f: 'fruit',
};
