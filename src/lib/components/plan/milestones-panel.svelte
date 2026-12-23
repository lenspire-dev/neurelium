<script lang="ts">
  import SegmentedControl from '#lib/components/ui/segmented-control.svelte';
  import { i18n, t, type MessageKey } from '#lib/i18n/index.svelte.js';
  import { app } from '#lib/state/app.svelte.js';
  import { askConfirm } from '#lib/state/confirm.svelte.js';
  import { Button } from '#lib/components/ui/button/index.js';
  import { Input } from '#lib/components/ui/input/index.js';
  import { Label } from '#lib/components/ui/label/index.js';
  import Modal from '#lib/components/ui/modal.svelte';
  import MilestoneCard from '#lib/components/milestone-card.svelte';
  import MilestoneDetail from '#lib/components/milestone-detail.svelte';
  import { formatPercent } from '#lib/presentation/format.js';
  import {
    CATEGORY_COLOR_META,
    buildCategoryColorMap
  } from '#lib/presentation/category-color.js';
  import {
    buildMilestoneViews,
    groupMilestoneViews,
    type MilestoneContext,
    type MilestoneView
  } from '#lib/presentation/milestones.js';
  import { categoryPath, categoryRows } from '#lib/presentation/tree.js';
  import { addDays, toIsoDate } from '#lib/domain/algorithms/week.js';
  import {
    asCategoryId,
    asTopicId,
    type CategoryId,
    type TopicId
  } from '#lib/domain/models/identifiers.js';
  import type { Milestone, MilestoneScope } from '#lib/domain/models/analytics.js';
  import { cn } from '#lib/utils.js';
  import { Check, Flag, Plus, Target, CornerDownRight } from '@lucide/svelte';

  let dialogOpen = $state(false);
  let editing = $state<Milestone | null>(null);
  let title = $state('');
  let scopeKind = $state<'category' | 'topic'>('category');
  let scopeId = $state('');
  let targetPercentage = $state(100);
  let startDate = $state('');
  let dueDate = $state(addDays(toIsoDate(new Date()), 30));
  let filter = $state<'active' | 'reached'>('active');
  let selectedId = $state<string | null>(null);
  let formError = $state<string | null>(null);

  let categoryChoices = $derived(categoryRows(app.categories));
  let topicGroups = $derived(
    categoryRows(app.categories)
      .map((row) => ({
        row,
        topics: app.topics
          .filter((topic) => topic.categoryId === row.category.id)
          .slice()
          .sort((a, b) => a.name.localeCompare(b.name, i18n.tag))
      }))
      .filter((group) => group.topics.length > 0)
  );

  let context: MilestoneContext = $derived({
    today: app.today,
    categories: app.categories,
    topics: app.topics,
    tasks: app.tasks,
    activityLogs: app.activityLogs
  });
  let categoryColors = $derived(buildCategoryColorMap(app.categories));

  function scopeColor(scope: MilestoneScope) {
    const categoryId =
      scope.kind === 'category'
        ? scope.categoryId
        : app.topics.find((topic) => topic.id === scope.topicId)?.categoryId;
    const key = categoryId === undefined ? undefined : categoryColors.get(categoryId);
    return key === undefined ? CATEGORY_COLOR_META.amber : CATEGORY_COLOR_META[key];
  }
  let views: readonly MilestoneView[] = $derived(
    buildMilestoneViews(app.milestones, app.milestoneProgress, context)
  );
  let groups = $derived(groupMilestoneViews(views));
  const tabs: readonly { value: 'active' | 'reached'; key: MessageKey }[] = [
    { value: 'active', key: 'ms.active' },
    { value: 'reached', key: 'milestoneStatus.reached' }
  ];
  let selectedView: MilestoneView | null = $derived(
    views.find((view) => view.milestone.id === selectedId) ?? null
  );
  let currentWeekTaskIds: ReadonlySet<string> = $derived(
    new Set(app.entriesWithTask().map((item) => item.task.id))
  );

  function categoryLabel(categoryId: CategoryId): string {
    const path = categoryPath(categoryId, app.categories);
    if (path.length === 0) return t('common.category');
    return path
      .map((category) => (category.icon === null ? category.name : `${category.icon} ${category.name}`))
      .join(' / ');
  }

  function topicLabel(topicId: TopicId): string {
    const topic = app.topics.find((item) => item.id === topicId);
    if (topic === undefined) return t('common.topic');
    return [
      ...categoryPath(topic.categoryId, app.categories).map((category) =>
        category.icon === null ? category.name : `${category.icon} ${category.name}`
      ),
      topic.name
    ].join(' / ');
  }

  function scopeLabel(scope: MilestoneScope): string {
    return scope.kind === 'category'
      ? categoryLabel(scope.categoryId)
      : topicLabel(scope.topicId);
  }

  let selectedScopeLabel = $derived(
    scopeId === ''
      ? ''
      : scopeKind === 'category'
        ? categoryLabel(asCategoryId(scopeId))
        : topicLabel(asTopicId(scopeId))
  );

  function setScopeKind(kind: 'category' | 'topic') {
    if (scopeKind === kind) return;
    scopeKind = kind;
    scopeId = '';
  }

  function openCreate() {
    editing = null;
    title = '';
    scopeKind = 'category';
    scopeId = '';
    targetPercentage = 100;
    startDate = '';
    dueDate = addDays(toIsoDate(new Date()), 30);
    formError = null;
    dialogOpen = true;
  }

  function openEdit(milestone: Milestone) {
    editing = milestone;
    title = milestone.title;
    scopeKind = milestone.scope.kind;
    scopeId =
      milestone.scope.kind === 'category'
        ? milestone.scope.categoryId
        : milestone.scope.topicId;
    targetPercentage = milestone.targetPercentage;
    startDate = milestone.startDate ?? '';
    dueDate = milestone.dueDate;
    formError = null;
    dialogOpen = true;
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    formError = null;
    if (title.trim() === '') {
      formError = t('ms.titleRequired');
      return;
    }
    if (scopeId === '') {
      formError = t('ms.chooseScope');
      return;
    }
    const normalizedStartDate = startDate.trim() === '' ? null : startDate.trim();
    if (normalizedStartDate !== null && normalizedStartDate > dueDate) {
      formError = 'Başlangıç tarihi bitiş tarihinden sonra olamaz.';
      return;
    }
    if (editing !== null) {
      await app.updateMilestone({
        milestoneId: editing.id,
        title: title.trim(),
        targetPercentage: Number(targetPercentage) || 100,
        startDate: normalizedStartDate,
        dueDate
      });
    } else {
      const scope: MilestoneScope =
        scopeKind === 'category'
          ? { kind: 'category', categoryId: asCategoryId(scopeId) }
          : { kind: 'topic', topicId: asTopicId(scopeId) };
      await app.addMilestone({
        title: title.trim(),
        scope,
        targetPercentage: Number(targetPercentage) || 100,
        startDate: normalizedStartDate,
        dueDate
      });
    }
    if (app.error === null) {
      dialogOpen = false;
    } else {
      formError = app.error;
      app.clearError();
    }
  }

  async function remove(id: string, name: string): Promise<boolean> {
    const confirmed = await askConfirm({
      title: t('ms.deleteTitle'),
      description: t('ms.deleteBody', { name }),
      confirmLabel: t('common.delete'),
      destructive: true
    });
    if (!confirmed) return false;
    await app.removeMilestone(id);
    return true;
  }

  function editSelected() {
    const view = selectedView;
    if (view === null) return;
    selectedId = null;
    openEdit(view.milestone);
  }

  async function deleteSelected() {
    const view = selectedView;
    if (view === null) return;
    const deleted = await remove(view.milestone.id, view.milestone.title);
    if (deleted && selectedId === view.milestone.id) selectedId = null;
  }
