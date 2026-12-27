/** Renderer, camera, controls and the render loop around one drone. */
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { createDrone } from "./drone";
import { fitDistance, measure } from "./framing";
import { createStudio } from "./studio";

const MAX_PIXEL_RATIO = 2;
/** Three-quarter view, frontal enough that the front guard does not hide the lens. */
const START_DIRECTION = new THREE.Vector3(0.27, 0.42, 1).normalize();
/** Height in CSS pixels kept clear for the control bar (mirrored at the top to stay centered). */
const CONTROLS_HEIGHT = 84;

/** onFrame runs once per frame, before drawing. It receives the frame time in milliseconds. */
export function createViewer(container: HTMLElement, onFrame?: (nowMs: number) => void) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.toneMapping = THREE.NeutralToneMapping; // keeps amber and cyan saturated
  renderer.shadowMap.enabled = true;
  container.append(renderer.domElement);

  const scene = new THREE.Scene();
  const drone = createDrone();
  scene.add(drone.root);
  const { box, sphere } = measure(drone.root);
  const disposeStudio = createStudio(scene, renderer, sphere, box.min.y - sphere.radius * 0.12);

  const camera = new THREE.PerspectiveCamera(32, 1);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = sphere.radius * 1.15;

  let fitted = 0;
  const pixelRatio = () => Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO);

  function resetView() {
    // One update without damping discards leftover drag momentum.
    controls.enableDamping = false;
    controls.update();
    controls.target.copy(sphere.center);
    camera.position.copy(sphere.center).addScaledVector(START_DIRECTION, fitted);
    controls.update();
    controls.enableDamping = true;
  }

  function resize() {
    const { clientWidth: width, clientHeight: height } = container;
    if (!width || !height) return;
    renderer.setPixelRatio(pixelRatio());
    renderer.setSize(width, height);

    const previous = fitted;
    camera.aspect = width / height;
    fitted = fitDistance(sphere.radius, camera.fov, camera.aspect, Math.max(0.4, 1 - (2 * CONTROLS_HEIGHT) / height));
    controls.maxDistance = fitted * 2.5;
    camera.near = sphere.radius * 0.02;
    camera.far = controls.maxDistance + sphere.radius * 12; // reaches past the floor
    camera.updateProjectionMatrix();

    if (previous === 0) resetView();
    // Keep the visitor's angle and relative zoom when the window changes shape.
    else camera.position.sub(controls.target).multiplyScalar(fitted / previous).add(controls.target);
    renderer.render(scene, camera); // setSize cleared the canvas
  }

  const observer = new ResizeObserver(resize);
  observer.observe(container);
  resize();

  renderer.setAnimationLoop((nowMs) => {
    // Moving to another monitor changes the pixel ratio without changing the size.
    if (renderer.getPixelRatio() !== pixelRatio()) resize();
    onFrame?.(nowMs);
    controls.update();
    renderer.render(scene, camera);
  });

  return {
    scene,
    camera,
    controls,
    renderer,
    drone,
    resetView,
    dispose() {
      renderer.setAnimationLoop(null);
      observer.disconnect();
      controls.dispose();
      disposeStudio();
      drone.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
