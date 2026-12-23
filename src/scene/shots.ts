import type { Pose } from "./river";

const ease = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** One camera position per beat of the story. */
const CAMERA: Pick<Pose, "eye" | "look">[] = [
  { eye: [-17, 1.4, 11], look: [-1, 4.6, -1] },
  { eye: [-13, 4.2, 14], look: [-6, 2.6, 0] },
  { eye: [-9.5, 1.1, 8.5], look: [-1.8, 3.9, -0.6] },
  { eye: [-7.5, 5.4, 9.5], look: [0.2, 3.1, 0] },
  { eye: [-19, 5.6, 0], look: [0, 2.6, 0] },
  { eye: [13, 4.4, 12.5], look: [1.5, 3.1, 0] },
];
export const BEATS = CAMERA.length;

/** The scene at any point of the story. `at` runs from 0 to BEATS - 1; whole numbers are the held shots. */
export function shot(at: number): Pose {
  const i = Math.min(BEATS - 2, Math.max(0, Math.floor(at)));
  const t = ease(at - i);
  const a = CAMERA[i]!, b = CAMERA[i + 1]!;
  const blend = (p: number[], q: number[]) => p.map((v, k) => mix(v, q[k]!, t)) as [number, number, number];
  return {
    drop: ease((at - 1.45) / 0.55),
    halt: Math.min(1, Math.max(0, (at - 2.3) / 0.66)),
    split: ease((at - 3.35) / 0.6) * (1 - ease((at - 4.45) / 0.5)),
    mend: ease((at - 4.4) / 0.6),
    eye: blend(a.eye, b.eye),
    look: blend(a.look, b.look),
  };
}
/** How many of the blocked requests have stopped at this point. */
export const stopped = (at: number, blocked: number) => Math.round(blocked * Math.min(1, Math.max(0, (at - 2.36) / 0.6)));
