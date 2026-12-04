'use client';

import { DiagramFigure, DiagramStep } from '../diagram-figure';
import { useTimeline } from '../use-timeline';
import { StorageSvg } from './draw';
import { BEATS, layout, sceneFrame, STEP_LABELS, STEP_STATES, stepFrame, type StepState } from './scene';

const LABEL =
  'An app writes uploads to /app/uploads, which is mounted from a volume on the server, and cache files to /app/cache, which stays in the container. ' +
  'On a redeploy, the new container mounts the same volume. Coolify then removes the old container with its cache files, and the volume keeps the uploads.';

const WIDE = layout('wide');
const NARROW = layout('narrow');
const MINI = layout('mini');

/**
 * The persistent storage animation, for "How persistent storage works":
 *
 *   <StorageScene />
 */
export function StorageScene() {
  const timeline = useTimeline(BEATS, 'remove');
  const f = sceneFrame(timeline.t);
  return (
    <DiagramFigure
      label={LABEL}
      beats={BEATS}
      timeline={timeline}
      draw={(kind) => <StorageSvg L={kind === 'wide' ? WIDE : NARROW} f={f} className="block h-auto w-full" />}
    />
  );
}

/**
 * The state after one step of a redeploy, drawn small and still:
 *
 *   <StorageStep state="replaced" />
 */
export function StorageStep({ state }: { state: StepState }) {
  if (!STEP_STATES.includes(state)) throw new Error(`<StorageStep state="${state}">: no such state`);
  return <DiagramStep caption={STEP_LABELS[state]} draw={(kind) => <StorageSvg L={kind === 'mini' ? MINI : NARROW} f={stepFrame(state)} fit className="block h-auto w-full" />} />;
}
