import * as THREE from "three";
import { GLSL_NOISE } from "../materials";
import { Noise3 } from "../sculpt/noise";
import { rng, disposeGroup } from "../util";

export interface EnvScene {
  group: THREE.Group;
  background: THREE.Color;
  fogColor: THREE.Color;
  fogNear: number;
  fogFar: number;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  hemiIntensity: number;
  sunColor: THREE.Color;
  sunIntensity: number;
  sunPosition: THREE.Vector3;
  rimColor: THREE.Color;
  rimIntensity: number;
  exposure: number;
  bloom: number;
  vignette: number;
  aberration: number;
  tint: THREE.Color;
  envIntensity: number;
  makeEnvMap: (pmrem: THREE.PMREMGenerator) => THREE.Texture;
  update: (t: number, dt: number, camera: THREE.Camera) => void;
  dispose: () => void;
}

export interface SkyOptions {
  top: string;
  horizon: string;
  bottom: string;
  sunDir?: THREE.Vector3;
  sunColor?: string;
  sunSize?: number;
  sunGlow?: number;
  clouds?: number;
  cloudColor?: string;
  stars?: number;
}

export function envDefaults(group: THREE.Group, sky: SkyOptions | null, o: Partial<EnvScene>): EnvScene {
  const base: EnvScene = {
    group,
    background: new THREE.Color("#000"),
    fogColor: new THREE.Color("#000"),
    fogNear: 10,
    fogFar: 60,
    hemiSky: new THREE.Color("#fff"),
    hemiGround: new THREE.Color("#444"),
    hemiIntensity: 0.3,
    sunColor: new THREE.Color("#fff"),
    sunIntensity: 2.5,
    sunPosition: new THREE.Vector3(6, 10, 6),
    rimColor: new THREE.Color("#cfe0ff"),
    rimIntensity: 0.6,
    exposure: 1,
    bloom: 0.2,
    vignette: 0.35,
    aberration: 0,
    tint: new THREE.Color(1, 1, 1),
    envIntensity: 1,
    makeEnvMap: (pmrem) => {
      const sc = new THREE.Scene();
      const dome = skyDome(sky ?? { top: "#888", horizon: "#666", bottom: "#333" }, 50);
      sc.add(dome);
      const rt = pmrem.fromScene(sc, 0.02, 0.1, 100);
      disposeGroup(dome);
      return rt.texture;
    },
    update: () => {},
    dispose: () => disposeGroup(group),
  };
  return Object.assign(base, o);
}

/** 渐变天空球：地平线雾色、太阳盘与光晕、程序化云层、星空 */
export function skyDome(o: SkyOptions, radius = 450) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTop: { value: new THREE.Color(o.top) },
      uHorizon: { value: new THREE.Color(o.horizon) },
      uBottom: { value: new THREE.Color(o.bottom) },
      uSunDir: { value: (o.sunDir ?? new THREE.Vector3(0.4, 0.5, 0.3)).clone().normalize() },
      uSunColor: { value: new THREE.Color(o.sunColor ?? "#fff6e0") },
      uSunSize: { value: o.sunSize ?? 0.9994 },
      uSunGlow: { value: o.sunGlow ?? 0.35 },
      uClouds: { value: o.clouds ?? 0 },
      uCloudColor: { value: new THREE.Color(o.cloudColor ?? "#ffffff") },
      uStars: { value: o.stars ?? 0 },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }`,
    fragmentShader: /* glsl */ `
      ${GLSL_NOISE}
      uniform vec3 uTop, uHorizon, uBottom, uSunDir, uSunColor, uCloudColor;
      uniform float uSunSize, uSunGlow, uClouds, uStars, uTime;
      varying vec3 vDir;
      void main(){
        vec3 d = normalize(vDir);
        float y = d.y;
        vec3 col = y > 0.0 ? mix(uHorizon, uTop, pow(smoothstep(0.0, 1.0, y), 0.55)) : mix(uHorizon, uBottom, smoothstep(0.0, 0.25, -y));
        float sd = max(dot(d, uSunDir), 0.0);
        col += uSunColor * pow(sd, 8.0) * uSunGlow * 0.6 + uSunColor * pow(sd, 64.0) * uSunGlow;
        col = mix(col, uSunColor * 3.0, smoothstep(uSunSize, uSunSize + 0.0003, sd));
        if (uClouds > 0.0 && y > 0.0) {
          vec2 uv = d.xz / (y + 0.12);
          float c = fbm3(vec3(uv * 1.6 + vec2(uTime * 0.004, 0.0), 1.0));
          c = smoothstep(0.52 - uClouds * 0.2, 0.8, c) * smoothstep(0.0, 0.25, y);
          vec3 cc = uCloudColor * (0.85 + 0.3 * pow(sd, 3.0));
          col = mix(col, cc, c * 0.85);
        }
        if (uStars > 0.0 && y > 0.0) {
          vec3 sp = d * 300.0;
          float s = hash13(floor(sp));
          float tw = 0.6 + 0.4 * sin(uTime * 2.0 + s * 50.0);
          col += vec3(smoothstep(0.9975, 1.0, s)) * uStars * tw * smoothstep(0.0, 0.2, y);
        }
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(radius, 48, 24), mat);
  m.frustumCulled = false;
  m.renderOrder = -10;
  m.name = "sky";
  return m;
}

