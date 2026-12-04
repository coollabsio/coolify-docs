import { Box2 } from 'reicon-react/icons/Box2';
import { Profile2user2 } from 'reicon-react/icons/Profile2user2';
import { ShieldNetwork } from 'reicon-react/icons/ShieldNetwork';
import { Beam, BLUE, BLUE_LIGHT, BORDER, Break, CLOUD, CLOUD_LIGHT, DiagramSvg, ERROR, IconNode, MUTED, Node, Port, sizesOf, Status, Wire } from '../kit';
import type { Frame, Layout } from './scene';

/** One frame of the rolling update scene, drawn on one layout. */
export function RollingUpdateSvg({ L, f, className }: { L: Layout; f: Frame; className?: string }) {
  const z = sizesOf(L.kind);
  const { users, proxy, cur, next, wires } = L;
  const toCur = f.outage || f.cur === 'removed' ? 0 : 1 - Math.max(0, (f.share - 0.5) * 2);
  const toNew = f.outage ? 0 : Math.min(1, f.share * 2);
  const live = f.next === 'healthy' && f.share > 0;
  const down = f.outage ? ERROR : MUTED;

  return (
    <DiagramSvg width={L.W} height={L.H} kind={L.kind} className={className}>
      {(ids) => (
        <>
          {/* Wires: faint lines, a little brighter on the routes the proxy uses. */}
          <Wire e={wires.users} use={f.outage ? 0 : 1} broken={f.outage} />
          <Wire e={wires.cur} color={BLUE} use={toCur} broken={f.outage} />
          <Wire e={wires.new} color={CLOUD} use={toNew} broken={f.outage} />

          {/* Requests: beams of light flowing through the proxy to a container. */}
          {f.outage
            ? null
            : f.beams.map((b, i) => <Beam key={i} e={wires[b.wire]} head={b.head} color={b.to === 'new' ? CLOUD_LIGHT : BLUE_LIGHT} z={z} ids={ids} />)}

          {/* Users: an icon tile on phones and in step diagrams. */}
          {L.kind === 'wide' ? <Node b={users} z={z} ids={ids} icon={Profile2user2} title="Users" /> : <IconNode b={users} ids={ids} icon={Profile2user2} />}

          <Node b={proxy} z={z} ids={ids} icon={ShieldNetwork} title="Proxy" sub="Traefik" stroke={f.outage ? ERROR : BORDER} />

          {[
            { b: cur, state: f.cur, title: 'Current container', fade: 1 - f.curOut * 0.5, hot: false },
            { b: next, state: f.next, title: 'New container', fade: f.next === 'building' ? 1 : 0.3 + 0.7 * f.nextIn, hot: live },
          ].map(({ b, state, title, fade, hot }) => (
            <g key={title} opacity={fade}>
              <Node
                b={b}
                z={z}
                ids={ids}
                icon={Box2}
                title={title}
                sub={<Status state={state} z={z} />}
                dashed={state === 'removed' || state === 'stopped' || state === 'building'}
                stroke={hot ? CLOUD : state === 'unhealthy' ? ERROR : BORDER}
                strokeWidth={hot || state === 'unhealthy' ? 1.5 : 1}
              />
            </g>
          ))}

          {/* Ports, over the wires' ends. */}
          <Port x={wires.users.x1} y={wires.users.y1} z={z} color={down} />
          <Port x={wires.users.x2} y={wires.users.y2} z={z} color={down} />
          <Port x={wires.cur.x1} y={wires.cur.y1} z={z} color={f.outage ? ERROR : toNew > 0 ? CLOUD : toCur > 0 ? BLUE : MUTED} />
          <Port x={wires.cur.x2} y={wires.cur.y2} z={z} color={toCur > 0 ? BLUE : MUTED} />
          <Port x={wires.new.x2} y={wires.new.y2} z={z} color={toNew > 0 ? CLOUD : MUTED} />
          {f.outage ? <Break e={wires.cur} u={0.15} /> : null}
        </>
      )}
    </DiagramSvg>
  );
}
