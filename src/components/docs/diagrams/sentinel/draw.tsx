import { Box2 } from 'reicon-react/icons/Box2';
import { Layers } from 'reicon-react/icons/Layers';
import { Radar } from 'reicon-react/icons/Radar';
import { Server } from 'reicon-react/icons/Server';
import { pointOn, reverse } from '../geometry';
import type { Sizes, Tile } from '../kit';
import { Appear, Beam, BLUE, BLUE_LIGHT, Break, CLOUD, CLOUD_LIGHT, DiagramSvg, Group, MUTED, Node, Ports, SUCCESS, sizesOf, Status, Tiles, Wire, WARNING } from '../kit';
import { type Frame, type Layout, place, type WireId } from './scene';

/** The containers on the server, as tiles: all running. */
const APPS: Tile[] = [0, 1, 2].map((i) => ({ key: i, pos: i, p: 1, color: SUCCESS }));

/** The container tiles, and "Checked" after them while Coolify checks them over SSH. */
const ContainerTiles = ({ x, y, z, checked }: { x: number; y: number; z: Sizes; checked: number }) => (
  <>
    <Tiles x={x} y={y} z={z} items={APPS} />
    {checked > 0 ? (
      <text x={x + 3 * z.sub * 1.15 + z.sub * 0.3} y={y} fontSize={z.sub} fill={CLOUD} fontWeight={600} opacity={checked}>
        ✓ Checked
      </text>
    ) : null}
  </>
);

/** A dot and a word, like `Status`, for a state that is not a Coolify status. */
const Dot = ({ z, color, text }: { z: Sizes; color: string; text: string }) => (
  <>
    <tspan fill={color} fontSize={z.sub * 1.05}>
      ●
    </tspan>
    <tspan dx={z.sub * 0.35}>{text}</tspan>
  </>
);

/**
 * One frame of the Sentinel scene, drawn on one layout. The scene keeps its size
 * and centers what shows; `fit` crops a still step diagram to it.
 */
export function SentinelSvg({ L, f, fit = false, className }: { L: Layout; f: Frame; fit?: boolean; className?: string }) {
  const z = sizesOf(L.kind);
  const { coolify, server, sentinel, apps, wires, view } = place(L, f);
  const shift = { x: (L.W - view.w) / 2 - view.x, y: (L.H - view.h) / 2 - view.y };
  const ring = (n: Frame['hot']) => (f.hot === n ? { stroke: CLOUD, strokeWidth: 1.5 } : {});
  const row = L.flow === 'row';

  // A wire shows only while it is used; the broken push wire stays, red, to show what is missing.
  const shown: Record<WireId, number> = { ssh: Math.min(1, f.use.ssh), push: f.broken ? 1 : Math.min(1, f.use.push), read: Math.min(1, f.use.read) };
  const color: Record<WireId, string> = { ssh: CLOUD, push: BLUE, read: BLUE };
  const wireIds: WireId[] = ['ssh', 'push', 'read'];

  // The wire labels: above the SSH lane and under the push lane, or right of the wires on phones.
  const label = (w: 'ssh' | 'push', text: string) => {
    const e = wires[w];
    const m = pointOn(e, 0.5);
    // On phones the SSH label sits right of its wire, the push label left of its wire.
    const x = row ? m.x : w === 'ssh' ? m.x + 6 : m.x - 6;
    const y = row ? (w === 'ssh' ? m.y - 6 : m.y + z.sub + 3) : m.y + z.sub * 0.35;
    return (
      <Appear key={w} p={shown[w]} dy={0}>
        <text x={x} y={y} fontSize={z.sub} textAnchor={row ? 'middle' : w === 'ssh' ? 'start' : 'end'} fill={w === 'push' && f.broken ? 'var(--cd-error)' : color[w]} fontWeight={600}>
          {text}
        </text>
      </Appear>
    );
  };

  const coolifySub = f.coolify === 'off' ? 'No Sentinel yet' : <Status state={f.coolify} z={z} />;
  const sentinelSub = f.sentinel === 'reading' ? <Dot z={z} color={BLUE} text="Reading" /> : <Status state={f.sentinel} z={z} />;

  return (
    <DiagramSvg width={L.W} height={L.H} view={fit ? view : undefined} shift={fit ? undefined : shift} kind={L.kind} className={className}>
      {(ids) => (
        <>
          <Group b={server} z={z} icon={Server} label="Server" />

          {wireIds.map((w) => (
            <Appear key={w} p={shown[w]} dy={0}>
              <Wire e={wires[w]} color={color[w]} use={f.use[w]} broken={w === 'push' && f.broken} />
            </Appear>
          ))}
          {/* Coolify's SSH commands are Cloud colored beams; what comes back to Coolify (pushes, SSH answers) is blue. */}
          {f.beams.map((b, i) =>
            shown[b.wire] > 0 ? (
              <Beam key={i} e={b.back ? reverse(wires[b.wire]) : wires[b.wire]} head={b.head} color={b.wire === 'ssh' && !b.back ? CLOUD_LIGHT : BLUE_LIGHT} z={z} ids={ids} />
            ) : null,
          )}
          {label('ssh', f.checking ? 'SSH check' : 'SSH')}
          {label('push', 'push')}

          <Node b={coolify} z={z} ids={ids} icon={Layers} title="Coolify" sub={coolifySub} {...ring('coolify')} stroke={f.coolify === 'out-of-sync' ? WARNING : ring('coolify').stroke} />
          <Node b={apps} z={z} ids={ids} icon={Box2} title="Containers" slot={(x, y) => <ContainerTiles x={x} y={y} z={z} checked={f.checked} />} {...ring('apps')} />
          <Appear p={f.p.sentinel}>
            <Node b={sentinel} z={z} ids={ids} icon={Radar} title="Sentinel" sub={sentinelSub} dashed={f.sentinel === 'stopped'} {...ring('sentinel')} />
          </Appear>

          {wireIds.map((w) => (
            <Appear key={w} p={shown[w]} dy={0}>
              <Ports e={wires[w]} z={z} from={f.use[w] > 0.5 ? color[w] : MUTED} to={f.use[w] > 0.5 ? color[w] : MUTED} />
            </Appear>
          ))}
          {f.broken ? <Break e={wires.push} /> : null}
        </>
      )}
    </DiagramSvg>
  );
}
