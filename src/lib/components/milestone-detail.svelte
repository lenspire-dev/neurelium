<script lang="ts">
  import { t } from '#lib/i18n/index.svelte.js';
  import { app } from '#lib/state/app.svelte.js';
  import { toast } from '#lib/state/toast.svelte.js';
  import Modal from '#lib/components/ui/modal.svelte';
  import { Button } from '#lib/components/ui/button/index.js';
  import { Progress } from '#lib/components/ui/progress/index.js';
  import TaskStatusBadge from '#lib/components/task-status-badge.svelte';
  import WeightBadge from '#lib/components/weight-badge.svelte';
  import { formatDate, formatPercent, formatWeight } from '#lib/presentation/format.js';
  import type { CategoryColorMeta } from '#lib/presentation/category-color.js';
  import {
    MILESTONE_STATUS_META,
    milestoneDue,
    milestoneMomentum,
    milestonePaceGap,
    milestoneProjection,
    milestoneTopicProgress,
    type MilestoneContext,
    type MilestoneView
  } from '#lib/presentation/milestones.js';
  import { taskDisplayName } from '#lib/presentation/task-display.js';
  import { cn } from '#lib/utils.js';
  import { CalendarPlus, Pencil, Trash2 } from '@lucide/svelte';

  let {
    view,
    scopeLabel,
    scopeColor,
    context,
    inCurrentWeek,
    busy = false,
    canEdit = true,
    canDelete = true,
    onClose,
    onEdit,
    onDelete,
    onAddTask
  }: {
    view: MilestoneView;
    scopeLabel: string;
    scopeColor: CategoryColorMeta;
    context: MilestoneContext;
    inCurrentWeek: ReadonlySet<string>;
    busy?: boolean;
    canEdit?: boolean;
    canDelete?: boolean;
    onClose: () => void;
    onEdit: () => void;
    onDelete: () => void;
    onAddTask: (taskId: string) => void;
  } = $props();

  let meta = $derived(MILESTONE_STATUS_META[view.status]);
  let momentum = $derived(milestoneMomentum(view.milestone, context));
  let projection = $derived(milestoneProjection(view, context));
  let topicProgress = $derived(milestoneTopicProgress(view, context));
  let visibleTopics = $derived(topicProgress.slice(0, 6));
  let maxMomentum = $derived(Math.max(1, ...momentum.map((week) => week.weight)));
  let gap = $derived(milestonePaceGap(view.progress));
  let remainingWeight = $derived(
    view.remainingTasks.reduce((sum, task) => sum + task.taskWeight, 0)
  );
  let weeksLeft = $derived(Math.ceil(Math.max(0, view.daysRemaining) / 7));
  let showTopics = $derived(
    view.milestone.scope.kind === 'category' && topicProgress.length > 1
  );
  let paceSentence = $derived(
    view.reached
      ? t('ms.sentenceReached')
      : gap > 0
        ? t('ms.sentenceAhead', { n: gap })
        : gap < 0
          ? t('ms.sentenceBehind', { n: Math.abs(gap) })
          : t('ms.sentenceOn')
  );
  let missingTaskCount = $derived(view.progress.missingTaskIds?.length ?? 0);
  let isActiveMilestone = $derived(
    !view.reached && (view.milestone.status ?? view.progress.derivedStatus ?? 'active') === 'active'
  );
  let canScheduleMissing = $derived(
    canEdit && app.canEditPlan && isActiveMilestone && missingTaskCount > 0
  );
  let schedulingMissing = $state(false);

  async function scheduleMissingTasksToWeek() {
    if (!canScheduleMissing || schedulingMissing || busy || app.busy) return;
    schedulingMissing = true;
    try {
      const added = await app.scheduleMilestoneMissingTasksToWeek(view.milestone.id, 5);
      if (app.error !== null) {
        toast.show(app.error, 'error');
        return;
      }
      if (added > 0) {
        toast.show(`${added} eksik görev bu haftaya eklendi.`, 'success');
      } else {
        toast.show('Bu hafta için eklenecek yeni eksik görev yok.', 'info');
      }
    } finally {
      schedulingMissing = false;
    }
  }
