/**
 * The inspection drone, built from primitives and rounded geometries.
 *
 * Units are meters, Y is up and the lens faces +Z. Left and right are the drone's own:
 * facing +Z, its left side is +X, so Rotor_FL sits at (+X, +Z).
 * The origin is the center of the body.
 */
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { ROTOR_IDS, SPIN, type RotorId } from "./layout";

export { ROTOR_IDS, type RotorId };

export const SPAN = 0.32;

const GUARD_OUTER = 0.066;
const GUARD_INNER = 0.061;
/** Distance of each hub from the center on X and Z. Hub + guard reaches exactly SPAN / 2. */
const HUB_OFFSET = SPAN / 2 - GUARD_OUTER;
const GUARD_Y = 0.018;
const ROTOR_Y = 0.0205;
const BLADE_ROOT = 0.004;
const BLADE_TIP = 0.054;

const LAYOUT: Record<RotorId, { x: 1 | -1; z: 1 | -1; spin: 1 | -1 }> = {
  FL: { x: 1, z: 1, spin: SPIN.FL },
  FR: { x: -1, z: 1, spin: SPIN.FR },
  RL: { x: 1, z: -1, spin: SPIN.RL },
  RR: { x: -1, z: -1, spin: SPIN.RR },
};

export interface Drone {
  root: THREE.Group;
  /** Blade pivots. Rotate one around its local Y to spin it in place. */
  rotors: Record<RotorId, THREE.Group>;
  spin: Record<RotorId, 1 | -1>;
  setWireframe(on: boolean): void;
  dispose(): void;
}

function createMaterials() {
  return {
    graphite: new THREE.MeshStandardMaterial({ name: "Graphite", color: 0x34383d, metalness: 0.45, roughness: 0.42 }),
    carbon: new THREE.MeshStandardMaterial({ name: "Carbon", color: 0x15171a, metalness: 0.2, roughness: 0.55 }),
    metal: new THREE.MeshStandardMaterial({ name: "Metal", color: 0x9298a0, metalness: 1, roughness: 0.28 }),
    amber: new THREE.MeshStandardMaterial({ name: "Amber", color: 0xff8a00, emissive: 0xff6a00, emissiveIntensity: 0.3, roughness: 0.3 }),
    glass: new THREE.MeshPhysicalMaterial({
      name: "LensGlass", color: 0xff8a00, roughness: 0.03, clearcoat: 1, transparent: true, opacity: 0.38, depthWrite: false,
    }),
    cyan: new THREE.MeshStandardMaterial({ name: "StatusCyan", color: 0x00a5c4, emissive: 0x00c8ee, emissiveIntensity: 0.6, roughness: 0.4 }),
    mark: new THREE.MeshStandardMaterial({ name: "BladeMark", color: 0xe9ebed, roughness: 0.5 }),
  };
}
type Materials = ReturnType<typeof createMaterials>;

function mesh(name: string, geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0) {
  const result = new THREE.Mesh(geometry, material);
  result.name = name;
  result.position.set(x, y, z);
  result.castShadow = true;
  result.receiveShadow = true;
  return result;
}

/** A rounded bar between two points. */
function bar(name: string, from: THREE.Vector3, to: THREE.Vector3, radius: number, material: THREE.Material) {
  const direction = to.clone().sub(from);
  const result = mesh(name, new THREE.CapsuleGeometry(radius, direction.length(), 6, 16), material);
  result.position.copy(from).add(to).multiplyScalar(0.5);
  result.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
  return result;
}

