<script lang="ts">
  import { onMount } from 'svelte';
  import { app } from '#lib/state/app.svelte.js';
  import { i18n, t } from '#lib/i18n/index.svelte.js';
  import ProgressRing from '#lib/components/progress-ring.svelte';
  import StreakCalendar from '#lib/components/streak-calendar.svelte';
  import { CATEGORY_COLOR_META, buildCategoryColorMap } from '#lib/presentation/category-color.js';
  import { categoryBalance, dailyCompletion, weekWeights } from '#lib/presentation/dashboard.js';
  import { startOfWeek } from '#lib/domain/algorithms/week.js';
  import { ArrowRight, Flame, Trophy } from '@lucide/svelte';

  let thisWeek = $derived(startOfWeek(app.today));

  onMount(() => {
    if (app.weekStart !== thisWeek) void app.setWeek(thisWeek);
  });
  let pool = $derived(app.weekStart === thisWeek ? app.entriesWithTask() : []);
  let weights = $derived(weekWeights(pool));
  let progress = $derived(
    weights.plannedWeight === 0 ? 0 : (weights.doneWeight / weights.plannedWeight) * 100
  );
  let pace = $derived(app.weeklyPace);
  let streak = $derived(app.streak);
  let daily = $derived(dailyCompletion(app.activityLogs, thisWeek));
  let maxDaily = $derived(Math.max(1, ...daily.map((day) => day.count)));
  let balances = $derived(
    categoryBalance(app.categories, app.topics, app.tasks, pool.map((item) => item.entry))
  );
  let colors = $derived(buildCategoryColorMap(app.categories));
</script>

<svelte:head><title>{t('nav.dashboard')} · Neurelium</title></svelte:head>

<div class="space-y-4">
  <h1 class="text-2xl font-semibold tracking-tight">{t('nav.dashboard')}</h1>

  <section class="grid grid-cols-2 gap-3">
    <div class="rounded-2xl border bg-card p-4">
      <p class="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Flame class="size-3.5 text-amber-600" aria-hidden="true" />{t('streak.current')}
      </p>
      <p class="mt-1 text-3xl font-semibold tabular-nums">{streak.current}</p>
      <p class="text-xs text-muted-foreground">{t('streak.days', { n: streak.current })}</p>
    </div>
    <div class="rounded-2xl border bg-card p-4">
      <p class="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Trophy class="size-3.5 text-primary" aria-hidden="true" />{t('streak.longest')}
      </p>
      <p class="mt-1 text-3xl font-semibold tabular-nums">{streak.longest}</p>
      <p class="text-xs text-muted-foreground">{t('streak.days', { n: streak.longest })}</p>
    </div>
  </section>

  <section class="rounded-2xl border bg-card p-4" aria-labelledby="streak-title">
    <h2 id="streak-title" class="mb-3 text-sm font-semibold">{t('streak.calendar')}</h2>
    <StreakCalendar />
  </section>

  <section class="flex items-center gap-4 rounded-2xl border bg-card p-4" aria-label={t('plan.progress')}>
    <ProgressRing value={progress} size={72} label={t('plan.progressLabel', { n: Math.round(progress) })} />
    <div class="text-sm">
      <p class="font-semibold">{t('plan.weekDone', { n: Math.round(progress) })}</p>
      {#if pace !== null}
        <p class="text-muted-foreground">
          {t('plan.target', { n: pace.targetPercent })} ·
          {pace.status === 'on-track' ? t('pace.onTrack') : t('pace.behind', { n: pace.gapPercent })}
        </p>
      {/if}
      <p class="text-xs text-muted-foreground">
        {t('dashboard.dailyTarget', { n: app.workspace?.dailyTargetPercent ?? 15 })}
      </p>
    </div>
  </section>

  <section class="grid gap-4 lg:grid-cols-2">
    <div class="rounded-2xl border bg-card p-4">
      <h2 class="text-sm font-semibold">{t('dashboard.daily')}</h2>
      <div
        class="mt-4 flex h-28 items-end gap-1.5"
        role="img"
        aria-label={daily.map((day) => `${i18n.date(day.date, { weekday: 'short' })} ${day.count}`).join(', ')}
      >
        {#each daily as day (day.date)}
          <div class="flex h-full flex-1 flex-col items-center justify-end gap-1">
            <span class="text-[11px] font-medium tabular-nums">{day.count}</span>
            <div
              class="w-full rounded-t-md {day.count === 0 ? 'bg-muted' : 'bg-primary'}"
              style:height={day.count === 0 ? '4px' : `${Math.max(8, (day.count / maxDaily) * 100)}%`}
            ></div>
          </div>
        {/each}
      </div>
      <div class="mt-2 grid grid-cols-7 gap-1.5 text-center text-[11px] text-muted-foreground">
        {#each daily as day (day.date)}<span>{i18n.date(day.date, { weekday: 'short' })}</span>{/each}
      </div>
    </div>

    <div class="rounded-2xl border bg-card p-4">
      <h2 class="text-sm font-semibold">{t('dashboard.balance')}</h2>
      {#if balances.length > 0}
        <div class="mt-4 space-y-3">
          {#each balances as item (item.category.id)}
            {@const percent = item.plannedWeight === 0 ? 0 : Math.round((item.completedWeight / item.plannedWeight) * 100)}
            {@const key = colors.get(item.category.id)}
            <div>
              <div class="flex items-baseline justify-between gap-2 text-xs">
                <span class="flex min-w-0 items-center gap-1 font-medium">
                  {#if item.category.icon !== null}<span aria-hidden="true">{item.category.icon}</span>{/if}
                  <span class="truncate">{item.category.name}</span>
                </span>
                <span class="shrink-0 tabular-nums text-muted-foreground">
                  {item.completedWeight} / {item.plannedWeight}
                </span>
              </div>
              <div
                class="mt-1.5 h-2 overflow-hidden rounded-full bg-muted"
                role="img"
                aria-label={t('dashboard.balanceItem', { name: item.category.name, n: percent })}
              >
                <div
                  class="h-full rounded-full {(key === undefined ? CATEGORY_COLOR_META.amber : CATEGORY_COLOR_META[key]).barClass}"
                  style:width={`${percent}%`}
                ></div>
              </div>
            </div>
          {/each}
        </div>
      {:else}
        <p class="mt-4 text-sm text-muted-foreground">{t('dashboard.balanceEmpty')}</p>
      {/if}
    </div>
  </section>

  <a
    href="/logs"
    class="flex min-h-12 items-center justify-between rounded-2xl border bg-card px-4 text-sm font-medium hover:bg-muted/50"
  >
    {t('dashboard.allActivity')}
    <ArrowRight class="size-4 text-muted-foreground" aria-hidden="true" />
  </a>
</div>
