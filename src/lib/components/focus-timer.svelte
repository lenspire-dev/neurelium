<script lang="ts">
  import { timer } from '#lib/state/timer.svelte.js';
  import { i18n, t } from '#lib/i18n/index.svelte.js';
  import { Button } from '#lib/components/ui/button/index.js';
  import { Input } from '#lib/components/ui/input/index.js';
  import { formatTimerClock } from '#lib/domain/algorithms/focus-timer.js';
  import {
    Bookmark,
    Check,
    ExternalLink,
    ListChecks,
    Minimize2,
    Pause,
    Play,
    Plus,
    Timer,
    X
  } from '@lucide/svelte';

  export interface FocusSubtaskItem {
    readonly id: string;
    readonly title: string;
    readonly done: boolean;
  }

  export interface FocusStudyLink {
    readonly id?: string;
    readonly label: string;
    readonly url: string;
  }

  export type FocusDifficulty = 'easy' | 'medium' | 'hard';

  let {
    subtasks = [],
    studyLinks = [],
    contextBookmark = null,
    onToggleSubtask,
    onSaveBookmark,
    onCompleteWithDifficulty
  }: {
    subtasks?: readonly FocusSubtaskItem[];
    studyLinks?: readonly FocusStudyLink[];
    contextBookmark?: string | null;
    onToggleSubtask?: (subtaskId: string) => void | Promise<void>;
    onSaveBookmark?: (bookmark: string) => void | Promise<void>;
    onCompleteWithDifficulty?: (difficulty: FocusDifficulty, bookmark?: string) => void | Promise<void>;
  } = $props();

  const tr = (trText: string, enText: string) => (i18n.locale === 'en' ? enText : trText);

  type PresetMode = '25/5' | '50/10' | 'custom';

  const PRESET_PILLS: readonly {
    readonly id: PresetMode;
    readonly labelTr: string;
    readonly labelEn: string;
    readonly focusMinutes: number | null;
    readonly breakMinutes: number | null;
  }[] = [
    { id: '25/5', labelTr: '25/5', labelEn: '25/5', focusMinutes: 25, breakMinutes: 5 },
    { id: '50/10', labelTr: '50/10', labelEn: '50/10', focusMinutes: 50, breakMinutes: 10 },
    { id: 'custom', labelTr: 'Serbest', labelEn: 'Custom', focusMinutes: null, breakMinutes: null }
  ];

  const DIFFICULTY_OPTIONS: readonly {
    readonly id: FocusDifficulty;
    readonly emoji: string;
    readonly labelTr: string;
    readonly labelEn: string;
  }[] = [
    { id: 'easy', emoji: '😌', labelTr: 'Kolay', labelEn: 'Easy' },
    { id: 'medium', emoji: '🙂', labelTr: 'Orta', labelEn: 'Medium' },
    { id: 'hard', emoji: '😤', labelTr: 'Zorlandım', labelEn: 'Hard' }
  ];

  let presetMode = $state<PresetMode>('25/5');
  let customMinutes = $state('25');
  let lastSyncedPlanned = $state<number | null>(null);
  let finishing = $state(false);
  let showCompletionStep = $state(false);
  let showExitBookmark = $state(false);
  let bookmarkDraft = $state('');
  let bookmarkSaved = $state(false);
  let selectedDifficulty = $state<FocusDifficulty>('medium');
  let localToggledSubtasks = $state<Record<string, boolean>>({});

  $effect(() => {
    if (timer.open && timer.status === 'idle' && timer.plannedMinutes !== lastSyncedPlanned) {
      lastSyncedPlanned = timer.plannedMinutes;
      customMinutes = String(timer.plannedMinutes);
      if (timer.plannedMinutes === 25) presetMode = '25/5';
      else if (timer.plannedMinutes === 50) presetMode = '50/10';
      else presetMode = 'custom';
    }
    if (!timer.open) {
      lastSyncedPlanned = null;
      showCompletionStep = false;
      showExitBookmark = false;
    }
  });

  $effect(() => {
    bookmarkDraft = contextBookmark ?? '';
    bookmarkSaved = false;
  });

  $effect(() => {
    if (timer.status === 'finished') {
      showCompletionStep = true;
    }
  });

  let overlayOpen = $derived(timer.open && !timer.minimized);
  let showMinimizedPill = $derived(timer.minimized && (timer.open || timer.status !== 'idle'));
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

  let safeStudyLinks = $derived(
    studyLinks.filter((link) => {
      try {
        const parsed = new URL(link.url);
        return parsed.protocol === 'http:' || parsed.protocol === 'https:';
      } catch {
        return false;
      }
    })
  );

  const RADIUS = 92;
  const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
  let dashOffset = $derived(CIRCUMFERENCE * (1 - progress));

  function parsedMinutes(): number {
    const num = Math.round(Number(customMinutes));
    if (!Number.isFinite(num) || num < 1) return Math.max(1, timer.plannedMinutes);
    return Math.min(1440, num);
  }

  function selectPreset(mode: PresetMode) {
    presetMode = mode;
    if (mode === '25/5') {
      customMinutes = '25';
      lastSyncedPlanned = 25;
      if (timer.status === 'idle') timer.start(25);
    } else if (mode === '50/10') {
      customMinutes = '50';
      lastSyncedPlanned = 50;
      if (timer.status === 'idle') timer.start(50);
    }
  }

  function handleStart() {
    timer.start(parsedMinutes());
  }

  function isSubtaskDone(step: FocusSubtaskItem): boolean {
    const local = localToggledSubtasks[step.id];
    return local !== undefined ? local : step.done;
  }

  async function toggleSubtask(step: FocusSubtaskItem) {
    if (onToggleSubtask) {
      await onToggleSubtask(step.id);
    } else {
      localToggledSubtasks = { ...localToggledSubtasks, [step.id]: !isSubtaskDone(step) };
    }
  }

  async function persistBookmark() {
    const trimmed = bookmarkDraft.trim();
    if (!onSaveBookmark) return;
    await onSaveBookmark(trimmed);
    bookmarkSaved = true;
  }

  function handlePause() {
    timer.pause();
    showExitBookmark = true;
  }

  async function handleMinimize() {
    if (bookmarkDraft.trim() !== (contextBookmark ?? '').trim()) {
      await persistBookmark();
    }
    timer.minimize();
  }

  async function handleCancel() {
    if (bookmarkDraft.trim() !== (contextBookmark ?? '').trim()) {
      await persistBookmark();
    }
    showCompletionStep = false;
    showExitBookmark = false;
    timer.cancel();
  }

  function requestFinish() {
    if (timer.status === 'running') {
      timer.pause();
    }
    showCompletionStep = true;
  }

  async function confirmFinish() {
    if (finishing) return;
    finishing = true;
    try {
      const trimmedBookmark = bookmarkDraft.trim();
      if (trimmedBookmark !== (contextBookmark ?? '').trim() && onSaveBookmark) {
        await onSaveBookmark(trimmedBookmark);
      }
      if (onCompleteWithDifficulty) {
        await onCompleteWithDifficulty(
          selectedDifficulty,
          trimmedBookmark.length > 0 ? trimmedBookmark : undefined
        );
      }
      await timer.finishAndComplete();
      showCompletionStep = false;
      showExitBookmark = false;
    } finally {
      finishing = false;
    }
  }

  function handleWindowKeydown(event: KeyboardEvent) {
    if (!overlayOpen) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      if (timer.status === 'running' || timer.status === 'paused') {
        void handleMinimize();
      } else {
        void handleCancel();
      }
    }
  }
