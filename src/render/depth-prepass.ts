import * as THREE from "three";

/**
 * Depth pre-pass for the arena's static batches.
 *
 * The arena is a maze seen from inside: most walls in the view frustum stand behind other walls,
 * and instances within a batch are drawn in no particular order. Their surface shader is by far
 * the most expensive thing on screen, so the batches are first drawn into the depth buffer alone.
 * The colour pass that follows then shades each pixel once, for the surface that is seen.
 */

/** Batches that take part are also on this layer, and so is every light (see `render`). */
export const PREPASS_LAYER = 5;

/** Materials whose shader cuts geometry away when seen from overhead: their depth is not their mesh's. */
const CUT_AWAY: ReadonlySet<string> = new Set(["df:jungle-trunk", "df:jungle-canopy"]);

/** True if a mesh with this material writes exactly the depth of its geometry, so may be drawn ahead. */
export function writesPlainDepth(material: THREE.Material | THREE.Material[]) {
  if (Array.isArray(material)) return false;
  const standard = material as THREE.MeshStandardMaterial;
  if (!standard.isMeshStandardMaterial || standard.displacementMap) return false;
  // A patched shader may move vertices or discard pixels. The weathering patch does neither.
  const patched = material.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile;
  if (patched && material.userData.wxProfile === undefined) return false;
  return (
    material.visible &&
    !material.transparent &&
    material.alphaTest === 0 &&
    !material.alphaHash &&
    !material.alphaToCoverage &&
    material.depthWrite &&
    material.depthTest &&
    material.colorWrite &&
    material.side !== THREE.BackSide &&
    !CUT_AWAY.has(material.name)
  );
}

export class DepthPrepass {
  private material = new THREE.MeshBasicMaterial({
    colorWrite: false,
    fog: false,
    // A hair behind the real surface, so the colour pass never loses a pixel to rounding.
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 4,
  });
  private layers = new THREE.Layers();

  constructor() {
    this.layers.set(PREPASS_LAYER);
  }

  /**
   * Draws the depth of the participating batches into the bound render target. The caller draws
   * the scene's colour next, without clearing depth.
   */
  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
    const mask = camera.layers.mask,
      background = scene.background,
      override = scene.overrideMaterial,
      shadows = renderer.shadowMap.needsUpdate;
    // Lights are filtered by layer like everything else. If this draw saw fewer of them than the
    // colour pass, three would take the light set to have changed twice a frame and revisit every
    // lit material; with the lights on the layer both draws see the same set.
    scene.traverse((object) => {
      if ((object as THREE.Light).isLight) object.layers.enable(PREPASS_LAYER);
    });
    camera.layers.mask = this.layers.mask;
    scene.background = null;
    scene.overrideMaterial = this.material;
    // The shadow map belongs to the colour pass, which sees every caster.
    renderer.shadowMap.needsUpdate = false;
    try {
      renderer.render(scene, camera);
    } finally {
      camera.layers.mask = mask;
      scene.background = background;
      scene.overrideMaterial = override;
      renderer.shadowMap.needsUpdate = shadows;
    }
  }

  dispose() {
    this.material.dispose();
  }
}
