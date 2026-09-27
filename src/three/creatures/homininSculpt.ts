import * as THREE from "three";
import { Sculpt, PrimOpts } from "../sculpt/sdf";
import { T3, add, sub, mul, madd, norm, cross, rotAxis, lerp3 } from "../sculpt/vec";
import type { RegionItem } from "../sculpt/mesher";

/**
 * 参数化人族身体：同一套解剖结构，靠比例与形态参数区分
 * 地猿 / 南方古猿 / 能人 / 直立人 / 智人。
 * 单位：米。人物面朝 +z，y 向上，x > 0 为人物的左侧。
 */

export interface HomSpec {
  id: string;
  name: string;
  // 身体段长
  ankleH: number;
  shank: number;
  thigh: number;
  torso: number;
  neckUp: number;
  upperArm: number;
  forearm: number;
  hand: number;
  foot: number;
  // 宽度与体型
  shoulderHalf: number;
  hipHalf: number;
  iliacHalf: number;
  chestW: number;
  chestD: number;
  waistW: number;
  bellyD: number;
  /** 0 = 桶状胸，1 = 漏斗状胸（猿类） */
  funnel: number;
  /** 耸肩（猿类肩胛位置更高） */
  shrug: number;
  glutes: number;
  calves: number;
  muscle: number;
  limbThick: number;
  valgus: number;
  // 头
  headScale: number;
  vaultC: T3;
  vaultR: T3;
  progn: number;
  brow: number;
  chin: number;
  nose: number;
  lips: number;
  zygo: number;
  occTorus: number;
  earSize: number;
  // 手脚
  fingerRatio: number;
  thumbRatio: number;
  fingerCurl: number;
  halluxAbduct: number;
  arch: number;
  // 外观
  skin: string;
  faceSkin: string;
  palm: string;
  fur: number;
  furColor: string;
  furLen: number;
  scalpHair: number;
  hairColor: string;
  hairLen: number;
  iris: string;
  sclera: string;
  female?: boolean;
  clothing?: boolean;
  ochre?: boolean;
  /** 站姿：屈髋屈膝程度 */
  crouch: number;
  forwardLean: number;
}

const base: Omit<HomSpec, "id" | "name"> = {
  ankleH: 0.075, shank: 0.42, thigh: 0.43, torso: 0.49, neckUp: 0.145,
  upperArm: 0.3, forearm: 0.255, hand: 0.19, foot: 0.26,
  shoulderHalf: 0.19, hipHalf: 0.085, iliacHalf: 0.135, chestW: 0.3, chestD: 0.21, waistW: 0.27, bellyD: 0.2,
  funnel: 0, shrug: 0, glutes: 1, calves: 1, muscle: 1, limbThick: 1, valgus: 0.02,
  headScale: 1, vaultC: [0, 0.035, -0.006], vaultR: [0.074, 0.088, 0.098],
  progn: 0, brow: 0.15, chin: 1, nose: 1, lips: 1, zygo: 1, occTorus: 0, earSize: 1,
  fingerRatio: 1, thumbRatio: 1, fingerCurl: 0.25, halluxAbduct: 0, arch: 1,
  skin: "#6b442e", faceSkin: "#6b442e", palm: "#a67c62", fur: 0, furColor: "#2a1d15", furLen: 0.02,
  scalpHair: 1, hairColor: "#17100b", hairLen: 0.014, iris: "#3a2415", sclera: "#e6ddd0",
  crouch: 0, forwardLean: 0,
};

