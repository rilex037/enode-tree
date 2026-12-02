import type { TexKey } from '@/types/tree';

/** public/textures/manifest.json: which files are the default wood / leaf textures. */
export interface TextureManifest {
  wood?: Partial<Record<'b' | 'r' | 'c' | 'f', { color: string; normal?: string }>>;
  leaves?: Array<{ name: string; file: string }>;
}

export interface LoadedAssets {
  wood: Partial<Record<TexKey, HTMLImageElement>>;
  leaves: Array<{ name: string; img: HTMLImageElement }>;
}

const NORMAL_SLOT: Partial<Record<TexKey, TexKey>> = { b: 'bN', r: 'rN' };

export const loadImage = (url: string): Promise<HTMLImageElement> =>
  new Promise((ok, no) => {
    const im = new Image();
    im.onload = () => ok(im);
    im.onerror = () => no(new Error('image failed to load: ' + url.slice(0, 80)));
    im.src = url;
  });

/** a picked file -> decoded image + its data URL (the project file keeps the URL) */
export const readImageFile = (f: File): Promise<{ img: HTMLImageElement; src: string }> =>
  new Promise((ok, no) => {
    const fr = new FileReader();
    fr.onerror = () => no(new Error('could not read ' + f.name));
    fr.onload = () => {
      const src = fr.result as string;
      loadImage(src).then((img) => ok({ img, src }), no);
    };
    fr.readAsDataURL(f);
  });

/** Loads the default textures listed in `<base>manifest.json`. Anything missing or broken is skipped
 *  (the procedural default stays); null when there is no manifest at all. */
export const loadDefaultAssets = async (base: string): Promise<LoadedAssets | null> => {
  let m: TextureManifest;
  try {
    const res = await fetch(base + 'manifest.json');
    if (!res.ok) return null;
    m = (await res.json()) as TextureManifest;
  } catch {
    return null;
  }
  const out: LoadedAssets = { wood: {}, leaves: [] };
  const soft = async (file: string): Promise<HTMLImageElement | null> => {
    try { return await loadImage(base + file); } catch { return null; }
  };
  await Promise.all([
    ...Object.entries(m.wood || {}).map(async ([k, v]) => {
      const c = await soft(v.color);
      if (c) out.wood[k as TexKey] = c;
      const nk = NORMAL_SLOT[k as TexKey];
      if (nk && v.normal) {
        const n = await soft(v.normal);
        if (n) out.wood[nk] = n;
      }
    }),
    ...(m.leaves || []).map(async (l, i) => {
      const img = await soft(l.file);
      if (img) out.leaves[i] = { name: l.name, img };
    }),
  ]);
  out.leaves = out.leaves.filter(Boolean);   /* keep manifest order, drop the ones that failed */
  return out;
};
