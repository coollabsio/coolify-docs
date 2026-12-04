// Persistent storage across a redeploy. Each container card shows two paths of
// its filesystem: /app/uploads, where a volume is mounted, and /app/cache, which
// is the container's own. Files are small tiles: an upload travels along the
// mount wire into the volume (blue), a cache file stays in the container's row
// (muted). On a redeploy a new container mounts the same volume, then Coolify
// removes the old container and its own files go with it. The volume never moves:
// the containers come and go beside it.
// Everything here is a pure function of time or state.
//
// The behavior follows Coolify v4.7.10:
// - A Volume Mount gets the name `<resource uuid>-<name>`
//   (submitPersistentVolume() in app/Livewire/Project/Service/Storage.php).
// - Each deployment writes the same named volume, or the Source Path of a bind
//   mount, into the compose file at the same destination path
//   (generate_local_persistent_volumes() in app/Jobs/ApplicationDeploymentJob.php),
//   so the new container mounts the same storage.
// - The old container is removed with `docker stop` and `docker rm -f`, without
//   `-v` (graceful_shutdown_container() and dockerRemoveCommandWithTimeout() in
//   bootstrap/helpers/docker.php), so named volumes stay.
// - Deleting the resource with "Permanently delete all volumes associated with
//   this resource." (on by default, app/Livewire/Project/Shared/Danger.php) runs
//   `docker volume rm -f` for each volume (Application::deleteVolumes() in
//   app/Models/Application.php).
import { type Box, ease, type Ends, type Kind } from '../geometry';
import { timeline, type Beat } from '../use-timeline';

export const BEATS = [
  {
    id: 'write',
    title: 'Write files',
    body: 'The app writes uploads to /app/uploads, where a volume is mounted, so they go to the volume on the server. Cache files in /app/cache stay in the container.',
    dur: 5,
    still: 4.6,
  },
  {
    id: 'redeploy',
    title: 'Redeploy',
    body: 'On a redeploy, Coolify starts a new container and mounts the same volume at /app/uploads. The new container sees every upload. Its /app/cache is empty.',
    dur: 4.5,
    still: 4,
  },
  {
    id: 'remove',
    title: 'Remove old',
    body: 'Coolify removes the old container. Its own files, like the cache, are deleted with it. The volume and the uploads stay on the server.',
    dur: 5,
    still: 2.2,
  },
  {
    id: 'keep',
    title: 'Keep writing',
    body: 'The new container writes new uploads to the same volume. They stay through the next redeploy too.',
    dur: 4,
    still: 3.6,
  },
] as const satisfies readonly Beat[];

export type BeatId = (typeof BEATS)[number]['id'];
const { start: S } = timeline<BeatId>(BEATS);

// The containers stack in a column at the left of the server, the volume sits at
// the right, centered on the column. A container that is not there takes no room:
// the column, and the server box around it, grow and shrink with the containers.
// A container card has a title line and two rows, one per path (`head`, `row`).
const SIZES = {
  wide: { W: 620, H: 272, pad: { x: 16, top: 38, bottom: 16 }, cw: 260, ch: 98, head: 36, row: 28, gap: 18, toVol: 84, vw: 180, vh: 64 },
  narrow: { W: 316, H: 236, pad: { x: 6, top: 32, bottom: 10 }, cw: 186, ch: 86, head: 30, row: 26, gap: 14, toVol: 22, vw: 96, vh: 56 },
  mini: { W: 420, H: 200, pad: { x: 10, top: 32, bottom: 12 }, cw: 212, ch: 88, head: 30, row: 27, gap: 14, toVol: 30, vw: 120, vh: 52 },
} as const;

export function layout(kind: Kind) {
  return { kind, ...SIZES[kind] };
}
export type Layout = ReturnType<typeof layout>;

export type WireId = 'old' | 'next';
/** A beam on a mount wire: a write runs from the container to the volume, a read (`back`) the other way. */
export type Beam = { wire: WireId; head: number; back?: boolean };

/** Everything that changes in the drawing, at one moment. */
export type Frame = {
  /** How present each container is, 0 (hidden) to 1. */
  p: { old: number; next: number };
  /** How much room each container takes: room opens before a container fades in, and closes after it fades out. */
  room: { old: number; next: number };
  old: 'running' | 'stopping' | 'removed';
  next: 'starting' | 'running';
  /** The files, one presence (0 to 1) per tile: the uploads in the volume, the cache in each container. */
  uploads: number[];
  oldCache: number[];
  nextCache: number[];
  /** How much each mount wire is in use, 0 to 1. */
  use: Record<WireId, number>;
  hot: 'old' | 'next' | 'volume' | null;
  beams: Beam[];
};

/** The middle of a container's row: 0 is /app/uploads, 1 is /app/cache. */
export const rowY = (L: Layout, c: Box, i: 0 | 1) => c.y + L.head + L.row * i + L.row / 2;

/**
 * Where everything is at this moment. A hidden container takes no room, so the
 * column of containers, the volume beside it and the server box move with the
 * containers, and `view` is the server box: the scene centers it, a step diagram
 * crops to it.
 */
