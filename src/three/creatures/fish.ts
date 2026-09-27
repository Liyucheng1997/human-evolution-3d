import * as THREE from "three";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import { Sculpt } from "../sculpt/sdf";
import { meshAsync } from "../sculpt/meshPool";
import { geometryFrom, skinnedFrom, Poser, anchor, keys } from "../sculpt/rig";
import { organicMaterial, eyeMaterial } from "../materials";
import { StageModel, disposeGroup, rng } from "../util";
import { T3 } from "../sculpt/vec";
import { spineBones, loftBody, skeletonFrom, BoneSpec, xrayController, newRig, swimWave } from "./kit";

const TAU = Math.PI * 2;

// ===========================================================================
// 5. 昆明鱼（Myllokunmingia fengjiaoa）：约 2.8 cm，最早的脊椎动物之一

function sculptMyllokunmingia() {
  const s = new Sculpt({ k: 0.12, color: "#e3b08c", wrinkle: 0.1 });
  const N = 11;
  const pts: T3[] = Array.from({ length: N }, (_, i) => [2.15 - (i / (N - 1)) * 4.7, 0, 0]);
  const spine = spineBones(s, { prefix: "sp", parent: "root", points: pts });
  const prof = (t: number) => {
    const h = t < 0.08 ? 0.24 + t * 1.8 : 0.39 * Math.pow(Math.max(0, 1 - (t - 0.12) / 0.92), 0.8) + 0.03;
    const w = t < 0.08 ? 0.18 + t * 0.8 : 0.24 * Math.pow(Math.max(0, 1 - (t - 0.1) / 0.95), 0.9) + 0.02;
    return { h, w };
  };
  loftBody(s, pts, spine, prof, 26, { k: 0.12 });
  // 头：圆钝的吻部
  s.ellipsoid([2.12, 0.02, 0], [0.26, 0.24, 0.2], null, { bone: "sp0", k: 0.1 });
  // 背部颜色更深
  s.ellipsoid([0, 0.5, 0], [3.2, 0.3, 0.5], null, { op: "paint", color: "#a86e4c", falloff: 0.25, strength: 0.75 });
  // 鳃囊：6 对
  for (let i = 0; i < 6; i++) {
    const x = 1.72 - i * 0.13;
    for (const sd of [1, -1]) {
      s.ellipsoid([x, -0.06, sd * 0.2], [0.04, 0.1, 0.05], [0, 0, 0.2], { op: "paint", color: "#b8483a", falloff: 0.03, strength: 0.85, bone: "sp1" });
      s.ellipsoid([x + 0.05, -0.06, sd * 0.215], [0.012, 0.09, 0.03], [0, 0, 0.2], { op: "sub", k: 0.02, bone: "sp1" });
    }
  }
  // 背鳍：靠前的帆状鳍
  const fin = (x0: number, x1: number, base: (x: number) => number, hmax: number, dir: 1 | -1, n: number) => {
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      const x = x0 + (x1 - x0) * u;
      const hh = hmax * Math.sin(Math.PI * Math.pow(u, 0.7)) + 0.02;
      const bi = spine.reduce((b, _, k) => (Math.abs(pts[k][0] - x) < Math.abs(pts[b][0] - x) ? k : b), 0);
      s.ellipsoid([x, base(x) + dir * hh * 0.5, 0], [Math.abs((x1 - x0) / n) * 1.3, hh * 0.5 + 0.02, 0.028], null, { bone: spine[bi], k: 0.04, color: "#efc7a6" });
    }
  };
  const topAt = (x: number) => prof((2.15 - x) / 4.7).h * 0.85;
  fin(1.1, -0.9, topAt, 0.42, 1, 16);
  fin(0.2, -1.9, (x) => -topAt(x), 0.22, -1, 16);
  fin(-1.8, -2.62, topAt, 0.2, 1, 6);
  fin(-1.8, -2.62, (x) => -topAt(x), 0.2, -1, 6);
  return { s, spine, pts };
}

