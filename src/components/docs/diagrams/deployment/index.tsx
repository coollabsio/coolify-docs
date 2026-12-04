'use client';

import { DiagramFigure, DiagramStep } from '../diagram-figure';
import { useTimeline } from '../use-timeline';
import { DeploymentSvg } from './draw';
import { BEATS, layout, sceneFrame, STEP_LABELS, STEP_STATES, stepFrame, type StepState } from './scene';

const LABEL =
  'A deployment waits in the queue until the server has a free build slot. Coolify then starts a helper container on the server, ' +
  'which checks out the requested commit from the Git repository, and Docker builds the image there. ' +
  'Coolify applies the runtime configuration, and Docker starts the new container from the image.';

const WIDE = layout('wide');
const NARROW = layout('narrow');
const MINI = layout('mini');

/**
 * The deployment animation, for "From configuration to running containers":
 *
 *   <DeploymentScene />
 */
export function DeploymentScene() {
  const timeline = useTimeline(BEATS, 'build');
  const f = sceneFrame(timeline.t);
  return (
    <DiagramFigure
      label={LABEL}
      beats={BEATS}
      timeline={timeline}
      draw={(kind) => <DeploymentSvg L={kind === 'wide' ? WIDE : NARROW} f={f} className="block h-auto w-full" />}
    />
  );
}

/**
 * The state after one step of a deployment, drawn small and still:
 *
 *   <DeploymentStep state="build-failed" />
 */
export function DeploymentStep({ state }: { state: StepState }) {
  if (!STEP_STATES.includes(state)) throw new Error(`<DeploymentStep state="${state}">: no such state`);
  return <DiagramStep caption={STEP_LABELS[state]} draw={(kind) => <DeploymentSvg L={kind === 'mini' ? MINI : NARROW} f={stepFrame(state)} fit className="block h-auto w-full" />} />;
}