// ---------------------------------------------------------------------------
// 地面

export interface GroundOptions {
  size: number;
  res?: number;
  height: (x: number, z: number) => number;
  color: (x: number, z: number, h: number, slope: number) => THREE.Color;
  roughness?: number;
  detail?: number;
  detailFreq?: number;
  caustics?: number;
  causticScale?: number;
  wet?: number;
}

export function terrain(o: GroundOptions) {
  const res = o.res ?? 160;
  const geo = new THREE.PlaneGeometry(o.size, o.size, res, res);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) pos.setY(i, o.height(pos.getX(i), pos.getZ(i)));
  geo.computeVertexNormals();
  const nrm = geo.attributes.normal as THREE.BufferAttribute;
  const cols = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const c = o.color(pos.getX(i), pos.getZ(i), pos.getY(i), 1 - nrm.getY(i));
    cols[i * 3] = c.r;
    cols[i * 3 + 1] = c.g;
    cols[i * 3 + 2] = c.b;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(cols, 3));
  const mat = groundMaterial(o);
  const m = new THREE.Mesh(geo, mat);
  m.receiveShadow = true;
  m.name = "terrain";
  return m;
}

export function groundMaterial(o: { roughness?: number; detail?: number; detailFreq?: number; caustics?: number; causticScale?: number; wet?: number }) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: o.roughness ?? 0.95, metalness: 0 });
  const u = {
    uDetail: { value: o.detail ?? 1 },
    uDetailFreq: { value: o.detailFreq ?? 3 },
    uCaustics: { value: o.caustics ?? 0 },
    uCausticScale: { value: o.causticScale ?? 1 },
    uWet: { value: o.wet ?? 0 },
    uTime: { value: 0 },
  };
  mat.userData.uniforms = u;
  mat.customProgramCacheKey = () => "ground";
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWp;")
      .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvWp = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    sh.fragmentShader = sh.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
${GLSL_NOISE}
varying vec3 vWp;
uniform float uDetail, uDetailFreq, uCaustics, uCausticScale, uWet, uTime;
float gH = 0.0;
vec3 pnArb(vec3 surf_pos, vec3 surf_norm, vec2 dHdxy, float fd) {
  vec3 sx = normalize(dFdx(surf_pos)); vec3 sy = normalize(dFdy(surf_pos));
  vec3 R1 = cross(sy, surf_norm); vec3 R2 = cross(surf_norm, sx);
  float det = dot(sx, R1) * fd;
  return normalize(abs(det) * surf_norm - sign(det) * (dHdxy.x * R1 + dHdxy.y * R2));
}
float caustic(vec2 p, float t) {
  vec2 v1 = voronoi3(vec3(p, t)).xy;
  vec2 v2 = voronoi3(vec3(p * 1.3 + 4.0, t * 1.2 + 3.0)).xy;
  return pow(1.0 - (v1.y - v1.x), 6.0) * 0.6 + pow(1.0 - (v2.y - v2.x), 8.0) * 0.4;
}`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
{
  vec3 p = vWp * uDetailFreq;
  float px = length(fwidth(p));
  float big = fbm3(vWp * 0.15);
  float mid = fbm3(p * 0.35);
  float fine = vnoise(p * 4.0) * (1.0 - smoothstep(0.5, 2.0, px * 4.0));
  gH = (mid * 0.6 + fine * 0.4) * uDetail;
  diffuseColor.rgb *= 0.78 + 0.35 * big + 0.25 * (mid - 0.5) + 0.12 * (fine - 0.5);
  // 小石子
  vec2 vv = voronoi3(p * 1.4).xy;
  float peb = (1.0 - smoothstep(0.0, 0.18, vv.x)) * step(0.72, hash13(floor(p * 1.4))) * (1.0 - smoothstep(0.5, 2.0, px * 1.4));
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.35 + 0.04, peb * uDetail);
  gH += peb * 0.4 * uDetail;
}`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
normal = pnArb(-vViewPosition, normal, vec2(dFdx(gH), dFdy(gH)) * 0.9, faceDirection);`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
roughnessFactor = mix(roughnessFactor, 0.25, uWet * smoothstep(0.4, 0.7, fbm3(vWp * 0.4)));`,
      )
      .replace(
        "#include <opaque_fragment>",
        `if (uCaustics > 0.0) {
  float c = caustic(vWp.xz * uCausticScale, uTime * 0.6);
  outgoingLight += diffuseColor.rgb * c * uCaustics;
}
#include <opaque_fragment>`,
      );
  };
  return mat;
}

