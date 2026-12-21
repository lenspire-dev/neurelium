<script lang="ts">
  import { i18n, t } from '#lib/i18n/index.svelte.js';
  import { app } from '#lib/state/app.svelte.js';
  import { Input } from '#lib/components/ui/input/index.js';
  import { Button } from '#lib/components/ui/button/index.js';
  import PageHeader from '#lib/components/page-header.svelte';
  import SegmentedControl from '#lib/components/ui/segmented-control.svelte';
  import { formatDate, formatLongDate, formatTimestamp } from '#lib/presentation/format.js';
  import { CATEGORY_COLOR_META, buildCategoryColorMap } from '#lib/presentation/category-color.js';
  import { taskDisplayName } from '#lib/presentation/task-display.js';
  import {
    activityActionKey,
    activityActionTone,
    activityEntityKey
  } from '#lib/presentation/activity-event.js';
  import { endOfWeek, isWithinDateRange } from '#lib/domain/algorithms/week.js';
  import { activityDetailText } from '#lib/presentation/activity-detail.js';
  import { History, ListChecks, NotebookPen, Timer } from '@lucide/svelte';

  let activityMode = $state<'completions' | 'changes'>('completions');
  let activitySort = $state<'completed-desc' | 'completed-asc' | 'recorded' | 'task'>(
    'completed-desc'
  );
  let topicFilter = $state('all');
  let logQuery = $state('');
  let changeQuery = $state('');

  function taskTitle(log: { taskId: string; taskName: string | null }): string {
    const task = app.tasks.find((item) => item.id === log.taskId);
    return task === undefined
      ? (log.taskName ?? t('logs.deletedTask'))
      : taskDisplayName(task, app.topicForTask(task));
  }

  /** True when the completion was entered on a later day than it happened. */
  function loggedLater(log: { completedDate: string; createdAt: string }): boolean {
    const created = new Date(log.createdAt);
    if (Number.isNaN(created.getTime())) return false;
    const pad = (n: number) => String(n).padStart(2, '0');
    const local = `${created.getFullYear()}-${pad(created.getMonth() + 1)}-${pad(created.getDate())}`;
    return local > log.completedDate;
  }

  function logCategoryName(log: { taskId: string; categoryName: string | null }): string {
    const task = app.tasks.find((item) => item.id === log.taskId);
    const topic = task === undefined ? undefined : app.topicForTask(task);
    return (
      app.categories.find((category) => category.id === topic?.categoryId)?.name ??
      log.categoryName ??
      ''
    );
  }

  function eventName(event: { entityType: string; entityName: string }): string {
    return event.entityType === 'completion' && event.entityName === 'Deleted task'
      ? t('logs.deletedTask')
      : event.entityName;
  }

  let topicChoices = $derived(
    app.topics.slice().sort((a, b) => a.name.localeCompare(b.name, i18n.tag))
  );
  let categoryColors = $derived(buildCategoryColorMap(app.categories));

  function taskColor(taskId: string) {
    const task = app.tasks.find((item) => item.id === taskId);
    const topic = task === undefined ? undefined : app.topicForTask(task);
    const key = topic === undefined ? undefined : categoryColors.get(topic.categoryId);
    return key === undefined ? CATEGORY_COLOR_META.amber : CATEGORY_COLOR_META[key];
  }

  let logs = $derived.by(() => {
    const query = logQuery.trim().toLocaleLowerCase(i18n.tag);
    return app.activityLogs
      .filter((log) => {
        if (query !== '' && !taskTitle(log).toLocaleLowerCase(i18n.tag).includes(query)) {
          return false;
        }
        if (topicFilter === 'all') return true;
        const task = app.tasks.find((item) => item.id === log.taskId);
        return task?.topicId === topicFilter;
      })
      .sort((a, b) => {
        if (activitySort === 'completed-asc') {
          return (
            a.completedDate.localeCompare(b.completedDate, i18n.tag) ||
            a.createdAt.localeCompare(b.createdAt, i18n.tag)
          );
        }
        if (activitySort === 'recorded') return b.createdAt.localeCompare(a.createdAt, i18n.tag);
        if (activitySort === 'task') return taskTitle(a).localeCompare(taskTitle(b), i18n.tag);
        return (
          b.completedDate.localeCompare(a.completedDate, i18n.tag) ||
          b.createdAt.localeCompare(a.createdAt, i18n.tag)
        );
      });
  });

  let events = $derived.by(() => {
    const query = changeQuery.trim().toLocaleLowerCase(i18n.tag);
    if (query === '') return app.activityEvents;
    return app.activityEvents.filter((event) =>
      [
        event.entityName,
        event.contextName ?? '',
        event.actorName,
        t(activityActionKey(event.action))
      ]
        .join(' ')
        .toLocaleLowerCase(i18n.tag)
        .includes(query)
    );
  });

  let weekCount = $derived(
    app.activityLogs.filter((log) =>
      isWithinDateRange(log.completedDate, app.weekStart, endOfWeek(app.weekStart))
    ).length
  );

  let groups = $derived.by(() => {
    const map = new Map<string, typeof logs>();
    for (const log of logs) {
      const existing = map.get(log.completedDate);
      if (existing === undefined) map.set(log.completedDate, [log]);
      else existing.push(log);
    }
    return [...map.entries()];
  });
</script>

<svelte:head><title>{t('logs.title')} · Neurelium</title></svelte:head>

