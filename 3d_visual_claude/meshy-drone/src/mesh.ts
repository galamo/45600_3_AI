/** Reads a GLB into plain triangles and measures them. */
import { readFileSync } from "node:fs";
import { NodeIO, Primitive, type Document, type Node } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";

export type Vec3 = [number, number, number];
export interface Box { min: Vec3; max: Vec3 }

/** Reads the "asset" block straight from the file. The library replaces the generator name when it loads. */
export function readAsset(path: string): { copyright?: string; generator?: string } {
  const file = readFileSync(path);
  if (file.toString("latin1", 0, 4) !== "glTF") throw new Error(`${path} is not a GLB file`);
  return JSON.parse(file.toString("utf8", 20, 20 + file.readUInt32LE(12))).asset;
}

export const readGlb = (path: string) => new NodeIO().registerExtensions(ALL_EXTENSIONS).read(path);

function transform(m: ArrayLike<number>, [x, y, z]: Vec3): Vec3 {
  return [0, 1, 2].map((i) => m[i]! * x + m[i + 4]! * y + m[i + 8]! * z + m[i + 12]!) as Vec3;
}

export interface NodeMesh {
  node: Node;
  /** World-space corners, three per triangle. */
  corners: Vec3[];
  /** Vertices stored in the file. Splits at seams make this larger than the number of positions. */
  storedVertices: number;
}

/** All triangle meshes below the given nodes, in world space. */
export function readMeshes(roots: Node[]): NodeMesh[] {
  const result: NodeMesh[] = [];
  for (const root of roots) {
    root.traverse((node) => {
      const mesh = node.getMesh();
      if (!mesh) return;
      const world = node.getWorldMatrix();
      const entry: NodeMesh = { node, corners: [], storedVertices: 0 };
      for (const primitive of mesh.listPrimitives()) {
        const position = primitive.getAttribute("POSITION");
        if (!position) continue;
        if (primitive.getMode() !== Primitive.Mode.TRIANGLES) throw new Error(`${node.getName()}: only triangle lists are supported`);
        const points: Vec3[] = [];
        for (let i = 0; i < position.getCount(); i++) points.push(transform(world, position.getElement(i, [0, 0, 0])));
        const indices = primitive.getIndices()?.getArray() ?? points.keys();
        for (const i of indices) entry.corners.push(points[i]!);
        entry.storedVertices += points.length;
      }
      result.push(entry);
    });
  }
  return result;
}

export const sceneRoots = (document: Document) =>
  (document.getRoot().getDefaultScene() ?? document.getRoot().listScenes()[0])?.listChildren() ?? [];

export function boxOf(points: Vec3[]): Box {
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const p of points) for (const i of [0, 1, 2] as const) {
    min[i] = Math.min(min[i], p[i]);
    max[i] = Math.max(max[i], p[i]);
  }
  return { min, max };
}
export const sizeOf = ({ min, max }: Box) => max.map((v, i) => v - min[i]!) as Vec3;
export const centerOf = ({ min, max }: Box) => max.map((v, i) => (v + min[i]!) / 2) as Vec3;

/** Joins corners at the same place, then counts shells (connected pieces) and faulty edges. */
export function topology(corners: Vec3[]) {
  const tolerance = Math.max(...sizeOf(boxOf(corners))) * 1e-5;
  const ids = new Map<string, number>();
  const parent: number[] = [];
  const find = (i: number): number => {
    while (parent[i] !== i) { parent[i] = parent[parent[i]!]!; i = parent[i]!; }
    return i;
  };
  const edges = new Map<string, number>();
  for (let i = 0; i < corners.length; i += 3) {
    const triangle = corners.slice(i, i + 3).map((p) => {
      const key = p.map((v) => Math.round(v / tolerance)).join(",");
      let id = ids.get(key);
      if (id === undefined) { id = parent.length; ids.set(key, id); parent.push(id); }
      return id;
    });
    const [a, b, c] = triangle as Vec3;
    if (a === b || b === c || a === c) continue; // zero-area triangle
    parent[find(a)] = find(b);
    parent[find(b)] = find(c);
    for (const [p, q] of [[a, b], [b, c], [c, a]] as const) {
      const key = p < q ? `${p}-${q}` : `${q}-${p}`;
      edges.set(key, (edges.get(key) ?? 0) + 1);
    }
  }
  const used = new Set<number>();
  for (const key of edges.keys()) used.add(find(Number(key.split("-")[0])));
  let open = 0;
  let nonManifold = 0;
  for (const count of edges.values()) {
    if (count === 1) open++;
    if (count > 2) nonManifold++;
  }
  return { positions: ids.size, shells: used.size, openEdges: open, nonManifoldEdges: nonManifold };
}
