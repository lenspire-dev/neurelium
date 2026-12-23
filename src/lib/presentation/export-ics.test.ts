import { describe, expect, test } from 'bun:test';
import {
  asMilestoneId,
  asTaskId,
  asWeeklyPoolEntryId
} from '../domain/models/identifiers';
import {
  buildMilestonesIcs,
  buildWeeklyMarkdownSummary,
  type ExportableEntry,
  type ExportableMilestone,
  type ExportableTask
} from './export-ics';

describe('buildMilestonesIcs', () => {
  test('generates a valid empty VCALENDAR with CRLF endings when given no items', () => {
    const ics = buildMilestonesIcs([]);
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(ics).toContain('VERSION:2.0\r\n');
    expect(ics).toContain('PRODID:-//Neurelium//Study Planner//EN\r\n');
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(ics).not.toContain('BEGIN:VEVENT');
  });

  test('exports milestones as all-day VEVENTs with exclusive next-day DTEND', () => {
    const milestones: ExportableMilestone[] = [
      {
        id: asMilestoneId('ms-1'),
        title: 'YKS Deneme Hedefi',
        dueDate: '2026-06-30',
        targetPercentage: 85
      }
    ];

    const ics = buildMilestonesIcs(milestones);
    expect(ics).toContain('BEGIN:VEVENT\r\n');
    expect(ics).toContain('UID:milestone-ms-1@neurelium.app\r\n');
    expect(ics).toContain('DTSTAMP:20260630T000000Z\r\n');
    expect(ics).toContain('DTSTART;VALUE=DATE:20260630\r\n');
    expect(ics).toContain('DTEND;VALUE=DATE:20260701\r\n');
    expect(ics).toContain('SUMMARY:YKS Deneme Hedefi\r\n');
    expect(ics).toContain('DESCRIPTION:Target completion: 85%\r\n');
    expect(ics).toContain('CATEGORIES:MILESTONE\r\n');
    expect(ics).toContain('END:VEVENT\r\n');
  });

  test('escapes RFC 5545 special characters in titles', () => {
    const milestones: ExportableMilestone[] = [
      {
        id: asMilestoneId('ms-esc'),
        title: 'Math, Physics; Bio\\Chem\nNotes',
        dueDate: '2026-03-15',
        targetPercentage: 100
      }
    ];

    const ics = buildMilestonesIcs(milestones);
    expect(ics).toContain('SUMMARY:Math\\, Physics\\; Bio\\\\Chem\\nNotes\r\n');
  });

  test('exports planned entries using task titles and skips entries without plannedDate', () => {
    const tasks: ExportableTask[] = [
      { id: asTaskId('t-1'), title: 'Türev 20 soru çöz' },
      { id: asTaskId('t-2'), title: 'Paragraf denemesi' }
    ];
    const entries: ExportableEntry[] = [
      {
        id: asWeeklyPoolEntryId('e-1'),
        taskId: asTaskId('t-1'),
        status: 'todo',
        plannedDate: '2026-05-10'
      },
      {
        id: asWeeklyPoolEntryId('e-2'),
        taskId: asTaskId('t-2'),
        status: 'done',
        plannedDate: '2026-05-11'
      },
      {
        id: asWeeklyPoolEntryId('e-3'),
        taskId: asTaskId('t-1'),
        status: 'todo',
        plannedDate: null
      },
      {
        id: asWeeklyPoolEntryId('e-4'),
        taskId: asTaskId('t-1'),
        status: 'todo'
      }
    ];

    const ics = buildMilestonesIcs([], tasks, entries);
    expect(ics).toContain('UID:entry-e-1@neurelium.app\r\n');
    expect(ics).toContain('DTSTART;VALUE=DATE:20260510\r\n');
    expect(ics).toContain('DTEND;VALUE=DATE:20260511\r\n');
    expect(ics).toContain('SUMMARY:Türev 20 soru çöz\r\n');
    expect(ics).toContain('STATUS:CONFIRMED\r\n');

    expect(ics).toContain('UID:entry-e-2@neurelium.app\r\n');
    expect(ics).toContain('DTSTART;VALUE=DATE:20260511\r\n');
    expect(ics).toContain('DTEND;VALUE=DATE:20260512\r\n');
    expect(ics).toContain('SUMMARY:Paragraf denemesi\r\n');
    expect(ics).toContain('STATUS:COMPLETED\r\n');

    expect(ics).not.toContain('UID:entry-e-3@neurelium.app');
    expect(ics).not.toContain('UID:entry-e-4@neurelium.app');
  });

  test('falls back to taskId when matching task is not provided and skips invalid dates', () => {
    const milestones: ExportableMilestone[] = [
      {
        id: asMilestoneId('ms-bad'),
        title: 'Invalid Date',
        dueDate: '2026-02-31',
        targetPercentage: 50
      }
    ];
    const entries: ExportableEntry[] = [
      {
        id: asWeeklyPoolEntryId('e-fallback'),
        taskId: asTaskId('task-xyz'),
        status: 'in_progress',
        plannedDate: '2026-12-31'
      }
    ];

    const ics = buildMilestonesIcs(milestones, [], entries);
    expect(ics).not.toContain('ms-bad');
    expect(ics).toContain('UID:entry-e-fallback@neurelium.app\r\n');
    expect(ics).toContain('DTSTART;VALUE=DATE:20261231\r\n');
    expect(ics).toContain('DTEND;VALUE=DATE:20270101\r\n');
    expect(ics).toContain('SUMMARY:task-xyz\r\n');
  });

  test('folds lines longer than 75 characters per RFC 5545', () => {
    const longTitle = 'A'.repeat(90);
    const ics = buildMilestonesIcs([
      {
        id: asMilestoneId('ms-long'),
        title: longTitle,
        dueDate: '2026-04-01',
        targetPercentage: 50
      }
    ]);

    const rawLines = ics.split('\r\n').filter((line) => line.length > 0);
    for (const line of rawLines) {
      expect(line.length).toBeLessThanOrEqual(75);
    }
    const unfolded = ics.replace(/\r\n /g, '');
    expect(unfolded).toContain(`SUMMARY:${longTitle}\r\n`);
  });
});

describe('buildWeeklyMarkdownSummary', () => {
  test('renders overview stats and completed task checklist', () => {
    const md = buildWeeklyMarkdownSummary({
      weekStart: '2026-05-04',
      completedCount: 6,
      totalCount: 8,
      focusMinutes: 145,
      streak: 5,
      completedTitles: ['Limit konu özeti', 'Türev 20 soru', 'Paragraf denemesi']
    });

    expect(md).toContain('# Weekly Study Summary (2026-05-04)');
    expect(md).toContain('- **Completed tasks:** 6/8 (75%)');
    expect(md).toContain('- **Focus time:** 2h 25m (145 min)');
    expect(md).toContain('- **Current streak:** 5 days');
    expect(md).toContain('- [x] Limit konu özeti');
    expect(md).toContain('- [x] Türev 20 soru');
    expect(md).toContain('- [x] Paragraf denemesi');
  });

  test('handles zero totals, single-day streak, and empty titles gracefully', () => {
    const md = buildWeeklyMarkdownSummary({
      weekStart: '2026-05-11',
      completedCount: 0,
      totalCount: 0,
      focusMinutes: 40,
      streak: 1,
      completedTitles: ['   ', '']
    });

    expect(md).toContain('- **Completed tasks:** 0/0 (0%)');
    expect(md).toContain('- **Focus time:** 40 min');
    expect(md).toContain('- **Current streak:** 1 day');
    expect(md).toContain('_No completed tasks recorded this week._');
  });
});
