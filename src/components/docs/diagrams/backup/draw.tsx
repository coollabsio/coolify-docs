import { ArchiveBox } from 'reicon-react/icons/ArchiveBox';
import { CloudStorage } from 'reicon-react/icons/CloudStorage';
import { Database } from 'reicon-react/icons/Database';
import { Layers } from 'reicon-react/icons/Layers';
import { Server } from 'reicon-react/icons/Server';
import { Setting2 } from 'reicon-react/icons/Setting2';
import type { Sizes, Tile } from '../kit';
import { Appear, Beam, BLUE, BLUE_LIGHT, BORDER, Break, CLOUD, CLOUD_LIGHT, DiagramSvg, ERROR, Group, IconNode, MUTED, Node, Ports, sizesOf, Status, Tiles, Wire } from '../kit';
import { boxes, type Frame, KEEP, type Layout, type Stack, type WireId, wiresOf } from './scene';

/** The backup files of a stack as tiles: the newest is Cloud colored. */
function tiles(s: Stack): Tile[] {
  const old = Array.from({ length: KEEP }, (_, i) => ({ key: i, pos: i - s.slide, p: i === 0 ? s.oldest : 1 }));
  return [...old, { key: 'new', pos: KEEP - s.slide, p: s.newest, color: CLOUD_LIGHT }];
}
const files = (s: Stack, z: Sizes) => (x: number, y: number) => <Tiles x={x} y={y} z={z} items={tiles(s)} />;

/**
 * One frame of the backup scene, drawn on one layout. `fit` crops the drawing to
 * the nodes in use: for still step diagrams, not for the scene.
 */
export function BackupSvg({ L, f, fit = false, className }: { L: Layout; f: Frame; fit?: boolean; className?: string }) {
  const z = sizesOf(L.kind);
  const { coolify, local, helper } = L;
  const { server, s3, db, height } = boxes(L, f);
  const wires = wiresOf(L, f);
  const hot = (n: Frame['hot'][number]) => f.hot.includes(n);
  const ring = (n: Frame['hot'][number]) => (hot(n) ? { stroke: CLOUD, strokeWidth: 1.5 } : {});
  const failed = f.helper === 'failed';
  const color = (w: WireId) => (w === 'trigger' ? CLOUD : BLUE);

  // A wire shows only while both of its nodes do.
  const shown: Record<WireId, number> = { trigger: f.p.coolify, dump: 1, copy: f.p.helper, upload: f.p.helper };
  const wireIds = Object.keys(wires) as WireId[];
  // A hidden Coolify tile leaves an empty band: above the server on phones, left of it in step diagrams. Crop it.
  const gone = fit ? 1 - f.p.coolify : 0;
  const top = L.kind === 'narrow' ? (server.y - 8) * gone : 0;
  const left = L.kind === 'mini' ? (server.x - 8) * gone : 0;

  return (
    <DiagramSvg
      width={L.W}
      height={L.H}
      view={fit ? { x: left, y: top, w: L.W - left, h: height - top } : undefined}
      shift={fit ? undefined : { x: 0, y: (L.H - height) / 2 }}
      kind={L.kind}
      className={className}
    >
      {(ids) => (
        <>
          <Group b={server} z={z} icon={Server} label="Server" note={L.kind === 'wide' ? '/data/coolify/backups' : undefined} />

          {wireIds.map((w) => (
            <Appear key={w} p={shown[w]} dy={0}>
              <Wire e={wires[w]} color={color(w)} use={f.use[w]} broken={w === 'upload' && failed} />
            </Appear>
          ))}

          {/* Coolify's command is a Cloud colored beam, the backup data blue. */}
          {f.beams.map((b, i) => (shown[b.wire] > 0 ? <Beam key={i} e={wires[b.wire]} head={b.head} color={b.wire === 'trigger' ? CLOUD_LIGHT : BLUE_LIGHT} z={z} ids={ids} /> : null))}

          <Appear p={f.p.coolify}>
            <IconNode b={coolify} ids={ids} icon={Layers} stroke={f.use.trigger > 0.5 ? CLOUD : BORDER} />
          </Appear>
          <Node b={db} z={z} ids={ids} icon={Database} title="Database" sub={<Status state="running" z={z} />} {...ring('db')} />
          <Node b={local} z={z} ids={ids} icon={ArchiveBox} title="Local backups" slot={files(f.local, z)} {...ring('local')} />

          {/* The upload helper shows only while it uploads. */}
          <Appear p={f.p.helper}>
            <Node
              b={helper}
              z={z}
              ids={ids}
              icon={Setting2}
              title="Helper container"
              sub={failed ? <Status state="failed" z={z} /> : <tspan className="font-mono">mc cp</tspan>}
              stroke={failed ? ERROR : BORDER}
              strokeWidth={failed ? 1.5 : 1}
              {...ring('helper')}
            />
          </Appear>

          {L.kind === 'mini' ? (
            <IconNode b={s3} ids={ids} icon={CloudStorage} stroke={failed ? ERROR : hot('s3') ? CLOUD : BORDER} />
          ) : (
            <Node b={s3} z={z} ids={ids} icon={CloudStorage} title="S3 storage" slot={files(f.s3, z)} stroke={failed ? ERROR : BORDER} strokeWidth={failed ? 1.5 : 1} {...ring('s3')} />
          )}

          {wireIds.map((w) => (
            <Appear key={w} p={shown[w]} dy={0}>
              <Ports
                e={wires[w]}
                z={z}
                from={w === 'upload' && failed ? ERROR : f.use[w] > 0.5 ? color(w) : MUTED}
                to={w === 'upload' && failed ? ERROR : f.use[w] > 0.5 ? color(w) : MUTED}
              />
            </Appear>
          ))}
          {failed ? <Break e={wires.upload} /> : null}
        </>
      )}
    </DiagramSvg>
  );
}