function innerMyllokunmingia(skin: Sculpt) {
  const s = new Sculpt({ k: 0.03 });
  for (const b of skin.bones.slice(1)) s.addBone(b.name, b.parent >= 0 ? skin.bones[b.parent].name : null, b.pos);
  const bone = (x: number) => {
    let best = "sp0", d = 1e9;
    for (const b of skin.bones.slice(1)) {
      const dd = Math.abs(b.pos.x - x);
      if (dd < d) {
        d = dd;
        best = b.name;
      }
    }
    return best;
  };
  // 脊索（发亮的黄白色）与其上方的神经管
  for (let i = 0; i < 22; i++) {
    const x0 = 1.85 - i * 0.2, x1 = x0 - 0.2;
    const r = 0.055 * (1 - i / 26);
    s.cone([x0, 0.04, 0], [x1, 0.04, 0], r, r, { bone: bone(x0), color: "#fff1c4" });
    s.cone([x0, 0.13, 0], [x1, 0.13, 0], r * 0.45, r * 0.45, { bone: bone(x0), color: "#f3c6e6" });
  }
  // 消化道与心脏
  s.chain([[1.3, -0.14, 0], [0.4, -0.2, 0], [-0.6, -0.16, 0], [-1.4, -0.1, 0]], [0.06, 0.07, 0.05, 0.035], { bone: "sp4", color: "#a2603c" });
  s.sphere([1.55, -0.22, 0], 0.07, { bone: "sp1", color: "#c63b3b" });
  // 脑
  s.ellipsoid([1.98, 0.1, 0], [0.14, 0.08, 0.1], null, { bone: "sp0", color: "#f0c8e8" });
  return s;
}

function skeletonMyllokunmingia(skin: Sculpt) {
  const specs: BoneSpec[] = [];
  for (let i = 0; i < 20; i++) {
    const x0 = 1.8 - i * 0.2;
    const bone = skin.bones.slice(1).reduce((b, c) => (Math.abs(c.pos.x - x0) < Math.abs(b.pos.x - x0) ? c : b)).name;
    specs.push({ bone, kind: "vertebra", a: [x0, 0.04, 0], b: [x0 - 0.2, 0.04, 0], r: 0.04 * (1 - i / 24), tag: 3 });
  }
  // 鳃弓
  for (let i = 0; i < 6; i++) {
    const x = 1.74 - i * 0.13;
    for (const sd of [1, -1]) specs.push({ bone: "sp1", kind: "rib", a: [x, 0.05, sd * 0.05], b: [x, -0.25, sd * 0.05], r: 0.014, tag: 10, side: [0, 0, sd], down: [0, -1, 0] });
  }
  return skeletonFrom(skin, specs, (s) => {
    s.ellipsoid([2.02, 0.08, 0], [0.2, 0.13, 0.15], null, { bone: "sp0", tag: 1, k: 0.02 });
    for (const sd of [1, -1]) s.torus([2.03, 0.12, sd * 0.13], 0.075, 0.012, [Math.PI / 2, 0, 0], { bone: "sp0", tag: 1 });
  });
}

export function prepareMyllokunmingia() {
  const { s } = sculptMyllokunmingia();
  void meshAsync("myllo:skin", s.prims, { voxel: 0.012 });
  void meshAsync("myllo:inner", innerMyllokunmingia(s).prims, { voxel: 0.012 });
}

