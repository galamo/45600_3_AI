/** Connects the clock, the pose and the motion controls on the page. */
import type { SimulationClock } from "./clock";
import type { Drone } from "./drone";
import { LOOP_SECONDS, samplePose } from "./motion";
import { applyPose } from "./pose";
import { WrongParentDemo } from "./wrong-parent";

function byId<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing element #${id}`);
  return element as T;
}

export function createPlayer(drone: Drone, clock: SimulationClock) {
  const play = byId<HTMLButtonElement>("play");
  const speed = byId<HTMLInputElement>("speed");
  const scrub = byId<HTMLInputElement>("scrub");
  const wrong = byId<HTMLInputElement>("wrong");
  const demo = new WrongParentDemo(drone);
  const listeners = new AbortController();
  const { signal } = listeners;
  let scrubbing = false;

  function showControls() {
    play.textContent = clock.running ? "Pause" : "Resume";
    speed.value = String(clock.speed);
    byId("speedValue").textContent = `${clock.speed.toFixed(2)}×`;
  }
  function setRunning(running: boolean) {
    clock.running = running;
    showControls();
  }
  function showHierarchy() {
    demo.setActive(wrong.checked);
    byId("treeCorrect").hidden = wrong.checked;
    byId("treeWrong").hidden = !wrong.checked;
  }

  play.addEventListener("click", () => setRunning(!clock.running), { signal });
  byId("restart").addEventListener("click", () => { clock.reset(); showControls(); }, { signal });
  speed.addEventListener("input", () => { clock.speed = speed.valueAsNumber; showControls(); }, { signal });
  wrong.addEventListener("change", showHierarchy, { signal });

  // The scrubber covers one loop. Time stands still while it is held, then continues from there.
  scrub.addEventListener("input", () => {
    scrubbing = true;
    clock.seek(Math.floor(clock.time / LOOP_SECONDS) * LOOP_SECONDS + scrub.valueAsNumber);
  }, { signal });
  scrub.addEventListener("change", () => { scrubbing = false; }, { signal });

  document.addEventListener("visibilitychange", () => clock.skipGap(), { signal });

  // Reduced motion starts paused. Pressing Resume is a clear request, so it still works.
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  const followPreference = () => {
    byId("reducedNote").hidden = !reduced.matches;
    setRunning(!reduced.matches);
  };
  reduced.addEventListener("change", followPreference, { signal });

  wrong.checked = false; // the corrected hierarchy is always the start state
  showHierarchy();
  followPreference();

  return {
    update(nowMs: number) {
      if (scrubbing) clock.skipGap();
      else clock.tick(nowMs);
      const pose = samplePose(clock.time);
      applyPose(drone, pose);
      demo.apply(pose);
      if (!scrubbing) scrub.value = String(clock.time % LOOP_SECONDS);
      byId("time").textContent = `${clock.time.toFixed(3)} s`;
    },
    dispose() {
      listeners.abort();
      demo.dispose();
    },
  };
}
