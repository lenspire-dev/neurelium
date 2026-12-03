<script lang="ts">
  import { page } from '$app/state';
  import { goto } from '$app/navigation';
  import { app } from '#lib/state/app.svelte.js';
  import { t, type MessageKey } from '#lib/i18n/index.svelte.js';
  import HierarchyPanel from '#lib/components/plan/hierarchy-panel.svelte';
  import MilestonesPanel from '#lib/components/plan/milestones-panel.svelte';
  import WeekPanel from '#lib/components/plan/week-panel.svelte';

  type Tab = 'week' | 'hierarchy' | 'milestones';
  const tabs: { value: Tab; key: MessageKey }[] = [
    { value: 'week', key: 'tasks.week' },
    { value: 'hierarchy', key: 'tasks.hierarchy' },
    { value: 'milestones', key: 'tasks.milestones' }
  ];

  let tab = $derived.by<Tab>(() => {
    const value = page.url.searchParams.get('tab');
    return value === 'hierarchy' || value === 'milestones' ? value : 'week';
  });

  function select(value: Tab) {
    void goto(`/tasks?tab=${value}`);
  }
</script>

<svelte:head><title>{t('nav.tasks')} · Neurelium</title></svelte:head>

<div class="space-y-4">
  <h1 class="text-2xl font-semibold tracking-tight">{t('nav.tasks')}</h1>
  <div class="grid grid-cols-3 gap-1 rounded-xl border bg-card p-1" role="tablist" aria-label={t('nav.tasks')}>
    {#each tabs as item (item.value)}
      <button
        type="button"
        role="tab"
        aria-selected={tab === item.value}
        class="h-11 rounded-lg text-sm font-medium transition-colors {tab === item.value
          ? 'bg-primary text-primary-foreground'
          : 'text-muted-foreground hover:bg-muted'}"
        onclick={() => select(item.value)}
      >
        {t(item.key)}
      </button>
    {/each}
  </div>

  {#if !app.canEditPlan && tab !== 'week'}
    <p class="rounded-lg border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">{t('tasks.readOnly')}</p>
  {/if}

  <div class={app.canEditPlan ? '' : 'plan-readonly'}>
    {#if tab === 'week'}
      <WeekPanel />
    {:else if tab === 'hierarchy'}
      <HierarchyPanel />
    {:else}
      <MilestonesPanel />
    {/if}
  </div>
</div>

<style>
  .plan-readonly :global([data-edit]) {
    display: none !important;
  }
</style>
