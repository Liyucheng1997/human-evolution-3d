import * as THREE from "three";

/**
 * 程序化生物材质：
 * - 顶点色给出分区配色（背深腹浅、面部、指甲……）；
 * - aDetail 通道控制毛发长度 / 鳞片 / 皱纹 / 光泽；
 * - 片元着色器在“静止姿态坐标”上计算 Voronoi 鳞片、皱纹与毛孔，
 *   动画时纹理贴在皮肤上不会滑动；
 * - 同一材质加上 FUR_SHELL 宏即成为壳层毛发的一层。
 */

export const GLSL_NOISE = /* glsl */ `
float hash13(vec3 p3) {
  p3 = fract(p3 * 0.1031);
  p3 += dot(p3, p3.zyx + 31.32);
  return fract((p3.x + p3.y) * p3.z);
}
vec3 hash33(vec3 p3) {
  p3 = fract(p3 * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yxz + 33.33);
  return fract((p3.xxy + p3.yxx) * p3.zyx);
}
float vnoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash13(i), hash13(i + vec3(1,0,0)), f.x), mix(hash13(i + vec3(0,1,0)), hash13(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(hash13(i + vec3(0,0,1)), hash13(i + vec3(1,0,1)), f.x), mix(hash13(i + vec3(0,1,1)), hash13(i + vec3(1,1,1)), f.x), f.y),
    f.z);
}
float fbm3(vec3 p) {
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + 11.7; a *= 0.5; }
  return s;
}
// Voronoi：返回 (F1, F2)
vec2 voronoi3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  float d1 = 8.0, d2 = 8.0;
  for (int z = -1; z <= 1; z++)
  for (int y = -1; y <= 1; y++)
  for (int x = -1; x <= 1; x++) {
    vec3 g = vec3(float(x), float(y), float(z));
    vec3 o = hash33(i + g);
    vec3 r = g + o - f;
    float d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) { d2 = d; }
  }
  return sqrt(vec2(d1, d2));
}
`;

export interface OrganicOptions {
  roughness?: number;
  metalness?: number;
  sheen?: number;
  sheenColor?: THREE.ColorRepresentation;
  sheenRoughness?: number;
  clearcoat?: number;
  clearcoatRoughness?: number;
  /** 鳞片尺寸（每单位鳞片数） */
  scaleFreq?: number;
  /** 鳞片在各轴向的拉伸（沿身体方向拉长成菱形鳞） */
  scaleAniso?: [number, number, number];
  /** 皱纹频率 */
  wrinkleFreq?: number;
  /** 细节凹凸强度 */
  bump?: number;
  /** 毛孔 / 细颗粒强度 */
  pores?: number;
  poreFreq?: number;
  /** 底色斑驳 */
  mottle?: number;
  mottleFreq?: number;
  /** 半透明（显微镜下的细胞、幼体） */
  opacity?: number;
  transmission?: number;
  emissive?: THREE.ColorRepresentation;
  emissiveIntensity?: number;
  /** 边缘光（细胞膜的菲涅尔） */
  rim?: number;
  rimColor?: THREE.ColorRepresentation;
  side?: THREE.Side;
  flatShading?: boolean;
  /** 条纹：沿某轴的周期性深色带（鱼的肌节、斑纹） */
  stripes?: { axis: [number, number, number]; freq: number; strength: number; chevron?: number };
  vertexColors?: boolean;
}

export interface FurOptions {
  shells: number;
  /** 毛长（场景单位），会乘以顶点的毛发通道 */
  length: number;
  /** 每单位的毛发根数（格子密度） */
  density: number;
  /** 梳理方向（物体空间），越到毛尖偏移越大 */
  comb?: [number, number, number];
  /** 毛根到毛尖的明暗 */
  rootDark?: number;
  tipLight?: number;
  /** 毛色相对皮肤色的倍率 */
  tint?: THREE.ColorRepresentation;
  /** 毛发粗细 0–1 */
  thickness?: number;
}

let matSerial = 0;

