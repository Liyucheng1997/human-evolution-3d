import * as THREE from "three";
import { Sculpt } from "../sculpt/sdf";
import { meshAsync } from "../sculpt/meshPool";
import { geometryFrom, skinnedFrom, Poser, anchor, keys, Rig } from "../sculpt/rig";
import { organicMaterial, eyeMaterial, furShells, OrganicOptions, FurOptions } from "../materials";
import { StageModel, disposeGroup, rng } from "../util";
import { T3 } from "../sculpt/vec";
import { spineBones, loftBody, skeletonFrom, BoneSpec, xrayController, newRig, buildLimb } from "./kit";

const TAU = Math.PI * 2;

function whiskers(n: number, side: 1 | -1, base: T3, len: number, seed: number) {
  const rand = rng(seed);
  const geos: THREE.BufferGeometry[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / (n - 1) - 0.5) * 1.2 + (rand() - 0.5) * 0.2;
    const p0 = new THREE.Vector3(base[0] - rand() * 0.08, base[1] + a * 0.06, base[2]);
    const dir = new THREE.Vector3(0.35 + rand() * 0.3, a * 0.6 + (rand() - 0.5) * 0.2, side * (0.8 + rand() * 0.2)).normalize();
    const p1 = p0.clone().addScaledVector(dir, len * 0.5).add(new THREE.Vector3(0, -0.02, 0));
    const p2 = p0.clone().addScaledVector(dir, len * (0.8 + rand() * 0.4)).add(new THREE.Vector3(0, -0.08, 0));
    geos.push(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(p0, p1, p2), 8, 0.0035, 3));
  }
  const m = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: "#e8e0d0", roughness: 0.4 });
  for (const g of geos) m.add(new THREE.Mesh(g, mat));
  return m;
}

async function furry(key: string, s: Sculpt, rig: Rig, voxel: number, look: OrganicOptions, fur: FurOptions) {
  const [d, fd] = await Promise.all([meshAsync(`${key}:skin`, s.prims, { voxel }), meshAsync(`${key}:fur`, s.prims, { voxel: voxel * 2 })]);
  const mat = organicMaterial(look);
  const skin = skinnedFrom(rig, geometryFrom(d), mat);
  const shells = furShells(skin, look, fur, geometryFrom(fd));
  rig.root.add(shells);
  return { skin, shells };
}

// ===========================================================================
// 9. 摩尔根兽（Morganucodon）

