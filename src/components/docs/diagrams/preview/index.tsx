'use client';

import { DiagramFigure, DiagramStep } from '../diagram-figure';
import { useTimeline } from '../use-timeline';
import { PreviewSvg } from './draw';
import { BEATS, layout, sceneFrame, STEP_LABELS, STEP_STATES, stepFrame, type StepState } from './scene';

const LABEL =
  'Production runs on the server. Opening a pull request sends a webhook to Coolify, which deploys the pull request as a second container beside production, on its own domain. ' +
  'Merging or closing the pull request sends another webhook, and Coolify removes the preview container. Production does not change.';

const WIDE = layout('wide');
const NARROW = layout('narrow');
const MINI = layout('mini');

/**
 * The preview deployment animation, for "How a preview deployment works":
 *
 *   <PreviewScene />
 */
export function PreviewScene() {
  const timeline = useTimeline(BEATS, 'deploy');
  const f = sceneFrame(timeline.t);
  return (
    <DiagramFigure
      label={LABEL}
      beats={BEATS}
      timeline={timeline}
      draw={(kind) => <PreviewSvg L={kind === 'wide' ? WIDE : NARROW} f={f} className="block h-auto w-full" />}
    />
  );
}

/**
 * The state after one step of a preview deployment, drawn small and still:
 *
 *   <PreviewStep state="closed" />
 */
export function PreviewStep({ state }: { state: StepState }) {
  if (!STEP_STATES.includes(state)) throw new Error(`<PreviewStep state="${state}">: no such state`);
  return <DiagramStep caption={STEP_LABELS[state]} draw={(kind) => <PreviewSvg L={kind === 'mini' ? MINI : NARROW} f={stepFrame(state)} fit className="block h-auto w-full" />} />;
}
