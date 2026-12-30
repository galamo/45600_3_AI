/** Loads one GLB, plays its clips and frames it. */
import { useAnimations, useGLTF } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { type Group, PerspectiveCamera, Vector3 } from "three";
import type { OrbitControls } from "three-stdlib";
import { SkeletonUtils } from "three-stdlib";
import { fitDistance, measure } from "./framing";
import { createStudio } from "./studio";

export interface ModelInfo { clips: { name: string; duration: number }[] }
export interface Playback {
  clip: string | null;
  playing: boolean;
  speed: number;
  /** Goes up by one for every press of Replay. */
  replay: number;
}
export interface ModelProps {
  url: string;
  playback: Playback;
  onReady(info: ModelInfo): void;
  onTime(seconds: number): void;
}

const START_DIRECTION = new Vector3(0.27, 0.42, 1).normalize();
/** Share of the canvas height that stays clear of the controls at the bottom. */
const USABLE_HEIGHT = 0.7;

export function Model({ url, playback, onReady, onTime }: ModelProps) {
  const { scene: cached, animations } = useGLTF(url, false, false);
  // useGLTF returns the same object to everyone who asks for this URL. Work on a copy, so that
  // nothing here changes the cached file. Geometry and materials stay shared with it.
  const model = useMemo(() => {
    const copy = SkeletonUtils.clone(cached);
    copy.traverse((node) => { node.castShadow = node.receiveShadow = true; });
    return copy;
  }, [cached]);

  // The mixer searches for track targets below its root, so the root must contain the copy.
  // useAnimations also advances the mixer every frame. A second mixer.update() would double the speed.
  const root = useRef<Group>(null);
  const { actions, mixer } = useAnimations(animations, root);
  const { clip, playing, speed, replay } = playback;

  useEffect(() => {
    onReady({ clips: animations.map(({ name, duration }) => ({ name, duration })) });
  }, [animations, onReady]);

  useEffect(() => {
    const action = clip === null ? null : actions[clip];
    action?.reset().play();
    return () => void action?.stop(); // also returns the nodes to their rest pose
  }, [actions, clip, replay]);

  // Runs after the effect above, because reset() also clears the paused state.
  useEffect(() => {
    const action = clip === null ? null : actions[clip];
    if (action) action.paused = !playing;
    mixer.timeScale = speed;
  }, [actions, mixer, clip, playing, speed, replay]);

  useFrame(() => {
    if (clip !== null) onTime(actions[clip]?.time ?? 0);
  });

  useStage(model);
  return <group ref={root}><primitive object={model} /></group>;
}

/** Lights, floor and camera, sized from the model's bounds. The model itself is never scaled or moved. */
function useStage(model: Group | ReturnType<typeof SkeletonUtils.clone>) {
  const { scene, gl, camera, size } = useThree();
  const controls = useThree((state) => state.controls) as OrbitControls | null;
  const bounds = useMemo(() => measure(model), [model]);
  const fitted = useRef(0);

  useLayoutEffect(
    () => createStudio(scene, gl, bounds.sphere, bounds.box.min.y - bounds.sphere.radius * 0.02),
    [scene, gl, bounds],
  );

  useLayoutEffect(() => {
    if (!controls || !(camera instanceof PerspectiveCamera)) return;
    const { center, radius } = bounds.sphere;
    const previous = fitted.current;
    const distance = fitDistance(radius, camera.fov, size.width / size.height, USABLE_HEIGHT);
    fitted.current = distance;
    controls.minDistance = radius * 1.15;
    controls.maxDistance = distance * 2.5;
    camera.near = radius * 0.02;
    camera.far = controls.maxDistance + radius * 12;
    camera.updateProjectionMatrix();
    if (previous === 0) {
      controls.target.copy(center);
      camera.position.copy(center).addScaledVector(START_DIRECTION, distance);
    } else {
      // A resize keeps the visitor's angle and relative zoom.
      camera.position.sub(controls.target).multiplyScalar(distance / previous).add(controls.target);
    }
    controls.update();
  }, [controls, camera, bounds, size.width, size.height]);
}