function createBody(m: Materials) {
  const body = new THREE.Group();
  body.name = "Body";
  body.add(
    mesh("Shell", new RoundedBoxGeometry(0.072, 0.044, 0.124, 8, 0.014), m.graphite),
    mesh("Canopy", new RoundedBoxGeometry(0.046, 0.014, 0.078, 6, 0.006), m.carbon, 0, 0.022, 0),
    mesh("BatteryHatch", new RoundedBoxGeometry(0.042, 0.006, 0.072, 4, 0.0025), m.carbon, 0, -0.022, -0.012),
  );

  // Two downward sensors ahead of the hatch, so the underside is easy to recognize.
  for (const x of [0.009, -0.009]) {
    const side = x > 0 ? "L" : "R";
    body.add(
      mesh(`SensorRing_${side}`, new THREE.CylinderGeometry(0.006, 0.006, 0.004, 32), m.metal, x, -0.0215, 0.037),
      mesh(`SensorEye_${side}`, new THREE.CylinderGeometry(0.0042, 0.0042, 0.005, 32), m.carbon, x, -0.0217, 0.037),
    );
  }

  // The status strip wraps the front and sides of the canopy.
  const w = 0.0246;
  const front = 0.0406;
  const r = 0.009;
  const path = new THREE.Path();
  path.moveTo(-w, -0.026);
  path.lineTo(-w, front - r);
  path.absarc(-w + r, front - r, r, Math.PI, Math.PI / 2, true);
  path.lineTo(w - r, front);
  path.absarc(w - r, front - r, r, Math.PI / 2, 0, true);
  path.lineTo(w, -0.026);
  const points = path.getSpacedPoints(80).map((p) => new THREE.Vector3(p.x, 0.0222, p.y));
  body.add(mesh("StatusStrip", new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 160, 0.0013, 10), m.cyan));
  return body;
}

function createLens(m: Materials) {
  const lens = new THREE.Group();
  lens.name = "Lens";
  lens.position.z = 0.06; // just inside the front of the shell; local +Z points out

  // Bezel profile (radius, depth), turned around Y and then laid along Z.
  const profile = [[0.0165, -0.006], [0.0165, 0.007], [0.0155, 0.0085], [0.0135, 0.0085], [0.0125, 0.0075], [0.0125, 0.003]];
  const bezel = mesh("LensBezel", new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), 64), m.metal);
  bezel.rotation.x = Math.PI / 2;

  const iris = mesh("LensIris", new THREE.CylinderGeometry(0.0128, 0.0128, 0.002, 64), m.amber, 0, 0, 0.003);
  iris.rotation.x = Math.PI / 2;
  const pupil = mesh("LensPupil", new THREE.CylinderGeometry(0.0055, 0.0055, 0.001, 48), m.carbon, 0, 0, 0.0043);
  pupil.rotation.x = Math.PI / 2;

  const dome = mesh("LensGlass", new THREE.SphereGeometry(0.0126, 48, 20, 0, Math.PI * 2, 0, Math.PI / 2), m.glass, 0, 0, 0.0055);
  dome.rotation.x = Math.PI / 2;
  dome.scale.y = 0.45;
  dome.castShadow = false;
  lens.add(bezel, iris, pupil, dome);
  return lens;
}

/** A closed ring with rounded edges, centered on its own origin. */
function guardGeometry() {
  const halfWidth = (GUARD_OUTER - GUARD_INNER) / 2;
  const halfHeight = 0.0075;
  const middle = GUARD_INNER + halfWidth;
  const points: THREE.Vector2[] = [];
  for (let i = 0; i <= 24; i++) {
    // Two half circles joined by straight walls.
    const angle = (i / 24) * Math.PI * 2;
    const lift = Math.sin(angle) >= 0 && i < 24 && i > 0 ? halfHeight - halfWidth : -(halfHeight - halfWidth);
    points.push(new THREE.Vector2(middle + Math.cos(angle) * halfWidth, lift + Math.sin(angle) * halfWidth));
  }
  return new THREE.LatheGeometry(points, 96);
}

/** Part of one blade between two radii along +X, at the origin height. */
function bladeSection(from: number, to: number) {
  const bevel = 0.0004;
  const halfWidth = (x: number) => {
    const t = (x - BLADE_ROOT) / (BLADE_TIP - BLADE_ROOT);
    const swell = 0.0035 + 0.0035 * Math.sin(Math.PI * Math.min(1, 0.15 + t * 0.75));
    return swell * Math.sqrt(Math.max(0, 1 - Math.max(0, (t - 0.86) / 0.14) ** 2)); // rounded tip
  };
  const upper: THREE.Vector2[] = [];
  for (let i = 0; i <= 20; i++) {
    const x = from + ((to - from) * i) / 20;
    upper.push(new THREE.Vector2(x, Math.max(0.0002, halfWidth(x))));
  }
  const lower = upper.map((p) => new THREE.Vector2(p.x, -p.y)).reverse();
  const geometry = new THREE.ExtrudeGeometry(new THREE.Shape([...upper, ...lower]), {
    depth: 0.0006, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 2,
  });
  return geometry.translate(0, 0, -0.0003).rotateX(-Math.PI / 2);
}

