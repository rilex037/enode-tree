<script setup lang="ts">
defineProps<{ open: boolean }>();
const emits = defineEmits<{
  (event: 'close'): void;
}>();
</script>
<template>
  <div id="hdlg" class="dlg" :class="{ on: open }">
    <div class="box">
      <h3>Keyboard &amp; mouse</h3>
      <table><tbody>
        <tr><td>Click dot, then empty space</td><td>Extend the line (tip dot) or start a branch from that dot</td></tr>
        <tr><td>Click on bark</td><td>Start a branch bound to the closest line (width follows the parent)</td></tr>
        <tr><td>Shift+click empty space</td><td>Fork from a tip instead of extending</td></tr>
        <tr><td>Side view (2nd editor)</td><td>Same controls, but it moves dots in depth: right = toward the camera. Click a dot there, then click to the right / left to grow a branch toward the front / back. Only the selected line, its parents and children are drawn solid.</td></tr>
        <tr><td>Ctrl+click a line</td><td>Insert a dot</td></tr>
        <tr><td>Fruit</td><td>End branch with 3+ dots whose middle dot is fatter than both ends is detected as fruit (or Shape → fruit). The dots shape it; no leaves at its end. Texture: Textures → Fruit</td></tr>
        <tr><td>Drag blue square</td><td>Thickness (a branch base thickens its parent)</td></tr>
        <tr><td>Del / Backspace</td><td>Delete dot or line</td></tr>
        <tr><td>Esc / Enter / right-click</td><td>Stop drawing, deselect</td></tr>
        <tr><td>Wheel · middle-drag · Space-drag</td><td>Zoom / pan the front view</td></tr>
        <tr><td>R + wheel</td><td>Radius of the selected dot (or the slider at the left of the front view)</td></tr>
        <tr><td>Ctrl+Z · Ctrl+Shift+Z / Ctrl+Y</td><td>Undo / redo (everything, incl. sliders and branchlet setup)</td></tr>
        <tr><td>Nodes → Text</td><td>The whole graph as plain text: copy it, edit it, paste it back. <code>@id [&lt;parent@dot] [k=0.6] [tube|plane|fruit]</code> then one dot per row <code>x y z r</code> (y up, z toward the camera). Rows may stop early (<code>x y</code> or <code>x y z</code>), commas and indentation don't matter, <code>#</code> starts a comment. A bound branch (<code>&lt;parent@dot</code>) is moved so its first dot sits on the parent, so type its shape relative to that start. Valid text applies live (one undo step per burst of typing); a mistake is shown with its line number and nothing changes.</td></tr>
        <tr><td>Ctrl+S · Ctrl+O · Ctrl+E</td><td>Save project · open project · export GLB</td></tr>
      </tbody></table>
      <div class="row"><button class="full" style="flex:1" @click="emits('close')">Close</button></div>
    </div>
  </div>
</template>
