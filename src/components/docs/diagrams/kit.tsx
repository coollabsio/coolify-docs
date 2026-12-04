// The drawing parts that every diagram shares: theme colors, Coolify's status
// colors, nodes, ports, groups and beams. A topic's draw.tsx places them; it does
// not draw its own versions.
import { useId } from 'react';
import type React from 'react';
import type { IconComponent } from 'reicon-react';
import { type Box, type Ends, type Kind, pointOn, wire } from './geometry';

// Theme colors, so the drawing follows light and dark mode. The --cd-* tokens are
// Coolify's status colors (src/styles/app.css, `.cool-diagram`).
export const FG = 'var(--color-fd-foreground)';
export const MUTED = 'var(--color-fd-muted-foreground)';
export const BORDER = 'var(--color-fd-border)';
export const PAGE = 'var(--color-fd-background)';
export const FILL = 'var(--color-fd-muted)';
export const SUCCESS = 'var(--cd-success)';
export const WARNING = 'var(--cd-warning)';
export const ERROR = 'var(--cd-error)';
// The Coolify Cloud button's gradient runs from #8b73ff to #5c38d5.
export const CLOUD = '#7a5cf0';
export const CLOUD_LIGHT = '#9a86ff';
// The second beam color, for a second kind of traffic.
export const BLUE = '#3b82f6';
export const BLUE_LIGHT = '#60a5fa';

/** Coolify's statuses: a dot and a word, in Coolify's colors. */
export const STATUS = {
  building: { label: 'Building', color: WARNING },
  running: { label: 'Running', color: SUCCESS },
  starting: { label: 'Starting', color: WARNING },
  healthy: { label: 'Healthy', color: SUCCESS },
  unhealthy: { label: 'Unhealthy', color: ERROR },
  stopping: { label: 'Stopping', color: WARNING },
  removed: { label: 'Removed', color: MUTED },
  stopped: { label: 'Stopped', color: MUTED },
  // Deployments and images.
  queued: { label: 'Queued', color: MUTED },
  'in-progress': { label: 'In progress', color: WARNING },
  finished: { label: 'Finished', color: SUCCESS },
  failed: { label: 'Failed', color: ERROR },
  cloning: { label: 'Cloning', color: WARNING },
  ready: { label: 'Ready', color: SUCCESS },
  // Sentinel, as the server page shows it.
  waiting: { label: 'Waiting', color: MUTED },
  'in-sync': { label: 'In sync', color: SUCCESS },
  'out-of-sync': { label: 'Out of sync', color: WARNING },
} as const;
export type StatusId = keyof typeof STATUS;

/** Sizes of the node pieces in each drawing. */
export type Sizes = { tile: number; icon: number; title: number; sub: number; pad: number; rx: number; port: number; beam: number; blur: number };
export const sizesOf = (kind: Kind): Sizes =>
  kind === 'mini'
    ? { tile: 30, icon: 17, title: 12.5, sub: 10.5, pad: 10, rx: 11, port: 3, beam: 2, blur: 2 }
    : kind === 'narrow'
      ? { tile: 24, icon: 14, title: 12.5, sub: 11, pad: 8, rx: 10, port: 3, beam: 2, blur: 2 }
      : { tile: 38, icon: 21, title: 14, sub: 12, pad: 13, rx: 14, port: 4, beam: 2, blur: 2.5 };

/** Filter ids, unique per drawing: a page has several copies of a drawing. */
export type Ids = { glow: string; shadow: string };

/** The `<svg>` of a diagram, with the shared filters. Children get the filter ids. */
export function DiagramSvg({ width, height, view, shift, kind, className, children }: {
  width: number;
  height: number;
  /** The part of the drawing to show, by default all of it: still step diagrams crop to the nodes that show. */
  view?: Box;
  /**
   * Moves the drawing by this much: a scene keeps its size while nodes come and
   * go, so it centers what shows instead of leaving an empty band.
   */
  shift?: { x: number; y: number };
  kind: Kind;
  className?: string;
  children: (ids: Ids) => React.ReactNode;
}) {
  const v = view ?? { x: 0, y: 0, w: width, h: height };
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const ids: Ids = { glow: `cd-glow-${id}`, shadow: `cd-shadow-${id}` };
  const z = sizesOf(kind);
  const mini = kind === 'mini';
  return (
    <svg viewBox={`${v.x - 6} ${v.y - 6} ${v.w + 12} ${v.h + 12}`} className={`cool-diagram ${className ?? ''}`} aria-hidden={true}>
      <defs>
        <filter id={ids.glow} x="-20%" y="-60%" width="140%" height="220%">
          <feGaussianBlur stdDeviation={z.blur} />
        </filter>
        <filter id={ids.shadow} x="-10%" y="-20%" width="120%" height="150%">
          <feDropShadow dx={0} dy={mini ? 1 : 2} stdDeviation={mini ? 1.5 : 3} floodColor="#000" floodOpacity={0.08} />
        </filter>
      </defs>
      {shift ? <g transform={`translate(${shift.x} ${shift.y})`}>{children(ids)}</g> : children(ids)}
    </svg>
  );
}

