<script lang="ts">
  import { page } from '$app/state';
  import { goto } from '$app/navigation';
  import { app } from '#lib/state/app.svelte.js';
  import HierarchyPanel from '#lib/components/plan/hierarchy-panel.svelte';
  import MilestonesPanel from '#lib/components/plan/milestones-panel.svelte';

  type Tab = 'hierarchy' | 'milestones';
  const tabs: { value: Tab; label: string }[] = [
    { value: 'hierarchy', label: 'Hierarchy' },
    { value: 'milestones', label: 'Milestones' }
  ];

  let tab = $derived<Tab>(page.url.searchParams.get('tab') === 'milestones' ? 'milestones' : 'hierarchy');

  function select(value: Tab) {
    void goto(`/plan?tab=${value}`, { replaceState: true, keepFocus: true, noScroll: true });
  }
</script>

<svelte:head><title>Plan · Neurelium</title></svelte:head>

<div class="space-y-4">
  <div class="grid grid-cols-2 gap-1 rounded-xl border bg-card p-1" role="tablist" aria-label="Plan sections">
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
        {item.label}
      </button>
    {/each}
  </div>

  {#if !app.canEditPlan}
    <p class="rounded-lg border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
      This plan is managed by the workspace owner. You can view it here.
    </p>
  {/if}

  <div class={app.canEditPlan ? '' : 'plan-readonly'}>
    {#if tab === 'hierarchy'}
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
