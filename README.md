# Enode Tree

Browser tree modeller: draw a tree as a node graph (front + side view), see it live in 3D, export a textured GLB.

- Draw branches as lines of dots (x y z r). Branches bind to their parent and thicken it at the joint.
- Branchlet cards (leaves, needles) are placed along thin branches. Each card can be folded and pinched.
- Procedural bark/branch blending, cut ends, fruit shapes.
- Export to GLB with a baked wood texture and a packed leaf atlas. The origin is the editor origin, on the ground; the pivot is never derived from the geometry, so draw the trunk at the origin.
- The whole graph is plain text (Nodes → Text), so trees can be copied, diffed and pasted.

## Run

```bash
npm install
npm run dev        # http://localhost:5173
npm test
npm run build      # dist/
```

Deploys as a static site. Every URL the build emits (JS, CSS, textures) starts with Vite's `base`, set in `vite.config.ts`:

- `VITE_BASE=https://my-app.vercel.app/` forces it.
- On a Vercel **production** build it is `https://<production domain>/` automatically, so the app keeps loading when another site proxies or embeds it. `vercel.json` adds `Access-Control-Allow-Origin: *` so cross-origin scripts and textures are allowed.
- Everywhere else (dev, previews, other hosts) it is `/`.

## Controls

| | |
|---|---|
| Click a dot, then empty space | extend the line / start a branch |
| Click on bark | start a branch bound to the closest line |
| Ctrl+click a line | insert a dot |
| Shift+click empty space | fork from a tip |
| Drag the blue square, or the slider at the left of the front view | dot radius |
| **R + wheel** | radius of the selected dot |
| Wheel · middle-drag · Space-drag | zoom / pan |
| Del | delete dot or line |
| Ctrl+Z / Ctrl+Y | undo / redo |
| Ctrl+S / Ctrl+O / Ctrl+E | save / open project / export GLB |

## Node text

```
@id [<parent@dot] [k=0.6] [tube|plane|fruit]
  x y z r          one dot per row, y up, z toward the camera
```

The default tree is `DEFAULT_TREE` in `src/services/sample-tree-service.ts`, in this format.

## Textures

Default textures are part of the build, in `src/assets/textures/`, listed in `src/assets/textures/manifest.json` (no separate request at runtime, they load from the same place as the JS):

```json
{
  "wood": {
    "b": { "color": "bark.png",   "normal": "bark_n.png" },
    "r": { "color": "branch.png", "normal": "branch_n.png" },
    "c": { "color": "cut.png" },
    "f": { "color": "fruit.png" }
  },
  "leaves": [ { "name": "Leaf A", "file": "leaf_a.png" } ]
}
```

- `b` bark, `r` branch, `c` cut end, `f` fruit. `normal` is optional and only used for `b` and `r`. The shipped maps are DirectX / Vulkan (green down); tick or untick *Normal maps are DirectX* in the Wood panel for your own maps.
- Replace a PNG or edit the manifest to change the defaults (rebuild). If a file is missing, the procedural texture is used.
- Textures tile in the flow-aligned triplanar frame of each branch; *Texture tile (m)* sets how many meters one tile covers.
- Menu → Textures loads your own bark, branch, cut, fruit textures and normal maps. They are stored inside the project file.
- `tools/make-textures.py` regenerates the shipped defaults (needs numpy and Pillow).
- Normal maps show in the viewport (*Normal map strength*, *Normal map tile ×* relative to the albedo; far-away mips are boosted so the detail does not wash out) and are baked into the GLB: the exporter renders a second atlas pass and writes a tangent-space `normalTexture` for the wood. The export dialog picks the green channel: DirectX / Vulkan (default) or OpenGL (what the glTF spec itself specifies). Fruit and leaves have no normal map.

All image loading goes through `src/services/texture-loader.ts`.

## Export

File → Export GLB. Wood is baked to one texture (UV islands, density follows branch radius) plus a normal map when bark/branch normal maps are loaded; leaves are packed into one atlas.

## Project layout

```
src/services/geometry-service.ts   graph → meshes (tubes, ribbons, branchlet cards)
src/services/scene-service.ts      three.js scene, wood shader, dimension readout
src/services/wood-shader.ts        shared albedo chunk (live + baker) and the normal-map chunk
src/services/bake-service.ts       UV islands, wood bake, leaf atlas, GLB export
src/services/texture-loader.ts     manifest + image loading
src/stores/                        pinia stores (tree, settings, textures, undo, editor)
src/assets/textures/               default textures + manifest
```

See [ROADMAP.md](ROADMAP.md).
