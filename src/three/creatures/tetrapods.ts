import * as THREE from "three";
import { Sculpt } from "../sculpt/sdf";
import { meshAsync } from "../sculpt/meshPool";
import { geometryFrom, skinnedFrom, Poser, anchor, keys } from "../sculpt/rig";
import { organicMaterial, eyeMaterial } from "../materials";
import { StageModel, disposeGroup } from "../util";
import { T3 } from "../sculpt/vec";
import { spineBones, loftBody, skeletonFrom, BoneSpec, xrayController, newRig, swimWave, buildLimb, sprawlGait } from "./kit";

const TAU = Math.PI * 2;

// ===========================================================================
// 7. 提塔利克鱼（Tiktaalik roseae）

function sculptTiktaalik() {
  const s = new Sculpt({ k: 0.12, color: "#6d6a3c", scales: 1, gloss: 0.25 });
  const specs: BoneSpec[] = [];
  const pts: T3[] = [[1.7, 0, 0], [1.2, 0, 0], [0.65, 0, 0], [0.1, 0, 0], [-0.45, 0.02, 0], [-1.0, 0.04, 0], [-1.5, 0.06, 0], [-2.0, 0.08, 0], [-2.45, 0.1, 0], [-2.9, 0.12, 0]];
  const spine = spineBones(s, { prefix: "sp", parent: "root", points: pts });
  s.addBone("head", "sp0", [1.75, 0.02, 0]);
  s.addBone("jaw", "head", [1.9, -0.1, 0]);
  const prof = (t: number) => ({
    h: 0.3 * Math.pow(Math.max(0.02, 1 - t), 0.55) + 0.02,
    w: (t < 0.15 ? 0.46 + t * 0.4 : 0.52 * Math.pow(Math.max(0, 1 - (t - 0.15) / 0.9), 0.85)) + 0.03,
  });
  loftBody(s, pts, spine, prof, 26, { k: 0.14 });
  // 腹部与背部配色、斑块
  s.ellipsoid([0, -0.45, 0], [3.5, 0.3, 1.0], null, { op: "paint", color: "#c9c08a", falloff: 0.2, strength: 0.9, paints: ["color", "scales"], scales: 0.4 });
  s.ellipsoid([0, 0.5, 0], [3.5, 0.3, 0.6], null, { op: "paint", color: "#4a4a28", falloff: 0.25, strength: 0.6 });
  for (let i = 0; i < 9; i++) {
    const x = 1.2 - i * 0.45;
    for (const sd of [1, -1]) s.ellipsoid([x, 0.18, sd * 0.3], [0.12, 0.08, 0.14], null, { op: "paint", color: "#3a3a1e", falloff: 0.06, strength: 0.7 });
  }
  // 扁平三角形的头
  s.with({ bone: "head", k: 0.08 }, () => {
    s.ellipsoid([2.05, 0.02, 0], [0.55, 0.19, 0.46], null);
    s.ellipsoid([2.45, -0.01, 0], [0.38, 0.13, 0.3], null);
    s.ellipsoid([2.78, -0.03, 0], [0.16, 0.1, 0.19], null);
    // 头顶的眼睛与眉棱
    for (const sd of [1, -1]) {
      s.ellipsoid([2.1, 0.19, sd * 0.2], [0.13, 0.08, 0.1], null, { k: 0.05 });
      s.sphere([2.1, 0.23, sd * 0.2], 0.075, { op: "sub", k: 0.02 });
      // 气孔（喷水孔）
      s.ellipsoid([1.78, 0.16, sd * 0.22], [0.06, 0.02, 0.02], [0, sd * 0.4, 0], { op: "sub", k: 0.01, color: "#1e1a10" });
      // 鼻孔
      s.sphere([2.85, 0.03, sd * 0.1], 0.022, { op: "sub", k: 0.01 });
    }
  });
  s.with({ bone: "jaw", k: 0.06, color: "#b9b078" }, () => {
    s.ellipsoid([2.25, -0.13, 0], [0.62, 0.07, 0.38], null);
  });
  s.ellipsoid([2.4, -0.09, 0], [0.62, 0.012, 0.42], null, { op: "sub", k: 0.01, bone: "head", color: "#2a2014" });
  // 胸鳍：有肱骨、桡骨尺骨、腕骨的“鳍肢”
  const finSkin = { color: "#7f7a48", scales: 0.6 };
  const pec = [1, -1].map((sd) =>
    buildLimb(s, specs, {
      name: "pec",
      side: sd as 1 | -1,
      parent: "sp1",
      joints: [[1.2, -0.12, sd * 0.42], [1.35, -0.28, sd * 0.78], [1.55, -0.38, sd * 1.02], [1.72, -0.42, sd * 1.14]],
      radii: [0.13, 0.1, 0.08, 0.06],
      digits: {
        count: 8,
        base: () => [0, 0, 0],
        dir: (i) => [Math.cos(-0.9 + i * 0.26) * 1, -0.08, sd * Math.sin(-0.9 + i * 0.26) + sd * 0.6],
        len: (i) => 0.34 - Math.abs(i - 3.5) * 0.03,
        r: 0.022,
        color: "#8a8458",
      },
      skin: finSkin,
    }),
  );
  // 鳍条之间的蹼
  for (const sd of [1, -1]) {
    for (let i = 0; i < 6; i++) {
      const a = -0.8 + i * 0.3;
      s.ellipsoid([1.72 + Math.cos(a) * 0.16, -0.42, sd * (1.14 + Math.sin(a) * 0.16 + 0.12)], [0.2, 0.018, 0.1], [0, -a * sd, 0], { bone: `pecH.${sd > 0 ? "L" : "R"}`, k: 0.05, color: "#9a9468", scales: 0 });
    }
  }
  const pel = [1, -1].map((sd) =>
    buildLimb(s, specs, {
      name: "pel",
      side: sd as 1 | -1,
      parent: "sp5",
      joints: [[-0.95, -0.12, sd * 0.3], [-1.02, -0.22, sd * 0.52], [-1.12, -0.28, sd * 0.68], [-1.22, -0.3, sd * 0.76]],
      radii: [0.085, 0.065, 0.05, 0.04],
      digits: { count: 6, base: () => [0, 0, 0], dir: (i) => [-0.4 + i * 0.1, -0.05, sd * 0.8], len: () => 0.2, r: 0.016, color: "#8a8458" },
      skin: finSkin,
    }),
  );
  // 尾鳍褶
  for (let i = 0; i < 10; i++) {
    const u = i / 9;
    const x = -1.6 - u * 1.4;
    const bone = spine[Math.min(9, 6 + Math.round(u * 3))];
    s.ellipsoid([x, 0.24 + Math.sin(u * Math.PI) * 0.12, 0], [0.18, 0.1 + Math.sin(u * Math.PI) * 0.12, 0.025], null, { bone, k: 0.05, color: "#8a845a", scales: 0 });
    s.ellipsoid([x, -0.12 - Math.sin(u * Math.PI) * 0.1, 0], [0.18, 0.08 + Math.sin(u * Math.PI) * 0.1, 0.025], null, { bone, k: 0.05, color: "#8a845a", scales: 0 });
  }
  // 骨架规格：脊椎、粗壮的肋骨、肩带
  for (let i = 0; i < pts.length - 1; i++) {
    for (let k = 0; k < 2; k++) {
      const a = pts[i], b = pts[i + 1];
      const x0 = a[0] + (b[0] - a[0]) * (k / 2), x1 = a[0] + (b[0] - a[0]) * ((k + 1) / 2);
      specs.push({ bone: spine[i], kind: "vertebra", a: [x0, a[1] + 0.05, 0], b: [x1, a[1] + 0.05, 0], r: 0.05 * (1 - i / 12), tag: 3 });
      if (i >= 1 && i <= 4) for (const sd of [1, -1]) specs.push({ bone: spine[i], kind: "rib", a: [x0, 0.05, sd * 0.04], b: [x0 - 0.1, -0.35, sd * 0.4], r: 0.022, tag: 4, side: [0, 0, sd], down: [0, -1, 0] });
    }
  }
  for (const sd of [1, -1]) specs.push({ bone: "sp1", kind: "plate", a: [1.35, 0.15, sd * 0.3], b: [1.2, -0.15, sd * 0.42], r: 0.06, tag: 5 });
  for (const sd of [1, -1]) specs.push({ bone: "sp5", kind: "plate", a: [-0.9, 0.0, sd * 0.1], b: [-0.95, -0.12, sd * 0.3], r: 0.05, tag: 5 });
  return { s, spine, pts, specs, pec, pel };
}

