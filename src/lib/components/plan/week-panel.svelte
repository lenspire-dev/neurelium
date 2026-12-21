<script lang="ts">
  import { app } from '#lib/state/app.svelte.js';
  import {
    removeEntryGuarded,
    removeEntryRepeatGuarded,
    setEntryStatusGuarded
  } from '#lib/state/guarded-actions.js';
  import { Button } from '#lib/components/ui/button/index.js';
  import ActionMenu, { type MenuAction } from '#lib/components/ui/action-menu.svelte';
  import PaceLine from '#lib/components/pace-line.svelte';
  import PoolTaskRow from '#lib/components/pool-task-row.svelte';
  import NotePrompt from '#lib/components/note-prompt.svelte';
  import { i18n, t } from '#lib/i18n/index.svelte.js';
  import { TASK_STATUS_META } from '#lib/presentation/task-status.js';
  import { CATEGORY_COLOR_META, buildCategoryColorMap } from '#lib/presentation/category-color.js';
  import { weekWeights } from '#lib/presentation/dashboard.js';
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
  import {
    ChevronLeft,
    ChevronRight,
    Circle,
    CircleCheck,
    CircleDashed,
    CircleSlash,
    Minus,
    Plus,
    Trash2
  } from '@lucide/svelte';

  const STATUS_ICONS = {
    todo: Circle,
    in_progress: CircleDashed,
    done: CircleCheck,
    skipped: CircleSlash
  } as const;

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
    return [...byCategory.values()].sort((a, b) => a.name.localeCompare(b.name, i18n.tag));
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

  function entryMenu(item: PoolItem): MenuAction[] {
    const { entry } = item;
    const actions: MenuAction[] = [];
    if (app.canRecordProgress && !app.busy) {
      for (const meta of TASK_STATUS_META) {
        if (meta.value === entry.status) continue;
        if (meta.value === 'done' && !canComplete) continue;
        actions.push({
          label: t('week.setStatus', { status: t(meta.labelKey) }),
          icon: STATUS_ICONS[meta.value as TaskStatus],
          onSelect: () => void setEntryStatusGuarded(entry.id, meta.value)
        });
      }
      if (entry.status === 'done' && canComplete) {
        actions.push({ label: t('week.addRepeatShort'), icon: Plus, onSelect: () => void app.addEntryRepeat(entry.id) });
        if (app.entryCompletionCount(entry.id) > 1) {
          actions.push({
            label: t('week.removeRepeatShort'),
            icon: Minus,
            onSelect: () => void removeEntryRepeatGuarded(entry.id)
          });
        }
      }
    }
    if (app.canDelete && !app.busy) {
      actions.push({
        label: t('week.removeShort'),
        icon: Trash2,
        destructive: true,
        onSelect: () => void removeEntryGuarded(entry.id)
      });
    }
    return actions;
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
              <PoolTaskRow entry={item.entry} task={item.task} oncompleted={completed} showCategory={false}>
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
  {@const actions = entryMenu(item)}
  {#if actions.length > 0}
    <ActionMenu label={t('week.entryActions', { name: item.task.title })} {actions} />
  {/if}
{/snippet}

{#if prompt !== null}
  {#key prompt.entryId}
    <NotePrompt entryId={prompt.entryId} taskName={prompt.taskName} onclose={() => (prompt = null)} />
  {/key}
{/if}