</script>

<svelte:window onkeydown={handleWindowKeydown} />

{#if overlayOpen}
  <div
    class="fixed inset-0 z-50 flex flex-col overflow-y-auto bg-background/98 backdrop-blur-md"
    style="padding-top: max(1rem, env(safe-area-inset-top)); padding-bottom: max(1.25rem, env(safe-area-inset-bottom));"
    role="dialog"
    aria-modal="true"
    aria-label={t('timer.title')}
  >
    <header class="mx-auto flex w-full max-w-2xl items-center justify-between gap-3 px-4 py-2">
      <div class="min-w-0">
        <p class="text-[11px] font-semibold uppercase tracking-wider text-primary">
          {tr('Odak Modu', 'Focus Mode')}
        </p>
        <h2 class="truncate font-heading text-lg font-bold tracking-tight sm:text-xl">
          {displayTitle}
        </h2>
      </div>

      <div class="flex shrink-0 items-center gap-1.5">
        {#if timer.status === 'running' || timer.status === 'paused'}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            class="size-10 rounded-full"
            aria-label={t('timer.minimize')}
            onclick={handleMinimize}
          >
            <Minimize2 class="size-4" />
          </Button>
        {/if}
        <Button
          type="button"
          variant="ghost"
          size="icon"
          class="size-10 rounded-full text-muted-foreground hover:text-foreground"
          aria-label={t('timer.cancel')}
          onclick={handleCancel}
        >
          <X class="size-4" />
        </Button>
      </div>
    </header>

    <div class="mx-auto flex w-full max-w-2xl flex-1 flex-col items-center justify-center gap-6 px-4 py-4">
      {#if timer.status === 'idle'}
        <div class="w-full max-w-md space-y-5">
          <div class="space-y-2 text-center">
            <p class="text-xs font-medium text-muted-foreground">{t('timer.presets')}</p>
            <div class="grid grid-cols-3 gap-2">
              {#each PRESET_PILLS as pill (pill.id)}
                <Button
                  type="button"
                  variant={presetMode === pill.id ? 'default' : 'outline'}
                  class="h-12 text-sm font-bold"
                  onclick={() => selectPreset(pill.id)}
                >
                  {tr(pill.labelTr, pill.labelEn)}
                </Button>
              {/each}
            </div>
            {#if presetMode === '25/5'}
              <p class="text-xs text-muted-foreground">
                {tr('25 dk derin odak · 5 dk kısa mola', '25 min deep focus · 5 min break')}
              </p>
            {:else if presetMode === '50/10'}
              <p class="text-xs text-muted-foreground">
                {tr('50 dk uzun blok · 10 dk mola', '50 min deep block · 10 min break')}
              </p>
            {/if}
          </div>

          <div class="flex items-center gap-2">
            <Input
              type="number"
              min={1}
              max={1440}
              step={1}
              inputmode="numeric"
              aria-label={t('timer.customMinutes')}
              placeholder={t('timer.customMinutes')}
              bind:value={customMinutes}
              oninput={() => (presetMode = 'custom')}
              class="h-12 text-center text-base font-semibold tabular-nums"
            />
            <Button type="button" class="h-12 shrink-0 px-6" onclick={handleStart}>
              <Play class="size-4" />
              {t('timer.start')}
            </Button>
          </div>
        </div>
      {:else}
        <div class="relative grid size-60 place-items-center sm:size-64">
          <svg class="size-full -rotate-90" viewBox="0 0 200 200" aria-hidden="true">
            <circle
              cx="100"
              cy="100"
              r={RADIUS}
              fill="none"
              stroke="var(--muted)"
              stroke-width="9"
            />
            <circle
              cx="100"
              cy="100"
              r={RADIUS}
              fill="none"
              stroke={timer.status === 'finished' ? 'var(--moss)' : 'var(--primary)'}
              stroke-width="9"
              stroke-linecap="round"
              stroke-dasharray={CIRCUMFERENCE}
              stroke-dashoffset={dashOffset}
              class="transition-[stroke-dashoffset] duration-500 ease-linear"
            />
          </svg>
          <div class="absolute inset-0 flex flex-col items-center justify-center text-center">
            <span class="rounded-full bg-muted px-3 py-0.5 text-[11px] font-semibold text-muted-foreground">
              {timer.status === 'running'
                ? t('timer.running')
                : timer.status === 'paused'
                  ? t('timer.paused')
                  : t('timer.finished')}
            </span>
            <p class="mt-1.5 font-heading text-5xl font-bold tracking-tight tabular-nums">
              {formatTimerClock(timer.remainingSeconds)}
            </p>
            <p class="mt-1 text-xs text-muted-foreground tabular-nums">
              {elapsedMinutes > 0
                ? t('timer.elapsed', { n: elapsedMinutes })
                : t('timer.planned', { n: timer.plannedMinutes })}
            </p>
          </div>
        </div>

        {#if !timer.taskId}
          <p class="text-center text-xs text-muted-foreground">{t('timer.noTaskHint')}</p>
        {/if}

        {#if showCompletionStep}
          <div class="surface w-full max-w-md space-y-4 p-4">
            <div class="text-center">
              <p class="text-sm font-semibold">
                {tr('Bu çalışma sana nasıl geldi?', 'How did this session feel?')}
              </p>
              <p class="text-xs text-muted-foreground">
                {tr('Zorluk seçimin tekrar zamanlamasını şekillendirir.', 'Your rating guides future spaced review.')}
              </p>
            </div>
            <div class="grid grid-cols-3 gap-2">
              {#each DIFFICULTY_OPTIONS as opt (opt.id)}
                <button
                  type="button"
                  class="flex h-12 items-center justify-center gap-1.5 rounded-xl border text-sm font-semibold transition-colors {selectedDifficulty === opt.id
                    ? 'border-primary bg-primary/12 text-primary ring-1 ring-primary'
                    : 'border-border bg-card hover:bg-muted/60'}"
                  onclick={() => (selectedDifficulty = opt.id)}
                >
                  <span aria-hidden="true">{opt.emoji}</span>
                  <span>{tr(opt.labelTr, opt.labelEn)}</span>
                </button>
              {/each}
            </div>
            <div class="grid grid-cols-2 gap-2 pt-1">
              <Button
                type="button"
                class="h-11 bg-moss text-moss-foreground hover:bg-moss/90"
                disabled={finishing}
                onclick={confirmFinish}
              >
                <Check class="size-4" />
                {finishing ? tr('Kaydediliyor…', 'Saving…') : t('timer.finish')}
              </Button>
              <Button
                type="button"
                variant="outline"
                class="h-11"
                disabled={finishing}
                onclick={() => {
                  showCompletionStep = false;
                  if (timer.status === 'paused') timer.resume();
                }}
              >
                {tr('Devam Et', 'Keep Going')}
              </Button>
            </div>
          </div>
        {:else}
          <div class="flex w-full max-w-md flex-wrap justify-center gap-2">
            {#if timer.status === 'running'}
              <Button type="button" variant="outline" class="h-12 flex-1 min-w-32" onclick={handlePause}>
                <Pause class="size-4" />
                {t('timer.pause')}
              </Button>
            {:else if timer.status === 'paused'}
              <Button type="button" class="h-12 flex-1 min-w-32" onclick={() => timer.resume()}>
                <Play class="size-4" />
                {t('timer.resume')}
              </Button>
            {/if}

            <Button type="button" variant="outline" class="h-12" onclick={() => timer.addMinutes(5)}>
              <Plus class="size-4" />
              {t('timer.addFive')}
            </Button>

            <Button
              type="button"
              class="h-12 bg-moss text-moss-foreground hover:bg-moss/90"
              disabled={finishing}
              onclick={requestFinish}
            >
              <Check class="size-4" />
              {t('timer.finish')}
            </Button>
          </div>
        {/if}
      {/if}

      {#if subtasks.length > 0}
        <div class="surface w-full max-w-md p-3.5">
          <p class="mb-2 flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
            <ListChecks class="size-3.5" />
            {tr('Mini Adımlar', 'Mini Steps')}
          </p>
          <ul class="space-y-1.5">
            {#each subtasks as step (step.id)}
              {@const checked = isSubtaskDone(step)}
              <li>
                <button
                  type="button"
                  class="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-sm transition-colors hover:bg-muted/60"
                  onclick={() => toggleSubtask(step)}
                >
                  <span
                    class="grid size-5 shrink-0 place-items-center rounded-md border {checked
                      ? 'border-moss bg-moss text-moss-foreground'
                      : 'border-muted-foreground/40'}"
                  >
                    {#if checked}
                      <Check class="size-3.5" />
                    {/if}
                  </span>
                  <span class="min-w-0 flex-1 {checked ? 'text-muted-foreground line-through' : ''}">
                    {step.title}
                  </span>
                </button>
              </li>
            {/each}
          </ul>
        </div>
      {/if}

      {#if safeStudyLinks.length > 0}
        <div class="flex w-full max-w-md flex-wrap gap-2">
          {#each safeStudyLinks as link, i (link.id ?? `${link.url}-${i}`)}
            <a
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
              class="inline-flex items-center gap-1.5 rounded-full border bg-card px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:border-primary/50 hover:text-primary"
            >
              <ExternalLink class="size-3.5 shrink-0" />
              <span class="max-w-48 truncate">{link.label || link.url}</span>
            </a>
          {/each}
        </div>
      {/if}

      {#if timer.status === 'paused' || timer.status === 'finished' || showExitBookmark || (contextBookmark && contextBookmark.trim() !== '')}
        <div class="w-full max-w-md rounded-2xl border bg-card/80 p-3.5 space-y-2">
          <label
            for="focus-bookmark-input"
            class="flex items-center justify-between gap-2 text-xs font-semibold text-muted-foreground"
          >
            <span class="flex items-center gap-1.5">
              <Bookmark class="size-3.5 text-primary" />
              {tr('Nerede kaldım?', 'Where did I leave off?')}
            </span>
            {#if bookmarkSaved}
              <span class="text-[11px] font-medium text-moss">{tr('Kaydedildi', 'Saved')}</span>
            {/if}
          </label>
          <div class="flex gap-2">
            <Input
              id="focus-bookmark-input"
              type="text"
              maxlength={512}
              placeholder={tr('Örn. Sayfa 42, 3. soruda kaldım', 'e.g. Page 42, question 3')}
              bind:value={bookmarkDraft}
              oninput={() => (bookmarkSaved = false)}
              onblur={persistBookmark}
              class="h-10 text-sm"
            />
            {#if onSaveBookmark}
              <Button type="button" variant="outline" size="sm" class="h-10 shrink-0" onclick={persistBookmark}>
                {tr('Kaydet', 'Save')}
              </Button>
            {/if}
          </div>
        </div>
      {/if}
    </div>
  </div>
{/if}

{#if showMinimizedPill}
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
