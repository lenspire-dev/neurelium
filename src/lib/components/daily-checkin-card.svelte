<script lang="ts">
  import { i18n } from '#lib/i18n/index.svelte.js';
  import { Button } from '#lib/components/ui/button/index.js';
  import { CheckCircle2, Clock, Moon, Sun, X, Zap } from '@lucide/svelte';

  let {
    mode,
    completedCount = 0,
    focusMinutes = 0,
    lowEnergyMode,
    onSelectEnergy,
    onToggleLowEnergy,
    onDismiss
  }: {
    mode: 'morning' | 'evening';
    completedCount?: number;
    focusMinutes?: number;
    lowEnergyMode: boolean;
    onSelectEnergy: (level: 'low' | 'normal' | 'high') => void;
    onToggleLowEnergy: () => void;
    onDismiss: () => void;
  } = $props();

  const tr = (trText: string, enText: string) => (i18n.locale === 'en' ? enText : trText);

  const ENERGY_LEVELS: readonly {
    readonly id: 'low' | 'normal' | 'high';
    readonly emoji: string;
    readonly labelTr: string;
    readonly labelEn: string;
  }[] = [
    { id: 'low', emoji: '🪫', labelTr: 'Düşük', labelEn: 'Low' },
    { id: 'normal', emoji: '🙂', labelTr: 'Normal', labelEn: 'Normal' },
    { id: 'high', emoji: '⚡', labelTr: 'Yüksek', labelEn: 'High' }
  ];
</script>

<section
  class="surface p-4"
  aria-label={mode === 'morning'
    ? tr('Sabah durum kontrolü', 'Morning check-in')
    : tr('Akşam kapanış özeti', 'Evening wrap-up')}
>
  <div class="flex items-start justify-between gap-3">
    <div class="flex items-center gap-2.5">
      <span
        class="grid size-9 shrink-0 place-items-center rounded-xl {mode === 'morning'
          ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
          : 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-400'}"
        aria-hidden="true"
      >
        {#if mode === 'morning'}
          <Sun class="size-4" />
        {:else}
          <Moon class="size-4" />
        {/if}
      </span>
      <div>
        <h2 class="text-sm font-semibold leading-snug">
          {#if mode === 'morning'}
            {tr('Bugün enerjin nasıl?', 'How is your energy today?')}
          {:else}
            {tr('Günün kısa özeti', 'Quick evening wrap-up')}
          {/if}
        </h2>
        <p class="text-xs text-muted-foreground">
          {#if mode === 'morning'}
            {tr('Önerilerini bugünkü tempoya göre ayarlayalım.', 'Let us tune today’s suggestions to your pace.')}
          {:else}
            {tr('Bugün elinden geleni yaptın — yarın taze bir başlangıç.', 'You showed up today — tomorrow is a fresh start.')}
          {/if}
        </p>
      </div>
    </div>

    <button
      type="button"
      class="grid size-8 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
      aria-label={tr('Kapat', 'Dismiss')}
      onclick={onDismiss}
    >
      <X class="size-4" />
    </button>
  </div>

  {#if mode === 'morning'}
    <div class="mt-3 grid grid-cols-3 gap-2">
      {#each ENERGY_LEVELS as item (item.id)}
        <button
          type="button"
          class="flex h-11 items-center justify-center gap-1.5 rounded-xl border text-sm font-medium transition-colors {item.id === 'low' && lowEnergyMode
            ? 'border-primary bg-primary/10 text-primary'
            : 'border-border bg-card hover:border-primary/40 hover:bg-muted/60'}"
          onclick={() => onSelectEnergy(item.id)}
        >
          <span aria-hidden="true">{item.emoji}</span>
          <span>{tr(item.labelTr, item.labelEn)}</span>
        </button>
      {/each}
    </div>

    <div class="mt-2.5 flex items-center justify-between gap-2 pt-1">
      <button
        type="button"
        class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-colors {lowEnergyMode
          ? 'bg-primary/15 text-primary'
          : 'bg-muted text-muted-foreground hover:text-foreground'}"
        aria-pressed={lowEnergyMode}
        onclick={onToggleLowEnergy}
      >
        <Zap class="size-3.5" />
        {lowEnergyMode
          ? tr('Düşük Enerji Modu: Açık', 'Low-Energy Mode: On')
          : tr('Düşük Enerji Modu', 'Low-Energy Mode')}
      </button>
    </div>
  {:else}
    <div class="mt-3 grid grid-cols-2 gap-2">
      <div class="flex items-center gap-2.5 rounded-xl bg-muted/60 px-3 py-2.5">
        <CheckCircle2 class="size-4 shrink-0 text-moss" aria-hidden="true" />
        <div>
          <p class="text-[11px] text-muted-foreground">{tr('Tamamlanan', 'Completed')}</p>
          <p class="text-sm font-bold tabular-nums">
            {completedCount} {tr('görev', completedCount === 1 ? 'task' : 'tasks')}
          </p>
        </div>
      </div>
      <div class="flex items-center gap-2.5 rounded-xl bg-muted/60 px-3 py-2.5">
        <Clock class="size-4 shrink-0 text-primary" aria-hidden="true" />
        <div>
          <p class="text-[11px] text-muted-foreground">{tr('Odak Süresi', 'Focus Time')}</p>
          <p class="text-sm font-bold tabular-nums">
            {focusMinutes} {tr('dk', 'min')}
          </p>
        </div>
      </div>
    </div>

    <div class="mt-3 flex justify-end">
      <Button type="button" variant="outline" size="sm" class="h-9" onclick={onDismiss}>
        {tr('Günü Kapat', 'Wrap Up Day')}
      </Button>
    </div>
  {/if}
</section>
