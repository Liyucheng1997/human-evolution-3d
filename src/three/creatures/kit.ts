import * as THREE from "three";
import { Sculpt, PrimOpts } from "../sculpt/sdf";
import { meshAsync } from "../sculpt/meshPool";
import type { MeshData, MeshOptions } from "../sculpt/mesher";
import { createRig, geometryFrom, skinnedFrom, Rig, Poser } from "../sculpt/rig";
import { ghostMaterial, boneMaterial, HOMOLOGY } from "../materials";
import { T3, add, sub, mul, norm, cross, lerp3, len } from "../sculpt/vec";

/**
 * 非人族生物的通用工具：
 * - 沿身体中轴生成一串脊椎骨骼（鱼、四足动物的躯干与尾巴）；
 * - 声明式骨骼规格 → 自动生成透视用骨架（按同源类别着色）；
 * - 游泳波、爬行步态等程序化动画。
 */

export interface SpineSpec {
  prefix: string;
  parent: string;
  /** 从头到尾的中轴点 */
  points: T3[];
}

/** 沿中轴创建骨骼链，返回骨骼名数组（与 points 一一对应） */
export function spineBones(s: Sculpt, sp: SpineSpec) {
  const names: string[] = [];
  sp.points.forEach((p, i) => {
    const n = `${sp.prefix}${i}`;
    s.addBone(n, i === 0 ? sp.parent : names[i - 1], p);
    names.push(n);
  });
  return names;
}

/** 在中轴上铺一连串椭球（横截面由 profile(t) 给出：t=0 头，t=1 尾） */
export function loftBody(
  s: Sculpt,
  pts: T3[],
  bones: string[],
  profile: (t: number) => { h: number; w: number; dy?: number },
  steps: number,
  o: PrimOpts = {},
) {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
  const total = curve.getLength();
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const p = curve.getPointAt(t);
    const tan = curve.getTangentAt(t);
    const pr = profile(t);
    const seg = (total / steps) * 0.9;
    // 按弧长找到最近的骨骼
    let bi = 0, best = Infinity;
    pts.forEach((q, k) => {
      const d = p.distanceTo(new THREE.Vector3(...q));
      if (d < best) {
        best = d;
        bi = k;
      }
    });
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), tan);
    s.ellipsoid([p.x, p.y + (pr.dy ?? 0), p.z], [Math.max(seg, Math.min(pr.h, pr.w) * 0.9), pr.h, pr.w], q, { bone: bones[bi], ...o });
  }
}

// ---------------------------------------------------------------------------
// 骨架规格 → 骨架雕刻

export type BoneKind = "shaft" | "pair" | "vertebra" | "rib" | "ball" | "plate" | "ray";
export interface BoneSpec {
  bone: string;
  kind: BoneKind;
  a: T3;
  b?: T3;
  r: number;
  tag: number;
  /** pair：两根骨之间的间距方向 */
  side?: T3;
  /** rib：肋骨弯向的方向（背→腹） */
  down?: T3;
}

export function skeletonFrom(skin: Sculpt, specs: BoneSpec[], extra?: (s: Sculpt) => void) {
  const s = new Sculpt({ k: 0.0, color: "#e8e0cc" });
  for (const b of skin.bones.slice(1)) s.addBone(b.name, b.parent >= 0 ? skin.bones[b.parent].name : null, b.pos);
  for (const sp of specs) {
    const o: PrimOpts = { bone: sp.bone, tag: sp.tag, k: sp.r * 0.4 };
    switch (sp.kind) {
      case "shaft": {
        const b = sp.b!;
        const d = norm(sub(b, sp.a));
        const L = len(sub(b, sp.a));
        s.cone(add(sp.a, mul(d, sp.r * 0.6)), sub(b, mul(d, sp.r * 0.6)), sp.r * 0.72, sp.r * 0.62, o);
        s.sphere(add(sp.a, mul(d, sp.r * 0.9)), sp.r * 1.05, o);
        s.sphere(sub(b, mul(d, Math.min(L * 0.2, sp.r * 0.9))), sp.r * 0.95, o);
        break;
      }
      case "pair": {
        const b = sp.b!;
        const side = sp.side ?? [0, 0, 1];
        s.cone(add(sp.a, mul(side, sp.r * 0.9)), add(b, mul(side, sp.r * 1.2)), sp.r * 0.7, sp.r * 0.55, o);
        s.cone(sub(sp.a, mul(side, sp.r * 0.9)), sub(b, mul(side, sp.r * 1.1)), sp.r * 0.55, sp.r * 0.7, o);
        break;
      }
      case "vertebra": {
        const b = sp.b ?? add(sp.a, [sp.r * 2, 0, 0]);
        const d = norm(sub(b, sp.a));
        const up = norm(cross(cross(d, [0, 1, 0]), d).map((v) => -v) as T3);
        const c = lerp3(sp.a, b, 0.5);
        const L = len(sub(b, sp.a));
        s.cone(add(c, mul(d, -L * 0.36)), add(c, mul(d, L * 0.36)), sp.r, sp.r, o);
        s.cone(c, add(c, mul(up, sp.r * 2.2)), sp.r * 0.35, sp.r * 0.2, o);
        break;
      }
      case "rib": {
        const down = sp.down ?? [0, -1, 0];
        const side = sp.side ?? [0, 0, 1];
        const pts: T3[] = [];
        const L = len(sub(sp.b!, sp.a));
        for (let k = 0; k <= 6; k++) {
          const t = k / 6;
          const a = t * Math.PI * 0.9;
          pts.push(add(sp.a, add(mul(side, Math.sin(a) * L * 0.55), mul(down, (1 - Math.cos(a)) * L * 0.5))));
        }
        s.chain(pts, pts.map(() => sp.r), o);
        break;
      }
      case "ball":
        s.sphere(sp.a, sp.r, o);
        break;
      case "plate": {
        const b = sp.b!;
        s.cone(sp.a, b, sp.r, sp.r * 0.6, o);
        break;
      }
      case "ray": {
        s.cone(sp.a, sp.b!, sp.r, sp.r * 0.5, o);
        break;
      }
    }
  }
  extra?.(s);
  return s;
}

