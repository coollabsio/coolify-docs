// One application deployment, as a small node graph that changes with each step:
// the old container keeps running on the server; a helper container appears,
// clones the commit from the repository (shown only while it clones) and builds
// the image, which comes out of the helper; the new container gets its
// configuration and starts from the image; then the old container and the
// helper go away. Everything here is a pure function of time or state.
//
// The sequence follows Coolify v4.7.10: a deployment stays queued until no other
// deployment of the application runs and the server has a free build slot
// (next_queuable() in bootstrap/helpers/applications.php). ApplicationDeploymentJob
// then starts a coolify-helper container on the server, checks out the commit,
// skips the build if an image for that commit exists and no build setting
// changed, builds the image, writes the compose file and environment, and runs
// `docker compose up` inside the helper. The old container stops after the new
// one is ready (rolling update) and the helper is removed at the end.
import { type Box, between, ease, type Ends, type Kind, link, linkDown } from '../geometry';
import { timeline, type Beat } from '../use-timeline';

export const BEATS = [
  {
    id: 'queue',
    title: 'Queue',
    body: 'Deploy, a Git webhook or the API adds a deployment to the queue. It starts when no other deployment of the application runs and the server has a free build slot.',
    dur: 3,
    still: 2.4,
  },
  {
    id: 'source',
    title: 'Get the source',
    body: 'Coolify starts a helper container on the server. The helper checks out the requested commit, a1b2c3d, from the repository.',
    dur: 3.5,
    still: 2.2,
  },
  {
    id: 'build',
    title: 'Build the image',
    body: 'The helper builds the image on the server. If an image for this commit already exists and no build setting changed, Coolify skips the build.',
    dur: 3.5,
    still: 2.2,
  },
  {
    id: 'config',
    title: 'Configure',
    body: 'Coolify writes the configuration of the new container: environment variables, networks, persistent storage and proxy labels.',
    dur: 3,
    still: 2.7,
  },
  {
    id: 'start',
    title: 'Start container',
    body: 'The helper starts the new container from the image. When it is ready, the old container stops, and Coolify removes the helper. The deployment is finished.',
    dur: 5,
    still: 4.6,
  },
] as const satisfies readonly Beat[];

export type BeatId = (typeof BEATS)[number]['id'];
const { start: S } = timeline<BeatId>(BEATS);

// The node grid. The server holds two columns (the helper with the image under
// it, the old container with the new one under it) in two rows. Columns and rows
// collapse while their nodes are hidden, the server box hugs what shows, and the
// whole drawing is centered (see place()). Wide drawings show the repository and
// Coolify as cards left of the server, mini drawings as icon tiles there, and
// phones as icon tiles above it.
const SIZES = {
  wide: {
    W: 620, H: 220, side: 'left',
    repo: { w: 158, h: 60 }, coolify: { w: 158, h: 64 }, stackGap: 24, toServer: 40,
    pad: { x: 12, top: 36, bottom: 16 }, colGap: 30, rowGap: 40, rowH: 64,
    colA: [190, 190], colB: [176, 176],
  },
  narrow: {
    W: 316, H: 230, side: 'top',
    repo: { w: 28, h: 28 }, coolify: { w: 28, h: 28 }, stackGap: 16, toServer: 18,
    pad: { x: 8, top: 32, bottom: 12 }, colGap: 16, rowGap: 36, rowH: 50,
    colA: [152, 116], colB: [132, 158],
  },
  mini: {
    W: 420, H: 180, side: 'left',
    repo: { w: 32, h: 32 }, coolify: { w: 32, h: 32 }, stackGap: 32, toServer: 24,
    pad: { x: 10, top: 32, bottom: 14 }, colGap: 24, rowGap: 30, rowH: 50,
    colA: [168, 168], colB: [150, 150],
  },
} as const;

export function layout(kind: Kind) {
  return { kind, ...SIZES[kind] };
}
export type Layout = ReturnType<typeof layout>;

export type WireId = 'clone' | 'control' | 'build' | 'run';
/** A beam on a wire: Coolify's commands are Cloud colored, the source code blue. */
export type Beam = { wire: WireId; head: number };

export type DeployState = 'queued' | 'in-progress' | 'finished' | 'failed';
/** What the helper does: its status line. */
export type HelperState = 'cloning' | 'building' | 'config' | 'compose' | 'failed';

/** Everything that changes in the drawing, at one moment. */
export type Frame = {
  deploy: DeployState;
  /** How present each node is, 0 (hidden) to 1. */
  p: { repo: number; helper: number; image: number; old: number; next: number };
  /** How far the image has come out of the helper, 0 to 1. */
  imageOut: number;
  helper: HelperState;
  image: 'building' | 'ready';
  old: 'running' | 'stopping' | 'removed';
  next: 'configuring' | 'starting' | 'running';
  /** The configuration item Coolify adds to the new container now. */
  adding: string | null;
  /** How much each wire is in use, 0 to 1. */
  use: Record<WireId, number>;
  /** The node that works on the deployment now. */
  hot: 'coolify' | 'helper' | 'next' | 'old' | null;
  beams: Beam[];
};

