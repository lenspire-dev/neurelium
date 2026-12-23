<script lang="ts">
  import { t } from '#lib/i18n/index.svelte.js';
  import { v3Prefs } from '#lib/state/v3-preferences.svelte.js';
  import WeightBadge from '#lib/components/weight-badge.svelte';
  import { DEFAULT_WEIGHT_GRADE } from '#lib/domain/models/weight.js';
  import type { Task } from '#lib/domain/models/hierarchy.js';
  import { Brain, CalendarPlus, Check, Pencil, Repeat, Timer, Trash2 } from '@lucide/svelte';

  let {
    task,
    inCurrentWeek,
    selected,
    canEdit,
    busy,
    onToggleSelect,
    onToggleDone,
    onAddToWeek,
    onStartFocus,
    onEdit,
    onDelete
  }: {
    task: Task;
    inCurrentWeek: boolean;
    selected: boolean;
    canEdit: boolean;
    busy: boolean;
    onToggleSelect: (taskId: string) => void;
    onToggleDone: (task: Task) => void;
    onAddToWeek: (task: Task) => void;
    onStartFocus: (task: Task) => void;
    onEdit: (task: Task) => void;
    onDelete: (task: Task) => void;
  } = $props();

  let done = $derived(task.status === 'done');
  let showWeightBadge = $derived(!v3Prefs.simpleMode || task.taskWeight !== DEFAULT_WEIGHT_GRADE);
  let subtasks = $derived(task.subtasks ?? []);
  let doneSteps = $derived(subtasks.filter((step) => step.done).length);
  let hasEstimatedMinutes = $derived(
    task.estimatedMinutes !== undefined &&
      task.estimatedMinutes !== null &&
      task.estimatedMinutes > 0
  );
  let hasRecurrence = $derived(
    task.recurrenceRule !== undefined &&
      task.recurrenceRule !== null &&
      task.recurrenceRule.trim() !== ''
  );
  let hasSrEnabled = $derived(task.srEnabled === true);
  let hasPills = $derived(
    showWeightBadge || hasEstimatedMinutes || subtasks.length > 0 || hasRecurrence || hasSrEnabled
  );
  let contextBookmark = $derived(task.contextBookmark?.trim() ?? '');
</script>

<div
  class="group flex items-center gap-1.5 rounded-xl px-1.5 py-2 transition-colors {selected
    ? 'bg-primary/5 ring-1 ring-inset ring-primary/30'
    : 'hover:bg-muted/40'}"
