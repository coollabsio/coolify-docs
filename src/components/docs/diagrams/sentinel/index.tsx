'use client';

import { DiagramFigure, DiagramStep } from '../diagram-figure';
import { useTimeline } from '../use-timeline';
import { SentinelSvg } from './draw';
import { BEATS, layout, sceneFrame, STEP_LABELS, STEP_STATES, stepFrame, type StepState } from './scene';

const LABEL =
  'Coolify starts the Sentinel container on the server over SSH. Sentinel reads the containers through the Docker socket and pushes them to Coolify, ' +
  'and Coolify shows In sync. When no push arrives for three push intervals, Coolify shows Out of sync, checks the server over SSH and starts Sentinel again.';

const WIDE = layout('wide');
const NARROW = layout('narrow');
const MINI = layout('mini');

/**
 * The Sentinel animation, for "How Sentinel works":
 *
 *   <SentinelScene />
 */
export function SentinelScene() {
  const timeline = useTimeline(BEATS, 'push');
  const f = sceneFrame(timeline.t);
  return (
    <DiagramFigure
      label={LABEL}
      beats={BEATS}
      timeline={timeline}
      draw={(kind) => <SentinelSvg L={kind === 'wide' ? WIDE : NARROW} f={f} className="block h-auto w-full" />}
    />
  );
}

/**
 * The state after one step of Sentinel's work, drawn small and still:
 *
 *   <SentinelStep state="out-of-sync" />
 */
export function SentinelStep({ state }: { state: StepState }) {
  if (!STEP_STATES.includes(state)) throw new Error(`<SentinelStep state="${state}">: no such state`);
  return <DiagramStep caption={STEP_LABELS[state]} draw={(kind) => <SentinelSvg L={kind === 'mini' ? MINI : NARROW} f={stepFrame(state)} fit className="block h-auto w-full" />} />;
}
