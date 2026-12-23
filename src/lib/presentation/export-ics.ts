import type { IsoDate } from '../domain/models/common';
import type { Milestone } from '../domain/models/analytics';
import type { Task } from '../domain/models/hierarchy';
import type { WeeklyPoolEntry } from '../domain/models/planning';

export type ExportableMilestone = Pick<Milestone, 'id' | 'title' | 'dueDate' | 'targetPercentage'>;
export type ExportableTask = Pick<Task, 'id' | 'title'>;
export type ExportableEntry = Pick<WeeklyPoolEntry, 'id' | 'taskId' | 'status'> & {
  readonly plannedDate?: IsoDate | null;
};

export interface WeeklyMarkdownSummaryInput {
  readonly weekStart: IsoDate;
  readonly completedCount: number;
  readonly totalCount: number;
  readonly focusMinutes: number;
  readonly streak: number;
  readonly completedTitles: readonly string[];
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Escapes text per RFC 5545 section 3.3.11. */
function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

/** Converts YYYY-MM-DD to YYYYMMDD, or returns null if invalid. */
function toCompactDate(isoDate: string): string | null {
  if (!ISO_DATE_RE.test(isoDate)) return null;
  const [y, m, d] = isoDate.split('-').map(Number);
  if (y === undefined || m === undefined || d === undefined) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== m - 1 ||
    dt.getUTCDate() !== d
  ) {
    return null;
  }
  return isoDate.replace(/-/g, '');
}

/** Returns YYYYMMDD for the calendar day immediately following `isoDate` (RFC 5545 all-day DTEND). */
function nextCompactDate(isoDate: string): string | null {
  if (toCompactDate(isoDate) === null) return null;
  const [y, m, d] = isoDate.split('-').map(Number);
  const next = new Date(Date.UTC(y!, m! - 1, d! + 1));
  const yy = String(next.getUTCFullYear()).padStart(4, '0');
  const mm = String(next.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(next.getUTCDate()).padStart(2, '0');
  return `${yy}${mm}${dd}`;
}

/** Folds long content lines at 75 characters using CRLF + single space per RFC 5545 section 3.1. */
function foldLine(line: string): string {
  if (line.length <= 75) return line;
  const chunks: string[] = [line.slice(0, 75)];
  let pos = 75;
  while (pos < line.length) {
    chunks.push(' ' + line.slice(pos, pos + 74));
    pos += 74;
  }
  return chunks.join('\r\n');
}

/**
 * Builds a valid RFC 5545 `.ics` VCALENDAR string containing all-day VEVENTs
 * for milestones (`dueDate`) and planned weekly entries (`plannedDate`).
 */
export function buildMilestonesIcs(
  milestones: readonly ExportableMilestone[],
  tasks?: readonly ExportableTask[],
  entries?: readonly ExportableEntry[]
): string {
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Neurelium//Study Planner//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH'
  ];

  for (const milestone of milestones) {
    const start = toCompactDate(milestone.dueDate);
    const end = nextCompactDate(milestone.dueDate);
    if (start === null || end === null) continue;

    const target = Math.max(0, Math.min(100, Math.round(milestone.targetPercentage)));
    lines.push(
      'BEGIN:VEVENT',
      `UID:milestone-${escapeIcsText(String(milestone.id))}@neurelium.app`,
      `DTSTAMP:${start}T000000Z`,
      `DTSTART;VALUE=DATE:${start}`,
      `DTEND;VALUE=DATE:${end}`,
      `SUMMARY:${escapeIcsText(milestone.title)}`,
      `DESCRIPTION:${escapeIcsText(`Target completion: ${target}%`)}`,
      'CATEGORIES:MILESTONE',
      'END:VEVENT'
    );
  }

  if (entries !== undefined && entries.length > 0) {
    const taskTitleById = new Map<string, string>();
    if (tasks !== undefined) {
      for (const task of tasks) {
        taskTitleById.set(String(task.id), task.title);
      }
    }

    for (const entry of entries) {
      const planned = entry.plannedDate;
      if (planned === null || planned === undefined) continue;
      const start = toCompactDate(planned);
      const end = nextCompactDate(planned);
      if (start === null || end === null) continue;

      const title = taskTitleById.get(String(entry.taskId)) ?? String(entry.taskId);
      const icsStatus = entry.status === 'done' ? 'COMPLETED' : 'CONFIRMED';

      lines.push(
        'BEGIN:VEVENT',
        `UID:entry-${escapeIcsText(String(entry.id))}@neurelium.app`,
        `DTSTAMP:${start}T000000Z`,
        `DTSTART;VALUE=DATE:${start}`,
        `DTEND;VALUE=DATE:${end}`,
        `SUMMARY:${escapeIcsText(title)}`,
        `STATUS:${icsStatus}`,
        'CATEGORIES:STUDY',
        'END:VEVENT'
      );
    }
  }

  lines.push('END:VCALENDAR');
  return lines.map(foldLine).join('\r\n') + '\r\n';
}

function formatDurationMinutes(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  const hours = Math.floor(safe / 60);
  const rem = safe % 60;
  if (hours === 0) return `${safe} min`;
  if (rem === 0) return `${hours}h (${safe} min)`;
  return `${hours}h ${rem}m (${safe} min)`;
}

/**
 * Generates a clean Markdown weekly study journal summary.
 */
export function buildWeeklyMarkdownSummary({
  weekStart,
  completedCount,
  totalCount,
  focusMinutes,
  streak,
  completedTitles
}: WeeklyMarkdownSummaryInput): string {
  const safeCompleted = Math.max(0, Math.round(completedCount));
  const safeTotal = Math.max(0, Math.round(totalCount));
  const percent = safeTotal > 0 ? Math.min(100, Math.round((safeCompleted / safeTotal) * 100)) : 0;
  const safeStreak = Math.max(0, Math.round(streak));

  const lines: string[] = [
    `# Weekly Study Summary (${weekStart})`,
    '',
    '## Overview',
    '',
    `- **Completed tasks:** ${safeCompleted}/${safeTotal} (${percent}%)`,
    `- **Focus time:** ${formatDurationMinutes(focusMinutes)}`,
    `- **Current streak:** ${safeStreak} ${safeStreak === 1 ? 'day' : 'days'}`,
    '',
    '## Completed Tasks',
    ''
  ];

  const cleanedTitles = completedTitles.map((title) => title.trim()).filter((title) => title.length > 0);
  if (cleanedTitles.length === 0) {
    lines.push('_No completed tasks recorded this week._');
  } else {
    for (const title of cleanedTitles) {
      lines.push(`- [x] ${title}`);
    }
  }

  lines.push('');
  return lines.join('\n');
}
