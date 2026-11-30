import type * as THREE from "three";
import { MinecraftAvatar } from "./minecraft-avatar";

const live = new Set<number>();

/** Reconciles one snapshot entity list with its scene objects: removes stale, creates new, updates all. */
export function syncEntities<T extends { id: number }>(
  parent: THREE.Object3D,
  entities: readonly T[],
  cache: Map<number, THREE.Group>,
  create: (entity: T) => THREE.Group,
  update: (mesh: THREE.Group, entity: T) => void,
  /** Takes a mesh that left the scene, for example back into a pool. */
  release?: (mesh: THREE.Group) => void,
) {
  // Most frames nothing leaves: only look for stale meshes when the counts or an id say so.
  let stale = cache.size !== entities.length;
  for (let i = 0; !stale && i < entities.length; i++) stale = !cache.has(entities[i].id);
  if (stale) {
    live.clear();
    for (const entity of entities) live.add(entity.id);
    for (const [id, mesh] of cache)
      if (!live.has(id)) {
        parent.remove(mesh);
        if (mesh instanceof MinecraftAvatar) mesh.dispose();
        else release?.(mesh);
        cache.delete(id);
      }
  }
  for (const entity of entities) {
    let mesh = cache.get(entity.id);
    if (!mesh) {
      mesh = create(entity);
      cache.set(entity.id, mesh);
      parent.add(mesh);
    }
    update(mesh, entity);
  }
}