export function prepareTiktaalik() {
  const { s } = sculptTiktaalik();
  void meshAsync("tik:skin", s.prims, { voxel: 0.016 });
}

export async function buildTiktaalik(): Promise<StageModel> {
  const T = sculptTiktaalik();
  const { s, spine } = T;
  const rig = newRig(s);
  const d = await meshAsync("tik:skin", s.prims, { voxel: 0.016 });
  const mat = organicMaterial({ roughness: 0.42, clearcoat: 0.55, clearcoatRoughness: 0.25, scaleFreq: 26, scaleAniso: [0.75, 1.3, 1.05], bump: 0.004, mottle: 0.2, mottleFreq: 1.6 });
  const skin = skinnedFrom(rig, geometryFrom(d), mat);
  const eyeMat = eyeMaterial("#b89a3a", { sclera: "#3a3424", irisSize: 0.7, pupil: 0.5 });
  for (const sd of [1, -1]) {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.07, 20, 14), eyeMat);
    e.position.set(2.1 - 1.75, 0.2, sd * 0.2);
    e.rotation.set(-0.9, sd > 0 ? 0.3 : Math.PI - 0.3, 0);
    rig.bones.head.add(e);
  }
  const g = new THREE.Group();
  g.add(rig.root);
  rig.root.position.y = 0.42;
  const xr = xrayController({
    key: "tik",
    rig,
    skins: [skin],
    voxel: 0.014,
    skeleton: () =>
      skeletonFrom(s, T.specs, (k) => {
        k.ellipsoid([2.15, 0.02, 0], [0.62, 0.12, 0.38], null, { bone: "head", tag: 1, k: 0.04 });
        for (const sd of [1, -1]) k.torus([2.1, 0.14, sd * 0.2], 0.07, 0.015, [Math.PI / 2, 0, 0], { bone: "head", tag: 1 });
        for (const sd of [1, -1]) k.chain([[1.8, -0.12, sd * 0.33], [2.4, -0.13, sd * 0.25], [2.85, -0.12, sd * 0.05]], [0.04, 0.035, 0.03], { bone: "jaw", tag: 2 });
      }),
  });
  const P = new Poser(rig);
  let mode: string | null = null;
  let modeT = 0;
  const anchors = {
    head: anchor(rig, "head", [2.3, 0.3, 0.25]),
    fin: anchor(rig, "pecL.L", [1.4, -0.3, 0.9]),
    ribs: anchor(rig, "sp3", [0.3, 0.35, 0.45]),
  };
  return {
    group: g,
    lift: 0,
    focus: new THREE.Vector3(0.2, 0.5, 0),
    distance: 7.6,
    azimuth: 0.62,
    elevation: 0.3,
    anchors,
    actions: [
      { id: "pushup", label: "用鳍肢撑起身体" },
      { id: "breathe", label: "探出水面呼吸" },
    ],
    play: (a) => {
      if (mode) return;
      mode = a;
      modeT = 0;
    },
    activeAction: () => mode,
    metersPerUnit: 2.7 / 5.8,
    xrayLegend: [1, 2, 3, 4, 5, 6, 7, 8, 9],
    setXray: (v) => xr.set(v),
    update(t, dt) {
      modeT += dt;
      let push = 0.15 + Math.sin(t * 0.6) * 0.05;
      let headUp = Math.max(0, Math.sin(t * 0.35)) * 0.12;
      let gulp = 0;
      if (mode === "pushup") {
        const k = modeT / 4;
        push = keys(k, [[0, 0.15], [0.3, 1], [0.7, 1], [1, 0.15]]);
        if (k >= 1) mode = null;
      } else if (mode === "breathe") {
        const k = modeT / 4.5;
        push = keys(k, [[0, 0.15], [0.25, 0.7], [0.75, 0.7], [1, 0.15]]);
        headUp = keys(k, [[0, 0.1], [0.3, 0.55], [0.7, 0.55], [1, 0.1]]);
        gulp = keys(k, [[0, 0], [0.35, 0], [0.45, 0.35], [0.55, 0], [0.6, 0.3], [0.7, 0], [1, 0]]);
        if (k >= 1) mode = null;
      }
      swimWave(P, spine.slice(3), t, 0.12, 0.35, 0.6);
      // 前半身被鳍肢撑起
      P.rot("sp1", 0, 0, push * 0.12);
      P.rot("sp2", 0, 0, push * 0.1);
      P.rot("sp3", 0, 0, -push * 0.05);
      rig.root.position.y = 0.42 + push * 0.12;
      for (const sd of ["L", "R"]) {
        const sg = sd === "L" ? 1 : -1;
        P.rot(`pecU.${sd}`, sg * push * 0.55, 0, 0);
        P.rot(`pecL.${sd}`, -sg * push * 0.2, 0, 0);
        P.rot(`pecH.${sd}`, -sg * push * 0.3, 0, 0);
      }
      P.rot("head", 0, Math.sin(t * 0.5) * 0.18, headUp);
      P.rot("jaw", 0, 0, -gulp - Math.max(0, Math.sin(t * 0.9)) * 0.03);
      P.apply();
    },
    dispose: () => {
      disposeGroup(g);
      xr.ghost.dispose();
    },
  };
}

