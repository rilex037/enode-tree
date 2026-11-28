# Enode Tree v7.2 — Vue 3 + Vite port

A 1:1 port of the `Enode_Tree_v7_2.html` single-file POC into a proper Vue 3 project.
Every feature of the POC is preserved — same geometry, same shaders, same textures,
same interactions, same export pipeline — but split into maintainable modules.

## Stack

- Vue 3 (Composition API, `<script setup lang="ts">`)
- Pinia (state), Vite (build), Tailwind CSS (styling)
- TypeScript strict mode
- three.js **0.128.0** (pinned to match the r128 build bundled in the POC)
- Vitest + Vue Test Utils for unit tests

## Run it

```bash
npm install
npm run dev        # dev server
npm run build      # type-check + production build to dist/
npm run preview    # serve the production build
npm test           # unit tests
npm run typecheck  # vue-tsc only
```

## Architecture

```
src/
  types/tree.ts             document types: TreeLine, TreePoint, settings, project file
  utils/
    math.ts                 clamp / smoothstep / lerpR / smoothR / rng / shelf packing
    pointMapper.ts          world<->screen mapping for the 2D front view
  model/
    treeOps.ts              pure tree operations: predicates (isTube/isFruit/isCut),
                            binding (relink/setR/insAt/delLine), the demo document
  stores/
    treeStore.ts            document + selection + whole-document undo/redo
                            (drags and slider moves coalesce into one step)
    textureStore.ts         the 4 wood textures, leaf texture set, THREE materials
    editorStore.ts          UI state: mode, wireframe, grid, dialogs
  engine/                   three.js layer, framework-free
    shaders.ts              the wood albedo GLSL chunk shared by live shader + baker
    textures.ts             procedural canvas textures (bark, branch, cut, fruit, leaf)
    geometry.ts             build(): curves, joints, tubes, fruit lathes, ribbons,
                            ghost copies, leaves; Batch -> BufferGeometry
    bake.ts                 wood atlas baking (UV islands, shelf packing, gutters)
                            and the leaf atlas packer
    exporter.ts             GLB export (baked wood / unbaked, optional leaf atlas)
    viewport.ts             renderer, scene, camera, OrbitControls, rAF rebuild loop
  composables/
    useFrontEditor.ts       the 2D front/leaf canvas: drawing + all pointer edits
    useKeyboardShortcuts.ts global shortcuts (undo/redo, save/open/export, del, esc)
    useProjectFile.ts       .json project save/open incl. custom textures
  components/
    MenuBar.vue             File/Edit/View/Textures/Help dropdown menus
    SidePanels.vue          Stats / Selected line / Leaves / Wood / Canopy + leaf panel
    SliderRow.vue           labelled range slider wired to coalescing history
    ExportDialog.vue        GLB export dialog (bake size, atlas options)
    HelpDialog.vue          keyboard & mouse reference
```

### Key porting decisions

- **Geometry and shaders are ported verbatim** — constants, math and GLSL match the
  POC line by line, so the rendered result is identical. All POC code comments that
  explain *why* something is done were kept.
- **three.js r128 via npm** (`three@0.128.0` + `@types/three@0.128.0`), using the
  official `examples/jsm` OrbitControls and GLTFExporter instead of inline copies.
- **State lives in Pinia**; the engine layer is plain TypeScript classes/functions
  so it stays testable and framework-free.
- **Undo/redo** snapshots the whole document (tree + settings + leaf set + texture
  selections), exactly like the POC.
- The debug hook `window.__ins` of the POC is exposed through `BuildResult.ins`
  (per-line copy transforms) for tests.

## Feature parity checklist

- Front (2D) editor: draw trunk, extend, fork (Shift+click), insert dot
  (Ctrl+click), branch from bark with auto-binding, dot dragging, thickness drag
  (parent follows), cut-end markers, fruit detection, grid, zoom/pan
- 3D view: OrbitControls, grid, wireframe, camera reset
- Wood: triplanar bark/branch blending, parent-frame joint blending, joint collars,
  sawn ends with growth rings, fruit lathes, plane ribbons, ghost front/back copies
  with per-copy variation, triangle budget (10k)
- Leaves: per-texture anchor/rotate/size, random tilt/roll, density, tint, leaf wood
  radius, texture set management (add/remove PNGs), leaf editor mode
- Textures: replaceable bark/branch/cut/fruit images, reset to procedural defaults
- Export: GLB with optional UV-unwrapped baked wood atlas (1024/2048/4096) and
  optional packed leaf atlas
- Projects: save/open `.json` including custom textures and leaf sets
- Undo/redo with labels; menus; keyboard & mouse help dialog; responsive layout
