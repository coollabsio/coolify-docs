'use client';

import { DiagramFigure, DiagramStep } from '../diagram-figure';
import { useTimeline } from '../use-timeline';
import { BackupSvg } from './draw';
import { BEATS, layout, sceneFrame, STEP_LABELS, STEP_STATES, stepFrame, type StepState } from './scene';

const LABEL =
  'When a backup is due, Coolify runs it on the server of the database. The engine dump tool writes a backup file to /data/coolify/backups on that server. ' +
  'With S3 enabled, the server uploads the file to each selected S3 storage. Then Coolify removes the oldest backups by the retention settings.';

const WIDE = layout('wide');
const NARROW = layout('narrow');
const MINI = layout('mini');

/**
 * The database backup animation, for "How a backup runs":
 *
 *   <BackupScene />
 */
export function BackupScene() {
  const timeline = useTimeline(BEATS, 'upload');
  const f = sceneFrame(timeline.t);
  return (
    <DiagramFigure
      label={LABEL}
      beats={BEATS}
      timeline={timeline}
      draw={(kind) => <BackupSvg L={kind === 'wide' ? WIDE : NARROW} f={f} className="block h-auto w-full" />}
    />
  );
}

/**
 * The state after one step of a backup, drawn small and still:
 *
 *   <BackupStep state="upload-failed" />
 */
export function BackupStep({ state }: { state: StepState }) {
  if (!STEP_STATES.includes(state)) throw new Error(`<BackupStep state="${state}">: no such state`);
  return <DiagramStep caption={STEP_LABELS[state]} draw={(kind) => <BackupSvg L={kind === 'mini' ? MINI : NARROW} f={stepFrame(state)} fit className="block h-auto w-full" />} />;
}
