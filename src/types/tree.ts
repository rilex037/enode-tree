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
  /** normal map strength (0 = off) */
  nm: number;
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
  /** auto placement: azimuth of each branchlet around its host */
  azMode: AzimuthMode;
  /** whorl: branchlets per ring */
  whorlN: number;
  /** ramps over first to last branchlet of a host */
  scFrom: number;
  scTo: number;
  pitchFrom: number;
  pitchTo: number;
  /** 0 = raw card normals, 1 = fully softened crown normals */
  nSoft: number;
  droopFrom: number;
  droopTo: number;
  /** which lines may carry branchlets */
  hostMode: HostMode;
  hostDMin: number;
  hostDMax: number;
  hostLine: number;
  /** widening at the base of an unbound (trunk) line; on = original look */
  baseFlare: boolean;
}

export type AzimuthMode = 'random' | 'golden' | 'whorl';
export type HostMode = 'all' | 'tips' | 'depth' | 'line';

/** Wood texture slots: bark, branch, cut-end, fruit. */
/** bN / rN = optional normal maps for bark and branch (a flat 1-pixel normal = off). */
export type TexKey = 'b' | 'r' | 'c' | 'f' | 'bN' | 'rN';
export const TEX_KEYS: TexKey[] = ['b', 'r', 'c', 'f', 'bN', 'rN'];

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
  /** fold along the centre line, degrees: + edges toward the front (cupped inward), - outward (roof). 0 = flat 2-tri card */
  fold?: number;
  /** bend along the length, degrees: + tip toward the front, - toward the back. 0 = straight */
  pinch?: number;
}

/** a branchlet def = one card with one transparent PNG */
export type BranchletDef = LeafTextureDef;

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
  size: number;
  /** normal map green channel: true = DirectX / Vulkan (down), false = OpenGL / glTF (up) */
  normalDx: boolean;
  /** multiplier on the slope of the baked normal map (1 = as computed) */
  normalStrength: number;
}

/** Persisted project file. */
export interface ProjectFile {
  app: 'enode-tree';
  v: number;
  S: TreeSettings;
  L: TreeLine[];
  nid: number;
  tex: Partial<Record<TexKey, string>>;
  LT: Array<Pick<LeafTextureDef, 'name' | 'ax' | 'ay' | 'rot' | 'sc' | 'fold' | 'pinch'> & { url: string }>;
}

/** One undo history entry. */
export interface UndoEntry {
  s: string;
  label: string;
}
