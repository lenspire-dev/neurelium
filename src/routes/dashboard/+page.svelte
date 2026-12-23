<script lang="ts">
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { app } from '#lib/state/app.svelte.js';
  import { i18n, t } from '#lib/i18n/index.svelte.js';
  import PageHeader from '#lib/components/page-header.svelte';
  import WeekShell from '#lib/components/week-shell.svelte';
  import StreakCalendar from '#lib/components/streak-calendar.svelte';
  import ExamSimulatorCard from '#lib/components/exam-simulator-card.svelte';
  import { Button } from '#lib/components/ui/button/index.js';
  import { buildMilestonesIcs, buildWeeklyMarkdownSummary } from '#lib/presentation/export-ics.js';
  import { resolveEstimatedMinutes } from '#lib/domain/algorithms/capacity.js';
  import { CATEGORY_COLOR_META, buildCategoryColorMap } from '#lib/presentation/category-color.js';
  import {
    categoryBalance,
    categoryFocusMinutes,
    dailyCompletion,
    dailyFocusMinutes,
    weekWeights
  } from '#lib/presentation/dashboard.js';
  import { startOfWeek } from '#lib/domain/algorithms/week.js';
  import { formatPercent, formatTimestamp } from '#lib/presentation/format.js';
  import { ArrowRight, Calendar, FileText, Flame, NotebookPen, Timer, Trophy, Users } from '@lucide/svelte';

  let thisWeek = $derived(startOfWeek(app.today));

  onMount(() => {
    if (app.weekStart !== thisWeek) void app.setWeek(thisWeek);
    void app.loadLearnerSummaries();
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
  let focusDaily = $derived(dailyFocusMinutes(app.activityLogs, thisWeek));
  let focusTotal = $derived(focusDaily.reduce((sum, day) => sum + day.minutes, 0));
  let maxFocusDaily = $derived(Math.max(1, ...focusDaily.map((day) => day.minutes)));
  let focusByCategory = $derived(
    categoryFocusMinutes(app.categories, app.topics, app.tasks, app.activityLogs, thisWeek)
  );
  let balances = $derived(
    categoryBalance(app.categories, app.topics, app.tasks, pool.map((item) => item.entry))
  );
  let colors = $derived(buildCategoryColorMap(app.categories));

  let nearestMilestone = $derived.by(() => {
    const active = app.milestones
      .filter((m) => m.dueDate >= app.today && m.status !== 'achieved' && m.status !== 'archived')
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    const target = active[0];
    if (target === undefined) return null;
    const progressItem = app.milestoneProgress.find((p) => p.milestoneId === target.id);
    const missingIds = progressItem?.missingTaskIds ?? [];
    const missingTasks = app.tasks.filter((task) => missingIds.includes(task.id));
    const remainingMinutes = missingTasks.reduce(
      (sum, task) => sum + resolveEstimatedMinutes(task),
      0
    );
    return {
      title: target.title,
      dueDate: target.dueDate,
      remainingTasksCount: missingTasks.length,
      remainingMinutes
    };
  });

  function downloadTextFile(filename: string, content: string, mime: string) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
  }

  function exportIcs() {
    const ics = buildMilestonesIcs(app.milestones, app.tasks, app.weekEntries);
    downloadTextFile(`neurelium-${thisWeek}.ics`, ics, 'text/calendar;charset=utf-8');
  }

  function exportWeeklyMarkdown() {
    const completedTitles = pool
      .filter((item) => item.entry.status === 'done')
      .map((item) => item.task.title);
    const md = buildWeeklyMarkdownSummary({
      weekStart: thisWeek,
      completedCount: completedTitles.length,
      totalCount: pool.length,
      focusMinutes: focusTotal,
      streak: streak.current,
      completedTitles
    });
    downloadTextFile(`neurelium-hafta-${thisWeek}.md`, md, 'text/markdown;charset=utf-8');
  }

  async function openLearnerWorkspace(workspaceId: string) {
    if (app.workspace?.id !== workspaceId) {
      await app.selectWorkspace(workspaceId);
    }
    await goto('/');
  }
</script>

<svelte:head><title>{t('nav.dashboard')} · Neurelium</title></svelte:head>

<div class="space-y-4">
  <div class="flex flex-wrap items-center justify-between gap-2">
    <PageHeader title={t('nav.dashboard')} />
    <div class="flex items-center gap-1.5">
      <Button type="button" variant="outline" size="sm" class="h-8 rounded-xl text-xs" onclick={exportIcs}>
        <Calendar class="size-3.5" aria-hidden="true" />
        {t('v3.exportIcs')}
      </Button>
      <Button type="button" variant="outline" size="sm" class="h-8 rounded-xl text-xs" onclick={exportWeeklyMarkdown}>
        <FileText class="size-3.5" aria-hidden="true" />
        {t('v3.exportMarkdown')}
      </Button>
    </div>
  </div>

  {#if nearestMilestone !== null}
    <ExamSimulatorCard
      milestoneTitle={nearestMilestone.title}
      dueDate={nearestMilestone.dueDate}
      remainingTasksCount={nearestMilestone.remainingTasksCount}
      remainingMinutes={nearestMilestone.remainingMinutes}
      currentDailyMinutes={Math.max(30, Math.round(focusTotal / 7) || (app.workspace?.dailyCapacityWeekday ?? 90))}
    />
  {/if}

  <div class="grid gap-4 lg:grid-cols-2">
    <section class="flex items-center gap-4 surface p-4" aria-label={t('plan.progress')}>
      <WeekShell size={96} />
      <div class="min-w-0 text-sm">
        <p class="font-heading text-3xl font-bold leading-none tabular-nums">{formatPercent(progress)}</p>
        {#if pace !== null}
          <p class="mt-1 font-bold">
            {pace.status === 'on-track' ? t('pace.onTrack') : t('pace.behind', { n: pace.gapPercent })}
          </p>
          <p class="text-muted-foreground">{t('plan.target', { n: pace.targetPercent })}</p>
        {/if}
        <p class="text-xs text-muted-foreground">
          {t('dashboard.dailyTarget', { n: app.workspace?.dailyTargetPercent ?? 15 })}
        </p>
      </div>
    </section>

    <section class="grid grid-cols-2 items-center divide-x surface p-4">
      <div class="pr-4">
        <p class="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Flame class="size-3.5 text-shell" aria-hidden="true" />{t('streak.current')}
        </p>
        <p class="mt-1 font-heading text-2xl font-bold tabular-nums">{t('streak.days', { n: streak.current })}</p>
      </div>
      <div class="pl-4">
        <p class="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Trophy class="size-3.5 text-primary" aria-hidden="true" />{t('streak.longest')}
        </p>
        <p class="mt-1 font-heading text-2xl font-bold tabular-nums">{t('streak.days', { n: streak.longest })}</p>
      </div>
    </section>
  </div>

  <div class="grid gap-4 lg:grid-cols-[auto_minmax(0,1fr)]">
    <section class="surface p-4" aria-labelledby="streak-title">
      <h2 id="streak-title" class="mb-3 text-sm font-semibold">{t('streak.calendar')}</h2>
      <StreakCalendar />
    </section>

    <div class="surface p-4">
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
  </div>

  <div class="surface p-4">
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

  <div class="surface p-4">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <h2 class="flex items-center gap-1.5 text-sm font-semibold">
        <Timer class="size-4 text-primary" aria-hidden="true" />
        {t('dashboard.focusTitle')}
      </h2>
      <span class="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-primary">
        {t('dashboard.focusTotal', { n: focusTotal })}
      </span>
    </div>

    {#if focusTotal === 0}
      <p class="mt-3 text-sm text-muted-foreground">{t('dashboard.focusEmpty')}</p>
    {:else}
      <div class="mt-4 grid gap-5 lg:grid-cols-2">
        <div>
          <div
            class="flex h-28 items-end gap-1.5"
            role="img"
            aria-label={focusDaily.map((day) => `${i18n.date(day.date, { weekday: 'short' })} ${t('timer.minutesShort', { n: day.minutes })}`).join(', ')}
          >
            {#each focusDaily as day (day.date)}
              <div class="flex h-full flex-1 flex-col items-center justify-end gap-1">
                <span class="text-[11px] font-medium tabular-nums">
                  {day.minutes > 0 ? day.minutes : ''}
                </span>
                <div
                  class="w-full rounded-t-md {day.minutes === 0 ? 'bg-muted' : 'bg-moss'}"
                  style:height={day.minutes === 0 ? '4px' : `${Math.max(8, (day.minutes / maxFocusDaily) * 100)}%`}
                ></div>
              </div>
            {/each}
          </div>
          <div class="mt-2 grid grid-cols-7 gap-1.5 text-center text-[11px] text-muted-foreground">
            {#each focusDaily as day (day.date)}<span>{i18n.date(day.date, { weekday: 'short' })}</span>{/each}
          </div>
        </div>

        {#if focusByCategory.length > 0}
          <div class="space-y-3">
            <p class="text-xs font-medium text-muted-foreground">{t('dashboard.focusByCategory')}</p>
            {#each focusByCategory as item (item.category.id)}
              {@const share = focusTotal === 0 ? 0 : Math.round((item.minutes / focusTotal) * 100)}
              {@const key = colors.get(item.category.id)}
              <div>
                <div class="flex items-baseline justify-between gap-2 text-xs">
                  <span class="flex min-w-0 items-center gap-1 font-medium">
                    {#if item.category.icon !== null}<span aria-hidden="true">{item.category.icon}</span>{/if}
                    <span class="truncate">{item.category.name}</span>
                  </span>
                  <span class="shrink-0 tabular-nums text-muted-foreground">
                    {t('timer.minutesShort', { n: item.minutes })}
                  </span>
                </div>
                <div class="mt-1.5 h-2 overflow-hidden rounded-full bg-muted">
                  <div
                    class="h-full rounded-full {(key === undefined ? CATEGORY_COLOR_META.amber : CATEGORY_COLOR_META[key]).barClass}"
                    style:width={`${share}%`}
                  ></div>
                </div>
              </div>
            {/each}
          </div>
        {/if}
      </div>
    {/if}
  </div>

  {#if app.learnerSummaries.length > 0 || app.learnerSummariesLoading}
    <section class="space-y-3" aria-labelledby="learners-title">
      <div class="flex items-center justify-between gap-2">
        <div>
          <h2 id="learners-title" class="flex items-center gap-1.5 text-sm font-semibold">
            <Users class="size-4 text-primary" aria-hidden="true" />
            {t('learners.title')}
          </h2>
          <p class="text-xs text-muted-foreground">{t('learners.subtitle')}</p>
        </div>
      </div>

      {#if app.learnerSummariesLoading && app.learnerSummaries.length === 0}
        <p class="surface p-4 text-sm text-muted-foreground">{t('learners.loading')}</p>
      {:else}
        <div class="grid gap-3 sm:grid-cols-2">
          {#each app.learnerSummaries as summary (summary.workspaceId)}
            <button
              type="button"
              class="surface flex flex-col gap-3 p-4 text-left transition-colors hover:bg-muted/40"
              onclick={() => openLearnerWorkspace(summary.workspaceId)}
            >
              <div class="flex w-full items-start justify-between gap-2">
                <div class="min-w-0">
                  <p class="truncate text-sm font-bold">
                    {summary.learnerNames.length > 0 ? summary.learnerNames.join(', ') : summary.workspaceName}
                  </p>
                  <p class="truncate text-xs text-muted-foreground">{summary.workspaceName}</p>
                </div>
                <span class="shrink-0 font-heading text-lg font-bold tabular-nums">
                  {formatPercent(summary.progressPercent)}
                </span>
              </div>

              <div class="h-2 w-full overflow-hidden rounded-full bg-muted">
                <div
                  class="h-full rounded-full {summary.paceStatus === 'behind' ? 'bg-shell' : 'bg-primary'}"
                  style:width={`${Math.min(100, Math.max(0, summary.progressPercent))}%`}
                ></div>
              </div>

              <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
                {#if summary.paceStatus === 'on-track'}
                  <span class="rounded-full bg-primary/10 px-2 py-0.5 font-semibold text-primary">
                    {t('pace.onTrack')}
                  </span>
                {:else if summary.paceStatus === 'behind'}
                  <span class="rounded-full bg-shell-muted px-2 py-0.5 font-semibold text-shell-foreground dark:text-shell">
                    {t('pace.behind', { n: summary.gapPercent })}
                  </span>
                {:else}
                  <span class="text-muted-foreground">{t('plan.target', { n: summary.targetPercent })}</span>
                {/if}
                <span class="text-muted-foreground">
                  {summary.lastActivityAt
                    ? t('learners.lastActivity', { date: formatTimestamp(summary.lastActivityAt) })
                    : t('learners.noActivity')}
                </span>
              </div>

              {#if summary.recentNotes.length > 0}
                <div class="w-full space-y-1.5 border-t pt-2.5">
                  <p class="text-[11px] font-medium text-muted-foreground">{t('learners.recentNotes')}</p>
                  {#each summary.recentNotes.slice(0, 3) as item, idx (`${summary.workspaceId}-${idx}`)}
                    <p class="flex items-start gap-1.5 text-xs text-muted-foreground">
                      <NotebookPen class="mt-0.5 size-3 shrink-0" aria-hidden="true" />
                      <span class="min-w-0 flex-1 line-clamp-1">
                        <span class="font-medium text-foreground">{item.taskName}:</span> “{item.note}”
                      </span>
                    </p>
                  {/each}
                </div>
              {/if}

              <span class="mt-auto inline-flex items-center gap-1 text-xs font-medium text-primary">
                {t('learners.openWorkspace')}
                <ArrowRight class="size-3.5" aria-hidden="true" />
              </span>
            </button>
          {/each}
        </div>
      {/if}
    </section>
  {/if}

  <a
    href="/logs"
    class="flex min-h-12 items-center justify-between surface px-4 text-sm font-medium hover:bg-muted/50"
  >
    {t('dashboard.allActivity')}
    <ArrowRight class="size-4 text-muted-foreground" aria-hidden="true" />
  </a>
</div>
