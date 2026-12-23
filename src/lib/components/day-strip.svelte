<script lang="ts">
  import { app } from '#lib/state/app.svelte.js';
  import { i18n, t } from '#lib/i18n/index.svelte.js';
  import { addDays, daysBetween, startOfWeek } from '#lib/domain/algorithms/week.js';
  import type { IsoDate } from '#lib/domain/models/common.js';

  let {
    selected = $bindable(),
    allowFuture = true
  }: { selected: IsoDate; allowFuture?: boolean } = $props();

  let days = $derived.by(() => {
    const start = startOfWeek(app.today);
    const results = new Map(app.dayResults(1).map((day) => [day.date, day.outcome]));
    return Array.from({ length: 7 }, (_, index) => {
      const date = addDays(start, index);
      return {
        date,
        future: daysBetween(app.today, date) > 0,
        isToday: date === app.today,
        active: app.activityLogs.some((log) => log.completedDate === date),
        outcome: results.get(date) ?? null
      };
    });
  });
</script>

<div class="grid grid-cols-7 gap-1" role="group" aria-label={t('plan.days')}>
  {#each days as day (day.date)}
    <button
      type="button"
      disabled={!allowFuture && day.future}
      aria-pressed={selected === day.date}
      aria-label={`${i18n.date(day.date, { weekday: 'long', day: 'numeric', month: 'long' })}${day.outcome === 'met' ? ` · ${t('plan.dayMet')}` : ''}`}
      class="flex min-h-16 flex-col items-center justify-center rounded-xl text-sm transition-colors disabled:opacity-40 {selected === day.date
        ? 'bg-primary text-primary-foreground'
        : day.isToday
          ? 'bg-primary/10 text-foreground'
          : day.future
            ? 'border border-dashed border-border/80 bg-muted/30 text-muted-foreground hover:bg-muted/60 hover:text-foreground'
            : 'bg-muted/60 text-foreground hover:bg-muted'}"
      onclick={() => (selected = day.date)}
    >
      <span class="text-[11px] opacity-80">{i18n.date(day.date, { weekday: 'short' })}</span>
      <span class="font-semibold tabular-nums">{i18n.date(day.date, { day: 'numeric' })}</span>
      <span
        class="mt-0.5 size-1.5 rounded-full {day.outcome === 'met'
          ? selected === day.date
            ? 'bg-primary-foreground'
            : 'bg-moss'
          : day.active
            ? selected === day.date
              ? 'bg-primary-foreground/70'
              : 'bg-primary/60'
            : 'bg-transparent'}"
        aria-hidden="true"
      ></span>
    </button>
  {/each}
</div>
