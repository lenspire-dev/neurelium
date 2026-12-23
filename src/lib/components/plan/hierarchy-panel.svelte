<script lang="ts">
  import { i18n, t } from '#lib/i18n/index.svelte.js';
  import { app } from '#lib/state/app.svelte.js';
  import { askConfirm } from '#lib/state/confirm.svelte.js';
  import { Button } from '#lib/components/ui/button/index.js';
  import { Input } from '#lib/components/ui/input/index.js';
  import { Label } from '#lib/components/ui/label/index.js';
  import Modal from '#lib/components/ui/modal.svelte';
  import EmojiPicker from '#lib/components/emoji-picker.svelte';
  import CategoryColorPicker from '#lib/components/category-color-picker.svelte';
  import WeightBadge from '#lib/components/weight-badge.svelte';
  import WeightPicker from '#lib/components/weight-picker.svelte';
  import TaskStatusBadge from '#lib/components/task-status-badge.svelte';
  import TaskFilterBar from '#lib/components/task-filter-bar.svelte';
  import {
    CATEGORY_COLOR_META,
    buildCategoryColorMap,
    hashCategoryColor,
    suggestCategoryColor
  } from '#lib/presentation/category-color.js';
  import { countCategoryImport, parseCategoryImport } from '#lib/presentation/json-import.js';
  import { getStarterTemplates, type StarterTemplate } from '#lib/presentation/starter-templates.js';
  import { parseQuickTaskLines } from '#lib/domain/algorithms/quick-tasks.js';
  import { calculateCategoryStatus } from '#lib/domain/algorithms/category-status.js';
  import { formatDate, formatPercent, formatTimestamp } from '#lib/presentation/format.js';
  import { TASK_STATUS_META } from '#lib/presentation/task-status.js';
  import {
    filterTasks,
    sortTasks,
    sortTopics,
    type SortDirection,
    type TaskFilterStatus,
    type TaskFilterWeight,
    type TaskSortKey
  } from '#lib/presentation/sorting.js';
  import { categoryDescendantIds, categoryPath } from '#lib/presentation/tree.js';
  import {
    scheduleState,
    tasksToSchedule,
    type ScheduleState
  } from '#lib/domain/algorithms/week-selection.js';
  import { startOfWeek } from '#lib/domain/algorithms/week.js';
  import ActionMenu, { type MenuAction } from '#lib/components/ui/action-menu.svelte';
  import { Progress } from '#lib/components/ui/progress/index.js';
  import type { CategoryColor } from '#lib/domain/models/category-color.js';
