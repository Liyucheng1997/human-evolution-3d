import * as THREE from "three";
import { Sculpt } from "../sculpt/sdf";
import { meshSculpt } from "../sculpt/mesher";
import { geometryFrom } from "../sculpt/rig";
import { organicMaterial } from "../materials";
import { rng } from "../util";

/**
 * 石器：用 SDF 雕刻出贝壳状断口（一个个凹陷的“片疤”），
 * 阿舍利手斧两面对称，奥杜威石核则只有几道粗糙的打击面。
 */

const stoneLook = { roughness: 0.62, mottle: 0.35, mottleFreq: 90, bump: 0.0006, wrinkleFreq: 600, pores: 0.6, poreFreq: 2500 };

function staticMesh(s: Sculpt, voxel: number, look = stoneLook) {
  const data = meshSculpt(s, { voxel });
  const geo = geometryFrom(data);
  geo.deleteAttribute("skinIndex");
  geo.deleteAttribute("skinWeight");
  const m = new THREE.Mesh(geo, organicMaterial(look));
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/** 阿舍利手斧：泪滴形，两面布满片疤；原点在握持处，尖端朝 +y */
export function makeHandaxe(length = 0.15) {
  const s = new Sculpt({ color: "#8c7f6c", k: 0.004, wrinkle: 0.3 });
  const L = length, W = L * 0.42, T = L * 0.16;
  s.ellipsoid([0, L * 0.12, 0], [W * 0.5, L * 0.5, T * 0.5], null, { k: 0.01 });
  s.ellipsoid([0, -L * 0.18, 0], [W * 0.55, L * 0.3, T * 0.55], null, { k: 0.02 });
  const rand = rng(7);
  for (let i = 0; i < 46; i++) {
    const side = i % 2 ? 1 : -1;
    const y = -L * 0.42 + rand() * L * 0.95;
    const halfW = W * 0.5 * Math.sqrt(Math.max(0.05, 1 - ((y - L * 0.05) / (L * 0.58)) ** 2));
    const x = (rand() * 2 - 1) * halfW * 0.9;
    const r = L * (0.07 + rand() * 0.06);
    s.sphere([x, y, side * (T * 0.5 + r * 0.72)], r, { op: "sub", k: 0.002 });
  }
  const m = staticMesh(s, 0.0011);
  m.position.y = -L * 0.12;
  const g = new THREE.Group();
  g.add(m);
  return g;
}

/** 奥杜威砾石石锤：圆润的鹅卵石，一端有敲击痕 */
export function makeHammerstone(r = 0.035) {
  const s = new Sculpt({ color: "#7d7466", k: 0.01 });
  s.ellipsoid([0, 0, 0], [r, r * 0.8, r * 0.9], null, { noise: [r * 0.05, 40] });
  s.sphere([r * 1.05, 0, 0], r * 0.3, { op: "sub", k: 0.004, color: "#a39987" });
  const g = new THREE.Group();
  g.add(staticMesh(s, 0.0014, { ...stoneLook, mottleFreq: 60 }));
  return g;
}

/** 石核：被打下几块石片后留下棱角 */
export function makeCore(r = 0.05) {
  const s = new Sculpt({ color: "#8a7b65", k: 0.004 });
  s.ellipsoid([0, 0, 0], [r, r * 0.75, r * 0.85], null, { noise: [r * 0.04, 30] });
  const rand = rng(21);
  for (let i = 0; i < 7; i++) {
    const a = rand() * Math.PI * 2, b = (rand() - 0.5) * 1.8;
    const dir = [Math.cos(a) * Math.cos(b), Math.sin(b), Math.sin(a) * Math.cos(b)];
    const rr = r * (0.55 + rand() * 0.3);
    s.sphere([dir[0] * (r + rr * 0.55), dir[1] * (r * 0.75 + rr * 0.55), dir[2] * (r * 0.85 + rr * 0.55)], rr, { op: "sub", k: 0.002, color: "#9d8e76" });
  }
  const g = new THREE.Group();
  g.add(staticMesh(s, 0.0016));
  return g;
}

let flakeGeo: THREE.BufferGeometry | null = null;
const flakeMat = new THREE.MeshStandardMaterial({ color: "#9a8b74", roughness: 0.55, flatShading: true });
export function makeFlake(size = 0.015) {
  if (!flakeGeo) {
    flakeGeo = new THREE.IcosahedronGeometry(1, 0);
    flakeGeo.scale(1, 0.25, 0.7);
  }
  const m = new THREE.Mesh(flakeGeo.clone(), flakeMat);
  m.scale.setScalar(size);
  m.castShadow = true;
  return m;
}

/** 装柄石矛：木杆 + 勒瓦娄哇尖状器 + 筋绳绑扎；原点在矛尾，指向 +y */
export function makeSpear(length = 1.9) {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: "#6e5234", roughness: 0.8 });
  const shaftGeo = new THREE.CylinderGeometry(0.0115, 0.014, length, 10, 12);
  // 让木杆略有弯曲与粗细起伏
  const pos = shaftGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const k = 1 + Math.sin(y * 7.3) * 0.06;
    pos.setX(i, pos.getX(i) * k + Math.sin(y * 1.7) * 0.006);
    pos.setZ(i, pos.getZ(i) * k);
  }
  shaftGeo.computeVertexNormals();
  const shaft = new THREE.Mesh(shaftGeo, wood);
  shaft.position.y = length / 2;
  shaft.castShadow = true;
  g.add(shaft);
  // 石尖
  const s = new Sculpt({ color: "#8b8171", k: 0.002 });
  s.ellipsoid([0, 0.045, 0], [0.019, 0.055, 0.006], null, { k: 0.004 });
  s.ellipsoid([0, 0.0, 0], [0.014, 0.02, 0.0065], null, { k: 0.006 });
  const rand = rng(3);
  for (let i = 0; i < 16; i++) {
    const side = i % 2 ? 1 : -1;
    const y = rand() * 0.09;
    const r = 0.008 + rand() * 0.008;
    s.sphere([(rand() - 0.5) * 0.018, y, side * (0.006 + r * 0.72)], r, { op: "sub", k: 0.001 });
  }
  const tip = staticMesh(s, 0.0007);
  tip.position.y = length - 0.01;
  g.add(tip);
  const sinew = new THREE.MeshStandardMaterial({ color: "#b8a27e", roughness: 0.9 });
  for (let i = 0; i < 5; i++) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0135, 0.0025, 6, 16), sinew);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = length - 0.03 + i * 0.006;
    g.add(ring);
  }
  return g;
}