/** A node: a rounded card with an icon tile, a title and one line under it. */
export function Node({ b, z, ids, icon: Icon, title, sub, slot, mono = false, stroke = BORDER, strokeWidth = 1, dashed = false }: {
  b: Box;
  z: Sizes;
  ids: Ids;
  icon: IconComponent;
  title: React.ReactNode;
  sub?: React.ReactNode;
  /** Draws custom content, for example `Tiles`, on the second line instead of `sub`; gets its start and baseline. */
  slot?: (x: number, y: number) => React.ReactNode;
  /** Show the line under the title in the mono font: for names, domains and addresses. */
  mono?: boolean;
  stroke?: string;
  strokeWidth?: number;
  /** Gone or not started yet: a dashed outline with muted text. */
  dashed?: boolean;
}) {
  const tx = b.x + z.pad;
  const ty = b.y + (b.h - z.tile) / 2;
  const textX = tx + z.tile + (z.pad - 1);
  const cy = b.y + b.h / 2;
  return (
    <g>
      <rect
        x={b.x + 0.5}
        y={b.y + 0.5}
        width={b.w - 1}
        height={b.h - 1}
        rx={z.rx}
        fill={dashed ? 'none' : PAGE}
        stroke={dashed ? MUTED : stroke}
        strokeOpacity={dashed ? 0.45 : 1}
        strokeWidth={strokeWidth}
        strokeDasharray={dashed ? '3 4' : undefined}
        filter={dashed ? undefined : `url(#${ids.shadow})`}
      />
      <rect x={tx} y={ty} width={z.tile} height={z.tile} rx={z.tile * 0.28} fill={FILL} stroke={BORDER} />
      <Icon x={tx + (z.tile - z.icon) / 2} y={ty + (z.tile - z.icon) / 2} size={z.icon} weight="Filled" color={MUTED} />
      <text x={textX} y={sub || slot ? cy - z.sub * 0.25 : cy + z.title * 0.35} fontSize={z.title} fontWeight={600} fill={dashed ? MUTED : FG}>
        {title}
      </text>
      {slot ? (
        slot(textX, cy + z.sub * 1.15)
      ) : sub ? (
        <text x={textX} y={cy + z.sub * 1.15} fontSize={z.sub} fill={MUTED} className={mono ? 'font-mono' : undefined}>
          {sub}
        </text>
      ) : null}
    </g>
  );
}

/** An icon-only node, for Users on phones and in step diagrams. */
export function IconNode({ b, ids, icon: Icon, stroke = BORDER }: { b: Box; ids: Ids; icon: IconComponent; stroke?: string }) {
  return (
    <g>
      <rect x={b.x + 0.5} y={b.y + 0.5} width={b.w - 1} height={b.h - 1} rx={b.w * 0.3} fill={PAGE} stroke={stroke} filter={`url(#${ids.shadow})`} />
      <Icon x={b.x + b.w * 0.2} y={b.y + b.h * 0.2} size={b.w * 0.6} weight="Filled" color={MUTED} />
    </g>
  );
}

/** A status line for a node's `sub`: Coolify's dot and word. */
export function Status({ state, z }: { state: StatusId; z: Sizes }) {
  const { label, color } = STATUS[state];
  return (
    <>
      <tspan fill={color} fontSize={z.sub * 1.05}>
        ●
      </tspan>
      <tspan dx={z.sub * 0.35} fill={color === MUTED ? MUTED : FG}>
        {label}
      </tspan>
    </>
  );
}

/** A port: the small circle where a wire meets a node. */
export const Port = ({ x, y, z, color = MUTED }: { x: number; y: number; z: Sizes; color?: string }) => (
  <circle cx={x} cy={y} r={z.port} fill={PAGE} stroke={color} strokeWidth={1.5} />
);

/** Ports at both ends of a wire. */
export const Ports = ({ e, z, from = MUTED, to = MUTED }: { e: Ends; z: Sizes; from?: string; to?: string }) => (
  <>
    <Port x={e.x1} y={e.y1} z={z} color={from} />
    <Port x={e.x2} y={e.y2} z={z} color={to} />
  </>
);

/**
 * A wire: a faint line, and over it a colored line where the wire is in use.
 * `use` (0 to 1) fades the colored line in. A broken wire is red and dashed.
 */
export function Wire({ e, color = MUTED, use = 0, broken = false }: { e: Ends; color?: string; use?: number; broken?: boolean }) {
  const d = wire(e);
  return (
    <g>
      <path d={d} fill="none" stroke={broken ? ERROR : MUTED} strokeOpacity={broken ? 0.7 : 0.3} strokeWidth={1.5} strokeDasharray={broken ? '3 4' : undefined} />
      {use > 0 && !broken ? <path d={d} fill="none" stroke={color} strokeOpacity={0.55} strokeWidth={1.5} opacity={use} /> : null}
    </g>
  );
}

