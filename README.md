# Enode Tree

Browser tree modeller: draw a tree as a node graph (front + side view), see it live in 3D, export a textured GLB.

- Draw branches as lines of dots (x y z r). Branches bind to their parent and thicken it at the joint.
- Branchlet cards (leaves, needles) are placed along thin branches. Each card can be folded and pinched.
- Procedural bark/branch blending, cut ends, fruit shapes.
- Export to GLB with a baked wood texture and a packed leaf atlas. The origin is the center of the footprint at the lowest point.
- The whole graph is plain text (Nodes → Text), so trees can be copied, diffed and pasted.

## Run

```bash
npm install
npm run dev        # http://localhost:5173
npm test
npm run build      # dist/
```

Deploys as a static site (Vercel, Netlify, GitHub Pages). Everything in `public/` ends up at the site root.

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

Default textures are files in `public/textures/`, listed in `public/textures/manifest.json`:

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

- `b` bark, `r` branch, `c` cut end, `f` fruit. `normal` is optional and only used for `b` and `r` (OpenGL, +Y up).
- Replace a PNG or edit the manifest to change the defaults. If a file is missing, the procedural texture is used.
- Textures tile in the flow-aligned triplanar frame of each branch; *Texture tile (m)* sets how many meters one tile covers.
- Menu → Textures loads your own bark, branch, cut, fruit textures and normal maps. They are stored inside the project file.
- `tools/make-textures.py` regenerates the shipped defaults (needs numpy and Pillow).
- Normal maps show in the viewport (strength slider: *Normal map strength*). They are not baked into the GLB yet, see the roadmap.

All image loading goes through `src/services/texture-loader.ts`.

## Export

File → Export GLB. Wood is baked to one texture (UV islands, density follows branch radius); leaves are packed into one atlas.

## Project layout

```
src/services/geometry-service.ts   graph → meshes (tubes, ribbons, branchlet cards)
src/services/scene-service.ts      three.js scene, wood shader, dimension readout
src/services/wood-shader.ts        shared albedo chunk (live + baker) and the normal-map chunk
src/services/bake-service.ts       UV islands, wood bake, leaf atlas, GLB export
src/services/texture-loader.ts     manifest + image loading
src/stores/                        pinia stores (tree, settings, textures, undo, editor)
public/textures/                   default textures + manifest
```

See [ROADMAP.md](ROADMAP.md).