import type { CategoryStatus } from '#lib/domain/models/category-status.js';
  import { DEFAULT_WEIGHT_GRADE, normalizeWeightGrade, type WeightGrade } from '#lib/domain/models/weight.js';
  import type { TaskStatus } from '#lib/domain/models/task-status.js';
  import type { Category, StudyResource, Task, TaskStep, Topic } from '#lib/domain/models/hierarchy.js';
  import { asCategoryId, asTopicId, type CategoryId } from '#lib/domain/models/identifiers.js';
  import {
    CalendarPlus,
    Check,
    ChevronLeft,
    ChevronRight,
    FolderPlus,
    ListTree,
    Pencil,
    Plus,
    Search,
    Trash2,
    Upload,
    X
  } from '@lucide/svelte';

  const byName = (a: Category, b: Category) => a.name.localeCompare(b.name, i18n.tag);

  let selectedId = $state<string | null>(null);
  let mobileDetail = $state(false);
  let searching = $state(false);
  let toggledTopics = $state(new Set<string>());

  let categoryDialogOpen = $state(false);
  let categoryEditing = $state<Category | null>(null);
  let categoryParentId = $state<CategoryId | null>(null);
  let categoryName = $state('');
  let categoryIcon = $state<string | null>(null);
  let categoryWeight = $state<WeightGrade>(DEFAULT_WEIGHT_GRADE);
  let categoryColor = $state<CategoryColor | null>(null);
  let categoryStatus = $state<CategoryStatus | 'auto'>('auto');
  let categoryFormError = $state<string | null>(null);

  let topicDialogOpen = $state(false);
  let topicEditing = $state<Topic | null>(null);
  let topicCategoryId = $state<CategoryId | ''>('');
  let topicName = $state('');
  let topicFormError = $state<string | null>(null);

  let taskDialogOpen = $state(false);
  let taskEditing = $state<Task | null>(null);
  let taskTopicId = $state<string>('');
  let taskTitle = $state('');
  let taskIcon = $state<string | null>(null);
  let taskWeight = $state<WeightGrade>(DEFAULT_WEIGHT_GRADE);
  let taskStatus = $state<TaskStatus>('todo');
  let taskDoneDate = $state('');
  let taskEstimatedMinutes = $state('');
  let taskRecurrenceRule = $state('');
  let taskSrEnabled = $state(false);
  let taskSubtasks = $state<TaskStep[]>([]);
  let newSubtaskTitle = $state('');
  let taskStudyLinks = $state<StudyResource[]>([]);
  let newLinkTitle = $state('');
  let newLinkUrl = $state('');
  let taskDetailsOpen = $state(false);
  let taskFormError = $state<string | null>(null);

  let taskSort = $state<TaskSortKey>('created');
  let taskSortDirection = $state<SortDirection>('desc');
  let taskFilterStatus = $state<TaskFilterStatus>('all');
  let taskFilterWeight = $state<TaskFilterWeight>('all');
  let taskQuery = $state('');

  let importDialogOpen = $state(false);
  let importJson = $state('');
  let importError = $state<string | null>(null);
  let inlineTitles = $state<Record<string, string>>({});
  let inlineSavingTopicId = $state<string | null>(null);
  let applyingTemplateId = $state<string | null>(null);
  let templates = $derived(getStarterTemplates(i18n.locale));

  const IMPORT_TEMPLATE = JSON.stringify(
    {
      name: 'Mathematics',
      icon: '📐',
      weight: 3,
      subcategories: [
        {
          name: 'Algebra',
          icon: '🧮',
          topics: [
            {
              name: 'Equations',
              tasks: [{ title: 'Solve exercises', icon: '✏️', weight: 2 }]
            }
          ]
        }
      ]
    },
    null,
    2
  );

  let importPreview = $derived.by(() => {
    if (importJson.trim() === '') return null;
    try {
      return countCategoryImport(parseCategoryImport(importJson));
    } catch {
      return null;
    }
  });

  let categoryColors = $derived(buildCategoryColorMap(app.categories));
  let rootCategories = $derived(
    app.categories.filter((category) => category.parentId === null).sort(byName)
  );
  let selected = $derived(
    app.categories.find((category) => category.id === selectedId) ?? rootCategories[0] ?? null
  );
  let path = $derived(categoryPath(selected?.id ?? null, app.categories));
  let rootId = $derived(path[0]?.id ?? null);
  let childCategories = $derived(
    app.categories.filter((category) => category.parentId === selected?.id).sort(byName)
  );
  let topics = $derived(
    sortTopics(
      app.topics.filter((topic) => topic.categoryId === selected?.id),
      'name'
    )
  );
  let currentWeekTaskIds = $derived(
    new Set(app.entriesWithTask().map((item) => item.task.id))
  );
  let searchResults = $derived(
    sortTasks(
      filterTasks(app.tasks, {
        status: taskFilterStatus,
        weight: taskFilterWeight,
        query: taskQuery
      }),
      taskSort,
      taskSortDirection
    )
  );

  function statusFor(categoryId: CategoryId) {
    return calculateCategoryStatus({
      categoryId,
      categories: app.categories,
      topics: app.topics,
      tasks: app.tasks,
      overrideMode: app.workspace?.categoryOverrideMode ?? 'any'
    });
  }

  function selectCategory(category: Category) {
    selectedId = category.id;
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

  /** A category with a single topic starts open; otherwise topics start folded. */
  function isTopicOpen(id: string): boolean {
    return toggledTopics.has(id) !== (topics.length === 1);
  }

  function toggleTopic(id: string) {
    const next = new Set(toggledTopics);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    toggledTopics = next;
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

  function pathLabel(task: Task): string {
    const topic = app.topicForTask(task);
    if (topic === undefined) return '';
    return [...categoryPath(topic.categoryId, app.categories).map((item) => item.name), topic.name].join(' / ');
  }

  async function deleteEditedTask() {
    const task = taskEditing;
    if (task === null) return;
    const deleted = await deleteTask(task);
    if (deleted) taskDialogOpen = false;
  }

  function openCategoryCreate(parentId: CategoryId | null) {
    categoryEditing = null;
    categoryParentId = parentId;
    categoryName = '';
    categoryIcon = null;
    categoryWeight = DEFAULT_WEIGHT_GRADE;
    categoryColor = parentId === null ? suggestCategoryColor(app.categories) : null;
    categoryFormError = null;
    categoryDialogOpen = true;
  }

  function openCategoryEdit(category: Category) {
    categoryEditing = category;
    categoryParentId = category.parentId;
    categoryName = category.name;
    categoryIcon = category.icon;
    categoryWeight = normalizeWeightGrade(category.importanceWeight);
    categoryColor = category.color;
    categoryStatus = category.statusOverride ?? 'auto';
    categoryFormError = null;
    categoryDialogOpen = true;
  }

  function openTopicCreate(categoryId: CategoryId | '') {
    topicEditing = null;
    topicCategoryId = categoryId;
    topicName = '';
    topicFormError = null;
    topicDialogOpen = true;
  }

  function openTopicEdit(topic: Topic) {
    topicEditing = topic;
    topicCategoryId = topic.categoryId;
    topicName = topic.name;
    topicFormError = null;
    topicDialogOpen = true;
  }

  const MAX_TASK_SUBTASKS = 30;
  const MAX_TASK_STUDY_LINKS = 10;

  function makeInlineId(prefix: string): string {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `${prefix}-${crypto.randomUUID()}`;
    }
    return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  }

  function addSubtask() {
    const trimmed = newSubtaskTitle.trim();
    if (trimmed === '' || taskSubtasks.length >= MAX_TASK_SUBTASKS) return;
    taskSubtasks = [
      ...taskSubtasks,
      {
        id: makeInlineId('step'),
        title: trimmed,
        done: false,
        order: taskSubtasks.length
      }
    ];
    newSubtaskTitle = '';
    taskFormError = null;
  }

  function removeSubtask(id: string) {
    taskSubtasks = taskSubtasks
      .filter((step) => step.id !== id)
      .map((step, index) => ({ ...step, order: index }));
  }

  function addStudyLink() {
    const title = newLinkTitle.trim();
    const url = newLinkUrl.trim();
    if (title === '' || url === '' || taskStudyLinks.length >= MAX_TASK_STUDY_LINKS) return;
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        taskFormError = 'Link geçerli bir https:// adresi olmalıdır.';
        return;
      }
    } catch {
      taskFormError = 'Link geçerli bir https:// adresi olmalıdır.';
      return;
    }
    taskStudyLinks = [
      ...taskStudyLinks,
      {
        id: makeInlineId('link'),
        title,
        url
      }
    ];
    newLinkTitle = '';
    newLinkUrl = '';
    taskFormError = null;
  }

  function removeStudyLink(id: string) {
    taskStudyLinks = taskStudyLinks.filter((link) => link.id !== id);
  }

  function openTaskCreate(topicId: string) {
    taskEditing = null;
    taskTopicId = topicId;
    taskTitle = '';
    taskIcon = null;
    taskWeight = DEFAULT_WEIGHT_GRADE;
    taskStatus = 'todo';
    taskDoneDate = '';
    taskEstimatedMinutes = '';
    taskRecurrenceRule = '';
    taskSrEnabled = false;
    taskSubtasks = [];
    newSubtaskTitle = '';
    taskStudyLinks = [];
    newLinkTitle = '';
    newLinkUrl = '';
    taskDetailsOpen = false;
    taskFormError = null;
    taskDialogOpen = true;
  }

  function openTaskEdit(task: Task) {
    taskEditing = task;
    taskTopicId = task.topicId;
    taskTitle = task.title;
    taskIcon = task.icon;
    taskWeight = normalizeWeightGrade(task.taskWeight);
    taskStatus = task.status;
    taskDoneDate = task.doneDate ?? '';
    taskEstimatedMinutes =
      task.estimatedMinutes !== undefined && task.estimatedMinutes !== null
        ? String(task.estimatedMinutes)
        : '';
    taskRecurrenceRule = task.recurrenceRule ?? '';
    taskSrEnabled = task.srEnabled ?? false;
    taskSubtasks = (task.subtasks ?? []).map((step, index) => ({
      id: step.id,
      title: step.title,
      done: step.done,
      order: index
    }));
    newSubtaskTitle = '';
    taskStudyLinks = (task.studyLinks ?? []).map((link) => ({
      id: link.id,
      title: link.title,
      url: link.url
    }));
    newLinkTitle = '';
    newLinkUrl = '';
    taskDetailsOpen =
      taskEstimatedMinutes !== '' ||
      taskRecurrenceRule !== '' ||
      taskSrEnabled ||
      taskSubtasks.length > 0 ||
      taskStudyLinks.length > 0;
    taskFormError = null;
    taskDialogOpen = true;
  }

  async function saveCategory(event: SubmitEvent) {
    event.preventDefault();
    categoryFormError = null;
    if (categoryName.trim() === '') {
      categoryFormError = t('cat.nameRequired');
      return;
    }
    if (categoryParentId === undefined) return;
    if (categoryEditing !== null) {
      await app.updateCategory(
        categoryEditing.id,
        categoryName.trim(),
        categoryWeight,
        categoryIcon,
        categoryColor
      );
      const override = categoryStatus === 'auto' ? null : categoryStatus;
      if (app.error === null && override !== (categoryEditing.statusOverride ?? null)) {
        await app.setCategoryStatusOverride(categoryEditing.id, override);
      }
    } else {
      await app.addCategory(
        categoryParentId,
        categoryName.trim(),
        categoryWeight,
        categoryIcon,
        categoryColor
      );
    }
    if (app.error === null) {
      categoryDialogOpen = false;
    } else {
      categoryFormError = app.error;
      app.clearError();
    }
  }

  async function saveTopic(event: SubmitEvent) {
    event.preventDefault();
    topicFormError = null;
    if (topicName.trim() === '') {
      topicFormError = t('topic.nameRequired');
      return;
    }
    if (topicCategoryId === '') return;
    if (topicEditing !== null) {
      await app.updateTopic(topicEditing.id, topicName.trim());
    } else {
      await app.addTopic(topicCategoryId, topicName.trim());
    }
    if (app.error === null) {
      topicDialogOpen = false;
    } else {
      topicFormError = app.error;
      app.clearError();
    }
  }

  async function saveTask(event: SubmitEvent) {
    event.preventDefault();
    taskFormError = null;
    if (taskTitle.trim() === '') {
      taskFormError = t('task.titleRequired');
      return;
    }
    if (taskTopicId === '') return;

    const rawMinutes = String(taskEstimatedMinutes).trim();
    let estimatedMinutes: number | null = null;
    if (rawMinutes !== '') {
      const parsed = Number(rawMinutes);
      if (!Number.isInteger(parsed) || parsed < 5 || parsed > 480) {
        taskFormError = 'Tahmini süre 5 ile 480 dakika arasında bir tam sayı olmalıdır.';
        return;
      }
      estimatedMinutes = parsed;
    }

    const recurrenceRule = taskRecurrenceRule.trim() === '' ? null : taskRecurrenceRule.trim();
    const subtasks: readonly TaskStep[] = taskSubtasks.map((step, index) => ({
      id: step.id,
      title: step.title,
      done: step.done,
      order: index
    }));
    const studyLinks: readonly StudyResource[] = taskStudyLinks.map((link) => ({
      id: link.id,
      title: link.title,
      url: link.url
    }));
    const v3Options = {
      estimatedMinutes,
      recurrenceRule,
      srEnabled: taskSrEnabled,
      subtasks,
      studyLinks
    };

    const doneDate = taskStatus === 'done' ? taskDoneDate || null : null;
    if (taskEditing !== null) {
      await app.updateTask(
        taskEditing.id,
        taskTitle.trim(),
        taskWeight,
        taskIcon,
        taskStatus,
        doneDate,
        v3Options
      );
    } else {
      await app.addTask(
        asTopicId(taskTopicId),
        taskTitle.trim(),
        taskWeight,
        taskIcon,
        taskStatus,
        doneDate,
        v3Options
      );
    }
    if (app.error === null) {
      taskDialogOpen = false;
    } else {
      taskFormError = app.error;
      app.clearError();
    }
  }

  function openImport() {
    importJson = '';
    importError = null;
    importDialogOpen = true;
  }

  async function readImportFile(event: Event) {
    const file = (event.currentTarget as HTMLInputElement).files?.[0];
    if (file === undefined) return;
    importJson = await file.text();
    importError = null;
  }

  function downloadImportTemplate() {
    const url = URL.createObjectURL(new Blob([IMPORT_TEMPLATE], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'neurelium-import-template.json';
    link.click();
    URL.revokeObjectURL(url);
  }

  async function submitImport(event: SubmitEvent) {
    event.preventDefault();
    importError = null;
    try {
      const input = parseCategoryImport(importJson);
      await app.importCategoryTree(input);
      if (app.error === null) importDialogOpen = false;
      else importError = app.error;
    } catch (error) {
      importError = error instanceof Error ? error.message : t('import.failed');
    }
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

  async function deleteTask(task: Task): Promise<boolean> {
    const confirmed = await askConfirm({
      title: t('del.taskTitle'),
      description: t('del.taskBody', { name: task.title }),
      confirmLabel: t('common.delete'),
      destructive: true
    });
    if (!confirmed) return false;
    await app.removeTask(task.id);
    return true;
  }

  function colorMetaFor(categoryId: string) {
    const key = categoryColors.get(asCategoryId(categoryId));
    return key === undefined ? CATEGORY_COLOR_META.amber : CATEGORY_COLOR_META[key];
  }

  function topicTasks(topicId: string): Task[] {
    return sortTasks(app.tasksForTopic(topicId), 'created', 'desc');
  }

  async function applyTemplate(template: StarterTemplate) {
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
      const createdId = await app.addTask(topic.id, title, weight);
      if (createdId !== null && app.error === null) {
        inlineTitles[topic.id] = '';
      }
    } finally {
      inlineSavingTopicId = null;
    }
  }
</script>


<div class="space-y-4">
  <header class="flex min-h-11 items-center justify-between gap-2">
    <h2 class={searching ? 'text-xl font-bold tracking-tight' : 'sr-only'}>
      {searching ? t('h.searchTitle') : t('h.title')}
    </h2>
    {#if !searching}<span aria-hidden="true"></span>{/if}
    <div class="flex items-center">
      {#if app.categories.length > 0}
        <button
          type="button"
          class="grid size-11 place-items-center rounded-full text-muted-foreground hover:bg-muted"
          aria-label={t(searching ? 'h.closeSearch' : 'filter.searchTasks')}
          aria-pressed={searching}
          onclick={toggleSearch}
        >
          {#if searching}<X class="size-5" />{:else}<Search class="size-5" />{/if}
        </button>
      {/if}
      {#if app.canEditPlan && !searching}
        <ActionMenu
          label={t('h.listActions')}
          actions={[
            { label: t('h.addCategory'), icon: FolderPlus, onSelect: () => openCategoryCreate(null) },
            { label: t('h.import'), icon: Upload, onSelect: openImport }
          ]}
        />
      {/if}
    </div>
  </header>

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

  {#if app.categories.length === 0}
    <div class="space-y-4">
      <div class="surface-dashed p-8 text-center">
        <ListTree class="mx-auto size-8 text-muted-foreground" />
        <h3 class="mt-3 text-base font-semibold">{t('h.noCategories')}</h3>
        <p class="mt-1 text-sm text-muted-foreground">{t('h.noCategoriesHint')}</p>
        {#if app.canEditPlan}
          <Button class="mt-4" onclick={() => openCategoryCreate(null)}>
            <Plus class="size-4" /> {t('h.addFirstCategory')}
          </Button>
        {/if}
      </div>

      {#if app.canEditPlan}
        <section class="space-y-3" aria-labelledby="templates-title">
          <div class="text-center">
            <h4 id="templates-title" class="text-sm font-semibold">{t('h.templatesTitle')}</h4>
            <p class="text-xs text-muted-foreground">{t('h.templatesHint')}</p>
          </div>
          <div class="grid gap-3 sm:grid-cols-3">
            {#each templates as template (template.id)}
              {@const meta = CATEGORY_COLOR_META[template.color]}
              <button
                type="button"
                class="surface-sm flex flex-col items-start gap-2 p-4 text-left transition-colors hover:bg-muted/60 disabled:opacity-50"
                disabled={app.busy || applyingTemplateId !== null}
                onclick={() => applyTemplate(template)}
              >
                <div class="flex w-full items-center justify-between gap-2">
                  <span class="flex items-center gap-2">
                    <span class="size-2.5 shrink-0 rounded-full {meta.dotClass}" aria-hidden="true"></span>
                    <span class="text-xl" aria-hidden="true">{template.icon}</span>
                  </span>
                  <span class="rounded-full bg-primary/10 px-2.5 py-0.5 text-[11px] font-bold text-primary">
                    {applyingTemplateId === template.id ? '…' : t('h.useTemplate')}
                  </span>
                </div>
                <span class="font-heading text-sm font-bold leading-snug">{template.label}</span>
                <span class="text-xs leading-snug text-muted-foreground">{template.description}</span>
              </button>
            {/each}
          </div>
        </section>
      {/if}
    </div>
  {:else if searching}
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
      <ul class="space-y-2">
        {#each searchResults as task (task.id)}
          <li class="surface-sm px-3">
            {@render taskRow(task, pathLabel(task))}
          </li>
        {/each}
      </ul>
    {/if}
  {:else}
    <div class="grid gap-4 lg:grid-cols-[20rem_1fr]">
      <section class={mobileDetail ? 'hidden lg:block' : ''} aria-label={t('h.tree')}>
        <ul class="space-y-2">
          {#each rootCategories as category (category.id)}
            {@render categoryRow(category, rootId === category.id)}
          {/each}
        </ul>
        {#if app.canEditPlan}
          {@render addButton(t('h.addCategory'), () => openCategoryCreate(null))}
        {/if}
      </section>

      <section class={mobileDetail ? 'min-w-0' : 'hidden min-w-0 lg:block'} aria-label={t('h.details')}>
        {#if selected}
          {@const status = statusFor(selected.id)}
          {@const offer = scheduleState(app.tasksInCategory(selected.id), currentWeekTaskIds)}
          <div class="space-y-3">
            <div class="surface p-3">
              <div class="flex items-center gap-1">
                <button
                  type="button"
                  class="grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted {selected.parentId === null ? 'lg:hidden' : ''}"
                  aria-label={t(selected.parentId === null ? 'h.back' : 'h.backParent')}
                  onclick={goBack}
                >
                  <ChevronLeft class="size-5" />
                </button>
                <div class="min-w-0 flex-1">
                  {#if path.length > 1}
                    <p class="truncate text-xs text-muted-foreground">
                      {path.slice(0, -1).map((item) => item.name).join(' / ')}
                    </p>
                  {/if}
                  <h3 class="flex items-center gap-2 font-heading text-lg font-bold leading-tight">
                    <span class="size-3 shrink-0 rounded-full {colorMetaFor(selected.id).dotClass}" aria-hidden="true"></span>
                    {#if selected.icon !== null}<span aria-hidden="true">{selected.icon}</span>{/if}
                    <span class="min-w-0 break-words">{selected.name}</span>
                  </h3>
                </div>
                {#if app.canEditPlan}
                  <ActionMenu label={t('h.categoryActions', { name: selected.name })} actions={categoryActions(selected)} />
                {/if}
              </div>

              <div class="mt-2 flex flex-wrap items-center gap-2 px-1">
                <WeightBadge value={selected.importanceWeight} />
                <TaskStatusBadge status={status.status} />
                <span class="text-xs text-muted-foreground">
                  {t('h.progress', { percent: formatPercent(status.completionPercentage), done: status.completedTasks, total: status.totalTasks })}
                </span>
                {#if status.overridden}
                  <span class="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">{t('h.manual')}</span>
                {/if}
              </div>
              <Progress
                value={status.completionPercentage}
                ariaLabel={t('progress.category', {
                  name: selected.name,
                  percent: formatPercent(status.completionPercentage)
                })}
                class="mt-2"
              />

              {#if app.canEditPlan && offer === 'add'}
                <Button class="mt-3 h-11 w-full" disabled={app.busy} onclick={() => app.addCategoryToCurrentWeek(selected!.id)}>
                  <CalendarPlus class="size-4" /> {t('h.addAllToWeek', { n: tasksToSchedule(app.tasksInCategory(selected.id), currentWeekTaskIds).length })}
                </Button>
              {:else if offer === 'scheduled'}
                <p class="mt-3 flex items-center gap-1.5 px-1 text-sm font-medium text-primary">
                  <Check class="size-4" /> {t('h.allInWeek')}
                </p>
              {/if}
            </div>

            {#if childCategories.length > 0}
              <ul class="space-y-2" aria-label={t('h.subcategories')}>
                {#each childCategories as child (child.id)}
                  {@render categoryRow(child, false)}
                {/each}
              </ul>
            {/if}

            {#each topics as topic (topic.id)}
              {@const tasks = topicTasks(topic.id)}
              {@const open = isTopicOpen(topic.id)}
              {@const topicOffer = scheduleState(tasks, currentWeekTaskIds)}
              <div class="surface-sm px-2 py-1">
                <div class="flex items-center gap-1">
                  <button
                    type="button"
                    class="flex min-h-12 min-w-0 flex-1 items-center gap-2 text-left"
                    aria-expanded={open}
                    onclick={() => toggleTopic(topic.id)}
                  >
                    <ChevronRight class="size-4 shrink-0 text-muted-foreground transition-transform {open ? 'rotate-90' : ''}" />
                    <span class="min-w-0 flex-1">
                      <span class="block break-words text-sm font-bold leading-snug">{topic.name}</span>
                      <span class="block text-xs text-muted-foreground">
                        {t('h.doneOf', { done: tasks.filter((task) => task.status === 'done').length, total: tasks.length })}
                      </span>
                    </span>
                  </button>
                  {@render weekControl(topicOffer, t('h.addNamedAllToWeek', { name: topic.name }), () => app.addTopicToCurrentWeek(topic.id))}
                  {#if app.canEditPlan}
                    <ActionMenu label={t('h.topicActions', { name: topic.name })} actions={topicActions(topic)} />
                  {/if}
                </div>
                {#if open}
                  {#if tasks.length === 0}
                    <p class="px-6 pb-2 text-xs text-muted-foreground">{t('h.noTasks')}</p>
                  {:else}
                    <ul class="divide-y border-t pl-6">
                      {#each tasks as task (task.id)}
                        <li>{@render taskRow(task, null)}</li>
                      {/each}
                    </ul>
                  {/if}
                  {#if app.canEditPlan}
                    <form
                      class="flex items-center gap-1.5 border-t py-1.5 pl-6 pr-1"
                      onsubmit={(event) => submitInlineTask(topic, event)}
                    >
                      <Input
                        value={inlineTitles[topic.id] ?? ''}
                        oninput={(event) => (inlineTitles[topic.id] = event.currentTarget.value)}
                        placeholder={t('h.inlineAddPlaceholder')}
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
                  {/if}
                {/if}
              </div>
            {/each}

            {#if topics.length === 0 && childCategories.length === 0}
              <p class="surface-dashed p-6 text-center text-sm text-muted-foreground">{t('h.noTopics')}</p>
            {/if}
            {#if app.canEditPlan}
              {@render addButton(t('h.addTopic'), () => openTopicCreate(selected!.id))}
            {/if}
          </div>
        {/if}
      </section>
    </div>
  {/if}
</div>

{#snippet categoryRow(category: Category, current: boolean)}
  {@const status = statusFor(category.id)}
  {@const offer = scheduleState(app.tasksInCategory(category.id), currentWeekTaskIds)}
  <li class="surface-sm flex items-center gap-1 pr-1 {current ? 'lg:bg-muted' : ''}">
    <button
      type="button"
      class="flex min-h-16 min-w-0 flex-1 items-center gap-3 py-2 pl-3 text-left"
      aria-current={current ? 'true' : undefined}
      onclick={() => selectCategory(category)}
    >
      <span class="size-3 shrink-0 rounded-full {colorMetaFor(category.id).dotClass}" aria-hidden="true"></span>
      <span class="min-w-0 flex-1">
        <span class="block break-words text-[15px] font-bold leading-snug">
          {#if category.icon !== null}<span aria-hidden="true">{category.icon}</span>{/if}
          {category.name}
        </span>
        <span class="block text-xs text-muted-foreground">
          {t('h.doneOf', { done: status.completedTasks, total: status.totalTasks })}
        </span>
        <Progress
          value={status.completionPercentage}
          ariaLabel={t('progress.category', {
            name: category.name,
            percent: formatPercent(status.completionPercentage)
          })}
          class="mt-1.5"
        />
      </span>
    </button>
    <span class="flex w-16 shrink-0 justify-end">
      {@render weekControl(offer, t('h.addNamedAllToWeek', { name: category.name }), () => app.addCategoryToCurrentWeek(category.id))}
    </span>
    <ChevronRight class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
  </li>
{/snippet}

{#snippet weekControl(offer: ScheduleState, label: string, add: () => void)}
  {#if offer === 'add' && app.canEditPlan}
    <button
      type="button"
      class="grid size-11 shrink-0 place-items-center rounded-full text-primary hover:bg-muted disabled:opacity-40"
      aria-label={label}
      title={label}
      disabled={app.busy}
      onclick={add}
    >
      <CalendarPlus class="size-5" />
    </button>
  {:else if offer === 'scheduled'}
    <span class="shrink-0 rounded-full bg-primary/10 px-2 py-1 text-[11px] font-bold text-primary">{t('h.inWeek')}</span>
  {/if}
{/snippet}

{#snippet taskText(task: Task, context: string | null)}
  <span class="line-clamp-2 break-words text-sm leading-snug {task.status === 'done' ? 'text-muted-foreground line-through' : ''}">
    {#if task.icon !== null}<span aria-hidden="true">{task.icon}</span>{/if}
    {task.title}
  </span>
  {#if context !== null}
    <span class="block truncate text-xs text-muted-foreground">{context}</span>
  {/if}
  <span class="mt-1 flex flex-wrap items-center gap-1.5">
    <WeightBadge value={task.taskWeight} />
    {#if task.status !== 'todo'}<TaskStatusBadge status={task.status} />{/if}
  </span>
{/snippet}

{#snippet taskRow(task: Task, context: string | null)}
  <div class="flex items-center gap-1">
    {#if app.canEditPlan}
      <button
        type="button"
        class="block min-h-12 min-w-0 flex-1 py-2 text-left"
        aria-label={t('h.editTaskNamed', { name: task.title })}
        onclick={() => openTaskEdit(task)}
      >
        {@render taskText(task, context)}
      </button>
    {:else}
      <div class="min-h-12 min-w-0 flex-1 py-2">{@render taskText(task, context)}</div>
    {/if}
    {@render weekControl(
      currentWeekTaskIds.has(task.id) ? 'scheduled' : 'add',
      t('ms.addNamedToWeek', { name: task.title }),
      () => app.addTaskToCurrentWeek(task.id)
    )}
  </div>
{/snippet}

{#snippet addButton(label: string, onclick: () => void)}
  <button
    type="button"
    class="surface-dashed mt-2 flex min-h-11 w-full items-center justify-center gap-1.5 text-sm font-bold text-muted-foreground hover:text-foreground"
    {onclick}
  >
    <Plus class="size-4" /> {label}
  </button>
{/snippet}

<Modal
  bind:open={importDialogOpen}
  title={t('import.title')}
  description={t('import.description')}
>
  <form class="space-y-4" onsubmit={submitImport}>
    <div class="space-y-2">
      <div class="flex items-center justify-between gap-2">
        <Label for="import-file">{t('import.file')}</Label>
        <Button type="button" size="sm" variant="ghost" onclick={downloadImportTemplate}>
          {t('import.template')}
        </Button>
      </div>
      <Input
        id="import-file"
        type="file"
        accept=".json,application/json"
        onchange={readImportFile}
      />
    </div>
    <div class="space-y-2">
      <Label for="import-json">{t('import.paste')}</Label>
      <textarea
        id="import-json"
        bind:value={importJson}
        rows="12"
        spellcheck="false"
        class="w-full resize-y rounded-xl border bg-card px-3 py-2 font-mono text-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        placeholder={`{
  "name": "Mathematics",
  "icon": "📐",
  "weight": 3,
  "subcategories": [
    {
      "name": "Algebra",
      "icon": "🧮",
      "topics": [
        {
          "name": "Equations",
          "tasks": [{ "title": "Solve exercises", "icon": "✏️", "weight": 2 }]
        }
      ]
    }
  ]
}`}
      ></textarea>
      <p class="text-xs text-muted-foreground">
        {t('import.hint')}
      </p>
      {#if importPreview !== null}
        <p class="text-xs font-medium">
          {t(importPreview.categories === 1 ? 'h.categoryCountOne' : 'h.categoryCountMany', { n: importPreview.categories })} ·
          {t(importPreview.topics === 1 ? 'h.topicCountOne' : 'h.topicCountMany', { n: importPreview.topics })} ·
          {t(importPreview.tasks === 1 ? 'h.taskCountOne' : 'h.taskCountMany', { n: importPreview.tasks })}
        </p>
      {/if}
    </div>
    {#if importError !== null}
      <p class="text-sm text-destructive" role="alert">{importError}</p>
    {/if}
    <div class="flex justify-end gap-2">
      <Button type="button" variant="outline" onclick={() => (importDialogOpen = false)}>
        {t('common.cancel')}
      </Button>
      <Button type="submit" disabled={app.busy || importJson.trim() === ''}>
        {t(app.busy ? 'import.importing' : 'import.submit')}
      </Button>
    </div>
  </form>
</Modal>

<Modal
  bind:open={categoryDialogOpen}
  title={t(categoryEditing ? 'cat.edit' : categoryParentId ? 'cat.addSub' : 'cat.add')}
  description={categoryEditing
    ? t('cat.editHint')
    : categoryParentId
      ? t('cat.addSubHint')
      : t('cat.addHint')}
  onOpenChange={(open) => {
    if (!open) categoryFormError = null;
  }}
>
  <form class="space-y-4" onsubmit={saveCategory} novalidate>
    <div class="space-y-2">
      <Label for="category-name">{t('field.name')}</Label>
      <Input
        id="category-name"
        bind:value={categoryName}
        placeholder={t('cat.namePlaceholder')}
        required
        autofocus
        oninput={() => (categoryFormError = null)}
      />
    </div>
    <EmojiPicker bind:value={categoryIcon} label={t('cat.icon')} />
    <CategoryColorPicker
      bind:value={categoryColor}
      hasParent={categoryParentId !== null}
      parentColor={categoryParentId === null
        ? null
        : (categoryColors.get(categoryParentId) ?? null)}
      autoColor={categoryParentId === null && categoryEditing !== null
        ? hashCategoryColor(categoryEditing.id)
        : null}
    />
    <WeightPicker bind:value={categoryWeight} label={t('cat.importance')} />
    {#if categoryEditing !== null}
      <div class="space-y-2">
        <Label for="category-status">{t('common.status')}</Label>
        <select
          id="category-status"
          class="select-field"
          bind:value={categoryStatus}
        >
          <option value="auto">{t('h.automatic')}</option>
          {#each TASK_STATUS_META.filter((meta) => meta.value !== 'skipped') as meta (meta.value)}
            <option value={meta.value}>{t(meta.labelKey)}</option>
          {/each}
        </select>
      </div>
      <p class="text-xs text-muted-foreground">{t('h.createdAt', { date: formatTimestamp(categoryEditing.createdAt) })}</p>
    {/if}
    {#if categoryFormError}
      <p class="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">
        {categoryFormError}
      </p>
    {/if}
    <div class="flex justify-end gap-2">
      <Button type="button" variant="outline" onclick={() => (categoryDialogOpen = false)}>
        {t('common.cancel')}
      </Button>
      <Button type="submit" disabled={app.busy}>{t('common.save')}</Button>
    </div>
  </form>
</Modal>

<Modal
  bind:open={topicDialogOpen}
  title={t(topicEditing ? 'topic.edit' : 'h.addTopic')}
  description={topicEditing
    ? t('topic.editHint')
    : t('topic.addHint')}
  onOpenChange={(open) => {
    if (!open) topicFormError = null;
  }}
>
  <form class="space-y-4" onsubmit={saveTopic} novalidate>
    <div class="space-y-2">
      <Label for="topic-name">{t('field.name')}</Label>
      <Input
        id="topic-name"
        bind:value={topicName}
        placeholder={t('topic.namePlaceholder')}
        required
        autofocus
        oninput={() => (topicFormError = null)}
      />
    </div>
    {#if topicEditing !== null}
      <p class="text-xs text-muted-foreground">{t('h.createdAt', { date: formatTimestamp(topicEditing.createdAt) })}</p>
    {/if}
    {#if topicFormError}
      <p class="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">
        {topicFormError}
      </p>
    {/if}
    <div class="flex justify-end gap-2">
      <Button type="button" variant="outline" onclick={() => (topicDialogOpen = false)}>
        {t('common.cancel')}
      </Button>
      <Button type="submit" disabled={app.busy}>{t('common.save')}</Button>
    </div>
  </form>
</Modal>

<Modal
  bind:open={taskDialogOpen}
  title={t(taskEditing ? 'task.edit' : 'h.addTask')}
  description={t('task.hint')}
  onOpenChange={(open) => {
    if (!open) taskFormError = null;
  }}
>
  <form class="space-y-4" onsubmit={saveTask} novalidate>
    <div class="space-y-2">
      <Label for="task-title">{t('common.title')}</Label>
      <Input
        id="task-title"
        bind:value={taskTitle}
        placeholder={t('task.titlePlaceholder')}
        required
        autofocus
        oninput={() => (taskFormError = null)}
      />
    </div>
    <EmojiPicker bind:value={taskIcon} label={t('task.icon')} />
    <WeightPicker bind:value={taskWeight} label={t('task.weight')} />
    <div class="grid gap-3 sm:grid-cols-2">
      <div class="space-y-2">
        <Label for="task-status">{t('common.status')}</Label>
        <select
          id="task-status"
          class="select-field"
          bind:value={taskStatus}
        >
          {#each TASK_STATUS_META as meta (meta.value)}
            <option value={meta.value}>{t(meta.labelKey)}</option>
          {/each}
        </select>
      </div>
      <div class="space-y-2">
        <Label for="task-done-date">{t('filter.doneDate')}</Label>
        <Input
          id="task-done-date"
          type="date"
          bind:value={taskDoneDate}
          disabled={taskStatus !== 'done'}
        />
      </div>
    </div>
    <details
      class="rounded-xl border bg-muted/30 px-3 py-2"
      bind:open={taskDetailsOpen}
    >
      <summary class="cursor-pointer select-none py-1 text-sm font-semibold text-foreground">
        Çalışma Detayları: Süre, Tekrar, Alt Adımlar, Linkler
      </summary>
      <div class="mt-3 space-y-4 border-t pt-3">
        <div class="grid gap-3 sm:grid-cols-2">
          <div class="space-y-1.5">
            <Label for="task-estimated-minutes">Tahmini Süre (dk)</Label>
            <Input
              id="task-estimated-minutes"
              type="number"
              min={5}
              max={480}
              step={5}
              placeholder="Örn. 30"
              bind:value={taskEstimatedMinutes}
              oninput={() => (taskFormError = null)}
            />
          </div>
          <div class="space-y-1.5">
            <Label for="task-recurrence-rule">Tekrar Kuralı</Label>
            <select
              id="task-recurrence-rule"
              class="select-field"
              bind:value={taskRecurrenceRule}
            >
              <option value="">Yok</option>
              <option value="daily">Her Gün</option>
              <option value="weekdays:1,2,3,4,5">Hafta İçi</option>
              <option value="times_per_week:3">Haftada 3</option>
            </select>
          </div>
        </div>

        <label class="flex cursor-pointer items-center gap-2.5 text-sm">
          <input
            type="checkbox"
            class="size-4 rounded border accent-primary"
            bind:checked={taskSrEnabled}
          />
          <span>Aralıklı Tekrar (1 · 3 · 7 · 21 gün)</span>
        </label>

        <div class="space-y-2">
          <div class="flex items-center justify-between gap-2">
            <Label for="task-new-subtask">Alt Adımlar</Label>
            <span class="text-xs text-muted-foreground tabular-nums">
              {taskSubtasks.length}/{MAX_TASK_SUBTASKS}
            </span>
          </div>
          {#if taskSubtasks.length > 0}
            <ul class="space-y-1.5">
              {#each taskSubtasks as step (step.id)}
                <li class="flex items-center justify-between gap-2 rounded-lg border bg-background px-2.5 py-1.5 text-sm">
                  <span class="min-w-0 flex-1 truncate {step.done ? 'text-muted-foreground line-through' : ''}">
                    {step.title}
                  </span>
                  <button
                    type="button"
                    class="grid size-7 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-destructive"
                    aria-label={`Alt adımı sil: ${step.title}`}
                    onclick={() => removeSubtask(step.id)}
                  >
                    <X class="size-3.5" />
                  </button>
                </li>
              {/each}
            </ul>
          {/if}
          <div class="flex items-center gap-1.5">
            <Input
              id="task-new-subtask"
              bind:value={newSubtaskTitle}
              placeholder="Alt adım ekle..."
              maxlength={200}
              disabled={taskSubtasks.length >= MAX_TASK_SUBTASKS}
              onkeydown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  addSubtask();
                }
              }}
            />
            <Button
              type="button"
              variant="outline"
              size="icon"
              class="size-10 shrink-0"
              aria-label="Alt adım ekle"
              disabled={newSubtaskTitle.trim() === '' || taskSubtasks.length >= MAX_TASK_SUBTASKS}
              onclick={addSubtask}
            >
              <Plus class="size-4" />
            </Button>
          </div>
        </div>

        <div class="space-y-2">
          <div class="flex items-center justify-between gap-2">
            <Label for="task-new-link-title">Çalışma Linkleri</Label>
            <span class="text-xs text-muted-foreground tabular-nums">
              {taskStudyLinks.length}/{MAX_TASK_STUDY_LINKS}
            </span>
          </div>
          {#if taskStudyLinks.length > 0}
            <ul class="space-y-1.5">
              {#each taskStudyLinks as link (link.id)}
                <li class="flex items-center justify-between gap-2 rounded-lg border bg-background px-2.5 py-1.5 text-sm">
                  <div class="min-w-0 flex-1">
                    <p class="truncate font-medium">{link.title}</p>
                    <p class="truncate text-xs text-muted-foreground">{link.url}</p>
                  </div>
                  <button
                    type="button"
                    class="grid size-7 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-destructive"
                    aria-label={`Linki sil: ${link.title}`}
                    onclick={() => removeStudyLink(link.id)}
                  >
                    <X class="size-3.5" />
                  </button>
                </li>
              {/each}
            </ul>
          {/if}
          <div class="grid gap-1.5 sm:grid-cols-[1fr_1fr_auto]">
            <Input
              id="task-new-link-title"
              bind:value={newLinkTitle}
              placeholder="Başlık"
              maxlength={200}
              disabled={taskStudyLinks.length >= MAX_TASK_STUDY_LINKS}
              oninput={() => (taskFormError = null)}
            />
            <Input
              id="task-new-link-url"
              type="url"
              bind:value={newLinkUrl}
              placeholder="https://..."
              disabled={taskStudyLinks.length >= MAX_TASK_STUDY_LINKS}
              oninput={() => (taskFormError = null)}
              onkeydown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  addStudyLink();
                }
              }}
            />
            <Button
              type="button"
              variant="outline"
              size="icon"
              class="size-10 shrink-0"
              aria-label="Çalışma linki ekle"
              disabled={newLinkTitle.trim() === '' ||
                newLinkUrl.trim() === '' ||
                taskStudyLinks.length >= MAX_TASK_STUDY_LINKS}
              onclick={addStudyLink}
            >
              <Plus class="size-4" />
            </Button>
          </div>
        </div>
      </div>
    </details>
    {#if taskEditing !== null}
      <p class="text-xs text-muted-foreground">
        {t('h.createdAt', { date: formatTimestamp(taskEditing.createdAt) })} · {t('h.updatedAt', { date: formatTimestamp(taskEditing.updatedAt) })}
        {#if taskEditing.doneDate !== null} · {t('h.doneAt', { date: formatDate(taskEditing.doneDate) })}{/if}
      </p>
    {/if}
    {#if taskFormError}
      <p class="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">
        {taskFormError}
      </p>
    {/if}
    <div class="flex flex-wrap justify-end gap-2">
      {#if taskEditing !== null && app.canDelete}
        <Button type="button" variant="ghost" class="mr-auto text-destructive hover:bg-destructive/10 hover:text-destructive" onclick={deleteEditedTask}>
          <Trash2 class="size-4" /> {t('common.delete')}
        </Button>
      {/if}
      <Button type="button" variant="outline" onclick={() => (taskDialogOpen = false)}>
        {t('common.cancel')}
      </Button>
      <Button type="submit" disabled={app.busy}>{t('common.save')}</Button>
    </div>
  </form>
</Modal>
