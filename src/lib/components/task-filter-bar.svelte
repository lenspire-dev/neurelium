<script lang="ts">
  import { t } from '#lib/i18n/index.svelte.js';
  import { Button } from '#lib/components/ui/button/index.js';
  import { Input } from '#lib/components/ui/input/index.js';
  import { TASK_STATUS_META } from '#lib/presentation/task-status.js';
  import type {
    SortDirection,
    TaskFilterStatus,
    TaskFilterWeight,
    TaskSortKey
  } from '#lib/presentation/sorting.js';
  import { cn } from '#lib/utils.js';
  import { ArrowDown, ArrowUp, Search, SlidersHorizontal, X } from '@lucide/svelte';

  let {
    sort = $bindable<TaskSortKey>('created'),
    direction = $bindable<SortDirection>('desc'),
    status = $bindable<TaskFilterStatus>('all'),
    weight = $bindable<TaskFilterWeight>('all'),
    query = $bindable(''),
    resultCount = null
  }: {
    sort?: TaskSortKey;
    direction?: SortDirection;
    status?: TaskFilterStatus;
    weight?: TaskFilterWeight;
    query?: string;
    resultCount?: number | null;
  } = $props();

  const WEIGHTS = [1, 2, 3, 4, 5] as const;

  let filtersOpen = $state(false);
  let activeFilters = $derived((status === 'all' ? 0 : 1) + (weight === 'all' ? 0 : 1));
  let hasFilters = $derived(activeFilters > 0 || query.trim() !== '');

  function defaultDirection(key: TaskSortKey): SortDirection {
    return key === 'title' || key === 'status' ? 'asc' : 'desc';
  }

  function changeSort(event: Event) {
    sort = (event.currentTarget as HTMLSelectElement).value as TaskSortKey;
    direction = defaultDirection(sort);
  }

  function clearFilters() {
    status = 'all';
    weight = 'all';
    query = '';
  }
</script>

<div class="surface-sm p-2">
  <div class="flex flex-wrap items-center gap-1.5">
    <div class="relative w-full min-w-0 sm:max-w-xs sm:flex-1">
      <Search class="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        class="h-10 pl-9"
        autofocus
        aria-label={t('filter.searchTasks')}
        placeholder={t('filter.searchTasks')}
        bind:value={query}
      />
    </div>

    <Button
      variant={filtersOpen || activeFilters > 0 ? 'secondary' : 'outline'}
      class="h-10 gap-2"
      aria-expanded={filtersOpen}
      onclick={() => (filtersOpen = !filtersOpen)}
    >
      <SlidersHorizontal class="size-4" />
      {t('filter.filters')}
      {#if activeFilters > 0}
        <span class="grid size-5 place-items-center rounded-full bg-primary text-[11px] font-semibold text-primary-foreground">
          {activeFilters}
        </span>
      {/if}
    </Button>

    {#if hasFilters}
      <Button variant="ghost" class="h-10 gap-1 px-2 text-xs" onclick={clearFilters}>
        <X class="size-4" /> {t('common.clear')}
      </Button>
    {/if}

    {#if resultCount !== null}
      <span class="ml-auto px-1 text-xs text-muted-foreground">{t('filter.shown', { n: resultCount })}</span>
    {/if}
  </div>

  {#if filtersOpen}
    <div class="mt-2 grid gap-3 border-t pt-3 sm:grid-cols-2">
      <fieldset class="sm:col-span-2">
        <legend class="px-1 text-xs font-medium text-muted-foreground">{t('filter.sortTasks')}</legend>
        <div class="mt-1.5">
          <div class="flex items-center gap-1">
          <select
            class="select-field-sm"
            aria-label={t('filter.sortTasks')}
            value={sort}
            onchange={changeSort}
          >
            <option value="created">{t('filter.created')}</option>
            <option value="updated">{t('filter.updated')}</option>
            <option value="title">{t('common.title')}</option>
            <option value="weight">{t('quickAdd.weight')}</option>
            <option value="status">{t('common.status')}</option>
            <option value="done">{t('filter.doneDate')}</option>
          </select>
          <Button
            variant="outline"
            size="icon"
            class="size-10"
            aria-label={t(direction === 'asc' ? 'filter.sortAsc' : 'filter.sortDesc')}
            title={t(direction === 'asc' ? 'filter.asc' : 'filter.desc')}
            onclick={() => (direction = direction === 'asc' ? 'desc' : 'asc')}
          >
            {#if direction === 'asc'}
              <ArrowUp class="size-4" />
            {:else}
              <ArrowDown class="size-4" />
            {/if}
          </Button>
        </div>
        </div>
      </fieldset>

      <fieldset>
        <legend class="px-1 text-xs font-medium text-muted-foreground">{t('common.status')}</legend>
        <div class="mt-1.5 flex flex-wrap gap-1.5">
          <button
            type="button"
            class={cn(
              'min-h-10 rounded-full border px-3 text-xs font-medium',
              status === 'all' ? 'border-primary bg-primary text-primary-foreground' : 'bg-background hover:bg-muted'
            )}
            aria-pressed={status === 'all'}
            onclick={() => (status = 'all')}
          >
            {t('common.all')}
          </button>
          {#each TASK_STATUS_META as meta (meta.value)}
            <button
              type="button"
              class={cn(
                'min-h-10 rounded-full border px-3 text-xs font-medium',
                status === meta.value
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'bg-background hover:bg-muted'
              )}
              aria-pressed={status === meta.value}
              onclick={() => (status = meta.value)}
            >
              {t(meta.labelKey)}
            </button>
          {/each}
        </div>
      </fieldset>

      <fieldset>
        <legend class="px-1 text-xs font-medium text-muted-foreground">{t('quickAdd.weight')}</legend>
        <div class="mt-1.5 flex flex-wrap gap-1.5">
          <button
            type="button"
            class={cn(
              'min-h-10 rounded-full border px-3 text-xs font-medium',
              weight === 'all' ? 'border-primary bg-primary text-primary-foreground' : 'bg-background hover:bg-muted'
            )}
            aria-pressed={weight === 'all'}
            onclick={() => (weight = 'all')}
          >
            {t('common.all')}
          </button>
          {#each WEIGHTS as value (value)}
            <button
              type="button"
              class={cn(
                'min-h-10 min-w-10 rounded-full border px-3 text-xs font-medium',
                weight === value
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'bg-background hover:bg-muted'
              )}
              aria-pressed={weight === value}
              onclick={() => (weight = value)}
            >
              {value}
            </button>
          {/each}
        </div>
      </fieldset>
    </div>
  {/if}
</div>
