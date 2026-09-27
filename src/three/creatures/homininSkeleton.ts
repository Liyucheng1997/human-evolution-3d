import { Sculpt } from "../sculpt/sdf";
import { HomSpec, HomGeo } from "./homininSculpt";
import { T3, add, sub, mul, madd, norm, lerp3 } from "../sculpt/vec";

/**
 * 人族骨架（透视模式）。按“同源类别”打标签，着色后可以与鱼、提塔利克鱼、
 * 林蜥、摩尔根兽的骨架逐一对照：一根骨 → 两根骨 → 许多小骨 → 指头。
 */
export function homininSkeleton(sp: HomSpec, geo: HomGeo, skin: Sculpt): Sculpt {
  const s = new Sculpt({ k: 0.006, color: "#e8e0cc" });
  // 复制骨骼定义，保证骨骼索引与皮肤一致
  for (const b of skin.bones.slice(1)) s.addBone(b.name, b.parent >= 0 ? skin.bones[b.parent].name : null, b.pos);
  const P = (n: string): T3 => {
    const v = skin.bonePos(n);
    return [v.x, v.y, v.z];
  };
  const hs = geo.hs;
  const O = geo.O;
  const H = (x: number, y: number, z: number): T3 => add(O, mul([x, y, z], hs));

  // ---- 颅骨（1）与下颌（2） ----
  s.with({ bone: "head", tag: 1 }, () => {
    const vc = sp.vaultC, vr = sp.vaultR;
    s.ellipsoid(H(vc[0], vc[1], vc[2]), mul([vr[0] - 0.006, vr[1] - 0.006, vr[2] - 0.006], hs), null, { k: 0.02 });
    s.ellipsoid(H(0, -0.03, 0.045 + sp.progn * 0.028), mul([0.048, 0.055, 0.05 + sp.progn * 0.02], hs), null, { k: 0.02 });
    s.ellipsoid(H(0, 0.022 + sp.brow * 0.004, 0.08 + sp.brow * 0.012), mul([0.06, 0.007 + sp.brow * 0.007, 0.012], hs), null, { k: 0.01 });
    for (const sd of [1, -1]) {
      s.sphere(H(sd * 0.032, 0.004, 0.078), 0.017 * hs, { op: "sub", k: 0.004 });
      s.cone(H(sd * 0.05, -0.016, 0.06), H(sd * 0.066, -0.012, 0.0), 0.007 * hs, 0.006 * hs, { k: 0.006 });
    }
    s.ellipsoid(H(0, -0.03, 0.1 + sp.progn * 0.02), mul([0.012, 0.018, 0.02], hs), null, { op: "sub", k: 0.004 });
    // 牙列
    for (let i = 0; i < 8; i++) {
      const a = (i / 7 - 0.5) * 2.2;
      s.sphere(H(Math.sin(a) * 0.024, -0.06, 0.07 + sp.progn * 0.03 + Math.cos(a) * 0.022), 0.0045 * hs, { k: 0.002, color: "#fffaf0" });
    }
  });
  s.with({ bone: "jaw", tag: 2 }, () => {
    const p = sp.progn;
    for (const sd of [1, -1]) {
      s.cone(H(sd * 0.048, -0.028, -0.01), H(sd * 0.046, -0.068, -0.005), 0.007 * hs, 0.009 * hs);
      s.cone(H(sd * 0.046, -0.068, -0.005), H(sd * 0.016, -0.088, 0.075 + p * 0.03), 0.009 * hs, 0.009 * hs);
    }
    s.ellipsoid(H(0, -0.09, 0.08 + p * 0.03 + sp.chin * 0.004), mul([0.018, 0.013, 0.008 + sp.chin * 0.004], hs), null, { k: 0.008 });
  });

  // ---- 脊柱（3） ----
  const hips = P("hips"), spine = P("spine"), chest = P("chest"), neck = P("neck"), head = P("head");
  const spinePts: Array<[T3, string]> = [];
  const seg = (a: T3, b: T3, n: number, bone: string, off: T3) => {
    for (let i = 0; i < n; i++) spinePts.push([add(lerp3(a, b, i / n), off), bone]);
  };
  seg(add(hips, [0, 0.02, -0.06]), add(spine, [0, 0, -0.05]), 3, "hips", [0, 0, 0]);
  seg(add(spine, [0, 0, -0.05]), add(chest, [0, 0, -0.07]), 4, "spine", [0, 0, 0]);
  seg(add(chest, [0, 0, -0.07]), add(neck, [0, 0, -0.03]), 10, "chest", [0, 0, 0]);
  seg(add(neck, [0, 0, -0.03]), add(head, [0, 0, -0.01]), 6, "neck", [0, 0, 0]);
  s.with({ tag: 3 }, () => {
    for (const [p, bone] of spinePts) {
      const r = bone === "neck" ? 0.009 : bone === "chest" ? 0.012 : 0.016;
      s.ellipsoid(p, [r * 1.3, r * 0.75, r], null, { bone, k: 0.002 });
      s.cone(p, add(p, [0, -0.012, -0.03]), r * 0.4, r * 0.3, { bone, k: 0.004 });
    }
  });

  // ---- 胸廓与肋骨（4） ----
  const cy = geo.hipY + sp.torso * 0.66;
  s.with({ bone: "chest", tag: 4 }, () => {
    for (let i = 0; i < 11; i++) {
      const y = cy + sp.torso * 0.22 - i * sp.torso * 0.042;
      const t = i / 10;
      const w = (sp.chestW / 2 - 0.012) * (0.6 + 0.45 * Math.sin(Math.min(1, t * 1.4) * Math.PI * 0.5 + 0.2)) * (1 + sp.funnel * t * 0.15);
      const d = sp.chestD / 2 - 0.012;
      for (const sd of [1, -1]) {
        const pts: T3[] = [];
        for (let k = 0; k <= 8; k++) {
          const a = (k / 8) * Math.PI * 0.95;
          pts.push([sd * Math.sin(a) * w, y - k * 0.006, -Math.cos(a) * d * 0.9 + 0.01]);
        }
        if (i > 8) pts.length = 6;
        s.chain(pts, pts.map(() => 0.0055), { k: 0.003 });
      }
    }
    s.box([0, cy + 0.02, sp.chestD / 2 - 0.005], [0.014, sp.torso * 0.17, 0.006], [-0.15, 0, 0], 0.005);
  });

  // ---- 肩带与腰带（5） ----
  s.with({ tag: 5 }, () => {
    for (const sd of [1, -1]) {
      const n = sd > 0 ? "L" : "R";
      const sh = P(`upperarm.${n}`);
      s.cone([sd * 0.02, geo.shoulderY, 0.05], add(sh, [-sd * 0.01, 0.015, 0.02]), 0.007, 0.008, { bone: `clavicle.${n}` });
      s.box(add(sh, [-sd * 0.06, -0.06, -0.06]), [0.045, 0.06, 0.006], [0.25, sd * 0.4, 0], 0.005, { bone: "chest" });
      // 髂骨翼：早期人族更外展
      const flare = sp.iliacHalf / 0.135;
      s.box([sd * (sp.iliacHalf - 0.03) * flare, geo.hipY + 0.06, -0.01], [0.045, 0.05 + (1 - sp.glutes) * 0.02, 0.008], [0, sd * (0.9 + sp.funnel * 0.3), 0], 0.008, { bone: "hips" });
      s.cone([sd * 0.03, geo.hipY - 0.03, 0.04], P(`thigh.${n}`), 0.009, 0.02, { bone: "hips" });
      s.cone([sd * 0.03, geo.hipY - 0.04, -0.03], add(P(`thigh.${n}`), [0, -0.04, -0.02]), 0.01, 0.012, { bone: "hips" });
    }
    s.ellipsoid([0, geo.hipY + 0.01, -0.055], [0.03, 0.045, 0.015], [0.4, 0, 0], { bone: "hips" });
  });

  // ---- 四肢：一根骨（6）两根骨（7）许多小骨（8）指（9） ----
  for (const sd of [1, -1]) {
    const n = sd > 0 ? "L" : "R";
    const sh = P(`upperarm.${n}`), el = P(`forearm.${n}`), wr = P(`hand.${n}`);
    s.with({ bone: `upperarm.${n}`, tag: 6 }, () => {
      s.sphere(sh, 0.02, { k: 0.01 });
      s.cone(sh, el, 0.011, 0.01);
      s.ellipsoid(el, [0.022, 0.012, 0.014], null, { k: 0.01 });
    });
    s.with({ bone: `forearm.${n}`, tag: 7 }, () => {
      const T: T3 = [0, 0, 1];
      s.cone(madd(el, T, -0.008), madd(wr, T, -0.012), 0.008, 0.006, { k: 0.003 });
      s.cone(madd(el, T, 0.008), madd(wr, T, 0.012), 0.006, 0.009, { k: 0.003 });
    });
    const hip = P(`thigh.${n}`), knee = P(`shin.${n}`), ankle = P(`foot.${n}`), ball = P(`toes.${n}`);
    s.with({ bone: `thigh.${n}`, tag: 6 }, () => {
      s.sphere(hip, 0.022, { k: 0.01 });
      s.cone(add(hip, [sd * 0.025, 0.01, 0]), hip, 0.012, 0.015, { k: 0.01 });
      s.cone(hip, knee, 0.014, 0.013);
      s.ellipsoid(knee, [0.03, 0.018, 0.024], null, { k: 0.01 });
    });
    s.with({ bone: `shin.${n}`, tag: 7 }, () => {
      s.cone(add(knee, [0, -0.01, 0.005]), ankle, 0.014, 0.011, { k: 0.003 });
      s.cone(add(knee, [sd * 0.025, -0.02, -0.01]), add(ankle, [sd * 0.022, 0, 0]), 0.006, 0.007, { k: 0.003 });
      s.sphere(add(knee, [0, 0.01, 0.035]), 0.013);
    });
    s.with({ bone: `foot.${n}`, tag: 8 }, () => {
      s.ellipsoid([ankle[0], 0.03, -0.03], [0.018, 0.022, 0.03], null, { k: 0.006 });
      s.ellipsoid(add(ankle, [0, -0.012, 0.01]), [0.02, 0.015, 0.022], null, { k: 0.006 });
      for (let t = 0; t < 5; t++) {
        const bx = ball[0] + sd * (-0.026 + t * 0.013);
        s.cone([ankle[0] + sd * (-0.012 + t * 0.006), 0.035, 0.02], [bx, 0.018, ball[2]], 0.005, 0.006, { k: 0.002 });
      }
    });
    s.with({ bone: `toes.${n}`, tag: 9 }, () => {
      for (let t = 0; t < 5; t++) {
        const bx = ball[0] + sd * (-0.026 + t * 0.013);
        const dir: T3 = sp.halluxAbduct && t === 0 ? norm([-sd * 0.75, 0, 1]) : [0, 0, 1];
        const L = (t === 0 ? 0.045 : 0.032) * (sp.foot / 0.26);
        s.cone([bx, 0.014, ball[2] + 0.008], madd([bx, 0.01, ball[2] + 0.008], dir, L), 0.0045, 0.0035, { k: 0.002 });
      }
    });
    // 手：腕骨（8）+ 掌骨（8）+ 指骨（9），沿用皮肤骨骼位置
    s.with({ bone: `hand.${n}`, tag: 8 }, () => {
      s.ellipsoid(madd(wr, sub(P(`middle1.${n}`), wr), 0.12), [0.014, 0.012, 0.018], null, { k: 0.004 });
      for (const f of ["index", "middle", "ring", "pinky"]) {
        s.cone(madd(wr, sub(P(`${f}1.${n}`), wr), 0.22), P(`${f}1.${n}`), 0.0035, 0.0045, { k: 0.002 });
      }
    });
    for (const f of ["index", "middle", "ring", "pinky", "thumb"]) {
      const j1 = P(`${f}1.${n}`), j2 = P(`${f}2.${n}`), j3 = P(`${f}3.${n}`);
      const tip = add(j3, mul(sub(j3, j2), 0.85));
      const tag = f === "thumb" ? 9 : 9;
      if (f === "thumb") s.cone(j1, j2, 0.005, 0.0045, { bone: `${f}1.${n}`, tag: 8, k: 0.002 });
      else s.cone(j1, j2, 0.004, 0.0035, { bone: `${f}1.${n}`, tag, k: 0.002 });
      s.cone(j2, j3, 0.0035, 0.003, { bone: `${f}2.${n}`, tag, k: 0.002 });
      s.cone(j3, tip, 0.003, 0.0025, { bone: `${f}3.${n}`, tag, k: 0.002 });
    }
  }
  return s;
}
