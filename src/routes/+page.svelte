<script lang="ts">
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { app } from '#lib/state/app.svelte.js';
  import { v3Prefs } from '#lib/state/v3-preferences.svelte.js';
  import { toast } from '#lib/state/toast.svelte.js';
  import { timer } from '#lib/state/timer.svelte.js';
  import { i18n, t } from '#lib/i18n/index.svelte.js';
  import TurtleCard from '#lib/components/turtle-card.svelte';
  import WeekShell from '#lib/components/week-shell.svelte';
  import MilestoneAlert from '#lib/components/milestone-alert.svelte';
  import WeekCloseCard from '#lib/components/week-close-card.svelte';
  import DayStrip from '#lib/components/day-strip.svelte';
  import PoolTaskRow from '#lib/components/pool-task-row.svelte';
  import NotePrompt from '#lib/components/note-prompt.svelte';
  import OnboardingWizard from '#lib/components/onboarding-wizard.svelte';
  import DailyCheckinCard from '#lib/components/daily-checkin-card.svelte';
  import RescuePlanSheet from '#lib/components/rescue-plan-sheet.svelte';
  import CommandPalette from '#lib/components/command-palette.svelte';
  import { Button } from '#lib/components/ui/button/index.js';
  import { Input } from '#lib/components/ui/input/index.js';
  import { endOfWeek, startOfWeek } from '#lib/domain/algorithms/week.js';
  import { parseQuickTaskLines } from '#lib/domain/algorithms/quick-tasks.js';
  import {
    dailyBudgetMinutes,
    filterLowEnergyTasks,
    isRestOrHoliday,
    resolveEstimatedMinutes
  } from '#lib/domain/algorithms/capacity.js';
  import { getStarterTemplates } from '#lib/presentation/starter-templates.js';
  import { DEFAULT_WEIGHT_GRADE } from '#lib/domain/models/weight.js';
  import { weekWeights } from '#lib/presentation/dashboard.js';
  import type { IsoDate } from '#lib/domain/models/common.js';
  import { formatPercent } from '#lib/presentation/format.js';
  import { taskDisplayName } from '#lib/presentation/task-display.js';
  import {
    BatteryLow,
    Calendar,
    Clock,
    LifeBuoy,
    NotebookPen,
    Plus,
    RefreshCw,
    Search,
    Timer
  } from '@lucide/svelte';

  let selectedDay = $state<IsoDate>(app.today);
  let prompt = $state<{ entryId: string; taskName: string } | null>(null);
  let inlineTask = $state('');
  let inlineSubmitting = $state(false);
  let inlineAdded = $state(false);
  let rescueOpen = $state(false);
  let paletteOpen = $state(false);

  onMount(() => {
    const current = startOfWeek(app.today);
    if (app.weekStart !== current) void app.setWeek(current);
    const onPalette = () => {
      paletteOpen = true;
    };
    window.addEventListener('neurelium:command-palette', onPalette);
    return () => window.removeEventListener('neurelium:command-palette', onPalette);
  });

  $effect(() => {
    const weekStart = startOfWeek(app.today);
    const weekEnd = endOfWeek(weekStart);
    if (selectedDay < weekStart || selectedDay > weekEnd) selectedDay = app.today;
  });

  let showOnboarding = $derived(
    app.categories.length === 0 &&
      app.tasks.length === 0 &&
      !v3Prefs.onboardingDismissed &&
      app.canEditPlan
  );
  let isEveningHour = $derived(new Date().getHours() >= 20);
  let showCheckin = $derived(
    !showOnboarding &&
      (isEveningHour
        ? v3Prefs.eveningCheckinDate !== app.today
        : v3Prefs.morningCheckinDate !== app.today)
  );
  let todayLogs = $derived(app.logsOnDate(app.today));
  let todayFocusMinutes = $derived(
    todayLogs.reduce((sum, log) => sum + (log.durationMinutes ?? 0), 0)
  );

  let pool = $derived(app.entriesWithTask());
  let pace = $derived(app.weeklyPace);
  let weights = $derived(weekWeights(pool));
  let progress = $derived(
    weights.plannedWeight === 0 ? 0 : (weights.doneWeight / weights.plannedWeight) * 100
  );
  let primaryId = $derived(app.recommendation.primary?.task.id ?? null);
  let alternatives = $derived(app.recommendation.alternatives);
  let alternativeIds = $derived(new Set(alternatives.map((item) => item.task.id)));
  let lowEnergyTaskIds = $derived(
    v3Prefs.lowEnergyMode
      ? new Set(filterLowEnergyTasks(pool.map((item) => item.task)).map((task) => task.id))
      : null
  );
  let alternativeItems = $derived(
    alternatives.flatMap((alt) => {
      const poolItem = pool.find(
        (item) => item.task.id === alt.task.id && item.entry.status !== 'done'
      );
      if (poolItem === undefined) return [];
      if (lowEnergyTaskIds !== null && lowEnergyTaskIds.size > 0 && !lowEnergyTaskIds.has(poolItem.task.id)) {
        return [];
      }
      return [poolItem];
    })
  );
  let openItems = $derived(
    pool.filter(
      (item) =>
        item.entry.status !== 'done' &&
        item.task.id !== primaryId &&
        !alternativeIds.has(item.task.id) &&
        (lowEnergyTaskIds === null || lowEnergyTaskIds.size === 0 || lowEnergyTaskIds.has(item.task.id))
    )
  );
  let doneItems = $derived(pool.filter((item) => item.entry.status === 'done'));
  let overdueCount = $derived(
    pool.filter(
      (item) =>
        item.entry.status !== 'done' &&
        item.entry.plannedDate != null &&
        item.entry.plannedDate < app.today
    ).length
  );
  let openTotalMinutes = $derived(
    pool
      .filter((item) => item.entry.status !== 'done')
      .reduce((sum, item) => sum + resolveEstimatedMinutes(item.task), 0)
  );
  let capacityConfig = $derived({
    weekdayMinutes: app.workspace?.dailyCapacityWeekday ?? 120,
    weekendMinutes: app.workspace?.dailyCapacityWeekend ?? 180,
    ...(app.workspace?.restDays !== undefined ? { restWeekdays: app.workspace.restDays } : {}),
    ...(app.workspace?.holidayDates !== undefined ? { holidayDates: app.workspace.holidayDates } : {})
  });
  let todayIsRestDay = $derived(isRestOrHoliday(app.today, capacityConfig));
  let todayBudgetMinutes = $derived(dailyBudgetMinutes(app.today, capacityConfig));
  let overloadedMinutes = $derived(Math.max(0, openTotalMinutes - todayBudgetMinutes));
  let capacityOverloaded = $derived(
    !todayIsRestDay && todayBudgetMinutes > 0 && openTotalMinutes > todayBudgetMinutes
  );
  let capacityPercent = $derived(
    todayBudgetMinutes > 0 ? Math.min(100, Math.round((openTotalMinutes / todayBudgetMinutes) * 100)) : 100
  );
  let dueReviewTasks = $derived(app.dueReviewTasks);
  let currentWeekEntryByTaskId = $derived(
    new Map(app.weekEntries.map((entry) => [entry.taskId, entry]))
  );
  let futureDayItems = $derived(
    selectedDay > app.today
      ? pool.filter((item) => item.entry.plannedDate === selectedDay)
      : []
  );
  let dayLogs = $derived(app.logsOnDate(selectedDay));
  let daysMet = $derived(app.dayResults(1).filter((day) => day.outcome === 'met').length);

  async function handleApplyOnboarding(
    templateId: string,
    examTitle?: string,
    examDate?: string,
    dailyPercent?: number,
    dailyCapacityMinutes?: number,
    restDays?: readonly (0 | 1 | 2 | 3 | 4 | 5 | 6)[]
  ) {
    if (dailyPercent !== undefined || dailyCapacityMinutes !== undefined || (restDays !== undefined && restDays.length > 0)) {
      await app.updateWorkspaceSettings({
        ...(dailyPercent !== undefined ? { dailyTargetPercent: dailyPercent } : {}),
        ...(dailyCapacityMinutes !== undefined
          ? {
              dailyCapacityWeekday: dailyCapacityMinutes,
              dailyCapacityWeekend: Math.min(720, Math.round(dailyCapacityMinutes * 1.5))
            }
          : {}),
        ...(restDays !== undefined && restDays.length > 0 ? { restDays } : {})
      });
    }
    if (templateId !== 'blank') {
      const tpl = getStarterTemplates(i18n.locale).find((item) => item.id === templateId);
      if (tpl !== undefined) {
        await app.importCategoryTree(tpl.category);
      }
    }
    if (examTitle && examDate && app.categories.length > 0) {
      const firstCat = app.categories[0];
      if (firstCat !== undefined) {
        await app.addMilestone({
          title: examTitle,
          scope: { kind: 'category', categoryId: firstCat.id },
          targetPercentage: 100,
          dueDate: examDate as IsoDate
        });
      }
    }
    v3Prefs.setOnboardingDismissed(true);
    toast.show(i18n.locale === 'en' ? 'Study plan is ready!' : 'Çalışma planın hazır!', 'success');
  }

  async function handleRescueRedistribute() {
    const candidates = openItems.slice(Math.ceil(openItems.length / 2));
    for (const item of candidates) {
      await app.removeEntry(item.entry.id);
    }
    rescueOpen = false;
    toast.show(
      i18n.locale === 'en'
        ? `Lightened this week by ${candidates.length} tasks.`
        : `Bu hafta ${candidates.length} görev hafifletildi.`,
      'success'
    );
  }

  function handleRescueMicroGoal() {
    v3Prefs.setLowEnergyMode(true);
    rescueOpen = false;
    toast.show(
      i18n.locale === 'en' ? 'Low-energy mode enabled.' : 'Düşük enerji modu açıldı — bugün 1 küçük adım yeter.',
      'info'
    );
  }

  async function handleTakeRestDay() {
    rescueOpen = false;
    const ok = await app.toggleTodayRestDay();
    if (ok) {
      toast.show(
        i18n.locale === 'en'
          ? 'Rest day updated. Recharge guilt-free!'
          : 'Bugün dinlenme günü olarak güncellendi.',
        'info'
      );
    }
  }

  async function handleQuickCapture(title: string) {
    await app.quickAddTasks({ lines: [title], weight: DEFAULT_WEIGHT_GRADE, addToWeek: true });
    toast.show(i18n.locale === 'en' ? 'Added to this week.' : 'Haftalık plana eklendi.', 'success');
  }

  function logTitle(log: { taskId: string; taskName: string | null }): string {
    const task = app.tasks.find((item) => item.id === log.taskId);
    return task === undefined
      ? (log.taskName ?? t('logs.deletedTask'))
      : taskDisplayName(task, app.topicForTask(task));
  }

  function completed(entryId: string, taskName: string) {
    prompt = { entryId, taskName };
  }

  async function submitInlineQuickAdd(event: SubmitEvent) {
    event.preventDefault();
    const raw = inlineTask.trim();
    if (raw === '' || inlineSubmitting || app.busy) return;
    const drafts = parseQuickTaskLines(raw);
    if (drafts.length === 0) return;
    inlineSubmitting = true;
    inlineAdded = false;
    try {
      const validTopicId =
        app.lastTopicId !== '' && app.topics.some((topic) => topic.id === app.lastTopicId)
          ? app.lastTopicId
          : undefined;
      const count = await app.quickAddTasks({
        ...(validTopicId !== undefined ? { topicId: validTopicId } : {}),
        lines: [raw],
        weight: DEFAULT_WEIGHT_GRADE,
        addToWeek: true
      });
      if (count > 0 && app.error === null) {
        inlineTask = '';
        inlineAdded = true;
      }
    } finally {
      inlineSubmitting = false;
    }
  }