function beam(t: number, wire: WireId, from: number, dur: number): Beam[] {
  const head = (t - from) / dur;
  return head > 0 && head < 1.45 ? [{ wire, head }] : [];
}

/** 0 before `from`, eases to 1 over `d` seconds. */
const rise = (t: number, from: number, d = 0.5) => ease((t - from) / d);
/** Rises at `from`, falls at `to`. */
const span = (t: number, from: number, to: number) => rise(t, from) * (1 - rise(t, to));

/** The configuration items, in the order Coolify adds them in the scene. */
const CONFIG = ['+ environment', '+ networks', '+ storage', '+ proxy labels'];

/** The animation at `t` seconds. */
export function sceneFrame(t: number): Frame {
  const at = (id: BeatId, dt = 0) => S[id] + dt;
  const item = Math.floor((t - at('config', 0.5)) / 0.55);
  return {
    deploy: t < at('queue', 1.6) ? 'queued' : t < at('start', 3.6) ? 'in-progress' : 'finished',
    p: {
      repo: span(t, at('source', 0.6), at('build', 0)),
      helper: span(t, at('source', 0.1), at('start', 3.3)),
      image: rise(t, at('build', 0.3), 0.4),
      // The removed old container leaves a moment later: the deployment ends with the image and the new container.
      old: 1 - rise(t, at('start', 3.7), 0.6),
      next: rise(t, at('config', 0.1)),
    },
    imageOut: rise(t, at('build', 0.3), 1.2),
    helper: t < at('build', 0) ? 'cloning' : t < at('config', 0) ? 'building' : t < at('start', 0) ? 'config' : 'compose',
    image: t < at('build', 2.6) ? 'building' : 'ready',
    old: t < at('start', 2.0) ? 'running' : t < at('start', 3.0) ? 'stopping' : 'removed',
    next: t < at('start', 0.4) ? 'configuring' : t < at('start', 1.6) ? 'starting' : 'running',
    adding: t >= at('config', 0.5) && t < at('start', 0) ? CONFIG[Math.min(item, CONFIG.length - 1)] : null,
    use: {
      clone: span(t, at('source', 1.0), at('build', 0)),
      control: span(t, at('source', 0.2), at('start', 3.2)),
      build: rise(t, at('build', 1.4)) * (1 - rise(t, at('start', 3.3))),
      run: rise(t, at('start', 0.2)),
    },
    hot: t < at('source', 0) ? (t >= at('queue', 1.6) ? 'coolify' : null) : t < at('config', 0) ? 'helper' : t < at('start', 2.0) ? 'next' : null,
    beams: [
      ...beam(t, 'control', at('source', 0.2), 0.8),
      ...beam(t, 'clone', at('source', 1.2), 1),
      ...beam(t, 'control', at('config', 0.1), 0.8),
      ...beam(t, 'control', at('start', 0.1), 0.8),
      ...beam(t, 'run', at('start', 0.5), 0.8),
    ],
  };
}

// The state after the main steps of "From configuration to running containers",
// and the failed build.
export const STEP_STATES = ['source', 'build', 'start', 'build-failed'] as const;
export type StepState = (typeof STEP_STATES)[number];
export const STEP_LABELS: Record<StepState, string> = {
  source: 'A helper container on the server checks out the requested commit. The old container keeps serving.',
  build: 'The helper builds the image on the server, or Coolify reuses the image for this commit.',
  start: 'The new container runs from the image. Coolify removed the old container and the helper.',
  'build-failed': 'The build fails. Coolify never starts a new container, so the old container keeps serving.',
};

/** The still for a step diagram: only the nodes that matter, a beam on the wire in use. */
export function stepFrame(state: StepState): Frame {
  const on = (wire: WireId): Beam => ({ wire, head: 0.75 });
  const base: Frame = {
    deploy: 'in-progress',
    p: { repo: 1, helper: 1, image: 0, old: 1, next: 0 },
    imageOut: 0,
    helper: 'cloning',
    image: 'building',
    old: 'running',
    next: 'configuring',
    adding: null,
    use: { clone: 1, control: 1, build: 0, run: 0 },
    hot: 'helper',
    beams: [on('clone')],
  };
  switch (state) {
    case 'source':
      return base;
    case 'build':
      return { ...base, p: { ...base.p, repo: 0, image: 1 }, imageOut: 1, helper: 'building', use: { clone: 0, control: 1, build: 1, run: 0 }, beams: [on('build')] };
    case 'start':
      return {
        ...base,
        deploy: 'finished',
        p: { repo: 0, helper: 0, image: 1, old: 0, next: 1 },
        imageOut: 1,
        image: 'ready',
        old: 'removed',
        next: 'running',
        use: { clone: 0, control: 0, build: 0, run: 1 },
        hot: 'next',
        beams: [on('run')],
      };
    case 'build-failed':
      return { ...base, deploy: 'failed', p: { ...base.p, repo: 0 }, helper: 'failed', use: { clone: 0, control: 0, build: 0, run: 0 }, hot: 'old', beams: [] };
  }
}

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

