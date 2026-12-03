<script lang="ts">
  import { app } from '#lib/state/app.svelte.js';
  import { setEntryStatusGuarded } from '#lib/state/guarded-actions.js';
  import { t } from '#lib/i18n/index.svelte.js';
  import WeightBadge from '#lib/components/weight-badge.svelte';
  import { CATEGORY_COLOR_META, buildCategoryColorMap } from '#lib/presentation/category-color.js';
  import { taskDisplayName } from '#lib/presentation/task-display.js';
  import { endOfWeek, isWithinDateRange } from '#lib/domain/algorithms/week.js';
  import type { Task } from '#lib/domain/models/hierarchy.js';
  import type { WeeklyPoolEntry } from '#lib/domain/models/planning.js';
  import { Check } from '@lucide/svelte';
  import type { Snippet } from 'svelte';

  let {
    entry,
    task,
    oncompleted,
    actions
  }: {
    entry: WeeklyPoolEntry;
    task: Task;
    oncompleted?: (entryId: string, taskName: string) => void;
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
  let canToggle = $derived(app.canRecordProgress && inThisWeek && !app.busy);

  async function toggle() {
    if (!canToggle) return;
    if (done) {
      await setEntryStatusGuarded(entry.id, 'todo');
    } else {
      oncompleted?.(entry.id, name);
      await app.completeTask(task.id);
    }
  }
</script>

<li class="flex flex-wrap items-center gap-3 rounded-2xl bg-card px-3 py-2.5 shadow-[0_1px_0_var(--border)]">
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
    <span class="ml-2 size-3 shrink-0 rounded-full {color.dotClass}" aria-hidden="true"></span>
  {/if}
  <div class="min-w-0 flex-1">
    <p class="flex min-w-0 items-center gap-1.5 text-[15px] font-bold {done ? 'text-muted-foreground line-through decoration-2' : ''}">
      {#if task.icon !== null}<span aria-hidden="true">{task.icon}</span>{/if}
      <span class="truncate">{name}</span>
    </p>
    <p class="mt-0.5 truncate text-xs text-muted-foreground">{category?.name ?? t('common.topic')}</p>
  </div>
  <WeightBadge value={task.taskWeight} />
  {#if actions}
    <div class="flex w-full flex-wrap items-center justify-end gap-1.5">
      {@render actions()}
    </div>
  {/if}
</li>