export function organicMaterial(o: OrganicOptions = {}, fur?: { opts: FurOptions; shell: number }) {
  const mat = new THREE.MeshPhysicalMaterial({
    color: "#ffffff",
    vertexColors: o.vertexColors ?? true,
    roughness: o.roughness ?? 0.6,
    metalness: o.metalness ?? 0,
    sheen: o.sheen ?? 0,
    sheenColor: new THREE.Color(o.sheenColor ?? "#ffffff"),
    sheenRoughness: o.sheenRoughness ?? 0.6,
    clearcoat: o.clearcoat ?? 0,
    clearcoatRoughness: o.clearcoatRoughness ?? 0.4,
    transparent: (o.opacity ?? 1) < 1,
    opacity: o.opacity ?? 1,
    transmission: o.transmission ?? 0,
    emissive: new THREE.Color(o.emissive ?? "#000000"),
    emissiveIntensity: o.emissiveIntensity ?? 1,
    side: o.side ?? THREE.FrontSide,
    flatShading: o.flatShading ?? false,
    depthWrite: (o.opacity ?? 1) >= 1,
  });
  const uniforms = {
    uScaleFreq: { value: o.scaleFreq ?? 30 },
    uScaleAniso: { value: new THREE.Vector3(...(o.scaleAniso ?? [1, 1, 1])) },
    uWrinkleFreq: { value: o.wrinkleFreq ?? 40 },
    uBump: { value: o.bump ?? 1 },
    uPores: { value: o.pores ?? 0 },
    uPoreFreq: { value: o.poreFreq ?? 400 },
    uMottle: { value: o.mottle ?? 0.15 },
    uMottleFreq: { value: o.mottleFreq ?? 6 },
    uRim: { value: o.rim ?? 0 },
    uRimColor: { value: new THREE.Color(o.rimColor ?? "#ffffff") },
    uStripeAxis: { value: new THREE.Vector3(...(o.stripes?.axis ?? [1, 0, 0])).normalize() },
    uStripeFreq: { value: o.stripes?.freq ?? 0 },
    uStripeStrength: { value: o.stripes?.strength ?? 0 },
    uStripeChevron: { value: o.stripes?.chevron ?? 0 },
    // 毛发
    uShellT: { value: 0 },
    uFurLen: { value: 0 },
    uFurDensity: { value: 100 },
    uComb: { value: new THREE.Vector3() },
    uRootDark: { value: 0.3 },
    uTipLight: { value: 1.15 },
    uFurTint: { value: new THREE.Color("#ffffff") },
    uFurThick: { value: 0.6 },
    uXray: { value: 0 },
  };
  if (fur) {
    const f = fur.opts;
    uniforms.uShellT.value = (fur.shell + 1) / f.shells;
    uniforms.uFurLen.value = f.length;
    uniforms.uFurDensity.value = f.density;
    uniforms.uComb.value.set(...(f.comb ?? [0, -0.4, 0]));
    uniforms.uRootDark.value = f.rootDark ?? 0.3;
    uniforms.uTipLight.value = f.tipLight ?? 1.15;
    uniforms.uFurTint.value.set(f.tint ?? "#ffffff");
    uniforms.uFurThick.value = f.thickness ?? 0.6;
  }
  mat.userData.uniforms = uniforms;
  const key = `organic${fur ? "-fur" : ""}${o.stripes ? "-stripe" : ""}${o.rim ? "-rim" : ""}`;
  mat.customProgramCacheKey = () => key;
  const defs: Record<string, string> = {};
  if (fur) defs.FUR_SHELL = "";
  if (o.stripes) defs.USE_STRIPES = "";
  if (o.rim) defs.USE_RIM = "";
  (mat as unknown as { defines: Record<string, string> }).defines = defs;
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        /* glsl */ `#include <common>
attribute vec4 aDetail;
varying vec4 vDetail;
varying vec3 vRest;
varying vec3 vRestN;
uniform float uShellT;
uniform float uFurLen;
uniform vec3 uComb;`,
      )
      .replace(
        "#include <begin_vertex>",
        /* glsl */ `#include <begin_vertex>
vRest = position;
vRestN = normal;
vDetail = aDetail;`,
      )
      .replace(
        "#include <skinning_vertex>",
        /* glsl */ `#include <skinning_vertex>
#ifdef FUR_SHELL
{
  float fl = uFurLen * aDetail.x;
  transformed += normalize(objectNormal) * uShellT * fl;
  transformed += uComb * uShellT * uShellT * fl;
}
#endif`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        /* glsl */ `#include <common>
${GLSL_NOISE}
varying vec4 vDetail;
varying vec3 vRest;
varying vec3 vRestN;
uniform float uScaleFreq;
uniform vec3 uScaleAniso;
uniform float uWrinkleFreq;
uniform float uBump;
uniform float uPores;
uniform float uPoreFreq;
uniform float uMottle;
uniform float uMottleFreq;
uniform float uRim;
uniform vec3 uRimColor;
uniform vec3 uStripeAxis;
uniform float uStripeFreq;
uniform float uStripeStrength;
uniform float uStripeChevron;
uniform float uShellT;
uniform float uFurDensity;
uniform vec3 uComb;
uniform float uRootDark;
uniform float uTipLight;
uniform vec3 uFurTint;
uniform float uFurThick;
float gCavity = 0.0;
float gHeight = 0.0;

vec3 perturbNormalArbX(vec3 surf_pos, vec3 surf_norm, vec2 dHdxy, float faceDir) {
  vec3 vSigmaX = normalize(dFdx(surf_pos.xyz));
  vec3 vSigmaY = normalize(dFdy(surf_pos.xyz));
  vec3 R1 = cross(vSigmaY, surf_norm);
  vec3 R2 = cross(surf_norm, vSigmaX);
  float fDet = dot(vSigmaX, R1) * faceDir;
  vec3 vGrad = sign(fDet) * (dHdxy.x * R1 + dHdxy.y * R2);
  return normalize(abs(fDet) * surf_norm - vGrad);
}

// 表面高度场：鳞片 + 皱纹 + 毛孔。w 为抗锯齿衰减
float surfaceHeight(vec3 p, out float cavity) {
  float h = 0.0;
  cavity = 0.0;
  float px = length(fwidth(p));
  if (vDetail.y > 0.01) {
    vec3 sp = p * uScaleFreq * uScaleAniso;
    vec2 v = voronoi3(sp);
    float edge = v.y - v.x;
    float fade = 1.0 - smoothstep(0.25, 0.8, px * uScaleFreq);
    float s = smoothstep(0.0, 0.35, edge) * (1.0 - v.x * 0.55);
    h += s * vDetail.y * fade * 0.6;
    cavity += (1.0 - smoothstep(0.0, 0.18, edge)) * vDetail.y * fade;
  }
  if (vDetail.z > 0.01) {
    float fade = 1.0 - smoothstep(0.3, 1.0, px * uWrinkleFreq);
    vec3 wp = p * uWrinkleFreq;
    float r = 1.0 - abs(vnoise(wp * vec3(1.0, 2.6, 1.0)) * 2.0 - 1.0);
    float w2 = vnoise(wp * 2.3 + 5.0);
    h += (r * r * 0.7 + w2 * 0.3) * vDetail.z * fade * 0.5;
    cavity += (1.0 - r) * vDetail.z * fade * 0.4;
  }
  if (uPores > 0.0) {
    float fade = 1.0 - smoothstep(0.3, 1.0, px * uPoreFreq);
    h += (vnoise(p * uPoreFreq) - 0.5) * uPores * fade * 0.08;
  }
  return h;
}`,
      )
      .replace(
        "#include <color_fragment>",
        /* glsl */ `#include <color_fragment>
{
#ifdef FUR_SHELL
  // 每个格子一根毛：随机高度决定能伸到第几层，截面随高度变细
  vec3 fp = (vRest + uComb * uShellT * 0.35) * uFurDensity;
  vec3 cell = floor(fp);
  vec3 f = fract(fp) - hash33(cell) * 0.5 - 0.25;
  float hgt = 0.35 + 0.65 * hash13(cell);
  float rad = uFurThick * (1.0 - uShellT / max(hgt, 0.001)) * 0.5;
  float cov = 1.0 - smoothstep(rad * 0.55, rad, length(f));
  if (vDetail.x < 0.03 || uShellT > hgt || cov < 0.02) discard;
  diffuseColor.a = cov;
  float t = uShellT;
  diffuseColor.rgb *= uFurTint * mix(uRootDark, uTipLight, t) * (0.85 + 0.3 * hash13(cell + 7.0));
#else
  gHeight = surfaceHeight(vRest, gCavity);
  float m = fbm3(vRest * uMottleFreq);
  diffuseColor.rgb *= 1.0 + (m - 0.5) * 2.0 * uMottle;
  diffuseColor.rgb *= 1.0 - clamp(gCavity, 0.0, 1.0) * 0.3;
#ifdef USE_STRIPES
  {
    float a = dot(vRest, uStripeAxis);
    vec3 perp = vRest - uStripeAxis * a;
    a += abs(perp.y) * uStripeChevron;
    float st = 0.5 + 0.5 * cos(a * uStripeFreq * 6.2831853);
    diffuseColor.rgb *= 1.0 - uStripeStrength * smoothstep(0.75, 1.0, st);
  }
#endif
#endif
}`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        /* glsl */ `#include <normal_fragment_maps>
#ifndef FUR_SHELL
{
  vec2 dHdxy = vec2(dFdx(gHeight), dFdy(gHeight)) * uBump;
  normal = perturbNormalArbX(-vViewPosition, normal, dHdxy, faceDirection);
}
#endif`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        /* glsl */ `#include <roughnessmap_fragment>
roughnessFactor = clamp(roughnessFactor * mix(1.0, 0.45, vDetail.w) + gCavity * 0.15, 0.04, 1.0);`,
      )
      .replace(
        "#include <aomap_fragment>",
        /* glsl */ `#include <aomap_fragment>
reflectedLight.indirectDiffuse *= 1.0 - clamp(gCavity, 0.0, 1.0) * 0.55;
reflectedLight.directDiffuse *= 1.0 - clamp(gCavity, 0.0, 1.0) * 0.35;`,
      )
      .replace(
        "#include <opaque_fragment>",
        /* glsl */ `#ifdef USE_RIM
{
  float fr = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 2.5);
  outgoingLight += uRimColor * fr * uRim;
  diffuseColor.a = mix(diffuseColor.a, 1.0, fr * 0.6);
}
#endif
#include <opaque_fragment>`,
      );
  };
  mat.name = `organic-${matSerial++}`;
  return mat;
}