/** How present the Coolify node is: small drawings show its tile only while it works or talks to the helper. */
export const coolifyShown = (L: Layout, f: Frame) => (L.kind === 'wide' ? 1 : Math.max(f.p.helper, f.hot === 'coolify' ? 1 : 0));

/**
 * Where everything is at this moment. Columns and rows collapse while their
 * nodes are hidden, so the server never shows empty cells, and `view` is the box
 * around everything that shows: the scene centers it, a step diagram crops to it.
 */
export function place(L: Layout, f: Frame) {
  const colA = Math.max(f.p.helper, f.p.image);
  const row1 = Math.max(f.p.helper, f.p.old);
  const row2 = Math.max(f.p.image, f.p.next);
  const tiles = Math.max(f.p.repo, coolifyShown(L, f));
  const left = L.side === 'left' ? L.coolify.w + L.toServer : 0;
  const top = L.side === 'top' ? (L.coolify.h + L.toServer) * tiles : 0;

  // The server box and its cells.
  const x0 = left + L.pad.x;
  const y0 = top + L.pad.top;
  const y2 = y0 + row1 * (L.rowH + L.rowGap);
  const cell = (row: 0 | 1, col: 'A' | 'B'): Box => ({
    x: col === 'A' ? x0 : x0 + colA * (L.colA[row] + L.colGap),
    y: row === 0 ? y0 : y2,
    w: col === 'A' ? L.colA[row] : L.colB[row],
    h: L.rowH,
  });
  // A node alone in its column moves to the middle of the two rows: no empty cell under or over it.
  const half = (L.rowH + L.rowGap) / 2;
  const down = (b: Box, k: number): Box => ({ ...b, y: b.y + k * half });
  const helper = cell(0, 'A');
  const old = down(cell(0, 'B'), (1 - f.p.next) * row2);
  const next = down(cell(1, 'B'), -(1 - f.p.old) * row1);
  const image = down(between(helper, cell(1, 'A'), f.imageOut), -(1 - f.p.helper) * row1);
  const rowW = (row: 0 | 1) => colA * (L.colA[row] + L.colGap) + L.colB[row];
  const innerW = Math.max(row1 > 0 ? rowW(0) : 0, row2 > 0 ? rowW(1) : 0);
  const innerH = row1 * L.rowH + row1 * row2 * L.rowGap + row2 * L.rowH;
  const server: Box = { x: left, y: top, w: innerW + 2 * L.pad.x, h: innerH + L.pad.top + L.pad.bottom };

  // The repository and Coolify: stacked left of the server, centered on it, or side by side above the helper.
  let repo: Box;
  let coolify: Box;
  if (L.side === 'left') {
    const block = L.coolify.h + f.p.repo * (L.repo.h + L.stackGap);
    const y = server.y + server.h / 2 - block / 2;
    repo = { x: 0, y, ...L.repo };
    coolify = { x: 0, y: y + f.p.repo * (L.repo.h + L.stackGap), ...L.coolify };
  } else {
    const cx = lerp(old.x + old.w / 2, helper.x + helper.w / 2, colA);
    const half = (f.p.repo * (L.repo.w + L.stackGap)) / 2;
    repo = { x: cx - half - L.repo.w / 2, y: 0, ...L.repo };
    coolify = { x: cx + half - L.coolify.w / 2, y: 0, ...L.coolify };
  }

  const into = (a: Box) => (L.side === 'top' ? linkDown(a, helper) : link(a, helper));
  const wires: Record<WireId, Ends> = { clone: into(repo), control: into(coolify), build: linkDown(helper, image), run: link(image, next) };

  // The box around everything that shows.
  const shown = [server, ...(f.p.repo > 0 ? [repo] : []), ...(coolifyShown(L, f) > 0 ? [coolify] : [])];
  const x1 = Math.min(...shown.map((b) => b.x));
  const y1 = Math.min(...shown.map((b) => b.y));
  const view: Box = {
    x: x1,
    y: y1,
    w: Math.max(...shown.map((b) => b.x + b.w)) - x1,
    h: Math.max(...shown.map((b) => b.y + b.h)) - y1,
  };
  return { server, repo, coolify, helper, image, old, next, wires, view };
}
