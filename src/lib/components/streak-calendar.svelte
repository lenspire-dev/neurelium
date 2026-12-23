<script lang="ts">
  import { app } from '#lib/state/app.svelte.js';
  import { i18n, t } from '#lib/i18n/index.svelte.js';
  import { calendarWeeks, type CalendarOutcome } from '#lib/presentation/streak-calendar.js';

  const WEEKS = 8;

  let weeks = $derived(calendarWeeks(app.today, app.dayResults(WEEKS), WEEKS));
  // Any Monday-first week names the rows.
  let weekdays = $derived(weeks[0]?.days.map((day) => day.date) ?? []);

  const tone: Record<CalendarOutcome, string> = {
    met: 'bg-moss',
    missed: 'bg-destructive/30',
    pending: 'bg-shell/50',
    skip: 'ring-1 ring-inset ring-border',
    rest: 'bg-primary/20',
    frozen: 'bg-sky-500/30',
    future: 'border border-dashed border-border'
  };
  const LEGEND: readonly CalendarOutcome[] = ['met', 'missed', 'pending', 'skip'];
</script>

<div class="flex flex-wrap items-end gap-x-6 gap-y-3">
  <div class="max-w-full overflow-x-auto pb-1">
    <div class="flex w-fit gap-1 text-[11px] text-muted-foreground">
      <div class="flex flex-col gap-1 pr-1" aria-hidden="true">
        <span class="h-4"></span>
        {#each weekdays as date (date)}
          <span class="flex h-6 items-center">{i18n.date(date, { weekday: 'short' })}</span>
        {/each}
      </div>
      {#each weeks as week (week.start)}
        <div class="flex w-6 flex-col gap-1">
          <span class="h-4 whitespace-nowrap leading-4">
            {week.monthDate === null ? '' : i18n.date(week.monthDate, { month: 'short' })}
          </span>
          {#each week.days as day (day.date)}
            {@const label = `${i18n.date(day.date, { day: 'numeric', month: 'long' })}: ${t(`streak.outcome.${day.outcome}`)}`}
            <span
              class="size-6 rounded-[5px] {tone[day.outcome]} {day.isToday ? 'ring-2 ring-primary' : ''}"
              role="img"
              aria-label={label}
              title={label}
            ></span>
          {/each}
        </div>
      {/each}
    </div>
  </div>
  <ul class="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
    {#each LEGEND as outcome (outcome)}
      <li class="flex items-center gap-1.5">
        <span class="size-3 rounded-[3px] {tone[outcome]}" aria-hidden="true"></span>{t(`streak.outcome.${outcome}`)}
      </li>
    {/each}
  </ul>
</div>