function sculptMorganucodon() {
  const s = new Sculpt({ k: 0.08, color: "#6a4e34", fur: 1, wrinkle: 0.2 });
  const specs: BoneSpec[] = [];
  const pts: T3[] = [[1.0, 0.1, 0], [0.55, 0.14, 0], [0.05, 0.16, 0], [-0.45, 0.14, 0], [-0.9, 0.08, 0]];
  const spine = spineBones(s, { prefix: "sp", parent: "root", points: pts });
  const tailPts: T3[] = [[-1.1, 0.02, 0], [-1.5, -0.08, 0.05], [-1.9, -0.18, 0.18], [-2.3, -0.25, 0.36], [-2.65, -0.28, 0.55], [-2.95, -0.28, 0.72]];
  const tail = spineBones(s, { prefix: "tl", parent: "sp4", points: tailPts });
  s.addBone("head", "sp0", [1.12, 0.14, 0]);
  s.addBone("jaw", "head", [1.35, 0.02, 0]);
  loftBody(s, pts, spine, (t) => ({ h: 0.33 + Math.sin(t * Math.PI) * 0.08, w: 0.3 + Math.sin(t * Math.PI) * 0.1 }), 14, { k: 0.12 });
  loftBody(s, tailPts, tail, (t) => ({ h: 0.07 * (1 - t * 0.7), w: 0.07 * (1 - t * 0.7) }), 14, { k: 0.04, fur: 0.25 });
  // 头：长吻
  s.with({ bone: "head", k: 0.07 }, () => {
    s.ellipsoid([1.42, 0.18, 0], [0.34, 0.25, 0.25], null);
    s.cone([1.55, 0.12, 0], [2.05, 0.05, 0], 0.15, 0.055, { fur: 0.5 });
    s.sphere([2.08, 0.05, 0], 0.045, { color: "#3a2420", fur: 0, gloss: 0.8 });
    for (const sd of [1, -1]) {
      s.sphere([1.62, 0.26, sd * 0.17], 0.065, { op: "sub", k: 0.03 });
      s.ellipsoid([1.25, 0.36, sd * 0.18], [0.035, 0.07, 0.06], [sd * 0.4, 0, 0], { fur: 0.2, color: "#8a6a50" });
      s.sphere([2.1, 0.06, sd * 0.02], 0.012, { op: "sub", k: 0.005 });
    }
  });
  s.with({ bone: "jaw", k: 0.05, fur: 0.4, color: "#a88a68" }, () => s.cone([1.45, 0.0, 0], [2.0, 0.0, 0], 0.08, 0.035));
  s.ellipsoid([1.8, 0.04, 0], [0.3, 0.008, 0.08], null, { op: "sub", k: 0.006, bone: "head" });
  // 浅色腹部
  s.ellipsoid([0, -0.25, 0], [1.6, 0.15, 0.5], null, { op: "paint", color: "#b8a080", falloff: 0.15, strength: 0.85 });
  const skin = { color: "#6a4e34", fur: 0.9 };
  const legs = [1, -1].map((sd) => ({
    arm: buildLimb(s, specs, {
      name: "arm",
      side: sd as 1 | -1,
      parent: "sp1",
      joints: [[0.72, -0.05, sd * 0.24], [0.62, -0.28, sd * 0.3], [0.72, -0.48, sd * 0.3], [0.82, -0.52, sd * 0.3]],
      radii: [0.08, 0.055, 0.04, 0.032],
      digits: { count: 5, base: (i) => [0, 0, sd * (i - 2) * 0.022], dir: (i) => [1, -0.2, sd * (i - 2) * 0.25], len: () => 0.07, r: 0.012, claw: true, color: "#c9a890" },
      skin,
    }),
    leg: buildLimb(s, specs, {
      name: "leg",
      side: sd as 1 | -1,
      parent: "sp4",
      joints: [[-0.82, -0.05, sd * 0.22], [-0.62, -0.28, sd * 0.3], [-0.84, -0.48, sd * 0.3], [-0.68, -0.53, sd * 0.3]],
      radii: [0.11, 0.07, 0.045, 0.035],
      digits: { count: 5, base: (i) => [0, 0, sd * (i - 2) * 0.024], dir: (i) => [1, -0.15, sd * (i - 2) * 0.25], len: () => 0.08, r: 0.013, claw: true, color: "#c9a890" },
      skin,
    }),
  }));
  // 骨架：脊椎、肋骨、带骨
  const all = [...pts, ...tailPts];
  const bones = [...spine, ...tail];
  for (let i = 0; i < all.length - 1; i++) {
    for (let k = 0; k < 2; k++) {
      const a = all[i], b = all[i + 1];
      const A: T3 = [a[0] + (b[0] - a[0]) * (k / 2), a[1] + (b[1] - a[1]) * (k / 2) + 0.08, a[2] + (b[2] - a[2]) * (k / 2)];
      const B: T3 = [a[0] + (b[0] - a[0]) * ((k + 1) / 2), a[1] + (b[1] - a[1]) * ((k + 1) / 2) + 0.08, a[2] + (b[2] - a[2]) * ((k + 1) / 2)];
      specs.push({ bone: bones[i], kind: "vertebra", a: A, b: B, r: i < 4 ? 0.032 : 0.02 * (1 - (i - 4) / 8), tag: 3 });
      if (i >= 1 && i <= 2) for (const sd of [1, -1]) specs.push({ bone: bones[i], kind: "rib", a: A, b: [A[0], -0.25, sd * 0.28], r: 0.012, tag: 4, side: [0, 0, sd], down: [0, -1, 0] });
    }
  }
  for (const sd of [1, -1]) {
    specs.push({ bone: "sp1", kind: "plate", a: [0.6, 0.3, sd * 0.12], b: [0.72, -0.05, sd * 0.24], r: 0.035, tag: 5 });
    specs.push({ bone: "sp4", kind: "plate", a: [-0.6, 0.18, sd * 0.08], b: [-0.82, -0.05, sd * 0.22], r: 0.035, tag: 5 });
  }
  return { s, spine, tail, specs, legs };
}

