import { SimulationClock } from "./clock";
import { createPlayer } from "./player";
import { createViewer } from "./viewer";

const stage = document.querySelector<HTMLElement>("#stage")!;
const wireframe = document.querySelector<HTMLInputElement>("#wireframe")!;
const reset = document.querySelector<HTMLButtonElement>("#reset")!;

let player: ReturnType<typeof createPlayer> | null = null;

function start() {
  try {
    return createViewer(stage, (nowMs) => player?.update(nowMs));
  } catch (error) {
    console.error(error);
    const note = document.createElement("p");
    note.textContent = "This view needs WebGL 2. Turn on hardware acceleration or try another browser.";
    stage.replaceChildren(note);
    for (const control of document.querySelectorAll<HTMLInputElement | HTMLButtonElement>(".controls input, .controls button")) {
      control.disabled = true;
    }
    return null;
  }
}

export const viewer = start();

if (viewer) {
  player = createPlayer(viewer.drone, new SimulationClock());
  const listeners = new AbortController();
  const { signal } = listeners;
  const applyWireframe = () => viewer.drone.setWireframe(wireframe.checked);
  wireframe.addEventListener("change", applyWireframe, { signal });
  reset.addEventListener("click", viewer.resetView, { signal });
  applyWireframe(); // browsers may restore the checkbox after a reload

  // Hot reload: free the old renderer before the new module builds another.
  import.meta.hot?.dispose(() => {
    listeners.abort();
    player?.dispose();
    viewer.dispose();
  });
}
import.meta.hot?.accept();
