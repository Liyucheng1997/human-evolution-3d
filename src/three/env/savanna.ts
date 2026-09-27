import * as THREE from "three";
import { Noise3 } from "../sculpt/noise";
import { rng } from "../util";
import {
  EnvScene, envDefaults, skyDome, terrain, grass, motes, rockGeometry, rockMaterial, scatter,
  leafClusterTexture, leafMaterial, branchTree, mergeGeos, barkMaterial,
} from "./common";

/** 人物行走的圆形路径（圆心 (-2.4, 0)，半径 2.4），植被避开 */
const onPath = (x: number, z: number, w = 0.55) => Math.abs(Math.hypot(x + 2.4, z) - 2.4) < w || Math.hypot(x, z) < 1.2;

function tree(kind: "acacia" | "broad", seed: number, h: number, leafTex: THREE.Texture, bark: THREE.Material, leafMat: THREE.Material) {
  const g = new THREE.Group();
  const acacia = kind === "acacia";
  const { geos, tips } = branchTree({
    seed,
    trunkH: h * (acacia ? 0.42 : 0.38),
    trunkR: h * (acacia ? 0.035 : 0.045),
    depth: acacia ? 3 : 3,
    spread: acacia ? 1.25 : 0.9,
    up: acacia ? 0.55 : 0.8,
    lenDecay: acacia ? 0.78 : 0.7,
    children: acacia ? 3 : 3,
    flatTop: acacia,
  });
  const wood = new THREE.Mesh(mergeGeos(geos), bark);
  wood.castShadow = true;
  wood.receiveShadow = true;
  g.add(wood);
  // 叶片卡：每个枝梢一簇
  const rand = rng(seed * 7 + 1);
  const cards = acacia ? 7 : 9;
  const plane = new THREE.PlaneGeometry(1, 1);
  const inst = new THREE.InstancedMesh(plane, leafMat, tips.length * cards);
  const d = new THREE.Object3D();
  let n = 0;
  const s = h * (acacia ? 0.32 : 0.3);
  for (const t of tips) {
    for (let k = 0; k < cards; k++) {
      d.position.copy(t.p).add(new THREE.Vector3((rand() - 0.5) * s * 0.9, (rand() - 0.2) * s * (acacia ? 0.18 : 0.5), (rand() - 0.5) * s * 0.9));
      if (acacia) d.rotation.set(-Math.PI / 2 + (rand() - 0.5) * 0.5, 0, rand() * Math.PI * 2);
      else d.rotation.set((rand() - 0.5) * 2.4, rand() * Math.PI * 2, (rand() - 0.5) * 1.2);
      d.scale.setScalar(s * (0.75 + rand() * 0.5));
      d.updateMatrix();
      inst.setMatrixAt(n++, d.matrix);
    }
  }
  inst.count = n;
  inst.castShadow = true;
  inst.receiveShadow = true;
  g.add(inst);
  void leafTex;
  return g;
}