export function prepareMorganucodon() {
  const { s } = sculptMorganucodon();
  void meshAsync("morgan:skin", s.prims, { voxel: 0.011 });
  void meshAsync("morgan:fur", s.prims, { voxel: 0.022 });
}

export async function buildMorganucodon(): Promise<StageModel> {
  const M = sculptMorganucodon();
  const { s, spine, tail } = M;
  const rig = newRig(s);
  const look: OrganicOptions = { roughness: 0.75, sheen: 0.5, sheenColor: "#a08060", mottle: 0.15, mottleFreq: 4, wrinkleFreq: 40, bump: 0.002 };
  const { skin, shells } = await furry("morgan", s, rig, 0.011, look, { shells: 16, length: 0.07, density: 110, comb: [-0.9, -0.3, 0], rootDark: 0.4, tipLight: 1.3, thickness: 0.8 });
  const eyeMat = eyeMaterial("#140c08", { sclera: "#1a120c", irisSize: 0.9, pupil: 0.8 });
  for (const sd of [1, -1] as const) {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.058, 20, 14), eyeMat);
    e.position.set(1.62 - 1.12, 0.26 - 0.14, sd * 0.15);
    e.rotation.y = sd > 0 ? 0.3 : Math.PI - 0.3;
    rig.bones.head.add(e);
    const w = whiskers(9, sd, [1.95 - 1.12, 0.08 - 0.14, sd * 0.05], 0.55, sd > 0 ? 3 : 4);
    rig.bones.head.add(w);
  }
  const g = new THREE.Group();
  g.add(rig.root);
  rig.root.position.y = 0.6;
  // 甲虫
  const beetle = new THREE.Group();
  const bm = new THREE.MeshPhysicalMaterial({ color: "#1d2a1a", roughness: 0.25, metalness: 0.3, clearcoat: 1, iridescence: 0.6 });
  const shellB = new THREE.Mesh(new THREE.SphereGeometry(0.12, 18, 12), bm);
  shellB.scale.set(1.4, 0.7, 1);
  beetle.add(shellB);
  const legM = new THREE.MeshStandardMaterial({ color: "#111" });
  for (let k = 0; k < 3; k++)
    for (const sd of [1, -1]) {
      const l = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.18), legM);
      l.position.set(-0.08 + k * 0.08, -0.04, sd * 0.1);
      l.rotation.x = sd * 1.1;
      beetle.add(l);
    }
  beetle.position.set(3.2, 0.06, 0.6);
  g.add(beetle);

  const xr = xrayController({
    key: "morgan",
    rig,
    skins: [skin],
    hide: [shells],
    voxel: 0.008,
    ghostColor: "#ffe0c0",
    skeleton: () =>
      skeletonFrom(s, M.specs, (k) => {
        k.ellipsoid([1.4, 0.17, 0], [0.3, 0.16, 0.18], null, { bone: "head", tag: 1, k: 0.03 });
        k.cone([1.55, 0.12, 0], [2.0, 0.05, 0], 0.1, 0.035, { bone: "head", tag: 1, k: 0.03 });
        for (const sd of [1, -1]) {
          k.torus([1.62, 0.25, sd * 0.13], 0.06, 0.012, [Math.PI / 2, 0, 0], { bone: "head", tag: 1 });
          // 齿骨：哺乳类下颌只剩这一块骨头，与鳞骨形成新的颌关节
          k.chain([[1.32, 0.1, sd * 0.1], [1.4, 0.0, sd * 0.1], [1.7, -0.01, sd * 0.07], [2.0, 0.0, sd * 0.02]], [0.022, 0.022, 0.02, 0.014], { bone: "jaw", tag: 2 });
          // 中耳听小骨：由原来的颌关节骨转化而来（放大显示）
          k.sphere([1.28, 0.08, sd * 0.16], 0.026, { bone: "head", tag: 11 });
          k.sphere([1.24, 0.06, sd * 0.19], 0.02, { bone: "head", tag: 11 });
          k.cone([1.24, 0.06, sd * 0.19], [1.2, 0.05, sd * 0.23], 0.012, 0.008, { bone: "head", tag: 11 });
        }
        for (let i = 0; i < 7; i++) for (const sd of [1, -1]) k.cone([1.95 - i * 0.07, 0.04, sd * 0.04], [1.95 - i * 0.07, -0.01, sd * 0.045], 0.012, 0.005, { bone: "jaw", tag: 2 });
      }),
  });
  const P = new Poser(rig);
  let mode: string | null = null;
  let modeT = 0;
  let ph = 0, pathA = 0;
  const anchors = {
    ear: anchor(rig, "head", [1.26, 0.45, 0.22]),
    nose: anchor(rig, "head", [2.08, 0.1, 0.06]),
    fur: anchor(rig, "sp2", [0.05, 0.55, 0.2]),
  };
  const legNames = ["L", "R"];
  return {
    group: g,
    lift: 0,
    focus: new THREE.Vector3(0.6, 0.55, 0.2),
    distance: 6,
    azimuth: 0.45,
    elevation: 0.2,
    anchors,
    actions: [
      { id: "pounce", label: "扑捉甲虫" },
      { id: "run", label: "奔跑一圈" },
    ],
    play: (a) => {
      if (mode) return;
      mode = a;
      modeT = 0;
      pathA = 0;
    },
    activeAction: () => mode,
    follow: rig.root,
    metersPerUnit: 0.1 / 3.1,
    xrayLegend: [1, 2, 3, 4, 5, 6, 7, 8, 9, 11],
    setXray: (v) => xr.set(v),
    update(t, dt) {
      modeT += dt;
      let run = 0;
      let lunge = 0;
      let headDown = 0;
      beetle.visible = true;
      beetle.position.set(3.2 + Math.sin(t * 0.7) * 0.3, 0.06, 0.6 + Math.cos(t * 0.5) * 0.2);
      beetle.rotation.y = t * 0.6;
      if (mode === "run") {
        run = 1;
        ph = (ph + dt * 2.6) % 1;
        pathA += dt * 0.55;
        const R = 2.4;
        rig.root.position.set(R * Math.sin(pathA), 0.6, -(R - R * Math.cos(pathA)));
        rig.root.rotation.y = pathA;
        if (pathA >= TAU) mode = null;
      } else if (mode === "pounce") {
        const k = modeT / 2.2;
        lunge = keys(k, [[0, 0], [0.25, -0.15], [0.45, 1.8], [0.75, 1.8], [1, 0]]);
        headDown = keys(k, [[0, 0], [0.4, 0], [0.5, 0.45], [0.75, 0.3], [1, 0]]);
        rig.root.position.set(lunge, 0.6 + Math.max(0, Math.sin(Math.min(1, Math.max(0, (k - 0.25) / 0.25)) * Math.PI)) * 0.3, lunge * 0.3);
        rig.root.rotation.y = -0.18 * Math.min(1, lunge);
        beetle.visible = k < 0.5;
        if (k >= 1) mode = null;
      } else {
        rig.root.position.set(0, 0.6, 0);
        rig.root.rotation.y = 0;
      }
      // 小型哺乳动物的快速呼吸与嗅探
      P.rot("sp1", 0, 0, Math.sin(t * 9) * 0.012);
      P.rot("head", Math.sin(t * 0.4) * 0.1, Math.sin(t * 0.6) * 0.35 * (1 - run), -headDown + Math.sin(t * 13) * 0.02 * (1 - run));
      tail.forEach((b, i) => P.rot(b, 0, Math.sin(t * 1.5 - i * 0.5) * 0.08, run ? 0.05 : -0.03));
      if (run) {
        spine.forEach((b, i) => P.rot(b, 0, 0, Math.sin(ph * TAU * 2 + i) * 0.06));
        for (const S of legNames) {
          const o = S === "L" ? 0 : 0.5;
          const a = Math.sin((ph + o) * TAU), c = Math.cos((ph + o) * TAU);
          P.rot(`armU.${S}`, 0, 0, a * 0.6);
          P.rot(`armL.${S}`, 0, 0, Math.max(0, c) * 0.6);
          P.rot(`legU.${S}`, 0, 0, -a * 0.6);
          P.rot(`legL.${S}`, 0, 0, -Math.max(0, -c) * 0.7);
        }
      }
      P.apply();
    },
    dispose: () => {
      disposeGroup(g);
      xr.ghost.dispose();
    },
  };
}

