<script lang="ts">
  import { t } from '#lib/i18n/index.svelte.js';
  import { Progress } from '#lib/components/ui/progress/index.js';
  import { formatPercent } from '#lib/presentation/format.js';
  import type { CategoryColorMeta } from '#lib/presentation/category-color.js';
  import {
    MILESTONE_STATUS_META,
    milestoneDue,
    type MilestoneView
  } from '#lib/presentation/milestones.js';
  import { cn } from '#lib/utils.js';
  import { ChevronRight } from '@lucide/svelte';

  let {
    view,
    scopeLabel,
    scopeColor,
    onOpen
  }: {
    view: MilestoneView;
    scopeLabel: string;
    scopeColor: CategoryColorMeta;
    onOpen: () => void;
  } = $props();

  let meta = $derived(MILESTONE_STATUS_META[view.status]);
  let due = $derived(milestoneDue(view.daysRemaining));
  let overdue = $derived(view.daysRemaining < 0 && !view.reached);
</script>

<button type="button" class="surface block h-full w-full p-4 text-left" onclick={onOpen}>
  <span class="flex items-start justify-between gap-2">
    <span class="min-w-0">
      <span class="line-clamp-2 break-words font-heading text-base font-bold leading-snug">{view.milestone.title}</span>
      <span class="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
        <span class="size-2 shrink-0 rounded-full {scopeColor.dotClass}" aria-hidden="true"></span>
        <span class="truncate">{scopeLabel}</span>
      </span>
    </span>
    <span class={cn('shrink-0 rounded-full px-2 py-0.5 text-xs font-medium', meta.badgeClass)}>
      {t(meta.labelKey)}
    </span>
  </span>
  <Progress
    value={view.progress.targetProgressPercentage}
    ariaLabel={t('progress.milestone', {
      title: view.milestone.title,
      percent: formatPercent(view.progress.targetProgressPercentage)
    })}
    class="mt-3 h-2"
    indicatorClass={meta.indicatorClass}
  />
  <span class="mt-2 flex items-center justify-between gap-2 text-xs text-muted-foreground">
    <span>
      {t('ms.complete', { percent: formatPercent(view.progress.completionPercentage) })} ·
      {t('ms.ofTarget', { percent: formatPercent(view.progress.targetPercentage) })}
    </span>
    <span class="flex shrink-0 items-center gap-0.5 {overdue ? 'font-bold text-destructive' : ''}">
      {t(due.key, due.params)}
      <ChevronRight class="size-4" aria-hidden="true" />
    </span>
  </span>
</button>