export const HOMININS: Record<string, HomSpec> = {
  ardipithecus: {
    ...base, id: "ardipithecus", name: "地猿始祖种",
    ankleH: 0.052, shank: 0.255, thigh: 0.27, torso: 0.36, neckUp: 0.1,
    upperArm: 0.27, forearm: 0.25, hand: 0.2, foot: 0.19,
    shoulderHalf: 0.14, hipHalf: 0.064, iliacHalf: 0.115, chestW: 0.24, chestD: 0.18, waistW: 0.23, bellyD: 0.21,
    funnel: 0.9, shrug: 0.03, glutes: 0.35, calves: 0.55, muscle: 0.8, limbThick: 1.02, valgus: 0.004,
    headScale: 0.86, vaultC: [0, 0.006, -0.03], vaultR: [0.056, 0.058, 0.074],
    progn: 1, brow: 0.45, chin: 0, nose: 0, lips: 0.25, zygo: 1.05, occTorus: 0.2, earSize: 1.25,
    fingerRatio: 1.25, thumbRatio: 0.72, fingerCurl: 0.42, halluxAbduct: 1, arch: 0,
    skin: "#3b2b22", faceSkin: "#2f2520", palm: "#5e4a3c", fur: 1, furColor: "#231a14", furLen: 0.028,
    scalpHair: 0, iris: "#4a2c14", sclera: "#6e5646", female: true, crouch: 0.32, forwardLean: 0.12,
  },
  australopithecus: {
    ...base, id: "australopithecus", name: "阿法南方古猿",
    ankleH: 0.05, shank: 0.25, thigh: 0.26, torso: 0.325, neckUp: 0.095,
    upperArm: 0.235, forearm: 0.21, hand: 0.158, foot: 0.168,
    shoulderHalf: 0.13, hipHalf: 0.064, iliacHalf: 0.13, chestW: 0.22, chestD: 0.165, waistW: 0.23, bellyD: 0.2,
    funnel: 0.75, shrug: 0.025, glutes: 0.5, calves: 0.65, muscle: 0.85, limbThick: 1.02, valgus: 0.026,
    headScale: 0.84, vaultC: [0, 0.01, -0.026], vaultR: [0.058, 0.06, 0.078],
    progn: 0.85, brow: 0.55, chin: 0, nose: 0.08, lips: 0.3, zygo: 1.12, occTorus: 0.3, earSize: 1.15,
    fingerRatio: 1.08, thumbRatio: 0.85, fingerCurl: 0.36, halluxAbduct: 0, arch: 0.55,
    skin: "#3e2d23", faceSkin: "#332820", palm: "#62503f", fur: 0.9, furColor: "#34261b", furLen: 0.024,
    scalpHair: 0, iris: "#4a2c14", sclera: "#7a6250", female: true, crouch: 0.08, forwardLean: 0.05,
  },
  habilis: {
    ...base, id: "habilis", name: "能人",
    ankleH: 0.055, shank: 0.27, thigh: 0.28, torso: 0.335, neckUp: 0.105,
    upperArm: 0.25, forearm: 0.215, hand: 0.165, foot: 0.18,
    shoulderHalf: 0.14, hipHalf: 0.066, iliacHalf: 0.115, chestW: 0.235, chestD: 0.17, waistW: 0.215, bellyD: 0.18,
    funnel: 0.45, shrug: 0.012, glutes: 0.65, calves: 0.75, muscle: 0.9, limbThick: 1.02, valgus: 0.022,
    headScale: 0.87, vaultC: [0, 0.018, -0.02], vaultR: [0.063, 0.067, 0.086],
    progn: 0.55, brow: 0.6, chin: 0, nose: 0.3, lips: 0.45, zygo: 1.06, occTorus: 0.3, earSize: 1.05,
    fingerRatio: 1.02, thumbRatio: 0.92, fingerCurl: 0.3, halluxAbduct: 0, arch: 0.8,
    skin: "#45301f", faceSkin: "#3e2b1f", palm: "#77594a", fur: 0.7, furColor: "#2e2118", furLen: 0.02,
    scalpHair: 0.4, hairColor: "#20160f", hairLen: 0.02, iris: "#3f2614", sclera: "#9c8676", crouch: 0.05, forwardLean: 0.03,
  },
  erectus: {
    ...base, id: "erectus", name: "直立人",
    ankleH: 0.072, shank: 0.41, thigh: 0.42, torso: 0.46, neckUp: 0.135,
    upperArm: 0.295, forearm: 0.245, hand: 0.18, foot: 0.25,
    shoulderHalf: 0.185, hipHalf: 0.084, iliacHalf: 0.128, chestW: 0.3, chestD: 0.225, waistW: 0.27, bellyD: 0.19,
    funnel: 0, shrug: 0, glutes: 0.95, calves: 0.95, muscle: 1.05, limbThick: 1.05, valgus: 0.02,
    headScale: 1, vaultC: [0, 0.01, -0.014], vaultR: [0.071, 0.07, 0.106],
    progn: 0.32, brow: 1, chin: 0.1, nose: 0.75, lips: 0.7, zygo: 1.1, occTorus: 1, earSize: 1,
    fingerRatio: 1, thumbRatio: 1, fingerCurl: 0.25, halluxAbduct: 0, arch: 1,
    skin: "#4e3222", faceSkin: "#4e3222", palm: "#8f6a54", fur: 0, furColor: "#231811", furLen: 0.01,
    scalpHair: 1, hairColor: "#140e0a", hairLen: 0.012, iris: "#34200f", sclera: "#ddd2c2", crouch: 0, forwardLean: 0.01,
  },
  sapiens: {
    ...base, id: "sapiens", name: "智人",
    skin: "#5e3a26", faceSkin: "#5e3a26", palm: "#9c7358", clothing: true, ochre: true,
  },
};

export interface HomGeo {
  hipY: number;
  shoulderY: number;
  O: T3;
  hs: number;
  eyes: T3[];
  eyeR: number;
  wrist: T3[];
  handD: T3[];
  handN: T3[];
  handT: T3[];
  palmLen: number;
  grip: T3[];
  headTop: number;
  mouth: T3;
  regions: {
    hands: Array<{ a: T3; b: T3; r: number; cut: T3; cutN: T3 }>;
    feet: Array<{ a: T3; b: T3; r: number }>;
    neckCut: number;
  };
}

const SIDES = [1, -1] as const;
export const sideName = (s: number) => (s > 0 ? "L" : "R");

function basisQuat(x: T3, y: T3, z: T3) {
  const m = new THREE.Matrix4().makeBasis(new THREE.Vector3(...x), new THREE.Vector3(...y), new THREE.Vector3(...z));
  return new THREE.Quaternion().setFromRotationMatrix(m);
}

function mix(a: string, b: string, t: number) {
  return "#" + new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString();
}

