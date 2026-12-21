<script lang="ts">
  import { app } from '#lib/state/app.svelte.js';
  import { i18n, t } from '#lib/i18n/index.svelte.js';
  import { Button } from '#lib/components/ui/button/index.js';
  import TurtleMascot from './turtle-mascot.svelte';
  import { endOfWeek, startOfWeek } from '#lib/domain/algorithms/week.js';
  import { formatPercent } from '#lib/presentation/format.js';
  import { taskDisplayName } from '#lib/presentation/task-display.js';

  let summary = $derived(app.weekClose);
  let isLastWeek = $derived(summary !== null && summary.weekStart < startOfWeek(app.today));
  let busy = $state(false);
  let closeError = $state<string | null>(null);

  function range(weekStart: string): string {
    const opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' };
    return `${i18n.date(weekStart, opts)} – ${i18n.date(endOfWeek(weekStart), opts)}`;
  }

  function dismiss() {
    closeError = null;
    if (summary !== null) app.dismissWeekClose(summary.weekStart);
  }

  async function close() {
    if (summary === null) return;
    closeError = null;
    busy = true;
    try {
      await app.closeWeek(summary.weekStart);
      if (app.error !== null) {
        closeError = app.error;
      }
    } finally {
      busy = false;
    }
  }
</script>

{#if summary !== null}
  <section class="surface p-4" aria-labelledby="week-close-title">
    <div class="flex items-start gap-3">
      <TurtleMascot mood="cheer" class="size-14" />
      <div class="min-w-0 flex-1">
        <h2 id="week-close-title" class="font-semibold">
          {isLastWeek ? t('weekClose.titleLast') : t('weekClose.titleThis')}
        </h2>
        <p class="text-xs text-muted-foreground">{range(summary.weekStart)}</p>
      </div>
    </div>
    <dl class="mt-3 grid grid-cols-2 gap-2 text-sm">
      <div class="rounded-lg bg-muted/60 p-2">
        <dt class="text-xs text-muted-foreground">{t('weekClose.done')}</dt>
        <dd class="font-semibold tabular-nums">{formatPercent(summary.progressPercent)}</dd>
      </div>
      <div class="rounded-lg bg-muted/60 p-2">
        <dt class="text-xs text-muted-foreground">{t('weekClose.daysMet')}</dt>
        <dd class="font-semibold tabular-nums">{summary.daysMet}/{summary.daysCounted}</dd>
      </div>
      <div class="rounded-lg bg-muted/60 p-2">
        <dt class="text-xs text-muted-foreground">{t('weekClose.topCategory')}</dt>
        <dd class="truncate font-semibold">{summary.topCategory ?? '—'}</dd>
      </div>
      <div class="rounded-lg bg-muted/60 p-2">
        <dt class="text-xs text-muted-foreground">{t('weekClose.notes')}</dt>
        <dd class="font-semibold tabular-nums">{summary.notes}</dd>
      </div>
    </dl>
    {#if summary.openEntries.length > 0}
      <p class="mt-3 text-sm">
        {t('weekClose.open', { n: summary.openEntries.length })}
        <span class="text-muted-foreground">
          {summary.openEntries.slice(0, 3).map((task) => taskDisplayName(task, app.topicForTask(task))).join(', ')}{summary.openEntries.length > 3 ? '…' : ''}
        </span>
      </p>
    {/if}
    {#if closeError}
      <p class="mt-3 rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive" role="alert">
        {closeError}
      </p>
    {/if}
    <div class="mt-3 flex flex-wrap gap-2">
      {#if summary.openEntries.length > 0}
        {#if app.canEditPlan}
          <Button class="h-11 flex-1" onclick={close} disabled={busy || app.busy}>
            {t('weekClose.moveOpen')}
          </Button>
        {:else}
          <p class="flex-1 self-center text-xs text-muted-foreground">{t('weekClose.ownerMoves')}</p>
        {/if}
      {/if}
      <Button variant="outline" class="h-11" onclick={dismiss}>
        {t('weekClose.dismiss')}
      </Button>
    </div>
  </section>
{/if}
