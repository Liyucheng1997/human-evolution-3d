import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { CSS2DRenderer, CSS2DObject } from "three/examples/jsm/renderers/CSS2DRenderer.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { GTAOPass } from "three/examples/jsm/postprocessing/GTAOPass.js";
import type { Stage, Hotspot } from "../data/stages";
import { modelBuilders, prefetchers } from "./models";
import { buildEnvironment, type EnvScene } from "./environment";
import type { StageModel } from "./util";

export interface AppOptions {
  canvas: HTMLCanvasElement;
  labelRoot: HTMLElement;
  onHotspot: (h: Hotspot, index: number) => void;
  onLoading?: (loading: boolean) => void;
  onModel?: (model: StageModel) => void;
}

const easeInOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uVignette: { value: 0.35 },
    uGrain: { value: 0.035 },
    uAberration: { value: 0 },
    uTint: { value: new THREE.Color(1, 1, 1) },
  },
  vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float uTime; uniform float uVignette; uniform float uGrain; uniform float uAberration; uniform vec3 uTint;
    varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
    void main(){
      vec2 c = vUv - 0.5;
      vec3 col;
      if (uAberration > 0.0) {
        vec2 off = c * uAberration;
        col = vec3(texture2D(tDiffuse, vUv + off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - off).b);
      } else col = texture2D(tDiffuse, vUv).rgb;
      col *= uTint;
      float v = smoothstep(0.85, 0.2, length(c * vec2(1.0, 0.85)));
      col *= mix(1.0 - uVignette, 1.0, v);
      col += (h(vUv * 1000.0 + fract(uTime) * 17.0) - 0.5) * uGrain;
      gl_FragColor = vec4(col, 1.0);
    }`,
};

export class EvolutionApp {
  renderer: THREE.WebGLRenderer;
  labelRenderer: CSS2DRenderer;
  scene = new THREE.Scene();
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  hemi: THREE.HemisphereLight;
  sun: THREE.DirectionalLight;
  rim: THREE.DirectionalLight;
  fog: THREE.Fog;
  composer: EffectComposer;
  private gtao: GTAOPass;
  private bloom: UnrealBloomPass;
  private grade: ShaderPass;
  private pmrem: THREE.PMREMGenerator;
  private envTex: THREE.Texture | null = null;

  private model: StageModel | null = null;
  private env: EnvScene | null = null;
  private clock = new THREE.Clock();
  elapsed = 0;
  private camAnim: { from: THREE.Vector3; to: THREE.Vector3; tFrom: THREE.Vector3; tTo: THREE.Vector3; t: number; dur: number } | null = null;
  private labels: CSS2DObject[] = [];
  private currentStage: Stage | null = null;
  private token = 0;
  private camLocal = new THREE.Vector3();
  private followPrev = new THREE.Vector3();
  private hasFollowPrev = false;
  private modelIn = 1;
  paused = false;
  xray = false;
  showHotspots = true;
  private opts: AppOptions;
  private fpsAcc = { t: 0, n: 0 };
  private quality = 1;

  constructor(opts: AppOptions) {
    this.opts = opts;
    this.renderer = new THREE.WebGLRenderer({ canvas: opts.canvas, antialias: false, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.pmrem = new THREE.PMREMGenerator(this.renderer);

    this.labelRenderer = new CSS2DRenderer({ element: opts.labelRoot });
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.02, 600);
    this.camera.position.set(4, 3, 8);

    this.controls = new OrbitControls(this.camera, opts.labelRoot);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.enablePan = false;
    this.controls.maxPolarAngle = Math.PI * 0.53;
    this.controls.autoRotate = true;
    this.controls.autoRotateSpeed = 0.35;

    this.fog = new THREE.Fog("#000", 10, 40);
    this.scene.fog = this.fog;
    this.hemi = new THREE.HemisphereLight("#fff", "#444", 0.4);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight("#fff", 2);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.015;
    this.sun.shadow.radius = 3;
    this.scene.add(this.sun, this.sun.target);
    this.rim = new THREE.DirectionalLight("#cfe0ff", 0.8);
    this.scene.add(this.rim);

    // ---- 后期 ----
    const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.gtao = new GTAOPass(this.scene, this.camera, 1, 1);
    this.gtao.output = GTAOPass.OUTPUT.Default;
    this.gtao.blendIntensity = 0.85;
    this.gtao.updateGtaoMaterial({ radius: 0.35, distanceExponent: 1.4, thickness: 1.2, scale: 1.0, samples: 12 });
    this.gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
    this.composer.addPass(this.gtao);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.22, 0.55, 0.92);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.grade = new ShaderPass(GradeShader);
    this.composer.addPass(this.grade);

    window.addEventListener("resize", () => this.resize());
    this.resize();
    this.renderer.setAnimationLoop(() => this.frame());
  }

  resize() {
    const el = this.opts.canvas.parentElement!;
    const w = el.clientWidth, h = el.clientHeight;
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.composer.setPixelRatio(this.renderer.getPixelRatio() * this.quality);
    this.labelRenderer.setSize(w, h);
    this.camera.aspect = w / h;
    const panel = document.getElementById("panel");
    if (w > 860 && panel && !panel.classList.contains("collapsed")) {
      this.camera.setViewOffset(w, h, -(panel.getBoundingClientRect().right + 20) / 2, 0, w, h);
    } else if (panel && !panel.classList.contains("collapsed")) {
      const top = document.querySelector(".topbar")?.getBoundingClientRect().bottom ?? 100;
      const bottom = panel.getBoundingClientRect().top;
      this.camera.setViewOffset(w, h, 0, h / 2 - (top + bottom) / 2, w, h);
    } else {
      this.camera.clearViewOffset();
    }
    this.camera.updateProjectionMatrix();
  }

  get currentModel() {
    return this.model;
  }

  /** 切换到某个阶段（异步：模型网格在 worker 中生成） */
  async setStage(stage: Stage, opts: { animateCamera?: boolean } = {}) {
    const token = ++this.token;
    const prev = this.currentStage;
    const slow = window.setTimeout(() => token === this.token && this.opts.onLoading?.(true), 120);
    let model: StageModel;
    try {
      model = await modelBuilders[stage.id]();
    } catch (error) {
      if (token !== this.token) return false;
      this.opts.onLoading?.(false);
      throw error;
    } finally {
      window.clearTimeout(slow);
    }
    if (token !== this.token) {
      model.dispose();
      return false;
    }
    this.opts.onLoading?.(false);
    this.currentStage = stage;

    // 移除旧模型
    if (this.model) {
      this.clearLabels();
      this.scene.remove(this.model.group);
      this.model.dispose();
    }
    this.model = model;
    model.group.position.y = model.lift;
    this.scene.add(model.group);
    this.modelIn = 0;
    this.hasFollowPrev = false;
    model.setXray?.(this.xray);
    this.addLabels(stage, model);

    // 环境
    if (!prev || prev.env !== stage.env || !this.env) {
      if (this.env) {
        this.scene.remove(this.env.group);
        this.env.dispose();
      }
      const env = buildEnvironment(stage.env);
      this.env = env;
      this.scene.add(env.group);
      this.applyEnv(env);
    }
    this.frameCamera(model, !!opts.animateCamera && !!prev);
    this.opts.onModel?.(model);
    // 预取相邻站点
    this.prefetchAround(stage);
    return true;
  }

  private prefetchAround(stage: Stage) {
    const ids = Object.keys(modelBuilders);
    const i = ids.indexOf(stage.id);
    const run = () => {
      for (const d of [1, -1, 2]) {
        const id = ids[i + d];
        if (id && prefetchers[id]) prefetchers[id]();
      }
    };
    const ric = (window as unknown as { requestIdleCallback?: (f: () => void) => void }).requestIdleCallback;
    if (ric) ric(run);
    else window.setTimeout(run, 400);
  }

  private framing(model: StageModel) {
    const focus = model.focus.clone().add(model.group.position);
    const az = model.azimuth ?? 0.55;
    const el = model.elevation ?? 0.22;
    const viewport = this.opts.canvas.parentElement!;
    const panel = document.getElementById("panel");
    const narrow = viewport.clientWidth <= 860;
    const availableHeight = panel && !panel.classList.contains("collapsed") ? panel.getBoundingClientRect().top - (document.querySelector(".topbar")?.getBoundingClientRect().bottom ?? 100) : viewport.clientHeight;
    const d = model.distance * (narrow ? Math.max(1, viewport.clientHeight / Math.max(160, availableHeight) * 0.8) : 1);
    const pos = new THREE.Vector3(Math.sin(az) * Math.cos(el) * d, Math.sin(el) * d, Math.cos(az) * Math.cos(el) * d).add(focus);
    return { focus, pos };
  }

  private frameCamera(model: StageModel, animate: boolean) {
    const { focus, pos } = this.framing(model);
    if (animate) {
      this.camAnim = { from: this.camera.position.clone(), to: pos, tFrom: this.controls.target.clone(), tTo: focus, t: 0, dur: 1.4 };
    } else {
      this.camera.position.copy(pos);
      this.controls.target.copy(focus);
      this.camAnim = null;
    }
    this.controls.minDistance = model.distance * 0.18;
    this.controls.maxDistance = model.distance * 3;
    const ext = Math.max(2, model.distance * 0.9);
    const sc = this.sun.shadow.camera;
    sc.left = -ext;
    sc.right = ext;
    sc.top = ext;
    sc.bottom = -ext;
    sc.near = 0.1;
    sc.far = ext * 8;
    sc.updateProjectionMatrix();
    this.camera.near = Math.max(0.005, model.distance * 0.01);
    this.camera.far = Math.max(200, model.distance * 60);
    this.camera.updateProjectionMatrix();
    this.gtao.updateGtaoMaterial({ radius: model.distance * 0.06 });
  }

  resetCamera() {
    if (!this.model) return;
    const { focus, pos } = this.framing(this.model);
    if (this.model.follow) {
      const off = this.model.follow.getWorldPosition(new THREE.Vector3());
      focus.x += off.x;
      focus.z += off.z;
      pos.x += off.x;
      pos.z += off.z;
    }
    this.camAnim = { from: this.camera.position.clone(), to: pos, tFrom: this.controls.target.clone(), tTo: focus, t: 0, dur: 1.1 };
  }

  setXray(on: boolean) {
    this.xray = on;
    this.model?.setXray?.(on);
  }

  setHotspotsVisible(on: boolean) {
    this.showHotspots = on;
    this.labels.forEach((l) => (l.visible = on));
  }

  setAutoRotate(on: boolean) {
    this.controls.autoRotate = on;
  }

  play(action: string) {
    this.model?.play?.(action);
  }

  /** 屏幕上 1 像素对应多少米（在对焦平面处），比例尺用 */
  metersPerPixel() {
    if (!this.model) return 0;
    const dist = this.camera.position.distanceTo(this.controls.target);
    const h = this.renderer.domElement.clientHeight || 1;
    const worldH = 2 * dist * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    return (worldH / h) * this.model.metersPerUnit;
  }

  private addLabels(stage: Stage, model: StageModel) {
    stage.hotspots.forEach((h, i) => {
      const el = document.createElement("button");
      el.className = "hotspot";
      el.type = "button";
      el.innerHTML = `<span class="hotspot-dot">${i + 1}</span><span class="hotspot-text">${h.label}</span>`;
      el.addEventListener("pointerdown", (e) => e.stopPropagation());
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        this.opts.onHotspot(h, i);
      });
      const obj = new CSS2DObject(el);
      const host = (h.anchor && model.anchors?.[h.anchor]) || model.group;
      if (host === model.group && h.position) obj.position.set(h.position[0], h.position[1], h.position[2]);
      obj.visible = this.showHotspots;
      host.add(obj);
      this.labels.push(obj);
    });
  }

  private clearLabels() {
    for (const l of this.labels) {
      l.removeFromParent();
      l.element.remove();
    }
    this.labels = [];
  }

  private applyEnv(env: EnvScene) {
    this.scene.background = env.background;
    this.fog.color.copy(env.fogColor);
    this.fog.near = env.fogNear;
    this.fog.far = env.fogFar;
    this.hemi.color.copy(env.hemiSky);
    this.hemi.groundColor.copy(env.hemiGround);
    this.hemi.intensity = env.hemiIntensity;
    this.sun.color.copy(env.sunColor);
    this.sun.intensity = env.sunIntensity;
    this.sun.position.copy(env.sunPosition);
    this.rim.color.copy(env.rimColor);
    this.rim.intensity = env.rimIntensity;
    this.rim.position.copy(env.sunPosition).multiplyScalar(-1).setY(Math.abs(env.sunPosition.y) * 0.6);
    this.renderer.toneMappingExposure = env.exposure;
    this.bloom.strength = env.bloom;
    const g = this.grade.uniforms;
    g.uVignette.value = env.vignette;
    g.uAberration.value = env.aberration;
    g.uTint.value.copy(env.tint);
    if (this.envTex) this.envTex.dispose();
    this.envTex = env.makeEnvMap(this.pmrem);
    this.scene.environment = this.envTex;
    this.scene.environmentIntensity = env.envIntensity;
  }

  private frame() {
    const realDt = this.clock.getDelta();
    const dt = Math.min(0.05, realDt);
    if (!this.paused) this.elapsed += dt;
    const t = this.elapsed;

    this.env?.update(t, dt, this.camera);

    const m = this.model;
    if (m) {
      if (this.modelIn < 1) {
        this.modelIn = Math.min(1, this.modelIn + dt * 2.5);
        const k = easeInOut(this.modelIn);
        m.group.scale.setScalar(0.94 + 0.06 * k);
      }
      this.camLocal.copy(this.camera.position);
      m.group.worldToLocal(this.camLocal);
      m.update(t, this.paused ? 0 : dt, { camera: this.camera, cameraLocal: this.camLocal });

      // 相机跟随行走中的人物
      if (m.follow) {
        const p = m.follow.getWorldPosition(new THREE.Vector3());
        p.y = 0;
        if (this.hasFollowPrev) {
          const d = p.clone().sub(this.followPrev);
          if (d.lengthSq() > 1e-10) {
            this.controls.target.add(d);
            this.camera.position.add(d);
            if (this.camAnim) {
              this.camAnim.to.add(d);
              this.camAnim.tTo.add(d);
            }
          }
        }
        this.followPrev.copy(p);
        this.hasFollowPrev = true;
      }
      this.sun.target.position.copy(this.controls.target);
      const sp = this.env ? this.env.sunPosition : this.sun.position;
      this.sun.position.copy(this.controls.target).add(sp.clone().normalize().multiplyScalar(Math.max(4, m.distance * 3)));
    }

    if (this.camAnim) {
      const a = this.camAnim;
      a.t = Math.min(1, a.t + dt / a.dur);
      const k = easeInOut(a.t);
      this.camera.position.lerpVectors(a.from, a.to, k);
      this.controls.target.lerpVectors(a.tFrom, a.tTo, k);
      if (a.t >= 1) this.camAnim = null;
    }
    this.controls.update();
    this.grade.uniforms.uTime.value = t;
    this.composer.render(dt);
    this.labelRenderer.render(this.scene, this.camera);

    // 自适应画质：帧率过低时降低内部分辨率并关闭 AO
    this.fpsAcc.t += realDt;
    this.fpsAcc.n++;
    if (this.fpsAcc.t > 2.5) {
      const fps = this.fpsAcc.n / this.fpsAcc.t;
      if (fps < 32 && this.quality > 0.6) {
        this.quality = Math.max(0.6, this.quality - 0.15);
        if (this.quality < 0.8) this.gtao.enabled = false;
        this.resize();
      }
      this.fpsAcc = { t: 0, n: 0 };
    }
  }
}