</script>


<div class="space-y-4">
  <h2 class="sr-only">{t('ms.title')}</h2>

  {#if views.length > 0}
    <SegmentedControl
      label={t('ms.filterStatus')}
      options={tabs.map((tab) => ({ value: tab.value, label: t(tab.key), count: groups[tab.value].length }))}
      bind:value={filter}
    />
  {/if}

  <Modal
    bind:open={dialogOpen}
    title={t(editing === null ? 'ms.dialogNew' : 'ms.dialogEdit')}
    description={editing === null
      ? t('ms.dialogNewHint')
      : t('ms.dialogEditHint')}
    onOpenChange={(open) => {
      if (!open) formError = null;
    }}
  >
    <form class="space-y-4" onsubmit={submit} novalidate>
      <div class="space-y-2">
        <Label for="milestone-title">{t('common.title')}</Label>
        <Input
          id="milestone-title"
          bind:value={title}
          placeholder={t('ms.titlePlaceholder')}
          required
          oninput={() => (formError = null)}
        />
      </div>
      {#if editing !== null}
        <div class="rounded-xl border bg-muted/40 px-3 py-2.5">
          <p class="text-xs font-medium text-muted-foreground">{t('ms.scope')}</p>
          <p class="mt-1 text-sm font-medium">{scopeLabel(editing.scope)}</p>
        </div>
      {:else}
        <div class="space-y-2">
          <p class="text-sm font-medium">{t('ms.scopeType')}</p>
          <div
            class="grid grid-cols-2 gap-1 rounded-full bg-muted p-1"
            role="group"
            aria-label={t('ms.scopeType')}
          >
            <button
              type="button"
              class={cn(
                'h-11 rounded-full text-sm font-bold transition-colors',
                scopeKind === 'category'
                  ? 'bg-card shadow-sm'
                  : 'text-muted-foreground hover:bg-background/60'
              )}
              aria-pressed={scopeKind === 'category'}
              onclick={() => setScopeKind('category')}
            >
              {t('common.category')}
            </button>
            <button
              type="button"
              class={cn(
                'h-11 rounded-full text-sm font-bold transition-colors',
                scopeKind === 'topic'
                  ? 'bg-card shadow-sm'
                  : 'text-muted-foreground hover:bg-background/60'
              )}
              aria-pressed={scopeKind === 'topic'}
              onclick={() => setScopeKind('topic')}
            >
              {t('common.topic')}
            </button>
          </div>
        </div>

        <div class="space-y-2">
          <p id="scope-options-label" class="text-sm font-medium">
            {t(scopeKind === 'category' ? 'ms.chooseCategory' : 'ms.chooseTopic')}
          </p>
          <div
            role="radiogroup"
            aria-labelledby="scope-options-label"
            class="max-h-64 overflow-y-auto rounded-xl border bg-background p-1"
          >
            {#if scopeKind === 'category'}
              {#if categoryChoices.length === 0}
                <p class="px-2 py-3 text-sm text-muted-foreground">
                  {t('ms.noCategories')}
                </p>
              {:else}
                {#each categoryChoices as row (row.category.id)}
                  <label
                    class={cn(
                      'flex min-h-10 cursor-pointer items-center gap-2 rounded-lg pr-2 text-sm transition-colors hover:bg-muted focus-within:ring-2 focus-within:ring-ring/50',
                      scopeId === row.category.id && 'bg-primary/10 text-primary'
                    )}
                    style:padding-left={`${8 + row.depth * 18}px`}
                  >
                    <input
                      type="radio"
                      name="milestone-scope"
                      value={row.category.id}
                      checked={scopeId === row.category.id}
                      onchange={() => (scopeId = row.category.id)}
                      class="sr-only"
                    />
                    <span class="grid size-4 shrink-0 place-items-center">
                      {#if scopeId === row.category.id}<Check class="size-4" />{/if}
                    </span>
                    {#if row.depth > 0}
                      <CornerDownRight class="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                    {/if}
                    {#if row.category.icon !== null}
                      <span aria-hidden="true">{row.category.icon}</span>
                    {/if}
                    <span class="truncate">{row.category.name}</span>
                  </label>
                {/each}
              {/if}
            {:else if topicGroups.length === 0}
              <p class="px-2 py-3 text-sm text-muted-foreground">
                {t('ms.noTopics')}
              </p>
            {:else}
              {#each topicGroups as group (group.row.category.id)}
                <div
                  class="flex items-center gap-1.5 px-2 pb-1 pt-2 text-xs font-medium text-muted-foreground"
                  style:padding-left={`${8 + group.row.depth * 18}px`}
                >
                  {#if group.row.category.icon !== null}
                    <span aria-hidden="true">{group.row.category.icon}</span>
                  {/if}
                  <span class="truncate">{group.row.category.name}</span>
                </div>
                {#each group.topics as topic (topic.id)}
                  <label
                    class={cn(
                      'flex min-h-10 cursor-pointer items-center gap-2 rounded-lg pr-2 text-sm transition-colors hover:bg-muted focus-within:ring-2 focus-within:ring-ring/50',
                      scopeId === topic.id && 'bg-primary/10 text-primary'
                    )}
                    style:padding-left={`${30 + group.row.depth * 18}px`}
                  >
                    <input
                      type="radio"
                      name="milestone-scope"
                      value={topic.id}
                      checked={scopeId === topic.id}
                      onchange={() => (scopeId = topic.id)}
                      class="sr-only"
                    />
                    <span class="grid size-4 shrink-0 place-items-center">
                      {#if scopeId === topic.id}<Check class="size-4" />{/if}
                    </span>
                    <span class="truncate">{topic.name}</span>
                  </label>
                {/each}
              {/each}
            {/if}
          </div>
          {#if selectedScopeLabel !== ''}
            <p class="rounded-lg bg-muted px-3 py-2 text-xs">
              <span class="text-muted-foreground">{t('ms.selected')}</span>
              <span class="font-medium text-foreground">{selectedScopeLabel}</span>
            </p>
          {/if}
        </div>
      {/if}

      <div class="space-y-2">
        <div class="flex items-center justify-between gap-2">
          <Label for="target">{t('ms.targetCompletion')}</Label>
          <span class="text-sm font-medium tabular-nums">{formatPercent(targetPercentage)}</span>
        </div>
        <input
          id="target"
          type="range"
          min="1"
          max="100"
          step="1"
          bind:value={targetPercentage}
          class="h-10 w-full cursor-pointer accent-primary"
          aria-label={t('ms.targetCompletionLabel')}
        />
      </div>
      <div class="grid gap-3 sm:grid-cols-2">
        <div class="space-y-2">
          <Label for="milestone-start-date">Başlangıç Tarihi (isteğe bağlı)</Label>
          <Input
            id="milestone-start-date"
            type="date"
            bind:value={startDate}
            oninput={() => (formError = null)}
          />
        </div>
        <div class="space-y-2">
          <Label for="due">{t('ms.dueDate')}</Label>
          <Input
            id="due"
            type="date"
            bind:value={dueDate}
            required
            oninput={() => (formError = null)}
          />
        </div>
      </div>
      {#if formError}
        <p class="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">
          {formError}
        </p>
      {/if}
      <div class="flex justify-end gap-2">
        <Button type="button" variant="outline" onclick={() => (dialogOpen = false)}>{t('common.cancel')}</Button>
        <Button type="submit" disabled={app.busy}>
          {t(editing === null ? 'ms.create' : 'ms.saveChanges')}
        </Button>
      </div>
    </form>
  </Modal>

  {#if views.length === 0}
    <div class="surface-dashed p-8 text-center">
      <Target class="mx-auto size-8 text-muted-foreground" />
      <h3 class="mt-3 text-base font-semibold">{t('ms.emptyTitle')}</h3>
      <p class="mx-auto mt-1 max-w-md text-sm text-muted-foreground">{t('ms.emptyBody')}</p>
      {#if app.canEditPlan}
        <Button class="mt-5" onclick={openCreate}>
          <Flag class="size-4" /> {t('ms.addFirst')}
        </Button>
      {/if}
    </div>
  {:else}
    {#if groups[filter].length === 0}
      <p class="surface-dashed p-6 text-center text-sm text-muted-foreground">
        {t(filter === 'active' ? 'ms.noActive' : 'ms.noneReached')}
      </p>
    {:else}
      <ul class="grid gap-3 md:grid-cols-2">
        {#each groups[filter] as view (view.milestone.id)}
          <li>
            <MilestoneCard
              {view}
              scopeLabel={scopeLabel(view.milestone.scope)}
              scopeColor={scopeColor(view.milestone.scope)}
              onOpen={() => (selectedId = view.milestone.id)}
            />
          </li>
        {/each}
      </ul>
    {/if}
    {#if app.canEditPlan}
      <button
        type="button"
        class="surface-dashed flex min-h-11 w-full items-center justify-center gap-1.5 text-sm font-bold text-muted-foreground hover:text-foreground"
        onclick={openCreate}
      >
        <Plus class="size-4" /> {t('ms.add')}
      </button>
    {/if}
  {/if}

  {#if selectedView}
    <MilestoneDetail
      view={selectedView}
      scopeLabel={scopeLabel(selectedView.milestone.scope)}
      scopeColor={scopeColor(selectedView.milestone.scope)}
      {context}
      inCurrentWeek={currentWeekTaskIds}
      busy={app.busy}
      canEdit={app.canEditPlan}
      canDelete={app.canDelete}
      onClose={() => (selectedId = null)}
      onEdit={editSelected}
      onDelete={deleteSelected}
      onAddTask={(taskId) => app.addTaskToCurrentWeek(taskId)}
    />
  {/if}
</div>