// ===========================================================================
// 10. 阿喀琉斯基猴（Archicebus achilles）：蹲在树枝上，面朝观众

function sculptArchicebus() {
  const s = new Sculpt({ k: 0.08, color: "#7a5a3a", fur: 1, wrinkle: 0.2 });
  const specs: BoneSpec[] = [];
  s.addBone("hips", "root", [0, 0.45, -0.05]);
  s.addBone("spine", "hips", [0, 0.85, 0.0]);
  s.addBone("chest", "spine", [0, 1.2, 0.05]);
  s.addBone("neck", "chest", [0, 1.52, 0.1]);
  s.addBone("head", "neck", [0, 1.68, 0.12]);
  // 躯干
  s.with({ k: 0.12 }, () => {
    s.ellipsoid([0, 0.55, -0.05], [0.34, 0.3, 0.3], null, { bone: "hips" });
    s.ellipsoid([0, 0.92, 0.0], [0.33, 0.34, 0.28], [0.15, 0, 0], { bone: "spine" });
    s.ellipsoid([0, 1.3, 0.05], [0.32, 0.26, 0.26], [0.2, 0, 0], { bone: "chest" });
    s.cone([0, 1.4, 0.07], [0, 1.66, 0.12], 0.16, 0.14, { bone: "neck" });
  });
  s.ellipsoid([0, 1.0, 0.3], [0.25, 0.45, 0.1], null, { op: "paint", color: "#c8ae88", falloff: 0.12, strength: 0.8 });
  // 头：圆颅、短吻、朝前的大眼
  s.with({ bone: "head", k: 0.06 }, () => {
    s.sphere([0, 1.85, 0.1], 0.3);
    s.ellipsoid([0, 1.76, 0.33], [0.17, 0.12, 0.13], null, { fur: 0.4 });
    s.sphere([0, 1.76, 0.45], 0.035, { color: "#2a1a14", fur: 0, gloss: 0.8 });
    for (const sd of [1, -1]) {
      s.sphere([sd * 0.12, 1.9, 0.33], 0.085, { op: "sub", k: 0.03 });
      s.ellipsoid([sd * 0.12, 1.9, 0.3], [0.13, 0.13, 0.08], null, { op: "paint", color: "#4a3424", fur: 0.3, falloff: 0.04, paints: ["color", "fur"] });
      // 圆耳
      s.ellipsoid([sd * 0.26, 2.06, 0.0], [0.06, 0.11, 0.1], [0, 0, sd * -0.5], { fur: 0.2, color: "#8a6a4c" });
      s.ellipsoid([sd * 0.28, 2.07, 0.03], [0.03, 0.08, 0.07], [0, 0, sd * -0.5], { op: "sub", k: 0.02 });
    }
    s.ellipsoid([0, 1.68, 0.38], [0.07, 0.006, 0.05], null, { op: "sub", k: 0.005 });
  });
  const skin = { color: "#7a5a3a", fur: 0.9 };
  // 前肢：手握住面前的树枝
  const arms = [1, -1].map((sd) =>
    buildLimb(s, specs, {
      name: "arm",
      side: sd as 1 | -1,
      parent: "chest",
      joints: [[sd * 0.25, 1.35, 0.05], [sd * 0.36, 0.92, 0.26], [sd * 0.26, 0.42, 0.34], [sd * 0.24, 0.3, 0.38]],
      radii: [0.08, 0.06, 0.045, 0.04],
      digits: { count: 5, base: (i) => [sd * (i - 2) * 0.025, 0, 0], dir: (i) => (i === 0 ? [-sd * 0.5, -0.4, -0.6] : [sd * (i - 2) * 0.08, -0.6, 0.15]), len: (i) => (i === 0 ? 0.1 : 0.14), r: 0.018, nail: true, color: "#9a7a60" },
      skin,
    }),
  );
  // 后肢：长腿折叠，脚抓住树枝
  const legs = [1, -1].map((sd) =>
    buildLimb(s, specs, {
      name: "leg",
      side: sd as 1 | -1,
      parent: "hips",
      joints: [[sd * 0.2, 0.45, -0.05], [sd * 0.34, 0.75, 0.42], [sd * 0.34, 0.14, 0.18], [sd * 0.34, 0.06, 0.4]],
      radii: [0.12, 0.08, 0.055, 0.045],
      digits: { count: 5, base: (i) => [sd * (i - 2) * 0.03, 0, 0], dir: (i) => (i === 0 ? [-sd * 0.6, -0.5, -0.3] : [sd * (i - 2) * 0.1, -0.7, 0.2]), len: (i) => (i === 0 ? 0.12 : 0.16), r: 0.02, nail: true, color: "#9a7a60" },
      skin,
    }),
  );
  // 长尾：垂在树枝后方
  const tailPts: T3[] = [[0, 0.35, -0.3], [0, 0.1, -0.45], [0.05, -0.3, -0.5], [0.12, -0.75, -0.45], [0.2, -1.2, -0.35], [0.3, -1.6, -0.2], [0.42, -1.95, 0.0]];
  const tail = spineBones(s, { prefix: "tl", parent: "hips", points: tailPts });
  loftBody(s, tailPts, tail, (t) => ({ h: 0.06 * (1 - t * 0.5), w: 0.06 * (1 - t * 0.5) }), 18, { k: 0.04, fur: 1 });
  for (let i = 0; i < tailPts.length - 1; i++) specs.push({ bone: tail[i], kind: "vertebra", a: tailPts[i], b: tailPts[i + 1], r: 0.018, tag: 3 });
  const sp: T3[] = [[0, 0.5, -0.12], [0, 0.85, -0.1], [0, 1.2, -0.05], [0, 1.52, 0.05], [0, 1.72, 0.05]];
  const sb = ["hips", "spine", "chest", "neck", "neck"];
  for (let i = 0; i < sp.length - 1; i++) specs.push({ bone: sb[i], kind: "vertebra", a: sp[i], b: sp[i + 1], r: 0.03, tag: 3 });
  for (let i = 0; i < 5; i++) for (const sd of [1, -1]) specs.push({ bone: "chest", kind: "rib", a: [0, 1.35 - i * 0.07, -0.08], b: [sd * 0.2, 1.15 - i * 0.07, 0.18], r: 0.012, tag: 4, side: [sd, 0, 0], down: [0, -0.3, 1] });
  for (const sd of [1, -1]) {
    specs.push({ bone: "chest", kind: "plate", a: [sd * 0.1, 1.3, -0.18], b: [sd * 0.25, 1.35, 0.05], r: 0.03, tag: 5 });
    specs.push({ bone: "hips", kind: "plate", a: [sd * 0.08, 0.6, -0.15], b: [sd * 0.2, 0.45, -0.05], r: 0.035, tag: 5 });
  }
  return { s, specs, arms, legs, tail };
}