// ---------------------------------------------------------------------------
// 草：实例化草叶 + 风

export interface GrassOptions {
  count: number;
  area: (rand: () => number) => [number, number] | null;
  height: [number, number];
  width: number;
  colorBase: string;
  colorTip: string;
  colorVar?: number;
  heightAt?: (x: number, z: number) => number;
  wind?: number;
  seed?: number;
  bend?: number;
  dry?: number;
}

export function grass(o: GrassOptions) {
  const seg = 5;
  const geo = new THREE.PlaneGeometry(1, 1, 1, seg);
  geo.translate(0, 0.5, 0);
  // 叶片向上收窄
  const p = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    p.setX(i, p.getX(i) * (1 - y) * 1.0);
  }
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.8, metalness: 0 });
  const u = {
    uTime: { value: 0 },
    uWind: { value: o.wind ?? 1 },
    uBase: { value: new THREE.Color(o.colorBase) },
    uTip: { value: new THREE.Color(o.colorTip) },
    uBend: { value: o.bend ?? 0.25 },
  };
  mat.userData.uniforms = u;
  mat.customProgramCacheKey = () => "grass";
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uTime, uWind, uBend; varying float vH; varying vec3 vIC;")
      .replace(
        "#include <beginnormal_vertex>",
        "#include <beginnormal_vertex>\nobjectNormal = normalize(mix(objectNormal, vec3(0.0, 1.0, 0.0), 0.65));",
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
vH = position.y;
#ifdef USE_INSTANCING
vec3 ip = instanceMatrix[3].xyz;
#else
vec3 ip = vec3(0.0);
#endif
#ifdef USE_INSTANCING_COLOR
vIC = instanceColor;
#else
vIC = vec3(1.0);
#endif
float h2 = position.y * position.y;
float gust = sin(uTime * 1.3 + ip.x * 0.35 + ip.z * 0.22) * 0.5 + sin(uTime * 2.7 + ip.x * 1.1) * 0.25 + 0.4;
transformed.z += h2 * (uBend + gust * 0.25 * uWind);
transformed.x += h2 * sin(uTime * 3.1 + ip.z * 2.0) * 0.06 * uWind;
transformed.y -= h2 * 0.12;`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform vec3 uBase, uTip; varying float vH; varying vec3 vIC;")
      .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb = mix(uBase, uTip, smoothstep(0.0, 1.0, vH)) * vIC;")
      .replace("#include <aomap_fragment>", "#include <aomap_fragment>\nreflectedLight.indirectDiffuse *= mix(0.35, 1.0, vH);");
  };
  const rand = rng(o.seed ?? 1);
  const inst = new THREE.InstancedMesh(geo, mat, o.count);
  const d = new THREE.Object3D();
  const c = new THREE.Color();
  let n = 0;
  for (let i = 0; i < o.count * 3 && n < o.count; i++) {
    const at = o.area(rand);
    if (!at) continue;
    const [x, z] = at;
    const h = o.height[0] + rand() * (o.height[1] - o.height[0]);
    d.position.set(x, o.heightAt ? o.heightAt(x, z) - 0.01 : 0, z);
    d.rotation.set((rand() - 0.5) * 0.3, rand() * Math.PI * 2, (rand() - 0.5) * 0.3);
    d.scale.set(o.width * (0.7 + rand() * 0.6), h, 1);
    d.updateMatrix();
    inst.setMatrixAt(n, d.matrix);
    const v = 1 + (rand() - 0.5) * (o.colorVar ?? 0.35);
    c.setRGB(v, v * (1 - (o.dry ?? 0) * rand() * 0.3), v * (1 - (o.dry ?? 0) * rand() * 0.5));
    inst.setColorAt(n, c);
    n++;
  }
  inst.count = n;
  inst.receiveShadow = true;
  inst.castShadow = false;
  inst.frustumCulled = false;
  return { mesh: inst, uniforms: u };
}

// ---------------------------------------------------------------------------
// 柔和粒子（尘埃、浮游物、孢子、火星）

let softTex: THREE.Texture | null = null;
export function softSprite() {
  if (softTex) return softTex;
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, "rgba(255,255,255,1)");
  gr.addColorStop(0.35, "rgba(255,255,255,0.55)");
  gr.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  softTex = new THREE.CanvasTexture(c);
  softTex.colorSpace = THREE.SRGBColorSpace;
  return softTex;
}

export function motes(count: number, box: THREE.Vector3, center: THREE.Vector3, color: string, size: number, opacity: number, seed = 1, additive = true) {
  const rand = rng(seed);
  const pos = new Float32Array(count * 3);
  const base = new Float32Array(count * 3);
  const ph = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    base[i * 3] = center.x + (rand() - 0.5) * box.x;
    base[i * 3 + 1] = center.y + (rand() - 0.5) * box.y;
    base[i * 3 + 2] = center.z + (rand() - 0.5) * box.z;
    ph[i] = rand() * 100;
  }
  pos.set(base);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({
    color,
    size,
    map: softSprite(),
    transparent: true,
    opacity,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    sizeAttenuation: true,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  return {
    points: pts,
    /** drift：漂移幅度；fall：下落/上升速度（负为上升） */
    update(t: number, drift: number, fall = 0) {
      const a = geo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < count; i++) {
        let y = base[i * 3 + 1] - fall * t;
        const lo = center.y - box.y / 2;
        y = lo + ((((y - lo) % box.y) + box.y) % box.y);
        a.setXYZ(i, base[i * 3] + Math.sin(t * 0.3 + ph[i]) * drift, y + Math.sin(t * 0.5 + ph[i] * 1.3) * drift * 0.5, base[i * 3 + 2] + Math.cos(t * 0.27 + ph[i]) * drift);
      }
      a.needsUpdate = true;
    },
  };
}

// ---------------------------------------------------------------------------
// 岩石：噪声置换的二十面体

export function rockGeometry(r: number, seed: number, flat = 0.6, rough = 0.35) {
  const geo = new THREE.IcosahedronGeometry(r, 4);
  const n = new Noise3(seed);
  const p = geo.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const d = v.clone().normalize();
    const k = 1 + n.fbm(d.x * 1.3, d.y * 1.3, d.z * 1.3, 4) * rough + n.ridged(d.x * 3, d.y * 3, d.z * 3, 3) * rough * 0.4;
    v.multiplyScalar(k);
    v.y *= v.y > 0 ? flat : 0.35;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

export function rockMaterial(color: string, o: { detailFreq?: number; roughness?: number } = {}) {
  const m = groundMaterial({ detail: 1.2, detailFreq: o.detailFreq ?? 6, roughness: o.roughness ?? 0.9 });
  m.vertexColors = false;
  m.color.set(color);
  return m;
}

export function scatter(rand: () => number, rMin: number, rMax: number, avoid?: (x: number, z: number) => boolean): [number, number] | null {
  const a = rand() * Math.PI * 2;
  const r = rMin + Math.sqrt(rand()) * (rMax - rMin);
  const x = Math.cos(a) * r, z = Math.sin(a) * r;
  if (avoid && avoid(x, z)) return null;
  return [x, z];
}

/** 叶簇贴图：在画布上画一簇小叶片（带透明），用于树冠的叶片卡 */
export function leafClusterTexture(kind: "acacia" | "broad" | "fern" | "conifer", seed = 1, hue = "#4f7a2e") {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  const rand = rng(seed);
  const col = new THREE.Color(hue);
  const shade = (k: number) => {
    const cc = col.clone().multiplyScalar(k);
    return `rgb(${Math.min(255, cc.r * 255) | 0},${Math.min(255, cc.g * 255) | 0},${Math.min(255, cc.b * 255) | 0})`;
  };
  if (kind === "acacia") {
    for (let i = 0; i < 26; i++) {
      const cx = 128 + (rand() - 0.5) * 170, cy = 128 + (rand() - 0.5) * 140;
      const a = rand() * Math.PI * 2;
      g.strokeStyle = shade(0.5);
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(cx, cy);
      g.lineTo(cx + Math.cos(a) * 40, cy + Math.sin(a) * 40);
      g.stroke();
      for (let k = 0; k < 14; k++) {
        const t = k / 14;
        const px = cx + Math.cos(a) * 40 * t, py = cy + Math.sin(a) * 40 * t;
        for (const s of [-1, 1]) {
          g.fillStyle = shade(0.75 + rand() * 0.5);
          g.beginPath();
          g.ellipse(px + Math.cos(a + s * 1.4) * 5, py + Math.sin(a + s * 1.4) * 5, 4.5, 1.6, a + s * 1.4, 0, Math.PI * 2);
          g.fill();
        }
      }
    }
  } else if (kind === "broad") {
    for (let i = 0; i < 38; i++) {
      const cx = 128 + (rand() - 0.5) * 190, cy = 128 + (rand() - 0.5) * 190;
      if (Math.hypot(cx - 128, cy - 128) > 105) continue;
      const a = rand() * Math.PI * 2;
      g.fillStyle = shade(0.6 + rand() * 0.6);
      g.beginPath();
      g.ellipse(cx, cy, 22, 9, a, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = shade(0.45);
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(cx - Math.cos(a) * 20, cy - Math.sin(a) * 20);
      g.lineTo(cx + Math.cos(a) * 20, cy + Math.sin(a) * 20);
      g.stroke();
    }
  } else if (kind === "fern") {
    g.strokeStyle = shade(0.5);
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(128, 250);
    g.quadraticCurveTo(140, 128, 128, 6);
    g.stroke();
    for (let k = 0; k < 40; k++) {
      const t = k / 40;
      const y = 250 - t * 244;
      const x = 128 + Math.sin(t * 3) * 6;
      const L = 70 * Math.sin(Math.PI * Math.min(1, t * 1.1 + 0.05));
      for (const s of [-1, 1]) {
        g.fillStyle = shade(0.7 + rand() * 0.4);
        g.beginPath();
        g.ellipse(x + s * L * 0.5, y - L * 0.12, L * 0.5, 3.2, s * -0.25, 0, Math.PI * 2);
        g.fill();
      }
    }
  } else {
    for (let i = 0; i < 400; i++) {
      const x = 128 + (rand() - 0.5) * 220, y = 128 + (rand() - 0.5) * 220;
      if (Math.hypot(x - 128, y - 128) > 110) continue;
      g.strokeStyle = shade(0.5 + rand() * 0.6);
      g.lineWidth = 2;
      const a = rand() * Math.PI;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + Math.cos(a) * 12, y + Math.sin(a) * 12);
      g.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function leafMaterial(tex: THREE.Texture, o: { translucency?: number; color?: string } = {}) {
  const m = new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.75, color: o.color ?? "#ffffff" });
  const tr = o.translucency ?? 0.35;
  m.customProgramCacheKey = () => "leaf";
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace(
      "#include <opaque_fragment>",
      `outgoingLight += diffuseColor.rgb * ${tr.toFixed(3)} * 0.6;\n#include <opaque_fragment>`,
    );
  };
  return m;
}

