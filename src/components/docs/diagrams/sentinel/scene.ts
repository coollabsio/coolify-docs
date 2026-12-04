// How Sentinel reports a server to Coolify, in five slow steps. The server runs
// some containers the whole time. Coolify starts Sentinel on the server over
// SSH; Sentinel reads the containers through the Docker socket; it pushes them to
// Coolify, which then shows In sync. When the pushes stop, Coolify marks Sentinel
// Out of sync, reads the containers over SSH itself (an SSH check: a command
// out, the container states back), and starts Sentinel again.
// Two wires connect Coolify and the server, each with a label and each only while
// it is used: SSH, from Coolify to the server (Cloud colored, Coolify's
// commands), and push, from Sentinel to Coolify (blue, the reports).
// Metrics and their history are in the page text, not in the drawing.
// Everything here is a pure function of time or state.
//
// The sequence follows Coolify v4.7.10:
// - StartSentinel (app/Actions/Server/StartSentinel.php) runs `docker run
//   --name coolify-sentinel` over SSH with TOKEN, PUSH_ENDPOINT and
//   PUSH_INTERVAL_SECONDS, the Docker socket and --pid host. It publishes no
//   host port.
// - Sentinel pushes to POST /api/v1/sentinel/push (routes/api.php);
//   SentinelController::push checks the token and updates the heartbeat
//   (sentinel_updated_at). The push interval defaults to 60 s
//   (migration 2024_10_14_090416_update_metrics_token_in_server_settings.php).
// - Server::waitBeforeDoingSshCheck(): 3 push intervals, at least 120 s. While
//   the heartbeat is newer, Sentinel is In sync and ServerManagerJob skips the
//   SSH check. When it is older, ServerManagerJob dispatches ServerCheckJob, which
//   reads the containers over SSH and dispatches CheckAndStartSentinelJob; that
//   starts Sentinel again when it is not running or unhealthy.
// - The UI labels are "Waiting for first report", "In sync" and "Out of sync"
//   (resources/views/livewire/server/sentinel.blade.php).
import { type Box, ease, type Ends, type Kind } from '../geometry';
import { timeline, type Beat } from '../use-timeline';

export const BEATS = [
  {
    id: 'start',
    title: 'Start Sentinel',
    body: 'Coolify starts the coolify-sentinel container on the server over SSH, with a token and the Coolify URL. Coolify then waits for its first report.',
    dur: 4.5,
    still: 4,
  },
  {
    id: 'read',
    title: 'Read Docker',
    body: 'Sentinel reads the state of every container through the Docker socket, and the CPU and memory of the server. It opens no port on the server.',
    dur: 4.5,
    still: 3.2,
  },
  {
    id: 'push',
    title: 'Push',
    body: 'Sentinel pushes what it read to Coolify, every 60 seconds by default. While the pushes arrive, Coolify shows In sync and needs no SSH check.',
    dur: 5.5,
    still: 5,
  },
  {
    id: 'stale',
    title: 'Out of sync',
    body: 'If no push arrives for three push intervals (at least 2 minutes), Coolify shows Out of sync. It then reads the containers over SSH itself.',
    dur: 6.5,
    still: 5.9,
  },
  {
    id: 'restart',
    title: 'Restart',
    body: 'The SSH check also starts Sentinel again when it is not running. When its pushes arrive again, Coolify shows In sync.',
    dur: 5.5,
    still: 5,
  },
] as const satisfies readonly Beat[];

export type BeatId = (typeof BEATS)[number]['id'];
const { start: S } = timeline<BeatId>(BEATS);

// Wide drawings: Coolify at the left, the server at the right with Sentinel
// next to the containers; the two wires run straight across, SSH above push.
// Phones and still step diagrams: Coolify above the server, the wires run down. Sentinel takes
// room in the server only while it is there (see place()).
const SIZES = {
  wide: {
    W: 620, H: 150, flow: 'row',
    coolify: { w: 160, h: 64 }, gap: 86, pad: { x: 12, top: 36, bottom: 16 },
    sentinel: { w: 138, h: 64 }, apps: { w: 190, h: 64 }, inner: 20, lane: 14,
  },
  narrow: {
    W: 316, H: 196, flow: 'column',
    coolify: { w: 156, h: 50 }, gap: 50, pad: { x: 8, top: 32, bottom: 12 },
    sentinel: { w: 146, h: 50 }, apps: { w: 146, h: 50 }, inner: 8, lane: 0,
  },
  mini: {
    W: 400, H: 190, flow: 'column',
    coolify: { w: 170, h: 48 }, gap: 44, pad: { x: 10, top: 30, bottom: 12 },
    sentinel: { w: 180, h: 48 }, apps: { w: 180, h: 48 }, inner: 12, lane: 0,
  },
} as const;

