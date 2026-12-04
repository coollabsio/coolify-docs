// One preview deployment, in three slow steps. Production runs on the server the
// whole time and never changes. Opening a pull request sends a webhook to
// Coolify; Coolify deploys the pull request as a second container beside
// production with its own domain, and (with a GitHub App) comments on the pull
// request: In progress, then Ready. Merging the pull request sends another
// webhook; Coolify removes the preview container. The comment stays on the pull
// request.
// Everything here is a pure function of time or state.
//
// The sequence follows Coolify v4.7.10:
// - Webhook/Github.php dispatches ProcessGithubPullRequestWebhook for
//   `pull_request` events. Its handle() deploys on `opened`, `synchronize` and
//   `reopened`, and cleans up on `closed` (a merged pull request is closed too).
// - handleOpenAction() creates the ApplicationPreview and its domain from the
//   preview URL template (default `{{pr_id}}.{{domain}}`; the applications
//   migration and ApplicationPreview::generatedPreviewDomain()), then queues the
//   deployment with queue_application_deployment().
// - ApplicationDeploymentJob names the container `<uuid>-pr-<id>`
//   (generateApplicationContainerName() in bootstrap/helpers/docker.php), on the
//   same server as production. With a GitHub App source it dispatches
//   ApplicationPullRequestUpdateJob with IN_PROGRESS at the start and FINISHED
//   ("... is ready") at the end; the job creates one comment, then updates it.
// - On close, CleanupPreviewDeployment cancels the preview's active deployments,
//   removes its containers, and dispatches DeleteResourceJob for its volumes,
//   networks and records. ApplicationPullRequestUpdateJob with CLOSED has a
//   call to delete the comment, but in practice the comment stays (the job
//   drops any error silently), so the drawing keeps it.
import { type Box, ease, type Ends, type Kind, linkDown } from '../geometry';
import { timeline, type Beat } from '../use-timeline';

/** The pull request number in the example, and the domains. */
export const PR = 42;
export const DOMAIN = 'example.com';
export const PREVIEW_DOMAIN = `${PR}.${DOMAIN}`;

export const BEATS = [
  {
    id: 'open',
    title: 'Open PR',
    body: `A developer opens pull request #${PR}. GitHub sends a webhook to Coolify, and Coolify queues a preview deployment for it.`,
    dur: 5,
    still: 4.4,
  },
  {
    id: 'deploy',
    title: 'Deploy preview',
    body: `Coolify deploys the pull request as a second container beside production, on ${PREVIEW_DOMAIN}. With a GitHub App, it also comments on the pull request.`,
    dur: 6,
    still: 5.4,
  },
  {
    id: 'close',
    title: 'Merge PR',
    body: 'Merging or closing the pull request sends another webhook. Coolify removes the preview container. Production keeps running.',
    dur: 6.5,
    still: 6,
  },
] as const satisfies readonly Beat[];

export type BeatId = (typeof BEATS)[number]['id'];
const { start: S } = timeline<BeatId>(BEATS);

// The node sizes. Wide and mini drawings flow left to right: the pull request
// with its comment under it, Coolify, then the server with production and the
// preview under it. Phones put the pull request and Coolify side by side on top,
// the comment under the pull request, and the server under them with production
// and the preview side by side. The comment and the preview take room only while
// they are there (see place()).
const SIZES = {
  wide: {
    W: 620, H: 200, flow: 'row',
    pr: { w: 160, h: 56 }, comment: { w: 160, h: 56 }, colGap: 16, coolify: { w: 156, h: 64 }, gap: 38, lane: 12,
    pad: { x: 12, top: 36, bottom: 16 }, app: { w: 204, h: 64 }, appGap: 16,
  },
  narrow: {
    W: 316, H: 250, flow: 'column',
    pr: { w: 140, h: 50 }, comment: { w: 140, h: 50 }, colGap: 16, coolify: { w: 150, h: 50 }, gap: 34, lane: 10,
    pad: { x: 8, top: 32, bottom: 12 }, app: { w: 146, h: 50 }, appGap: 8,
  },
  mini: {
    W: 420, H: 170, flow: 'row',
    pr: { w: 140, h: 48 }, comment: { w: 140, h: 48 }, colGap: 12, coolify: { w: 32, h: 32 }, gap: 30, lane: 6,
    pad: { x: 10, top: 30, bottom: 12 }, app: { w: 158, h: 48 }, appGap: 12,
  },
} as const;

export function layout(kind: Kind) {
  return { kind, ...SIZES[kind] };
}
export type Layout = ReturnType<typeof layout>;

export type WireId = 'hook' | 'comment' | 'deploy';
/** A beam on a wire: the webhook is blue, Coolify's commands are Cloud colored. */
export type Beam = { wire: WireId; head: number };

