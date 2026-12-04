'use client';

import { DiagramFigure, DiagramStep } from '../diagram-figure';
import { useTimeline } from '../use-timeline';
import { PublicTrafficSvg } from './draw';
import { BEATS, layout, sceneFrame, STEP_LABELS, STEP_STATES, stepFrame, type StepState } from './scene';

const LABEL =
  "A user's browser looks up the domain in DNS and gets the IP address of the server that runs the application. " +
  'The request goes to the Coolify Proxy on that server, on port 80 or 443. The proxy matches the hostname and path, ' +
  'forwards the request over the Docker network to the application container, and sends the response back to the user.';

const WIDE = layout('wide');
const NARROW = layout('narrow');
const MINI = layout('mini');

/**
 * The public traffic animation, for "How public traffic reaches a resource":
 *
 *   <PublicTrafficScene />
 */
export function PublicTrafficScene() {
  const timeline = useTimeline(BEATS, 'forward');
  const f = sceneFrame(timeline.t);
  return (
    <DiagramFigure
      label={LABEL}
      beats={BEATS}
      timeline={timeline}
      draw={(kind) => <PublicTrafficSvg L={kind === 'wide' ? WIDE : NARROW} f={f} className="block h-auto w-full" />}
    />
  );
}

/**
 * The state after one step of a public request, drawn small and still:
 *
 *   <PublicTrafficStep state="wrong-port" />
 */
export function PublicTrafficStep({ state }: { state: StepState }) {
  if (!STEP_STATES.includes(state)) throw new Error(`<PublicTrafficStep state="${state}">: no such state`);
  return (
    <DiagramStep caption={STEP_LABELS[state]} draw={(kind) => <PublicTrafficSvg L={kind === 'mini' ? MINI : NARROW} f={stepFrame(state)} className="block h-auto w-full" />} />
  );
}