</script>

<svelte:head><title>{t('nav.plan')} · Neurelium</title></svelte:head>

<div class="mx-auto max-w-3xl space-y-4">
  <header class="flex flex-wrap items-end justify-between gap-2">
    <div>
      <p class="text-xs font-medium text-muted-foreground">{t('plan.today')}</p>
      <h1 class="text-3xl font-bold leading-tight tracking-tight">
        {i18n.date(app.today, { weekday: 'long', day: 'numeric', month: 'long' })}
      </h1>
    </div>
    <div class="flex flex-wrap items-center gap-1.5">
      <div
        class="inline-flex h-8 items-center rounded-full border bg-card p-0.5 text-xs"
        role="group"
        aria-label={i18n.locale === 'en' ? 'Recommendation strategy' : 'Öneri stratejisi'}
      >
        <button
          type="button"
          class="h-7 rounded-full px-2.5 font-medium transition-colors {v3Prefs.recommendationStrategy === 'balanced'
            ? 'bg-primary text-primary-foreground'
            : 'text-muted-foreground hover:text-foreground'}"
          onclick={() => v3Prefs.setRecommendationStrategy('balanced')}
        >
          {i18n.locale === 'en' ? 'Balanced' : 'Dengeli'}
        </button>
        <button
          type="button"
          class="h-7 rounded-full px-2.5 font-medium transition-colors {v3Prefs.recommendationStrategy === 'deadline'
            ? 'bg-primary text-primary-foreground'
            : 'text-muted-foreground hover:text-foreground'}"
          onclick={() => v3Prefs.setRecommendationStrategy('deadline')}
        >
          {i18n.locale === 'en' ? 'Urgent Goal' : 'Acil Hedef'}
        </button>
      </div>
      <Button
        type="button"
        variant={v3Prefs.lowEnergyMode ? 'default' : 'outline'}
        size="sm"
        class="h-8 rounded-full px-3 text-xs"
        onclick={() => v3Prefs.setLowEnergyMode(!v3Prefs.lowEnergyMode)}
      >
        <BatteryLow class="size-3.5" aria-hidden="true" />
        {t('v3.lowEnergy')}
      </Button>
      {#if openItems.length > 0 || pace?.status === 'behind'}
        <Button
          type="button"
          variant="outline"
          size="sm"
          class="h-8 rounded-full px-3 text-xs"
          onclick={() => (rescueOpen = true)}
        >
          <LifeBuoy class="size-3.5" aria-hidden="true" />
          {t('v3.rescuePlan')}
        </Button>
      {/if}
      <Button
        type="button"
        variant="ghost"
        size="sm"
        class="hidden h-8 rounded-full px-2.5 text-xs text-muted-foreground sm:inline-flex"
        onclick={() => (paletteOpen = true)}
      >
        <Search class="size-3.5" aria-hidden="true" />
        Ctrl+K
      </Button>
    </div>
  </header>

  {#if showOnboarding}
    <OnboardingWizard
      onApplyTemplate={handleApplyOnboarding}
      onSkip={() => v3Prefs.setOnboardingDismissed(true)}
      busy={app.busy}
    />
  {/if}

  {#if showCheckin}
    <DailyCheckinCard
      mode={isEveningHour ? 'evening' : 'morning'}
      completedCount={todayLogs.length}
      focusMinutes={todayFocusMinutes}
      lowEnergyMode={v3Prefs.lowEnergyMode}
      onSelectEnergy={(level) => {
        v3Prefs.recordMorningCheckin(app.today, level);
      }}
      onToggleLowEnergy={() => v3Prefs.setLowEnergyMode(!v3Prefs.lowEnergyMode)}
      onDismiss={() => {
        if (isEveningHour) v3Prefs.recordEveningCheckin(app.today);
        else v3Prefs.recordMorningCheckin(app.today, v3Prefs.dailyEnergyLevel ?? 'normal');
      }}
    />
  {/if}

  <TurtleCard oncompleted={completed} />

  {#if pool.length > 0}
    <section class="flex items-center gap-4" aria-label={t('plan.progress')}>
      <WeekShell size={124} />
      <div class="min-w-0 flex-1 text-sm">
        <p class="font-heading text-3xl font-bold leading-none tabular-nums">{formatPercent(progress)}</p>
        <p class="mt-1 font-bold">{t('weekShell.daysMet', { n: daysMet })}</p>
        {#if pace !== null}
          <p class="text-muted-foreground">
            {t('plan.target', { n: pace.targetPercent })} ·
            {#if pace.status === 'on-track'}
              <span class="font-medium text-primary">{t('pace.onTrack')}</span>
            {:else}
              <span class="font-medium text-shell-foreground dark:text-shell">{t('pace.behind', { n: pace.gapPercent })}</span>
            {/if}
          </p>
        {/if}
      </div>
    </section>
  {/if}

  {#if openTotalMinutes > 0}
    <section
      class="surface-sm space-y-2 px-3.5 py-2.5"
      aria-label={i18n.locale === 'en' ? 'Daily capacity' : 'Günlük kapasite'}
    >
      <div class="flex items-center justify-between gap-2 text-xs">
        <span class="inline-flex items-center gap-1.5 font-semibold text-foreground">
          <Clock class="size-3.5 text-primary" aria-hidden="true" />
          {i18n.locale === 'en' ? 'Daily Capacity' : 'Günlük Kapasite'}
        </span>
        <span class="tabular-nums text-muted-foreground">
          {#if todayIsRestDay}
            <span class="font-medium text-amber-700 dark:text-amber-300">
              {i18n.locale === 'en'
                ? `Rest day · ${openTotalMinutes}m open`
                : `Dinlenme günü · ${openTotalMinutes} dk açık`}
            </span>
          {:else}
            <span class="font-semibold text-foreground">{openTotalMinutes}</span> / {todayBudgetMinutes}
            {i18n.locale === 'en' ? 'm' : 'dk'}
            {#if capacityOverloaded}
              <span class="ml-1.5 rounded-full bg-amber-500/15 px-2 py-0.5 font-semibold text-amber-700 dark:text-amber-300">
                +{overloadedMinutes} {i18n.locale === 'en' ? 'm over' : 'dk fazla'}
              </span>
            {:else}
              <span class="ml-1.5 text-primary">
                · {Math.max(0, todayBudgetMinutes - openTotalMinutes)} {i18n.locale === 'en' ? 'm left' : 'dk boş'}
              </span>
            {/if}
          {/if}
        </span>
      </div>
      <div class="h-1.5 w-full overflow-hidden rounded-full bg-muted">
        <div
          class="h-full rounded-full transition-all {capacityOverloaded || todayIsRestDay
            ? 'bg-amber-500'
            : 'bg-primary'}"
          style="width: {capacityPercent}%"
        ></div>
      </div>
      {#if capacityOverloaded}
        <p class="text-[11px] text-amber-700 dark:text-amber-300">
          {i18n.locale === 'en'
            ? 'Remaining load exceeds your daily budget — you can lighten it with Rescue Plan.'
            : 'Kalan yük günlük bütçeni aşıyor — istersen Planı Kurtar ile hafifletebilirsin.'}
        </p>
      {/if}
    </section>
  {/if}

  <MilestoneAlert />
  <WeekCloseCard />

  <DayStrip bind:selected={selectedDay} />

  {#if selectedDay === app.today && app.canEditPlan}
    <form class="space-y-1.5" onsubmit={submitInlineQuickAdd}>
      <div class="flex items-center gap-2 surface-sm p-1.5">
        <Input
          bind:value={inlineTask}
          placeholder={t('plan.quickAddPlaceholder')}
          aria-label={t('plan.quickAddLabel')}
          class="h-10 flex-1 border-0 bg-transparent shadow-none focus-visible:ring-0"
          maxlength={160}
          disabled={inlineSubmitting || app.busy}
          oninput={() => (inlineAdded = false)}
        />
        <Button
          type="submit"
          size="sm"
          class="h-10 shrink-0 rounded-xl px-3.5"
          disabled={inlineSubmitting || app.busy || inlineTask.trim() === ''}
        >
          <Plus class="size-4" />
          {t('plan.quickAddButton')}
        </Button>
      </div>
      {#if inlineAdded}
        <p class="px-1 text-xs font-medium text-primary" role="status">{t('plan.quickAddAdded')}</p>
      {/if}
    </form>
  {/if}

  {#if selectedDay === app.today}
    {#if dueReviewTasks.length > 0}
      <section
        class="surface space-y-2.5 p-3.5"
        aria-labelledby="due-reviews-title"
      >
        <div class="flex items-center justify-between gap-2">
          <h2 id="due-reviews-title" class="flex items-center gap-1.5 text-sm font-semibold">
            <RefreshCw class="size-3.5 text-primary" aria-hidden="true" />
            {i18n.locale === 'en'
              ? 'Due for Review Today (Spaced Repetition)'
              : 'Bugün Tekrar Zamanı (Aralıklı Tekrar)'}
          </h2>
          <span class="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-primary">
            {dueReviewTasks.length}
          </span>
        </div>
        <ul class="space-y-1.5">
          {#each dueReviewTasks as task (task.id)}
            {@const displayName = taskDisplayName(task, app.topicForTask(task))}
            {@const weekEntry = currentWeekEntryByTaskId.get(task.id) ?? null}
            <li class="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card/70 px-3 py-2">
              <div class="min-w-0 flex-1">
                <p class="truncate text-sm font-medium">{displayName}</p>
                {#if task.srIntervalDays != null && task.srIntervalDays > 0}
                  <p class="text-[11px] text-muted-foreground">
                    {i18n.locale === 'en'
                      ? `${task.srIntervalDays}-day interval`
                      : `${task.srIntervalDays} günlük tekrar aralığı`}
                  </p>
                {/if}
              </div>
              <div class="flex shrink-0 items-center gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  class="h-8 rounded-full px-2.5 text-xs"
                  onclick={() =>
                    timer.openForTask({
                      id: task.id,
                      title: displayName,
                      entryId: weekEntry?.id ?? null
                    })}
                >
                  <Timer class="size-3.5" aria-hidden="true" />
                  {i18n.locale === 'en' ? 'Focus' : 'Odaklan'}
                </Button>
                {#if weekEntry === null && app.canEditPlan}
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    class="h-8 rounded-full px-2.5 text-xs"
                    disabled={app.busy}
                    onclick={async () => {
                      const ok = await app.addTaskToCurrentWeek(task.id);
                      if (ok) {
                        toast.show(
                          i18n.locale === 'en' ? 'Added to this week.' : 'Bu haftaya eklendi.',
                          'success'
                        );
                      }
                    }}
                  >
                    <Plus class="size-3.5" aria-hidden="true" />
                    {i18n.locale === 'en' ? 'Add to Week' : 'Bu Haftaya Ekle'}
                  </Button>
                {/if}
              </div>
            </li>
          {/each}
        </ul>
      </section>
    {/if}
    {#if alternativeItems.length > 0}
      <section aria-labelledby="alternatives-title">
        <h2 id="alternatives-title" class="mb-2 text-sm font-semibold text-muted-foreground">
          {t('plan.alternatives')}
        </h2>
        <ul class="space-y-2">
          {#each alternativeItems as item (item.entry.id)}
            <PoolTaskRow entry={item.entry} task={item.task} oncompleted={completed} />
          {/each}
        </ul>
      </section>
    {/if}
    {#if openItems.length > 0}
      <section aria-labelledby="open-title">
        <h2 id="open-title" class="mb-2 text-sm font-semibold text-muted-foreground">
          {t('plan.openThisWeek', { n: openItems.length })}
        </h2>
        <ul class="space-y-2">
          {#each openItems as item (item.entry.id)}
            <PoolTaskRow entry={item.entry} task={item.task} oncompleted={completed} />
          {/each}
        </ul>
      </section>
    {/if}
    {#if doneItems.length > 0}
      <section aria-labelledby="done-title">
        <h2 id="done-title" class="mb-2 text-sm font-semibold text-muted-foreground">
          {t('plan.doneThisWeek', { n: doneItems.length })}
        </h2>
        <ul class="space-y-2">
          {#each doneItems as item (item.entry.id)}
            <PoolTaskRow entry={item.entry} task={item.task} />
          {/each}
        </ul>
      </section>
    {/if}
  {:else if selectedDay > app.today}
    <section class="surface p-4" aria-labelledby="future-day-title">
      <div class="flex items-center justify-between gap-2">
        <h2 id="future-day-title" class="flex items-center gap-2 font-semibold">
          <Calendar class="size-4 text-primary" aria-hidden="true" />
          {i18n.date(selectedDay, { weekday: 'long', day: 'numeric', month: 'long' })}
        </h2>
        {#if futureDayItems.length > 0}
          <span class="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold tabular-nums text-primary">
            {futureDayItems.length}
          </span>
        {/if}
      </div>
      {#if futureDayItems.length === 0}
        <p class="mt-2 text-sm text-muted-foreground">
          {i18n.locale === 'en'
            ? 'No tasks scheduled for this day yet. You can plan tasks for future days to balance your week.'
            : 'Bu gün için henüz planlanmış görev yok. Görevleri ileri günlere planlayarak haftanı dengeleyebilirsin.'}
        </p>
      {:else}
        <ul class="mt-3 space-y-2">
          {#each futureDayItems as item (item.entry.id)}
            <PoolTaskRow entry={item.entry} task={item.task} oncompleted={completed} />
          {/each}
        </ul>
      {/if}
    </section>
  {:else}
    <section class="surface p-4" aria-labelledby="day-title">
      <h2 id="day-title" class="font-semibold">
        {i18n.date(selectedDay, { weekday: 'long', day: 'numeric', month: 'long' })}
      </h2>
      {#if dayLogs.length === 0}
        <p class="mt-2 text-sm text-muted-foreground">{t('plan.nothingThatDay')}</p>
      {:else}
        <ul class="mt-2 divide-y">
          {#each dayLogs as log (log.id)}
            <li class="py-2 text-sm">
              <div class="flex items-start justify-between gap-2">
                <p class="font-medium">{logTitle(log)}</p>
                {#if log.durationMinutes != null && log.durationMinutes > 0}
                  <span class="inline-flex shrink-0 items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-primary">
                    <Timer class="size-3" aria-hidden="true" />
                    {t('timer.minutesShort', { n: log.durationMinutes })}
                  </span>
                {/if}
              </div>
              <p class="text-xs text-muted-foreground">{log.categoryName ?? ''}</p>
              {#if log.note}
                <p class="mt-1 flex gap-1.5 text-xs text-muted-foreground">
                  <NotebookPen class="mt-0.5 size-3 shrink-0" aria-hidden="true" />“{log.note}”
                </p>
              {/if}
            </li>
          {/each}
        </ul>
      {/if}
    </section>
  {/if}
</div>

{#if prompt !== null}
  {#key prompt.entryId}
    <NotePrompt entryId={prompt.entryId} taskName={prompt.taskName} onclose={() => (prompt = null)} />
  {/key}
{/if}

<RescuePlanSheet
  open={rescueOpen}
  overdueCount={overdueCount}
  overloadedMinutes={overloadedMinutes}
  onClose={() => (rescueOpen = false)}
  onRedistribute={handleRescueRedistribute}
  onMicroGoal={handleRescueMicroGoal}
  onTakeRestDay={handleTakeRestDay}
/>

<CommandPalette
  open={paletteOpen}
  tasks={app.tasks}
  topics={app.topics}
  categories={app.categories}
  onClose={() => (paletteOpen = false)}
  onQuickCapture={handleQuickCapture}
  onSelectTask={() => void goto('/tasks?tab=hierarchy')}
  onOpenFocus={() => timer.openFree()}
  onNavigate={(path) => void goto(path)}
/>
