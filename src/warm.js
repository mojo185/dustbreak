// Voorverwarmen: vormen, texturen en shaders gaan pas naar de grafische chip als iets voor het eerst getekend wordt. Tijdens een race geeft dat een schok,
// dus tijdens het laden wordt alles een keer getekend, ook wat verborgen is, in een hoekje van een beeldpunt groot.
import * as THREE from 'three';

// Dieptemateriaal voor de schaduwkaart, per soort voorwerp een eigen. Deelt alles er een, dan zoekt three.js bij elke wissel van soort opnieuw de shader op, elk beeld weer.
const depths = {};
export function depthFor(o) {
  const m = o.material; if (o.customDepthMaterial || !m || m.map || m.alphaMap || m.alphaToCoverage || m.displacementMap) return;
  o.customDepthMaterial = depths[o.isInstancedMesh ? (o.instanceColor ? 'kleur' : 'veel') : 'los'] ??= new THREE.MeshDepthMaterial();
}

// roots: wat verwarmd moet worden. spare: [vorm, materiaal] van vormen die nu nergens aan hangen, zoals de andere detailniveaus van het terrein.
export function warm(renderer, target, scene, camera, sun, roots, spare = []) {
  const S = sun.shadow.camera, box = [S.left, S.right, S.top, S.bottom]; [S.left, S.right, S.top, S.bottom] = box.map((x) => x * 1000); S.updateProjectionMatrix(); // ook in de schaduwkaart hooguit een stipje
  const undo = [], extra = new THREE.Group(), v = target.viewport.clone(), quiet = [];
  for (const [g, m] of spare) extra.add(new THREE.Mesh(g, m));
  for (const root of [...roots, extra]) root.traverse((o) => {
    if (o.isLight) return; if (o.castShadow) depthFor(o); const g = o.geometry?.isInstancedBufferGeometry && !o.geometry.instanceCount && o.geometry; undo.push([o, o.visible, o.frustumCulled, o.count, g]); if (g) g.instanceCount = 1; o.visible = true; o.frustumCulled = false; if (o.isInstancedMesh && !o.count) o.count = 1;
  });
  // wat al warm is hoeft niet nog eens mee
  if (!roots.includes(scene)) for (const o of scene.children) if (!roots.includes(o) && !o.isLight && o.visible) { quiet.push(o); o.visible = false; }
  scene.add(extra); target.viewport.set(0, 0, 1, 1);
  try { renderer.setRenderTarget(target); renderer.render(scene, camera); } finally {
    [S.left, S.right, S.top, S.bottom] = box; S.updateProjectionMatrix();
    target.viewport.copy(v); renderer.setRenderTarget(null); extra.removeFromParent(); for (const o of quiet) o.visible = true;
    for (const [o, see, cull, n, g] of undo) { if (g) g.instanceCount = 0; o.visible = see; o.frustumCulled = cull; if (o.isInstancedMesh) o.count = n; }
  }
}
