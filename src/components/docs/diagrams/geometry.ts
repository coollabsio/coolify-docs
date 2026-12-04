// Pure helpers that every diagram's scene.ts uses: no React, no DOM, so the same
// frame renders at build time and in the browser.

/** The drawings of a diagram: the scene on wide figures, on phones, and the small step diagrams. */
export type Kind = 'wide' | 'narrow' | 'mini';

export type Box = { x: number; y: number; w: number; h: number };
/** The two ends of a wire. */
export type Ends = { x1: number; y1: number; x2: number; y2: number };

export const clamp = (x: number) => Math.min(1, Math.max(0, x));

/** Ease in and out (cubic), for `x` from 0 to 1. Values outside are clamped. */
export const ease = (x: number) => {
  const k = clamp(x);
  return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
};

/** A seeded random number generator, so build and browser draw the same frame. */
export function seeded(seed: number) {
  let s = seed;
  return () => (s = (s * 9301 + 49297) % 233280) / 233280;
}

/** A wire from the right edge of `a` to the left edge of `b`, at their vertical centers. */
export const link = (a: Box, b: Box): Ends => ({ x1: a.x + a.w, y1: a.y + a.h / 2, x2: b.x, y2: b.y + b.h / 2 });

/** The same wire, the other way round: for responses and answers. */
export const reverse = ({ x1, y1, x2, y2 }: Ends): Ends => ({ x1: x2, y1: y2, x2: x1, y2: y1 });

// A wire is a horizontal S-curve: a cubic Bézier with both control points half
// way along. `wire()` and `pointOn()` must use the same control points.
const controls = ({ x1, x2 }: Ends) => {
  const k = (x2 - x1) * 0.5;
  return [x1 + k, x2 - k] as const;
};

/** The SVG path of a wire. */
export function wire(e: Ends) {
  const [c1, c2] = controls(e);
  return `M${e.x1} ${e.y1} C${c1} ${e.y1} ${c2} ${e.y2} ${e.x2} ${e.y2}`;
}

/** The point at `u` (0 to 1) along a wire. */
export function pointOn(e: Ends, u: number) {
  const [c1, c2] = controls(e);
  const v = 1 - u;
  const bz = (a: number, b: number, c: number, d: number) => v * v * v * a + 3 * v * v * u * b + 3 * v * u * u * c + u * u * u * d;
  return { x: bz(e.x1, c1, c2, e.x2), y: bz(e.y1, e.y1, e.y2, e.y2) };
}
