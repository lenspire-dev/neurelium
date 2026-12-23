<script lang="ts">
  import { app } from '#lib/state/app.svelte.js';
  import { timer } from '#lib/state/timer.svelte.js';
  import { v3Prefs } from '#lib/state/v3-preferences.svelte.js';
  import { setEntryStatusGuarded } from '#lib/state/guarded-actions.js';
  import { t } from '#lib/i18n/index.svelte.js';
  import WeightBadge from '#lib/components/weight-badge.svelte';
  import TaskStatusBadge from '#lib/components/task-status-badge.svelte';
  import { CATEGORY_COLOR_META, buildCategoryColorMap } from '#lib/presentation/category-color.js';
  import { taskDisplayName } from '#lib/presentation/task-display.js';
  import { endOfWeek, isWithinDateRange } from '#lib/domain/algorithms/week.js';
  import { DEFAULT_WEIGHT_GRADE } from '#lib/domain/models/weight.js';
  import type { Task } from '#lib/domain/models/hierarchy.js';
  import type { WeeklyPoolEntry } from '#lib/domain/models/planning.js';
  import { Brain, Check, Repeat, Timer } from '@lucide/svelte';
  import type { Snippet } from 'svelte';

  let {
    entry,
    task,
    oncompleted,
    showCategory = true,
    actions
  }: {
    entry: WeeklyPoolEntry;
    task: Task;
    oncompleted?: (entryId: string, taskName: string) => void;
    /** Off where rows are already grouped under their category. */
    showCategory?: boolean;
    actions?: Snippet;
  } = $props();

  let topic = $derived(app.topicForTask(task));
  let category = $derived(app.categories.find((item) => item.id === topic?.categoryId));
  let color = $derived.by(() => {
    const key = topic === undefined ? undefined : buildCategoryColorMap(app.categories).get(topic.categoryId);
    return key === undefined ? CATEGORY_COLOR_META.amber : CATEGORY_COLOR_META[key];
  });
  let name = $derived(taskDisplayName(task, topic));
  let done = $derived(entry.status === 'done');
  let inThisWeek = $derived(
    isWithinDateRange(app.today, entry.weekStart, endOfWeek(entry.weekStart))
  );
  let repeats = $derived(app.entryCompletionCount(entry.id));
  let showStatus = $derived(entry.status === 'in_progress' || entry.status === 'skipped');
  let canToggle = $derived(app.canRecordProgress && inThisWeek && !app.busy);
  let showWeightBadge = $derived(!v3Prefs.simpleMode || task.taskWeight !== DEFAULT_WEIGHT_GRADE);
  let subtasks = $derived(task.subtasks ?? []);
  let subtasksDone = $derived(subtasks.filter((step) => step.done).length);
  let hasEstimatedMinutes = $derived(
    task.estimatedMinutes !== undefined && task.estimatedMinutes !== null && task.estimatedMinutes > 0
  );
  let hasRecurrence = $derived(
    task.recurrenceRule !== undefined &&
      task.recurrenceRule !== null &&
      task.recurrenceRule.trim() !== ''
  );
  let hasSrEnabled = $derived(task.srEnabled === true);
  let hasV3Pills = $derived(
    hasEstimatedMinutes || subtasks.length > 0 || hasRecurrence || hasSrEnabled
  );
  let contextBookmark = $derived(task.contextBookmark?.trim() ?? '');

  async function toggle() {
    if (!canToggle) return;
    if (done) {
      await setEntryStatusGuarded(entry.id, 'todo');
    } else {
      await app.completeTask(task.id);
      if (app.error === null) {
        oncompleted?.(entry.id, name);
      }
    }
  }
</script>

<li class="flex items-center gap-2 surface-sm py-2 pl-1.5 pr-2">
  {#if app.canRecordProgress}
    <button
      type="button"
      class="grid size-11 shrink-0 place-items-center rounded-full transition-transform active:scale-90 disabled:opacity-40"
      aria-label={done ? t('row.markNotDone', { name }) : t('row.markDone', { name })}
      aria-pressed={done}
      disabled={!canToggle}
      onclick={toggle}
    >
      <span
        class="grid size-7 place-items-center rounded-full transition-colors {done
          ? `${color.dotClass} text-white`
          : `ring-2 ring-inset ${color.ringClass}`}"
        aria-hidden="true"
      >
        {#if done}<Check class="size-4" strokeWidth={3} />{/if}
      </span>
    </button>
  {:else}
    <span class="mx-2 size-3 shrink-0 rounded-full {color.dotClass}" aria-hidden="true"></span>
  {/if}
  <div class="min-w-0 flex-1 py-0.5">
    <p class="line-clamp-2 text-[15px] font-bold leading-snug {done ? 'text-muted-foreground line-through decoration-2' : ''}">
      {#if task.icon !== null}<span aria-hidden="true">{task.icon} </span>{/if}{name}
    </p>
    {#if showCategory || showStatus || repeats > 1 || hasV3Pills}
      <div class="mt-1 flex min-w-0 flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
        {#if showCategory}<span class="truncate">{category?.name ?? t('common.topic')}</span>{/if}
        {#if showStatus}<TaskStatusBadge status={entry.status} />{/if}
        {#if repeats > 1}<span class="shrink-0 tabular-nums">{t('row.repeats', { n: repeats })}</span>{/if}
        {#if hasEstimatedMinutes}
          <span class="inline-flex shrink-0 items-center rounded-full bg-muted px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-muted-foreground">
            ~{task.estimatedMinutes} dk
          </span>
        {/if}
        {#if subtasks.length > 0}
          <span class="inline-flex shrink-0 items-center rounded-full bg-muted px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-muted-foreground">
            ✓ {subtasksDone}/{subtasks.length}
          </span>
        {/if}
        {#if hasRecurrence}
          <span
            class="inline-flex shrink-0 items-center rounded-full bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground"
            title="Tekrarlayan görev"
            aria-label="Tekrarlayan görev"
          >
            <Repeat class="size-3" aria-hidden="true" />
          </span>
        {/if}
        {#if hasSrEnabled}
          <span
            class="inline-flex shrink-0 items-center rounded-full bg-primary/10 px-1.5 py-0.5 text-[11px] font-medium text-primary"
            title="Aralıklı tekrar"
            aria-label="Aralıklı tekrar"
          >
            <Brain class="size-3" aria-hidden="true" />
          </span>
        {/if}
      </div>
    {/if}
    {#if contextBookmark !== ''}
      <p class="mt-1 truncate text-xs italic text-muted-foreground">
        📌 {contextBookmark}
      </p>
    {/if}
  </div>
  {#if showWeightBadge}
    <WeightBadge value={task.taskWeight} />
  {/if}
  {#if !done && app.canRecordProgress && inThisWeek}
    <button
      type="button"
      class="grid size-10 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-primary"
      aria-label={t('timer.openFor', { name })}
      title={t('timer.openFor', { name })}
      onclick={() => timer.openForTask({ id: task.id, title: name, entryId: entry.id })}
    >
      <Timer class="size-4" aria-hidden="true" />
    </button>
  {/if}
  {#if actions}{@render actions()}{/if}
</li>
