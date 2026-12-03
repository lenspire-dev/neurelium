<script lang="ts">
  import { app } from '#lib/state/app.svelte.js';
  import {
    removeEntryGuarded,
    removeEntryRepeatGuarded,
    setEntryStatusGuarded
  } from '#lib/state/guarded-actions.js';
  import { Button } from '#lib/components/ui/button/index.js';
  import PaceLine from '#lib/components/pace-line.svelte';
  import PoolTaskRow from '#lib/components/pool-task-row.svelte';
  import NotePrompt from '#lib/components/note-prompt.svelte';
  import { i18n, t } from '#lib/i18n/index.svelte.js';
  import { TASK_STATUS_META, taskStatusMeta } from '#lib/presentation/task-status.js';
  import { CATEGORY_COLOR_META, buildCategoryColorMap } from '#lib/presentation/category-color.js';
  import { weekWeights } from '#lib/presentation/dashboard.js';
  import { cn } from '#lib/utils.js';
  import {
    endOfWeek,
    isWithinDateRange,
    nextWeekStart,
    previousWeekStart,
    startOfWeek
  } from '#lib/domain/algorithms/week.js';
  import { asCategoryId } from '#lib/domain/models/identifiers.js';
  import type { Task } from '#lib/domain/models/hierarchy.js';
  import type { TaskStatus } from '#lib/domain/models/task-status.js';
  import type { WeeklyPoolEntry } from '#lib/domain/models/planning.js';
  import { ChevronLeft, ChevronRight, Minus, Plus, Trash2 } from '@lucide/svelte';

  type PoolItem = { entry: WeeklyPoolEntry; task: Task };

  let pool = $derived(app.entriesWithTask());
  let weights = $derived(weekWeights(pool));
  let isThisWeek = $derived(app.weekStart === startOfWeek(app.today));
  let canComplete = $derived(
    isWithinDateRange(app.today, app.weekStart, endOfWeek(app.weekStart))
  );
  let categoryColors = $derived(buildCategoryColorMap(app.categories));

  let groups = $derived.by(() => {
    const byCategory = new Map<string, { name: string; categoryId: string | null; items: PoolItem[] }>();
    for (const item of pool) {
      const topic = app.topicForTask(item.task);
      const category = app.categories.find((entry) => entry.id === topic?.categoryId);
      const key = category?.id ?? 'none';
      const group = byCategory.get(key) ?? {
        name: category?.name ?? t('common.other'),
        categoryId: category?.id ?? null,
        items: []
      };
      group.items.push(item);
      byCategory.set(key, group);
    }
    return [...byCategory.values()].sort((a, b) => a.name.localeCompare(b.name));
  });

  let prompt = $state<{ entryId: string; taskName: string } | null>(null);

  function completed(entryId: string, taskName: string) {
    prompt = { entryId, taskName };
  }

  function colorFor(categoryId: string | null) {
    const key = categoryId === null ? undefined : categoryColors.get(asCategoryId(categoryId));
    return key === undefined ? CATEGORY_COLOR_META.amber : CATEGORY_COLOR_META[key];
  }

  function shiftWeek(direction: -1 | 1) {
    void app.setWeek(
      direction < 0 ? previousWeekStart(app.weekStart) : nextWeekStart(app.weekStart)
    );
  }

  let weekRange = $derived(
    `${i18n.date(app.weekStart, { day: 'numeric', month: 'short' })} – ${i18n.date(endOfWeek(app.weekStart), { day: 'numeric', month: 'short' })}`
  );

  async function changeStatus(entry: WeeklyPoolEntry, select: HTMLSelectElement) {
    const changed = await setEntryStatusGuarded(entry.id, select.value as TaskStatus);
    if (!changed) select.value = entry.status;
  }

  function goThisWeek() {
    void app.setWeek(startOfWeek(app.today));
  }
</script>