export function sculptHominin(sp: HomSpec): { sculpt: Sculpt; geo: HomGeo } {
  const s = new Sculpt({ k: 0.02, color: sp.skin, fur: sp.fur, wrinkle: 0.15 });
  const hs = sp.headScale;
  const tS = sp.torso / 0.5;
  const legS = ((sp.thigh + sp.shank) / 0.85) * sp.limbThick;
  const armS = ((sp.upperArm + sp.forearm) / 0.555) * sp.limbThick;
  const M = sp.muscle;

  const kneeY = sp.ankleH + sp.shank;
  const hipY = kneeY + sp.thigh;
  const shoulderY = hipY + sp.torso;
  const headBone: T3 = [0, shoulderY + sp.neckUp, -0.012 - sp.forwardLean * 0.05];
  const O: T3 = add(headBone, mul([0, 0.03, 0.022], hs));
  const H = (x: number, y: number, z: number): T3 => add(O, mul([x, y, z], hs));

  // ---------------- 骨骼 ----------------
  s.addBone("hips", "root", [0, hipY + 0.02, 0]);
  s.addBone("spine", "hips", [0, hipY + sp.torso * 0.28, -0.015]);
  s.addBone("chest", "spine", [0, hipY + sp.torso * 0.6, -0.012]);
  s.addBone("neck", "chest", [0, shoulderY + 0.02, -0.018]);
  s.addBone("head", "neck", headBone);
  s.addBone("jaw", "head", H(0, -0.03, 0.035));
  for (const sd of SIDES) {
    const n = sideName(sd);
    s.addBone(`eye.${n}`, "head", H(0.032 * sd, 0.004, 0.071 + sp.progn * 0.006));
  }

  const geo: HomGeo = {
    hipY,
    shoulderY,
    O,
    hs,
    eyes: [],
    eyeR: 0.0118 * hs,
    wrist: [],
    handD: [],
    handN: [],
    handT: [],
    palmLen: sp.hand * 0.5,
    grip: [],
    headTop: 0,
    mouth: H(0, -0.064 - sp.progn * 0.004, 0.106 + sp.progn * 0.035),
    regions: { hands: [], feet: [], neckCut: 0 },
  };

  // ---------------- 躯干 ----------------
  s.with({ bone: "hips" }, () => {
    s.ellipsoid([0, hipY + 0.035, -0.012], [sp.iliacHalf + 0.004, 0.1 * tS, 0.095 * tS], null, { k: 0.05 });
    for (const sd of SIDES) {
      const g = sp.glutes;
      s.ellipsoid([sd * 0.06 * (sp.iliacHalf / 0.135), hipY - 0.018, -0.055 - 0.012 * g], [0.068 * (0.75 + 0.25 * g), 0.085 * (0.8 + 0.2 * g), 0.05 + 0.018 * g], [0, 0, sd * 0.15], { k: 0.04 });
    }
  });
  s.with({ bone: "spine" }, () => {
    s.ellipsoid([0, hipY + sp.torso * 0.3, 0.008], [sp.waistW / 2, sp.torso * 0.25, sp.bellyD / 2], null, { k: 0.07 });
    // 腹直肌的轻微起伏
    if (!sp.fur && M > 0.9) {
      s.ellipsoid([0, hipY + sp.torso * 0.34, sp.bellyD / 2 - 0.03], [0.055, sp.torso * 0.2, 0.03], null, { k: 0.04 });
      s.sphere([0, hipY + sp.torso * 0.22, sp.bellyD / 2 + 0.01], 0.006, { op: "sub", k: 0.008 });
    }
    if (sp.funnel > 0) {
      s.ellipsoid([0, hipY + sp.torso * 0.44, 0.0], [(sp.chestW / 2) * (1 + 0.1 * sp.funnel), sp.torso * 0.2, (sp.chestD / 2) * 1.05], null, { k: 0.06 });
    }
  });
  s.with({ bone: "chest" }, () => {
    const cw = (sp.chestW / 2) * (1 - 0.14 * sp.funnel);
    s.ellipsoid([0, hipY + sp.torso * 0.66, -0.006], [cw, sp.torso * 0.3, sp.chestD / 2], null, { k: 0.06 });
    // 上胸与肩部之间的“横梁”，避免锁骨处凹陷
    s.ellipsoid([0, shoulderY - 0.035 * tS, -0.01], [sp.shoulderHalf * 0.86, 0.075 * tS, sp.chestD * 0.4], null, { k: 0.06 });
    // 背阔肌 / 肩胛
    for (const sd of SIDES) {
      s.ellipsoid([sd * sp.chestW * 0.27, hipY + sp.torso * 0.6, -0.035], [0.05 * tS, 0.15 * tS, 0.06 * tS], [0, 0, sd * 0.12], { k: 0.05 });
      s.ellipsoid([sd * 0.08 * tS, shoulderY - 0.085 * tS, -sp.chestD / 2 + 0.02], [0.052 * tS, 0.07 * tS, 0.025], [0, 0, sd * 0.2], { k: 0.04 });
      // 胸大肌
      s.ellipsoid([sd * sp.chestW * 0.22, shoulderY - 0.1 * tS, sp.chestD / 2 - 0.028], [0.075 * tS, 0.055 * tS, 0.035 * M], [0, sd * 0.25, sd * 0.3], { k: 0.05 });
      if (sp.female && sp.fur < 0.5) {
        s.ellipsoid([sd * sp.chestW * 0.2, shoulderY - 0.14 * tS, sp.chestD / 2 - 0.01], [0.05, 0.05, 0.04], null, { k: 0.04 });
      }
    }
  });
  s.with({ bone: "neck" }, () => {
    const nr = 0.056 * (0.85 + 0.15 * tS) * (sp.fur > 0.5 ? 1.12 : 1);
    s.cone([0, shoulderY - 0.04, -0.01], [0, headBone[1] + 0.015, headBone[2] + 0.01], nr * 1.15, nr * 0.95, { k: 0.05 });
    for (const sd of SIDES) {
      // 斜方肌：从颈到肩，猿类更高耸
      s.cone([sd * 0.03, shoulderY + sp.neckUp * 0.55 + sp.shrug, -0.035], [sd * sp.shoulderHalf * 0.82, shoulderY + 0.015 + sp.shrug * 0.6, -0.02], 0.034 * tS, 0.03 * tS, { k: 0.04 });
      // 胸锁乳突肌
      if (sp.fur < 0.5) s.cone(H(sd * 0.045, -0.035, -0.012), [sd * 0.014, shoulderY - 0.015, sp.chestD / 2 - 0.035], 0.015, 0.012, { k: 0.02 });
    }
  });

  // ---------------- 腿 ----------------
  for (const sd of SIDES) {
    const n = sideName(sd);
    const hip: T3 = [sd * sp.hipHalf, hipY, 0];
    const kneeX = sp.hipHalf - sp.valgus;
    const knee: T3 = [sd * kneeX, kneeY, 0.012];
    const ankle: T3 = [sd * (kneeX - 0.004), sp.ankleH, -0.004];
    const fl = sp.foot;
    const ball: T3 = [ankle[0] - sd * 0.006, 0.022, fl * 0.66 - 0.055];
    s.addBone(`thigh.${n}`, "hips", hip);
    s.addBone(`shin.${n}`, `thigh.${n}`, knee);
    s.addBone(`foot.${n}`, `shin.${n}`, ankle);
    s.addBone(`toes.${n}`, `foot.${n}`, ball);

    const tr = 0.086 * legS;
    s.with({ bone: `thigh.${n}` }, () => {
      s.cone([sd * (sp.hipHalf + 0.004), hipY - 0.035, -0.004], knee, tr, 0.056 * legS, { k: 0.05 });
      const q = lerp3(hip, knee, 0.42);
      s.ellipsoid([q[0] + sd * 0.01, q[1], 0.03], [0.06 * legS * M, 0.16 * legS, 0.055 * legS * M], [0, 0, sd * 0.06], { k: 0.05 });
      s.ellipsoid([q[0], q[1] + 0.02, -0.034], [0.05 * legS, 0.13 * legS, 0.044 * legS], null, { k: 0.05 });
      // 内收肌
      s.ellipsoid([q[0] - sd * 0.035, q[1] + 0.06, 0.0], [0.035 * legS, 0.11 * legS, 0.045 * legS], [0, 0, -sd * 0.15], { k: 0.05 });
    });
    s.with({ bone: `shin.${n}` }, () => {
      s.sphere(knee, 0.047 * legS, { k: 0.03 });
      s.ellipsoid(add(knee, [0, 0.012, 0.042 * legS]), [0.024, 0.028, 0.014], null, { k: 0.02 });
      s.cone(knee, ankle, 0.045 * legS, 0.029 * legS, { k: 0.03 });
      const c = sp.calves;
      s.ellipsoid([knee[0] + sd * 0.004, kneeY - sp.shank * 0.3, -0.03], [0.05 * legS * (0.7 + 0.3 * c), 0.11 * legS, 0.046 * legS * (0.6 + 0.4 * c)], null, { k: 0.045 });
      s.ellipsoid([knee[0] - sd * 0.006, kneeY - sp.shank * 0.26, 0.012], [0.028 * legS, 0.12 * legS, 0.028], null, { k: 0.03 });
    });
    s.with({ bone: `foot.${n}` }, () => {
      // 踝骨
      s.sphere([ankle[0] + sd * 0.022, ankle[1] - 0.002, ankle[2]], 0.013, { k: 0.015 });
      s.sphere([ankle[0] - sd * 0.02, ankle[1] + 0.006, ankle[2] + 0.004], 0.013, { k: 0.015 });
      s.ellipsoid([ankle[0], 0.036, -0.036], [0.029, 0.035, 0.04], null, { k: 0.025 });
      s.cone([ankle[0], sp.ankleH * 0.72, 0.0], [ball[0], 0.03, ball[2] - 0.01], 0.034, 0.03, { k: 0.03 });
      s.ellipsoid([ankle[0] - sd * 0.004, 0.022, (ball[2] - 0.036) * 0.55], [0.037, 0.022, fl * 0.33], null, { k: 0.03 });
      s.ellipsoid([ball[0], 0.022, ball[2]], [0.044, 0.021, 0.028], [0, sd * 0.12, 0], { k: 0.025 });
      if (sp.arch > 0) {
        s.ellipsoid([ankle[0] - sd * 0.034, -0.004, fl * 0.2 - 0.03], [0.02, 0.018 * sp.arch, fl * 0.2], null, { op: "sub", k: 0.02 });
      }
    });
    s.with({ bone: `toes.${n}`, fur: 0, color: sp.skin }, () => {
      const lens = [0.05, 0.037, 0.033, 0.029, 0.024];
      const rads = [0.0125, 0.0085, 0.0082, 0.0078, 0.0072];
      for (let t = 0; t < 5; t++) {
        const hallux = t === 0;
        let bz = ball[2] + 0.016 - t * 0.006;
        let bx = ball[0] + sd * (-0.027 + t * 0.0135);
        let dir: T3 = norm([sd * (t - 1.5) * 0.04, -0.12, 1]);
        let L = lens[t] * (fl / 0.26);
        if (hallux && sp.halluxAbduct > 0) {
          bz -= 0.03 * sp.halluxAbduct;
          bx -= sd * 0.006;
          dir = norm([-sd * 0.75 * sp.halluxAbduct, -0.1, 1]);
          L *= 1.25;
        }
        const r = rads[t] * (fl / 0.26 + 0.25) / 1.25 * (hallux && sp.halluxAbduct ? 1.15 : 1);
        const p0: T3 = [bx, r * 1.05, bz];
        const p1 = madd(p0, dir, L * 0.55);
        const p2 = madd(p1, norm(add(dir, [0, -0.35, 0])), L * 0.45);
        p2[1] = Math.max(p2[1], r * 0.85);
        s.cone(p0, p1, r, r * 0.92, { k: 0.008 });
        s.cone(p1, p2, r * 0.92, r * 0.86, { k: 0.006 });
        s.ellipsoid(madd(p2, [0, 1, 0], r * 0.55), [r * 0.72, r * 0.3, r * 0.8], null, { op: "paint", color: "#c9a18a", falloff: 0.003, paints: ["color", "gloss"], gloss: 0.8 });
      }
    });
    // 脚底无毛、颜色浅
    s.ellipsoid([ankle[0], 0.0, fl * 0.3 - 0.04], [0.06, 0.018, fl * 0.62], null, { op: "paint", color: sp.palm, fur: 0, falloff: 0.012, paints: ["color", "fur"] });
    geo.regions.feet.push({ a: [ankle[0], 0.03, -0.07], b: [ball[0] - sd * 0.01, 0.02, ball[2] + 0.06 * (fl / 0.26)], r: 0.058 * (fl / 0.26 + 0.2) });
  }

  // ---------------- 手臂与手 ----------------
  const abd = 0.13;
  for (const sd of SIDES) {
    const n = sideName(sd);
    const sh: T3 = [sd * sp.shoulderHalf, shoulderY + sp.shrug * 0.4, -0.012];
    const el = add(sh, [sd * Math.sin(abd) * sp.upperArm, -Math.cos(abd) * sp.upperArm, -0.012]);
    const wr = add(el, [sd * Math.sin(abd * 0.5) * sp.forearm, -Math.cos(0.14) * sp.forearm, Math.sin(0.14) * sp.forearm]);
    s.addBone(`clavicle.${n}`, "chest", [sd * 0.02, shoulderY + 0.005, 0.03]);
    s.addBone(`upperarm.${n}`, `clavicle.${n}`, sh);
    s.addBone(`forearm.${n}`, `upperarm.${n}`, el);
    s.addBone(`hand.${n}`, `forearm.${n}`, wr);

    s.with({ bone: `clavicle.${n}` }, () => {
      s.cone([sd * 0.02, shoulderY + 0.0, 0.045], [sd * sp.shoulderHalf * 0.9, shoulderY + 0.01 + sp.shrug * 0.4, 0.01], 0.016, 0.02, { k: 0.03 });
    });
    s.with({ bone: `upperarm.${n}` }, () => {
      s.ellipsoid(add(sh, [sd * 0.014, -0.022, 0]), [0.05 * armS, 0.072 * armS, 0.056 * armS], [0, 0, sd * abd], { k: 0.04 });
      s.cone(sh, el, 0.047 * armS, 0.036 * armS, { k: 0.035 });
      const m = lerp3(sh, el, 0.5);
      s.ellipsoid(add(m, [0, 0, 0.02]), [0.03 * armS * M, 0.07 * armS, 0.032 * armS * M], [0, 0, sd * abd], { k: 0.035 });
      s.ellipsoid(add(m, [0, 0.03, -0.022]), [0.032 * armS, 0.08 * armS, 0.03 * armS], [0, 0, sd * abd], { k: 0.035 });
    });
    const dFore = norm(sub(wr, el));
    s.with({ bone: `forearm.${n}` }, () => {
      s.sphere(el, 0.033 * armS, { k: 0.03 });
      s.cone(el, wr, 0.037 * armS, 0.024 * armS, { k: 0.03 });
      s.ellipsoid(madd(el, dFore, sp.forearm * 0.28), [0.034 * armS, sp.forearm * 0.26, 0.036 * armS], null, { k: 0.035 });
    });

    // 手的局部坐标系：D 指向指尖，N 掌心法向（朝向身体），T 指向拇指一侧
    const D = norm(add(dFore, [0, 0, 0.05]));
    const T = norm(cross(D, [-1, 0, 0]).map((v) => -v) as T3);
    const Z = norm(cross(T, D));
    const N = mul(Z, -sd);
    const HB = basisQuat(T, D, Z);
    const pl = sp.hand * (1 / (1 + 0.8 * sp.fingerRatio)) * 1.02;
    geo.wrist.push(wr);
    geo.handD.push(D);
    geo.handN.push(N);
    geo.handT.push(T);
    geo.palmLen = pl;
    const hw = (sp.hand / 0.19) * 0.95 + 0.05;
    const grip = madd(madd(wr, D, pl * 0.95), N, 0.03);
    geo.grip.push(grip);

    s.with({ bone: `hand.${n}`, fur: sp.fur * 0.8 }, () => {
      s.ellipsoid(wr, [0.027 * hw, 0.022, 0.02 * hw], HB, { k: 0.02 });
      s.box(madd(wr, D, pl * 0.5), [0.036 * hw, pl * 0.5, 0.0115 * hw], HB, 0.011, { k: 0.018 });
      // 大鱼际 / 小鱼际
      s.ellipsoid(add(madd(wr, D, pl * 0.3), add(mul(T, 0.021 * hw), mul(N, 0.011))), [0.017 * hw, 0.03, 0.014 * hw], HB, { k: 0.016, fur: 0 });
      s.ellipsoid(add(madd(wr, D, pl * 0.45), add(mul(T, -0.027 * hw), mul(N, 0.008))), [0.012 * hw, 0.032, 0.011 * hw], HB, { k: 0.014, fur: 0 });
    });
    // 手掌颜色浅、无毛
    s.ellipsoid(add(madd(wr, D, pl * 0.55), mul(N, 0.014)), [0.05 * hw, pl * 0.75, 0.008], HB, { op: "paint", color: sp.palm, fur: 0, falloff: 0.008, paints: ["color", "fur"] });

    // 手指
    const tOff = [0.027, 0.0085, -0.0095, -0.026];
    const dOff = [-0.002, 0, -0.003, -0.01];
    const flen = [0.72, 0.8, 0.76, 0.6];
    const spread = [0.07, 0.015, -0.04, -0.1];
    const fr = [1, 1.03, 0.97, 0.86];
    const names = ["index", "middle", "ring", "pinky"];
    const curl = sp.fingerCurl;
    for (let f = 0; f < 4; f++) {
      const L = pl * sp.fingerRatio * flen[f];
      const segs = [L * 0.49, L * 0.29, L * 0.22];
      let d = norm(add(D, mul(T, spread[f])));
      const p0 = add(madd(wr, D, pl + dOff[f]), add(mul(T, tOff[f] * hw), mul(N, -0.002)));
      const pts: T3[] = [p0];
      const axisOf = (dd: T3) => norm(cross(dd, N));
      d = rotAxis(d, axisOf(d), curl * 0.35);
      for (let k = 0; k < 3; k++) {
        const p = madd(pts[k], d, segs[k]);
        pts.push(p);
        d = rotAxis(d, axisOf(d), curl * (0.6 + k * 0.25));
      }
      const r0 = 0.0092 * fr[f] * hw * sp.limbThick;
      const radii = [r0, r0 * 0.9, r0 * 0.82, r0 * 0.74];
      s.addBone(`${names[f]}1.${n}`, `hand.${n}`, pts[0]);
      s.addBone(`${names[f]}2.${n}`, `${names[f]}1.${n}`, pts[1]);
      s.addBone(`${names[f]}3.${n}`, `${names[f]}2.${n}`, pts[2]);
      for (let k = 0; k < 3; k++) {
        s.cone(pts[k], pts[k + 1], radii[k], radii[k + 1], { bone: `${names[f]}${k + 1}.${n}`, k: 0.006, fur: k === 0 ? sp.fur * 0.5 : 0, wk: 0.006 });
      }
      // 指甲
      const tipDir = norm(sub(pts[3], pts[2]));
      s.ellipsoid(madd(madd(pts[3], N, -radii[3] * 0.85), tipDir, -radii[3] * 0.55), [radii[3] * 0.85, radii[3] * 1.3, radii[3] * 0.35], basisQuat(norm(cross(tipDir, N)), tipDir, N), {
        op: "paint",
        color: mix(sp.palm, "#e8cfc0", 0.4),
        falloff: 0.0025,
        gloss: 0.9,
        paints: ["color", "gloss"],
      });
    }
    // 拇指
    {
      const tr = sp.thumbRatio;
      const cmc = add(madd(wr, D, 0.018), add(mul(T, 0.022 * hw), mul(N, 0.008)));
      let d = norm(add(add(mul(D, 0.62), mul(T, 0.62)), mul(N, 0.42)));
      const segs = [0.045 * tr * hw, 0.031 * tr * hw, 0.026 * tr * hw];
      const pts: T3[] = [cmc];
      for (let k = 0; k < 3; k++) {
        pts.push(madd(pts[k], d, segs[k]));
        d = norm(rotAxis(d, norm(cross(d, N)), curl * 0.35 + 0.08));
      }
      s.addBone(`thumb1.${n}`, `hand.${n}`, pts[0]);
      s.addBone(`thumb2.${n}`, `thumb1.${n}`, pts[1]);
      s.addBone(`thumb3.${n}`, `thumb2.${n}`, pts[2]);
      const r0 = 0.0122 * hw * sp.limbThick;
      const radii = [r0 * 1.15, r0, r0 * 0.9, r0 * 0.8];
      for (let k = 0; k < 3; k++) {
        s.cone(pts[k], pts[k + 1], radii[k], radii[k + 1], { bone: `thumb${k + 1}.${n}`, k: k === 0 ? 0.014 : 0.006, fur: 0, wk: 0.007 });
      }
      const tipDir = norm(sub(pts[3], pts[2]));
      const nailN = norm(cross(tipDir, T));
      s.ellipsoid(madd(pts[3], tipDir, -radii[3] * 0.5), [radii[3] * 0.9, radii[3] * 1.3, radii[3] * 0.35], basisQuat(norm(cross(tipDir, nailN)), tipDir, nailN), {
        op: "paint",
        color: mix(sp.palm, "#e8cfc0", 0.4),
        falloff: 0.0025,
        gloss: 0.9,
        paints: ["color", "gloss"],
      });
    }
    const tipGuess = madd(wr, D, pl * (1 + sp.fingerRatio * 0.8) + 0.01);
    geo.regions.hands.push({ a: madd(wr, D, 0.01), b: tipGuess, r: 0.05 * hw + 0.012, cut: madd(wr, D, 0.004), cutN: D });
  }

  // ---------------- 头 ----------------
  const p = sp.progn;
  const hk = (o?: PrimOpts): PrimOpts | undefined => {
    if (!o) return o;
    const r: PrimOpts = { ...o };
    if (o.k !== undefined) r.k = o.k * hs;
    if (o.falloff !== undefined) r.falloff = o.falloff * hs;
    return r;
  };
  const hE = (c: T3, r: T3, rot: T3 | THREE.Quaternion | null, o?: PrimOpts) => s.ellipsoid(H(...c), mul(r, hs), rot, hk(o));
  const hS = (c: T3, r: number, o?: PrimOpts) => s.sphere(H(...c), r * hs, hk(o));
  const hC = (a: T3, b: T3, ra: number, rb: number, o?: PrimOpts) => s.cone(H(...a), H(...b), ra * hs, rb * hs, hk(o));

  s.with({ bone: "head", wrinkle: 0.1, fur: sp.fur }, () => {
    const vc = sp.vaultC, vr = sp.vaultR;
    // 脑颅
    hE(vc, vr, null, { k: 0.03 });
    geo.headTop = O[1] + (vc[1] + vr[1]) * hs;
    // 颅底 / 后枕
    hE([0, -0.03, -0.035], [0.06, 0.05, 0.065], null, { k: 0.04 });
    if (sp.occTorus > 0) hE([0, -0.012, vc[2] - vr[2] + 0.012], [0.055, 0.014 * sp.occTorus, 0.016], null, { k: 0.02 });
    // 颞部
    for (const sd of SIDES) hE([sd * (vr[0] - 0.012), 0.0, 0.01], [0.018, 0.045, 0.05], null, { k: 0.03 });
    // 面部主体（上颌）
    hE([0, -0.034 - p * 0.006, 0.045 + p * 0.028], [0.056 + p * 0.004, 0.068, 0.058 + p * 0.022], null, { k: 0.03, fur: 0 });
    // 前额下部
    hE([0, 0.03, 0.06], [0.058, 0.032, 0.033], null, { k: 0.03 });
  });

  // 面部细节
  const eyeZ = 0.071 + p * 0.006;
  const eyeY = 0.004;
  const faceSkin = sp.faceSkin;
  s.with({ bone: "head", fur: 0, color: faceSkin, wrinkle: 0.25 }, () => {
    // 眉脊
    const b = sp.brow;
    hE([0, eyeY + 0.021 + b * 0.003, eyeZ + 0.012 + b * 0.007], [0.062 + b * 0.005, 0.0075 + b * 0.0045, 0.013 + b * 0.006], [-0.1, 0, 0], { k: 0.012 + 0.008 * (1 - b) });
    for (const sd of SIDES) {
      hE([sd * 0.033, eyeY + 0.02 + b * 0.003, eyeZ + 0.011 + b * 0.006], [0.024, 0.008 + b * 0.004, 0.014 + b * 0.004], [0, 0, sd * -0.15], { k: 0.012 });
    }
    // 颧骨
    for (const sd of SIDES) {
      hE([sd * 0.05 * sp.zygo, -0.018, 0.056 + p * 0.012], [0.022, 0.017, 0.028], [0, sd * 0.4, 0], { k: 0.02 });
      hE([sd * 0.064 * sp.zygo, -0.012, 0.018], [0.011, 0.01, 0.03], null, { k: 0.02 });
    }
    // 眼窝、眼睑
    const er = 0.0118;
    for (const sd of SIDES) {
      geo.eyes.push(H(0.032 * sd, eyeY, eyeZ));
      hE([0.032 * sd, eyeY + 0.002, eyeZ + 0.008], [0.019, 0.016, 0.014], null, { op: "sub", k: 0.01 });
      hS([0.032 * sd, eyeY, eyeZ], er + 0.0024, { k: 0.006 });
      hE([0.032 * sd, eyeY - 0.0005, eyeZ + er * 0.95], [0.0125, 0.0058, 0.0085], [0, 0, sd * 0.1], { op: "sub", k: 0.0025 });
      // 下眼睑下方的软组织
      hE([0.032 * sd, eyeY - 0.016, eyeZ + 0.004], [0.018, 0.008, 0.01], null, { k: 0.012 });
    }
    // 口鼻部位置：前突越大，嘴越靠前
    const mz = 0.103 + p * 0.036;
    const my = -0.064 - p * 0.004;
    // 鼻
    const nz = 0.108 + p * 0.022;
    if (sp.nose > 0.2) {
      const np = sp.nose;
      hC([0, eyeY + 0.012, eyeZ + 0.021], [0, -0.024, nz + 0.012 * np], 0.0075, 0.009 + 0.002 * (1 - np), { k: 0.012 });
      hS([0, -0.031, nz + 0.012 * np], 0.012 + 0.002 * (1 - np), { k: 0.01 });
      for (const sd of SIDES) {
        hE([sd * (0.013 + 0.003 * (1 - np)), -0.036, nz - 0.001], [0.0095, 0.0085, 0.0095], [0, sd * 0.3, 0], { k: 0.008 });
        hE([sd * 0.0075, -0.043, nz + 0.003 * np], [0.0042, 0.0028, 0.006], [0.45, sd * 0.25, 0], { op: "sub", k: 0.003 });
      }
    }
    if (p > 0.2) {
      // 突出的口鼻部：上唇区域饱满，扁平的鼻子长在口鼻部的上缘
      hE([0, my + 0.012, mz - 0.022], [0.045 + p * 0.004, 0.036, 0.034], null, { k: 0.02 });
      hE([0, my + 0.014, mz - 0.01], [0.032, 0.018, 0.016], null, { k: 0.014 });
    }
    if (sp.nose <= 0.2) {
      const fy = -0.032 - p * 0.004;
      const fz = mz - 0.004 - p * 0.004;
      hE([0, fy, fz], [0.019, 0.013, 0.012], null, { k: 0.01 });
      hE([0, fy + 0.02, fz - 0.012], [0.01, 0.022, 0.009], null, { k: 0.012 });
      for (const sd of SIDES) hE([sd * 0.0085, fy - 0.005, fz + 0.009], [0.0048, 0.0065, 0.007], [0.5, sd * 0.35, 0], { op: "sub", k: 0.003 });
    }
    // 嘴唇
    const L = sp.lips;
    const mw = 0.026 + (1 - L) * 0.01 + p * 0.004;
    hE([0, my + 0.006, mz + 0.002], [mw, 0.0075 * (0.6 + 0.4 * L), 0.01 + 0.002 * L], null, { k: 0.008, color: mix(faceSkin, "#4a2020", 0.18) });
    hE([0, my - 0.0065, mz - 0.001], [mw - 0.004, 0.0078 * (0.6 + 0.4 * L), 0.01 + 0.002 * L], null, { k: 0.008, color: mix(faceSkin, "#4a2020", 0.22), bone: "jaw" });
    hE([0, my, mz + 0.008], [mw, 0.0016, 0.016], null, { op: "sub", k: 0.002, color: "#2a1410" });
    for (const sd of SIDES) hS([sd * mw, my, mz - 0.004], 0.0032, { op: "sub", k: 0.004 });
    // 下颌与下巴
    const cz = mz - 0.012 - (1 - sp.chin) * 0.012 + p * 0.006;
    for (const sd of SIDES) {
      hC([sd * 0.05, -0.058, -0.005], [sd * 0.018, -0.098 - p * 0.004, cz - 0.004], 0.017, 0.016, { bone: "jaw", k: 0.02 });
      hC([sd * 0.052, -0.03, -0.012], [sd * 0.05, -0.062, -0.005], 0.012, 0.017, { bone: "jaw", k: 0.02 });
    }
    hE([0, -0.084 - p * 0.004, cz - 0.03], [0.045, 0.026 + p * 0.004, 0.045 + p * 0.01], null, { bone: "jaw", k: 0.02 });
    hE([0, -0.097 - p * 0.004, cz + 0.004 * sp.chin], [0.021, 0.016, 0.012 + 0.004 * sp.chin], null, { bone: "jaw", k: 0.014 });
    // 耳朵
    for (const sd of SIDES) {
      const es = sp.earSize;
      const ec: T3 = [sd * 0.074, -0.004, -0.008];
      hE(ec, [0.0075, 0.029 * es, 0.019 * es], [0.25, 0, sd * 0.28], { k: 0.004, wrinkle: 0.4 });
      hE(add(ec, [sd * 0.006, 0.002, 0.001]), [0.004, 0.022 * es, 0.013 * es], [0.25, 0, sd * 0.28], { op: "sub", k: 0.003 });
      hE(add(ec, [sd * 0.004, -0.004, 0.004]), [0.006, 0.009, 0.007], null, { op: "sub", k: 0.003 });
    }
  });

  // 头发 / 头部毛发
  if (sp.scalpHair > 0) {
    const vc = sp.vaultC, vr = sp.vaultR;
    hE([vc[0], vc[1] + 0.02, vc[2] - 0.025], [vr[0] * 1.08, vr[1] * 1.0, vr[2] * 1.02], [0.35, 0, 0], {
      op: "paint",
      color: sp.hairColor,
      fur: sp.scalpHair,
      falloff: 0.012,
      paints: ["color", "fur"],
    });
  }
  // 面部中央无毛（有毛的物种）
  if (sp.fur > 0.3) {
    hE([0, -0.03, 0.09 + p * 0.03], [0.048, 0.075, 0.05], null, { op: "paint", fur: 0, falloff: 0.02, paints: ["fur"] });
    for (const sd of SIDES) hE([sd * 0.074, -0.004, -0.008], [0.015, 0.035, 0.03], null, { op: "paint", fur: 0, falloff: 0.006, paints: ["fur"] });
  }

  // 衣物（智人）：腰间兽皮
  if (sp.clothing) {
    s.with({ bone: "hips", color: "#8a6546", fur: 0, wrinkle: 0.7, k: 0.012 }, () => {
      s.ellipsoid([0, hipY - 0.01, -0.006], [sp.iliacHalf + 0.03, 0.075, 0.118], null, { k: 0.02 });
      s.ellipsoid([0, hipY + 0.06, 0.0], [sp.waistW / 2 + 0.012, 0.018, sp.bellyD / 2 + 0.012], null, { color: "#5a3e28", k: 0.01 });
    });
  }
  // 赭石纹饰
  if (sp.ochre) {
    for (const sd of SIDES) {
      const sh: T3 = [sd * sp.shoulderHalf, shoulderY, -0.012];
      for (let i = 0; i < 3; i++) {
        s.torus(add(sh, [sd * 0.02, -0.08 - i * 0.022, 0]), 0.045, 0.004, [0, 0, sd * 0.13], { op: "paint", color: "#9e3a1c", falloff: 0.004, strength: 0.85 });
      }
      s.ellipsoid(H(sd * 0.05, -0.03, 0.07), [0.004, 0.02, 0.02], [0, 0, 0.5 * sd], { op: "paint", color: "#a23c1e", falloff: 0.003, strength: 0.8 });
    }
  }

  // ---------------- 精细分区 ----------------
  const neckCut = headBone[1] - 0.045 * hs;
  geo.regions.neckCut = neckCut;
  return { sculpt: s, geo };
}

/** 精细区域 = 头 ∪ 双手 ∪ 双脚（交给网格化 worker 的纯数据） */
export function fineRegion(geo: HomGeo): RegionItem[] {
  const O = geo.O, hs = geo.hs;
  const items: RegionItem[] = [
    { a: [O[0], O[1] - 0.02 * hs, O[2] + 0.02 * hs], b: [O[0], O[1] + 0.06 * hs, O[2]], r: 0.16 * hs, planeP: [0, geo.regions.neckCut, 0], planeN: [0, 1, 0] },
  ];
  for (const h of geo.regions.hands) items.push({ a: h.a, b: h.b, r: h.r, planeP: h.cut, planeN: h.cutN });
  for (const f of geo.regions.feet) items.push({ a: f.a, b: f.b, r: f.r, planeP: [0, 0.075, 0], planeN: [0, -1, 0] });
  return items;
}
