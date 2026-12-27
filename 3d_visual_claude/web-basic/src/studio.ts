/** Neutral floor, lights and reflections, sized from the model's bounding sphere. No downloads. */
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

const BACKDROP = 0xc3c6c9;

/** Returns a cleanup function. */
export function createStudio(scene: THREE.Scene, renderer: THREE.WebGLRenderer, bounds: THREE.Sphere, floorY: number) {
  const { center, radius } = bounds;
  scene.background = new THREE.Color(BACKDROP);

  // Metal has almost no color of its own: without something to reflect it renders black.
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const environment = pmrem.fromScene(room, 0.03);
  room.dispose();
  pmrem.dispose();
  scene.environment = environment.texture;
  scene.environmentIntensity = 0.7;

  const lights = new THREE.Group();
  lights.name = "Lights";
  const addLight = (name: string, color: number, intensity: number, x: number, y: number, z: number) => {
    const light = new THREE.DirectionalLight(color, intensity);
    light.name = name;
    light.position.set(x, y, z).multiplyScalar(radius).add(center);
    light.target.position.copy(center);
    lights.add(light, light.target);
    return light;
  };
  const key = addLight("Key", 0xfff4e6, 2.6, 3, 5, 3.5);
  addLight("Rim", 0xdcebff, 3, -3, 2.5, -4.5);
  addLight("Underside", 0xffffff, 0.8, 0.5, -4, 2);

  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.normalBias = radius * 0.002;
  key.shadow.radius = 4;
  const frustum = key.shadow.camera;
  frustum.left = frustum.bottom = -radius * 1.6;
  frustum.right = frustum.top = radius * 1.6;
  frustum.near = radius * 3;
  frustum.far = radius * 11;

  // The floor fades into the backdrop. It is one-sided, so from below you look straight through it.
  const geometry = new THREE.RingGeometry(0, radius * 6, 96, 24);
  const position = geometry.getAttribute("position");
  const colors = new Float32Array(position.count * 4).fill(1);
  for (let i = 0; i < position.count; i++) {
    const distance = Math.hypot(position.getX(i), position.getY(i)) / (radius * 6);
    colors[i * 4 + 3] = 1 - THREE.MathUtils.smoothstep(distance, 0.2, 1);
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 4));
  const material = new THREE.MeshStandardMaterial({ color: 0xa4a7aa, roughness: 0.85, vertexColors: true, transparent: true });
  const floor = new THREE.Mesh(geometry, material);
  floor.name = "Floor";
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(center.x, floorY, center.z);
  floor.receiveShadow = true;
  scene.add(lights, floor);

  return () => {
    scene.remove(lights, floor);
    scene.environment = null;
    key.dispose(); // also frees the shadow map
    geometry.dispose();
    material.dispose();
    environment.dispose();
  };
}
