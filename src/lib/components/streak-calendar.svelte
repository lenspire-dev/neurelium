<script lang="ts">
  import { app } from '#lib/state/app.svelte.js';
  import { i18n, t } from '#lib/i18n/index.svelte.js';
  import { addDays, previousWeekStart, startOfWeek } from '#lib/domain/algorithms/week.js';
  import type { DayOutcome } from '#lib/domain/algorithms/streak.js';

  const WEEKS = 8;

  let weeks = $derived.by(() => {
    const outcomes = new Map(app.dayResults(WEEKS).map((day) => [day.date, day.outcome]));
    let start = startOfWeek(app.today);
    for (let index = 1; index < WEEKS; index += 1) start = previousWeekStart(start);
    return Array.from({ length: WEEKS }, (_, week) => {
      const weekStart = addDays(start, week * 7);
      return Array.from({ length: 7 }, (_, day) => {
        const date = addDays(weekStart, day);
        return { date, outcome: (outcomes.get(date) ?? 'future') as DayOutcome | 'future' };
      });
    });
  });

  const tone: Record<DayOutcome | 'future', string> = {
    met: 'bg-emerald-500',
    missed: 'bg-primary/25',
    pending: 'bg-amber-400/70',
    skip: 'bg-muted',
    future: 'bg-transparent border border-dashed border-border'
  };
</script>

<div class="space-y-2">
  <div class="grid grid-cols-[auto_repeat(7,minmax(0,1fr))] gap-1 text-[10px] text-muted-foreground">
    <span></span>
    {#each weeks[0] ?? [] as day (day.date)}
      <span class="text-center">{i18n.date(day.date, { weekday: 'narrow' })}</span>
    {/each}
    {#each weeks as week (week[0]?.date)}
      <span class="pr-1 text-right tabular-nums">{i18n.date(week[0]?.date ?? app.today, { day: 'numeric', month: 'short' })}</span>
      {#each week as day (day.date)}
        <span
          class="aspect-square rounded-[5px] {tone[day.outcome]}"
          title={`${i18n.date(day.date, { day: 'numeric', month: 'long' })}: ${t(`streak.outcome.${day.outcome}`)}`}
        ></span>
      {/each}
    {/each}
  </div>
  <div class="flex flex-wrap gap-3 text-xs text-muted-foreground">
    <span class="flex items-center gap-1"><span class="size-2.5 rounded-sm bg-emerald-500"></span>{t('streak.outcome.met')}</span>
    <span class="flex items-center gap-1"><span class="size-2.5 rounded-sm bg-primary/25"></span>{t('streak.outcome.missed')}</span>
    <span class="flex items-center gap-1"><span class="size-2.5 rounded-sm bg-muted"></span>{t('streak.outcome.skip')}</span>
  </div>
</div>
