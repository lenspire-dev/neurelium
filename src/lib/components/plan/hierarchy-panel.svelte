<script lang="ts">
  import { i18n, t } from '#lib/i18n/index.svelte.js';
  import { app } from '#lib/state/app.svelte.js';
  import { askConfirm } from '#lib/state/confirm.svelte.js';
  import { timer } from '#lib/state/timer.svelte.js';
  import { toast } from '#lib/state/toast.svelte.js';
  import { v3Prefs } from '#lib/state/v3-preferences.svelte.js';
  import { Button } from '#lib/components/ui/button/index.js';
  import { Input } from '#lib/components/ui/input/index.js';
  import { Progress } from '#lib/components/ui/progress/index.js';
  import ActionMenu, { type MenuAction } from '#lib/components/ui/action-menu.svelte';
  import TaskFilterBar from '#lib/components/task-filter-bar.svelte';
  import WeightBadge from '#lib/components/weight-badge.svelte';
  import CategoryTreeSidebar from './hierarchy/category-tree-sidebar.svelte';
  import HierarchyTaskRow from './hierarchy/hierarchy-task-row.svelte';
  import BulkActionBar from './hierarchy/bulk-action-bar.svelte';
  import CategoryModal from './hierarchy/category-modal.svelte';
  import TopicModal from './hierarchy/topic-modal.svelte';
  import TaskModal from './hierarchy/task-modal.svelte';
  import ImportModal from './hierarchy/import-modal.svelte';
  import { CATEGORY_COLOR_META, buildCategoryColorMap } from '#lib/presentation/category-color.js';
  import { categorySummaryStats, topicSummaryStats } from '#lib/presentation/hierarchy-stats.js';
  import { formatPercent } from '#lib/presentation/format.js';
  import {
    filterTasks,
    sortTasks,
    sortTopics,
    type SortDirection,
    type TaskFilterStatus,
    type TaskFilterWeight,
    type TaskSortKey
  } from '#lib/presentation/sorting.js';
  import type { StarterTemplate } from '#lib/presentation/starter-templates.js';
  import { categoryDescendantIds, categoryPath } from '#lib/presentation/tree.js';
  import { parseQuickTaskLines } from '#lib/domain/algorithms/quick-tasks.js';
  import {
    scheduleState,
    tasksToSchedule,
    type ScheduleState
  } from '#lib/domain/algorithms/week-selection.js';
  import { startOfWeek } from '#lib/domain/algorithms/week.js';
  import { DEFAULT_WEIGHT_GRADE } from '#lib/domain/models/weight.js';
  import type { Category, Task, Topic } from '#lib/domain/models/hierarchy.js';
  import { asCategoryId, asTaskId, type CategoryId, type TopicId } from '#lib/domain/models/identifiers.js';
  import {
    CalendarPlus,
    Check,
    ChevronLeft,
    ChevronRight,
    Clock,
    FolderPlus,
    Pencil,
    Plus,
    Trash2,
    X
  } from '@lucide/svelte';

  const byName = (a: Category, b: Category) => a.name.localeCompare(b.name, i18n.tag);

  let selectedId = $state<CategoryId | null>(null);
  let mobileDetail = $state(false);
  let searching = $state(false);
  let toggledTopics = $state(new Set<string>());

  let categoryDialogOpen = $state(false);
  let categoryEditing = $state<Category | null>(null);
  let categoryParentId = $state<CategoryId | null>(null);

  let topicDialogOpen = $state(false);
  let topicEditing = $state<Topic | null>(null);
  let topicCategoryId = $state<CategoryId | ''>('');

  let taskDialogOpen = $state(false);
  let taskEditing = $state<Task | null>(null);
  let taskTopicId = $state<string>('');

  let importDialogOpen = $state(false);

  let taskSort = $state<TaskSortKey>('created');
  let taskSortDirection = $state<SortDirection>('desc');
  let taskFilterStatus = $state<TaskFilterStatus>('all');
  let taskFilterWeight = $state<TaskFilterWeight>('all');
  let taskQuery = $state('');

  let inlineTitles = $state<Record<string, string>>({});
  let inlineSavingTopicId = $state<string | null>(null);
  let applyingTemplateId = $state<string | null>(null);
  let creatingDefaultTopic = $state(false);

  let selectedTaskIds = $state(new Set<string>());
  let bulkBusy = $state(false);
  let pendingDeleteTaskIds = $state(new Set<string>());

  let visibleTasks = $derived(app.tasks.filter((task) => !pendingDeleteTaskIds.has(task.id)));
  let categoryColors = $derived(buildCategoryColorMap(app.categories));
  let rootCategories = $derived(
    app.categories.filter((category) => category.parentId === null).sort(byName)
  );
  let selected = $derived(
    app.categories.find((category) => category.id === selectedId) ?? rootCategories[0] ?? null
  );
  let path = $derived(categoryPath(selected?.id ?? null, app.categories));
  let childCategories = $derived(
    app.categories.filter((category) => category.parentId === selected?.id).sort(byName)
  );
  let topics = $derived(
    sortTopics(
      app.topics.filter((topic) => topic.categoryId === selected?.id),
      'name'
    )
  );
  let simpleFlatTopic = $derived(v3Prefs.simpleMode && topics.length === 1);
  let currentWeekEntriesByTaskId = $derived(
    new Map(app.entriesWithTask().map((item) => [item.task.id, item.entry.id]))
  );
  let currentWeekTaskIds = $derived(new Set(currentWeekEntriesByTaskId.keys()));
  let searchResults = $derived(
    sortTasks(
      filterTasks(visibleTasks, {
        status: taskFilterStatus,
        weight: taskFilterWeight,
        query: taskQuery
      }),
      taskSort,
      taskSortDirection
    )
  );

  function colorMetaFor(categoryId: string) {
    const key = categoryColors.get(asCategoryId(categoryId));
    return key === undefined ? CATEGORY_COLOR_META.amber : CATEGORY_COLOR_META[key];
  }

  function selectCategoryById(categoryId: string) {
    selectedId = asCategoryId(categoryId);
    mobileDetail = true;
  }

  function goBack() {
    if (selected?.parentId) selectedId = selected.parentId;
    else mobileDetail = false;
  }

  function toggleSearch() {
    searching = !searching;
    if (!searching) {
      taskQuery = '';
      taskFilterStatus = 'all';
      taskFilterWeight = 'all';
    }
  }

  function isTopicOpen(id: string): boolean {
    return toggledTopics.has(id) !== (topics.length === 1);
  }

  function toggleTopic(id: string) {
    const next = new Set(toggledTopics);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    toggledTopics = next;
  }

  function tasksForCategory(categoryId: CategoryId): Task[] {
    const descendantIds = categoryDescendantIds(app.categories, categoryId);
    const topicIds = new Set(
      app.topics.filter((topic) => descendantIds.has(topic.categoryId)).map((topic) => topic.id)
    );
    return visibleTasks.filter((task) => topicIds.has(task.topicId));
  }

  function topicTasks(topicId: string): Task[] {
    return sortTasks(
      visibleTasks.filter((task) => task.topicId === topicId),
      'created',
      'desc'
    );
  }

  function pathLabel(task: Task): string {
    const topic = app.topicForTask(task);
    if (topic === undefined) return '';
    return [...categoryPath(topic.categoryId, app.categories).map((item) => item.name), topic.name].join(' / ');
  }

  function openCategoryCreate(parentId: CategoryId | null) {
    categoryEditing = null;
    categoryParentId = parentId;
    categoryDialogOpen = true;
  }

  function openCategoryEdit(category: Category) {
    categoryEditing = category;
    categoryParentId = category.parentId;
    categoryDialogOpen = true;
  }

  function openTopicCreate(categoryId: CategoryId) {
    topicEditing = null;
    topicCategoryId = categoryId;
    topicDialogOpen = true;
  }

  function openTopicEdit(topic: Topic) {
    topicEditing = topic;
    topicCategoryId = topic.categoryId;
    topicDialogOpen = true;
  }

  function openTaskCreate(topicId: TopicId) {
    taskEditing = null;
    taskTopicId = topicId;
    taskDialogOpen = true;
  }

  function openTaskEdit(task: Task) {
    taskEditing = task;
    taskTopicId = task.topicId;
    taskDialogOpen = true;
  }

  async function handleQuickAddTask(category: Category) {
    if (creatingDefaultTopic || app.busy) return;
    if (topics.length > 0) {
      openTaskCreate(topics[0]!.id);
      return;
    }
    creatingDefaultTopic = true;
    try {
      const defaultName = i18n.locale === 'tr' ? 'Genel' : 'General';
      const created = await app.addTopic(category.id, defaultName);
      if (!created) return;
      const categoryTopics = app.topics.filter((topic) => topic.categoryId === category.id);
      const newest = categoryTopics[categoryTopics.length - 1];
      if (newest !== undefined) {
        openTaskCreate(newest.id);
      }
    } finally {
      creatingDefaultTopic = false;
    }
  }

  function categoryActions(category: Category): MenuAction[] {
    return [
      { label: t('h.editCategory'), icon: Pencil, onSelect: () => openCategoryEdit(category) },
      { label: t('h.addSubcategory'), icon: FolderPlus, onSelect: () => openCategoryCreate(category.id) },
      ...(app.canDelete
        ? [{ label: t('common.delete'), icon: Trash2, destructive: true, onSelect: () => void deleteCategory(category) }]
        : [])
    ];
  }

  function topicActions(topic: Topic): MenuAction[] {
    return [
      { label: t('h.addTask'), icon: Plus, onSelect: () => openTaskCreate(topic.id) },
      { label: t('topic.edit'), icon: Pencil, onSelect: () => openTopicEdit(topic) },
      ...(app.canDelete
        ? [{ label: t('common.delete'), icon: Trash2, destructive: true, onSelect: () => void deleteTopic(topic) }]
        : [])
    ];
  }

  async function deleteCategory(category: Category) {
    const categoryIds = categoryDescendantIds(app.categories, category.id);
    const subcategoryCount = categoryIds.size - 1;
    const topicIds = new Set(
      app.topics.filter((topic) => categoryIds.has(topic.categoryId)).map((topic) => topic.id)
    );
    const topicCount = topicIds.size;
    const taskCount = app.tasks.filter((task) => topicIds.has(task.topicId)).length;
    const contents = [
      subcategoryCount > 0 ? t(subcategoryCount === 1 ? 'h.subCountOne' : 'h.subCountMany', { n: subcategoryCount }) : '',
      topicCount > 0 ? t(topicCount === 1 ? 'h.topicCountOne' : 'h.topicCountMany', { n: topicCount }) : '',
      taskCount > 0 ? t(taskCount === 1 ? 'h.taskCountOne' : 'h.taskCountMany', { n: taskCount }) : ''
    ]
      .filter((item) => item !== '')
      .join(', ');

    const hasSubcategories = subcategoryCount > 0;
    const name = category.name;
    const firstCheck = await askConfirm({
      title: t(
        contents === ''
          ? 'del.categoryEmpty'
          : hasSubcategories
            ? 'del.categoryWithSubs'
            : 'del.categoryWithContents'
      ),
      description: t(
        contents === '' ? 'del.emptyBody' : hasSubcategories ? 'del.subsBody' : 'del.contentsBody',
        { name, contents }
      ),
      confirmLabel: t('common.delete'),
      destructive: true
    });
    if (!firstCheck) return;

    const lastCheck = await askConfirm({
      title: t('del.confirmTitle'),
      description: t(contents === '' ? 'del.finalEmpty' : 'del.final', { name }),
      confirmLabel: t('del.permanent'),
      destructive: true
    });
    if (!lastCheck) return;

    try {
      await app.removeCategory(category.id);
      if (selectedId === category.id) selectedId = category.parentId;
    } catch (error) {
      app.error = error instanceof Error ? error.message : t('del.categoryFailed');
    }
  }

  async function deleteTopic(topic: Topic) {
    const confirmed = await askConfirm({
      title: t('del.topicTitle'),
      description: t('del.topicBody', { name: topic.name }),
      confirmLabel: t('common.delete'),
      destructive: true
    });
    if (!confirmed) return;
    try {
      await app.removeTopic(topic.id);
    } catch (error) {
      app.error = error instanceof Error ? error.message : t('del.topicFailed');
    }
  }

  function requestDeleteTask(task: Task) {
    const nextPending = new Set(pendingDeleteTaskIds);
    nextPending.add(task.id);
    pendingDeleteTaskIds = nextPending;

    if (selectedTaskIds.has(task.id)) {
      const nextSelected = new Set(selectedTaskIds);
      nextSelected.delete(task.id);
      selectedTaskIds = nextSelected;
    }

    toast.showUndo({
      message: `"${task.title}" silindi`,
      durationMs: 5000,
      kind: 'info',
      onUndo: () => {
        const restored = new Set(pendingDeleteTaskIds);
        restored.delete(task.id);
        pendingDeleteTaskIds = restored;
      },
      onCommit: async () => {
        try {
          await app.removeTask(task.id);
        } finally {
          const cleaned = new Set(pendingDeleteTaskIds);
          cleaned.delete(task.id);
          pendingDeleteTaskIds = cleaned;
        }
      }
    });
  }

  async function toggleTaskDone(task: Task) {
    const nextStatus = task.status === 'done' ? 'todo' : 'done';
    const doneDate = nextStatus === 'done' ? app.today : null;
    await app.setTaskStatus(task.id, nextStatus, doneDate);
  }

  async function addTaskToWeek(task: Task) {
    const ok = await app.addTaskToCurrentWeek(task.id);
    if (ok) toast.show(`"${task.title}" haftaya eklendi`, 'success');
  }

  async function addCategoryToWeek(category: Category) {
    const ok = await app.addCategoryToCurrentWeek(category.id);
    if (ok) toast.show(`"${category.name}" haftaya eklendi`, 'success');
  }

  function startFocusOnTask(task: Task) {
    const entryId = currentWeekEntriesByTaskId.get(task.id);
    timer.openForTask({
      id: task.id,
      title: task.title,
      ...(entryId !== undefined ? { entryId } : {})
    });
  }

  function toggleTaskSelection(taskId: string) {
    const next = new Set(selectedTaskIds);
    if (next.has(taskId)) next.delete(taskId);
    else next.add(taskId);
    selectedTaskIds = next;
  }

  function clearSelection() {
    selectedTaskIds = new Set();
  }

  async function bulkAddToWeek(): Promise<void> {
    if (bulkBusy || selectedTaskIds.size === 0) return;
    const ids = [...selectedTaskIds].filter((id) => !currentWeekTaskIds.has(asTaskId(id)));
    if (ids.length === 0) {
      toast.show('Seçili görevler zaten bu haftada', 'info');
      clearSelection();
      return;
    }
    bulkBusy = true;
    let added = 0;
    try {
      for (const id of ids) {
        if (await app.addTaskToCurrentWeek(id)) added += 1;
      }
      if (added > 0) toast.show(`${added} görev haftaya eklendi`, 'success');
      clearSelection();
    } finally {
      bulkBusy = false;
    }
  }

  async function bulkMarkDone(): Promise<void> {
    if (bulkBusy || selectedTaskIds.size === 0) return;
    const targets = visibleTasks.filter((task) => selectedTaskIds.has(task.id) && task.status !== 'done');
    if (targets.length === 0) {
      clearSelection();
      return;
    }
    bulkBusy = true;
    let completed = 0;
    try {
      for (const task of targets) {
        if (await app.setTaskStatus(task.id, 'done', app.today)) completed += 1;
      }
      if (completed > 0) toast.show(`${completed} görev tamamlandı`, 'success');
      clearSelection();
    } finally {
      bulkBusy = false;
    }
  }

  async function bulkDelete(): Promise<void> {
    if (bulkBusy || selectedTaskIds.size === 0) return;
    const ids = [...selectedTaskIds];
    const confirmed = await askConfirm({
      title: `${ids.length} görevi sil?`,
      description: 'Seçili görevler kalıcı olarak silinecek.',
      confirmLabel: t('common.delete'),
      destructive: true
    });
    if (!confirmed) return;
    bulkBusy = true;
    let removed = 0;
    try {
      for (const id of ids) {
        if (await app.removeTask(id)) removed += 1;
      }
      if (removed > 0) toast.show(`${removed} görev silindi`, 'info');
      clearSelection();
    } finally {
      bulkBusy = false;
    }
  }

  async function applyTemplate(template: StarterTemplate): Promise<void> {
    if (applyingTemplateId !== null || app.busy) return;
    applyingTemplateId = template.id;
    try {
      await app.importCategoryTree(template.category);
    } finally {
      applyingTemplateId = null;
    }
  }

  async function submitInlineTask(topic: Topic, event: SubmitEvent) {
    event.preventDefault();
    const raw = (inlineTitles[topic.id] ?? '').trim();
    if (raw === '' || inlineSavingTopicId !== null || app.busy) return;
    const draft = parseQuickTaskLines(raw)[0];
    const title = draft?.title ?? raw;
    const weight = draft?.weight ?? DEFAULT_WEIGHT_GRADE;
    inlineSavingTopicId = topic.id;
    try {
      const createdId =
        draft?.estimatedMinutes !== undefined
          ? await app.addTask(topic.id, title, weight, null, 'todo', null, {
              estimatedMinutes: draft.estimatedMinutes
            })
          : await app.addTask(topic.id, title, weight);
      if (createdId !== null && app.error === null) {
        inlineTitles[topic.id] = '';
      }
    } finally {
      inlineSavingTopicId = null;
    }
  }
