import { Box2 } from 'reicon-react/icons/Box2';
import { BranchUp } from 'reicon-react/icons/BranchUp';
import { Layers } from 'reicon-react/icons/Layers';
import { Package } from 'reicon-react/icons/Package';
import { Server } from 'reicon-react/icons/Server';
import { Setting2 } from 'reicon-react/icons/Setting2';
import type { Ends } from '../geometry';
import { Appear, Beam, BLUE, BLUE_LIGHT, BORDER, CLOUD, CLOUD_LIGHT, DiagramSvg, ERROR, Group, IconNode, MUTED, Node, Ports, sizesOf, Status, Wire } from '../kit';
import { coolifyShown, type Frame, type Layout, place, type WireId } from './scene';

/**
 * One frame of the deployment scene, drawn on one layout. The scene keeps its
 * size and centers what shows; `fit` crops a still step diagram to it instead.
 */
export function DeploymentSvg({ L, f, fit = false, className }: { L: Layout; f: Frame; fit?: boolean; className?: string }) {
  const z = sizesOf(L.kind);
  const { server, repo, coolify, helper, image, old, next, wires, view } = place(L, f);
  const shift = { x: (L.W - view.w) / 2 - view.x, y: (L.H - view.h) / 2 - view.y };
  const ring = (node: Frame['hot']) => (f.hot === node ? { stroke: CLOUD, strokeWidth: 1.5 } : {});
  const wide = L.kind === 'wide';
  const helperFailed = f.helper === 'failed';

  // A wire shows only while both of its nodes do.
  const shown: Record<WireId, number> = {
    clone: Math.min(f.p.repo, f.p.helper),
    control: f.p.helper,
    build: f.imageOut >= 1 ? Math.min(f.p.helper, f.p.image) : 0,
    run: Math.min(f.p.image, f.p.next),
  };
  const color = (w: WireId) => (w === 'clone' ? BLUE : CLOUD);
  const link = (w: WireId, e: Ends) => (
    <Appear key={w} p={shown[w]} dy={0}>
      <Wire e={e} color={color(w)} use={f.use[w]} />
    </Appear>
  );
  const ports = (w: WireId, e: Ends) => (
    <Appear key={w} p={shown[w]} dy={0}>
      <Ports e={e} z={z} from={f.use[w] > 0.5 ? color(w) : MUTED} to={f.use[w] > 0.5 ? color(w) : MUTED} />
    </Appear>
  );

  const helperSub =
    f.helper === 'config' ? (
      'Writing config'
    ) : f.helper === 'compose' ? (
      <tspan className="font-mono">compose up</tspan>
    ) : (
      <Status state={f.helper} z={z} />
    );

  return (
    <DiagramSvg width={L.W} height={L.H} view={fit ? view : undefined} shift={fit ? undefined : shift} kind={L.kind} className={className}>
      {(ids) => (
        <>
          <Group b={server} z={z} icon={Server} label="Server" />

          {(Object.keys(wires) as WireId[]).map((w) => link(w, wires[w]))}

          {/* Coolify's commands are Cloud colored beams, the source code blue. */}
          {f.beams.map((b, i) =>
            shown[b.wire] > 0 ? <Beam key={i} e={wires[b.wire]} head={b.head} color={b.wire === 'clone' ? BLUE_LIGHT : CLOUD_LIGHT} z={z} ids={ids} /> : null,
          )}

          {/* The repository shows only while the helper clones from it. */}
          <Appear p={f.p.repo}>
            {wide ? <Node b={repo} z={z} ids={ids} icon={BranchUp} title="Repository" sub="main a1b2c3d" mono /> : <IconNode b={repo} ids={ids} icon={BranchUp} />}
          </Appear>
          {wide ? (
            <Node b={coolify} z={z} ids={ids} icon={Layers} title="Coolify" sub={<Status state={f.deploy} z={z} />} {...ring('coolify')} />
          ) : (
            // Without its status line, the Coolify tile shows only while it works or talks to the helper.
            <Appear p={coolifyShown(L, f)}>
              <IconNode b={coolify} ids={ids} icon={Layers} stroke={f.hot === 'coolify' ? CLOUD : BORDER} />
            </Appear>
          )}

          <Appear p={f.p.old}>
            <g opacity={f.old === 'removed' ? 0.6 : 1}>
              <Node b={old} z={z} ids={ids} icon={Box2} title="Old container" sub={<Status state={f.old} z={z} />} dashed={f.old === 'removed'} {...ring('old')} />
            </g>
          </Appear>

          <Appear p={f.p.next}>
            <Node
              b={next}
              z={z}
              ids={ids}
              icon={Box2}
              title="New container"
              sub={
                f.next === 'configuring' ? (
                  f.adding ? (
                    <tspan fill={CLOUD}>{f.adding}</tspan>
                  ) : (
                    'Not started'
                  )
                ) : (
                  <Status state={f.next} z={z} />
                )
              }
              dashed={f.next === 'configuring' && !f.adding}
              {...ring('next')}
            />
          </Appear>

          {/* The image comes out of the helper while it is built. Drawn before the helper, so it slides out from under it. */}
          <Appear p={f.p.image} dy={0}>
            <Node b={image} z={z} ids={ids} icon={Package} title="Image" sub={<Status state={f.image} z={z} />} />
          </Appear>

          <Appear p={f.p.helper}>
            <Node
              b={helper}
              z={z}
              ids={ids}
              icon={Setting2}
              title="Helper container"
              sub={helperSub}
              stroke={helperFailed ? ERROR : BORDER}
              strokeWidth={helperFailed ? 1.5 : 1}
              {...ring('helper')}
            />
          </Appear>

          {(Object.keys(wires) as WireId[]).map((w) => ports(w, wires[w]))}
        </>
      )}
    </DiagramSvg>
  );
}