// ===========================================================================
// 8. 林蜥（Hylonomus lyelli）+ 羊膜卵剖面

function sculptHylonomus() {
  const s = new Sculpt({ k: 0.05, color: "#6b5a38", scales: 1, gloss: 0.2 });
  const specs: BoneSpec[] = [];
  const pts: T3[] = [[1.45, 0.02, 0], [1.05, 0, 0], [0.6, 0, 0], [0.15, 0, 0], [-0.3, 0, 0], [-0.8, -0.02, 0.05], [-1.35, -0.05, 0.2], [-1.9, -0.08, 0.42], [-2.4, -0.1, 0.6], [-2.9, -0.11, 0.66], [-3.35, -0.12, 0.58]];
  const spine = spineBones(s, { prefix: "sp", parent: "root", points: pts });
  s.addBone("head", "sp0", [1.5, 0.02, 0]);
  s.addBone("jaw", "head", [1.62, -0.06, 0]);
  const prof = (t: number) => {
    const body = t < 0.4 ? 0.2 + Math.sin(Math.min(1, t / 0.4) * Math.PI) * 0.06 : 0.2 * Math.pow(Math.max(0, 1 - (t - 0.4) / 0.62), 1.1) + 0.012;
    return { h: body * 0.95, w: body * 1.15 };
  };
  loftBody(s, pts, spine, prof, 30, { k: 0.08 });
  // 头：楔形吻部
  s.with({ bone: "head", k: 0.05 }, () => {
    s.ellipsoid([1.72, 0.03, 0], [0.3, 0.15, 0.17], null);
    s.ellipsoid([2.02, 0.0, 0], [0.24, 0.1, 0.11], [0, 0, -0.08]);
    for (const sd of [1, -1]) {
      s.sphere([1.82, 0.1, sd * 0.12], 0.05, { op: "sub", k: 0.02 });
      s.sphere([2.22, 0.04, sd * 0.045], 0.014, { op: "sub", k: 0.006 });
      s.ellipsoid([1.8, 0.14, sd * 0.1], [0.07, 0.025, 0.04], null, { k: 0.03 });
    }
  });
  s.with({ bone: "jaw", k: 0.03, color: "#b8a57a" }, () => s.ellipsoid([1.88, -0.07, 0], [0.33, 0.045, 0.12], null));
  s.ellipsoid([2.0, -0.04, 0], [0.33, 0.006, 0.16], null, { op: "sub", k: 0.006, bone: "head" });
  // 配色：背部浅色纵纹、体侧斑点、浅色腹部
  s.ellipsoid([0, -0.3, 0], [4, 0.2, 0.6], null, { op: "paint", color: "#c8b88a", falloff: 0.12, strength: 0.9 });
  s.ellipsoid([-0.5, 0.25, 0], [2.4, 0.08, 0.05], null, { op: "paint", color: "#a89060", falloff: 0.04, strength: 0.8 });
  for (let i = 0; i < 14; i++) {
    const x = 1.2 - i * 0.28;
    for (const sd of [1, -1]) s.sphere([x, 0.1, sd * 0.2 + (x < -0.5 ? 0.1 : 0)], 0.045, { op: "paint", color: "#3a2e1c", falloff: 0.025, strength: 0.7 });
  }
  const skin = { color: "#6b5a38", scales: 1 };
  // 四肢：从身体两侧伸出（外展），肘膝弯折向下
  const arms = [1, -1].map((sd) =>
    buildLimb(s, specs, {
      name: "arm",
      side: sd as 1 | -1,
      parent: "sp1",
      joints: [[1.05, -0.06, sd * 0.18], [1.1, -0.04, sd * 0.46], [1.2, -0.3, sd * 0.52], [1.3, -0.36, sd * 0.56]],
      radii: [0.055, 0.045, 0.035, 0.03],
      digits: { count: 5, base: (i) => [0, 0, sd * (i - 2) * 0.025], dir: (i) => [0.9 - Math.abs(i - 2) * 0.1, -0.1, sd * (i - 1.5) * 0.35], len: (i) => [0.08, 0.11, 0.13, 0.12, 0.08][i], r: 0.013, claw: true },
      skin,
      bulk: 0.8,
    }),
  );
  const legs = [1, -1].map((sd) =>
    buildLimb(s, specs, {
      name: "leg",
      side: sd as 1 | -1,
      parent: "sp4",
      joints: [[-0.3, -0.05, sd * 0.18], [-0.25, -0.02, sd * 0.52], [-0.38, -0.3, sd * 0.6], [-0.3, -0.36, sd * 0.68]],
      radii: [0.07, 0.055, 0.04, 0.034],
      digits: { count: 5, base: (i) => [0, 0, sd * (i - 2) * 0.028], dir: (i) => [0.85 - Math.abs(i - 2) * 0.1, -0.1, sd * (i - 1) * 0.38], len: (i) => [0.08, 0.12, 0.15, 0.17, 0.12][i], r: 0.014, claw: true },
      skin,
      bulk: 0.9,
    }),
  );
  for (let i = 0; i < pts.length - 1; i++) {
    for (let k = 0; k < 2; k++) {
      const a = pts[i], b = pts[i + 1];
      const u0 = k / 2, u1 = (k + 1) / 2;
      const A: T3 = [a[0] + (b[0] - a[0]) * u0, a[1] + (b[1] - a[1]) * u0 + 0.04, a[2] + (b[2] - a[2]) * u0];
      const B: T3 = [a[0] + (b[0] - a[0]) * u1, a[1] + (b[1] - a[1]) * u1 + 0.04, a[2] + (b[2] - a[2]) * u1];
      specs.push({ bone: spine[i], kind: "vertebra", a: A, b: B, r: 0.03 * (1 - i / 13), tag: 3 });
      if (i >= 1 && i <= 3) for (const sd of [1, -1]) specs.push({ bone: spine[i], kind: "rib", a: A, b: [A[0] - 0.05, -0.18, sd * 0.2], r: 0.011, tag: 4, side: [0, 0, sd], down: [0, -1, 0] });
    }
  }
  for (const sd of [1, -1]) {
    specs.push({ bone: "sp1", kind: "plate", a: [1.1, 0.1, sd * 0.1], b: [1.05, -0.08, sd * 0.18], r: 0.03, tag: 5 });
    specs.push({ bone: "sp4", kind: "plate", a: [-0.25, 0.08, sd * 0.06], b: [-0.3, -0.07, sd * 0.18], r: 0.03, tag: 5 });
  }
  return { s, spine, specs, arms, legs };
}

