<script lang="ts">
  import { t } from '#lib/i18n/index.svelte.js';
  import { app } from '#lib/state/app.svelte.js';
  import { Input } from '#lib/components/ui/input/index.js';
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
  import { History, ListChecks } from '@lucide/svelte';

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
    app.topics.slice().sort((a, b) => a.name.localeCompare(b.name))
  );
  let categoryColors = $derived(buildCategoryColorMap(app.categories));

  function taskColor(taskId: string) {
    const task = app.tasks.find((item) => item.id === taskId);
    const topic = task === undefined ? undefined : app.topicForTask(task);
    const key = topic === undefined ? undefined : categoryColors.get(topic.categoryId);
    return key === undefined ? CATEGORY_COLOR_META.amber : CATEGORY_COLOR_META[key];
  }

  let logs = $derived.by(() => {
    const query = logQuery.trim().toLocaleLowerCase();
    return app.activityLogs
      .filter((log) => {
        if (query !== '' && !taskTitle(log).toLocaleLowerCase().includes(query)) {
          return false;
        }
        if (topicFilter === 'all') return true;
        const task = app.tasks.find((item) => item.id === log.taskId);
        return task?.topicId === topicFilter;
      })
      .sort((a, b) => {
        if (activitySort === 'completed-asc') {
          return a.completedDate.localeCompare(b.completedDate) || a.createdAt.localeCompare(b.createdAt);
        }
        if (activitySort === 'recorded') return b.createdAt.localeCompare(a.createdAt);
        if (activitySort === 'task') return taskTitle(a).localeCompare(taskTitle(b));
        return b.completedDate.localeCompare(a.completedDate) || b.createdAt.localeCompare(a.createdAt);
      });
  });

  let events = $derived.by(() => {
    const query = changeQuery.trim().toLocaleLowerCase();
    if (query === '') return app.activityEvents;
    return app.activityEvents.filter((event) =>
      [
        event.entityName,
        event.contextName ?? '',
        event.actorName,
        t(activityActionKey(event.action))
      ]
        .join(' ')
        .toLocaleLowerCase()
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
  <header class="flex flex-wrap items-end justify-between gap-3">
    <div>
      <h1 class="text-3xl font-bold tracking-tight">{t('logs.title')}</h1>
      <p class="mt-1 text-sm text-muted-foreground">
        {#if activityMode === 'completions'}
          {t('logs.completionsShown', { n: logs.length, week: weekCount })}
        {:else}
          {t('logs.changesShown', { n: events.length })}
        {/if}
      </p>
    </div>
    <div class="flex rounded-full bg-muted p-1" role="group" aria-label={t('logs.type')}>
      <button
        type="button"
        class="inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-xs font-bold {activityMode ===
        'completions'
          ? 'bg-card text-foreground shadow-sm'
          : 'text-muted-foreground hover:text-foreground'}"
        aria-pressed={activityMode === 'completions'}
        onclick={() => (activityMode = 'completions')}
      >
        <ListChecks class="size-3.5" /> {t('logs.completions')}
      </button>
      <button
        type="button"
        class="inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-xs font-bold {activityMode ===
        'changes'
          ? 'bg-card text-foreground shadow-sm'
          : 'text-muted-foreground hover:text-foreground'}"
        aria-pressed={activityMode === 'changes'}
        onclick={() => (activityMode = 'changes')}
      >
        <History class="size-3.5" /> {t('logs.changes')}
      </button>
    </div>
  </header>

  {#if activityMode === 'completions'}
    <div class="flex flex-wrap items-center gap-1.5 surface-sm p-2">
      <span class="px-1 text-xs font-medium text-muted-foreground">{t('logs.sortFilter')}</span>
      <select
        class="h-10 rounded-xl border bg-card px-2 text-xs"
        aria-label={t('logs.sort')}
        bind:value={activitySort}
      >
        <option value="completed-desc">{t('logs.newest')}</option>
        <option value="completed-asc">{t('logs.oldest')}</option>
        <option value="recorded">{t('logs.recorded')}</option>
        <option value="task">{t('logs.byTitle')}</option>
      </select>
      <select
        class="h-10 rounded-xl border bg-card px-2 text-xs"
        aria-label={t('logs.filterTopic')}
        bind:value={topicFilter}
      >
        <option value="all">{t('logs.allTopics')}</option>
        {#each topicChoices as topic (topic.id)}
          <option value={topic.id}>{topic.name}</option>
        {/each}
      </select>
      <Input
        class="h-10 w-44"
        aria-label={t('logs.searchTasksLabel')}
        placeholder={t('logs.searchTasks')}
        bind:value={logQuery}
      />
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
                <li class="flex min-h-12 items-center gap-3 py-2">
                  <span
                    class="size-2 shrink-0 rounded-full {taskColor(log.taskId).dotClass}"
                    aria-hidden="true"
                  ></span>
                  <div class="min-w-0 flex-1">
                    <p class="truncate text-sm font-medium">{taskTitle(log)}</p>
                    <p class="truncate text-xs text-muted-foreground">
                      {logCategoryName(log)}{log.note ? ` · ${log.note}` : ''}
                    </p>
                    <p class="truncate text-[11px] text-muted-foreground">
                      {t('logs.recordedAt', { date: formatTimestamp(log.createdAt) })}
                    </p>
                  </div>
                  <time class="shrink-0 text-xs text-muted-foreground" datetime={date}>
                    {formatDate(date)}
                  </time>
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
        {#if app.activityLogs.length === 0}
          <a href="/tasks" class="mt-4 inline-flex h-10 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground">
            {t('turtle.planWeek')}
          </a>
        {/if}
      </div>
    {/if}
  {:else}
    <div class="flex flex-wrap items-center gap-1.5 surface-sm p-2">
      <span class="px-1 text-xs font-medium text-muted-foreground">{t('logs.findChange')}</span>
      <Input
        class="h-10 w-64"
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
