import * as THREE from "three";
import { powerTier } from "../core/combat";
import { bombGuideColor, bombWarning } from "../core/bomb-warning";
import type { GameSnapshot, Player } from "../core/types";
import { world } from "./arena";

/** Bombs lit at once. Every lamp is paid for by every lit pixel of the scene, shining or not. */
const LAMPS = 2;

/** Constant light count avoids recompiling every PBR material when bombs spawn. */
export class BombLights {
  readonly lights = Array.from({ length: LAMPS }, () => {
    const light = new THREE.PointLight("#ff281b", 0, 2.8);
    light.castShadow = false;
    return light;
  });
  /** The nearest bombs of the frame, closest first, and how far each is (squared). */
  private nearest: (GameSnapshot["bombs"][number] | undefined)[] = [];
  private distances: number[] = [];
  constructor(scene: THREE.Scene) {
    scene.add(...this.lights);
  }
  update(state: Readonly<GameSnapshot>, self: Player) {
    const { nearest, distances } = this;
    nearest.length = distances.length = 0;
    for (const bomb of state.bombs) {
      const distance = (bomb.x - self.x) ** 2 + (bomb.z - self.z) ** 2;
      let slot = Math.min(nearest.length, LAMPS);
      while (slot > 0 && distance < distances[slot - 1]) slot--;
      if (slot >= LAMPS) continue;
      nearest.splice(slot, 0, bomb);
      distances.splice(slot, 0, distance);
      nearest.length = distances.length = Math.min(nearest.length, LAMPS);
    }
    this.lights.forEach((light, index) => {
      const bomb = nearest[index];
      light.intensity = 0;
      if (!bomb) return;
      const warning = bombWarning(bomb.detonateAt, state.time, !!bomb.slide);
      light.position.set(world(bomb.x, state.size), 1.32, world(bomb.z, state.size));
      light.color.set(bombGuideColor(state.players, bomb.ownerId, self.id));
      light.intensity =
        (1.1 + warning.progress * 0.5) *
        (0.94 + 0.15 * Math.sin(warning.phase * Math.PI * 2)) *
        (1 + 0.2 * powerTier(bomb.power ?? 70));
    });
  }
}
