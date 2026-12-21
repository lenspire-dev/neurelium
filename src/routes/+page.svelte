<script lang="ts">
  import { onMount } from 'svelte';
  import { app } from '#lib/state/app.svelte.js';
  import { i18n, t } from '#lib/i18n/index.svelte.js';
  import TurtleCard from '#lib/components/turtle-card.svelte';
  import WeekShell from '#lib/components/week-shell.svelte';
  import MilestoneAlert from '#lib/components/milestone-alert.svelte';
  import WeekCloseCard from '#lib/components/week-close-card.svelte';
  import DayStrip from '#lib/components/day-strip.svelte';
  import PoolTaskRow from '#lib/components/pool-task-row.svelte';
  import NotePrompt from '#lib/components/note-prompt.svelte';
  import { Button } from '#lib/components/ui/button/index.js';
  import { Input } from '#lib/components/ui/input/index.js';
  import { startOfWeek } from '#lib/domain/algorithms/week.js';
  import { parseQuickTaskLines } from '#lib/domain/algorithms/quick-tasks.js';
  import { DEFAULT_WEIGHT_GRADE } from '#lib/domain/models/weight.js';
  import { weekWeights } from '#lib/presentation/dashboard.js';
  import type { IsoDate } from '#lib/domain/models/common.js';
  import { formatPercent } from '#lib/presentation/format.js';
  import { taskDisplayName } from '#lib/presentation/task-display.js';
  import { NotebookPen, Plus, Timer } from '@lucide/svelte';

  let selectedDay = $state<IsoDate>(app.today);
  let prompt = $state<{ entryId: string; taskName: string } | null>(null);
  let inlineTask = $state('');
  let inlineSubmitting = $state(false);
  let inlineAdded = $state(false);

  onMount(() => {
    const current = startOfWeek(app.today);
    if (app.weekStart !== current) void app.setWeek(current);
  });

  $effect(() => {
    if (selectedDay > app.today || selectedDay < startOfWeek(app.today)) selectedDay = app.today;
  });

  let pool = $derived(app.entriesWithTask());
  let pace = $derived(app.weeklyPace);
  let weights = $derived(weekWeights(pool));
  let progress = $derived(
    weights.plannedWeight === 0 ? 0 : (weights.doneWeight / weights.plannedWeight) * 100
  );
  let primaryId = $derived(app.recommendation.primary?.task.id ?? null);
  let alternatives = $derived(app.recommendation.alternatives);
  let alternativeIds = $derived(new Set(alternatives.map((item) => item.task.id)));
  let alternativeItems = $derived(
    alternatives.flatMap((alt) => {
      const poolItem = pool.find(
        (item) => item.task.id === alt.task.id && item.entry.status !== 'done'
      );
      return poolItem === undefined ? [] : [poolItem];
    })
  );
  let openItems = $derived(
    pool.filter(
      (item) =>
        item.entry.status !== 'done' &&
        item.task.id !== primaryId &&
        !alternativeIds.has(item.task.id)
    )
  );
  let doneItems = $derived(pool.filter((item) => item.entry.status === 'done'));
  let dayLogs = $derived(app.logsOnDate(selectedDay));
  let daysMet = $derived(app.dayResults(1).filter((day) => day.outcome === 'met').length);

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
  <header>
    <p class="text-xs font-medium text-muted-foreground">{t('plan.today')}</p>
    <h1 class="text-3xl font-bold leading-tight tracking-tight">
      {i18n.date(app.today, { weekday: 'long', day: 'numeric', month: 'long' })}
    </h1>
  </header>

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
