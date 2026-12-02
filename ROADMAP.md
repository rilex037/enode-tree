# Roadmap

Order is roughly the order to do them in. 1 and 2 change the mesh, 3 and 4 depend on it.

## 1. Blending that actually hides joints

Today the collar bump and the texture blend (*Blend texture influence*, *Collar*) are small and only affect the child tube. Branches still read as separate tubes stuck into the parent.

- Blend normals and albedo across the joint using the parent frame (`lp2/ln2/b.z` already carry it), over a distance that scales with the child radius.
- Make the blend distance a setting instead of a constant; show the weight in a debug view.
- Smooth the radius profile at the joint so the child flares into the parent instead of meeting it at a right angle.

## 2. One unified wood mesh

Branches are separate tubes laid on top of each other. Goal: one connected surface where each branch extrudes out of its parent.

- Build the wood as a single graph-driven mesh: a ring loop leaves the parent surface at the joint, the child continues from it.
- Needs automatic topology at joints: split the parent ring at the child's footprint, stitch the child's first ring to it, no overlapping or hidden faces.
- Handle 2+ children at one dot (whorls) and children near each other.
- Keep UVs flow-aligned (u around, v along the branch) so the texture frames still work; joints get their own island.
- Keep the old tube generator as a fallback until the unified mesh is solid.

## 3. Wood complexity slider

- One slider that scales ring segments and rows per branch (subdivide/tessellate), up to a much higher polygon count than now.
- Subdivided rows follow the curve, not the dot spacing; keep a minimum per branch radius so twigs stay cheap.
- Extra detail is meant for baking (4), so it also needs the existing *Cap at* limit to stay respected.

## 4. Bake to the poly limit

Use the *Cap at* / complexity value as the target of the exported mesh and bake the detail of the full mesh into it.

- Export a low-poly mesh at the cap plus the high-poly mesh for baking.
- Bake a tangent-space normal map from the high-poly mesh onto the exported UVs, including the bark/branch normal maps.
- For fine surface detail without UV stretching, bake with the triplanar projection of the bark textures as well, then combine both into the exported normal and albedo.
- GLB gets baseColor + normal; optionally occlusion/roughness packed in one texture.

## Smaller items

- Normal maps are only shown in the viewport; wire them into the baker.
- Per-branchlet fold and pinch controls beyond one angle each (profile curves).
- GLB export option: pivot choice (footprint center at the bottom, or trunk base).