/** Everything that changes in the drawing, at one moment. */
export type Frame = {
  /** How present each node is, 0 (hidden) to 1. */
  p: { pr: number; comment: number; preview: number };
  /** How much room the comment and the preview take: room opens before a node fades in, and closes after it fades out. */
  room: { comment: number; preview: number };
  pr: 'open' | 'merged';
  /** The preview deployment as Coolify shows it. */
  coolify: 'idle' | 'queued' | 'in-progress' | 'finished' | 'cleanup';
  comment: 'in-progress' | 'ready';
  preview: 'starting' | 'running' | 'stopping' | 'removed';
  /** How much each wire is in use, 0 to 1. */
  use: Record<WireId, number>;
  hot: 'pr' | 'comment' | 'coolify' | 'preview' | null;
  beams: Beam[];
};

/** How present the Coolify node is: the mini icon tile shows only while Coolify works on the preview. */
export const coolifyShown = (L: Layout, f: Frame) => (L.kind !== 'mini' || f.coolify !== 'idle' ? 1 : Math.max(f.use.hook, f.use.comment, f.use.deploy));

/**
 * Where everything is at this moment. The comment and the preview take room
 * only while they are there, the server box hugs production and the preview,
 * and `view` is the box around everything that shows: the scene centers it, a
 * step diagram crops to it.
 */
export function place(L: Layout, f: Frame) {
  const { app, pad } = L;
  const r = f.room.preview;
  const rc = f.room.comment;
  let pr: Box;
  let comment: Box;
  let coolify: Box;
  let server: Box;
  let prod: Box;
  let preview: Box;
  let wires: Record<WireId, Ends>;

  if (L.flow === 'row') {
    // The server: production, and the preview under it.
    const sx = L.pr.w + L.gap + L.coolify.w + L.gap;
    const sh = pad.top + app.h + r * (L.appGap + app.h) + pad.bottom;
    server = { x: sx, y: 0, w: app.w + 2 * pad.x, h: sh };
    prod = { x: sx + pad.x, y: pad.top, ...app };
    preview = { x: sx + pad.x, y: pad.top + r * (app.h + L.appGap), ...app };
    // The pull request, with the comment under it, centered on the server.
    const cy = sh / 2;
    const colH = L.pr.h + rc * (L.colGap + L.comment.h);
    pr = { x: 0, y: cy - colH / 2, ...L.pr };
    comment = { x: 0, y: pr.y + L.pr.h + rc * L.colGap, ...L.comment };
    coolify = { x: L.pr.w + L.gap, y: cy - L.coolify.h / 2, ...L.coolify };
    // The webhook comes in above the middle of Coolify, the comment goes out under it.
    const lane = rc * L.lane;
    wires = {
      hook: { x1: pr.x + pr.w, y1: pr.y + pr.h / 2, x2: coolify.x, y2: cy - lane },
      comment: { x1: coolify.x, y1: cy + lane, x2: comment.x + comment.w, y2: comment.y + comment.h / 2 },
      // Coolify deploys on the server: the wire ends at the server's edge, beside the preview.
      deploy: { x1: coolify.x + coolify.w, y1: cy, x2: sx, y2: preview.y + app.h / 2 },
    };
  } else {
    // Phones: the pull request and Coolify on top, the comment under the pull request, the server under them.
    pr = { x: 0, y: 0, ...L.pr };
    coolify = { x: L.W - L.coolify.w, y: 0, ...L.coolify };
    comment = { x: 0, y: L.pr.h + rc * L.colGap, ...L.comment };
    const sy = L.pr.h + rc * (L.colGap + L.comment.h) + L.gap;
    server = { x: 0, y: sy, w: L.W, h: pad.top + app.h + pad.bottom };
    // Production and the preview side by side, centered as a pair.
    const pairW = app.w + r * (L.appGap + app.w);
    const px = (L.W - pairW) / 2;
    prod = { x: px, y: sy + pad.top, ...app };
    preview = { x: px + r * (app.w + L.appGap), y: sy + pad.top, ...app };
    const lane = rc * L.lane;
    wires = {
      hook: { x1: pr.x + pr.w, y1: pr.y + pr.h / 2 - lane, x2: coolify.x, y2: coolify.y + coolify.h / 2 - lane },
      comment: { x1: coolify.x, y1: coolify.y + coolify.h / 2 + lane, x2: comment.x + comment.w, y2: comment.y + comment.h / 2 },
      deploy: linkDown(coolify, { x: preview.x, y: sy, w: preview.w, h: 0 }),
    };
  }

  const shown = [server, ...(f.p.pr > 0 ? [pr] : []), ...(f.p.comment > 0 ? [comment] : []), coolify];
  const x1 = Math.min(...shown.map((b) => b.x));
  const y1 = Math.min(...shown.map((b) => b.y));
  const view: Box = {
    x: x1,
    y: y1,
    w: Math.max(...shown.map((b) => b.x + b.w)) - x1,
    h: Math.max(...shown.map((b) => b.y + b.h)) - y1,
  };
  return { pr, comment, coolify, server, prod, preview, wires, view };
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
  return {
    p: {
      pr: rise(t, at('open', 0.2), 0.6),
      comment: rise(t, at('deploy', 1.0), 0.5),
      preview: rise(t, at('deploy', 1.8), 0.5) * (1 - rise(t, at('close', 4.4), 0.5)),
    },
    room: {
      comment: rise(t, at('deploy', 0.4), 0.6),
      preview: rise(t, at('deploy', 1.2), 0.7) * (1 - rise(t, at('close', 4.9), 0.6)),
    },
    pr: t < at('close', 0.4) ? 'open' : 'merged',
    coolify:
      t < at('open', 2.2)
        ? 'idle'
        : t < at('deploy', 0.3)
          ? 'queued'
          : t < at('deploy', 3.8)
            ? 'in-progress'
            : t < at('close', 2.0)
              ? 'finished'
              : t < at('close', 4.6)
                ? 'cleanup'
                : 'idle',
    comment: t < at('deploy', 4.4) ? 'in-progress' : 'ready',
    preview: t < at('deploy', 3.4) ? 'starting' : t < at('close', 3.0) ? 'running' : t < at('close', 3.8) ? 'stopping' : 'removed',
    use: {
      hook: span(t, at('open', 0.9), at('open', 2.8)) + span(t, at('close', 0.7), at('close', 2.6)),
      comment: span(t, at('deploy', 0.5), at('deploy', 1.6)) + span(t, at('deploy', 3.7), at('deploy', 4.8)),
      deploy: span(t, at('deploy', 0.4), at('deploy', 3.8)) + span(t, at('close', 2.1), at('close', 4.2)),
    },
    hot:
      t < at('open', 2.2)
        ? t >= at('open', 0.2)
          ? 'pr'
          : null
        : t < at('deploy', 1.8)
          ? 'coolify'
          : t < at('deploy', 4.4)
            ? 'preview'
            : t < at('close', 0)
              ? 'comment'
              : t < at('close', 2.0)
                ? 'pr'
                : t < at('close', 4.4)
                  ? 'coolify'
                  : null,
    beams: [
      ...beam(t, 'hook', at('open', 1.0), 1.2),
      ...beam(t, 'deploy', at('deploy', 0.5), 1.2),
      ...beam(t, 'comment', at('deploy', 0.6), 0.8),
      ...beam(t, 'comment', at('deploy', 3.8), 0.8),
      ...beam(t, 'hook', at('close', 0.8), 1.2),
      ...beam(t, 'deploy', at('close', 2.2), 1.0),
    ],
  };
}

