import * as THREE from "three";
import type { EnvKind } from "../data/stages";
import { EnvScene, envDefaults } from "./env/common";
import { buildLegacy } from "./env/legacy";
import { buildSavanna, buildWoodland } from "./env/savanna";
import { buildCave } from "./env/cave";

export type { EnvScene };

export function buildEnvironment(kind: EnvKind): EnvScene {
  switch (kind) {
    case "savanna":
      return buildSavanna();
    case "woodland":
      return buildWoodland();
    case "cave":
      return buildCave();
    default: {
      const L = buildLegacy(kind);
      return envDefaults(L.group, { top: "#" + L.hemiSky.getHexString(), horizon: "#" + L.fogColor.getHexString(), bottom: "#" + L.hemiGround.getHexString() }, {
        background: L.background,
        fogColor: L.fogColor,
        fogNear: L.fogNear,
        fogFar: L.fogFar,
        hemiSky: L.hemiSky,
        hemiGround: L.hemiGround,
        hemiIntensity: L.hemiIntensity * 0.5,
        sunColor: L.sunColor,
        sunIntensity: L.sunIntensity,
        sunPosition: L.sunPosition,
        envIntensity: 0.6,
        update: (t, dt) => L.update(t, dt),
        dispose: L.dispose,
        tint: new THREE.Color(1, 1, 1),
      });
    }
  }
}