export function layout(kind: Kind) {
  return { kind, ...SIZES[kind] };
}
export type Layout = ReturnType<typeof layout>;

export type WireId = 'ssh' | 'push' | 'read';
/** A beam on a wire: Coolify's SSH commands are Cloud colored, the reports blue. `back` runs it from the server to Coolify. */
export type Beam = { wire: WireId; head: number; back?: boolean };

/** Everything that changes in the drawing, at one moment. */
export type Frame = {
  /** How present Sentinel is, 0 (hidden) to 1, and how much room it takes (room opens first, then it fades in). */
  p: { sentinel: number };
  room: number;
  sentinel: 'starting' | 'running' | 'reading' | 'stopped';
  /** Sentinel as Coolify shows it on the server page. */
  coolify: 'off' | 'waiting' | 'in-sync' | 'out-of-sync';
  /** How much each wire is in use, 0 to 1, and whether the push wire is broken. */
  use: Record<WireId, number>;
  broken: boolean;
  /** Whether Coolify checks the server over SSH (the wire label), and how far the containers show Checked, 0 to 1. */
  checking: boolean;
  checked: number;
  hot: 'coolify' | 'sentinel' | 'apps' | null;
  beams: Beam[];
};

/**
 * Where everything is at this moment. Sentinel takes room only while it is
 * there, the server box hugs what it holds, and `view` is the box around
 * everything: the scene centers it, a step diagram crops to it.
 */
export function place(L: Layout, f: Frame) {
  const { pad } = L;
  const r = f.room;
  let coolify: Box;
  let server: Box;
  let sentinel: Box;
  let apps: Box;
  let wires: Record<WireId, Ends>;

  if (L.flow === 'row') {
    const sx = L.coolify.w + L.gap;
    const inner = r * (L.sentinel.w + L.inner) + L.apps.w;
    server = { x: sx, y: 0, w: inner + 2 * pad.x, h: pad.top + L.apps.h + pad.bottom };
    sentinel = { x: sx + pad.x, y: pad.top, ...L.sentinel };
    apps = { x: sx + pad.x + r * (L.sentinel.w + L.inner), y: pad.top, ...L.apps };
    const cy = pad.top + L.apps.h / 2;
    coolify = { x: 0, y: cy - L.coolify.h / 2, ...L.coolify };
    // Two straight lanes: SSH above the middle, push under it.
    const right = coolify.x + coolify.w;
    wires = {
      ssh: { x1: right, y1: cy - L.lane, x2: sx, y2: cy - L.lane },
      push: { x1: sentinel.x, y1: cy + L.lane, x2: right, y2: cy + L.lane },
      read: { x1: apps.x, y1: cy, x2: sentinel.x + sentinel.w, y2: cy },
    };
  } else {
    // Phones: Coolify above the server. Sentinel and the containers side by side, centered as a pair.
    coolify = { x: (L.W - L.coolify.w) / 2, y: 0, ...L.coolify };
    const sy = L.coolify.h + L.gap;
    server = { x: 0, y: sy, w: L.W, h: pad.top + L.apps.h + pad.bottom };
    const pairW = r * (L.sentinel.w + L.inner) + L.apps.w;
    const px = (L.W - pairW) / 2;
    sentinel = { x: px, y: sy + pad.top, ...L.sentinel };
    apps = { x: px + r * (L.sentinel.w + L.inner), y: sy + pad.top, ...L.apps };
    // Both wires run straight down, each in the middle of where Coolify and its card overlap:
    // push from Sentinel, SSH above the containers.
    const mid = (b: Box) => (Math.max(coolify.x, b.x) + Math.min(coolify.x + coolify.w, b.x + b.w)) / 2;
    const sshX = mid(apps);
    const pushX = mid(sentinel);
    wires = {
      ssh: { x1: sshX, y1: coolify.y + coolify.h, x2: sshX, y2: sy, v: true },
      push: { x1: pushX, y1: sentinel.y, x2: pushX, y2: coolify.y + coolify.h, v: true },
      read: { x1: apps.x, y1: apps.y + L.apps.h / 2, x2: sentinel.x + sentinel.w, y2: sentinel.y + L.sentinel.h / 2 },
    };
  }

  const view: Box = {
    x: Math.min(coolify.x, server.x),
    y: Math.min(coolify.y, server.y),
    w: Math.max(coolify.x + coolify.w, server.x + server.w) - Math.min(coolify.x, server.x),
    h: Math.max(coolify.y + coolify.h, server.y + server.h) - Math.min(coolify.y, server.y),
  };
  return { coolify, server, sentinel, apps, wires, view };
}

