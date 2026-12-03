<script lang="ts">
  import { app } from '#lib/state/app.svelte.js';
  import { t } from '#lib/i18n/index.svelte.js';
  import { Button } from '#lib/components/ui/button/index.js';
  import TurtleMascot from './turtle-mascot.svelte';
  import { recommendationText } from '#lib/presentation/recommendation-text.js';
  import { taskDisplayName } from '#lib/presentation/task-display.js';
  import { Check } from '@lucide/svelte';

  let { oncompleted }: { oncompleted?: (entryId: string, taskName: string) => void } = $props();

  let primary = $derived(app.recommendation.primary);
  let poolEmpty = $derived(app.weekEntries.length === 0);
  let name = $derived(primary === null ? '' : taskDisplayName(primary.task, primary.topic));
  let entry = $derived(
    primary === null
      ? undefined
      : app.weekEntries.find((item) => item.taskId === primary.task.id && item.status !== 'done')
  );

  async function done() {
    if (primary === null) return;
    if (entry !== undefined) oncompleted?.(entry.id, name);
    await app.completeTask(primary.task.id);
  }
</script>

<section class="rounded-2xl bg-primary/10 p-4" aria-label={t('turtle.cardLabel')}>
  <div class="flex items-end gap-3">
    <div class="min-w-0 flex-1">
      <div class="relative rounded-2xl rounded-bl-md bg-card p-3 text-sm shadow-sm">
        {#if primary !== null}
          <p class="font-semibold leading-snug">
            {#if primary.task.icon !== null}<span aria-hidden="true">{primary.task.icon} </span>{/if}{t('turtle.next', { name })}
          </p>
          <p class="mt-1 text-muted-foreground">{recommendationText(primary, t)}</p>
        {:else if poolEmpty}
          <p class="font-semibold">{t('turtle.emptyTitle')}</p>
          <p class="mt-1 text-muted-foreground">
            {app.canEditPlan ? t('turtle.emptyEditor') : t('turtle.emptyLearner')}
          </p>
        {:else}
          <p class="font-semibold">{t('turtle.allDoneTitle')}</p>
          <p class="mt-1 text-muted-foreground">{t('turtle.allDoneBody')}</p>
        {/if}
      </div>
      {#if primary !== null && app.canRecordProgress}
        <div class="mt-3 flex gap-2">
          <Button class="h-11 flex-1 sm:flex-none" onclick={done} disabled={app.busy}>
            <Check class="size-4" />
            {t('common.done')}
          </Button>
        </div>
      {:else if poolEmpty && app.canEditPlan}
        <a
          href="/tasks?tab=hierarchy"
          class="mt-3 inline-flex h-11 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground"
        >
          {t('turtle.planWeek')}
        </a>
      {/if}
    </div>
    <TurtleMascot mood={primary === null && !poolEmpty ? 'cheer' : 'happy'} class="size-20 sm:size-24" />
  </div>
</section>
