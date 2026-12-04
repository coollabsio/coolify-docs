// One scheduled database backup, as a small node graph that changes with each
// step. The local backups and the S3 storage show their files as small tiles: the
// dump adds a tile, the upload copies it to S3, and retention removes the oldest
// tile. The upload helper container shows only while it uploads.
// Everything here is a pure function of time or state.
//
// The sequence follows DatabaseBackupJob in Coolify v4.7.10: the dump runs as
// `docker exec <database container> pg_dump ... > /data/coolify/backups/...` on
// the server; with S3 enabled, a `backup-of-...` helper container on the server
// uploads the file with `mc cp`; then removeOldBackups() applies the retention
// settings to the local files and to each S3 storage separately.
import { type Box, ease, type Ends, type Kind, link, linkDown } from '../geometry';
import { timeline, type Beat } from '../use-timeline';

/** The retention in the example: Backups to keep is 6. */
export const KEEP = 6;

export const BEATS = [
  {
    id: 'due',
    title: 'Schedule',
    body: 'Every minute, Coolify checks which backups are due. A due backup runs on the server of the database, and only while the database is running.',
    dur: 3,
    still: 1.6,
  },
  {
    id: 'dump',
    title: 'Dump the database',
    body: "Coolify runs the engine's dump tool, for example pg_dump, in the database container. A new backup file goes to /data/coolify/backups on the server.",
    dur: 3.5,
    still: 2.6,
  },
  {
    id: 'upload',
    title: 'Upload to S3',
    body: 'With S3 enabled, Coolify starts a helper container on the server. It uploads the new file to every selected S3 storage, then Coolify removes it.',
    dur: 4.2,
    still: 2.6,
  },
  {
    id: 'retention',
    title: 'Retention',
    body: `Coolify removes the oldest backups by the retention settings, separately for the local files and each S3 storage. Here it keeps ${KEEP}.`,
    dur: 3.5,
    still: 2.6,
  },
] as const satisfies readonly Beat[];

export type BeatId = (typeof BEATS)[number]['id'];
const { start: S } = timeline<BeatId>(BEATS);

// Node positions. The server holds the database and the local backups, and under
// the local backups the upload helper, which shows only while it uploads. The
// server box grows for it (`oneRow` is the height without it). On phones S3 sits
// under the server and moves up with it.
const SIZES = {
  wide: {
    W: 620, H: 216, oneRow: 120, s3Below: false,
    coolify: { x: 0, y: 52, w: 40, h: 40 },
    server: { x: 66, y: 0, w: 376, h: 216 },
    db: { x: 78, y: 40, w: 134, h: 64 },
    local: { x: 240, y: 40, w: 190, h: 64 },
    helper: { x: 240, y: 140, w: 190, h: 64 },
    s3: { x: 460, y: 40, w: 160, h: 64 },
  },
  narrow: {
    W: 316, H: 300, oneRow: 214, s3Below: true,
    coolify: { x: 44, y: 0, w: 28, h: 28 },
    server: { x: 0, y: 44, w: 316, h: 182 },
    db: { x: 8, y: 80, w: 106, h: 50 },
    local: { x: 128, y: 80, w: 180, h: 50 },
    helper: { x: 128, y: 166, w: 180, h: 50 },
    s3: { x: 128, y: 250, w: 180, h: 50 },
  },
  mini: {
    W: 420, H: 186, oneRow: 92, s3Below: false,
    coolify: { x: 0, y: 30, w: 32, h: 32 },
    server: { x: 50, y: 0, w: 320, h: 186 },
    db: { x: 60, y: 22, w: 114, h: 48 },
    local: { x: 196, y: 22, w: 164, h: 48 },
    helper: { x: 196, y: 116, w: 164, h: 48 },
    s3: { x: 388, y: 30, w: 32, h: 32 },
  },
} as const;

export function layout(kind: Kind) {
  const z = SIZES[kind];
  const b = (x: Box): Box => x;
  return {
    kind,
    W: z.W,
    H: z.H,
    oneRow: z.oneRow,
    s3Below: z.s3Below,
    coolify: b(z.coolify),
    server: b(z.server),
    db: b(z.db),
    local: b(z.local),
    helper: b(z.helper),
    s3: b(z.s3),
  };
}
export type Layout = ReturnType<typeof layout>;

export type WireId = 'trigger' | 'dump' | 'copy' | 'upload';
/** A beam on a wire: Coolify's command is Cloud colored, the backup data blue. */
export type Beam = { wire: WireId; head: number };

/** A row of backup files: the newest tile fades in, the oldest fades out, and the rest slide left by `slide`. */
export type Stack = { newest: number; oldest: number; slide: number };

/** Everything that changes in the drawing, at one moment. */
export type Frame = {
  /** How present each node is, 0 (hidden) to 1. */
  p: { coolify: number; helper: number };
  local: Stack;
  s3: Stack;
  helper: 'uploading' | 'failed';
  /** How much each wire is in use, 0 to 1. */
  use: Record<WireId, number>;
  /** The nodes that work on the backup now. */
  hot: ('db' | 'local' | 'helper' | 's3')[];
  beams: Beam[];
};