// The state after the main steps of "How a preview deployment works".
export const STEP_STATES = ['webhook', 'ready', 'closed'] as const;
export type StepState = (typeof STEP_STATES)[number];
export const STEP_LABELS: Record<StepState, string> = {
  webhook: `The webhook for pull request #${PR} reaches Coolify, which queues a preview deployment. Production keeps running.`,
  ready: `The preview runs as a second container beside production, on ${PREVIEW_DOMAIN}. With a GitHub App, the comment on the pull request shows Ready.`,
  closed: 'After the merge, Coolify removes the preview container. Production keeps running.',
};

/** The still for a step diagram: only the nodes that matter, a beam on the wire in use. */
export function stepFrame(state: StepState): Frame {
  const base: Frame = {
    p: { pr: 1, comment: 0, preview: 0 },
    room: { comment: 0, preview: 0 },
    pr: 'open',
    coolify: 'queued',
    comment: 'in-progress',
    preview: 'running',
    use: { hook: 1, comment: 0, deploy: 0 },
    hot: 'coolify',
    beams: [{ wire: 'hook', head: 0.75 }],
  };
  const both = { p: { pr: 1, comment: 1, preview: 1 }, room: { comment: 1, preview: 1 } };
  switch (state) {
    case 'webhook':
      return base;
    case 'ready':
      return { ...base, ...both, coolify: 'finished', comment: 'ready', use: { hook: 0, comment: 1, deploy: 1 }, hot: 'preview', beams: [{ wire: 'deploy', head: 0.75 }] };
    case 'closed':
      return { ...base, ...both, pr: 'merged', coolify: 'cleanup', comment: 'ready', preview: 'removed', use: { hook: 0, comment: 0, deploy: 1 }, hot: 'coolify', beams: [{ wire: 'deploy', head: 0.75 }] };
  }
}
