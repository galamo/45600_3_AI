/**
 * Builds two local test files from the phase 03 drone in ../web-basic. Meshy is not involved.
 *   models/baseline-03.glb   the target: correct names, pivots and size
 *   models/fused-sample.glb  a stand-in for a bad result: one mesh, no names, wrong size, turned by 90°
 */
import { writeFile } from "node:fs/promises";
import * as THREE from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { createDrone } from "../../web-basic/src/drone";

// GLTFExporter uses this browser class. Node has Blob but no FileReader.
class FileReaderShim {
  result: ArrayBuffer | null = null;
  onloadend: (() => void) | null = null;
  readAsArrayBuffer(blob: Blob) {
    void blob.arrayBuffer().then((buffer) => { this.result = buffer; this.onloadend?.(); });
  }
}
Object.assign(globalThis, { FileReader: FileReaderShim });

async function save(object: THREE.Object3D, name: string) {
  const glb = (await new GLTFExporter().parseAsync(object, { binary: true })) as ArrayBuffer;
  await writeFile(new URL(`../models/${name}`, import.meta.url), Buffer.from(glb));
  console.log(`models/${name}: ${Math.round(glb.byteLength / 1024)} KB`);
}

const { root } = createDrone();
await save(root, "baseline-03.glb");

root.updateMatrixWorld(true);
const parts: THREE.BufferGeometry[] = [];
root.traverse((child) => {
  const mesh = child as THREE.Mesh;
  if (!mesh.isMesh) return;
  const geometry = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
  geometry.applyMatrix4(mesh.matrixWorld);
  // Keep the part's color as vertex color, because everything becomes one mesh.
  const { color } = mesh.material as THREE.MeshStandardMaterial;
  const count = geometry.getAttribute("position").count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) color.toArray(colors, i * 3);
  const plain = new THREE.BufferGeometry();
  plain.setAttribute("position", geometry.getAttribute("position"));
  plain.setAttribute("normal", geometry.getAttribute("normal"));
  plain.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  parts.push(plain);
});
const fused = new THREE.Mesh(mergeGeometries(parts)!, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }));
fused.name = "mesh_0";
fused.geometry.rotateY(Math.PI / 2).scale(5.9, 5.9, 5.9);
await save(fused, "fused-sample.glb");
