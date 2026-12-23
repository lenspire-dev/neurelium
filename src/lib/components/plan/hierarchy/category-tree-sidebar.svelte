<script lang="ts">
  import { untrack } from 'svelte';
  import { i18n, t } from '#lib/i18n/index.svelte.js';
  import { v3Prefs } from '#lib/state/v3-preferences.svelte.js';
  import { Button } from '#lib/components/ui/button/index.js';
  import {
    CATEGORY_COLOR_META,
    buildCategoryColorMap,
    hashCategoryColor
  } from '#lib/presentation/category-color.js';
  import {
    buildFlatCategoryTree,
    categorySummaryStats
  } from '#lib/presentation/hierarchy-stats.js';
  import {
    getStarterTemplates,
    type StarterTemplate
  } from '#lib/presentation/starter-templates.js';
  import type { Category, Task, Topic } from '#lib/domain/models/hierarchy.js';
  import type { CategoryId } from '#lib/domain/models/identifiers.js';
  import {
    ChevronRight,
    FolderPlus,
    ListTree,
    Plus,
    Search,
    Upload
  } from '@lucide/svelte';

  let {
    categories,
    topics,
    tasks,
    selectedId,
    canEdit,
    busy,
    onSelect,
    onNewCategory,
    onOpenImport,
    onOpenSearch,
    onApplyTemplate,
    applyingTemplateId
  }: {
    categories: readonly Category[];
    topics: readonly Topic[];
    tasks: readonly Task[];
    selectedId: string | null;
    canEdit: boolean;
    busy: boolean;
    onSelect: (categoryId: string) => void;
    onNewCategory: (parentId: CategoryId | null) => void;
    onOpenImport: () => void;
    onOpenSearch: () => void;
    onApplyTemplate: (template: StarterTemplate) => Promise<void>;
    applyingTemplateId: string | null;
  } = $props();

  let expandedIds = $state<Set<string>>(new Set());
  const seenRootIds = new Set<string>();

  $effect(() => {
    const parentIdsWithChildren = new Set<string>();
    for (const category of categories) {
      if (category.parentId !== null) {
        parentIdsWithChildren.add(category.parentId);
      }
    }

    const currentExpanded = untrack(() => expandedIds);
    let changed = false;
    const next = new Set(currentExpanded);

    for (const category of categories) {
      if (
        category.parentId === null &&
        parentIdsWithChildren.has(category.id) &&
        !seenRootIds.has(category.id)
      ) {
        seenRootIds.add(category.id);
        next.add(category.id);
        changed = true;
      }
    }

    if (changed) {
      expandedIds = next;
    }
  });

  let categoryColors = $derived(buildCategoryColorMap(categories));
  let flatNodes = $derived(buildFlatCategoryTree(categories, expandedIds, i18n.tag));
  let templates = $derived(getStarterTemplates(i18n.locale));

  function colorMetaFor(categoryId: CategoryId) {
    return CATEGORY_COLOR_META[categoryColors.get(categoryId) ?? hashCategoryColor(categoryId)];
  }

  function toggleExpand(categoryId: string) {
    const next = new Set(expandedIds);
    if (next.has(categoryId)) next.delete(categoryId);
    else next.add(categoryId);
    expandedIds = next;
  }
</script>