export async function buildMyllokunmingia(): Promise<StageModel> {
  const { s, spine } = sculptMyllokunmingia();
  const rig = newRig(s);
  const inner = innerMyllokunmingia(s);
  const [skinD, innerD] = await Promise.all([meshAsync("myllo:skin", s.prims, { voxel: 0.012 }), meshAsync("myllo:inner", inner.prims, { voxel: 0.012 })]);
  const skinMat = organicMaterial({
    roughness: 0.3,
    clearcoat: 0.8,
    clearcoatRoughness: 0.2,
    opacity: 0.62,
    stripes: { axis: [1, 0, 0], freq: 5.2, strength: 0.45, chevron: 1.6 },
    wrinkleFreq: 30,
    bump: 0.002,
    rim: 0.45,
    rimColor: "#ffd8b8",
    mottle: 0.08,
    side: THREE.DoubleSide,
  });
  const skin = skinnedFrom(rig, geometryFrom(skinD), skinMat);
  skin.renderOrder = 3;
  const innerMat = organicMaterial({ roughness: 0.4, emissive: "#6a3a20", emissiveIntensity: 0.35, mottle: 0.1 });
  const innerMesh = skinnedFrom(rig, geometryFrom(innerD), innerMat);
  const eyeMat = eyeMaterial("#1a120c", { sclera: "#2a2622", irisSize: 0.8, pupil: 0.7 });
  for (const sd of [1, -1]) {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.075, 20, 14), eyeMat);
    e.position.set(-0.12, 0.1, sd * 0.16);
    e.rotation.y = sd > 0 ? 0 : Math.PI;
    rig.bones.sp0.add(e);
  }

  const g = new THREE.Group();
  g.add(rig.root);
  rig.root.position.y = 1.6;

  // 鱼群：同一张网格的克隆在远处游动
  const school: Array<{ root: THREE.Object3D; bones: string[]; r: number; y: number; sp: number; ph: number; s: number }> = [];
  const rand = rng(5);
  for (let i = 0; i < 9; i++) {
    const c = cloneSkinned(rig.root);
    const sc = 0.55 + rand() * 0.4;
    c.scale.setScalar(sc);
    g.add(c);
    school.push({ root: c, bones: spine, r: 6 + rand() * 7, y: 0.6 + rand() * 4, sp: 0.18 + rand() * 0.12, ph: rand() * TAU, s: sc });
  }

  const xr = xrayController({ key: "myllo", rig, skins: [skin], skeleton: () => skeletonMyllokunmingia(s), voxel: 0.012, ghostColor: "#ffd9b8", hide: [innerMesh] });
  const P = new Poser(rig);
  let mode: string | null = null;
  let modeT = 0;
  const anchors = {
    notochord: anchor(rig, "sp4", [0.3, 0.1, 0.18]),
    head: anchor(rig, "sp0", [2.2, 0.25, 0.15]),
    gills: anchor(rig, "sp1", [1.45, -0.1, 0.25]),
    myomere: anchor(rig, "sp6", [-0.6, 0.12, 0.2]),
    fin: anchor(rig, "sp3", [0.5, 0.75, 0]),
  };
  return {
    group: g,
    lift: 0,
    focus: new THREE.Vector3(0, 1.6, 0),
    distance: 7.2,
    azimuth: 0.35,
    elevation: 0.12,
    anchors,
    actions: [{ id: "cruise", label: "巡游一圈" }],
    play: (a) => {
      if (mode) return;
      mode = a;
      modeT = 0;
    },
    activeAction: () => mode,
    follow: rig.root,
    metersPerUnit: 0.028 / 4.8,
    xrayLegend: [1, 3, 10],
    setXray: (v) => xr.set(v),
    update(t, dt) {
      modeT += dt;
      let speed = 1;
      if (mode === "cruise") {
        const T = modeT / 9;
        const a = keys(T, [[0, 0], [1, TAU]]);
        const R = 3;
        rig.root.position.set(R * Math.sin(a), 1.6 + Math.sin(a * 2) * 0.4, -(R - R * Math.cos(a)));
        rig.root.rotation.y = a;
        speed = 1.6;
        if (T >= 1) mode = null;
      } else {
        rig.root.position.set(Math.sin(t * 0.4) * 0.15, 1.6 + Math.sin(t * 0.7) * 0.12, 0);
        rig.root.rotation.y = Math.sin(t * 0.3) * 0.12;
      }
      swimWave(P, spine, t, 0.55, 1.6 * speed, 0.9);
      P.apply();
      for (const f of school) {
        const a = f.ph + t * f.sp;
        f.root.position.set(Math.cos(a) * f.r, f.y + Math.sin(t * 0.5 + f.ph) * 0.3, Math.sin(a) * f.r - 3);
        f.root.rotation.y = -a - Math.PI / 2;
        for (let i = 0; i < f.bones.length; i++) {
          const b = f.root.getObjectByName(f.bones[i]);
          if (!b) continue;
          const u = i / (f.bones.length - 1);
          b.rotation.set(0, Math.sin(t * 9 + f.ph - u * TAU * 0.9) * 0.1 * (0.15 + u * u), 0);
        }
      }
    },
    dispose: () => {
      disposeGroup(g);
      xr.ghost.dispose();
    },
  };
}

// ===========================================================================
// 6. 初始全颌鱼（Entelognathus primordialis）：约 20 cm，带骨甲、有硬骨鱼式颌骨

