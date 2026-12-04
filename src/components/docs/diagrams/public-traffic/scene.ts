// How a public request reaches an application, as a small node graph: Users look
// up the domain in DNS, then send the request to the Coolify Proxy on the server,
// which forwards it over the `coolify` Docker network to the container port.
// Everything here is a pure function of time or state.
//
// The facts follow Coolify v4.7.10: the proxy listens on ports 80 and 443
// (bootstrap/helpers/proxy.php), and each domain becomes a router with the rule
// Host(`domain`) && PathPrefix(`path`) on the http or https entrypoint, TLS from
// the Let's Encrypt resolver for https, and the application's port as the
// service port (fqdnLabelsForTraefik() in bootstrap/helpers/docker.php).
import { type Box, type Ends, type Kind, ease, link, reverse } from '../geometry';
import { timeline, type Beat } from '../use-timeline';

export const BEATS = [
  {
    id: 'dns',
    title: 'DNS lookup',
    body: "The browser looks up shop.shadowarcanist.com. Its DNS record returns the IP address of the server that runs the application.",
    dur: 3,
    still: 1.9,
  },
  {
    id: 'arrive',
    title: 'Reach the proxy',
    body: 'The request goes to that server, to the Coolify Proxy on port 443 for HTTPS or port 80 for HTTP. The Coolify instance does not relay it.',
    dur: 3,
    still: 1.1,
  },
  {
    id: 'match',
    title: 'Match the route',
    body: 'The proxy matches the hostname and path to the route that Coolify made from the domain. For an https:// domain, it also handles TLS.',
    dur: 2.5,
    still: 1.5,
  },
  {
    id: 'forward',
    title: 'Forward request',
    body: 'The proxy sends the request over the coolify Docker network to the port the application listens on, 3000 here. The application needs no port mapped on the server.',
    dur: 3,
    still: 0.95,
  },
  {
    id: 'respond',
    title: 'Response',
    body: 'The application answers, and the response goes back the same way: through the proxy to the user.',
    dur: 3,
    still: 1.7,
  },
] as const satisfies readonly Beat[];

export type BeatId = (typeof BEATS)[number]['id'];
const { start: S } = timeline<BeatId>(BEATS);

// Node positions for each drawing: Users on the left, DNS above, and the server
// with the proxy and the container below. Each drawing's width is the width it
// renders at (see rolling-update/scene.ts).
const SIZES = {
  wide: {
    W: 620, H: 240,
    users: { x: 0, y: 92, w: 110, h: 60 },
    dns: { x: 190, y: 0, w: 170, h: 60 },
    server: { x: 166, y: 100, w: 454, h: 140 },
    proxy: { x: 190, y: 152, w: 150, h: 64 },
    app: { x: 410, y: 152, w: 186, h: 64 },
  },
  narrow: {
    W: 316, H: 214,
    users: { x: 0, y: 86, w: 28, h: 28 },
    dns: { x: 84, y: 0, w: 148, h: 48 },
    server: { x: 40, y: 92, w: 276, h: 122 },
    proxy: { x: 50, y: 142, w: 110, h: 50 },
    app: { x: 176, y: 142, w: 134, h: 50 },
  },
  mini: {
    W: 420, H: 160,
    users: { x: 0, y: 64, w: 32, h: 32 },
    dns: { x: 92, y: 0, w: 160, h: 46 },
    server: { x: 64, y: 62, w: 356, h: 98 },
    proxy: { x: 84, y: 100, w: 120, h: 48 },
    app: { x: 236, y: 100, w: 172, h: 48 },
  },
} as const;

export function layout(kind: Kind) {
  const z = SIZES[kind];
  const users: Box = z.users;
  const dns: Box = z.dns;
  const proxy: Box = z.proxy;
  const app: Box = z.app;
  const wires = { lookup: link(users, dns), in: link(users, proxy), fwd: link(proxy, app) } satisfies Record<string, Ends>;
  return { kind, W: z.W, H: z.H, users, dns, server: z.server as Box, proxy, app, wires };
}
export type Layout = ReturnType<typeof layout>;

