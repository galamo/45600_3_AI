export const MIN_SPEED = 0.25;
export const MAX_SPEED = 2;
/** The longest real gap that one frame may add. It limits the jump when the browser stops calling us. */
export const MAX_STEP_SECONDS = 0.25;

/** The only source of simulation time. It adds up elapsed real time, multiplied by the speed. */
export class SimulationClock {
  running = true;
  private seconds = 0;
  private rate = 1;
  private lastMs: number | null = null;

  get time() { return this.seconds; }
  get speed() { return this.rate; }
  set speed(value: number) { this.rate = Math.min(MAX_SPEED, Math.max(MIN_SPEED, value)); }

  /** Call once per frame, also while paused, so that resuming never adds the paused time. */
  tick(nowMs: number): number {
    if (this.running && this.lastMs !== null) {
      const elapsed = Math.max(0, (nowMs - this.lastMs) / 1000);
      this.seconds += Math.min(elapsed, MAX_STEP_SECONDS) * this.rate;
    }
    this.lastMs = nowMs;
    return this.seconds;
  }

  /** Forgets the last frame, so the next tick adds nothing. Used when the tab is hidden. */
  skipGap() { this.lastMs = null; }
  seek(seconds: number) { this.seconds = Math.max(0, seconds); }
  reset() { this.seconds = 0; this.rate = 1; }
}
