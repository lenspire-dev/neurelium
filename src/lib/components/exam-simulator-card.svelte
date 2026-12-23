<script lang="ts">
  import { i18n } from '#lib/i18n/index.svelte.js';
  import { Button } from '#lib/components/ui/button/index.js';
  import { Calendar, Gauge, RotateCcw, Target } from '@lucide/svelte';

  let {
    milestoneTitle,
    dueDate,
    remainingTasksCount,
    remainingMinutes,
    currentDailyMinutes
  }: {
    milestoneTitle: string;
    dueDate: string;
    remainingTasksCount: number;
    remainingMinutes: number;
    currentDailyMinutes: number;
  } = $props();

  const tr = (trText: string, enText: string) => (i18n.locale === 'en' ? enText : trText);

  const clampSlider = (minutes: number) =>
    Math.min(360, Math.max(15, Math.round((Number.isFinite(minutes) && minutes > 0 ? minutes : 60) / 15) * 15));

  const MS_PER_DAY = 86_400_000;

  function todayUtcIso(): string {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function addDaysIso(isoDate: string, days: number): string {
    const ms = Date.parse(`${isoDate}T00:00:00Z`) + days * MS_PER_DAY;
    return new Date(ms).toISOString().slice(0, 10);
  }

  function diffCalendarDays(fromIso: string, toIso: string): number {
    return Math.round((Date.parse(`${toIso}T00:00:00Z`) - Date.parse(`${fromIso}T00:00:00Z`)) / MS_PER_DAY);
  }

  let initialDaily = $derived(clampSlider(currentDailyMinutes));
  let sliderMinutes = $state<number | null>(null);
  let simulatedDailyMinutes = $derived(sliderMinutes ?? initialDaily);
  let isCustomized = $derived(sliderMinutes !== null && sliderMinutes !== initialDaily);

  let todayIso = $derived(todayUtcIso());
  let safeRemainingMinutes = $derived(Math.max(0, remainingMinutes));
  let daysNeeded = $derived(
    safeRemainingMinutes <= 0 ? 0 : Math.ceil(safeRemainingMinutes / Math.max(1, simulatedDailyMinutes))
  );
  let projectedDate = $derived(addDaysIso(todayIso, daysNeeded));
  let marginDays = $derived(diffCalendarDays(projectedDate, dueDate));
  let daysUntilDue = $derived(Math.max(1, diffCalendarDays(todayIso, dueDate)));
  let recommendedDailyMinutes = $derived(
    safeRemainingMinutes <= 0 ? 0 : Math.ceil(safeRemainingMinutes / daysUntilDue)
  );

  function formatDuration(minutes: number): string {
    const hrs = Math.floor(minutes / 60);
    const rem = minutes % 60;
    if (hrs === 0) return tr(`${rem} dk`, `${rem}m`);
    if (rem === 0) return tr(`${hrs} sa`, `${hrs}h`);
    return tr(`${hrs} sa ${rem} dk`, `${hrs}h ${rem}m`);
  }

  let formattedDueDate = $derived(
    i18n.date(dueDate, { day: 'numeric', month: 'short', year: 'numeric' })
  );
  let formattedProjectedDate = $derived(
    i18n.date(projectedDate, { day: 'numeric', month: 'short', year: 'numeric' })
  );
</script>

<section class="surface p-4 sm:p-5" aria-labelledby="exam-simulator-title">
  <div class="flex items-start justify-between gap-3">
    <div class="flex items-center gap-2.5 min-w-0">
      <span class="grid size-9 shrink-0 place-items-center rounded-xl bg-primary/12 text-primary" aria-hidden="true">
        <Gauge class="size-4" />
      </span>
      <div class="min-w-0">
        <p class="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
          {tr('Hedef Simülatörü', 'Goal Simulator')}
        </p>
        <h3 id="exam-simulator-title" class="truncate font-heading text-base font-bold">
          {milestoneTitle}
        </h3>
      </div>
    </div>
    {#if isCustomized}
      <Button
        type="button"
        variant="ghost"
        size="sm"
        class="h-8 shrink-0 text-xs text-muted-foreground"
        onclick={() => (sliderMinutes = null)}
      >
        <RotateCcw class="size-3.5" />
        {tr('Sıfırla', 'Reset')}
      </Button>
    {/if}
  </div>

  <div class="mt-4 space-y-2">
    <div class="flex items-baseline justify-between gap-2 text-sm">
      <label for="exam-sim-slider" class="text-muted-foreground">
        {tr('Günlük çalışma süresi', 'Daily study time')}
      </label>
      <span class="font-heading text-lg font-bold tabular-nums text-primary">
        {simulatedDailyMinutes} {tr('dk/gün', 'min/day')}
        <span class="text-xs font-medium text-muted-foreground">({formatDuration(simulatedDailyMinutes)})</span>
      </span>
    </div>
    <input
      id="exam-sim-slider"
      type="range"
      min={15}
      max={360}
      step={15}
      value={simulatedDailyMinutes}
      oninput={(event) => {
        sliderMinutes = Number((event.currentTarget as HTMLInputElement).value);
      }}
      class="h-2 w-full cursor-pointer appearance-none rounded-full bg-muted accent-primary"
    />
    <div class="flex justify-between text-[11px] text-muted-foreground tabular-nums">
      <span>15 {tr('dk', 'm')}</span>
      <span>90 {tr('dk', 'm')}</span>
      <span>180 {tr('dk', 'm')}</span>
      <span>360 {tr('dk', 'm')}</span>
    </div>
  </div>

  <div
    class="mt-4 rounded-xl px-3.5 py-3 text-sm font-medium {marginDays > 0
      ? 'bg-moss/12 text-moss'
      : marginDays === 0
        ? 'bg-primary/12 text-primary'
        : 'bg-destructive/10 text-destructive'}"
    role="status"
  >
    {#if safeRemainingMinutes <= 0}
      {tr('Kalan süre yok — hedefin tamamlanmış görünüyor!', 'No remaining work — your target looks complete!')}
    {:else if marginDays > 0}
      {tr(
        `Hedef tarihten ${marginDays} gün önce yetişirsin.`,
        `You will finish ${marginDays} ${marginDays === 1 ? 'day' : 'days'} ahead of schedule.`
      )}
    {:else if marginDays === 0}
      {tr('Tam hedef tarihte yetişirsin.', 'You will finish right on your target date.')}
    {:else}
      {tr(
        `Hedef tarihten ${Math.abs(marginDays)} gün sonra yetişirsin.`,
        `You would finish ${Math.abs(marginDays)} ${Math.abs(marginDays) === 1 ? 'day' : 'days'} after your target date.`
      )}
      {#if recommendedDailyMinutes > 0}
        <span class="mt-0.5 block text-xs opacity-90">
          {tr(
            `Zamanında yetişmek için günde ~${recommendedDailyMinutes} dk gerekir.`,
            `Aim for ~${recommendedDailyMinutes} min/day to finish on time.`
          )}
        </span>
      {/if}
    {/if}
  </div>

  <dl class="mt-3 grid grid-cols-3 gap-2 text-xs">
    <div class="rounded-xl bg-muted/50 p-2.5">
      <dt class="flex items-center gap-1 text-muted-foreground">
        <Calendar class="size-3" />
        {tr('Tahmini Bitiş', 'Projected')}
      </dt>
      <dd class="mt-0.5 font-semibold tabular-nums">{formattedProjectedDate}</dd>
    </div>
    <div class="rounded-xl bg-muted/50 p-2.5">
      <dt class="flex items-center gap-1 text-muted-foreground">
        <Target class="size-3" />
        {tr('Hedef Tarih', 'Due Date')}
      </dt>
      <dd class="mt-0.5 font-semibold tabular-nums">{formattedDueDate}</dd>
    </div>
    <div class="rounded-xl bg-muted/50 p-2.5">
      <dt class="text-muted-foreground">{tr('Kalan İş', 'Remaining')}</dt>
      <dd class="mt-0.5 font-semibold tabular-nums">
        {remainingTasksCount} {tr('görev', 'tasks')} · {formatDuration(safeRemainingMinutes)}
      </dd>
    </div>
  </dl>
</section>
