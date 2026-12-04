// The rolling update scene as a small node graph, left to right: Users, the
// proxy with its two routes, and the current and new containers of the
// `storefront` application. Everything here is a pure function of time or state,
// so the same frame renders at build time and in the browser.
//
// The sequence follows ApplicationDeploymentJob::rolling_update() in Coolify
// v4.7.9: start the new container, wait for its health check, wait the rolling
// update drain time (5 seconds by default) for the proxy to route to it, then
// stop the old container gracefully.
import { type Box, ease, type Ends, type Kind, link, seeded } from '../geometry';
import { timeline, type Beat } from '../use-timeline';

export const BEATS = [
  {
    id: 'before',
    title: 'Building',
    body: 'Coolify builds the new version of the application. The current container keeps serving every request.',
    dur: 3,
    still: 1.5,
  },
  {
    id: 'start',
    title: 'Start new container',
    body: 'Coolify starts a new container on the same server. Requests still go to the current container.',
    dur: 3,
    still: 2.55,
  },
  {
    id: 'health',
    title: 'Health check',
    body: "Coolify waits for the new container's health check to pass. If it fails, the current container keeps serving.",
    dur: 4,
    still: 2.2,
  },
  {
    id: 'drain',
    title: 'Drain time',
    body: 'The proxy starts sending requests to the new container. Coolify waits for the drain time, 5 seconds by default.',
    dur: 4,
    still: 3.4,
  },
  {
    id: 'stop',
    title: 'Stop old container',
    body: 'The current container gets a stop signal and has the stop grace period to finish its requests. Then Coolify removes it.',
    dur: 5,
    // After the old container is removed (DONE + 0.6).
    still: 4,
  },
] as const satisfies readonly Beat[];

export type BeatId = (typeof BEATS)[number]['id'];
export const { start: START, end: END } = timeline<BeatId>(BEATS);
const S = START;

// When things happen, in seconds.
const NEW_IN = S.start + 0.3;
const HEALTHY = S.health + 3;
const ROUTE_NEW = S.drain + 0.2;
const STOPPING = S.stop + 0.2;
const REMOVED = S.stop + 2.6;
const DONE = S.stop + 3.4;


// Node positions for each drawing: Users and the proxy on one line, the two
// containers above and below it on the right.
// Each drawing's width is the width it renders at, so its text shows at its real
// size: `wide` fills the docs column (about 620px), `narrow` a phone (about 320px,
// also the step diagrams on phones), `mini` the step diagrams (420px).
const SIZES = {
  wide: { W: 620, H: 240, users: { x: 0, y: 88, w: 120, h: 64 }, proxy: { x: 200, y: 88, w: 140, h: 64 }, cur: { x: 420, y: 20, w: 200, h: 64 }, next: { x: 420, y: 156, w: 200, h: 64 } },
  narrow: { W: 316, H: 190, users: { x: 0, y: 79, w: 32, h: 32 }, proxy: { x: 52, y: 72, w: 86, h: 46 }, cur: { x: 158, y: 10, w: 158, h: 50 }, next: { x: 158, y: 130, w: 158, h: 50 } },
  mini: { W: 420, H: 150, users: { x: 0, y: 59, w: 32, h: 32 }, proxy: { x: 64, y: 52, w: 116, h: 46 }, cur: { x: 228, y: 8, w: 192, h: 56 }, next: { x: 228, y: 86, w: 192, h: 56 } },
} as const;

export function layout(kind: Kind) {
  const z = SIZES[kind];
  const users: Box = z.users;
  const proxy: Box = z.proxy;
  const cur: Box = z.cur;
  const next: Box = z.next;
  const wires: Record<WireId, Ends> = { users: link(users, proxy), cur: link(proxy, cur), new: link(proxy, next) };
  return { kind, W: z.W, H: z.H, users, proxy, cur, next, wires };
}
export type Layout = ReturnType<typeof layout>;

export type ContainerState = 'building' | 'running' | 'starting' | 'healthy' | 'unhealthy' | 'stopping' | 'removed' | 'stopped';
export type WireId = 'users' | 'cur' | 'new';
/** A beam of light on a wire: `head` runs from 0 (start) to 1 (end), and past 1 while its tail drains. */
export type Beam = { wire: WireId; head: number; to: 'cur' | 'new' };

