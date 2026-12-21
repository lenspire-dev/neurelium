<script lang="ts">
  import { timer } from '#lib/state/timer.svelte.js';
  import { SHEET_CLASS } from '#lib/state/ui.svelte.js';
  import { t } from '#lib/i18n/index.svelte.js';
  import Modal from '#lib/components/ui/modal.svelte';
  import { Button } from '#lib/components/ui/button/index.js';
  import { Input } from '#lib/components/ui/input/index.js';
  import { formatTimerClock } from '#lib/domain/algorithms/focus-timer.js';
  import { Check, Minimize2, Pause, Play, Plus, Timer, X } from '@lucide/svelte';

  const PRESETS = [25, 50] as const;

  let customMinutes = $state('25');
  let lastSyncedPlanned = $state<number | null>(null);
  let finishing = $state(false);

  $effect(() => {
    if (timer.open && timer.status === 'idle' && timer.plannedMinutes !== lastSyncedPlanned) {
      lastSyncedPlanned = timer.plannedMinutes;
      customMinutes = String(timer.plannedMinutes);
    }
    if (!timer.open) {
      lastSyncedPlanned = null;
    }
  });

  let dialogOpen = $derived(timer.open && !timer.minimized);
  let displayTitle = $derived(
    timer.taskTitle && timer.taskTitle.trim() !== '' ? timer.taskTitle : t('timer.quickTask')
  );
  let totalSeconds = $derived(Math.max(1, timer.plannedMinutes * 60));
  let progress = $derived.by(() => {
    if (timer.status === 'idle') return 0;
    if (timer.status === 'finished') return 1;
    const ratio = 1 - timer.remainingSeconds / totalSeconds;
    return Math.min(1, Math.max(0, ratio));
  });
  let elapsedMinutes = $derived(Math.floor(timer.elapsedSeconds / 60));

  const RADIUS = 88;
  const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
  let dashOffset = $derived(CIRCUMFERENCE * (1 - progress));

  function parsedMinutes(): number {
    const num = Math.round(Number(customMinutes));
    if (!Number.isFinite(num) || num < 1) return Math.max(1, timer.plannedMinutes);
    return Math.min(1440, num);
  }

  function selectPreset(minutes: number) {
    customMinutes = String(minutes);
    lastSyncedPlanned = minutes;
    if (timer.status === 'idle') {
      timer.start(minutes);
    }
  }

  function handleStart() {
    timer.start(parsedMinutes());
  }

  async function handleFinish() {
    if (finishing) return;
    finishing = true;
    try {
      await timer.finishAndComplete();
    } finally {
      finishing = false;
    }
  }

  function handleOpenChange(open: boolean) {
    if (!open && timer.open && !timer.minimized) {
      if (timer.status === 'running' || timer.status === 'paused') {
        timer.minimize();
      } else {
        timer.cancel();
      }
    }
  }
</script>

<Modal
  open={dialogOpen}
  title={t('timer.title')}
  description={displayTitle}
  class={SHEET_CLASS}
  onOpenChange={handleOpenChange}