/** 为一张蒙皮网格生成壳层毛发（共享同一骨架） */
export function furShells(base: THREE.SkinnedMesh, look: OrganicOptions, fur: FurOptions, geo?: THREE.BufferGeometry) {
  const group = new THREE.Group();
  group.name = "fur";
  for (let i = 0; i < fur.shells; i++) {
    const mat = organicMaterial({ ...look, bump: 0 }, { opts: fur, shell: i });
    mat.alphaToCoverage = true;
    const m = new THREE.SkinnedMesh(geo ?? base.geometry, mat);
    m.bind(base.skeleton, base.bindMatrix);
    m.frustumCulled = false;
    m.castShadow = i < 2;
    m.receiveShadow = true;
    m.renderOrder = 1 + i * 0.01;
    group.add(m);
  }
  return group;
}

/** 透视模式下的“幽灵皮肤”：边缘亮、中间透明 */
export function ghostMaterial(color: THREE.ColorRepresentation = "#9fd8ff") {
  const mat = new THREE.MeshStandardMaterial({
    color,
    transparent: true,
    depthWrite: false,
    roughness: 1,
    metalness: 0,
    emissive: new THREE.Color(color),
    emissiveIntensity: 0.35,
    side: THREE.FrontSide,
  });
  mat.customProgramCacheKey = () => "ghost";
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <opaque_fragment>",
      /* glsl */ `{
  float fr = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 2.2);
  diffuseColor.a = 0.04 + fr * 0.55;
  outgoingLight = mix(outgoingLight, emissive * 2.0, fr * 0.6);
}
#include <opaque_fragment>`,
    );
  };
  return mat;
}

