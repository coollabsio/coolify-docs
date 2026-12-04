import { Box2 } from 'reicon-react/icons/Box2';
import { Global2 } from 'reicon-react/icons/Global2';
import { Profile2user2 } from 'reicon-react/icons/Profile2user2';
import { Server } from 'reicon-react/icons/Server';
import { ShieldNetwork } from 'reicon-react/icons/ShieldNetwork';
import { Beam, BLUE_LIGHT, BORDER, Break, CLOUD, CLOUD_LIGHT, DiagramSvg, ERROR, FG, Group, IconNode, MUTED, Node, Ports, sizesOf, Wire } from '../kit';
import { beamEnds, type Frame, type Layout } from './scene';

/** One frame of the public traffic scene, drawn on one layout. */
export function PublicTrafficSvg({ L, f, className }: { L: Layout; f: Frame; className?: string }) {
  const z = sizesOf(L.kind);
  const { users, dns, server, proxy, app, wires } = L;
  const ring = (node: Frame['hot']) => (f.hot === node ? { stroke: CLOUD, strokeWidth: 1.5 } : {});
  const port = (use: number) => (use > 0.5 ? CLOUD : MUTED);

  return (
    <DiagramSvg width={L.W} height={L.H} kind={L.kind} className={className}>
      {(ids) => (
        <>
          <Group b={server} z={z} icon={Server} label="Server" note={L.kind === 'narrow' ? undefined : 'coolify network'} />

          <Wire e={wires.lookup} color={CLOUD} use={f.use.lookup} />
          <Wire e={wires.in} color={CLOUD} use={f.use.in} />
          <Wire e={wires.fwd} color={CLOUD} use={f.use.fwd} broken={f.badGateway} />

          {/* Requests are Cloud colored beams, the DNS answer and the response blue. */}
          {f.beams.map((b, i) => (
            <Beam key={i} e={beamEnds(L, b)} head={b.head} color={b.back ? BLUE_LIGHT : CLOUD_LIGHT} z={z} ids={ids} />
          ))}

          {L.kind === 'wide' ? <Node b={users} z={z} ids={ids} icon={Profile2user2} title="Users" /> : <IconNode b={users} ids={ids} icon={Profile2user2} />}

          <Node b={dns} z={z} ids={ids} icon={Global2} title="DNS" sub="A 203.0.113.10" mono {...ring('dns')} />

          <Node
            b={proxy}
            z={z}
            ids={ids}
            icon={ShieldNetwork}
            title="Proxy"
            sub={
              f.badGateway ? (
                <>
                  <tspan fill={ERROR}>●</tspan>
                  <tspan dx={z.sub * 0.35} fill={FG}>
                    502 error
                  </tspan>
                </>
              ) : (
                'Traefik'
              )
            }
            stroke={f.badGateway ? ERROR : BORDER}
            strokeWidth={f.badGateway ? 1.5 : 1}
            {...ring('proxy')}
          />

          <Node b={app} z={z} ids={ids} icon={Box2} title="Container" sub={`Listens on ${f.listens}`} {...ring('app')} />

          <Ports e={wires.lookup} z={z} from={port(f.use.lookup)} to={port(f.use.lookup)} />
          <Ports e={wires.in} z={z} from={port(f.use.in)} to={port(f.use.in)} />
          <Ports e={wires.fwd} z={z} from={f.badGateway ? ERROR : port(f.use.fwd)} to={f.badGateway ? ERROR : port(f.use.fwd)} />
          {f.badGateway ? <Break e={wires.fwd} /> : null}
        </>
      )}
    </DiagramSvg>
  );
}
