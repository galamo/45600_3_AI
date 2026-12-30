/** npm run inspect -- models/some-file.glb */
import { fileURLToPath } from "node:url";
import { inspect, MIN_OVERLAP } from "./report";

const file = process.argv[2];
if (!file) {
  console.error("Usage: npm run inspect -- models/your-file.glb");
  process.exit(1);
}
const r = await inspect(file, fileURLToPath(new URL("../models/baseline-03.glb", import.meta.url)));
const mark = (ok: boolean) => (ok ? "PASS" : "FIX ");
const n = (value: number) => value.toLocaleString("en-US");

console.log(`${r.path}

GEOMETRY
  ${n(r.geometry.triangles)} triangles in ${r.geometry.meshes} meshes, ${n(r.geometry.shells)} separate pieces
  ${n(r.geometry.openEdges)} open edges (holes or paper-thin parts), ${n(r.geometry.nonManifoldEdges)} edges shared by more than two faces

SEAMS
  ${n(r.geometry.storedVertices)} stored vertices for ${n(r.geometry.positions)} positions: ${r.geometry.splitVertices.toFixed(2)} per position
  (1.00 means no splits. Texture seams and hard edges both add splits.)

SCALE
  ${mark(r.scale.ok)} ${r.scale.size.map((v) => v.toFixed(3)).join(" x ")} m. The span must be 0.32 m${r.scale.ok ? "." : `: multiply by ${r.scale.factor.toFixed(4)}.`}

TEXTURES
${r.textures.map((t) => `  ${t.name}: ${t.pixels?.join(" x ") ?? "unknown size"}, ${t.type}, ${Math.round(t.bytes / 1024)} KB`).join("\n") || "  none, plain material colors"}
${r.materials.map((m) => `  material ${m.name || "unnamed"}: ${m.maps.join(", ") || "no maps"}`).join("\n")}

PIVOTS
  ${mark(r.hasDroneRoot)} DroneRoot
${r.pivots.map((p) => `  ${mark(p.ok)} ${p.name}: ${p.note}`).join("\n")}

SILHOUETTE, compared with the phase 03 drone (1.00 is the same outline)
${Object.entries(r.silhouette.scores).map(([view, score]) => `  ${mark(score >= MIN_OVERLAP)} ${view}: ${score.toFixed(2)}`).join("\n")}
  Best match after ${r.silhouette.quarters * 90}° around Y

LICENSE
  In the file: ${r.license.copyright ?? "nothing"}. Generator: ${r.license.generator ?? "unknown"}.
  A GLB does not prove your rights. Write down the plan, date and task ID when you generate.`);

if (r.pivots.some((p) => !p.ok)) console.log("\nNEXT: the rotors cannot spin yet. Run: npm run repair -- <input.glb> <output.glb>");