<aside class="flex flex-col gap-3" aria-label={t('h.tree')}>
  <div class="flex items-center justify-between gap-2 px-1">
    <h2 class="text-xs font-bold uppercase tracking-wider text-muted-foreground">
      {t('h.tree')}
    </h2>
    <div class="flex items-center gap-0.5">
      <button
        type="button"
        class="grid size-9 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-40"
        aria-label={t('filter.searchTasks')}
        title={t('filter.searchTasks')}
        disabled={busy}
        onclick={onOpenSearch}
      >
        <Search class="size-4" />
      </button>

      {#if canEdit}
        <button
          type="button"
          class="grid size-9 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-40"
          aria-label={t('h.addCategory')}
          title={t('h.addCategory')}
          disabled={busy}
          onclick={() => onNewCategory(null)}
        >
          <FolderPlus class="size-4" />
        </button>

        <button
          type="button"
          class="grid size-9 place-items-center rounded-lg text-muted-foreground transition-opacity hover:bg-muted hover:text-foreground disabled:opacity-30 {v3Prefs.simpleMode
            ? 'opacity-45 hover:opacity-100'
            : ''}"
          aria-label={t('h.import')}
          title={t('h.import')}
          disabled={busy}
          onclick={onOpenImport}
        >
          <Upload class="size-4" />
        </button>
      {/if}
    </div>
  </div>

  {#if categories.length === 0}
    <div class="space-y-3">
      <div class="surface-dashed p-5 text-center">
        <ListTree class="mx-auto size-7 text-muted-foreground" aria-hidden="true" />
        <h3 class="mt-2.5 text-sm font-semibold">{t('h.noCategories')}</h3>
        <p class="mt-1 text-xs text-muted-foreground">{t('h.noCategoriesHint')}</p>
        {#if canEdit}
          <Button
            size="sm"
            class="mt-3.5 w-full"
            disabled={busy}
            onclick={() => onNewCategory(null)}
          >
            <Plus class="size-4" />
            Yeni Ders Ekle
          </Button>
        {/if}
      </div>

      {#if canEdit}
        <section class="space-y-2" aria-labelledby="sidebar-templates-title">
          <div class="px-1">
            <h4 id="sidebar-templates-title" class="text-xs font-semibold text-foreground">
              {t('h.templatesTitle')}
            </h4>
            <p class="text-[11px] text-muted-foreground">{t('h.templatesHint')}</p>
          </div>
          <div class="grid gap-2">
            {#each templates as template (template.id)}
              {@const meta = CATEGORY_COLOR_META[template.color]}
              <button
                type="button"
                class="surface-sm flex flex-col items-start gap-1.5 p-3 text-left transition-colors hover:bg-muted/60 disabled:opacity-50"
                disabled={busy || applyingTemplateId !== null}
                onclick={() => void onApplyTemplate(template)}
              >
                <div class="flex w-full items-center justify-between gap-2">
                  <span class="flex items-center gap-1.5">
                    <span
                      class="size-2 shrink-0 rounded-full {meta.dotClass}"
                      aria-hidden="true"
                    ></span>
                    <span class="text-base" aria-hidden="true">{template.icon}</span>
                    <span class="font-heading text-xs font-bold leading-snug">
                      {template.label}
                    </span>
                  </span>
                  <span
                    class="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-bold text-primary"
                  >
                    {applyingTemplateId === template.id ? '…' : t('h.useTemplate')}
                  </span>
                </div>
                <span class="line-clamp-2 text-[11px] leading-snug text-muted-foreground">
                  {template.description}
                </span>
              </button>
            {/each}
          </div>
        </section>
      {/if}
    </div>
  {:else}
    <ul class="space-y-1">
      {#each flatNodes as node (node.category.id)}
        {@const category = node.category}
        {@const isSelected = selectedId === category.id}
        {@const isExpanded = expandedIds.has(category.id)}
        {@const meta = colorMetaFor(category.id)}
        {@const stats = categorySummaryStats(category.id, categories, topics, tasks)}
        <li
          class="rounded-xl transition-colors {isSelected
            ? 'bg-primary/10 text-primary ring-1 ring-primary/20'
            : 'hover:bg-muted/60'}"
        >
          <div
            class="flex items-center gap-1 pr-2.5"
            style="padding-left: {Math.min(node.depth, 4) * 14 + 6}px"
          >
            {#if node.hasChildren}
              <button
                type="button"
                class="grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                aria-expanded={isExpanded}
                aria-label={category.name}
                onclick={() => toggleExpand(category.id)}
              >
                <ChevronRight
                  class="size-3.5 transition-transform {isExpanded ? 'rotate-90' : ''}"
                />
              </button>
            {:else}
              <span class="w-7 shrink-0" aria-hidden="true"></span>
            {/if}

            <button
              type="button"
              class="min-w-0 flex-1 py-2 text-left"
              aria-current={isSelected ? 'true' : undefined}
              onclick={() => onSelect(category.id)}
            >
              <div class="flex items-center justify-between gap-2">
                <span class="flex min-w-0 items-center gap-1.5">
                  <span
                    class="size-2 shrink-0 rounded-full {meta.dotClass}"
                    aria-hidden="true"
                  ></span>
                  {#if category.icon !== null}
                    <span class="shrink-0 text-sm leading-none" aria-hidden="true">
                      {category.icon}
                    </span>
                  {/if}
                  <span
                    class="truncate text-sm leading-snug {isSelected
                      ? 'font-bold text-primary'
                      : node.depth === 0
                        ? 'font-semibold text-foreground'
                        : 'font-medium text-foreground/90'}"
                  >
                    {category.name}
                  </span>
                </span>

                <span
                  class="flex shrink-0 items-center gap-1.5 text-[11px] tabular-nums {isSelected
                    ? 'text-primary/80'
                    : 'text-muted-foreground'}"
                >
                  <span>{stats.doneTasks}/{stats.totalTasks}</span>
                  {#if stats.remainingMinutes > 0}
                    <span>~{stats.remainingMinutes}dk</span>
                  {/if}
                </span>
              </div>

              <div
                class="mt-1.5 h-[1.5px] w-full overflow-hidden rounded-full bg-muted"
                role="progressbar"
                aria-valuenow={stats.progressPercent}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label={category.name}
              >
                <div
                  class="h-full rounded-full transition-all {meta.barClass}"
                  style="width: {stats.progressPercent}%"
                ></div>
              </div>
            </button>
          </div>
        </li>
      {/each}
    </ul>

    {#if canEdit}
      <button
        type="button"
        class="surface-dashed flex min-h-10 w-full items-center justify-center gap-1.5 text-xs font-semibold text-muted-foreground transition-colors hover:text-foreground disabled:opacity-40"
        disabled={busy}
        onclick={() => onNewCategory(null)}
      >
        <Plus class="size-3.5" />
        {t('h.addCategory')}
      </button>
    {/if}
  {/if}
</aside>
