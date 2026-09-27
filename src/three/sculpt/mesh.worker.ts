import { meshSculpt, MeshData } from "./mesher";

self.onmessage = (e: MessageEvent) => {
  const { id, prims, opts } = e.data;
  try {
    const r: MeshData = meshSculpt({ prims }, opts);
    const transfer = [r.positions.buffer, r.normals.buffer, r.colors.buffer, r.detail.buffer, r.skinIndex.buffer, r.skinWeight.buffer, r.tags.buffer, r.index.buffer];
    (self as unknown as Worker).postMessage({ id, r }, transfer);
  } catch (err) {
    (self as unknown as Worker).postMessage({ id, error: String(err) });
  }
};