/** 羊膜卵：半边剖开，露出胚胎、羊膜、卵黄囊、尿囊与绒毛膜 */
function sculptEgg() {
  const s = new Sculpt({ k: 0.01, color: "#efe6cf", gloss: 0.3 });
  // 蛋壳：外椭球减内椭球，再切掉朝向观众的一半
  s.ellipsoid([0, 0, 0], [0.34, 0.26, 0.26], null, { k: 0 });
  s.ellipsoid([0, 0, 0], [0.325, 0.245, 0.245], null, { op: "sub", k: 0 });
  s.box([0, 0, 0.5], [1, 1, 0.5], null, 0, { op: "sub", k: 0.004 });
  // 绒毛膜：紧贴壳内侧的一层
  s.ellipsoid([0, 0, 0], [0.322, 0.242, 0.242], null, { k: 0, color: "#d9a0a0" });
  s.ellipsoid([0, 0, 0], [0.315, 0.235, 0.235], null, { op: "sub", k: 0 });
  s.box([0, 0, 0.5], [1, 1, 0.5], null, 0, { op: "sub", k: 0.004 });
  return s;
}

function sculptEggInside() {
  const s = new Sculpt({ k: 0.02 });
  // 卵黄囊
  s.sphere([0.06, -0.08, -0.04], 0.13, { color: "#f2b53a", gloss: 0.6 });
  // 尿囊
  s.ellipsoid([-0.17, 0.06, -0.06], [0.1, 0.08, 0.09], null, { color: "#c6a2d8", gloss: 0.6 });
  // 羊膜（包住胚胎的液囊）
  s.ellipsoid([0.02, 0.07, -0.02], [0.17, 0.13, 0.13], null, { color: "#bfe0f0", gloss: 0.9 });
  s.ellipsoid([0.02, 0.07, -0.02], [0.16, 0.12, 0.12], null, { op: "sub", k: 0 });
  s.box([0, 0, 0.5], [1, 1, 0.5], null, 0, { op: "sub", k: 0.004 });
  // 胚胎：蜷缩的身体、大头、肢芽、连向卵黄囊的脐带
  s.with({ color: "#e89a8a", k: 0.03, wrinkle: 0.3 }, () => {
    s.sphere([0.09, 0.1, -0.02], 0.055);
    s.chain([[0.06, 0.05, -0.02], [-0.02, 0.02, -0.02], [-0.08, 0.06, -0.02], [-0.06, 0.13, -0.02], [0.0, 0.15, -0.02]], [0.04, 0.042, 0.035, 0.022, 0.012]);
    s.sphere([0.12, 0.12, 0.02], 0.02, { color: "#3a2020" });
    s.cone([0.02, 0.03, 0.02], [0.05, -0.01, 0.04], 0.012, 0.008);
    s.cone([-0.05, 0.04, 0.02], [-0.03, 0.0, 0.05], 0.012, 0.008);
    s.cone([0.0, 0.02, -0.02], [0.04, -0.05, -0.03], 0.012, 0.012, { color: "#d27a6a" });
  });
  return s;
}

