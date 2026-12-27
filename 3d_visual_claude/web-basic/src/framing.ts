/** Camera math that depends only on the model's bounds. */
import * as THREE from "three";

/** Smallest sphere around the bounding-box center that holds every vertex. */
export function measure(object: THREE.Object3D) {
  object.updateWorldMatrix(true, true);
  const box = new THREE.Box3().setFromObject(object, true);
  const center = box.getCenter(new THREE.Vector3());
  let radius = 0;
  const vertex = new THREE.Vector3();
  object.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    const position = node.geometry.getAttribute("position");
    for (let i = 0; i < position.count; i++) {
      radius = Math.max(radius, vertex.fromBufferAttribute(position, i).applyMatrix4(node.matrixWorld).distanceTo(center));
    }
  });
  return { box, sphere: new THREE.Sphere(center, radius) };
}

/**
 * Distance at which the sphere fits the narrower field of view, from any direction.
 * usableHeight is the share of the canvas height, around its center, that the model may fill.
 */
export function fitDistance(radius: number, verticalFovDegrees: number, aspect: number, usableHeight = 1, margin = 1.06) {
  const tangent = Math.tan(THREE.MathUtils.degToRad(verticalFovDegrees) / 2);
  const vertical = Math.atan(tangent * usableHeight);
  const horizontal = Math.atan(tangent * aspect);
  return (radius * margin) / Math.sin(Math.min(vertical, horizontal));
}
