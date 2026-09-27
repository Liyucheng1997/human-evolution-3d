import * as THREE from "three";
import { Noise3 } from "../sculpt/noise";
import { rng } from "../util";
import { GLSL_NOISE } from "../materials";
import { EnvScene, envDefaults, skyDome, terrain, motes, rockGeometry, rockMaterial, groundMaterial, softSprite } from "./common";

/** 洞穴壁画贴图：喷绘手印 + 一头野猪（参考苏拉威西 5.1 万年前的壁画风格）+ 交叉刻纹 */
function caveArtTexture() {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 512;
  const g = c.getContext("2d")!;
  const rand = rng(12);
  const spray = (x: number, y: number, r: number, color: string, n = 900) => {
    for (let i = 0; i < n; i++) {
      const a = rand() * Math.PI * 2, d = Math.pow(rand(), 0.6) * r;
      g.fillStyle = color;
      g.globalAlpha = 0.06 + rand() * 0.08;
      g.beginPath();
      g.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, 1 + rand() * 2.5, 0, Math.PI * 2);
      g.fill();
    }
  };
  // 手印：先喷颜料，再“挖出”手形
  const hand = (x: number, y: number, s: number, rot: number) => {
    spray(x, y, 70 * s, "#9c2e14", 1600);
    g.save();
    g.globalCompositeOperation = "destination-out";
    g.globalAlpha = 0.85;
    g.translate(x, y);
    g.rotate(rot);
    g.scale(s, s);
    g.beginPath();
    g.ellipse(0, 10, 22, 26, 0, 0, Math.PI * 2);
    g.fill();
    const fingers: Array<[number, number, number, number]> = [[-18, -8, 34, -0.9], [-8, -18, 44, -0.18], [2, -20, 48, 0], [12, -18, 44, 0.15], [21, -12, 34, 0.35]];
    for (const [fx, fy, L, a] of fingers) {
      g.save();
      g.translate(fx, fy);
      g.rotate(a);
      g.beginPath();
      g.roundRect(-5, -L, 10, L, 5);
      g.fill();
      g.restore();
    }
    g.beginPath();
    g.ellipse(0, 40, 14, 16, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
  };
  hand(130, 200, 1.1, -0.2);
  hand(250, 150, 0.95, 0.15);
  hand(190, 330, 1.0, -0.4);
  // 野猪
  g.globalCompositeOperation = "source-over";
  g.globalAlpha = 0.8;
  g.strokeStyle = "#7e2410";
  g.fillStyle = "#8f2c14";
  g.lineWidth = 7;
  g.lineCap = "round";
  g.beginPath();
  g.moveTo(520, 250);
  g.bezierCurveTo(560, 170, 720, 160, 800, 215);
  g.bezierCurveTo(850, 240, 880, 260, 910, 300);
  g.lineTo(870, 320);
  g.bezierCurveTo(820, 330, 760, 320, 700, 325);
  g.bezierCurveTo(630, 330, 560, 320, 520, 250);
  g.globalAlpha = 0.45;
  g.fill();
  g.globalAlpha = 0.85;
  g.stroke();
  for (const [x, dx] of [[590, -8], [640, 6], [770, -6], [820, 8]] as const) {
    g.beginPath();
    g.moveTo(x, 318);
    g.lineTo(x + dx, 390);
    g.stroke();
  }
  // 背鬃
  for (let i = 0; i < 14; i++) {
    const x = 580 + i * 18;
    g.beginPath();
    g.moveTo(x, 195 - Math.sin(i / 13 * Math.PI) * 25);
    g.lineTo(x + 6, 172 - Math.sin(i / 13 * Math.PI) * 25);
    g.stroke();
  }
  // 交叉刻纹（布隆伯斯洞穴赭石块上的图案）
  g.globalAlpha = 0.55;
  g.lineWidth = 3;
  g.strokeStyle = "#4a2616";
  for (let i = 0; i < 6; i++) {
    g.beginPath();
    g.moveTo(420 + i * 16, 400);
    g.lineTo(470 + i * 16, 480);
    g.stroke();
    g.beginPath();
    g.moveTo(470 + i * 16, 400);
    g.lineTo(420 + i * 16, 480);
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function flameMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 }, uSeed: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `${GLSL_NOISE}
      uniform float uTime, uSeed; varying vec2 vUv;
      void main(){
        vec2 uv = vUv;
        float n = fbm3(vec3(uv.x * 3.0, uv.y * 2.5 - uTime * 2.2, uSeed + uTime * 0.3));
        float w = (1.0 - uv.y) * 0.5 + 0.08;
        float shape = 1.0 - smoothstep(w * 0.5, w, abs(uv.x - 0.5 + (n - 0.5) * 0.35 * uv.y));
        shape *= smoothstep(1.0, 0.25, uv.y + (n - 0.5) * 0.5) * smoothstep(0.0, 0.08, uv.y);
        vec3 col = mix(vec3(1.0, 0.25, 0.03), vec3(1.0, 0.85, 0.45), smoothstep(0.2, 0.9, shape * (1.0 - uv.y * 0.6)));
        gl_FragColor = vec4(col * shape * 1.6, shape);
      }`,
  });
}