function beam(t: number, wire: WireId, from: number, dur: number, back = false): Beam[] {
  const head = (t - from) / dur;
  return head > 0 && head < 1.45 ? [{ wire, head, back }] : [];
}

const rise = (t: number, from: number, d = 0.5) => ease((t - from) / d);
const span = (t: number, from: number, to: number) => rise(t, from) * (1 - rise(t, to));

/** The animation at `t` seconds. */
export function sceneFrame(t: number): Frame {
  const at = (id: BeatId, dt = 0) => S[id] + dt;
  const between = (from: number, to: number) => t >= from && t < to;
  const stopped = between(at('stale', 0.4), at('restart', 1.3));
  return {
    p: { sentinel: rise(t, at('start', 1.4), 0.5) },
    room: rise(t, at('start', 0.9), 0.6),
    sentinel: t < at('start', 2.6)
      ? 'starting'
      : between(at('read', 0.3), at('read', 3.6))
        ? 'reading'
        : stopped
          ? 'stopped'
          : between(at('restart', 1.3), at('restart', 2.3))
            ? 'starting'
            : 'running',
    coolify:
      t < at('start', 1.4)
        ? 'off'
        : t < at('push', 1.6)
          ? 'waiting'
          : t < at('stale', 2.2)
            ? 'in-sync'
            : t < at('restart', 3.9)
              ? 'out-of-sync'
              : 'in-sync',
    use: {
      ssh: span(t, at('start', 0.2), at('start', 2.6)) + span(t, at('stale', 2.8), at('restart', 2.2)),
      push: span(t, at('push', 0.2), at('stale', 0.4)) + rise(t, at('restart', 2.6)),
      read: span(t, at('read', 0.3), at('read', 3.6)),
    },
    broken: between(at('stale', 0.4), at('restart', 2.6)),
    checking: between(at('stale', 2.8), at('restart', 2.6)),
    checked: span(t, at('stale', 3.9), at('restart', 0.4)),
    // The part that acts, ringed: one window after the other.
    hot:
      (
        [
          [at('start', 1.4), at('read', 3.6), 'sentinel'],
          [at('push', 1.5), at('push', 3.0), 'coolify'],
          [at('stale', 2.2), at('stale', 2.9), 'coolify'],
          [at('stale', 3.8), at('stale', 5.0), 'apps'],
          [at('stale', 5.3), at('restart', 0), 'coolify'],
          [at('restart', 0.3), at('restart', 2.6), 'sentinel'],
          [at('restart', 3.8), at('restart', 5.2), 'coolify'],
        ] as const
      ).find(([from, to]) => between(from, to))?.[2] ?? null,
    beams: [
      ...beam(t, 'ssh', at('start', 0.3), 1.0),
      ...beam(t, 'read', at('read', 0.5), 0.9),
      ...beam(t, 'read', at('read', 2.0), 0.9),
      ...beam(t, 'push', at('push', 0.4), 1.1),
      ...beam(t, 'push', at('push', 3.4), 1.1),
      // The SSH check: a command out, the container states back.
      ...beam(t, 'ssh', at('stale', 3.0), 1.0),
      ...beam(t, 'ssh', at('stale', 4.3), 1.0, true),
      ...beam(t, 'ssh', at('restart', 0.2), 1.0),
      ...beam(t, 'push', at('restart', 2.7), 1.1),
    ],
  };
}

// The state after the main steps of "How Sentinel works", and the fallback.
export const STEP_STATES = ['push', 'out-of-sync'] as const;
export type StepState = (typeof STEP_STATES)[number];
export const STEP_LABELS: Record<StepState, string> = {
  push: 'Sentinel pushes what it read to Coolify. While the pushes arrive, Coolify shows In sync.',
  'out-of-sync': 'No push arrived for three push intervals. Coolify shows Out of sync and reads the containers over SSH itself.',
};

/** The still for a step diagram: only the wire in use, a beam on it. */
export function stepFrame(state: StepState): Frame {
  const base: Frame = {
    p: { sentinel: 1 },
    room: 1,
    sentinel: 'running',
    coolify: 'in-sync',
    use: { ssh: 0, push: 1, read: 0 },
    broken: false,
    checking: false,
    checked: 0,
    hot: 'coolify',
    beams: [{ wire: 'push', head: 0.75 }],
  };
  switch (state) {
    case 'push':
      return base;
    case 'out-of-sync':
      return { ...base, sentinel: 'stopped', coolify: 'out-of-sync', use: { ssh: 1, push: 0, read: 0 }, broken: true, checking: true, checked: 1, hot: 'coolify', beams: [{ wire: 'ssh', head: 0.7, back: true }] };
  }
}
