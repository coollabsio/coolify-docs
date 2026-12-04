import { Box2 } from 'reicon-react/icons/Box2';
import { BranchUp } from 'reicon-react/icons/BranchUp';
import { ChatDots } from 'reicon-react/icons/ChatDots';
import { Layers } from 'reicon-react/icons/Layers';
import { Server } from 'reicon-react/icons/Server';
import type { Sizes } from '../kit';
import { Appear, Beam, BLUE, BLUE_LIGHT, BORDER, CLOUD, CLOUD_LIGHT, DiagramSvg, Group, IconNode, MUTED, Node, Ports, sizesOf, Status, Wire, WARNING } from '../kit';
import { coolifyShown, DOMAIN, type Frame, type Layout, place, PR, PREVIEW_DOMAIN, type WireId } from './scene';

/** A dot and a word, like `Status`, for states that are not Coolify statuses. */
const Dot = ({ z, color, text }: { z: Sizes; color: string; text: string }) => (
  <>
    <tspan fill={color} fontSize={z.sub * 1.05}>
      ●
    </tspan>
    <tspan dx={z.sub * 0.35}>{text}</tspan>
  </>
);

/**
 * One frame of the preview deployment scene, drawn on one layout. The scene
 * keeps its size and centers what shows; `fit` crops a still step diagram to it.
 */
export function PreviewSvg({ L, f, fit = false, className }: { L: Layout; f: Frame; fit?: boolean; className?: string }) {
  const z = sizesOf(L.kind);
  const { pr, comment, coolify, server, prod, preview, wires, view } = place(L, f);
  const shift = { x: (L.W - view.w) / 2 - view.x, y: (L.H - view.h) / 2 - view.y };
  const ring = (n: Frame['hot']) => (f.hot === n ? { stroke: CLOUD, strokeWidth: 1.5 } : {});
  const cool = coolifyShown(L, f);

  // A wire shows only while both of its ends do.
  const shown: Record<WireId, number> = {
    hook: Math.min(f.p.pr, cool),
    comment: Math.min(cool, Math.max(f.use.comment, f.p.comment)),
    deploy: Math.min(cool, Math.max(f.use.deploy, f.room.preview)),
  };
  const color = (w: WireId) => (w === 'hook' ? BLUE : CLOUD);
  const wireIds: WireId[] = ['hook', 'comment', 'deploy'];

  const prSub = f.pr === 'open' ? <Dot z={z} color="var(--cd-success)" text={`#${PR} Open`} /> : <Dot z={z} color={CLOUD} text={`#${PR} Merged`} />;
  const coolifySub =
    f.coolify === 'idle' ? 'No preview' : f.coolify === 'cleanup' ? <Dot z={z} color={WARNING} text="Removing" /> : <Status state={f.coolify} z={z} />;
  const commentSub = <Status state={f.comment} z={z} />;
  const previewSub =
    f.preview === 'running' ? <tspan className="font-mono">{PREVIEW_DOMAIN}</tspan> : <Status state={f.preview} z={z} />;

  return (
    <DiagramSvg width={L.W} height={L.H} view={fit ? view : undefined} shift={fit ? undefined : shift} kind={L.kind} className={className}>
      {(ids) => (
        <>
          <Group b={server} z={z} icon={Server} label="Server" />

          {wireIds.map((w) => (
            <Appear key={w} p={shown[w]} dy={0}>
              <Wire e={wires[w]} color={color(w)} use={f.use[w]} />
            </Appear>
          ))}
          {/* The webhook is a blue beam, Coolify's commands are Cloud colored. */}
          {f.beams.map((b, i) =>
            shown[b.wire] > 0 ? <Beam key={i} e={wires[b.wire]} head={b.head} color={b.wire === 'hook' ? BLUE_LIGHT : CLOUD_LIGHT} z={z} ids={ids} /> : null,
          )}

          <Appear p={f.p.pr}>
            <Node b={pr} z={z} ids={ids} icon={BranchUp} title="Pull request" sub={prSub} {...ring('pr')} />
          </Appear>
          {/* With a GitHub App, Coolify comments on the pull request and updates the comment. */}
          <Appear p={f.p.comment}>
            <Node b={comment} z={z} ids={ids} icon={ChatDots} title="PR comment" sub={commentSub} {...ring('comment')} />
          </Appear>

          {L.kind === 'mini' ? (
            <Appear p={cool}>
              <IconNode b={coolify} ids={ids} icon={Layers} stroke={f.hot === 'coolify' ? CLOUD : BORDER} />
            </Appear>
          ) : (
            <Node b={coolify} z={z} ids={ids} icon={Layers} title="Coolify" sub={coolifySub} {...ring('coolify')} />
          )}

          <Node b={prod} z={z} ids={ids} icon={Box2} title="Production" sub={DOMAIN} mono />

          <Appear p={f.p.preview}>
            <Node
              b={preview}
              z={z}
              ids={ids}
              icon={Box2}
              title={L.kind === 'narrow' ? `PR #${PR}` : `Preview #${PR}`}
              sub={previewSub}
              dashed={f.preview === 'removed'}
              {...ring('preview')}
            />
          </Appear>

          {wireIds.map((w) => (
            <Appear key={w} p={shown[w]} dy={0}>
              <Ports e={wires[w]} z={z} from={f.use[w] > 0.5 ? color(w) : MUTED} to={f.use[w] > 0.5 ? color(w) : MUTED} />
            </Appear>
          ))}
        </>
      )}
    </DiagramSvg>
  );
}