<div class="space-y-5">
  <PageHeader
    title={t('logs.title')}
    subtitle={activityMode === 'completions'
      ? t('logs.completionsShown', { n: logs.length, week: weekCount })
      : t('logs.changesShown', { n: events.length })}
    back={{ href: '/dashboard', label: t('nav.dashboard') }}
  />
  <SegmentedControl
    label={t('logs.type')}
    options={[
      { value: 'completions', label: t('logs.completions'), icon: ListChecks },
      { value: 'changes', label: t('logs.changes'), icon: History }
    ]}
    bind:value={activityMode}
  />

  {#if activityMode === 'completions'}
    <div class="grid gap-2 surface-sm p-2 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
      <Input
        class="h-10 w-full"
        aria-label={t('logs.searchTasksLabel')}
        placeholder={t('logs.searchTasks')}
        bind:value={logQuery}
      />
      <div class="grid grid-cols-2 gap-2 sm:contents">
        <select class="select-field-sm" aria-label={t('logs.sort')} bind:value={activitySort}>
          <option value="completed-desc">{t('logs.newest')}</option>
          <option value="completed-asc">{t('logs.oldest')}</option>
          <option value="recorded">{t('logs.recorded')}</option>
          <option value="task">{t('logs.byTitle')}</option>
        </select>
        <select class="select-field-sm" aria-label={t('logs.filterTopic')} bind:value={topicFilter}>
          <option value="all">{t('logs.allTopics')}</option>
          {#each topicChoices as topic (topic.id)}
            <option value={topic.id}>{topic.name}</option>
          {/each}
        </select>
      </div>
    </div>

    {#if groups.length > 0}
      <div class="space-y-6">
        {#each groups as [date, entries] (date)}
          <section>
            <h2 class="sticky top-[calc(3.5rem_+_env(safe-area-inset-top))] z-10 bg-background/90 py-2 text-xs font-semibold text-muted-foreground backdrop-blur md:top-0">
              {date === app.today ? t('plan.today') : formatLongDate(date)} · {entries.length}
            </h2>
            <ul class="divide-y surface-sm px-3">
              {#each entries as log (log.id)}
                <li class="flex min-h-12 items-start gap-3 py-2.5">
                  <span
                    class="mt-1.5 size-2 shrink-0 rounded-full {taskColor(log.taskId).dotClass}"
                    aria-hidden="true"
                  ></span>
                  <div class="min-w-0 flex-1">
                    <div class="flex items-start justify-between gap-2">
                      <p class="line-clamp-2 text-sm font-medium">{taskTitle(log)}</p>
                      {#if log.durationMinutes != null && log.durationMinutes > 0}
                        <span class="inline-flex shrink-0 items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-primary">
                          <Timer class="size-3" aria-hidden="true" />
                          {t('timer.minutesShort', { n: log.durationMinutes })}
                        </span>
                      {/if}
                    </div>
                    <p class="truncate text-xs text-muted-foreground">
                      {logCategoryName(log)}{#if loggedLater(log)} · {t('logs.recordedAt', { date: formatTimestamp(log.createdAt) })}{/if}
                    </p>
                    {#if log.note}
                      <p class="mt-1 flex gap-1.5 text-xs text-muted-foreground">
                        <NotebookPen class="mt-0.5 size-3 shrink-0" aria-hidden="true" />“{log.note}”
                      </p>
                    {/if}
                  </div>
                </li>
              {/each}
            </ul>
          </section>
        {/each}
      </div>
    {:else}
      <div class="surface-dashed p-8 text-center">
        <History class="mx-auto size-8 text-muted-foreground" />
        <h2 class="mt-3 text-base font-semibold">
          {t(app.activityLogs.length === 0 ? 'logs.empty' : 'logs.noMatch')}
        </h2>
        <p class="mt-1 text-sm text-muted-foreground">
          {app.activityLogs.length === 0
            ? t('logs.emptyHint')
            : t('logs.noMatchHint')}
        </p>
        {#if app.activityLogs.length === 0 && app.canEditPlan}
          <Button href="/tasks" class="mt-4">{t('turtle.planWeek')}</Button>
        {/if}
      </div>
    {/if}
  {:else}
    <div class="surface-sm p-2">
      <Input
        class="h-10 w-full"
        aria-label={t('logs.searchChangesLabel')}
        placeholder={t('logs.searchChanges')}
        bind:value={changeQuery}
      />
    </div>

    {#if events.length > 0}
      <ul class="divide-y surface-sm px-3">
        {#each events as event (event.id)}
          <li class="flex min-h-12 items-start gap-3 py-3">
            <span class="mt-1.5 size-2 shrink-0 rounded-full bg-border" aria-hidden="true"></span>
            <div class="min-w-0 flex-1">
              <p class="truncate text-sm">
                <span class="font-medium">{eventName(event)}</span>
                <span class="text-muted-foreground"> · {t(activityEntityKey(event.entityType))}</span>
              </p>
              <p class="truncate text-xs text-muted-foreground">
                <span class="font-medium {activityActionTone(event.action)}">{t(activityActionKey(event.action))}</span>
                {#if event.detail}: {activityDetailText(event.detail, t, formatDate)}{/if}
                · {event.actorName}{event.contextName ? ` · ${event.contextName}` : ''}
              </p>
            </div>
            <time class="shrink-0 text-[11px] text-muted-foreground" datetime={event.createdAt}>
              {formatTimestamp(event.createdAt)}
            </time>
          </li>
        {/each}
      </ul>
    {:else}
      <div class="surface-dashed p-8 text-center">
        <History class="mx-auto size-8 text-muted-foreground" />
        <h2 class="mt-3 text-base font-semibold">
          {t(app.activityEvents.length === 0 ? 'logs.noChanges' : 'logs.noChangeMatch')}
        </h2>
        <p class="mt-1 text-sm text-muted-foreground">
          {app.activityEvents.length === 0
            ? t('logs.noChangesHint')
            : t('logs.noChangeMatchHint')}
        </p>
      </div>
    {/if}
  {/if}
</div>
