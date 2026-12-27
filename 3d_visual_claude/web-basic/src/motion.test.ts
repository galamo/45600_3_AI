import { describe, expect, it } from "vitest";
import { MAX_STEP_SECONDS, SimulationClock } from "./clock";
import { ROTOR_IDS } from "./layout";
import { HOVER_HEIGHT, samplePose, type Pose } from "./motion";

/** Compares angles by sine and cosine, because 0 and a full turn are the same pose. */
function expectSamePose(actual: Pose, expected: Pose) {
  expect(actual.hoverY).toBeCloseTo(expected.hoverY, 9);
  for (const id of ROTOR_IDS) {
    expect(Math.sin(actual.rotors[id])).toBeCloseTo(Math.sin(expected.rotors[id]), 8);
    expect(Math.cos(actual.rotors[id])).toBeCloseTo(Math.cos(expected.rotors[id]), 8);
  }
}

/** Runs frames from fromMs to toMs. A fake timer, so every run is identical. */
function runFrames(clock: SimulationClock, fromMs: number, toMs: number, fps: number) {
  const count = Math.round(((toMs - fromMs) / 1000) * fps);
  clock.tick(fromMs);
  for (let i = 1; i <= count; i++) clock.tick(fromMs + ((toMs - fromMs) * i) / count);
}

describe("samplePose", () => {
  it("is neutral at 0 s", () => {
    expectSamePose(samplePose(0), { hoverY: 0, rotors: { FL: 0, FR: 0, RL: 0, RR: 0 } });
  });
  it("is a quarter turn in alternating directions at 0.125 s", () => {
    const q = Math.PI / 2;
    const pose = samplePose(0.125);
    expect(pose.rotors.FL).toBeCloseTo(q);
    expect(pose.rotors.FR).toBeCloseTo(-q);
    expect(pose.rotors.RL).toBeCloseTo(-q);
    expect(pose.rotors.RR).toBeCloseTo(q);
  });
  it("has finished four whole turns and is at the top of the hover at 2 s", () => {
    expectSamePose(samplePose(2), { hoverY: HOVER_HEIGHT, rotors: samplePose(0).rotors });
  });
});

describe.each([8, 24, 30, 60, 144, 240])("clock sampled at %i fps", (fps) => {
  it.each([0.125, 2])("gives the exact pose at %f s", (seconds) => {
    const clock = new SimulationClock();
    runFrames(clock, 1000, 1000 + seconds * 1000, fps);
    expectSamePose(samplePose(clock.time), samplePose(seconds));
  });

  it("holds the 0.125 s pose while paused, then reaches the 2 s pose", () => {
    const clock = new SimulationClock();
    runFrames(clock, 0, 125, fps);
    clock.running = false;
    runFrames(clock, 125, 5125, fps);
    expectSamePose(samplePose(clock.time), samplePose(0.125));
    clock.running = true;
    runFrames(clock, 5125, 7000, fps);
    expectSamePose(samplePose(clock.time), samplePose(2));
  });
});

describe("SimulationClock", () => {
  it("reaches the same pose with uneven frames", () => {
    const clock = new SimulationClock();
    for (const ms of [0, 7, 41, 58, 125, 300, 310, 555, 790, 1000, 1240, 1480, 1700, 1933, 2000]) clock.tick(ms);
    expectSamePose(samplePose(clock.time), samplePose(2));
  });
  it("scales time by the speed and limits it to 0.25–2", () => {
    const clock = new SimulationClock();
    clock.speed = 2;
    runFrames(clock, 0, 1000, 60);
    expect(clock.time).toBeCloseTo(2, 9);
    clock.speed = 9;
    expect(clock.speed).toBe(2);
    clock.speed = 0;
    expect(clock.speed).toBe(0.25);
  });
  it("does not jump after the tab was suspended", () => {
    const clock = new SimulationClock();
    runFrames(clock, 0, 1000, 60);
    clock.skipGap();
    clock.tick(3_601_000);
    expect(clock.time).toBeCloseTo(1, 9);
    clock.tick(7_201_000); // a gap that no event announced
    expect(clock.time).toBeCloseTo(1 + MAX_STEP_SECONDS, 9);
  });
  it("seeks while paused, and reset restores time and speed", () => {
    const clock = new SimulationClock();
    clock.running = false;
    clock.seek(2);
    expectSamePose(samplePose(clock.tick(50)), samplePose(2));
    clock.speed = 0.5;
    clock.reset();
    expect([clock.time, clock.speed]).toEqual([0, 1]);
  });
});