<div class="space-y-5">
  <header class="space-y-3">
    <div class="flex flex-wrap items-end justify-between gap-3">
      <div>
        <p class="text-xs font-medium text-muted-foreground">{t('week.label')}</p>
        <h2 class="text-xl font-semibold tracking-tight">{weekRange}</h2>
      </div>
      <div class="flex items-center gap-1 rounded-full bg-muted p-1">
        <Button variant="ghost" size="icon" class="size-11" aria-label={t('week.previous')} onclick={() => shiftWeek(-1)}>
          <ChevronLeft class="size-4" />
        </Button>
        <Button
          variant={isThisWeek ? 'default' : 'ghost'}
          size="sm"
          class="h-11"
          aria-pressed={isThisWeek}
          onclick={goThisWeek}
        >
          {t('week.thisWeek')}
        </Button>
        <Button variant="ghost" size="icon" class="size-11" aria-label={t('week.next')} onclick={() => shiftWeek(1)}>
          <ChevronRight class="size-4" />
        </Button>
      </div>
    </div>
    {#if isThisWeek}
      <PaceLine pace={app.weeklyPace} />
    {:else if weights.plannedWeight > 0}
      <p class="text-xs text-muted-foreground">
        {t('week.doneShare', { n: weights.plannedWeight === 0 ? 0 : Math.round((weights.doneWeight / weights.plannedWeight) * 100) })}
      </p>
    {/if}
  </header>

  <section aria-label={t('week.pool')} class="space-y-4">
    {#if pool.length === 0}
      <div class="surface-dashed p-6 text-center text-sm text-muted-foreground">
        {#if app.canEditPlan}
          {t('week.emptyEditor')}
          <a class="font-medium text-primary hover:underline" href="/tasks?tab=hierarchy">{t('tasks.hierarchy')}</a>
        {:else}
          {t('week.emptyLearner')}
        {/if}
      </div>
    {:else}
      {#each groups as group (group.categoryId ?? 'none')}
        <div>
          <h2 class="mb-2 flex items-center gap-2 text-sm font-semibold">
            <span class="size-2.5 rounded-full {colorFor(group.categoryId).dotClass}" aria-hidden="true"></span>
            {group.name}
            <span class="text-xs font-normal text-muted-foreground">
              {group.items.filter((item) => item.entry.status === 'done').length}/{group.items.length}
            </span>
          </h2>
          <ul class="space-y-2">
            {#each group.items as item (item.entry.id)}
              <PoolTaskRow entry={item.entry} task={item.task} oncompleted={completed}>
                {#snippet actions()}
                  {@render entryActions(item)}
                {/snippet}
              </PoolTaskRow>
            {/each}
          </ul>
        </div>
      {/each}
    {/if}
  </section>
</div>

{#snippet entryActions(item: PoolItem)}
  {#if app.canRecordProgress}
    <select
      class={cn('h-10 w-28 rounded-full border-0 px-3 text-xs font-bold', taskStatusMeta(item.entry.status).badgeClass)}
      value={item.entry.status}
      aria-label={t('week.statusFor', { name: item.task.title })}
      disabled={app.busy}
      onchange={(event) => changeStatus(item.entry, event.currentTarget as HTMLSelectElement)}
    >
      {#each TASK_STATUS_META as meta (meta.value)}
        <option value={meta.value} disabled={meta.value === 'done' && !canComplete}>{t(`status.${meta.value}`)}</option>
      {/each}
    </select>
    {#if item.entry.status === 'done'}
      <div class="flex h-10 items-center rounded-full bg-muted">
        <button
          type="button"
          class="grid h-full w-7 place-items-center rounded-l-md text-muted-foreground hover:bg-muted disabled:opacity-40"
          aria-label={t('week.removeRepeat', { name: item.task.title })}
          disabled={app.busy || !canComplete || app.entryCompletionCount(item.entry.id) <= 1}
          onclick={() => removeEntryRepeatGuarded(item.entry.id)}
        >
          <Minus class="size-3" />
        </button>
        <span class="min-w-5 text-center text-xs font-medium">{app.entryCompletionCount(item.entry.id)}×</span>
        <button
          type="button"
          class="grid h-full w-7 place-items-center rounded-r-md text-muted-foreground hover:bg-muted disabled:opacity-40"
          aria-label={t('week.addRepeat', { name: item.task.title })}
          disabled={app.busy || !canComplete}
          onclick={() => app.addEntryRepeat(item.entry.id)}
        >
          <Plus class="size-3" />
        </button>
      </div>
    {/if}
  {/if}
  {#if app.canDelete}
    <Button
      variant="ghost"
      size="icon"
      class="size-10 text-muted-foreground"
      aria-label={t('week.removeFromWeek', { name: item.task.title })}
      disabled={app.busy}
      onclick={() => removeEntryGuarded(item.entry.id)}
    >
      <Trash2 class="size-4" />
    </Button>
  {/if}
{/snippet}

{#if prompt !== null}
  {#key prompt.entryId}
    <NotePrompt entryId={prompt.entryId} taskName={prompt.taskName} onclose={() => (prompt = null)} />
  {/key}
{/if}
