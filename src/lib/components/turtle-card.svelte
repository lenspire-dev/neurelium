<script lang="ts">
  import { app } from '#lib/state/app.svelte.js';
  import { timer } from '#lib/state/timer.svelte.js';
  import { i18n, t } from '#lib/i18n/index.svelte.js';
  import { Button } from '#lib/components/ui/button/index.js';
  import TurtleMascot from './turtle-mascot.svelte';
  import { recommendationText } from '#lib/presentation/recommendation-text.js';
  import { taskDisplayName } from '#lib/presentation/task-display.js';
  import { Check, Timer } from '@lucide/svelte';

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
    const completedEntry = entry;
    const completedName = name;
    await app.completeTask(primary.task.id);
    if (app.error === null && completedEntry !== undefined) {
      oncompleted?.(completedEntry.id, completedName);
    }
  }
</script>

<section class="rounded-3xl bg-primary p-4 text-primary-foreground" aria-label={t('turtle.cardLabel')}>
  <div class="flex items-end gap-3">
    <div class="min-w-0 flex-1">
      <p class="text-xs opacity-75">{t('turtle.says')}</p>
      <div class="mt-1 text-sm">
        {#if primary !== null}
          <p class="font-heading text-xl font-bold leading-tight">
            {#if primary.task.icon !== null}<span aria-hidden="true">{primary.task.icon} </span>{/if}{name}
          </p>
          <p class="mt-1.5 leading-snug opacity-85">{recommendationText(primary, t, i18n.tag)}</p>
        {:else if poolEmpty}
          <p class="font-heading text-xl font-bold">{t('turtle.emptyTitle')}</p>
          <p class="mt-1.5 opacity-85">
            {app.canEditPlan ? t('turtle.emptyEditor') : t('turtle.emptyLearner')}
          </p>
        {:else}
          <p class="font-heading text-xl font-bold">{t('turtle.allDoneTitle')}</p>
          <p class="mt-1.5 opacity-85">
            {app.canRecordProgress ? t('turtle.allDoneBody') : t('turtle.allDoneViewer')}
          </p>
        {/if}
      </div>
      {#if primary !== null && app.canRecordProgress}
        <div class="mt-3 flex flex-wrap gap-2">
          <Button
            class="h-11 rounded-full bg-shell px-5 font-bold text-shell-foreground hover:bg-shell/90"
            onclick={done}
            disabled={app.busy}
          >
            <Check class="size-4" />
            {t('common.done')}
          </Button>
          <Button
            type="button"
            variant="ghost"
            class="h-11 rounded-full bg-primary-foreground/15 px-4 font-semibold text-primary-foreground hover:bg-primary-foreground/25 hover:text-primary-foreground"
            aria-label={t('timer.openFor', { name })}
            onclick={() =>
              timer.openForTask({
                id: primary.task.id,
                title: name,
                entryId: entry?.id ?? null
              })}
          >
            <Timer class="size-4" />
            {t('timer.openQuick')}
          </Button>
        </div>
      {:else if poolEmpty && app.canEditPlan}
        <a
          href="/tasks?tab=hierarchy"
          class="mt-3 inline-flex h-11 items-center rounded-full bg-shell px-5 text-sm font-bold text-shell-foreground"
        >
          {t('turtle.planWeek')}
        </a>
      {/if}
    </div>
    <TurtleMascot mood={primary === null && !poolEmpty ? 'cheer' : 'happy'} class="size-20 sm:size-24" />
  </div>
</section>