>
  <div class="space-y-5">
    {#if timer.status === 'idle'}
      <div class="space-y-3">
        <p class="text-xs font-medium text-muted-foreground">{t('timer.presets')}</p>
        <div class="grid grid-cols-2 gap-2">
          {#each PRESETS as preset (preset)}
            <Button
              type="button"
              variant={parsedMinutes() === preset ? 'default' : 'outline'}
              class="h-12 text-base font-bold"
              onclick={() => selectPreset(preset)}
            >
              {t('timer.minutesShort', { n: preset })}
            </Button>
          {/each}
        </div>
        <div class="flex items-center gap-2 pt-1">
          <Input
            type="number"
            min={1}
            max={1440}
            step={1}
            inputmode="numeric"
            aria-label={t('timer.customMinutes')}
            placeholder={t('timer.customMinutes')}
            bind:value={customMinutes}
            class="h-11"
          />
          <Button type="button" class="h-11 shrink-0 px-5" onclick={handleStart}>
            <Play class="size-4" />
            {t('timer.start')}
          </Button>
        </div>
      </div>
    {:else}
      <div class="flex flex-col items-center gap-3 py-2">
        <div class="relative grid size-52 place-items-center">
          <svg class="size-full -rotate-90" viewBox="0 0 200 200" aria-hidden="true">
            <circle
              cx="100"
              cy="100"
              r={RADIUS}
              fill="none"
              stroke="var(--muted)"
              stroke-width="10"
            />
            <circle
              cx="100"
              cy="100"
              r={RADIUS}
              fill="none"
              stroke={timer.status === 'finished' ? 'var(--moss)' : 'var(--primary)'}
              stroke-width="10"
              stroke-linecap="round"
              stroke-dasharray={CIRCUMFERENCE}
              stroke-dashoffset={dashOffset}
              class="transition-[stroke-dashoffset] duration-500 ease-linear"
            />
          </svg>
          <div class="absolute inset-0 flex flex-col items-center justify-center text-center">
            <span class="rounded-full bg-muted px-2.5 py-0.5 text-[11px] font-semibold text-muted-foreground">
              {timer.status === 'running'
                ? t('timer.running')
                : timer.status === 'paused'
                  ? t('timer.paused')
                  : t('timer.finished')}
            </span>
            <p class="mt-1 font-heading text-4xl font-bold tracking-tight tabular-nums">
              {formatTimerClock(timer.remainingSeconds)}
            </p>
            <p class="mt-0.5 text-xs text-muted-foreground tabular-nums">
              {elapsedMinutes > 0
                ? t('timer.elapsed', { n: elapsedMinutes })
                : t('timer.planned', { n: timer.plannedMinutes })}
            </p>
          </div>
        </div>

        {#if !timer.taskId}
          <p class="text-center text-xs text-muted-foreground">{t('timer.noTaskHint')}</p>
        {/if}

        <div class="flex w-full flex-wrap justify-center gap-2 pt-1">
          {#if timer.status === 'running'}
            <Button type="button" variant="outline" class="h-11 flex-1 min-w-28" onclick={() => timer.pause()}>
              <Pause class="size-4" />
              {t('timer.pause')}
            </Button>
          {:else if timer.status === 'paused'}
            <Button type="button" variant="outline" class="h-11 flex-1 min-w-28" onclick={() => timer.resume()}>
              <Play class="size-4" />
              {t('timer.resume')}
            </Button>
          {/if}

          <Button type="button" variant="outline" class="h-11" onclick={() => timer.addMinutes(5)}>
            <Plus class="size-4" />
            {t('timer.addFive')}
          </Button>
        </div>

        <div class="grid w-full grid-cols-2 gap-2">
          <Button
            type="button"
            class="h-11 bg-moss text-moss-foreground hover:bg-moss/90"
            disabled={finishing}
            onclick={handleFinish}
          >
            <Check class="size-4" />
            {t('timer.finish')}
          </Button>
          <Button type="button" variant="ghost" class="h-11 text-destructive hover:bg-destructive/10 hover:text-destructive" onclick={() => timer.cancel()}>
            <X class="size-4" />
            {t('timer.cancel')}
          </Button>
        </div>

        {#if timer.status === 'running' || timer.status === 'paused'}
          <Button type="button" variant="ghost" size="sm" class="h-9 text-xs text-muted-foreground" onclick={() => timer.minimize()}>
            <Minimize2 class="size-3.5" />
            {t('timer.minimize')}
          </Button>
        {/if}
      </div>
    {/if}

    {#if timer.status === 'idle'}
      <div class="flex justify-end">
        <Button type="button" variant="ghost" class="h-10" onclick={() => timer.cancel()}>
          {t('timer.cancel')}
        </Button>
      </div>
    {/if}
  </div>
</Modal>

{#if timer.open && timer.minimized}
  <div
    class="fixed inset-x-3 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-sm items-center gap-2 surface px-3 py-2 shadow-lg md:bottom-6 md:left-auto md:right-6 md:mx-0 md:w-80"
    role="region"
    aria-label={t('timer.title')}
  >
    <button
      type="button"
      class="flex min-w-0 flex-1 items-center gap-2.5 text-left"
      aria-label={t('timer.restore')}
      onclick={() => timer.restore()}
    >
      <span
        class="grid size-9 shrink-0 place-items-center rounded-full {timer.status === 'finished'
          ? 'bg-moss text-moss-foreground'
          : 'bg-primary text-primary-foreground'}"
      >
        <Timer class="size-4 {timer.status === 'running' ? 'animate-pulse' : ''}" aria-hidden="true" />
      </span>
      <span class="min-w-0 flex-1">
        <span class="block truncate text-xs font-medium text-muted-foreground">{displayTitle}</span>
        <span class="block font-heading text-base font-bold leading-tight tabular-nums">
          {formatTimerClock(timer.remainingSeconds)}
        </span>
      </span>
    </button>

    {#if timer.status === 'running'}
      <Button
        type="button"
        variant="ghost"
        size="icon"
        class="size-9 shrink-0"
        aria-label={t('timer.pause')}
        onclick={() => timer.pause()}
      >
        <Pause class="size-4" />
      </Button>
    {:else if timer.status === 'paused'}
      <Button
        type="button"
        variant="ghost"
        size="icon"
        class="size-9 shrink-0"
        aria-label={t('timer.resume')}
        onclick={() => timer.resume()}
      >
        <Play class="size-4" />
      </Button>
    {/if}

    <Button
      type="button"
      variant="ghost"
      size="icon"
      class="size-9 shrink-0 text-muted-foreground hover:text-destructive"
      aria-label={t('timer.cancel')}
      onclick={() => timer.cancel()}
    >
      <X class="size-4" />
    </Button>
  </div>
{/if}