</script>

<Modal
  open={true}
  title={view.milestone.title}
  description={t('ms.dialogDescription', { scope: scopeLabel, date: formatDate(view.milestone.dueDate) })}
  class="max-w-2xl"
  onOpenChange={(open) => {
    if (!open) onClose();
  }}
>
  <div class="flex flex-wrap items-center gap-2">
    <span
      class={cn('rounded-full px-2 py-0.5 text-xs font-medium', meta.badgeClass)}
    >
      {t(meta.labelKey)}
    </span>
    <span class="text-xs text-muted-foreground">
      {t(milestoneDue(view.daysRemaining).key, milestoneDue(view.daysRemaining).params)}
    </span>
  </div>

  <div class="mt-3 rounded-xl bg-muted/60 p-3">
    <div class="flex items-baseline justify-between gap-2">
      <p class="text-2xl font-semibold tabular-nums">
        {formatPercent(view.progress.completionPercentage)}
        <span class="text-sm font-normal text-muted-foreground">{t('ms.completeShort')}</span>
      </p>
      <p class="text-sm text-muted-foreground">{t('ms.target', { percent: formatPercent(view.progress.targetPercentage) })}</p>
    </div>
    <Progress
      value={view.progress.targetProgressPercentage}
      ariaLabel={t('progress.milestone', {
        title: view.milestone.title,
        percent: formatPercent(view.progress.targetProgressPercentage)
      })}
      class="mt-2 h-2.5"
      indicatorClass={meta.indicatorClass}
    />
    <div class="mt-2 flex flex-wrap justify-between gap-2 text-xs text-muted-foreground">
      <span>{t('ms.targetProgress', { percent: formatPercent(view.progress.targetProgressPercentage) })}</span>
      <span>{t('ms.timeUsed', { percent: formatPercent(view.progress.elapsedPercentage) })}</span>
    </div>
    <p
      class={cn(
        'mt-1 text-xs font-medium',
        gap < 0 && !view.reached ? 'text-destructive' : 'text-muted-foreground'
      )}
    >
      {paceSentence}
    </p>
  </div>

  <div class="mt-3 grid grid-cols-3 gap-2">
    <div class="rounded-xl bg-muted/60 px-2.5 py-2">
      <p class="text-[11px] text-muted-foreground">{t('common.tasksLabel')}</p>
      <p class="text-sm font-medium tabular-nums">
        {view.progress.completedTaskCount}/{view.progress.totalTaskCount}
      </p>
    </div>
    <div class="rounded-xl bg-muted/60 px-2.5 py-2">
      <p class="text-[11px] text-muted-foreground">{t('quickAdd.weight')}</p>
      <p class="text-sm font-medium tabular-nums">
        {formatWeight(view.progress.completedWeight)}/{formatWeight(view.progress.totalWeight)}
      </p>
    </div>
    <div class="rounded-xl bg-muted/60 px-2.5 py-2">
      <p class="text-[11px] text-muted-foreground">{t('ms.timeUsedLabel')}</p>
      <p class="text-sm font-medium tabular-nums">
        {formatPercent(view.progress.elapsedPercentage)}
      </p>
    </div>
  </div>

  <div class="mt-3 rounded-xl border p-3 text-sm">
    {#if view.progress.totalTaskCount === 0}
      <p class="font-medium">{t('ms.noTrack')}</p>
      <p class="mt-0.5 text-muted-foreground">
        {t('ms.noTrackHint')}
      </p>
    {:else if view.reached}
      <p class="font-medium">{t('ms.reached')}</p>
      <p class="mt-0.5 text-muted-foreground">
        {t('ms.reachedBody', { percent: formatPercent(view.progress.completionPercentage), target: formatPercent(view.progress.targetPercentage) })}
      </p>
    {:else if projection.projectedDate !== null}
      <p class="font-medium">
        {t('ms.projection', { weight: formatWeight(projection.recentWeeklyWeight), date: formatDate(projection.projectedDate) })}
      </p>
      <p class="mt-1 text-muted-foreground">
        {#if projection.daysLate !== null && projection.daysLate > 0}
          {t('ms.daysAfter', { n: projection.daysLate })}
        {:else if projection.daysLate !== null && projection.daysLate < 0}
          {t('ms.daysBefore', { n: Math.abs(projection.daysLate) })}
        {:else}
          {t('ms.onDeadline')}
        {/if}
        {#if weeksLeft > 0}
          {t(weeksLeft === 1 ? 'ms.needWeek' : 'ms.needWeeks', { weight: formatWeight(projection.requiredWeeklyWeight), n: weeksLeft })}
        {:else if view.daysRemaining < 0}
          {t('ms.passed')}
        {:else}
          {t('ms.today')}
        {/if}
      </p>
    {:else}
      <p class="font-medium">{t('ms.noEstimate')}</p>
      <p class="mt-0.5 text-muted-foreground">
        {t('ms.noEstimateHint')}
      </p>
    {/if}
    {#if view.progress.totalTaskCount > 0}
      <p class="mt-1 text-xs text-muted-foreground">
        {t('ms.weightLeft', { weight: formatWeight(projection.remainingToTarget), target: formatPercent(view.progress.targetPercentage) })}
      </p>
    {/if}
  </div>

  <section class="mt-4">
    <div class="flex items-baseline justify-between gap-2">
      <h3 class="text-sm font-semibold">{t('ms.momentum')}</h3>
      <p class="text-xs text-muted-foreground">{t('ms.momentumHint')}</p>
    </div>
    <div class="mt-2 overflow-x-auto pb-1">
      <div class="min-w-[20rem]">
        <div class="flex h-24 items-end gap-1">
          {#each momentum as week (week.weekStart)}
            <div class="flex h-full flex-1 flex-col justify-end">
              <div
                class={cn(
                  'w-full rounded-t',
                  week.weight > 0 ? scopeColor.barClass : 'bg-muted'
                )}
                style:height={week.weight > 0
                  ? `${Math.max(8, Math.round((week.weight / maxMomentum) * 100))}%`
                  : '2px'}
                role="img"
                aria-label={t('ms.weekBar', { date: formatDate(week.weekStart), weight: formatWeight(week.weight), n: week.count })}
                title={t('ms.weekTitle', { date: formatDate(week.weekStart), weight: formatWeight(week.weight) })}
              ></div>
            </div>
          {/each}
        </div>
        <div class="mt-1 flex gap-1">
          {#each momentum as week (week.weekStart)}
            <span class="flex-1 whitespace-nowrap text-center text-[10px] text-muted-foreground">
              {formatDate(week.weekStart)}
            </span>
          {/each}
        </div>
      </div>
    </div>
    {#if momentum.every((week) => week.weight === 0)}
      <p class="mt-1 text-xs text-muted-foreground">
        {t('ms.noMomentum')}
      </p>
    {/if}
  </section>

  {#if showTopics}
    <section class="mt-4">
      <h3 class="text-sm font-semibold">{t('ms.whereWork')}</h3>
      <ul class="mt-2 space-y-2">
        {#each visibleTopics as item (item.topic.id)}
          <li>
            <div class="flex items-baseline justify-between gap-2 text-sm">
              <span class="truncate">{item.topic.name}</span>
              <span class="shrink-0 text-xs text-muted-foreground tabular-nums">
                {formatPercent(item.completionPercentage)}
              </span>
            </div>
            <Progress
              value={item.completionPercentage}
              ariaLabel={t('progress.topic', {
                name: item.topic.name,
                percent: formatPercent(item.completionPercentage)
              })}
              class="mt-1 h-1.5"
              indicatorClass={scopeColor.barClass}
            />
            <p class="mt-1 text-[11px] text-muted-foreground">
              {t('ms.counts', { done: item.completedTaskCount, total: item.totalTaskCount, doneWeight: formatWeight(item.completedWeight), totalWeight: formatWeight(item.totalWeight) })}
            </p>
          </li>
        {/each}
      </ul>
      {#if topicProgress.length > visibleTopics.length}
        <p class="mt-1.5 text-[11px] text-muted-foreground">
          {t('ms.moreTopics', { n: topicProgress.length - visibleTopics.length })}
        </p>
      {/if}
    </section>
  {/if}

  <section class="mt-4">
    <div class="flex items-baseline justify-between gap-2">
      <h3 class="text-sm font-semibold">{t('ms.whatsLeft')}</h3>
      <p class="text-xs text-muted-foreground tabular-nums">
        {t('ms.leftSummary', { n: view.remainingTasks.length, weight: formatWeight(remainingWeight) })}
      </p>
    </div>
    {#if canScheduleMissing}
      <Button
        type="button"
        variant="outline"
        class="mt-2 min-h-10 w-full"
        disabled={busy || schedulingMissing || app.busy}
        onclick={scheduleMissingTasksToWeek}
      >
        <CalendarPlus class="size-4" />
        Eksik Görevleri Bu Haftaya Ekle
      </Button>
    {/if}
    {#if view.progress.totalTaskCount === 0}
      <p class="mt-2 text-sm text-muted-foreground">{t('ms.noScopeTasks')}</p>
    {:else if view.remainingTasks.length === 0}
      <p class="mt-2 text-sm text-muted-foreground">{t('ms.noOpen')}</p>
    {:else}
      <ul class="mt-2 max-h-64 divide-y overflow-y-auto rounded-xl border">
        {#each view.remainingTasks as task (task.id)}
          <li class="flex min-h-12 items-center gap-2 bg-card px-2.5 py-1.5">
            <span class="min-w-0 flex-1">
              <span class="line-clamp-2 break-words text-sm leading-snug">{taskDisplayName(task, context.topics.find((topic) => topic.id === task.topicId))}</span>
              <span class="mt-0.5 flex items-center gap-1.5">
                <TaskStatusBadge status={task.status} />
                <WeightBadge value={task.taskWeight} />
              </span>
            </span>
            {#if inCurrentWeek.has(task.id)}
              <span class="shrink-0 rounded-full bg-primary/10 px-2 py-1 text-[11px] font-bold text-primary">{t('h.inWeek')}</span>
            {:else if canEdit}
              <Button
                variant="ghost"
                size="icon"
                class="size-10 shrink-0"
                aria-label={t('ms.addNamedToWeek', { name: task.title })}
                title={t('ms.addToWeek')}
                disabled={busy}
                onclick={() => onAddTask(task.id)}
              >
                <CalendarPlus class="size-4" />
              </Button>
            {/if}
          </li>
        {/each}
      </ul>
    {/if}
  </section>

  <div class="mt-5 flex flex-wrap items-center justify-between gap-2 border-t pt-3">
    {#if canDelete}
      <Button
        variant="ghost"
        class="text-destructive hover:bg-destructive/10 hover:text-destructive"
        onclick={onDelete}
      >
        <Trash2 class="size-4" /> {t('common.delete')}
      </Button>
    {:else}
      <span></span>
    {/if}
    <div class="flex gap-2">
      <Button variant="ghost" onclick={onClose}>{t('common.close')}</Button>
      {#if canEdit}
        <Button onclick={onEdit}>
          <Pencil class="size-4" /> {t('common.edit')}
        </Button>
      {/if}
    </div>
  </div>
</Modal>