export function prepareHylonomus() {
  const { s } = sculptHylonomus();
  void meshAsync("hylo:skin", s.prims, { voxel: 0.009 });
  void meshAsync("hylo:egg", sculptEgg().prims, { voxel: 0.004 });
  void meshAsync("hylo:egginside", sculptEggInside().prims, { voxel: 0.004 });
}

export async function buildHylonomus(): Promise<StageModel> {
  const H = sculptHylonomus();
  const { s, spine } = H;
  const rig = newRig(s);
  const [d, eggD, insideD] = await Promise.all([
    meshAsync("hylo:skin", s.prims, { voxel: 0.009 }),
    meshAsync("hylo:egg", sculptEgg().prims, { voxel: 0.004 }),
    meshAsync("hylo:egginside", sculptEggInside().prims, { voxel: 0.004 }),
  ]);
  const mat = organicMaterial({ roughness: 0.5, clearcoat: 0.35, scaleFreq: 55, scaleAniso: [0.8, 1.2, 1.0], bump: 0.0025, mottle: 0.25, mottleFreq: 3 });
  const skin = skinnedFrom(rig, geometryFrom(d), mat);
  const eyeMat = eyeMaterial("#9a7a28", { sclera: "#2a2418", irisSize: 0.8, pupil: 0.45 });
  for (const sd of [1, -1]) {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.042, 18, 12), eyeMat);
    e.position.set(1.82 - 1.5, 0.08, sd * 0.11);
    e.rotation.y = sd > 0 ? 0.2 : Math.PI - 0.2;
    rig.bones.head.add(e);
  }
  const g = new THREE.Group();
  g.add(rig.root);
  rig.root.position.y = 0.38;

  // 卵
  const eggs = new THREE.Group();
  const toMesh = (dd: typeof eggD, m: THREE.Material) => {
    const geo = geometryFrom(dd);
    geo.deleteAttribute("skinIndex");
    geo.deleteAttribute("skinWeight");
    const mesh = new THREE.Mesh(geo, m);
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  };
  const shellMat = organicMaterial({ roughness: 0.6, mottle: 0.2, mottleFreq: 30, side: THREE.DoubleSide, pores: 0.4, poreFreq: 300 });
  const insideMat = organicMaterial({ roughness: 0.3, clearcoat: 0.8, mottle: 0.12, mottleFreq: 20, wrinkleFreq: 60 });
  const cut = new THREE.Group();
  cut.add(toMesh(eggD, shellMat), toMesh(insideD, insideMat));
  // 蛋清：半透明
  const albumen = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20, 0, Math.PI), new THREE.MeshPhysicalMaterial({ color: "#fffbe6", transparent: true, opacity: 0.18, roughness: 0.1, depthWrite: false, side: THREE.DoubleSide }));
  albumen.scale.set(0.31, 0.23, 0.23);
  albumen.rotation.y = -Math.PI / 2;
  cut.add(albumen);
  cut.position.set(2.1, 0.16, 1.0);
  cut.scale.setScalar(0.62);
  cut.rotation.set(0, -0.35, 0.12);
  eggs.add(cut);
  for (const [x, z, r] of [[2.5, 0.62, 0.4], [2.45, 1.4, -0.3]] as const) {
    const whole = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), organicMaterial({ roughness: 0.55, mottle: 0.2, mottleFreq: 25, vertexColors: false }));
    (whole.material as THREE.MeshPhysicalMaterial).color.set("#efe6cf");
    whole.geometry.setAttribute("aDetail", new THREE.BufferAttribute(new Float32Array(whole.geometry.attributes.position.count * 4), 4));
    whole.scale.set(0.21, 0.16, 0.16);
    whole.position.set(x, 0.155, z);
    whole.rotation.y = r;
    whole.castShadow = true;
    eggs.add(whole);
  }
  g.add(eggs);

  const xr = xrayController({
    key: "hylo",
    rig,
    skins: [skin],
    voxel: 0.006,
    skeleton: () =>
      skeletonFrom(s, H.specs, (k) => {
        k.ellipsoid([1.78, 0.04, 0], [0.34, 0.1, 0.13], null, { bone: "head", tag: 1, k: 0.02 });
        for (const sd of [1, -1]) {
          k.torus([1.82, 0.1, sd * 0.1], 0.045, 0.009, [Math.PI / 2, 0, 0], { bone: "head", tag: 1 });
          k.chain([[1.62, -0.06, sd * 0.1], [1.95, -0.07, sd * 0.07], [2.2, -0.05, sd * 0.02]], [0.018, 0.015, 0.012], { bone: "jaw", tag: 2 });
        }
      }),
  });
  const P = new Poser(rig);
  let mode: string | null = null;
  let modeT = 0;
  let ph = 0;
  let pathA = 0;
  const anchors = {
    egg: new THREE.Object3D(),
    amnion: new THREE.Object3D(),
    yolk: new THREE.Object3D(),
    skin: anchor(rig, "sp2", [0.6, 0.25, 0.2]),
    limb: anchor(rig, "armL.L", [1.2, -0.2, 0.55]),
  };
  anchors.egg.position.set(0.2, 0.28, 0);
  anchors.amnion.position.set(0.02, 0.1, 0.1);
  anchors.yolk.position.set(0.06, -0.1, 0.1);
  cut.add(anchors.egg, anchors.amnion, anchors.yolk);
  const legs = [
    { upper: "armU.L", lower: "armL.L", foot: "armH.L", side: 1 as const, front: true },
    { upper: "armU.R", lower: "armL.R", foot: "armH.R", side: -1 as const, front: true },
    { upper: "legU.L", lower: "legL.L", foot: "legH.L", side: 1 as const, front: false },
    { upper: "legU.R", lower: "legL.R", foot: "legH.R", side: -1 as const, front: false },
  ];
  return {
    group: g,
    lift: 0,
    focus: new THREE.Vector3(0.6, 0.35, 0.4),
    distance: 6.2,
    azimuth: 0.4,
    elevation: 0.38,
    anchors,
    actions: [{ id: "crawl", label: "爬行一圈" }],
    play: (a) => {
      if (mode) return;
      mode = a;
      modeT = 0;
      pathA = 0;
    },
    activeAction: () => mode,
    follow: rig.root,
    metersPerUnit: 0.2 / 6.8,
    xrayLegend: [1, 2, 3, 4, 5, 6, 7, 8, 9],
    setXray: (v) => xr.set(v),
    update(t, dt) {
      modeT += dt;
      const walking = mode === "crawl";
      if (walking) {
        ph = (ph + dt * 1.6) % 1;
        pathA += dt * 0.32;
        const R = 2.2;
        rig.root.position.set(R * Math.sin(pathA), 0.38, -(R - R * Math.cos(pathA)));
        rig.root.rotation.y = pathA;
        if (pathA >= TAU) {
          mode = null;
          rig.root.position.set(0, 0.38, 0);
          rig.root.rotation.y = 0;
        }
        sprawlGait(P, spine.slice(0, 7), legs, ph, 1, 0.2);
      } else {
        // 静止时：呼吸、偶尔转头
        P.rot("sp2", 0, 0, Math.sin(t * 2.2) * 0.01);
        P.rot("head", 0, Math.sin(t * 0.5) * 0.3 * Math.max(0, Math.sin(t * 0.21)), Math.sin(t * 0.8) * 0.05);
        swimWave(P, spine.slice(5), t, 0.08, 0.2, 0.5);
      }
      P.apply();
    },
    dispose: () => {
      disposeGroup(g);
      xr.ghost.dispose();
    },
  };
}