export type WireId = keyof Layout['wires'];
/**
 * A beam on a wire. `back` runs it from the wire's end to its start: the DNS
 * answer and the response. Requests are Cloud colored, answers blue.
 */
export type Beam = { wire: WireId; head: number; back: boolean };

/** Everything that changes in the drawing, at one moment. */
export type Frame = {
  /** How much each wire is in use, 0 to 1. */
  use: Record<WireId, number>;
  /** The node that works on the request now. */
  hot: 'dns' | 'proxy' | 'app' | null;
  beams: Beam[];
  /** The port the application listens on. */
  listens: number;
  /** The proxy cannot reach the application port: 502 Bad Gateway. */
  badGateway: boolean;
};

/** A beam that starts at `from` and takes `dur` seconds to cross its wire. */
function beam(t: number, wire: WireId, from: number, dur: number, back = false): Beam[] {
  const head = (t - from) / dur;
  return head > 0 && head < 1.45 ? [{ wire, head, back }] : [];
}

/** The animation at `t` seconds. */
export function sceneFrame(t: number): Frame {
  const at = (id: BeatId, dt = 0) => S[id] + dt;
  const lookup = t < S.arrive ? ease((t - at('dns', 0.1)) / 0.4) : 1 - ease((t - S.arrive) / 0.6);
  const inUse = ease((t - at('arrive', 0.2)) / 0.5);
  const fwdUse = ease((t - at('forward', 0.1)) / 0.5);
  const hot = t >= at('dns', 0.9) && t < at('dns', 1.5)
    ? 'dns'
    : t >= at('arrive', 1.2) && t < at('forward', 0.4)
      ? 'proxy'
      : t >= at('forward', 1.1) && t < at('respond', 0.4)
        ? 'app'
        : t >= at('respond', 1.0) && t < at('respond', 1.4)
          ? 'proxy'
          : null;
  return {
    use: { lookup, in: inUse, fwd: fwdUse },
    hot,
    beams: [
      ...beam(t, 'lookup', at('dns', 0.2), 0.75),
      ...beam(t, 'lookup', at('dns', 1.4), 0.75, true),
      ...beam(t, 'in', at('arrive', 0.3), 1),
      ...beam(t, 'fwd', at('forward', 0.2), 1),
      ...beam(t, 'fwd', at('respond', 0.2), 0.8, true),
      ...beam(t, 'in', at('respond', 1.1), 1, true),
    ],
    listens: 3000,
    badGateway: false,
  };
}

// The state after each step of "How public traffic reaches a resource", and the
// most common failure.
export const STEP_STATES = ['dns', 'proxy', 'forward', 'wrong-port'] as const;
export type StepState = (typeof STEP_STATES)[number];
export const STEP_LABELS: Record<StepState, string> = {
  dns: "DNS returns the server's IP address for the domain.",
  proxy: 'The Coolify Proxy receives the request and matches its hostname and path.',
  forward: 'The proxy forwards the request over the Docker network to the application port.',
  'wrong-port': 'The application listens on port 8080, but Ports Exposes says 3000. The proxy cannot connect, and users get 502 Bad Gateway.',
};

/** The still for a step diagram: a beam sits on every wire that carries the request. */
export function stepFrame(state: StepState): Frame {
  const on = (wire: WireId, back = false): Beam => ({ wire, head: 0.75, back });
  const base: Frame = { use: { lookup: 0, in: 1, fwd: 0 }, hot: 'proxy', beams: [on('in')], listens: 3000, badGateway: false };
  switch (state) {
    case 'dns':
      return { ...base, use: { lookup: 1, in: 0, fwd: 0 }, hot: 'dns', beams: [on('lookup', true)] };
    case 'proxy':
      return base;
    case 'forward':
      return { ...base, use: { lookup: 0, in: 1, fwd: 1 }, hot: 'app', beams: [on('in'), on('fwd')] };
    case 'wrong-port':
      return { ...base, hot: null, listens: 8080, badGateway: true };
  }
}

/** Ends of a beam's wire, in the direction the beam flows. */
export const beamEnds = (L: Layout, b: Beam) => (b.back ? reverse(L.wires[b.wire]) : L.wires[b.wire]);
