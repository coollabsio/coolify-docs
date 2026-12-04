'use client';

import { DiagramFigure, DiagramStep } from '../diagram-figure';
import { useTimeline } from '../use-timeline';
import { RollingUpdateSvg } from './draw';
import { BEATS, layout, sceneFrame, STEP_LABELS, STEP_STATES, stepFrame, type StepState } from './scene';

const LABEL =
  'Users send requests through the proxy to the current container. Coolify builds the new version, starts a new container on the same server and waits for its health check to pass. ' +
  'The proxy then sends requests to the new container too, and after the drain time Coolify stops the old container and removes it.';

const WIDE = layout('wide');
const NARROW = layout('narrow');
const MINI = layout('mini');

/**
 * The rolling update animation, for the top of "How a rolling update works":
 *
 *   <RollingUpdateScene />
 */
export function RollingUpdateScene() {
  const timeline = useTimeline(BEATS, 'drain');
  const f = sceneFrame(timeline.t);
  return (
    <DiagramFigure
      label={LABEL}
      beats={BEATS}
      timeline={timeline}
      draw={(kind) => <RollingUpdateSvg L={kind === 'wide' ? WIDE : NARROW} f={f} className="block h-auto w-full" />}
    />
  );
}

/**
 * The state after one step of a rolling update, drawn small and still:
 *
 *   <RollingUpdateStep state="unhealthy" />
 */
export function RollingUpdateStep({ state }: { state: StepState }) {
  if (!STEP_STATES.includes(state)) throw new Error(`<RollingUpdateStep state="${state}">: no such state`);
  return (
    <DiagramStep caption={STEP_LABELS[state]} draw={(kind) => <RollingUpdateSvg L={kind === 'mini' ? MINI : NARROW} f={stepFrame(state)} className="block h-auto w-full" />} />
  );
}