export function buildSavanna(): EnvScene {
  const g = new THREE.Group();
  const noise = new Noise3(31);
  const rand = rng(44);
  const sunDir = new THREE.Vector3(-0.62, 0.42, 0.55).normalize();
  const sky = { top: "#4f86c6", horizon: "#ecd8b0", bottom: "#a88d62", sunDir, sunColor: "#fff1d0", sunGlow: 0.5, clouds: 0.55, cloudColor: "#fff8ec" };
  const dome = skyDome(sky);
  g.add(dome);

  const height = (x: number, z: number) => {
    const r = Math.hypot(x, z);
    const roll = noise.fbm(x * 0.02, 0, z * 0.02, 4) * 3.2 + noise.fbm(x * 0.08, 3, z * 0.08, 3) * 0.5;
    const far = THREE.MathUtils.smoothstep(r, 90, 220) * (6 + noise.fbm(x * 0.01, 7, z * 0.01, 3) * 14);
    return roll * THREE.MathUtils.smoothstep(r, 7, 40) + far + noise.fbm(x * 0.6, 1, z * 0.6, 2) * 0.03;
  };
  const soil = new THREE.Color("#9c7f52"), dry = new THREE.Color("#b89a5e"), red = new THREE.Color("#8a5a36");
  const ground = terrain({
    size: 480,
    res: 220,
    height,
    color: (x, z, _h, slope) => {
      const n = noise.fbm(x * 0.05, 11, z * 0.05, 3) * 0.5 + 0.5;
      const c = soil.clone().lerp(dry, n).lerp(red, THREE.MathUtils.clamp(slope * 3, 0, 0.5));
      if (onPath(x, z, 0.45)) c.lerp(new THREE.Color("#7d6444"), 0.35);
      return c;
    },
    detail: 1,
    detailFreq: 3.5,
  });
  g.add(ground);

  // 草
  const gr = grass({
    count: 110000,
    area: (r) => {
      const p = r() < 0.55 ? scatter(r, 0.6, 12) : scatter(r, 12, 40);
      if (!p) return null;
      if (onPath(p[0], p[1]) && r() < 0.85) return null;
      // 成簇分布
      if (noise.fbm(p[0] * 0.18, 5, p[1] * 0.18, 2) < -0.15 && r() < 0.7) return null;
      return p;
    },
    height: [0.2, 0.75],
    width: 0.028,
    colorBase: "#5e4b24",
    colorTip: "#dcc17c",
    colorVar: 0.3,
    dry: 0.6,
    heightAt: height,
    wind: 1.1,
    seed: 3,
  });
  g.add(gr.mesh);
  const gr2 = grass({
    count: 30000,
    area: (r) => scatter(r, 36, 110),
    height: [0.5, 1.2],
    width: 0.12,
    colorBase: "#7d6a3a",
    colorTip: "#d8c283",
    heightAt: height,
    wind: 0.8,
    seed: 9,
  });
  g.add(gr2.mesh);

  // 金合欢树
  const acTex = leafClusterTexture("acacia", 3, "#5c7a34");
  const leafMat = leafMaterial(acTex, { translucency: 0.35 });
  const bark = barkMaterial("#4a3a2c", 6);
  const spots: Array<[number, number, number]> = [[-14, -22, 7], [26, -34, 8.5], [-40, 18, 6.5], [48, 12, 9], [8, -58, 7.5], [-62, -40, 8], [70, -60, 7], [-30, 60, 7.5], [20, 44, 6]];
  spots.forEach(([x, z, h], i) => {
    const t = tree("acacia", 10 + i, h, acTex, bark, leafMat);
    t.position.set(x, height(x, z) - 0.1, z);
    t.rotation.y = rand() * Math.PI * 2;
    g.add(t);
  });

  // 白蚁丘、岩石
  const rockMat = rockMaterial("#8f7658", { detailFreq: 5 });
  for (let i = 0; i < 16; i++) {
    const p = scatter(rand, 5, 45, (x, z) => onPath(x, z, 1.2));
    if (!p) continue;
    const r = 0.25 + rand() * (i < 3 ? 1.6 : 0.6);
    const m = new THREE.Mesh(rockGeometry(r, i + 5), rockMat);
    m.position.set(p[0], height(p[0], p[1]) + r * 0.1, p[1]);
    m.rotation.y = rand() * 6;
    m.castShadow = m.receiveShadow = true;
    g.add(m);
  }
  const moundMat = rockMaterial("#9a6a44", { detailFreq: 9 });
  for (const [x, z, h] of [[9, -7, 1.6], [-16, 9, 2.2]] as const) {
    const geo = new THREE.ConeGeometry(0.6 * h * 0.5, h, 12, 8);
    const p = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i) / h + 0.5;
      const k = 1 + noise.noise(p.getX(i) * 3, y * 5, p.getZ(i) * 3) * 0.25 + (1 - y) * 0.6;
      p.setX(i, p.getX(i) * k);
      p.setZ(i, p.getZ(i) * k);
    }
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, moundMat);
    m.position.set(x, height(x, z) + h / 2 - 0.05, z);
    m.castShadow = m.receiveShadow = true;
    g.add(m);
  }

  // 远处的火山（东非大裂谷）
  const volc = new THREE.ConeGeometry(70, 42, 48, 10, true);
  const vp = volc.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < vp.count; i++) {
    const y = vp.getY(i);
    const k = 1 + noise.fbm(vp.getX(i) * 0.05, y * 0.05, vp.getZ(i) * 0.05, 3) * 0.12;
    vp.setX(i, vp.getX(i) * k);
    vp.setZ(i, vp.getZ(i) * k);
    if (y > 18) vp.setY(i, 18 + (y - 18) * 0.3);
  }
  volc.computeVertexNormals();
  const vm = new THREE.Mesh(volc, new THREE.MeshStandardMaterial({ color: "#7a6a5c", roughness: 1 }));
  vm.position.set(-120, 10, -230);
  g.add(vm);

  const dust = motes(260, new THREE.Vector3(30, 4, 30), new THREE.Vector3(0, 2, 0), "#fff0c8", 0.05, 0.5, 7);
  g.add(dust.points);

  return envDefaults(g, sky, {
    background: new THREE.Color("#e8d4ac"),
    fogColor: new THREE.Color("#e3cfa6"),
    fogNear: 25,
    fogFar: 320,
    hemiSky: new THREE.Color("#bcd4f0"),
    hemiGround: new THREE.Color("#8a6a40"),
    hemiIntensity: 0.35,
    sunColor: new THREE.Color("#ffe2b4"),
    sunIntensity: 3.2,
    sunPosition: sunDir.clone().multiplyScalar(20),
    rimColor: new THREE.Color("#b8d4ff"),
    rimIntensity: 0.9,
    exposure: 0.95,
    bloom: 0.18,
    vignette: 0.3,
    envIntensity: 0.9,
    update(t) {
      gr.uniforms.uTime.value = t;
      gr2.uniforms.uTime.value = t;
      (dome.material as THREE.ShaderMaterial).uniforms.uTime.value = t;
      dust.update(t, 0.6, 0);
      const gm = (ground.material as THREE.Material).userData.uniforms;
      if (gm) gm.uTime.value = t;
    },
  });
}

