import * as THREE from "three";
import { Sculpt } from "./sdf";
import { MeshData, meshSculpt } from "./mesher";

/**
 * 把雕刻结果变成带骨骼的 SkinnedMesh。
 * 所有骨骼的静止旋转都是单位四元数，局部轴与世界轴一致，
 * 这样程序化动画可以直接用“绕 x 轴屈膝”这类直观写法。
 */

export interface Rig {
  root: THREE.Group;
  skeleton: THREE.Skeleton;
  bones: Record<string, THREE.Bone>;
  /** 静止姿态下每根骨骼的世界坐标（相对 root） */
  rest: Record<string, THREE.Vector3>;
  sculpt: Sculpt;
}

export function geometryFrom(m: MeshData) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(m.positions, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(m.normals, 3));
  g.setAttribute("color", new THREE.BufferAttribute(m.colors, 3));
  g.setAttribute("aDetail", new THREE.BufferAttribute(m.detail, 4));
  g.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(m.skinIndex, 4));
  g.setAttribute("skinWeight", new THREE.BufferAttribute(m.skinWeight, 4));
  g.setAttribute("aTag", new THREE.BufferAttribute(m.tags, 1));
  g.setIndex(new THREE.BufferAttribute(m.index, 1));
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}

export function createRig(s: Sculpt): Rig {
  const root = new THREE.Group();
  const bones: Record<string, THREE.Bone> = {};
  const rest: Record<string, THREE.Vector3> = {};
  const list: THREE.Bone[] = [];
  s.bones.forEach((def) => {
    const b = new THREE.Bone();
    b.name = def.name;
    const parent = def.parent >= 0 ? list[def.parent] : null;
    const ppos = def.parent >= 0 ? s.bones[def.parent].pos : new THREE.Vector3();
    b.position.copy(def.pos).sub(ppos);
    if (parent) parent.add(b);
    else root.add(b);
    bones[def.name] = b;
    rest[def.name] = def.pos.clone();
    b.userData.restPos = b.position.clone();
    list.push(b);
  });
  root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(list);
  return { root, skeleton, bones, rest, sculpt: s };
}

/** 生成一张绑定到 rig 的蒙皮网格 */
export function skinnedFrom(rig: Rig, geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[]) {
  const mesh = new THREE.SkinnedMesh(geo, mat);
  rig.root.add(mesh);
  rig.root.updateMatrixWorld(true);
  mesh.bind(rig.skeleton, new THREE.Matrix4());
  mesh.frustumCulled = false;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function buildSkin(rig: Rig, voxel: number, mat: THREE.Material) {
  const t0 = performance.now();
  const data = meshSculpt(rig.sculpt, { voxel });
  const geo = geometryFrom(data);
  const mesh = skinnedFrom(rig, geo, mat);
  if (import.meta.env.DEV) console.debug(`[sculpt] ${data.vertexCount} verts, ${data.index.length / 3} tris in ${(performance.now() - t0).toFixed(0)} ms`);
  return mesh;
}

/** 把普通物体挂到骨骼上，保持其当前（静止姿态）世界位置 */
export function attach(rig: Rig, bone: string, obj: THREE.Object3D, worldPos?: THREE.Vector3) {
  const b = rig.bones[bone];
  if (worldPos) obj.position.copy(worldPos).sub(rig.rest[bone]);
  b.add(obj);
  return obj;
}

/** 挂在骨骼上的锚点，用于热点标注跟随动画 */
export function anchor(rig: Rig, bone: string, worldPos: THREE.Vector3 | [number, number, number]) {
  const o = new THREE.Object3D();
  const p = Array.isArray(worldPos) ? new THREE.Vector3(...worldPos) : worldPos;
  return attach(rig, bone, o, p);
}

// ---------------------------------------------------------------------------
// 姿态：骨骼名 → 欧拉角（弧度），可叠加、混合

export type Pose = Record<string, [number, number, number]>;

export class Poser {
  private acc = new Map<string, [number, number, number]>();
  private offsets = new Map<string, THREE.Vector3>();

  constructor(private rig: Rig) {}

  /** 以权重 w 叠加一个姿态 */
  add(pose: Pose, w = 1) {
    if (w === 0) return this;
    for (const k in pose) {
      const r = pose[k];
      const a = this.acc.get(k);
      if (a) {
        a[0] += r[0] * w;
        a[1] += r[1] * w;
        a[2] += r[2] * w;
      } else this.acc.set(k, [r[0] * w, r[1] * w, r[2] * w]);
    }
    return this;
  }

  rot(bone: string, x: number, y = 0, z = 0) {
    return this.add({ [bone]: [x, y, z] });
  }

  /** 平移某根骨骼（相对静止位置，局部坐标） */
  move(bone: string, x: number, y: number, z: number) {
    const o = this.offsets.get(bone);
    if (o) o.add(new THREE.Vector3(x, y, z));
    else this.offsets.set(bone, new THREE.Vector3(x, y, z));
    return this;
  }

  /** 写入骨骼并清空累加器 */
  apply() {
    for (const name in this.rig.bones) {
      const b = this.rig.bones[name];
      const r = this.acc.get(name);
      if (r) b.rotation.set(r[0], r[1], r[2], "YXZ");
      else b.rotation.set(0, 0, 0);
      b.position.copy(b.userData.restPos as THREE.Vector3);
      const o = this.offsets.get(name);
      if (o) b.position.add(o);
    }
    this.acc.clear();
    this.offsets.clear();
  }
}

// 常用缓动
export const ease = {
  inOut: (x: number) => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2),
  out: (x: number) => 1 - (1 - x) * (1 - x),
  in: (x: number) => x * x,
  smooth: (x: number) => {
    x = Math.min(1, Math.max(0, x));
    return x * x * (3 - 2 * x);
  },
};

/** 分段关键帧：keys = [[时间0..1, 值], ...]，在区间内平滑插值 */
export function keys(t: number, ks: Array<[number, number]>) {
  if (t <= ks[0][0]) return ks[0][1];
  for (let i = 1; i < ks.length; i++) {
    if (t <= ks[i][0]) {
      const [t0, v0] = ks[i - 1];
      const [t1, v1] = ks[i];
      const x = (t - t0) / Math.max(1e-6, t1 - t0);
      return v0 + (v1 - v0) * ease.smooth(x);
    }
  }
  return ks[ks.length - 1][1];
}