export function place(L: Layout, f: Frame) {
  const po = f.room.old;
  const pn = f.room.next;
  const x0 = L.pad.x;
  const y0 = L.pad.top;
  const colH = po * L.ch + po * pn * L.gap + pn * L.ch;
  const old: Box = { x: x0, y: y0, w: L.cw, h: L.ch };
  const next: Box = { x: x0, y: y0 + po * (L.ch + L.gap), w: L.cw, h: L.ch };
  const volume: Box = { x: x0 + L.cw + L.toVol, y: y0 + colH / 2 - L.vh / 2, w: L.vw, h: L.vh };
  const server: Box = { x: 0, y: 0, w: 2 * L.pad.x + L.cw + L.toVol + L.vw, h: L.pad.top + colH + L.pad.bottom };

  // A mount wire runs from the end of a container's /app/uploads row to the
  // volume. With two containers the wires end apart, so they do not meet in one point.
  const spread = Math.min(po, pn) * L.vh * 0.18;
  const mount = (c: Box, dy: number): Ends => ({ x1: c.x + c.w, y1: rowY(L, c, 0), x2: volume.x, y2: volume.y + L.vh / 2 + dy });
  const wires: Record<WireId, Ends> = { old: mount(old, -spread), next: mount(next, spread) };
  return { server, old, next, volume, wires, view: server };
}

function beam(t: number, wire: WireId, from: number, dur: number, back = false): Beam[] {
  const head = (t - from) / dur;
  return head > 0 && head < 1.45 ? [{ wire, head, back }] : [];
}

const rise = (t: number, from: number, d = 0.5) => ease((t - from) / d);

/** The animation at `t` seconds. */
export function sceneFrame(t: number): Frame {
  const at = (id: BeatId, dt = 0) => S[id] + dt;
  // The old container's own files go when Docker removes it; a moment later the card leaves.
  const deleted = rise(t, at('remove', 1.4), 0.6);
  return {
    p: { old: 1 - rise(t, at('remove', 3.2), 0.5), next: rise(t, at('redeploy', 0.8), 0.5) },
    room: { old: 1 - rise(t, at('remove', 3.7), 0.7), next: rise(t, at('redeploy', 0.1), 0.7) },
    old: t < at('remove', 0.4) ? 'running' : t < at('remove', 1.4) ? 'stopping' : 'removed',
    next: t < at('redeploy', 2.0) ? 'starting' : 'running',
    uploads: [rise(t, at('write', 1.4), 0.3), rise(t, at('write', 3.0), 0.3), rise(t, at('keep', 1.4), 0.3)],
    oldCache: [rise(t, at('write', 2.0), 0.3) * (1 - deleted), rise(t, at('write', 3.6), 0.3) * (1 - deleted)],
    nextCache: [rise(t, at('keep', 2.6), 0.3)],
    use: {
      old: rise(t, at('write', 0.2)) * (1 - rise(t, at('remove', 0.4), 0.4)),
      next: rise(t, at('redeploy', 1.3)),
    },
    hot:
      t < at('redeploy', 0)
        ? 'old'
        : t < at('remove', 0)
          ? 'next'
          : t < at('keep', 0)
            ? t < at('remove', 3.4)
              ? 'old'
              : 'volume'
            : 'next',
    beams: [
      ...beam(t, 'old', at('write', 0.5), 0.9),
      ...beam(t, 'old', at('write', 2.1), 0.9),
      ...beam(t, 'next', at('redeploy', 2.2), 0.9, true),
      ...beam(t, 'next', at('keep', 0.5), 0.9),
    ],
  };
}

// The state after the main steps of "How persistent storage works".
export const STEP_STATES = ['write', 'redeploy', 'replaced'] as const;
export type StepState = (typeof STEP_STATES)[number];
export const STEP_LABELS: Record<StepState, string> = {
  write: 'Uploads go through the mount into the volume on the server. Cache files stay in the container.',
  redeploy: 'The new container mounts the same volume at /app/uploads and sees every upload. Its /app/cache is empty.',
  replaced: 'Coolify removed the old container, and its cache files with it. The volume keeps the uploads.',
};

/** The still for a step diagram: only the nodes that matter, a beam on the wire in use. */
export function stepFrame(state: StepState): Frame {
  const base: Frame = {
    p: { old: 1, next: 0 },
    room: { old: 1, next: 0 },
    old: 'running',
    next: 'running',
    uploads: [1, 1, 0],
    oldCache: [1, 1],
    nextCache: [0],
    use: { old: 1, next: 0 },
    hot: 'old',
    beams: [{ wire: 'old', head: 0.75 }],
  };
  switch (state) {
    case 'write':
      return base;
    case 'redeploy':
      return { ...base, p: { old: 1, next: 1 }, room: { old: 1, next: 1 }, use: { old: 1, next: 1 }, hot: 'next', beams: [{ wire: 'next', head: 0.75, back: true }] };
    case 'replaced':
      return { ...base, p: { old: 1, next: 1 }, room: { old: 1, next: 1 }, old: 'removed', oldCache: [0, 0], use: { old: 0, next: 1 }, hot: 'volume', beams: [] };
  }
}