function sculptEntelognathus() {
  const s = new Sculpt({ k: 0.1, color: "#6b7f8e", scales: 1, gloss: 0.3 });
  const N = 10;
  const pts: T3[] = Array.from({ length: N }, (_, i) => {
    const t = i / (N - 1);
    return [2.0 - t * 4.6, t > 0.75 ? (t - 0.75) * 1.2 : 0, 0];
  });
  const spine = spineBones(s, { prefix: "sp", parent: "root", points: pts });
  s.addBone("jaw", "sp0", [1.5, -0.2, 0]);
  const prof = (t: number) => {
    const h = t < 0.3 ? 0.36 + t * 0.3 : 0.45 * Math.pow(Math.max(0, 1 - (t - 0.3) / 0.75), 1.0) + 0.04;
    const w = t < 0.3 ? 0.4 - t * 0.1 : 0.37 * Math.pow(Math.max(0, 1 - (t - 0.3) / 0.72), 1.05) + 0.025;
    return { h, w, dy: t < 0.2 ? -0.03 : 0 };
  };
  loftBody(s, pts, spine, prof, 22, { k: 0.12 });
  // 腹部浅色
  s.ellipsoid([0, -0.7, 0], [3.2, 0.4, 0.8], null, { op: "paint", color: "#d8dcd6", falloff: 0.25, strength: 0.85, paints: ["color", "scales"], scales: 0.5 });
  s.ellipsoid([0, 0.75, 0], [3.2, 0.35, 0.6], null, { op: "paint", color: "#3c4c5a", falloff: 0.3, strength: 0.7 });
  // 吻部与上颌
  s.ellipsoid([1.95, -0.04, 0], [0.3, 0.26, 0.32], null, { bone: "sp0", k: 0.12 });
  s.ellipsoid([1.62, -0.19, 0], [0.5, 0.1, 0.36], null, { bone: "sp0", k: 0.06, color: "#8a9aa4" });
  // 下颌
  s.with({ bone: "jaw", color: "#9aa8b0", scales: 0.3, k: 0.05 }, () => {
    s.ellipsoid([1.72, -0.3, 0], [0.5, 0.08, 0.33], null);
    s.ellipsoid([1.4, -0.36, 0], [0.4, 0.1, 0.36], null);
  });
  // 口裂
  s.ellipsoid([2.05, -0.24, 0], [0.5, 0.025, 0.4], null, { op: "sub", k: 0.02, bone: "sp0", color: "#2a1818" });
  // 眼窝
  for (const sd of [1, -1]) s.sphere([1.82, 0.14, sd * 0.33], 0.1, { op: "sub", k: 0.04, bone: "sp0" });
  // 鳍
  const finMat = { color: "#8fa2ad", scales: 0, k: 0.04 };
  const sheet = (bone: string, pts2: T3[], th: number, widths: number[]) => {
    for (let i = 0; i < pts2.length - 1; i++) {
      const a = pts2[i], b = pts2[i + 1];
      s.cone(a, b, widths[i], widths[i + 1], { bone, ...finMat });
    }
    void th;
  };
  // 背鳍、臀鳍、尾鳍（歪尾：上叶更长）
  for (let i = 0; i < 8; i++) {
    const u = i / 7;
    const hh = 0.42 * (1 - u) + 0.04;
    s.ellipsoid([-0.25 - u * 0.75, 0.42 + hh * 0.5 - u * 0.12, 0], [0.12, hh * 0.5, 0.022], [0, 0, 0.35], { bone: "sp5", ...finMat });
    s.ellipsoid([-1.0 - u * 0.6, -0.45 - Math.sin(u * Math.PI) * 0.18, 0], [0.1, 0.1 + Math.sin(u * Math.PI) * 0.12, 0.02], [0, 0, -0.3], { bone: "sp6", ...finMat });
  }
  for (let i = 0; i < 10; i++) {
    const u = i / 9;
    s.ellipsoid([-2.0 - u * 0.8, 0.3 + u * 0.55, 0], [0.12, 0.2 * (1 - u * 0.7), 0.02], [0, 0, 0.7], { bone: "sp9", ...finMat });
    if (u < 0.6) s.ellipsoid([-2.05 - u * 0.5, 0.05 - u * 0.25, 0], [0.1, 0.16 * (1 - u), 0.02], [0, 0, -0.6], { bone: "sp9", ...finMat });
  }
  void sheet;
  // 胸鳍 / 腹鳍：成对附肢
  for (const sd of [1, -1] as const) {
    s.addBone(`pec.${sd > 0 ? "L" : "R"}`, "sp1", [1.0, -0.3, sd * 0.45]);
    s.addBone(`pel.${sd > 0 ? "L" : "R"}`, "sp5", [-0.55, -0.4, sd * 0.28]);
    for (let i = 0; i < 7; i++) {
      const u = i / 6;
      s.ellipsoid([0.95 - u * 0.55, -0.38 - u * 0.12, sd * (0.55 + u * 0.35)], [0.16, 0.02, 0.14 * (1 - u * 0.4)], [sd * 0.35, sd * 0.4, 0], { bone: `pec.${sd > 0 ? "L" : "R"}`, ...finMat });
      if (i < 5) s.ellipsoid([-0.55 - u * 0.4, -0.45 - u * 0.08, sd * (0.3 + u * 0.18)], [0.12, 0.02, 0.1 * (1 - u * 0.5)], [sd * 0.4, sd * 0.3, 0], { bone: `pel.${sd > 0 ? "L" : "R"}`, ...finMat });
    }
  }
  return { s, spine, pts };
}