export function buildWoodland(): EnvScene {
  const g = new THREE.Group();
  const noise = new Noise3(21);
  const rand = rng(8);
  const sunDir = new THREE.Vector3(0.45, 0.62, 0.5).normalize();
  const sky = { top: "#5b93cf", horizon: "#dfe6d0", bottom: "#56603a", sunDir, sunColor: "#fff4dc", sunGlow: 0.4, clouds: 0.45 };
  const dome = skyDome(sky);
  g.add(dome);
  const height = (x: number, z: number) => {
    const r = Math.hypot(x, z);
    return (noise.fbm(x * 0.03, 0, z * 0.03, 4) * 2.2 + noise.fbm(x * 0.1, 2, z * 0.1, 2) * 0.3) * THREE.MathUtils.smoothstep(r, 6, 30) + THREE.MathUtils.smoothstep(r, 80, 200) * 12;
  };
  const a = new THREE.Color("#6b6a3a"), b = new THREE.Color("#8a7a48"), c2 = new THREE.Color("#4e5a2c");
  const ground = terrain({
    size: 420,
    res: 200,
    height,
    color: (x, z) => {
      const n = noise.fbm(x * 0.07, 4, z * 0.07, 3) * 0.5 + 0.5;
      const c = a.clone().lerp(b, n).lerp(c2, THREE.MathUtils.clamp(noise.fbm(x * 0.02, 9, z * 0.02, 2) + 0.2, 0, 1) * 0.6);
      if (onPath(x, z, 0.45)) c.lerp(new THREE.Color("#6a5a3a"), 0.4);
      return c;
    },
    detail: 1,
    detailFreq: 3,
  });
  g.add(ground);
  const gr = grass({
    count: 60000,
    area: (r) => {
      const p = scatter(r, 0.6, 32);
      if (!p || (onPath(p[0], p[1]) && r() < 0.8)) return null;
      return p;
    },
    height: [0.12, 0.5],
    width: 0.03,
    colorBase: "#3c4a1e",
    colorTip: "#a8b25a",
    heightAt: height,
    wind: 0.8,
    seed: 5,
    dry: 0.3,
  });
  g.add(gr.mesh);

  const tex = leafClusterTexture("broad", 5, "#4c7430");
  const tex2 = leafClusterTexture("broad", 9, "#6a8a38");
  const lm = leafMaterial(tex, { translucency: 0.45 });
  const lm2 = leafMaterial(tex2, { translucency: 0.45 });
  const bark = barkMaterial("#4d4032", 7);
  for (let i = 0; i < 22; i++) {
    const p = scatter(rand, 9, 55, (x, z) => onPath(x, z, 3));
    if (!p) continue;
    const h = 7 + rand() * 7;
    const t = tree("broad", 30 + i, h, tex, bark, i % 2 ? lm : lm2);
    t.position.set(p[0], height(p[0], p[1]) - 0.1, p[1]);
    t.rotation.y = rand() * 6;
    g.add(t);
  }
  // 灌木
  for (let i = 0; i < 30; i++) {
    const p = scatter(rand, 4, 30, (x, z) => onPath(x, z, 1.5));
    if (!p) continue;
    const t = tree("broad", 90 + i, 1.4 + rand() * 1.2, tex, bark, lm2);
    t.position.set(p[0], height(p[0], p[1]) - 0.05, p[1]);
    g.add(t);
  }
  const rockMat = rockMaterial("#7c7560");
  for (let i = 0; i < 10; i++) {
    const p = scatter(rand, 4, 30, (x, z) => onPath(x, z, 1.2));
    if (!p) continue;
    const r = 0.2 + rand() * 0.9;
    const m = new THREE.Mesh(rockGeometry(r, i + 50), rockMat);
    m.position.set(p[0], height(p[0], p[1]), p[1]);
    m.castShadow = m.receiveShadow = true;
    g.add(m);
  }
  const pollen = motes(220, new THREE.Vector3(24, 5, 24), new THREE.Vector3(0, 2, 0), "#fffbe0", 0.04, 0.6, 9);
  g.add(pollen.points);
  return envDefaults(g, sky, {
    background: new THREE.Color("#dfe6d0"),
    fogColor: new THREE.Color("#d6dec4"),
    fogNear: 20,
    fogFar: 200,
    hemiSky: new THREE.Color("#cfe0f0"),
    hemiGround: new THREE.Color("#5a6030"),
    hemiIntensity: 0.4,
    sunColor: new THREE.Color("#fff0d4"),
    sunIntensity: 3.0,
    sunPosition: sunDir.clone().multiplyScalar(20),
    rimIntensity: 0.8,
    exposure: 0.95,
    envIntensity: 0.9,
    update(t) {
      gr.uniforms.uTime.value = t;
      (dome.material as THREE.ShaderMaterial).uniforms.uTime.value = t;
      pollen.update(t, 0.5, 0.05);
    },
  });
}