/** Everything that changes in the drawing, at one moment. */
export type Frame = {
  cur: ContainerState;
  next: ContainerState;
  /** How far the new container has appeared, 0 to 1. */
  nextIn: number;
  /** How far the old container has faded out, 0 to 1. */
  curOut: number;
  /** Share of requests the proxy sends to the new container, 0 to 1. */
  share: number;
  /** No container can serve: requests fail. */
  outage: boolean;
  beams: Beam[];
};

/** Share of new requests the proxy sends to the new container at `t`, 0 to 1. */
const shareAt = (t: number) => (t >= STOPPING ? 0.5 + 0.5 * ease((t - STOPPING) / 0.4) : 0.5 * ease((t - ROUTE_NEW) / 1.2));

// Each request is a beam: from Users to the proxy, a short pause inside it, then
// along the wire to the container the proxy picks at that moment.
const HOP = 0.6;
const THROUGH = 0.1;
const OUT = 0.7;
const TAIL = 0.45;
const AT_PROXY = HOP + THROUGH;
const REQUESTS = (() => {
  const rnd = seeded(11);
  const list: { t: number; to: 'cur' | 'new' }[] = [];
  for (let t = -3; t < END; t += 0.62) {
    const share = shareAt(t + AT_PROXY);
    list.push({ t, to: share >= 1 || (share > 0 && rnd() < share) ? 'new' : 'cur' });
  }
  return list;
})();

function beamsAt(t: number): Beam[] {
  const beams: Beam[] = [];
  const on = (wire: WireId, start: number, dur: number, to: 'cur' | 'new') => {
    const head = (t - start) / dur;
    if (head > 0 && head < 1 + TAIL) beams.push({ wire, head, to });
  };
  for (const q of REQUESTS) {
    on('users', q.t, HOP, q.to);
    on(q.to, q.t + AT_PROXY, OUT, q.to);
  }
  return beams;
}

/** The animation at `t` seconds. */
export function sceneFrame(t: number): Frame {
  return {
    cur: t >= REMOVED ? 'removed' : t >= STOPPING ? 'stopping' : 'running',
    next: t < NEW_IN ? 'building' : t >= HEALTHY ? 'healthy' : 'starting',
    nextIn: ease((t - NEW_IN) / 0.5),
    curOut: ease((t - REMOVED) / 0.6),
    share: shareAt(t),
    outage: false,
    beams: beamsAt(t),
  };
}

// The state after each step of "How a rolling update works", and the contrast case.
export const STEP_STATES = ['start', 'health', 'unhealthy', 'drain', 'stop', 'stop-first'] as const;
export type StepState = (typeof STEP_STATES)[number];
export const STEP_LABELS: Record<StepState, string> = {
  start: 'The new container starts on the same server. The current one still serves every request.',
  health: "The new container's health check passes.",
  unhealthy: 'The health check fails. Coolify removes the new container, and the current one keeps serving.',
  drain: 'Both containers serve while the proxy moves requests to the new one.',
  stop: 'The old container is removed. The new one serves every request.',
  'stop-first': 'Without a rolling update, the current container stops first. Requests fail until the new one starts.',
};

/** The still for a step diagram: a beam sits on every wire that carries requests. */
export function stepFrame(state: StepState): Frame {
  const flowing = (to: 'cur' | 'new', ...wires: WireId[]): Beam[] => wires.map((w) => ({ wire: w, head: 0.75, to }));
  const base: Frame = { cur: 'running', next: 'starting', nextIn: 1, curOut: 0, share: 0, outage: false, beams: flowing('cur', 'users', 'cur') };
  switch (state) {
    case 'start':
      return base;
    case 'health':
      return { ...base, next: 'healthy' };
    case 'unhealthy':
      return { ...base, next: 'unhealthy' };
    case 'drain':
      return { ...base, next: 'healthy', share: 0.5, beams: [...flowing('cur', 'users', 'cur'), ...flowing('new', 'new')] };
    case 'stop':
      return { ...base, cur: 'removed', curOut: 1, next: 'healthy', share: 1, beams: flowing('new', 'users', 'new') };
    case 'stop-first':
      return { ...base, cur: 'stopped', curOut: 1, outage: true, beams: [] };
  }
}