/** 头甲与躯甲：刚性骨板，板与板之间有骨缝 */
function sculptArmor(skin: Sculpt, part: 0 | 1) {
  const s = new Sculpt({ k: 0.03, color: "#6e6450", scales: 1, gloss: 0.5 });
  for (const b of skin.bones.slice(1)) s.addBone(b.name, b.parent >= 0 ? skin.bones[b.parent].name : null, b.pos);
  // 头甲：一块包住头顶与两侧的拱形骨板，吻端圆钝
  const shell = (c: T3, r: T3, th: number, bone: string, cutBelow: number, cutFront: number, cutBack: number) => {
    s.with({ bone }, () => {
      s.ellipsoid(c, r, null, { k: 0.02 });
      s.ellipsoid(c, [r[0] - th, r[1] - th, r[2] - th], null, { op: "sub", k: 0.01 });
      s.box([c[0], cutBelow - 1, 0], [2, 1, 2], null, 0, { op: "sub", k: 0.03 });
      s.box([cutFront + 1, 0, 0], [1, 2, 2], null, 0, { op: "sub", k: 0.03 });
      s.box([cutBack - 1, 0, 0], [1, 2, 2], null, 0, { op: "sub", k: 0.03 });
    });
  };
  if (part === 0) shell([1.45, -0.02, 0], [0.9, 0.44, 0.47], 0.05, "sp0", -0.2, 2.32, 1.02);
  else shell([0.95, -0.02, 0], [0.6, 0.5, 0.5], 0.05, "sp1", -0.34, 1.08, 0.42);
  if (part === 0) s.with({ bone: "sp0" }, () => {
    for (const sd of [1, -1]) s.sphere([1.84, 0.13, sd * 0.4], 0.13, { op: "sub", k: 0.02 });
    // 骨缝：把甲板分成几块
    s.box([1.35, 0.3, 0], [0.006, 0.6, 0.8], null, 0, { op: "sub", k: 0.004 });
    s.box([1.6, 0.44, 0], [0.5, 0.2, 0.006], null, 0, { op: "sub", k: 0.004 });
    for (const sd of [1, -1]) s.box([1.55, 0.25, sd * 0.3], [0.6, 0.006, 0.3], [sd * 0.7, 0, 0], 0, { op: "sub", k: 0.004 });
    s.box([2.0, 0.2, 0], [0.006, 0.5, 0.8], [0, 0, 0.3], 0, { op: "sub", k: 0.004 });
  });
  if (part === 1) s.with({ bone: "sp1" }, () => {
    s.box([0.72, 0.3, 0], [0.006, 0.6, 1], null, 0, { op: "sub", k: 0.004 });
    for (const sd of [1, -1]) s.box([0.8, 0.1, sd * 0.35], [0.5, 0.006, 0.3], [sd * 0.9, 0, 0], 0, { op: "sub", k: 0.004 });
  });
  return s;
}