>
  {#if canEdit}
    <label
      class="grid min-h-9 min-w-9 shrink-0 cursor-pointer place-items-center rounded-lg hover:bg-muted/60"
      title={selected ? 'Seçimi kaldır' : 'Görevi seç'}
    >
      <input
        type="checkbox"
        class="size-4 cursor-pointer rounded border-border accent-primary disabled:cursor-not-allowed disabled:opacity-40"
        checked={selected}
        disabled={busy}
        aria-label={selected ? `${task.title} seçimini kaldır` : `${task.title} görevini seç`}
        onchange={() => onToggleSelect(task.id)}
      />
    </label>
  {/if}

  <button
    type="button"
    class="grid min-h-9 min-w-9 shrink-0 place-items-center rounded-full transition-transform active:scale-90 disabled:opacity-40"
    aria-label={done
      ? t('row.markNotDone', { name: task.title })
      : t('row.markDone', { name: task.title })}
    aria-pressed={done}
    disabled={busy || !canEdit}
    onclick={() => onToggleDone(task)}
  >
    <span
      class="grid size-6 place-items-center rounded-full transition-colors {done
        ? 'bg-primary text-primary-foreground'
        : 'border-2 border-muted-foreground/40 hover:border-primary'}"
      aria-hidden="true"
    >
      {#if done}
        <Check class="size-3.5" strokeWidth={3} />
      {/if}
    </span>
  </button>

  <div class="min-w-0 flex-1 py-0.5">
    <p
      class="line-clamp-2 break-words text-sm font-semibold leading-snug {done
        ? 'text-muted-foreground line-through decoration-2'
        : 'text-foreground'}"
    >
      {#if task.icon !== null}<span class="mr-1" aria-hidden="true">{task.icon}</span>{/if}{task.title}
    </p>

    {#if hasPills}
      <div class="mt-1 flex min-w-0 flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
        {#if showWeightBadge}
          <WeightBadge value={task.taskWeight} />
        {/if}
        {#if hasEstimatedMinutes}
          <span
            class="inline-flex shrink-0 items-center rounded-full bg-muted px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-muted-foreground"
          >
            ~{task.estimatedMinutes} dk
          </span>
        {/if}
        {#if subtasks.length > 0}
          <span
            class="inline-flex shrink-0 items-center rounded-full bg-muted px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-muted-foreground"
          >
            ✓ {doneSteps}/{subtasks.length}
          </span>
        {/if}
        {#if hasRecurrence}
          <span
            class="inline-flex shrink-0 items-center rounded-full bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground"
            title="Tekrarlayan görev"
            aria-label="Tekrarlayan görev"
          >
            <Repeat class="size-3" aria-hidden="true" />
          </span>
        {/if}
        {#if hasSrEnabled}
          <span
            class="inline-flex shrink-0 items-center rounded-full bg-primary/10 px-1.5 py-0.5 text-[11px] font-medium text-primary"
            title="Aralıklı tekrar"
            aria-label="Aralıklı tekrar"
          >
            <Brain class="size-3" aria-hidden="true" />
          </span>
        {/if}
      </div>
    {/if}

    {#if contextBookmark !== ''}
      <p class="mt-1 truncate text-xs italic text-muted-foreground">
        📌 {contextBookmark}
      </p>
    {/if}
  </div>

  <div class="flex shrink-0 items-center gap-0.5">
    {#if !done}
      <button
        type="button"
        class="grid min-h-9 min-w-9 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-primary disabled:opacity-40"
        aria-label={t('timer.openFor', { name: task.title })}
        title="Odaklan"
        disabled={busy}
        onclick={() => onStartFocus(task)}
      >
        <Timer class="size-4" aria-hidden="true" />
      </button>
    {/if}

    {#if canEdit && !done}
      {#if inCurrentWeek}
        <span
          class="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-full bg-primary/10 px-2.5 text-[11px] font-bold text-primary"
          title={t('h.inWeek')}
          aria-label={t('h.inWeek')}
        >
          <Check class="size-3.5" aria-hidden="true" />
          <span class="hidden sm:inline">{t('h.inWeek')}</span>
        </span>
      {:else}
        <button
          type="button"
          class="grid min-h-9 min-w-9 shrink-0 place-items-center rounded-full text-primary transition-colors hover:bg-primary/10 disabled:opacity-40"
          aria-label={t('ms.addNamedToWeek', { name: task.title })}
          title="Haftaya Ekle"
          disabled={busy}
          onclick={() => onAddToWeek(task)}
        >
          <CalendarPlus class="size-4" aria-hidden="true" />
        </button>
      {/if}
    {/if}

    {#if canEdit}
      <button
        type="button"
        class="grid min-h-9 min-w-9 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-40"
        aria-label={t('h.editTaskNamed', { name: task.title })}
        title={t('common.edit')}
        disabled={busy}
        onclick={() => onEdit(task)}
      >
        <Pencil class="size-4" aria-hidden="true" />
      </button>

      <button
        type="button"
        class="grid min-h-9 min-w-9 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive disabled:opacity-40"
        aria-label={`${task.title} — ${t('common.delete')}`}
        title={t('common.delete')}
        disabled={busy}
        onclick={() => onDelete(task)}
      >
        <Trash2 class="size-4" aria-hidden="true" />
      </button>
    {/if}
  </div>
</div>
