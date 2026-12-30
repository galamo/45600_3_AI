/** Compares outlines. Both models are centered and scaled to the same span first. */
import { boxOf, centerOf, sizeOf, type Vec3 } from "./mesh";

const SIZE = 256;
const VIEWS = { top: [0, 2], front: [0, 1], side: [2, 1] } as const;
export type ViewName = keyof typeof VIEWS;

export function normalize(corners: Vec3[]): Vec3[] {
  const box = boxOf(corners);
  const [x, , z] = sizeOf(box);
  const center = centerOf(box);
  const scale = 1 / Math.max(x, z);
  return corners.map((p) => p.map((v, i) => (v - center[i]!) * scale) as Vec3);
}

/** Turns the model around Y by quarter turns, because a generator may choose another front. */
export const turn = (corners: Vec3[], quarters: number): Vec3[] =>
  corners.map(([x, y, z]) => ([[x, y, z], [z, y, -x], [-x, y, -z], [-z, y, x]] as Vec3[])[quarters % 4]!);

function mask(corners: Vec3[], view: ViewName): Uint8Array {
  const [u, v] = VIEWS[view];
  const pixels = new Uint8Array(SIZE * SIZE);
  const toPixel = (value: number) => (value * 0.9 + 0.5) * SIZE;
  for (let i = 0; i < corners.length; i += 3) {
    const [a, b, c] = corners.slice(i, i + 3).map((p) => [toPixel(p[u]), toPixel(p[v])] as const) as [readonly [number, number], readonly [number, number], readonly [number, number]];
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (area === 0) continue;
    const xs = [a[0], b[0], c[0]], ys = [a[1], b[1], c[1]];
    for (let y = Math.max(0, Math.floor(Math.min(...ys))); y <= Math.min(SIZE - 1, Math.max(...ys)); y++) {
      for (let x = Math.max(0, Math.floor(Math.min(...xs))); x <= Math.min(SIZE - 1, Math.max(...xs)); x++) {
        const px = x + 0.5, py = y + 0.5;
        const w0 = ((b[0] - a[0]) * (py - a[1]) - (b[1] - a[1]) * (px - a[0])) / area;
        const w1 = ((c[0] - b[0]) * (py - b[1]) - (c[1] - b[1]) * (px - b[0])) / area;
        const w2 = ((a[0] - c[0]) * (py - c[1]) - (a[1] - c[1]) * (px - c[0])) / area;
        if (w0 >= 0 && w1 >= 0 && w2 >= 0) pixels[y * SIZE + x] = 1;
      }
    }
  }
  return pixels;
}

/** Shared area divided by combined area: 1 is the same outline, 0 is no overlap. */
function overlap(a: Uint8Array, b: Uint8Array): number {
  let both = 0, either = 0;
  a.forEach((value, i) => { both += value & b[i]!; either += value | b[i]!; });
  return either ? both / either : 0;
}

export function compareSilhouettes(model: Vec3[], baseline: Vec3[]) {
  const target = normalize(baseline);
  const source = normalize(model);
  const names = Object.keys(VIEWS) as ViewName[];
  const targets = names.map((name) => mask(target, name));
  const results = [0, 1, 2, 3].map((quarters) => {
    const turned = turn(source, quarters);
    const scores = names.map((name, i) => overlap(mask(turned, name), targets[i]!));
    return { quarters, scores: Object.fromEntries(names.map((n, i) => [n, scores[i]!])) as Record<ViewName, number>, total: scores.reduce((s, v) => s + v, 0) };
  });
  return results.reduce((best, r) => (r.total > best.total + 1e-9 ? r : best));
}
