<script lang="ts">
  import { app } from '#lib/state/app.svelte.js';
  import { i18n, t } from '#lib/i18n/index.svelte.js';
  import { Button } from '#lib/components/ui/button/index.js';
  import { Input } from '#lib/components/ui/input/index.js';
  import TurtleMascot from './turtle-mascot.svelte';
  import { endOfWeek, startOfWeek } from '#lib/domain/algorithms/week.js';
  import { formatPercent } from '#lib/presentation/format.js';
  import { taskDisplayName } from '#lib/presentation/task-display.js';
  import { ArrowLeft, ArrowRight, CheckCircle2, Sparkles } from '@lucide/svelte';

  const tr = (trText: string, enText: string) => (i18n.locale === 'en' ? enText : trText);

  let summary = $derived(app.weekClose);
  let isLastWeek = $derived(summary !== null && summary.weekStart < startOfWeek(app.today));
  let step = $state<1 | 2 | 3>(1);
  let nextWeekIntention = $state('');
  let busy = $state(false);
  let closeError = $state<string | null>(null);

  const STEPS: readonly { readonly id: 1 | 2 | 3; readonly labelTr: string; readonly labelEn: string }[] = [
    { id: 1, labelTr: '1. Kazanımlar', labelEn: '1. Wins' },
    { id: 2, labelTr: '2. Açık Görevler', labelEn: '2. Open Tasks' },
    { id: 3, labelTr: '3. Yeni Hafta', labelEn: '3. New Week' }
  ];

  $effect(() => {
    if (summary === null) {
      step = 1;
      nextWeekIntention = '';
      closeError = null;
    }
  });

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
  <section class="surface p-4 sm:p-5" aria-labelledby="week-close-title">
    <div class="flex items-start gap-3">
      <TurtleMascot mood="cheer" class="size-14 shrink-0" />
      <div class="min-w-0 flex-1">
        <h2 id="week-close-title" class="font-heading text-base font-bold">
          {isLastWeek ? t('weekClose.titleLast') : t('weekClose.titleThis')}
        </h2>
        <p class="text-xs text-muted-foreground">{range(summary.weekStart)}</p>
      </div>
    </div>

    <div class="mt-3 grid grid-cols-3 gap-1.5" role="tablist" aria-label={tr('Haftalık değerlendirme adımları', 'Weekly review steps')}>
      {#each STEPS as s (s.id)}
        <button
          type="button"
          role="tab"
          aria-selected={step === s.id}
          class="rounded-xl px-2 py-2 text-center text-xs font-semibold transition-colors {step === s.id
            ? 'bg-primary text-primary-foreground'
            : 'bg-muted/70 text-muted-foreground hover:bg-muted'}"
          onclick={() => (step = s.id)}
        >
          {tr(s.labelTr, s.labelEn)}
        </button>
      {/each}
    </div>

    {#if step === 1}
      <dl class="mt-3 grid grid-cols-2 gap-2 text-sm">
        <div class="rounded-xl bg-muted/60 p-2.5">
          <dt class="text-xs text-muted-foreground">{t('weekClose.done')}</dt>
          <dd class="font-semibold tabular-nums">{formatPercent(summary.progressPercent)}</dd>
        </div>
        <div class="rounded-xl bg-muted/60 p-2.5">
          <dt class="text-xs text-muted-foreground">{t('weekClose.daysMet')}</dt>
          <dd class="font-semibold tabular-nums">{summary.daysMet}/{summary.daysCounted}</dd>
        </div>
        <div class="rounded-xl bg-muted/60 p-2.5">
          <dt class="text-xs text-muted-foreground">{t('weekClose.topCategory')}</dt>
          <dd class="truncate font-semibold">{summary.topCategory ?? '—'}</dd>
        </div>
        <div class="rounded-xl bg-muted/60 p-2.5">
          <dt class="text-xs text-muted-foreground">{t('weekClose.notes')}</dt>
          <dd class="font-semibold tabular-nums">{summary.notes}</dd>
        </div>
      </dl>

      <div class="mt-3 flex items-center justify-between gap-2">
        <Button variant="ghost" size="sm" class="h-10 text-muted-foreground" onclick={dismiss}>
          {t('weekClose.dismiss')}
        </Button>
        <Button class="h-10" onclick={() => (step = 2)}>
          {tr('Açık Görevler', 'Open Tasks')}
          <ArrowRight class="size-4" />
        </Button>
      </div>
    {:else if step === 2}
      <div class="mt-3">
        {#if summary.openEntries.length === 0}
          <div class="flex items-center gap-2.5 rounded-xl bg-moss/12 p-3 text-sm text-moss">
            <CheckCircle2 class="size-5 shrink-0" />
            <span>
              {tr('Bu haftadan kalan açık görev yok — harika bir kapanış!', 'No open tasks left this week — clean finish!')}
            </span>
          </div>
        {:else}
          <p class="text-sm font-medium">
            {t('weekClose.open', { n: summary.openEntries.length })}
          </p>
          <ul class="mt-2 max-h-40 space-y-1.5 overflow-y-auto pr-0.5 text-sm">
            {#each summary.openEntries as task (task.id)}
              <li class="flex items-center gap-2 rounded-lg bg-muted/50 px-2.5 py-1.5">
                <span aria-hidden="true">{task.icon ?? '📌'}</span>
                <span class="min-w-0 flex-1 truncate">{taskDisplayName(task, app.topicForTask(task))}</span>
              </li>
            {/each}
          </ul>
        {/if}
      </div>

      <div class="mt-3 flex items-center justify-between gap-2">
        <Button variant="outline" class="h-10" onclick={() => (step = 1)}>
          <ArrowLeft class="size-4" />
          {tr('Geri', 'Back')}
        </Button>
        <Button class="h-10" onclick={() => (step = 3)}>
          {tr('Yeni Hafta', 'New Week')}
          <ArrowRight class="size-4" />
        </Button>
      </div>
    {:else}
      <div class="mt-3 space-y-3">
        <div class="space-y-1.5">
          <label for="week-close-intention" class="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
            <Sparkles class="size-3.5 text-primary" />
            {tr('Yeni hafta niyetin (isteğe bağlı)', 'Intention for the new week (optional)')}
          </label>
          <Input
            id="week-close-intention"
            type="text"
            placeholder={tr('Örn. Her sabah 25 dk problem çözümü', 'e.g. 25 min practice every morning')}
            bind:value={nextWeekIntention}
            class="h-10 text-sm"
          />
        </div>

        {#if closeError}
          <p class="rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive" role="alert">
            {closeError}
          </p>
        {/if}

        <div class="flex flex-wrap items-center gap-2">
          <Button variant="outline" class="h-11" onclick={() => (step = 2)} disabled={busy}>
            <ArrowLeft class="size-4" />
            {tr('Geri', 'Back')}
          </Button>
          {#if summary.openEntries.length > 0}
            {#if app.canEditPlan}
              <Button class="h-11 flex-1" onclick={close} disabled={busy || app.busy}>
                {t('weekClose.moveOpen')}
              </Button>
            {:else}
              <p class="flex-1 self-center text-xs text-muted-foreground">{t('weekClose.ownerMoves')}</p>
            {/if}
          {/if}
          <Button variant={summary.openEntries.length === 0 ? 'default' : 'outline'} class="h-11" onclick={dismiss}>
            {t('weekClose.dismiss')}
          </Button>
        </div>
      </div>
    {/if}
  </section>
{/if}
