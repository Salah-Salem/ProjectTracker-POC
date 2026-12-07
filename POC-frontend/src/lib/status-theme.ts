import type { IconType } from 'react-icons';
import {
  MdCheckCircleOutline,
  MdLockOutline,
  MdOutlineAutorenew,
  MdOutlineFiberNew,
  MdOutlineInventory2,
  MdPauseCircleOutline,
  MdRadioButtonUnchecked,
} from 'react-icons/md';
import type { ProjectStatus, TaskStatus } from 'lib/api/types';

/**
 * The one place that decides how a status looks: its colour (light and dark) and its icon.
 * Badges, the dashboard's distribution bar and the "tasks by status" chart all read from here,
 * so a status looks the same on every page.
 *
 * Colour is never the only cue: a status is always shown with its icon and its translated name.
 */
export type StatusSwatch = { light: string; dark: string };
export type StatusLook = { color: StatusSwatch; icon: IconType };

// Task colours were checked with the dataviz skill's validate_palette.js, in workflow order (neighbours touch in
// the distribution bar), against the card surfaces light #ffffff and dark navy-800 #111c44: lightness band, chroma
// floor, colour-blind separation and normal-vision separation all pass in both modes. Light ToDo orange is below
// 3:1 on white, which the rules allow only with visible labels or a table view; every status view has both.
export const TASK_STATUS_LOOK: Record<TaskStatus, StatusLook> = {
  New: { color: { light: '#6a4ce2', dark: '#9887ef' }, icon: MdOutlineFiberNew }, // violet: just created
  ToDo: { color: { light: '#f47230', dark: '#e76624' }, icon: MdRadioButtonUnchecked }, // orange: queued, not started
  Active: { color: { light: '#257de0', dark: '#338ced' }, icon: MdOutlineAutorenew }, // blue: work in progress
  Resolved: { color: { light: '#008a17', dark: '#0aac23' }, icon: MdCheckCircleOutline }, // green: done, awaiting close
  Closed: { color: { light: '#d6457f', dark: '#e24d8b' }, icon: MdLockOutline }, // magenta: finished and locked
};

// Projects share the task look for the statuses with the same name and meaning, so "Active" is blue everywhere.
export const PROJECT_STATUS_LOOK: Record<ProjectStatus, StatusLook> = {
  New: TASK_STATUS_LOOK.New,
  Active: TASK_STATUS_LOOK.Active,
  OnHold: { color: { light: '#b07800', dark: '#d28e05' }, icon: MdPauseCircleOutline },
  Resolved: TASK_STATUS_LOOK.Resolved,
  Closed: TASK_STATUS_LOOK.Closed,
  Archived: { color: { light: '#6b7280', dark: '#9ca3af' }, icon: MdOutlineInventory2 },
};

type Kind = 'task' | 'project';
const varName = (kind: Kind, status: string) => `--status-${kind}-${status.toLowerCase()}`;

/** A CSS colour that follows the light/dark theme on its own (for HTML; charts take the hex for their mode). */
export const statusColor = (kind: Kind, status: TaskStatus | ProjectStatus) => `var(${varName(kind, status)})`;

/** The CSS custom properties behind `statusColor`, generated from the maps above (rendered once in the root layout). */
export function statusCss(): string {
  const decls = (mode: keyof StatusSwatch) =>
    [
      ...Object.entries(TASK_STATUS_LOOK).map(([s, l]) => `${varName('task', s)}:${l.color[mode]};`),
      ...Object.entries(PROJECT_STATUS_LOOK).map(([s, l]) => `${varName('project', s)}:${l.color[mode]};`),
    ].join('');
  return `:root{${decls('light')}}html.dark{${decls('dark')}}`;
}
