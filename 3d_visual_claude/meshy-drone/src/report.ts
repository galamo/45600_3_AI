/** Checks one GLB against the shared design brief and the phase 03 drone. */
import type { Node } from "@gltf-transform/core";
import { boxOf, centerOf, readAsset, readGlb, readMeshes, sceneRoots, sizeOf, topology, type Vec3 } from "./mesh";
import { compareSilhouettes } from "./silhouette";

export const SPAN = 0.32;
export const ROTORS = ["Rotor_FL", "Rotor_FR", "Rotor_RL", "Rotor_RR"] as const;
/** Our own pass mark, not an industry standard. */
export const MIN_OVERLAP = 0.7;

export interface PivotCheck { name: string; found: boolean; ok: boolean; note: string }

/** A rotor can spin if its node has its own mesh, centered on the node's origin, with an upright axis. */
function checkPivot(name: string, node: Node | undefined, span: number): PivotCheck {
  if (!node) return { name, found: false, ok: false, note: "no node with this name" };
  const corners = readMeshes([node]).flatMap((m) => m.corners);
  if (corners.length === 0) return { name, found: true, ok: false, note: "the node has no mesh below it" };
  const world = node.getWorldMatrix();
  const center = centerOf(boxOf(corners));
  const offset = Math.hypot(center[0] - world[12]!, center[2] - world[14]!) / span;
  const upright = world[5]! / Math.hypot(world[4]!, world[5]!, world[6]!);
  if (offset > 0.01) return { name, found: true, ok: false, note: `the blades are off center by ${(offset * 100).toFixed(1)}% of the span, so they would orbit` };
  if (upright < 0.999) return { name, found: true, ok: false, note: "its local Y axis does not point up" };
  return { name, found: true, ok: true, note: "centered, turns in place around local Y" };
}

export async function inspect(path: string, baselinePath: string) {
  const asset = readAsset(path);
  const document = await readGlb(path);
  const root = document.getRoot();
  const meshes = readMeshes(sceneRoots(document));
  const corners = meshes.flatMap((m) => m.corners);
  if (corners.length === 0) throw new Error(`${path} has no triangles`);
  const size = sizeOf(boxOf(corners));
  const span = Math.max(size[0], size[2]);
  const shape = topology(corners);
  const stored = meshes.reduce((sum, m) => sum + m.storedVertices, 0);

  const baseline = readMeshes(sceneRoots(await readGlb(baselinePath))).flatMap((m) => m.corners);
  const find = (name: string) => root.listNodes().find((n) => n.getName() === name);

  return {
    path,
    geometry: { meshes: meshes.length, triangles: corners.length / 3, storedVertices: stored, ...shape, splitVertices: stored / shape.positions },
    scale: { size: size as Vec3, span, factor: SPAN / span, ok: Math.abs(span - SPAN) < SPAN * 0.01 },
    materials: root.listMaterials().map((m) => ({
      name: m.getName(),
      maps: Object.entries({ color: m.getBaseColorTexture(), metalRough: m.getMetallicRoughnessTexture(), normal: m.getNormalTexture(), emissive: m.getEmissiveTexture() })
        .filter(([, texture]) => texture).map(([slot]) => slot),
    })),
    textures: root.listTextures().map((t) => ({
      name: t.getName() || t.getURI() || "unnamed", type: t.getMimeType(), pixels: t.getSize(), bytes: t.getImage()?.byteLength ?? 0,
    })),
    license: { copyright: asset.copyright ?? null, generator: asset.generator ?? null },
    hasDroneRoot: find("DroneRoot") !== undefined,
    pivots: ROTORS.map((name) => checkPivot(name, find(name), span)),
    silhouette: compareSilhouettes(corners, baseline),
  };
}
export type Report = Awaited<ReturnType<typeof inspect>>;
