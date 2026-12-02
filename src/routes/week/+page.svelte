<script lang="ts">
  import { app } from '#lib/state/app.svelte.js';
  import { Button } from '#lib/components/ui/button/index.js';
  import PaceLine from '#lib/components/pace-line.svelte';
  import PoolTaskRow from '#lib/components/pool-task-row.svelte';
  import NotePrompt from '#lib/components/note-prompt.svelte';
  import { formatDate, formatWeek, formatWeekday } from '#lib/presentation/format.js';
  import { TASK_STATUS_META, taskStatusMeta } from '#lib/presentation/task-status.js';
  import { CATEGORY_COLOR_META, buildCategoryColorMap } from '#lib/presentation/category-color.js';
  import { categoryBalance, dailyCompletion, weekWeights } from '#lib/presentation/dashboard.js';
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
  import { ArrowRight, ChevronLeft, ChevronRight, Minus, Plus, Trash2 } from '@lucide/svelte';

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
        name: category?.name ?? 'Other',
        categoryId: category?.id ?? null,
        items: []
      };
      group.items.push(item);
      byCategory.set(key, group);
    }
    return [...byCategory.values()].sort((a, b) => a.name.localeCompare(b.name));
  });

  let weekLogs = $derived(
    app.activityLogs
      .filter((log) => isWithinDateRange(log.completedDate, app.weekStart, endOfWeek(app.weekStart)))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  );
  let daily = $derived(dailyCompletion(app.activityLogs, app.weekStart));
  let maxDaily = $derived(Math.max(1, ...daily.map((day) => day.count)));
  let balances = $derived(
    categoryBalance(app.categories, app.topics, app.tasks, pool.map((item) => item.entry))
  );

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

  function goThisWeek() {
    void app.setWeek(startOfWeek(app.today));
  }
</script>

<svelte:head><title>Week · Neurelium</title></svelte:head>