export function prepareArchicebus() {
  const { s } = sculptArchicebus();
  void meshAsync("archi:skin", s.prims, { voxel: 0.011 });
  void meshAsync("archi:fur", s.prims, { voxel: 0.022 });
}

export async function buildArchicebus(): Promise<StageModel> {
  const A = sculptArchicebus();
  const { s, tail } = A;
  const rig = newRig(s);
  const look: OrganicOptions = { roughness: 0.75, sheen: 0.5, sheenColor: "#b08a60", mottle: 0.15, mottleFreq: 4, wrinkleFreq: 40, bump: 0.002 };
  const { skin, shells } = await furry("archi", s, rig, 0.011, look, { shells: 16, length: 0.075, density: 100, comb: [0, -0.8, -0.3], rootDark: 0.4, tipLight: 1.35, thickness: 0.8 });
  const eyeMat = eyeMaterial("#8a5a1a", { sclera: "#2a1a10", irisSize: 0.78, pupil: 0.45 });
  const eyes: THREE.Mesh[] = [];
  for (const sd of [1, -1]) {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.07, 24, 16), eyeMat);
    e.position.set(sd * 0.12, 1.9 - 1.68, 0.31 - 0.12);
    rig.bones.head.add(e);
    eyes.push(e);
  }
  const g = new THREE.Group();
  g.add(rig.root);
  const xr = xrayController({
    key: "archi",
    rig,
    skins: [skin],
    hide: [shells],
    voxel: 0.008,
    ghostColor: "#ffe0c0",
    skeleton: () =>
      skeletonFrom(s, A.specs, (k) => {
        k.sphere([0, 1.86, 0.08], 0.24, { bone: "head", tag: 1, k: 0.03 });
        k.ellipsoid([0, 1.75, 0.3], [0.12, 0.09, 0.1], null, { bone: "head", tag: 1, k: 0.03 });
        for (const sd of [1, -1]) {
          k.torus([sd * 0.12, 1.9, 0.3], 0.1, 0.015, null, { bone: "head", tag: 1 });
          k.chain([[sd * 0.16, 1.8, 0.05], [sd * 0.14, 1.66, 0.15], [sd * 0.05, 1.66, 0.36]], [0.02, 0.02, 0.018], { bone: "head", tag: 2 });
        }
      }),
  });
  const P = new Poser(rig);
  let mode: string | null = null;
  let modeT = 0;
  const bug = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), new THREE.MeshBasicMaterial({ color: "#fff6c0" }));
  g.add(bug);
  // 蹲坐的树枝与跳跃的目标树枝
  const bark = new THREE.MeshStandardMaterial({ color: "#5a4632", roughness: 0.95 });
  const branch = (pts: THREE.Vector3[], r: number) => {
    const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, r, 14), bark);
    m.castShadow = m.receiveShadow = true;
    g.add(m);
  };
  branch([new THREE.Vector3(-5, -0.4, 0.5), new THREE.Vector3(-1.5, 0.02, 0.28), new THREE.Vector3(0, 0.08, 0.22), new THREE.Vector3(1.4, 0.12, 0.3), new THREE.Vector3(2.4, -0.1, 0.6)], 0.15);
  branch([new THREE.Vector3(2.2, 0.4, -2), new THREE.Vector3(3.4, 0.6, 0.22), new THREE.Vector3(4.2, 0.9, 2.5)], 0.12);
  const anchors = {
    eyes: anchor(rig, "head", [0.2, 1.95, 0.4]),
    hand: anchor(rig, "armH.R", [-0.24, 0.45, 0.4]),
    tail: anchor(rig, "tl4", [0.25, -1.1, -0.3]),
  };
  return {
    group: g,
    lift: 0,
    focus: new THREE.Vector3(0.3, 0.8, 0),
    distance: 6.2,
    azimuth: 0.4,
    elevation: 0.15,
    anchors,
    actions: [
      { id: "leap", label: "跃向另一根树枝" },
      { id: "catch", label: "伸手抓虫" },
    ],
    play: (a) => {
      if (mode) return;
      mode = a;
      modeT = 0;
    },
    activeAction: () => mode,
    follow: rig.root,
    metersPerUnit: 0.07 / 1.6,
    xrayLegend: [1, 2, 3, 4, 5, 6, 7, 8, 9],
    setXray: (v) => xr.set(v),
    update(t, dt) {
      modeT += dt;
      let crouch = 0, stretch = 0, reach = 0;
      rig.root.position.set(0, 0, 0);
      rig.root.rotation.y = 0;
      bug.position.set(0.6 + Math.sin(t * 1.9) * 0.5, 2.3 + Math.sin(t * 3.3) * 0.2, 0.8 + Math.cos(t * 1.4) * 0.4);
      bug.visible = true;
      if (mode === "leap") {
        const k = modeT / 3.2;
        crouch = keys(k, [[0, 0], [0.15, 1], [0.22, 0], [0.8, 0], [0.9, 0.6], [1, 0]]);
        stretch = keys(k, [[0, 0], [0.2, 0], [0.26, 1], [0.44, 1], [0.5, 0], [0.56, 0], [0.62, 1], [0.78, 1], [0.84, 0]]);
        // 跳到 x=3.4 的另一根树枝，再跳回来
        const go = keys(k, [[0, 0], [0.22, 0], [0.46, 1], [0.58, 1], [0.82, 0]]);
        const arc = Math.sin(Math.PI * (k < 0.52 ? THREE.MathUtils.clamp((k - 0.22) / 0.24, 0, 1) : THREE.MathUtils.clamp((k - 0.58) / 0.24, 0, 1)));
        rig.root.position.set(go * 3.4, go * 0.5 + arc * 1.1, 0);
        rig.root.rotation.y = k < 0.52 ? -0.9 * Math.min(1, stretch + go * 0) : 0.9 * stretch;
        if (k >= 1) mode = null;
      } else if (mode === "catch") {
        const k = modeT / 2;
        reach = keys(k, [[0, 0], [0.3, 1], [0.5, 1], [0.7, 0.3], [1, 0]]);
        bug.position.lerp(new THREE.Vector3(-0.25, 1.9, 0.9), Math.min(1, reach * 1.2));
        bug.visible = k < 0.55;
        if (k >= 1) mode = null;
      }
      const br = Math.sin(t * 4.5) * 0.01;
      P.rot("hips", 0.18, 0, 0);
      P.rot("neck", -0.3, 0, 0);
      P.rot("chest", br + reach * -0.2, 0, 0);
      P.rot("spine", crouch * 0.3 - stretch * 0.5, 0, 0);
      P.rot("head", Math.sin(t * 0.7) * 0.08, Math.sin(t * 0.45) * 0.5 * (1 - stretch), Math.sin(t * 0.33) * 0.12);
      P.move("hips", 0, -crouch * 0.12, 0);
      for (const [S, sg] of [["L", 1], ["R", -1]] as const) {
        P.rot(`legU.${S}`, crouch * -0.3 + stretch * 1.5, 0, 0);
        P.rot(`legL.${S}`, crouch * 0.4 - stretch * 1.4, 0, 0);
        P.rot(`armU.${S}`, -stretch * 1.8 - (S === "R" ? reach * 1.9 : 0), 0, sg * stretch * 0.2);
        P.rot(`armL.${S}`, stretch * 0.4 + (S === "R" ? reach * 0.6 : 0), 0, 0);
      }
      tail.forEach((b, i) => P.rot(b, Math.sin(t * 0.9 - i * 0.6) * 0.06 - stretch * 0.25, 0, Math.sin(t * 0.7 - i * 0.4) * 0.05));
      P.apply();
      void eyes;
    },
    dispose: () => {
      disposeGroup(g);
      xr.ghost.dispose();
    },
  };
}