export function buildCave(): EnvScene {
  const g = new THREE.Group();
  const noise = new Noise3(41);
  const rand = rng(3);
  const mouth = new THREE.Vector3(-0.45, 0.1, 0.89).normalize();
  const sky = { top: "#7aa6d8", horizon: "#e8dcc4", bottom: "#6a5a48", sunDir: new THREE.Vector3(-0.5, 0.6, -0.6), clouds: 0.4 };
  g.add(skyDome(sky));

  // 洞壁：噪声置换的球壳，朝洞口方向打通
  const R = 9.5;
  const geo = new THREE.SphereGeometry(R, 180, 90);
  const p = geo.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const d = v.clone().normalize();
    let r = R * (1 + noise.fbm(d.x * 2, d.y * 2, d.z * 2, 5) * 0.28 + noise.ridged(d.x * 6, d.y * 6, d.z * 6, 3) * 0.08);
    const m = d.dot(mouth);
    if (m > 0.82) r *= 1 + Math.pow((m - 0.82) / 0.18, 2) * 5;
    v.copy(d).multiplyScalar(r);
    v.y = v.y * 0.62 + 1.2;
    if (v.y < -0.3) v.y = -0.3 - (v.y + 0.3) * 0.05;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  const wallMat = groundMaterial({ detail: 1.4, detailFreq: 2.5, roughness: 0.92 });
  wallMat.vertexColors = false;
  wallMat.color.set("#6e5a48");
  wallMat.side = THREE.BackSide;
  const wall = new THREE.Mesh(geo, wallMat);
  wall.receiveShadow = true;
  g.add(wall);

  // 地面
  const height = (x: number, z: number) => noise.fbm(x * 0.3, 1, z * 0.3, 3) * 0.12 * THREE.MathUtils.smoothstep(Math.hypot(x - 2.2, z - 1.2), 1.2, 3) + THREE.MathUtils.smoothstep(Math.hypot(x, z), 6, 11) * 0.8;
  const floor = terrain({
    size: 40,
    res: 160,
    height,
    color: (x, z) => {
      const n = noise.fbm(x * 0.4, 3, z * 0.4, 3) * 0.5 + 0.5;
      const c = new THREE.Color("#5a4838").lerp(new THREE.Color("#7a6450"), n);
      const ash = Math.max(0, 1 - Math.hypot(x - 2.2, z - 1.2) / 1.6);
      return c.lerp(new THREE.Color("#3a3430"), ash * 0.8);
    },
    detail: 1.2,
    detailFreq: 5,
  });
  g.add(floor);

  // 钟乳石
  const stal = rockMaterial("#8a7662", { detailFreq: 10 });
  for (let i = 0; i < 40; i++) {
    const a = rand() * Math.PI * 2, r = 2 + rand() * 6;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const d = new THREE.Vector3(x, 0, z).normalize();
    if (d.dot(mouth) > 0.7) continue;
    const h = 0.3 + rand() * 1.4;
    const cg = new THREE.ConeGeometry(0.06 + rand() * 0.12, h, 8, 4);
    const m = new THREE.Mesh(cg, stal);
    m.rotation.x = Math.PI;
    m.position.set(x, 6.3 - r * 0.25 - h / 2 + noise.noise(x, 0, z) * 0.5, z);
    g.add(m);
  }

  // 壁画
  const art = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 2.1), new THREE.MeshStandardMaterial({ map: caveArtTexture(), transparent: true, roughness: 0.95, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }));
  const artDir = new THREE.Vector3(0.35, 0, -0.94).normalize();
  // 找到该方向上洞壁的距离
  const ray = new THREE.Raycaster(new THREE.Vector3(0, 2.4, 0), artDir);
  const hit = ray.intersectObject(wall)[0];
  const dist = hit ? hit.distance - 0.12 : 7;
  art.position.set(artDir.x * dist, 2.4, artDir.z * dist);
  art.lookAt(0, 2.4, 0);
  g.add(art);

  // 火塘
  const fire = new THREE.Group();
  fire.position.set(2.2, 0, 1.2);
  const logMat = new THREE.MeshStandardMaterial({ color: "#2e2016", roughness: 1, emissive: new THREE.Color("#ff5a10"), emissiveIntensity: 0.25 });
  for (let i = 0; i < 5; i++) {
    const l = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 0.9, 7), logMat);
    l.rotation.set(Math.PI / 2 - 0.3, 0, (i / 5) * Math.PI * 2);
    l.position.set(Math.cos((i / 5) * Math.PI * 2) * 0.16, 0.12, Math.sin((i / 5) * Math.PI * 2) * 0.16);
    l.lookAt(0, 0.45, 0);
    l.rotateX(Math.PI / 2);
    l.castShadow = true;
    fire.add(l);
  }
  const stoneMat = rockMaterial("#5e5248");
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * Math.PI * 2;
    const s = new THREE.Mesh(rockGeometry(0.11 + rand() * 0.05, 70 + i), stoneMat);
    s.position.set(Math.cos(a) * 0.55, 0.04, Math.sin(a) * 0.55);
    s.castShadow = true;
    fire.add(s);
  }
  const embersBed = new THREE.Mesh(new THREE.CircleGeometry(0.4, 24), new THREE.MeshBasicMaterial({ color: "#ff7a2a", transparent: true, opacity: 0.8 }));
  embersBed.rotation.x = -Math.PI / 2;
  embersBed.position.y = 0.02;
  fire.add(embersBed);
  const flames: THREE.Mesh[] = [];
  for (let i = 0; i < 5; i++) {
    const fm = flameMaterial();
    fm.uniforms.uSeed.value = i * 3.7;
    const f = new THREE.Mesh(new THREE.PlaneGeometry(0.55 - i * 0.05, 0.95 - i * 0.08), fm);
    f.position.set((rand() - 0.5) * 0.15, 0.5 - i * 0.03, (rand() - 0.5) * 0.15);
    f.rotation.y = (i / 5) * Math.PI;
    fire.add(f);
    flames.push(f);
  }
  const light = new THREE.PointLight("#ffa05a", 6, 12, 1.7);
  light.position.set(0, 0.7, 0);
  light.castShadow = true;
  light.shadow.mapSize.set(1024, 1024);
  light.shadow.bias = -0.002;
  fire.add(light);
  const sparks = motes(80, new THREE.Vector3(0.6, 3, 0.6), new THREE.Vector3(0, 1.6, 0), "#ffb060", 0.035, 1, 5);
  fire.add(sparks.points);
  // 烟
  const smoke: THREE.Sprite[] = [];
  for (let i = 0; i < 14; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: softSprite(), color: "#6b625a", transparent: true, opacity: 0.12, depthWrite: false }));
    s.userData.ph = i / 14;
    fire.add(s);
    smoke.push(s);
  }
  g.add(fire);

  // 散落的骨头、石器与兽皮
  const boneMat = new THREE.MeshStandardMaterial({ color: "#d8cdb4", roughness: 0.7 });
  for (let i = 0; i < 6; i++) {
    const b = new THREE.Mesh(new THREE.CapsuleGeometry(0.018, 0.22 + rand() * 0.1, 4, 8), boneMat);
    b.rotation.set(Math.PI / 2, 0, rand() * 6);
    b.position.set(1.2 + rand() * 2.5, 0.02, 2.2 + rand() * 1.2);
    b.castShadow = true;
    g.add(b);
  }
  const hide = new THREE.Mesh(new THREE.CircleGeometry(0.8, 9), new THREE.MeshStandardMaterial({ color: "#7a5a3c", roughness: 1 }));
  hide.rotation.x = -Math.PI / 2;
  hide.scale.set(1.3, 0.9, 1);
  hide.position.set(-1.6, 0.015, 1.6);
  hide.receiveShadow = true;
  g.add(hide);

  const dust = motes(200, new THREE.Vector3(12, 5, 12), new THREE.Vector3(0, 2.5, 0), "#ffd9a8", 0.03, 0.35, 2);
  g.add(dust.points);

  return envDefaults(g, sky, {
    background: new THREE.Color("#120d0a"),
    fogColor: new THREE.Color("#1a120d"),
    fogNear: 9,
    fogFar: 40,
    hemiSky: new THREE.Color("#9fb0c8"),
    hemiGround: new THREE.Color("#3a2a20"),
    hemiIntensity: 0.45,
    sunColor: new THREE.Color("#c8d8f0"),
    sunIntensity: 1.7,
    sunPosition: new THREE.Vector3(-3, 4.5, 6),
    rimColor: new THREE.Color("#ffb070"),
    rimIntensity: 0.9,
    exposure: 1.0,
    bloom: 0.35,
    vignette: 0.42,
    envIntensity: 0.55,
    update(t) {
      flames.forEach((f, i) => {
        (f.material as THREE.ShaderMaterial).uniforms.uTime.value = t;
        f.rotation.y = t * 0.2 + (i / 5) * Math.PI;
      });
      light.intensity = 6 + Math.sin(t * 11) * 0.8 + Math.sin(t * 27) * 0.5 + Math.sin(t * 4.3) * 0.7;
      light.position.x = Math.sin(t * 7) * 0.05;
      sparks.update(t, 0.2, -0.9);
      smoke.forEach((s) => {
        const ph = (t * 0.12 + s.userData.ph) % 1;
        s.position.set(Math.sin(ph * 9 + s.userData.ph * 20) * 0.3 * ph, 0.8 + ph * 4, Math.cos(ph * 7) * 0.3 * ph);
        s.scale.setScalar(0.4 + ph * 2.2);
        s.material.opacity = 0.12 * Math.sin(ph * Math.PI);
      });
      dust.update(t, 0.3, 0.02);
    },
  });
}