/** 眼球：带虹膜、瞳孔与角膜高光 */
export function eyeMaterial(iris: THREE.ColorRepresentation = "#5a3a1a", opts: { pupil?: number; irisSize?: number; sclera?: THREE.ColorRepresentation; slit?: boolean } = {}) {
  const mat = new THREE.MeshPhysicalMaterial({
    color: "#ffffff",
    roughness: 0.25,
    clearcoat: 1,
    clearcoatRoughness: 0.03,
  });
  const u = {
    uIris: { value: new THREE.Color(iris) },
    uSclera: { value: new THREE.Color(opts.sclera ?? "#e9e2d6") },
    uPupil: { value: opts.pupil ?? 0.35 },
    uIrisSize: { value: opts.irisSize ?? 0.5 },
    uSlit: { value: opts.slit ? 1 : 0 },
  };
  mat.customProgramCacheKey = () => "eye";
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vEyeP;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvEyeP = normalize(position);");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
${GLSL_NOISE}
varying vec3 vEyeP;
uniform vec3 uIris; uniform vec3 uSclera; uniform float uPupil; uniform float uIrisSize; uniform float uSlit;`,
      )
      .replace(
        "#include <color_fragment>",
        /* glsl */ `#include <color_fragment>
{
  // 眼球朝 +z：用与 z 轴的夹角判断虹膜 / 瞳孔
  float ang = acos(clamp(vEyeP.z, -1.0, 1.0));
  float r = ang / (3.14159 * 0.5);
  vec2 q = vEyeP.xy;
  float ir = uIrisSize;
  vec3 col = uSclera;
  // 巩膜边缘略红、暗
  col *= mix(1.0, 0.82, smoothstep(0.6, 1.0, r));
  float fib = vnoise(vec3(atan(q.y, q.x) * 12.0, r * 30.0, 0.0));
  vec3 irisCol = uIris * (0.75 + 0.5 * fib) * mix(1.25, 0.7, smoothstep(0.0, ir, r));
  float pupilR = uPupil * ir;
  float pr = uSlit > 0.5 ? length(vec2(q.x * 3.2, q.y)) * 0.64 : r;
  col = mix(col, irisCol, 1.0 - smoothstep(ir - 0.03, ir, r));
  col = mix(col, vec3(0.015), 1.0 - smoothstep(pupilR - 0.02, pupilR, pr));
  // 虹膜外缘深色环
  col *= 1.0 - 0.5 * smoothstep(ir - 0.08, ir - 0.01, r) * (1.0 - smoothstep(ir - 0.01, ir + 0.01, r));
  diffuseColor.rgb = col;
}`,
      );
  };
  return mat;
}

/** 骨骼透视层的同源分类配色 */
export const HOMOLOGY = [
  { id: 0, name: "其他骨骼", color: "#e8e0cc" },
  { id: 1, name: "颅骨", color: "#f1e6c8" },
  { id: 2, name: "颌", color: "#ff8a4c" },
  { id: 3, name: "脊柱 / 脊索", color: "#b9c7d8" },
  { id: 4, name: "肋骨", color: "#a8b0b8" },
  { id: 5, name: "肩带 / 腰带", color: "#b58cff" },
  { id: 6, name: "一根骨：肱骨 / 股骨", color: "#4f9dff" },
  { id: 7, name: "两根骨：桡尺骨 / 胫腓骨", color: "#3fd08a" },
  { id: 8, name: "许多小骨：腕 / 踝", color: "#ffd24a" },
  { id: 9, name: "指 / 趾", color: "#ff6fa8" },
  { id: 10, name: "鳍条 / 鳃弓", color: "#7fe0f0" },
  { id: 11, name: "听小骨", color: "#ff4040" },
] as const;

export function boneMaterial() {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0, emissive: new THREE.Color("#ffffff"), emissiveIntensity: 0.18 });
  mat.customProgramCacheKey = () => "bone";
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance *= diffuseColor.rgb;");
  };
  return mat;
}