export function applyHomology(geo: THREE.BufferGeometry) {
  const tags = geo.getAttribute("aTag") as THREE.BufferAttribute;
  const col = geo.getAttribute("color") as THREE.BufferAttribute;
  const c = new THREE.Color();
  for (let i = 0; i < tags.count; i++) {
    c.set(HOMOLOGY[Math.round(tags.getX(i))]?.color ?? HOMOLOGY[0].color);
    col.setXYZ(i, c.r, c.g, c.b);
  }
  col.needsUpdate = true;
}

/** 通用透视开关：皮肤换成幽灵材质，骨架按需在 worker 里生成 */
export function xrayController(opts: {
  key: string;
  rig: Rig;
  skins: THREE.Mesh[];
  hide?: THREE.Object3D[];
  skeleton?: () => Sculpt;
  voxel: number;
  ghostColor?: string;
  inner?: THREE.Object3D[];
}) {
  const ghost = ghostMaterial(opts.ghostColor ?? "#bfe4ff");
  const orig = opts.skins.map((m) => m.material);
  let skel: THREE.SkinnedMesh | null = null;
  let loading = false;
  let on = false;
  return {
    ghost,
    set(v: boolean) {
      on = v;
      if (v && !skel && !loading && opts.skeleton) {
        loading = true;
        const sk = opts.skeleton();
        meshAsync(`${opts.key}:skeleton`, sk.prims, { voxel: opts.voxel, rigid: true }).then((d) => {
          const g = geometryFrom(d);
          applyHomology(g);
          skel = skinnedFrom(opts.rig, g, boneMaterial());
          skel.castShadow = false;
          skel.visible = on;
        });
      }
      if (skel) skel.visible = v;
      opts.skins.forEach((m, i) => {
        m.material = v ? ghost : orig[i];
        m.castShadow = !v;
      });
      opts.hide?.forEach((o) => (o.visible = !v));
      opts.inner?.forEach((o) => (o.visible = v));
    },
  };
}

// ---------------------------------------------------------------------------

export async function skinMesh(key: string, s: Sculpt, rig: Rig, opts: MeshOptions, mat: THREE.Material) {
  const d: MeshData = await meshAsync(key, s.prims, opts);
  return skinnedFrom(rig, geometryFrom(d), mat);
}

export function newRig(s: Sculpt) {
  return createRig(s);
}

/** 游泳：沿脊椎骨骼传播的侧向波，尾部振幅更大 */
export function swimWave(P: Poser, bones: string[], t: number, amp: number, freq: number, waveLen = 0.8, axis: "y" | "x" = "y", phase = 0) {
  const n = bones.length;
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1);
    const env = 0.15 + u * u * 0.85;
    const a = Math.sin(t * freq * Math.PI * 2 - u * Math.PI * 2 * waveLen + phase) * amp * env / Math.max(1, n / 6);
    if (axis === "y") P.rot(bones[i], 0, a, 0);
    else P.rot(bones[i], 0, 0, a);
  }
}

/** 爬行动物式步态：躯干左右扭动 + 对角线四肢交替 */
export function sprawlGait(P: Poser, spine: string[], legs: Array<{ upper: string; lower: string; foot?: string; side: 1 | -1; front: boolean }>, phase: number, w: number, bend = 0.25) {
  const TAU = Math.PI * 2;
  spine.forEach((b, i) => {
    const u = i / (spine.length - 1);
    P.rot(b, 0, Math.sin(phase * TAU - u * 2.2) * bend * w * (0.4 + u), 0);
  });
  for (const L of legs) {
    const ph = phase + (L.front ? 0 : 0.5) + (L.side > 0 ? 0 : 0.5);
    const s = Math.sin(ph * TAU), c = Math.cos(ph * TAU);
    // 前后摆（绕 y）+ 抬腿（侧伸的肢体绕 x 轴抬起）
    const lift = Math.max(0, c);
    P.rot(L.upper, -L.side * lift * 0.5 * w, s * 0.55 * w * L.side, 0);
    P.rot(L.lower, L.side * lift * 0.35 * w, 0, 0);
    if (L.foot) P.rot(L.foot, 0, -s * 0.3 * w * L.side, 0);
  }
}