/** 递归树枝：返回合并后的枝干几何与末梢点列表 */
export function branchTree(o: {
  seed: number;
  trunkH: number;
  trunkR: number;
  depth: number;
  spread: number;
  up: number;
  lenDecay?: number;
  children?: number;
  flatTop?: boolean;
}) {
  const rand = rng(o.seed);
  const geos: THREE.BufferGeometry[] = [];
  const tips: Array<{ p: THREE.Vector3; dir: THREE.Vector3; r: number }> = [];
  const grow = (from: THREE.Vector3, dir: THREE.Vector3, len: number, r: number, depth: number) => {
    const mid = from.clone().addScaledVector(dir, len * 0.5).add(new THREE.Vector3((rand() - 0.5) * len * 0.15, 0, (rand() - 0.5) * len * 0.15));
    const to = from.clone().addScaledVector(dir, len);
    const curve = new THREE.CatmullRomCurve3([from, mid, to]);
    const tg = new THREE.TubeGeometry(curve, 6, 1, 7, false);
    // 按长度收窄
    const pp = tg.attributes.position as THREE.BufferAttribute;
    const cp = new THREE.Vector3();
    for (let i = 0; i < pp.count; i++) {
      const seg = Math.floor(i / 8);
      const t = seg / 6;
      curve.getPoint(t, cp);
      const rr = r * (1 - t * 0.35);
      pp.setXYZ(i, cp.x + (pp.getX(i) - cp.x) * rr, cp.y + (pp.getY(i) - cp.y) * rr, cp.z + (pp.getZ(i) - cp.z) * rr);
    }
    tg.computeVertexNormals();
    geos.push(tg);
    if (depth === 0) {
      tips.push({ p: to, dir, r });
      return;
    }
    const n = o.children ?? 3;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rand() * 1.2;
      const nd = dir.clone().multiplyScalar(o.up).add(new THREE.Vector3(Math.cos(a) * o.spread, o.flatTop ? 0.15 : 0.35, Math.sin(a) * o.spread)).normalize();
      grow(to, nd, len * (o.lenDecay ?? 0.72) * (0.8 + rand() * 0.4), r * 0.62, depth - 1);
    }
  };
  grow(new THREE.Vector3(0, 0, 0), new THREE.Vector3((rand() - 0.5) * 0.15, 1, (rand() - 0.5) * 0.15).normalize(), o.trunkH, o.trunkR, o.depth);
  return { geos, tips };
}

