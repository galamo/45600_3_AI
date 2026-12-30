import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { loadJobs } from "./jobs";
import { boxOf, readGlb, readMeshes, sceneRoots, topology, type Vec3 } from "./mesh";
import { inspect, SPAN } from "./report";

const model = (name: string) => fileURLToPath(new URL(`../models/${name}`, import.meta.url));
const baseline = model("baseline-03.glb");

describe("jobs", () => {
  it("keeps every prompt within Meshy's limit of 800 characters", () => {
    const texts = loadJobs().flatMap((job) => [job.prompt, job.texture_prompt]).filter((t) => t !== undefined);
    expect(texts).toHaveLength(4);
    for (const text of texts) expect(text.length).toBeLessThanOrEqual(800);
  });
});

describe("topology", () => {
  const [a, b, c, d]: Vec3[] = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const solid = [a!, c!, b!, a!, b!, d!, a!, d!, c!, b!, c!, d!];
  it("finds a closed solid", () => {
    expect(topology(solid)).toEqual({ positions: 4, shells: 1, openEdges: 0, nonManifoldEdges: 0 });
  });
  it("counts pieces and holes", () => {
    const moved = solid.slice(3).map(([x, y, z]) => [x + 5, y, z] as Vec3); // one face missing
    expect(topology([...solid, ...moved])).toMatchObject({ shells: 2, openEdges: 3 });
  });
});

describe("inspect", () => {
  it("accepts the phase 03 drone", async () => {
    const r = await inspect(baseline, baseline);
    expect(r.scale.ok).toBe(true);
    expect(r.license.generator).toContain("THREE.GLTFExporter");
    expect(r.pivots.map((p) => p.ok)).toEqual([true, true, true, true]);
    expect(r.silhouette).toMatchObject({ quarters: 0, scores: { top: 1, front: 1, side: 1 } });
  });

  it("reports the fused sample: wrong size, no pivots, turned", async () => {
    const r = await inspect(model("fused-sample.glb"), baseline);
    expect(r.geometry.meshes).toBe(1);
    expect(r.scale.ok).toBe(false);
    expect(r.scale.factor).toBeCloseTo(1 / 5.9, 4);
    expect(r.pivots.every((p) => !p.found)).toBe(true);
    expect(r.silhouette.quarters).toBe(3);
    expect(r.silhouette.scores.top).toBeGreaterThan(0.95);
  });

  it.skipIf(!existsSync(model("repaired-sample.glb")))("accepts the sample after the Blender repair", async () => {
    const r = await inspect(model("repaired-sample.glb"), baseline);
    expect(r.scale.span).toBeCloseTo(SPAN, 3);
    expect(r.hasDroneRoot).toBe(true);
    expect(r.pivots.map((p) => p.ok)).toEqual([true, true, true, true]);
    expect(r.silhouette.quarters).toBe(0);
    // Rotor height above the bottom of the feet must match phase 03, or the cut went into the motors.
    const heights = await Promise.all([baseline, model("repaired-sample.glb")].map(async (path) => {
      const roots = sceneRoots(await readGlb(path));
      let y = NaN;
      for (const node of roots) node.traverse((n) => { if (n.getName() === "Rotor_FL") y = n.getWorldTranslation()[1]; });
      return y - boxOf(readMeshes(roots).flatMap((m) => m.corners)).min[1];
    }));
    expect(heights[1]).toBeCloseTo(heights[0]!, 3);
    for (const score of Object.values(r.silhouette.scores)) expect(score).toBeGreaterThan(0.9);
  });
});
