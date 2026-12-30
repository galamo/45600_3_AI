/** Canvas, loading and errors. Everything 3D lives below this component. */
import { OrbitControls } from "@react-three/drei";
import { Canvas } from "@react-three/fiber";
import { Component, type ReactNode, Suspense } from "react";
import { NeutralToneMapping } from "three";
import { Model, type ModelProps } from "./Model";

interface BoundaryProps { onError(error: Error): void; children: ReactNode }

/** Stops a failed download from taking the page down. The page shows the message. */
class ModelBoundary extends Component<BoundaryProps, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: Error) { this.props.onError(error); }
  render() { return this.state.failed ? null : this.props.children; }
}

export function Viewer({ onError, ...model }: ModelProps & { onError(error: Error): void }) {
  return (
    <Canvas
      shadows="percentage"
      dpr={[1, 2]}
      camera={{ fov: 32 }}
      onCreated={(state) => {
        state.gl.toneMapping = NeutralToneMapping;
        state.scene.background = null;
        if (import.meta.env.DEV) Object.assign(window, { __viewer: state }); // for browser checks only
      }}
    >
      <OrbitControls makeDefault enableDamping dampingFactor={0.08} />
      <ModelBoundary onError={onError}>
        <Suspense fallback={null}>
          <Model {...model} />
        </Suspense>
      </ModelBoundary>
    </Canvas>
  );
}