function skeletonEntelognathus(skin: Sculpt, pts: T3[]) {
  const specs: BoneSpec[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    for (let k = 0; k < 3; k++) {
      const u0 = k / 3, u1 = (k + 1) / 3;
      specs.push({ bone: `sp${i}`, kind: "vertebra", a: [a[0] + (b[0] - a[0]) * u0, a[1] + (b[1] - a[1]) * u0, 0], b: [a[0] + (b[0] - a[0]) * u1, a[1] + (b[1] - a[1]) * u1, 0], r: 0.045 * (1 - i / 12), tag: 3 });
    }
  }
  for (const sd of [1, -1] as const) {
    const n = sd > 0 ? "L" : "R";
    specs.push({ bone: "sp1", kind: "plate", a: [1.05, 0.1, sd * 0.3], b: [1.0, -0.3, sd * 0.42], r: 0.05, tag: 5 });
    specs.push({ bone: `pec.${n}`, kind: "shaft", a: [1.0, -0.3, sd * 0.45], b: [0.8, -0.38, sd * 0.62], r: 0.04, tag: 6 });
    for (let k = 0; k < 6; k++) specs.push({ bone: `pec.${n}`, kind: "ray", a: [0.8, -0.38, sd * 0.62], b: [0.9 - k * 0.12, -0.5, sd * (0.95 - k * 0.02)], r: 0.018, tag: 10 });
    specs.push({ bone: `pel.${n}`, kind: "plate", a: [-0.5, -0.3, sd * 0.1], b: [-0.55, -0.42, sd * 0.28], r: 0.04, tag: 5 });
    for (let k = 0; k < 4; k++) specs.push({ bone: `pel.${n}`, kind: "ray", a: [-0.55, -0.42, sd * 0.28], b: [-0.6 - k * 0.12, -0.52, sd * 0.55], r: 0.014, tag: 10 });
  }
  for (let k = 0; k < 8; k++) specs.push({ bone: "sp9", kind: "ray", a: [-2.0, 0.3, 0], b: [-2.3 - k * 0.08, 0.5 + k * 0.08 - (k > 4 ? (k - 4) * 0.25 : 0), 0], r: 0.015, tag: 10 });
  return skeletonFrom(skin, specs, (s) => {
    s.ellipsoid([1.62, 0.1, 0], [0.42, 0.26, 0.3], null, { bone: "sp0", tag: 1, k: 0.03 });
    for (const sd of [1, -1]) s.torus([1.82, 0.14, sd * 0.28], 0.1, 0.02, [Math.PI / 2, 0, 0], { bone: "sp0", tag: 1 });
    // 上颌骨（前上颌骨、上颌骨）与下颌（齿骨）
    for (const sd of [1, -1]) {
      s.chain([[1.3, -0.16, sd * 0.3], [1.8, -0.18, sd * 0.28], [2.12, -0.2, sd * 0.1]], [0.035, 0.035, 0.03], { bone: "sp0", tag: 2 });
      s.chain([[1.2, -0.32, sd * 0.28], [1.7, -0.3, sd * 0.26], [2.1, -0.28, sd * 0.08]], [0.04, 0.035, 0.03], { bone: "jaw", tag: 2 });
    }
    for (let k = 0; k < 9; k++) {
      const u = k / 8;
      for (const sd of [1, -1]) {
        s.cone([2.1 - u * 0.6, -0.2, sd * (0.1 + u * 0.18)], [2.1 - u * 0.6, -0.26, sd * (0.1 + u * 0.18)], 0.015, 0.004, { bone: "sp0", tag: 2, color: "#fff" });
        s.cone([2.08 - u * 0.6, -0.28, sd * (0.08 + u * 0.18)], [2.08 - u * 0.6, -0.22, sd * (0.08 + u * 0.18)], 0.015, 0.004, { bone: "jaw", tag: 2 });
      }
    }
    // 鳃弓：颌由最前方的鳃弓演化而来
    for (let i = 0; i < 4; i++) for (const sd of [1, -1]) s.torus([1.1 - i * 0.12, -0.12, sd * 0.1], 0.2, 0.014, [0, 0, Math.PI / 2], { bone: "sp1", tag: 10 });
  });
}

export function prepareEntelognathus() {
  const { s } = sculptEntelognathus();
  void meshAsync("entelo:skin", s.prims, { voxel: 0.016 });
  void meshAsync("entelo:armor0", sculptArmor(s, 0).prims, { voxel: 0.011 });
  void meshAsync("entelo:armor1", sculptArmor(s, 1).prims, { voxel: 0.011 });
}

