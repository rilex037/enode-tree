/** A single editable dot of a tree line. r = radius in metres. */
export interface TreePoint {
  x: number;
  y: number;
  z?: number;
  r: number;
}

/** Line shape: auto-detected (tube/fruit), forced tube, flat ribbon, or fruit lathe. */
export type LineShape = 'auto' | 'tube' | 'plane' | 'fruit';

/** One branch / trunk / fruit: a polyline of dots, possibly bound to a parent line. */
export interface TreeLine {
  id: number;
  parent: number;
  /** attachment point along the parent (index + fraction) */
  pt: number;
  /** radius ratio this line keeps vs its parent's local radius */
  k: number;
  shape: LineShape;
  pts: TreePoint[];
}

export interface TreeSettings {
  /** blend texture influence */
  bn: number;
  ghost: number | boolean;
  vary: number;
  tex: number;
  blend: number;
  jb: number;
  collar: number;
  leaf: number;
  dens: number;
  cap: number | boolean;
  capN: number;
  tilt: number;
  roll: number;
  leafR: number;
  c1: string;
  c2: string;
}

/** Wood texture slots: bark, branch, cut-end, fruit. */
export type TexKey = 'b' | 'r' | 'c' | 'f';

/** A leaf sprite: image + anchor + per-texture transform. */
export interface LeafTextureDef {
  uid: number;
  name: string;
  img: HTMLImageElement | HTMLCanvasElement;
  /** stem base position in image UV (0..1, y up) */
  ax: number;
  ay: number;
  rot: number;
  sc: number;
}

export type EditorMode = 'tree' | 'leaf';

/** 2D view transform (front / side / leaf share this shape). */
export interface ViewTransform {
  s: number;
  ox: number;
  oy: number;
  init: number | boolean;
}

/** Hit test result on a line. */
export interface LineHit {
  l: TreeLine;
  d: number;
  t: number;
  x: number;
  y: number;
  r: number;
}

/** Sampled point along a line, in a view's coordinates. */
export interface LineSample {
  x: number;
  y: number;
  r: number;
  t: number;
}

/** Export options from the dialog. */
export interface ExportOptions {
  bake: boolean;
  size: number;
  atlas: boolean;
}

/** Persisted project file. */
export interface ProjectFile {
  app: 'enode-tree';
  v: number;
  S: TreeSettings;
  L: TreeLine[];
  nid: number;
  tex: Partial<Record<TexKey, string>>;
  LT: Array<Pick<LeafTextureDef, 'name' | 'ax' | 'ay' | 'rot' | 'sc'> & { url: string }>;
}

/** One undo history entry. */
export interface UndoEntry {
  s: string;
  label: string;
}