// ---------------------------------------------------------------------------
// 四肢：一次声明，同时生成骨骼、皮肤与透视骨架

export interface LimbOpts {
  name: string;
  side: 1 | -1;
  parent: string;
  /** 肩/髋、肘/膝、腕/踝、掌/跖末端 */
  joints: [T3, T3, T3, T3];
  radii: [number, number, number, number];
  digits: {
    count: number;
    /** 每根指头的基部偏移（相对掌末端）与方向 */
    base: (i: number) => T3;
    dir: (i: number) => T3;
    len: (i: number) => number;
    r: number;
    claw?: boolean;
    nail?: boolean;
    color?: string;
  };
  skin?: PrimOpts;
  /** 肌肉隆起的比例 */
  bulk?: number;
}

export function buildLimb(s: Sculpt, specs: BoneSpec[], o: LimbOpts) {
  const S = o.side > 0 ? "L" : "R";
  const [j0, j1, j2, j3] = o.joints;
  const [r0, r1, r2, r3] = o.radii;
  const U = `${o.name}U.${S}`, L = `${o.name}L.${S}`, H = `${o.name}H.${S}`;
  s.addBone(U, o.parent, j0);
  s.addBone(L, U, j1);
  s.addBone(H, L, j2);
  const k = Math.max(r0, r1) * 0.6;
  const bulk = o.bulk ?? 1;
  s.cone(j0, j1, r0, r1 * 0.95, { bone: U, k, ...o.skin });
  if (bulk > 0) s.ellipsoid(lerp3(j0, j1, 0.4), [r0 * 0.85 * bulk, r0 * 0.85 * bulk, r0 * 0.85 * bulk], null, { bone: U, k, ...o.skin });
  s.sphere(j1, r1 * 1.02, { bone: L, k: r1 * 0.6, ...o.skin });
  s.cone(j1, j2, r1 * 0.95, r2, { bone: L, k: r1 * 0.6, ...o.skin });
  s.cone(j2, j3, r2, r3, { bone: H, k: r2 * 0.6, ...o.skin });
  s.ellipsoid(lerp3(j2, j3, 0.5), [len(sub(j3, j2)) * 0.55, r2 * 0.7, r2 * 1.3], null, { bone: H, k: r2 * 0.5, ...o.skin });
  // 骨架
  const side: T3 = norm(cross(sub(j2, j1), [0, 1, 0]));
  specs.push({ bone: U, kind: "shaft", a: j0, b: j1, r: r0 * 0.38, tag: 6 });
  specs.push({ bone: L, kind: "pair", a: j1, b: j2, r: r1 * 0.26, tag: 7, side: len(side) > 0.1 ? side : [1, 0, 0] });
  specs.push({ bone: H, kind: "ball", a: lerp3(j2, j3, 0.18), r: r2 * 0.45, tag: 8 });
  const dg = o.digits;
  for (let i = 0; i < dg.count; i++) {
    const b = add(j3, dg.base(i));
    const d = norm(dg.dir(i));
    const Ld = dg.len(i);
    const D = `${o.name}D${i}.${S}`;
    s.addBone(D, H, b);
    const m = add(b, mul(d, Ld * 0.55));
    const tip = add(b, mul(d, Ld));
    s.cone(b, m, dg.r, dg.r * 0.85, { bone: D, k: dg.r * 0.6, ...o.skin, color: dg.color ?? o.skin?.color, fur: 0 });
    s.cone(m, tip, dg.r * 0.85, dg.r * 0.6, { bone: D, k: dg.r * 0.4, ...o.skin, color: dg.color ?? o.skin?.color, fur: 0 });
    if (dg.claw) s.cone(tip, add(tip, add(mul(d, dg.r * 1.6), [0, -dg.r * 0.8, 0])), dg.r * 0.45, dg.r * 0.08, { bone: D, k: dg.r * 0.2, color: "#2a2420", gloss: 0.8, fur: 0 });
    if (dg.nail) s.sphere(add(tip, [0, dg.r * 0.5, 0]), dg.r * 0.55, { op: "paint", falloff: dg.r * 0.4, color: "#d8c0a8", gloss: 0.9, paints: ["color", "gloss"] });
    // 掌骨（许多小骨）+ 指骨
    specs.push({ bone: H, kind: "shaft", a: lerp3(j2, j3, 0.35), b: b, r: dg.r * 0.35, tag: 8 });
    specs.push({ bone: D, kind: "shaft", a: b, b: m, r: dg.r * 0.33, tag: 9 });
    specs.push({ bone: D, kind: "shaft", a: m, b: tip, r: dg.r * 0.28, tag: 9 });
  }
  return { U, L, H, digits: Array.from({ length: dg.count }, (_, i) => `${o.name}D${i}.${S}`) };
}
