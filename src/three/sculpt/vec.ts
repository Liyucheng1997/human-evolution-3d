/** 轻量三元组向量运算，雕刻脚本里大量使用 */
export type T3 = [number, number, number];

export const v3 = (x = 0, y = 0, z = 0): T3 => [x, y, z];
export const add = (a: T3, b: T3): T3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: T3, b: T3): T3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: T3, s: number): T3 => [a[0] * s, a[1] * s, a[2] * s];
export const madd = (a: T3, b: T3, s: number): T3 => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const dot = (a: T3, b: T3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const len = (a: T3) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a: T3): T3 => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const cross = (a: T3, b: T3): T3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const lerp3 = (a: T3, b: T3, t: number): T3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const mirrorX = (a: T3, s: number): T3 => [a[0] * s, a[1], a[2]];
/** 绕轴 k 旋转向量 a（Rodrigues） */
export const rotAxis = (a: T3, k: T3, ang: number): T3 => {
  const c = Math.cos(ang), s = Math.sin(ang);
  const kk = norm(k);
  const kxa = cross(kk, a);
  const kd = dot(kk, a) * (1 - c);
  return [a[0] * c + kxa[0] * s + kk[0] * kd, a[1] * c + kxa[1] * s + kk[1] * kd, a[2] * c + kxa[2] * s + kk[2] * kd];
};
/** 点到线段距离 */
export const segDist = (p: T3, a: T3, b: T3) => {
  const ab = sub(b, a);
  const t = Math.max(0, Math.min(1, dot(sub(p, a), ab) / (dot(ab, ab) || 1)));
  return len(sub(p, madd(a, ab, t)));
};