function createRotor(id: RotorId, m: Materials) {
  const { spin } = LAYOUT[id];
  const pivot = new THREE.Group();
  pivot.name = `Rotor_${id}`;
  pivot.add(mesh(`RotorCap_${id}`, new THREE.CapsuleGeometry(0.005, 0.002, 8, 32), m.metal));

  // The blades are mirror-balanced around the pivot but marked differently: A has a wide
  // amber tip, B a narrow pale band. The markings make direction and angle readable.
  const blades = [
    { name: "A", yaw: 0, mark: m.amber, band: [0.043, BLADE_TIP] },
    { name: "B", yaw: Math.PI, mark: m.mark, band: [0.036, 0.04] },
  ] as const;
  for (const { name, yaw, mark, band } of blades) {
    const blade = new THREE.Group();
    blade.name = `Blade_${id}_${name}`;
    blade.rotation.order = "YXZ";
    blade.rotation.set(spin * 0.2, yaw, 0); // pitch raises the leading edge for this spin direction
    blade.add(mesh(`BladeInner_${id}_${name}`, bladeSection(BLADE_ROOT, band[0]), m.carbon));
    blade.add(mesh(`BladeMark_${id}_${name}`, bladeSection(band[0], band[1]), mark));
    if (band[1] < BLADE_TIP) blade.add(mesh(`BladeOuter_${id}_${name}`, bladeSection(band[1], BLADE_TIP), m.carbon));
    pivot.add(blade);
  }
  return pivot;
}

export function createDrone(): Drone {
  const materials = createMaterials();
  const root = new THREE.Group();
  root.name = "DroneRoot";
  root.add(createBody(materials), createLens(materials));

  const rotors = {} as Record<RotorId, THREE.Group>;
  const spin = {} as Record<RotorId, 1 | -1>;
  for (const id of ROTOR_IDS) {
    const side = LAYOUT[id];
    const hub = new THREE.Vector3(side.x * HUB_OFFSET, 0, side.z * HUB_OFFSET);
    const at = (y: number) => hub.clone().setY(y);

    root.add(
      bar(`Arm_${id}`, new THREE.Vector3(side.x * 0.022, 0, side.z * 0.044), hub, 0.0065, materials.graphite),
      mesh(`Motor_${id}`, new THREE.CylinderGeometry(0.0105, 0.012, 0.026, 40), materials.graphite, hub.x, 0.0025, hub.z),
      mesh(`Guard_${id}`, guardGeometry(), materials.graphite, hub.x, GUARD_Y, hub.z),
      bar(`Foot_${id}`, at(-0.009), at(-0.03), 0.0045, materials.carbon),
    );
    // Three struts hold the guard, below the swept blades.
    const outward = Math.atan2(side.z, side.x);
    for (let i = 0; i < 3; i++) {
      const angle = outward + (i * Math.PI * 2) / 3;
      const rim = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle)).multiplyScalar(GUARD_INNER + 0.0005);
      root.add(bar(`Strut_${id}_${i + 1}`, at(0.0125), at(0.0125).add(rim), 0.0018, materials.graphite));
    }

    const rotor = createRotor(id, materials);
    rotor.position.copy(at(ROTOR_Y));
    root.add(rotor);
    rotors[id] = rotor;
    spin[id] = side.spin;
  }

  return {
    root,
    rotors,
    spin,
    setWireframe(on) {
      for (const material of Object.values(materials)) material.wireframe = on;
    },
    dispose() {
      root.removeFromParent();
      root.traverse((node) => {
        if (node instanceof THREE.Mesh) node.geometry.dispose();
      });
      for (const material of Object.values(materials)) material.dispose();
    },
  };
}
