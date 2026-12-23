<script lang="ts">
  import PageHeader from '#lib/components/page-header.svelte';
  import SegmentedControl from '#lib/components/ui/segmented-control.svelte';
  import { page } from '$app/state';
  import { goto } from '$app/navigation';
  import { app } from '#lib/state/app.svelte.js';
  import { t, type MessageKey } from '#lib/i18n/index.svelte.js';
  import HierarchyPanel from '#lib/components/plan/hierarchy-panel.svelte';
  import MilestonesPanel from '#lib/components/plan/milestones-panel.svelte';
  import WeekPanel from '#lib/components/plan/week-panel.svelte';
  import { Button } from '#lib/components/ui/button/index.js';
  import { toast } from '#lib/state/toast.svelte.js';
  import { CalendarPlus, Inbox, Trash2 } from '@lucide/svelte';

  type Tab = 'inbox' | 'week' | 'hierarchy' | 'milestones';
  const tabs: { value: Tab; key: MessageKey }[] = [
    { value: 'inbox', key: 'v3.inbox' },
    { value: 'week', key: 'tasks.week' },
    { value: 'hierarchy', key: 'tasks.hierarchy' },
    { value: 'milestones', key: 'tasks.milestones' }
  ];

  let tab = $derived.by<Tab>(() => {
    const value = page.url.searchParams.get('tab');
    return value === 'inbox' || value === 'hierarchy' || value === 'milestones' ? value : 'week';
  });

  let scheduledTaskIds = $derived(new Set(app.weekEntries.map((entry) => entry.taskId)));
  let inboxTasks = $derived(
    app.tasks.filter(
      (task) => task.status !== 'done' && task.status !== 'skipped' && !scheduledTaskIds.has(task.id)
    )
  );

  function select(value: Tab) {
    void goto(`/tasks?tab=${value}`);
  }

  async function addInboxTaskToWeek(taskId: string, title: string) {
    await app.addTaskToCurrentWeek(taskId);
    toast.show(`${title} → ${t('tasks.week')}`, 'success');
  }

  function removeInboxTask(taskId: string, title: string) {
    toast.showUndo({
      message: title,
      durationMs: 5000,
      onCommit: async () => {
        await app.removeTask(taskId);
      },
      onUndo: () => {}
    });
  }
</script>

<svelte:head><title>{t('nav.tasks')} · Neurelium</title></svelte:head>

<div class="space-y-4">
  <PageHeader title={t('nav.tasks')} />
  <SegmentedControl
    tabs
    label={t('nav.tasks')}
    options={tabs.map((item) => ({
      value: item.value,
      label: t(item.key),
      controls: `tasks-panel-${item.value}`
    }))}
    value={tab}
    onselect={select}
  />

  {#if !app.canEditPlan && app.workspaceRole !== 'viewer' && tab !== 'week'}
    <p class="rounded-2xl bg-muted px-3 py-2 text-xs text-muted-foreground">{t('tasks.readOnly')}</p>
  {/if}

  <div id={`tasks-panel-${tab}`} role="tabpanel">
    {#if tab === 'inbox'}
      <section class="surface space-y-3 p-4" aria-label={t('v3.inbox')}>
        <div class="flex items-center justify-between gap-2">
          <h2 class="flex items-center gap-1.5 text-sm font-semibold">
            <Inbox class="size-4 text-primary" aria-hidden="true" />
            {t('v3.inbox')} ({inboxTasks.length})
          </h2>
        </div>
        {#if inboxTasks.length === 0}
          <p class="text-sm text-muted-foreground">{t('v3.inboxEmpty')}</p>
        {:else}
          <ul class="divide-y">
            {#each inboxTasks as task (task.id)}
              <li class="flex items-center justify-between gap-2 py-2.5">
                <div class="min-w-0">
                  <p class="truncate text-sm font-medium">{task.title}</p>
                  {#if task.estimatedMinutes != null}
                    <p class="text-xs text-muted-foreground">~{task.estimatedMinutes} dk</p>
                  {/if}
                </div>
                <div class="flex shrink-0 items-center gap-1">
                  {#if app.canEditPlan}
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      class="h-8 rounded-xl px-2.5 text-xs"
                      disabled={app.busy}
                      onclick={() => addInboxTaskToWeek(task.id, task.title)}
                    >
                      <CalendarPlus class="size-3.5" aria-hidden="true" />
                      {t('tasks.week')}
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      class="size-8 text-muted-foreground hover:text-destructive"
                      aria-label={t('common.delete')}
                      disabled={app.busy}
                      onclick={() => removeInboxTask(task.id, task.title)}
                    >
                      <Trash2 class="size-3.5" aria-hidden="true" />
                    </Button>
                  {/if}
                </div>
              </li>
            {/each}
          </ul>
        {/if}
      </section>
    {:else if tab === 'week'}
      <WeekPanel />
    {:else if tab === 'hierarchy'}
      <HierarchyPanel />
    {:else}
      <MilestonesPanel />
    {/if}
  </div>
</div>