</script>

<div class="space-y-4">
  {#if app.canEditPlan && app.weekStart !== startOfWeek(app.today)}
    <div
      class="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-shell-muted px-3 py-2 text-sm text-shell-foreground dark:text-shell"
      role="status"
    >
      <p>
        {t('h.addsToWeek', { week: i18n.date(app.weekStart, { day: 'numeric', month: 'long' }) })}
      </p>
      <Button
        variant="outline"
        size="sm"
        class="min-h-10"
        disabled={app.busy}
        onclick={() => void app.setWeek(startOfWeek(app.today))}
      >
        {t('h.returnToCurrentWeek')}
      </Button>
    </div>
  {/if}

  {#if searching}
    <div class="space-y-4">
      <header class="flex min-h-11 items-center justify-between gap-2">
        <h2 class="text-xl font-bold tracking-tight">{t('h.searchTitle')}</h2>
        <button
          type="button"
          class="grid size-10 place-items-center rounded-full text-muted-foreground hover:bg-muted"
          aria-label={t('h.closeSearch')}
          onclick={toggleSearch}
        >
          <X class="size-5" />
        </button>
      </header>

      <TaskFilterBar
        bind:sort={taskSort}
        bind:direction={taskSortDirection}
        bind:status={taskFilterStatus}
        bind:weight={taskFilterWeight}
        bind:query={taskQuery}
        resultCount={searchResults.length}
      />

      {#if searchResults.length === 0}
        <p class="surface-dashed p-6 text-center text-sm text-muted-foreground">{t('h.noTaskMatch')}</p>
      {:else}
        <ul class="space-y-1.5">
          {#each searchResults as task (task.id)}
            {@const context = pathLabel(task)}
            <li class="surface-sm px-2 py-1">
              {#if context !== ''}
                <p class="truncate px-2 pt-1 text-[11px] font-medium text-muted-foreground">{context}</p>
              {/if}
              <HierarchyTaskRow
                {task}
                inCurrentWeek={currentWeekTaskIds.has(task.id)}
                selected={selectedTaskIds.has(task.id)}
                canEdit={app.canEditPlan}
                busy={app.busy || bulkBusy}
                onToggleSelect={toggleTaskSelection}
                onToggleDone={(target) => void toggleTaskDone(target)}
                onAddToWeek={(target) => void addTaskToWeek(target)}
                onStartFocus={startFocusOnTask}
                onEdit={openTaskEdit}
                onDelete={requestDeleteTask}
              />
            </li>
          {/each}
        </ul>
      {/if}
    </div>
  {:else if app.categories.length === 0}
    <div class="mx-auto max-w-xl">
      <CategoryTreeSidebar
        categories={app.categories}
        topics={app.topics}
        tasks={visibleTasks}
        selectedId={null}
        canEdit={app.canEditPlan}
        busy={app.busy}
        onSelect={selectCategoryById}
        onNewCategory={openCategoryCreate}
        onOpenImport={() => (importDialogOpen = true)}
        onOpenSearch={toggleSearch}
        onApplyTemplate={applyTemplate}
        {applyingTemplateId}
      />
    </div>
  {:else}
    <div class="grid gap-4 lg:grid-cols-[20rem_1fr]">
      <section class={mobileDetail ? 'hidden lg:block' : ''} aria-label={t('h.tree')}>
        <CategoryTreeSidebar
          categories={app.categories}
          topics={app.topics}
          tasks={visibleTasks}
          selectedId={selected?.id ?? null}
          canEdit={app.canEditPlan}
          busy={app.busy}
          onSelect={selectCategoryById}
          onNewCategory={openCategoryCreate}
          onOpenImport={() => (importDialogOpen = true)}
          onOpenSearch={toggleSearch}
          onApplyTemplate={applyTemplate}
          {applyingTemplateId}
        />
      </section>

      <section class={mobileDetail ? 'min-w-0' : 'hidden min-w-0 lg:block'} aria-label={t('h.details')}>
        {#if selected}
          {@const stats = categorySummaryStats(selected.id, app.categories, app.topics, visibleTasks)}
          {@const categoryTasks = tasksForCategory(selected.id)}
          {@const offer = scheduleState(categoryTasks, currentWeekTaskIds)}
          {@const unscheduledCount = tasksToSchedule(categoryTasks, currentWeekTaskIds).length}
          <div class="space-y-3">
            <div class="surface space-y-3 p-4">
              <div class="flex items-start gap-2">
                <button
                  type="button"
                  class="grid size-10 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted {selected.parentId === null ? 'lg:hidden' : ''}"
                  aria-label={t(selected.parentId === null ? 'h.back' : 'h.backParent')}
                  onclick={goBack}
                >
                  <ChevronLeft class="size-5" />
                </button>
                <div class="min-w-0 flex-1">
                  {#if path.length > 1}
                    <nav aria-label="Breadcrumb" class="mb-0.5 flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
                      {#each path.slice(0, -1) as ancestor, index (ancestor.id)}
                        {#if index > 0}<span aria-hidden="true">/</span>{/if}
                        <button
                          type="button"
                          class="truncate hover:text-foreground hover:underline"
                          onclick={() => selectCategoryById(ancestor.id)}
                        >
                          {ancestor.name}
                        </button>
                      {/each}
                    </nav>
                  {/if}
                  <div class="flex flex-wrap items-center gap-2">
                    <span class="size-3 shrink-0 rounded-full {colorMetaFor(selected.id).dotClass}" aria-hidden="true"></span>
                    {#if selected.icon !== null}<span class="text-lg leading-none" aria-hidden="true">{selected.icon}</span>{/if}
                    <h3 class="min-w-0 break-words font-heading text-lg font-bold leading-tight">{selected.name}</h3>
                    <WeightBadge value={selected.importanceWeight} />
                  </div>
                </div>
                {#if app.canEditPlan}
                  <ActionMenu label={t('h.categoryActions', { name: selected.name })} actions={categoryActions(selected)} />
                {/if}
              </div>

              <div class="space-y-1.5">
                <div class="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground tabular-nums">
                  <span>{stats.doneTasks}/{stats.totalTasks} tamamlandı ({formatPercent(stats.progressPercent)})</span>
                  {#if stats.remainingMinutes > 0}
                    <span class="inline-flex items-center gap-1">
                      <Clock class="size-3.5" aria-hidden="true" />
                      ~{stats.remainingMinutes} dk kaldı
                    </span>
                  {/if}
                </div>
                <Progress
                  value={stats.progressPercent}
                  ariaLabel={t('progress.category', {
                    name: selected.name,
                    percent: formatPercent(stats.progressPercent)
                  })}
                />
              </div>

              {#if app.canEditPlan}
                <div class="flex flex-wrap items-center gap-1.5 pt-1">
                  <Button
                    size="sm"
                    class="min-h-9"
                    disabled={app.busy || creatingDefaultTopic}
                    onclick={() => void handleQuickAddTask(selected!)}
                  >
                    <Plus class="size-4" /> Görev
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    class="min-h-9"
                    disabled={app.busy}
                    onclick={() => openTopicCreate(selected!.id)}
                  >
                    <Plus class="size-4" /> Konu
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    class="min-h-9"
                    disabled={app.busy}
                    onclick={() => openCategoryCreate(selected!.id)}
                  >
                    <FolderPlus class="size-4" /> Alt Ders
                  </Button>
                  {#if offer === 'add'}
                    <Button
                      variant="secondary"
                      size="sm"
                      class="min-h-9"
                      disabled={app.busy}
                      onclick={() => void addCategoryToWeek(selected!)}
                    >
                      <CalendarPlus class="size-4" /> Haftaya Ekle ({unscheduledCount})
                    </Button>
                  {:else if offer === 'scheduled'}
                    <span class="inline-flex min-h-9 items-center gap-1 rounded-lg bg-primary/10 px-2.5 text-xs font-semibold text-primary">
                      <Check class="size-3.5" /> {t('h.allInWeek')}
                    </span>
                  {/if}
                  <Button
                    variant="ghost"
                    size="sm"
                    class="ml-auto min-h-9 text-muted-foreground"
                    disabled={app.busy}
                    onclick={() => openCategoryEdit(selected!)}
                  >
                    <Pencil class="size-3.5" /> Düzenle
                  </Button>
                </div>
              {/if}
            </div>

            {#if childCategories.length > 0}
              <ul class="grid gap-2 sm:grid-cols-2" aria-label={t('h.subcategories')}>
                {#each childCategories as child (child.id)}
                  {@const childStats = categorySummaryStats(child.id, app.categories, app.topics, visibleTasks)}
                  <li class="surface-sm">
                    <button
                      type="button"
                      class="flex w-full items-center gap-2.5 p-3 text-left transition-colors hover:bg-muted/50"
                      onclick={() => selectCategoryById(child.id)}
                    >
                      <span class="size-2.5 shrink-0 rounded-full {colorMetaFor(child.id).dotClass}" aria-hidden="true"></span>
                      <div class="min-w-0 flex-1">
                        <p class="truncate text-sm font-bold leading-snug">
                          {#if child.icon !== null}<span aria-hidden="true">{child.icon} </span>{/if}{child.name}
                        </p>
                        <p class="text-xs text-muted-foreground tabular-nums">
                          {childStats.doneTasks}/{childStats.totalTasks}
                          {#if childStats.remainingMinutes > 0} · ~{childStats.remainingMinutes} dk{/if}
                        </p>
                      </div>
                      <ChevronRight class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    </button>
                  </li>
                {/each}
              </ul>
            {/if}

            {#if simpleFlatTopic}
              {@const topic = topics[0]!}
              {@const tasks = topicTasks(topic.id)}
              <div class="surface-sm space-y-2 p-2.5">
                {#if app.canEditPlan}
                  <div class="flex items-center gap-1">
                    <div class="min-w-0 flex-1">
                      {@render inlineAddForm(topic)}
                    </div>
                    <ActionMenu label={t('h.topicActions', { name: topic.name })} actions={topicActions(topic)} />
                  </div>
                {/if}
                {#if tasks.length === 0}
                  <p class="px-2 py-4 text-center text-xs text-muted-foreground">{t('h.noTasks')}</p>
                {:else}
                  <ul class="divide-y">
                    {#each tasks as task (task.id)}
                      <li>
                        <HierarchyTaskRow
                          {task}
                          inCurrentWeek={currentWeekTaskIds.has(task.id)}
                          selected={selectedTaskIds.has(task.id)}
                          canEdit={app.canEditPlan}
                          busy={app.busy || bulkBusy}
                          onToggleSelect={toggleTaskSelection}
                          onToggleDone={(target) => void toggleTaskDone(target)}
                          onAddToWeek={(target) => void addTaskToWeek(target)}
                          onStartFocus={startFocusOnTask}
                          onEdit={openTaskEdit}
                          onDelete={requestDeleteTask}
                        />
                      </li>
                    {/each}
                  </ul>
                {/if}
              </div>
            {:else}
              {#each topics as topic (topic.id)}
                {@const tasks = topicTasks(topic.id)}
                {@const tStats = topicSummaryStats(topic.id, visibleTasks)}
                {@const open = isTopicOpen(topic.id)}
                {@const topicOffer = scheduleState(tasks, currentWeekTaskIds)}
                <div class="surface-sm px-2.5 py-1.5">
                  <div class="flex items-center gap-1">
                    <button
                      type="button"
                      class="flex min-h-12 min-w-0 flex-1 items-center gap-2 text-left"
                      aria-expanded={open}
                      onclick={() => toggleTopic(topic.id)}
                    >
                      <ChevronRight class="size-4 shrink-0 text-muted-foreground transition-transform {open ? 'rotate-90' : ''}" />
                      <div class="min-w-0 flex-1">
                        <div class="flex flex-wrap items-center justify-between gap-2">
                          <span class="break-words text-sm font-bold leading-snug">{topic.name}</span>
                          <span class="text-xs text-muted-foreground tabular-nums">
                            {tStats.doneTasks}/{tStats.totalTasks}
                            {#if tStats.remainingMinutes > 0} · ~{tStats.remainingMinutes} dk{/if}
                          </span>
                        </div>
                        <Progress value={tStats.progressPercent} ariaLabel={topic.name} class="mt-1 h-1" />
                      </div>
                    </button>
                    {@render weekControl(topicOffer, t('h.addNamedAllToWeek', { name: topic.name }), () => void app.addTopicToCurrentWeek(topic.id))}
                    {#if app.canEditPlan}
                      <ActionMenu label={t('h.topicActions', { name: topic.name })} actions={topicActions(topic)} />
                    {/if}
                  </div>
                  {#if open}
                    <div class="mt-1 space-y-1.5 border-t pt-2 pl-4">
                      {#if app.canEditPlan}
                        {@render inlineAddForm(topic)}
                      {/if}
                      {#if tasks.length === 0}
                        <p class="px-2 py-2 text-xs text-muted-foreground">{t('h.noTasks')}</p>
                      {:else}
                        <ul class="divide-y">
                          {#each tasks as task (task.id)}
                            <li>
                              <HierarchyTaskRow
                                {task}
                                inCurrentWeek={currentWeekTaskIds.has(task.id)}
                                selected={selectedTaskIds.has(task.id)}
                                canEdit={app.canEditPlan}
                                busy={app.busy || bulkBusy}
                                onToggleSelect={toggleTaskSelection}
                                onToggleDone={(target) => void toggleTaskDone(target)}
                                onAddToWeek={(target) => void addTaskToWeek(target)}
                                onStartFocus={startFocusOnTask}
                                onEdit={openTaskEdit}
                                onDelete={requestDeleteTask}
                              />
                            </li>
                          {/each}
                        </ul>
                      {/if}
                    </div>
                  {/if}
                </div>
              {/each}
            {/if}

            {#if topics.length === 0 && childCategories.length === 0}
              <div class="surface-dashed space-y-2 p-6 text-center">
                <p class="text-sm text-muted-foreground">{t('h.noTopics')}</p>
                {#if app.canEditPlan}
                  <Button size="sm" disabled={app.busy || creatingDefaultTopic} onclick={() => void handleQuickAddTask(selected!)}>
                    <Plus class="size-4" /> İlk Görevi Ekle
                  </Button>
                {/if}
              </div>
            {/if}
          </div>
        {/if}
      </section>
    </div>
  {/if}

  <BulkActionBar
    selectedCount={selectedTaskIds.size}
    busy={app.busy || bulkBusy}
    onAddToWeek={bulkAddToWeek}
    onMarkDone={bulkMarkDone}
    onDelete={bulkDelete}
    onClear={clearSelection}
  />
</div>

{#snippet inlineAddForm(topic: Topic)}
  <form class="flex items-center gap-1.5" onsubmit={(event) => void submitInlineTask(topic, event)}>
    <Input
      value={inlineTitles[topic.id] ?? ''}
      oninput={(event) => (inlineTitles[topic.id] = event.currentTarget.value)}
      placeholder="Hızlı görev ekle... (örn. Türev soruları #4 ~30m)"
      aria-label={t('h.inlineAddLabel', { topic: topic.name })}
      class="h-10 flex-1 text-sm"
      maxlength={120}
      disabled={app.busy || inlineSavingTopicId === topic.id}
    />
    <Button
      type="submit"
      variant="ghost"
      size="icon"
      class="size-10 shrink-0 text-primary"
      aria-label={t('h.inlineAddLabel', { topic: topic.name })}
      disabled={app.busy || inlineSavingTopicId === topic.id || (inlineTitles[topic.id] ?? '').trim() === ''}
    >
      <Plus class="size-4" />
    </Button>
  </form>
{/snippet}

{#snippet weekControl(offer: ScheduleState, label: string, add: () => void)}
  {#if offer === 'add' && app.canEditPlan}
    <button
      type="button"
      class="grid size-10 shrink-0 place-items-center rounded-full text-primary hover:bg-muted disabled:opacity-40"
      aria-label={label}
      title={label}
      disabled={app.busy}
      onclick={add}
    >
      <CalendarPlus class="size-4" />
    </button>
  {:else if offer === 'scheduled'}
    <span class="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-bold text-primary">{t('h.inWeek')}</span>
  {/if}
{/snippet}

<CategoryModal
  open={categoryDialogOpen}
  editing={categoryEditing}
  parentId={categoryParentId}
  onClose={() => (categoryDialogOpen = false)}
  onDelete={async (category) => {
    categoryDialogOpen = false;
    await deleteCategory(category);
  }}
/>

<TopicModal
  open={topicDialogOpen}
  editing={topicEditing}
  categoryId={topicCategoryId}
  onClose={() => (topicDialogOpen = false)}
  onDelete={async (topic) => {
    topicDialogOpen = false;
    await deleteTopic(topic);
  }}
/>

<TaskModal
  open={taskDialogOpen}
  editing={taskEditing}
  topicId={taskTopicId}
  onClose={() => (taskDialogOpen = false)}
  onDelete={async (task) => {
    taskDialogOpen = false;
    requestDeleteTask(task);
    return true;
  }}
/>

<ImportModal open={importDialogOpen} onClose={() => (importDialogOpen = false)} />