/** How much the server box is shrunk now: by the helper row while the helper is hidden. */
const shrink = (L: Layout, f: Frame) => (L.H - L.oneRow) * (1 - f.p.helper);

/**
 * The boxes that move with the helper row: the server box, S3 on phones, and the
 * database, which moves to the middle of the two rows so no cell under it is empty.
 */
export function boxes(L: Layout, f: Frame) {
  const d = shrink(L, f);
  return {
    server: { ...L.server, h: L.server.h - d },
    db: { ...L.db, y: L.db.y + ((L.helper.y - L.local.y) / 2) * f.p.helper },
    s3: L.s3Below ? { ...L.s3, y: L.s3.y - d } : L.s3,
    height: L.H - d,
  };
}

/** The wires at this moment (S3 can move). */
export function wiresOf(L: Layout, f: Frame): Record<WireId, Ends> {
  const { s3, db } = boxes(L, f);
  return {
    trigger: L.kind === 'narrow' ? linkDown(L.coolify, db) : link(L.coolify, db),
    dump: link(db, L.local),
    copy: linkDown(L.local, L.helper),
    upload: L.s3Below ? linkDown(L.helper, s3) : link(L.helper, s3),
  };
}

function beam(t: number, wire: WireId, from: number, dur: number): Beam[] {
  const head = (t - from) / dur;
  return head > 0 && head < 1.45 ? [{ wire, head }] : [];
}

const rise = (t: number, from: number, d = 0.5) => ease((t - from) / d);
const span = (t: number, from: number, to: number) => rise(t, from) * (1 - rise(t, to));

/** The animation at `t` seconds. */
export function sceneFrame(t: number): Frame {
  const at = (id: BeatId, dt = 0) => S[id] + dt;
  const oldest = 1 - rise(t, at('retention', 0.6), 0.6);
  const slide = rise(t, at('retention', 1.2), 0.6);
  return {
    p: { coolify: span(t, at('due', 0.1), at('dump', 0.6)), helper: span(t, at('upload', 0.2), at('upload', 3.4)) },
    local: { newest: rise(t, at('dump', 1.7), 0.4), oldest, slide },
    s3: { newest: rise(t, at('upload', 2.4), 0.4), oldest, slide },
    helper: 'uploading',
    use: {
      trigger: span(t, at('due', 0.3), at('dump', 0.4)),
      dump: span(t, at('dump', 0.1), at('upload', 0.2)),
      copy: span(t, at('upload', 0.6), at('upload', 3.2)),
      upload: span(t, at('upload', 1.2), at('upload', 3.2)),
    },
    hot:
      t < at('due', 1.0)
        ? []
        : t < at('dump', 1.7)
          ? ['db']
          : t < at('upload', 0)
            ? ['local']
            : t < at('upload', 3.2)
              ? ['helper']
              : t >= at('retention', 0.2) && t < at('retention', 2.2)
                ? ['local', 's3']
                : [],
    beams: [
      ...beam(t, 'trigger', at('due', 0.3), 0.9),
      ...beam(t, 'dump', at('dump', 0.3), 1.4),
      ...beam(t, 'copy', at('upload', 0.7), 0.6),
      ...beam(t, 'upload', at('upload', 1.3), 1.1),
    ],
  };
}

// The state after the main steps of "How a backup runs", and the failed upload.
export const STEP_STATES = ['local', 'upload', 'upload-failed'] as const;
export type StepState = (typeof STEP_STATES)[number];
export const STEP_LABELS: Record<StepState, string> = {
  local: 'The dump adds a new backup file under /data/coolify/backups on the server of the database.',
  upload: 'With S3 enabled, a helper container on the server uploads the new file to every selected S3 storage.',
  'upload-failed': 'The upload fails. Coolify keeps the local file, even with Delete after S3 upload, and the execution shows S3 warning.',
};

/** The still for a step diagram: only the nodes that matter, a beam on the wire in use. */
export function stepFrame(state: StepState): Frame {
  const on = (wire: WireId): Beam => ({ wire, head: 0.75 });
  const none: Record<WireId, number> = { trigger: 0, dump: 0, copy: 0, upload: 0 };
  const stack = (newest: number): Stack => ({ newest, oldest: 1, slide: 0 });
  switch (state) {
    case 'local':
      return { p: { coolify: 0, helper: 0 }, local: stack(1), s3: stack(0), helper: 'uploading', use: { ...none, dump: 1 }, hot: ['local'], beams: [on('dump')] };
    case 'upload':
      return { p: { coolify: 0, helper: 1 }, local: stack(1), s3: stack(1), helper: 'uploading', use: { ...none, copy: 1, upload: 1 }, hot: ['helper'], beams: [on('upload')] };
    case 'upload-failed':
      return { p: { coolify: 0, helper: 1 }, local: stack(1), s3: stack(0), helper: 'failed', use: { ...none, copy: 1 }, hot: ['local'], beams: [] };
  }
}