/** A red cross on a wire, at `u` along it: the request does not get through. */
export function Break({ e, u = 0.5 }: { e: Ends; u?: number }) {
  const p = pointOn(e, u);
  return <path d={`M${p.x - 4} ${p.y - 4} l8 8 m0 -8 l-8 8`} stroke={ERROR} strokeWidth={2} strokeLinecap="round" />;
}

/**
 * A group around nodes that belong together, for example the nodes on one
 * server: a hairline outline with an icon and a label at the top left.
 */
export function Group({ b, z, icon: Icon, label, note }: { b: Box; z: Sizes; icon: IconComponent; label: string; note?: string }) {
  const fs = z.sub;
  const y = b.y + fs + 6;
  return (
    <g>
      <rect x={b.x + 0.5} y={b.y + 0.5} width={b.w - 1} height={b.h - 1} rx={z.rx + 4} fill="none" stroke={BORDER} />
      <Icon x={b.x + 10} y={y - fs * 0.95} size={fs * 1.2} weight="Filled" color={MUTED} />
      <text x={b.x + 14 + fs * 1.2} y={y} fontSize={fs} fontWeight={600} fill={MUTED}>
        {label}
      </text>
      {note ? (
        <text x={b.x + b.w - 10} y={y} fontSize={fs} fill={MUTED} textAnchor="end" className="font-mono">
          {note}
        </text>
      ) : null}
    </g>
  );
}

/**
 * A beam of light flowing along a wire: overlapping segments that all end at the
 * head, so it is brightest at the head and fades along its tail, with a blurred
 * copy under it for the glow. `head` runs from 0 to 1, and past 1 while the
 * tail drains into the node.
 */
export function Beam({ e, head, color, z, ids }: { e: Ends; head: number; color: string; z: Sizes; ids: Ids }) {
  const d = wire(e);
  const h = head * 100;
  const tail = 38;
  const end = Math.min(100, h);
  const layers = [1, 2, 3, 4, 5, 6].flatMap((k) => {
    const a = Math.max(0, h - (tail * k) / 6);
    return end > a ? [{ a, len: end - a }] : [];
  });
  if (!layers.length) return null;
  // Two blurred copies, the shortest and the whole tail, are enough for the glow.
  const glow = [layers[0], layers[layers.length - 1]];
  const tip = head <= 1 ? pointOn(e, head) : null;
  const seg = (s: { a: number; len: number }, w: number, o: number, key?: number) => (
    <path key={key} d={d} pathLength={100} fill="none" stroke={color} strokeWidth={w} strokeLinecap="round" strokeDasharray={`${s.len} 1000`} strokeDashoffset={-s.a} opacity={o} />
  );
  return (
    <g>
      <g filter={`url(#${ids.glow})`}>{glow.map((s, i) => seg(s, z.beam * 3, i ? 0.3 : 0.4, i))}</g>
      {layers.map((s, i) => seg(s, z.beam, 0.24, i))}
      {tip ? <circle cx={tip.x} cy={tip.y} r={z.beam * 0.9} fill={color} /> : null}
    </g>
  );
}

/**
 * A node or wire that enters or leaves with the context: it fades in and slides
 * up by `dy` while `p` goes from 0 to 1, and is not drawn at 0. Show a node only
 * while it matters to the step.
 */
export function Appear({ p, dy = 6, children }: { p: number; dy?: number; children: React.ReactNode }) {
  if (p <= 0) return null;
  return (
    <g opacity={p} transform={p < 1 ? `translate(0 ${(1 - p) * dy})` : undefined}>
      {children}
    </g>
  );
}

/** One small item in a row of `Tiles`, for example one backup file. */
export type Tile = { key: string | number; pos: number; p: number; color?: string };

/**
 * A row of small squares on a node's second line (`Node`'s `slot`): files,
 * queued jobs. `pos` places a tile (it can be fractional, so tiles slide) and `p`
 * fades it in or out. New tiles are Cloud colored, others muted.
 */
export function Tiles({ x, y, z, items }: { x: number; y: number; z: Sizes; items: Tile[] }) {
  const size = z.sub * 0.8;
  const gap = z.sub * 0.35;
  return (
    <g>
      {items.map((t) =>
        t.p > 0 ? (
          <rect
            key={t.key}
            x={x + t.pos * (size + gap)}
            y={y - size + 1}
            width={size}
            height={size}
            rx={size * 0.25}
            fill={t.color ?? MUTED}
            fillOpacity={t.color ? 0.9 : 0.45}
            opacity={t.p}
          />
        ) : null,
      )}
    </g>
  );
}
