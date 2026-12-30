/** The page: which model to show and how to play it. The 3D work happens in Viewer and Model. */
import { useGLTF } from "@react-three/drei";
import { type ChangeEvent, useCallback, useRef, useState } from "react";
import type { ModelInfo, Playback } from "./Model";
import { Viewer } from "./Viewer";

interface Source { label: string; url: string }

const BUILT_IN: Source[] = [
  { label: "drone-blender.glb", url: "/models/drone-blender.glb" },
  { label: "drone-web.glb", url: "/models/drone-web.glb" },
];

const prefersReducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const startPlayback = (): Playback => ({ clip: null, playing: !prefersReducedMotion(), speed: 1, replay: 0 });
const hasWebGL = (() => {
  const context = document.createElement("canvas").getContext("webgl2");
  context?.getExtension("WEBGL_lose_context")?.loseContext();
  return context !== null;
})();

function explain(error: Error, source: Source) {
  if (source.label === "drone-web.glb" && /404/.test(error.message)) {
    return "drone-web.glb does not exist yet. Prompt 07 creates it; put it in the assets folder and run npm run assets.";
  }
  if (/404/.test(error.message)) return `${source.label} was not found.`;
  return `${source.label} is not a readable GLB file.`;
}

export function App() {
  const [source, setSource] = useState(BUILT_IN[0]!);
  const [file, setFile] = useState<Source | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [info, setInfo] = useState<ModelInfo | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [playback, setPlayback] = useState(startPlayback);
  const time = useRef<HTMLOutputElement>(null);

  const load = (next: Source) => {
    useGLTF.clear(next.url); // failed loads are cached too, so a retry needs a fresh start
    setSource(next);
    setInfo(null);
    setError(null);
    setPlayback(startPlayback());
    setAttempt((n) => n + 1);
  };

  const pick = (event: ChangeEvent<HTMLInputElement>) => {
    const chosen = event.target.files?.[0];
    event.target.value = ""; // choosing the same file again must fire a change
    if (!chosen) return;
    if (file) {
      useGLTF.clear(file.url);
      URL.revokeObjectURL(file.url);
    }
    const next = { label: chosen.name, url: URL.createObjectURL(chosen) };
    setFile(next);
    load(next);
  };

  const onReady = useCallback((ready: ModelInfo) => {
    setInfo(ready);
    setPlayback((p) => ({ ...p, clip: ready.clips[0]?.name ?? null }));
  }, []);
  const onTime = useCallback((seconds: number) => {
    if (time.current) time.current.textContent = `${seconds.toFixed(2)} s`;
  }, []);

  const clip = info?.clips.find((c) => c.name === playback.clip);
  const sources = file ? [...BUILT_IN, file] : BUILT_IN;

  if (!hasWebGL) return <p className="message">This view needs WebGL 2. Turn on hardware acceleration or try another browser.</p>;

  return (
    <>
      <main className="stage" aria-label="3D view of the model. Drag to orbit, scroll or pinch to zoom.">
        <Viewer key={attempt} url={source.url} playback={playback} onReady={onReady} onError={setError} onTime={onTime} />
      </main>

      {error && (
        <div className="message" role="alert">
          <p>{explain(error, source)}</p>
          <button type="button" onClick={() => load(source)}>Try again</button>
          {source !== BUILT_IN[0] && <button type="button" onClick={() => load(BUILT_IN[0]!)}>Show the Blender drone</button>}
        </div>
      )}
      {!error && !info && <p className="message" role="status">Loading {source.label}…</p>}

      <div className="controls">
        <label>Model{" "}
          <select value={source.url} onChange={(e) => load(sources.find((s) => s.url === e.target.value)!)}>
            {sources.map((s) => <option key={s.url} value={s.url}>{s.label}</option>)}
          </select>
        </label>
        <label className="file">Open a GLB file<input type="file" accept=".glb,model/gltf-binary" onChange={pick} /></label>

        {info && info.clips.length === 0 && <p>This model has no animation clips.</p>}
        {info && clip && (
          <>
            <label>Clip{" "}
              <select value={clip.name} onChange={(e) => setPlayback((p) => ({ ...p, clip: e.target.value }))}>
                {info.clips.map((c) => <option key={c.name} value={c.name}>{c.name} ({c.duration.toFixed(2)} s)</option>)}
              </select>
            </label>
            <button type="button" className="play" onClick={() => setPlayback((p) => ({ ...p, playing: !p.playing }))}>
              {playback.playing ? "Pause" : "Play"}
            </button>
            <button type="button" onClick={() => setPlayback((p) => ({ ...p, playing: true, replay: p.replay + 1 }))}>Replay</button>
            <label>Speed{" "}
              <input type="range" min="0.1" max="2" step="0.05" value={playback.speed}
                onChange={(e) => setPlayback((p) => ({ ...p, speed: e.target.valueAsNumber }))} />
              <output>{playback.speed.toFixed(2)}×</output>
            </label>
            <span>Time <output ref={time}>0.00 s</output></span>
          </>
        )}
      </div>
    </>
  );
}
