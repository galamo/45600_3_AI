/** Runs the Khronos glTF Validator: node scripts/validate-glb.mjs [file.glb] */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import validator from "gltf-validator";

const file = process.argv[2] ?? fileURLToPath(new URL("../../assets/drone-blender.glb", import.meta.url));
const report = await validator.validateBytes(new Uint8Array(readFileSync(file)));
const { numErrors, numWarnings, numInfos, numHints, messages } = report.issues;
console.log(`${file}\nglTF validator ${validator.version()}: ${numErrors} errors, ${numWarnings} warnings, ${numInfos} infos, ${numHints} hints`);
const counts = new Map();
for (const { code, message } of messages) {
  const entry = counts.get(code) ?? { count: 0, message };
  entry.count++;
  counts.set(code, entry);
}
for (const [code, { count, message }] of counts) console.log(`  ${code} x${count}: ${message}`);
console.log(`triangles ${report.info.totalTriangleCount}, draw calls ${report.info.drawCallCount}, animations ${report.info.animationCount}`);
process.exitCode = numErrors ? 1 : 0;