<div class="space-y-5">
  <header class="space-y-3">
    <div class="flex flex-wrap items-end justify-between gap-3">
      <div>
        <p class="text-xs font-medium uppercase tracking-wider text-muted-foreground">Week</p>
        <h1 class="text-2xl font-semibold tracking-tight">{formatWeek(app.weekStart)}</h1>
      </div>
      <div class="flex items-center gap-1 rounded-lg border bg-card p-1">
        <Button variant="ghost" size="icon" class="size-11" aria-label="Previous week" onclick={() => shiftWeek(-1)}>
          <ChevronLeft class="size-4" />
        </Button>
        <Button
          variant={isThisWeek ? 'default' : 'ghost'}
          size="sm"
          class="h-11"
          aria-pressed={isThisWeek}
          onclick={goThisWeek}
        >
          This week
        </Button>
        <Button variant="ghost" size="icon" class="size-11" aria-label="Next week" onclick={() => shiftWeek(1)}>
          <ChevronRight class="size-4" />
        </Button>
      </div>
    </div>
    {#if isThisWeek}
      <PaceLine pace={app.weeklyPace} />
    {:else if weights.plannedWeight > 0}
      <p class="text-xs text-muted-foreground">
        {weights.plannedWeight === 0 ? 0 : Math.round((weights.doneWeight / weights.plannedWeight) * 100)}% of planned weight done
      </p>
    {/if}
  </header>

  <section aria-label="Weekly pool" class="space-y-4">
    {#if pool.length === 0}
      <div class="rounded-2xl border border-dashed bg-card p-6 text-center text-sm text-muted-foreground">
        {#if app.canEditPlan}
          No tasks in this week. Add them from
          <a class="font-medium text-primary hover:underline" href="/plan">Plan</a>.
        {:else}
          No tasks assigned this week.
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

  <section class="grid gap-4 lg:grid-cols-2">
    <div class="rounded-2xl border bg-card p-5">
      <h2 class="text-sm font-semibold">Daily completions</h2>
      <div
        class="mt-4 flex h-28 items-end gap-1.5"
        role="img"
        aria-label="Tasks completed per day: {daily.map((day) => `${formatWeekday(day.date)} ${day.count}`).join(', ')}"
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
        {#each daily as day (day.date)}<span>{formatWeekday(day.date)}</span>{/each}
      </div>
    </div>

    <div class="rounded-2xl border bg-card p-5">
      <h2 class="text-sm font-semibold">Category balance</h2>
      {#if balances.length > 0}
        <div class="mt-4 space-y-3">
          {#each balances as item (item.category.id)}
            {@const percent = item.plannedWeight === 0 ? 0 : Math.round((item.completedWeight / item.plannedWeight) * 100)}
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
                aria-label="{item.category.name}: {percent}% of planned effort completed"
              >
                <div class="h-full rounded-full {colorFor(item.category.id).barClass}" style:width={`${percent}%`}></div>
              </div>
            </div>
          {/each}
        </div>
      {:else}
        <p class="mt-4 text-sm text-muted-foreground">Plan tasks to see category effort.</p>
      {/if}
    </div>
  </section>

  <section class="rounded-2xl border bg-card p-5" aria-label="Completions this week">
    <div class="flex items-center justify-between gap-2">
      <h2 class="text-sm font-semibold">Done this week</h2>
      <a href="/logs" class="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
        All activity <ArrowRight class="size-3" />
      </a>
    </div>
    {#if weekLogs.length > 0}
      <ul class="mt-3 divide-y">
        {#each weekLogs as log (log.id)}
          <li class="py-2 text-sm">
            <div class="flex items-baseline justify-between gap-2">
              <span class="min-w-0 truncate font-medium">{log.taskName ?? 'Task'}</span>
              <span class="shrink-0 text-xs text-muted-foreground">{formatDate(log.completedDate)}</span>
            </div>
            {#if log.note}
              <p class="mt-0.5 text-xs text-muted-foreground">“{log.note}”</p>
            {/if}
          </li>
        {/each}
      </ul>
    {:else}
      <p class="mt-3 text-sm text-muted-foreground">Nothing completed yet.</p>
    {/if}
  </section>
</div>

{#snippet entryActions(item: PoolItem)}
  {#if app.canRecordProgress}
    <select
      class={cn('h-10 w-24 rounded-md border px-1 text-xs font-medium', taskStatusMeta(item.entry.status).badgeClass)}
      value={item.entry.status}
      aria-label="Status for {item.task.title} this week"
      disabled={app.busy}
      onchange={(event) =>
        app.setEntryStatus(item.entry.id, (event.currentTarget as HTMLSelectElement).value as TaskStatus)}
    >
      {#each TASK_STATUS_META as meta (meta.value)}
        <option value={meta.value} disabled={meta.value === 'done' && !canComplete}>{meta.label}</option>
      {/each}
    </select>
    {#if item.entry.status === 'done'}
      <div class="flex h-10 items-center rounded-md border bg-background">
        <button
          type="button"
          class="grid h-full w-7 place-items-center rounded-l-md text-muted-foreground hover:bg-muted disabled:opacity-40"
          aria-label="Remove one repeat of {item.task.title}"
          disabled={app.busy || !canComplete || app.entryCompletionCount(item.entry.id) <= 1}
          onclick={() => app.removeEntryRepeat(item.entry.id)}
        >
          <Minus class="size-3" />
        </button>
        <span class="min-w-5 text-center text-xs font-medium">{app.entryCompletionCount(item.entry.id)}×</span>
        <button
          type="button"
          class="grid h-full w-7 place-items-center rounded-r-md text-muted-foreground hover:bg-muted disabled:opacity-40"
          aria-label="Add one repeat of {item.task.title}"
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
      aria-label="Remove {item.task.title} from this week"
      disabled={app.busy}
      onclick={() => app.removeEntry(item.entry.id)}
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