export function mergeGeos(geos: THREE.BufferGeometry[]) {
  let total = 0, totalIdx = 0;
  for (const g of geos) {
    total += g.attributes.position.count;
    totalIdx += g.index ? g.index.count : g.attributes.position.count;
  }
  const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), uv = new Float32Array(total * 2);
  const idx = new Uint32Array(totalIdx);
  let vo = 0, io = 0;
  for (const g of geos) {
    const p = g.attributes.position as THREE.BufferAttribute;
    pos.set(p.array as Float32Array, vo * 3);
    nor.set((g.attributes.normal as THREE.BufferAttribute).array as Float32Array, vo * 3);
    if (g.attributes.uv) uv.set((g.attributes.uv as THREE.BufferAttribute).array as Float32Array, vo * 2);
    if (g.index) {
      const src = g.index.array;
      for (let i = 0; i < src.length; i++) idx[io + i] = src[i] + vo;
      io += src.length;
    } else {
      for (let i = 0; i < p.count; i++) idx[io + i] = vo + i;
      io += p.count;
    }
    vo += p.count;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  out.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  out.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  return out;
}

export function barkMaterial(color: string, freq = 8) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.95 });
  m.customProgramCacheKey = () => "bark";
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vOp;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvOp = position;");
    sh.fragmentShader = sh.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
${GLSL_NOISE}
varying vec3 vOp;
float gB = 0.0;
vec3 pnB(vec3 sp, vec3 n, vec2 d, float fd){ vec3 sx=normalize(dFdx(sp)); vec3 sy=normalize(dFdy(sp)); vec3 R1=cross(sy,n); vec3 R2=cross(n,sx); float det=dot(sx,R1)*fd; return normalize(abs(det)*n - sign(det)*(d.x*R1+d.y*R2)); }`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
{ vec3 p = vOp * ${freq.toFixed(2)};
  float r = 1.0 - abs(vnoise(vec3(p.x * 3.0, p.y * 0.35, p.z * 3.0)) * 2.0 - 1.0);
  gB = r * 0.7 + vnoise(p * 2.0) * 0.3;
  diffuseColor.rgb *= 0.6 + 0.55 * gB; }`,
      )
      .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\nnormal = pnB(-vViewPosition, normal, vec2(dFdx(gB), dFdy(gB)) * 1.2, faceDirection);");
  };
  return m;
}