export async function buildEntelognathus(): Promise<StageModel> {
  const { s, spine, pts } = sculptEntelognathus();
  const rig = newRig(s);
  const [skinD, armorD0, armorD1] = await Promise.all([
    meshAsync("entelo:skin", s.prims, { voxel: 0.016 }),
    meshAsync("entelo:armor0", sculptArmor(s, 0).prims, { voxel: 0.011 }),
    meshAsync("entelo:armor1", sculptArmor(s, 1).prims, { voxel: 0.011 }),
  ]);
  const skinMat = organicMaterial({ roughness: 0.38, clearcoat: 0.5, scaleFreq: 28, scaleAniso: [0.7, 1.25, 1], bump: 0.003, mottle: 0.2, mottleFreq: 2 });
  const skin = skinnedFrom(rig, geometryFrom(skinD), skinMat);
  const armorMat = organicMaterial({ roughness: 0.45, clearcoat: 0.3, scaleFreq: 70, bump: 0.005, mottle: 0.25, mottleFreq: 3, metalness: 0.05 });
  const armor = skinnedFrom(rig, geometryFrom(armorD0), armorMat);
  const armor2 = skinnedFrom(rig, geometryFrom(armorD1), armorMat);
  const eyeMat = eyeMaterial("#b58a2a", { sclera: "#3a3226", irisSize: 0.75, pupil: 0.5 });
  for (const sd of [1, -1]) {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.085, 20, 14), eyeMat);
    e.position.set(1.83 - 2.0, 0.14, sd * 0.3);
    e.rotation.y = sd > 0 ? 0 : Math.PI;
    rig.bones.sp0.add(e);
  }
  const g = new THREE.Group();
  g.add(rig.root);
  const xr = xrayController({ key: "entelo", rig, skins: [skin, armor, armor2], skeleton: () => skeletonEntelognathus(s, pts), voxel: 0.012, ghostColor: "#bfe4ff" });

  // 猎物：一只小虾状节肢动物
  const prey = new THREE.Group();
  const pm = new THREE.MeshStandardMaterial({ color: "#c98a6a", roughness: 0.5 });
  for (let i = 0; i < 6; i++) {
    const seg = new THREE.Mesh(new THREE.SphereGeometry(0.07 - i * 0.008, 10, 8), pm);
    seg.scale.set(1.2, 0.8, 1);
    seg.position.x = -i * 0.1;
    prey.add(seg);
  }
  g.add(prey);

  const P = new Poser(rig);
  let mode: string | null = null;
  let modeT = 0;
  const anchors = {
    jaw: anchor(rig, "jaw", [2.1, -0.34, 0.25]),
    armor: anchor(rig, "sp0", [1.5, 0.55, 0.2]),
    fin: anchor(rig, "pec.L", [0.7, -0.45, 0.9]),
  };
  return {
    group: g,
    lift: 0,
    focus: new THREE.Vector3(0, 1.8, 0),
    distance: 7.4,
    azimuth: 0.55,
    elevation: 0.1,
    anchors,
    actions: [{ id: "bite", label: "张口捕食" }],
    play: (a) => {
      if (mode) return;
      mode = a;
      modeT = 0;
    },
    activeAction: () => mode,
    metersPerUnit: 0.2 / 4.6,
    xrayLegend: [1, 2, 3, 5, 6, 10],
    setXray: (v) => xr.set(v),
    update(t, dt) {
      modeT += dt;
      let jawOpen = Math.max(0, Math.sin(t * 0.9)) * 0.12;
      let lunge = 0;
      let preyVis = false;
      if (mode === "bite") {
        const T = modeT / 2.6;
        jawOpen = keys(T, [[0, 0], [0.35, 0.55], [0.48, 0.6], [0.55, 0], [0.8, 0], [1, 0.05]]);
        lunge = keys(T, [[0, 0], [0.3, -0.2], [0.5, 0.9], [0.7, 0.6], [1, 0]]);
        preyVis = T < 0.52;
        if (T >= 1) mode = null;
      }
      rig.root.position.set(lunge, 1.8 + Math.sin(t * 0.8) * 0.1, 0);
      rig.root.rotation.y = mode ? 0 : Math.sin(t * 0.25) * 0.12;
      prey.visible = preyVis;
      prey.position.set(3.2 + Math.sin(t * 3) * 0.05, 1.7 + Math.sin(t * 5) * 0.03, 0);
      swimWave(P, spine.slice(2), t, mode ? 0.35 : 0.5, mode ? 2 : 1.1, 0.7);
      P.rot("jaw", 0, 0, -jawOpen);
      for (const sd of ["L", "R"]) P.rot(`pec.${sd}`, Math.sin(t * 2 + (sd === "L" ? 0 : 1)) * 0.15, 0, 0);
      P.apply();
    },
    dispose: () => {
      disposeGroup(g);
      xr.ghost.dispose();
    },
  };
}
