import { Box2 } from 'reicon-react/icons/Box2';
import { HardDrive } from 'reicon-react/icons/HardDrive';
import { Server } from 'reicon-react/icons/Server';
import { type Box, reverse } from '../geometry';
import type { Ids, Sizes, StatusId, Tile } from '../kit';
import { Appear, Beam, BLUE, BLUE_LIGHT, BORDER, CLOUD, DiagramSvg, FG, FILL, Group, MUTED, Node, PAGE, Ports, sizesOf, Status, Tiles, Wire } from '../kit';
import { type Frame, type Layout, place, rowY, type WireId } from './scene';

const files = (ps: number[], color?: string): Tile[] => ps.map((p, i) => ({ key: i, pos: i, p, color }));

/**
 * A container with two paths of its filesystem: /app/uploads, where the volume
 * is mounted (its row runs out to the mount wire at the right edge), and
 * /app/cache, the container's own files as tiles. A removed container is dashed.
 */
function ContainerCard({ L, b, z, ids, title, state, cache, ring }: {
  L: Layout;
  b: Box;
  z: Sizes;
  ids: Ids;
  title: string;
  state: StatusId;
  cache: number[];
  ring: boolean;
}) {
  const removed = state === 'removed';
  const inset = z.pad * 0.6;
  const icon = z.sub * 1.3;
  const titleY = b.y + L.head / 2 + z.title * 0.36 + 2;
  const row = (i: 0 | 1) => rowY(L, b, i);
  const band = (i: 0 | 1, toEdge: boolean) => (
    <rect
      x={b.x + inset}
      y={row(i) - L.row / 2 + 2}
      width={b.w - inset * (toEdge ? 1 : 2)}
      height={L.row - 4}
      rx={4}
      fill={toEdge && !removed ? BLUE : FILL}
      fillOpacity={toEdge && !removed ? 0.1 : removed ? 0.4 : 1}
    />
  );
  const path = (i: 0 | 1, text: string) => (
    <text x={b.x + inset + 7} y={row(i) + z.sub * 0.36} fontSize={z.sub} fill={removed ? MUTED : FG} className="font-mono">
      {text}
    </text>
  );
  return (
    <g>
      <rect
        x={b.x + 0.5}
        y={b.y + 0.5}
        width={b.w - 1}
        height={b.h - 1}
        rx={z.rx}
        fill={removed ? 'none' : PAGE}
        stroke={removed ? MUTED : ring ? CLOUD : BORDER}
        strokeOpacity={removed ? 0.45 : 1}
        strokeWidth={ring && !removed ? 1.5 : 1}
        strokeDasharray={removed ? '3 4' : undefined}
        filter={removed ? undefined : `url(#${ids.shadow})`}
      />
      <Box2 x={b.x + inset + 2} y={titleY - icon * 0.85} size={icon} weight="Filled" color={MUTED} />
      <text x={b.x + inset + icon + 7} y={titleY} fontSize={z.title} fontWeight={600} fill={removed ? MUTED : FG}>
        {title}
      </text>
      <text x={b.x + b.w - inset - 2} y={titleY} fontSize={z.sub} textAnchor="end" fill={MUTED}>
        <Status state={state} z={z} />
      </text>
      {band(0, true)}
      {path(0, '/app/uploads')}
      {removed ? null : (
        <text x={b.x + b.w - inset - 6} y={row(0) + z.sub * 0.36} fontSize={z.sub} textAnchor="end" fill={BLUE}>
          mounted
        </text>
      )}
      {band(1, false)}
      {path(1, '/app/cache')}
      <Tiles x={b.x + b.w - inset - 6 - 2 * z.sub * 1.15} y={row(1) + z.sub * 0.4} z={z} items={files(cache)} />
    </g>
  );
}

/**
 * One frame of the persistent storage scene, drawn on one layout. The scene
 * keeps its size and centers what shows; `fit` crops a still step diagram to it.
 */
export function StorageSvg({ L, f, fit = false, className }: { L: Layout; f: Frame; fit?: boolean; className?: string }) {
  const z = sizesOf(L.kind);
  const { server, old, next, volume, wires, view } = place(L, f);
  const shift = { x: (L.W - view.w) / 2 - view.x, y: (L.H - view.h) / 2 - view.y };
  const wireIds: WireId[] = ['old', 'next'];
  const shown: Record<WireId, number> = { old: f.p.old * (f.old === 'removed' ? 0 : 1), next: f.p.next };
  const two = f.room.next > 0;

  return (
    <DiagramSvg width={L.W} height={L.H} view={fit ? view : undefined} shift={fit ? undefined : shift} kind={L.kind} className={className}>
      {(ids) => (
        <>
          <Group b={server} z={z} icon={Server} label="Server" />

          {wireIds.map((w) => (
            <Appear key={w} p={shown[w]} dy={0}>
              <Wire e={wires[w]} color={BLUE} use={f.use[w]} />
            </Appear>
          ))}
          {f.beams.map((b, i) =>
            shown[b.wire] > 0 ? <Beam key={i} e={b.back ? reverse(wires[b.wire]) : wires[b.wire]} head={b.head} color={BLUE_LIGHT} z={z} ids={ids} /> : null,
          )}

          <Appear p={f.p.old} dy={0}>
            <ContainerCard L={L} b={old} z={z} ids={ids} title={two ? 'Old container' : 'Container'} state={f.old} cache={f.oldCache} ring={f.hot === 'old'} />
          </Appear>
          <Appear p={f.p.next}>
            <ContainerCard L={L} b={next} z={z} ids={ids} title="New container" state={f.next} cache={f.nextCache} ring={f.hot === 'next'} />
          </Appear>

          <Node
            b={volume}
            z={z}
            ids={ids}
            icon={HardDrive}
            title="Volume"
            slot={(x, y) => <Tiles x={x} y={y} z={z} items={files(f.uploads, BLUE)} />}
            stroke={f.hot === 'volume' ? CLOUD : BORDER}
            strokeWidth={f.hot === 'volume' ? 1.5 : 1}
          />

          {wireIds.map((w) => (
            <Appear key={w} p={shown[w]} dy={0}>
              <Ports e={wires[w]} z={z} from={f.use[w] > 0.5 ? BLUE : MUTED} to={f.use[w] > 0.5 ? BLUE : MUTED} />
            </Appear>
          ))}
        </>
      )}
    </DiagramSvg>
  );
}
