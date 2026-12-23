<script lang="ts">
  import { t } from '#lib/i18n/index.svelte.js';
  import { app } from '#lib/state/app.svelte.js';
  import { v3Prefs } from '#lib/state/v3-preferences.svelte.js';
  import { Button } from '#lib/components/ui/button/index.js';
  import { Input } from '#lib/components/ui/input/index.js';
  import { Label } from '#lib/components/ui/label/index.js';
  import Modal from '#lib/components/ui/modal.svelte';
  import EmojiPicker from '#lib/components/emoji-picker.svelte';
  import WeightPicker from '#lib/components/weight-picker.svelte';
  import { formatDate, formatTimestamp } from '#lib/presentation/format.js';
  import { TASK_STATUS_META } from '#lib/presentation/task-status.js';
  import {
    DEFAULT_WEIGHT_GRADE,
    normalizeWeightGrade,
    type WeightGrade
  } from '#lib/domain/models/weight.js';
  import type { TaskStatus } from '#lib/domain/models/task-status.js';
  import type { StudyResource, Task, TaskStep } from '#lib/domain/models/hierarchy.js';
  import { asTopicId } from '#lib/domain/models/identifiers.js';
  import { Plus, Trash2, X } from '@lucide/svelte';

  interface Props {
    open: boolean;
    editing: Task | null;
    topicId: string;
    onClose: () => void;
    onDelete?: (task: Task) => Promise<boolean>;
  }

  let { open, editing, topicId, onClose, onDelete }: Props = $props();

  const MAX_TASK_SUBTASKS = 30;
  const MAX_TASK_STUDY_LINKS = 10;

  let title = $state('');
  let icon = $state<string | null>(null);
  let weight = $state<WeightGrade>(DEFAULT_WEIGHT_GRADE);
  let status = $state<TaskStatus>('todo');
  let doneDate = $state('');
  let estimatedMinutes = $state('');
  let recurrenceRule = $state('');
  let srEnabled = $state(false);
  let contextBookmark = $state('');
  let subtasks = $state<TaskStep[]>([]);
  let newSubtaskTitle = $state('');
  let studyLinks = $state<StudyResource[]>([]);
  let newLinkTitle = $state('');
  let newLinkUrl = $state('');
  let advancedOpen = $state(false);
  let detailsOpen = $state(false);
  let formError = $state<string | null>(null);

  $effect(() => {
    if (!open) return;
    if (editing !== null) {
      const normalizedWeight = normalizeWeightGrade(editing.taskWeight);
      title = editing.title;
      icon = editing.icon;
      weight = normalizedWeight;
      status = editing.status;
      doneDate = editing.doneDate ?? '';
      estimatedMinutes =
        editing.estimatedMinutes !== undefined && editing.estimatedMinutes !== null
          ? String(editing.estimatedMinutes)
          : '';
      recurrenceRule = editing.recurrenceRule ?? '';
      srEnabled = editing.srEnabled ?? false;
      contextBookmark = editing.contextBookmark ?? '';
      subtasks = (editing.subtasks ?? []).map((step, index) => ({
        id: step.id,
        title: step.title,
        done: step.done,
        order: index
      }));
      newSubtaskTitle = '';
      studyLinks = (editing.studyLinks ?? []).map((link) => ({
        id: link.id,
        title: link.title,
        url: link.url
      }));
      newLinkTitle = '';
      newLinkUrl = '';
      advancedOpen = normalizedWeight !== DEFAULT_WEIGHT_GRADE;
      detailsOpen =
        estimatedMinutes !== '' ||
        recurrenceRule !== '' ||
        srEnabled ||
        contextBookmark !== '' ||
        subtasks.length > 0 ||
        studyLinks.length > 0;
    } else {
      title = '';
      icon = null;
      weight = DEFAULT_WEIGHT_GRADE;
      status = 'todo';
      doneDate = '';
      estimatedMinutes = '';
      recurrenceRule = '';
      srEnabled = false;
      contextBookmark = '';
      subtasks = [];
      newSubtaskTitle = '';
      studyLinks = [];
      newLinkTitle = '';
      newLinkUrl = '';
      advancedOpen = false;
      detailsOpen = false;
    }
    formError = null;
  });

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen) {
      formError = null;
      onClose();
    }
  }

  function makeInlineId(prefix: string): string {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `${prefix}-${crypto.randomUUID()}`;
    }
    return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  }

  function addSubtask() {
    const trimmed = newSubtaskTitle.trim();
    if (trimmed === '' || subtasks.length >= MAX_TASK_SUBTASKS) return;
    subtasks = [
      ...subtasks,
      {
        id: makeInlineId('step'),
        title: trimmed,
        done: false,
        order: subtasks.length
      }
    ];
    newSubtaskTitle = '';
    formError = null;
  }

  function removeSubtask(id: string) {
    subtasks = subtasks
      .filter((step) => step.id !== id)
      .map((step, index) => ({ ...step, order: index }));
  }

  function addStudyLink() {
    const linkTitle = newLinkTitle.trim();
    const url = newLinkUrl.trim();
    if (linkTitle === '' || url === '' || studyLinks.length >= MAX_TASK_STUDY_LINKS) return;
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        formError = 'Link geçerli bir https:// adresi olmalıdır.';
        return;
      }
    } catch {
      formError = 'Link geçerli bir https:// adresi olmalıdır.';
      return;
    }
    studyLinks = [
      ...studyLinks,
      {
        id: makeInlineId('link'),
        title: linkTitle,
        url
      }
    ];
    newLinkTitle = '';
    newLinkUrl = '';
    formError = null;
  }

  function removeStudyLink(id: string) {
    studyLinks = studyLinks.filter((link) => link.id !== id);
  }

  async function saveTask(event: SubmitEvent) {
    event.preventDefault();
    formError = null;
    if (title.trim() === '') {
      formError = t('task.titleRequired');
      return;
    }
    const targetTopicId = editing !== null ? editing.topicId : topicId;
    if (targetTopicId === '') return;

    const rawMinutes = String(estimatedMinutes).trim();
    let parsedMinutes: number | null = null;
    if (rawMinutes !== '') {
      const parsed = Number(rawMinutes);
      if (!Number.isInteger(parsed) || parsed < 5 || parsed > 480) {
        formError = 'Tahmini süre 5 ile 480 dakika arasında bir tam sayı olmalıdır.';
        return;
      }
      parsedMinutes = parsed;
    }

    const normalizedRecurrence = recurrenceRule.trim() === '' ? null : recurrenceRule.trim();
    const normalizedBookmark = contextBookmark.trim() === '' ? null : contextBookmark.trim();
    const normalizedSubtasks: readonly TaskStep[] = subtasks.map((step, index) => ({
      id: step.id,
      title: step.title,
      done: step.done,
      order: index
    }));
    const normalizedStudyLinks: readonly StudyResource[] = studyLinks.map((link) => ({
      id: link.id,
      title: link.title,
      url: link.url
    }));
    const v3Options = {
      estimatedMinutes: parsedMinutes,
      recurrenceRule: normalizedRecurrence,
      srEnabled,
      subtasks: normalizedSubtasks,
      studyLinks: normalizedStudyLinks,
      contextBookmark: normalizedBookmark
    };

    const resolvedDoneDate = status === 'done' ? doneDate || null : null;
    if (editing !== null) {
      await app.updateTask(
        editing.id,
        title.trim(),
        weight,
        icon,
        status,
        resolvedDoneDate,
        v3Options
      );
    } else {
      await app.addTask(
        asTopicId(targetTopicId),
        title.trim(),
        weight,
        icon,
        status,
        resolvedDoneDate,
        v3Options
      );
    }
    if (app.error === null) {
      onClose();
    } else {
      formError = app.error;
      app.clearError();
    }
  }

  async function handleDelete() {
    if (editing === null || onDelete === undefined) return;
    const deleted = await onDelete(editing);
    if (deleted) onClose();
  }
</script>

<Modal
  {open}
  title={t(editing ? 'task.edit' : 'h.addTask')}
  description={t('task.hint')}
  onOpenChange={handleOpenChange}
>
  <form class="space-y-4" onsubmit={saveTask} novalidate>
    <div class="space-y-2">
      <Label for="task-title">{t('common.title')}</Label>
      <Input
        id="task-title"
        bind:value={title}
        placeholder={t('task.titlePlaceholder')}
        required
        autofocus
        oninput={() => (formError = null)}
      />
    </div>
    <EmojiPicker bind:value={icon} label={t('task.icon')} />

    {#if v3Prefs.simpleMode}
      <details class="rounded-xl border bg-muted/30 px-3 py-2" bind:open={advancedOpen}>
        <summary class="cursor-pointer select-none py-1 text-sm font-semibold text-foreground">
          Gelişmiş
        </summary>
        <div class="mt-3 border-t pt-3">
          <WeightPicker bind:value={weight} label={t('task.weight')} />
        </div>
      </details>
    {:else}
      <WeightPicker bind:value={weight} label={t('task.weight')} />
    {/if}

    <div class="grid gap-3 sm:grid-cols-2">
      <div class="space-y-2">
        <Label for="task-status">{t('common.status')}</Label>
        <select id="task-status" class="select-field" bind:value={status}>
          {#each TASK_STATUS_META as meta (meta.value)}
            <option value={meta.value}>{t(meta.labelKey)}</option>
          {/each}
        </select>
      </div>
      <div class="space-y-2">
        <Label for="task-done-date">{t('filter.doneDate')}</Label>
        <Input
          id="task-done-date"
          type="date"
          bind:value={doneDate}
          disabled={status !== 'done'}
        />
      </div>
    </div>

    <details class="rounded-xl border bg-muted/30 px-3 py-2" bind:open={detailsOpen}>
      <summary class="cursor-pointer select-none py-1 text-sm font-semibold text-foreground">
        Çalışma Detayları: Süre, Tekrar, Alt Adımlar, Linkler
      </summary>
      <div class="mt-3 space-y-4 border-t pt-3">
        <div class="grid gap-3 sm:grid-cols-2">
          <div class="space-y-1.5">
            <Label for="task-estimated-minutes">Tahmini Süre (dk)</Label>
            <Input
              id="task-estimated-minutes"
              type="number"
              min={5}
              max={480}
              step={5}
              placeholder="Örn. 30"
              bind:value={estimatedMinutes}
              oninput={() => (formError = null)}
            />
          </div>
          <div class="space-y-1.5">
            <Label for="task-recurrence-rule">Tekrar Kuralı</Label>
            <select id="task-recurrence-rule" class="select-field" bind:value={recurrenceRule}>
              <option value="">Yok</option>
              <option value="daily">Her Gün</option>
              <option value="weekdays:1,2,3,4,5">Hafta İçi</option>
              <option value="times_per_week:3">Haftada 3</option>
            </select>
          </div>
        </div>

        <label class="flex cursor-pointer items-center gap-2.5 text-sm">
          <input
            type="checkbox"
            class="size-4 rounded border accent-primary"
            bind:checked={srEnabled}
          />
          <span>Aralıklı Tekrar (1 · 3 · 7 · 21 gün)</span>
        </label>

        <div class="space-y-1.5">
          <Label for="task-context-bookmark">Nerede kaldım?</Label>
          <Input
            id="task-context-bookmark"
            bind:value={contextBookmark}
            placeholder="Örn. Sayfa 42, 3. soru yarım kaldı..."
            maxlength={240}
            oninput={() => (formError = null)}
          />
        </div>

        <div class="space-y-2">
          <div class="flex items-center justify-between gap-2">
            <Label for="task-new-subtask">Alt Adımlar</Label>
            <span class="text-xs text-muted-foreground tabular-nums">
              {subtasks.length}/{MAX_TASK_SUBTASKS}
            </span>
          </div>
          {#if subtasks.length > 0}
            <ul class="space-y-1.5">
              {#each subtasks as step (step.id)}
                <li
                  class="flex items-center justify-between gap-2 rounded-lg border bg-background px-2.5 py-1.5 text-sm"
                >
                  <span
                    class="min-w-0 flex-1 truncate {step.done
                      ? 'text-muted-foreground line-through'
                      : ''}"
                  >
                    {step.title}
                  </span>
                  <button
                    type="button"
                    class="grid size-7 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-destructive"
                    aria-label={`Alt adımı sil: ${step.title}`}
                    onclick={() => removeSubtask(step.id)}
                  >
                    <X class="size-3.5" />
                  </button>
                </li>
              {/each}
            </ul>
          {/if}
          <div class="flex items-center gap-1.5">
            <Input
              id="task-new-subtask"
              bind:value={newSubtaskTitle}
              placeholder="Alt adım ekle..."
              maxlength={200}
              disabled={subtasks.length >= MAX_TASK_SUBTASKS}
              onkeydown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  addSubtask();
                }
              }}
            />
            <Button
              type="button"
              variant="outline"
              size="icon"
              class="size-10 shrink-0"
              aria-label="Alt adım ekle"
              disabled={newSubtaskTitle.trim() === '' || subtasks.length >= MAX_TASK_SUBTASKS}
              onclick={addSubtask}
            >
              <Plus class="size-4" />
            </Button>
          </div>
        </div>

        <div class="space-y-2">
          <div class="flex items-center justify-between gap-2">
            <Label for="task-new-link-title">Çalışma Linkleri</Label>
            <span class="text-xs text-muted-foreground tabular-nums">
              {studyLinks.length}/{MAX_TASK_STUDY_LINKS}
            </span>
          </div>
          {#if studyLinks.length > 0}
            <ul class="space-y-1.5">
              {#each studyLinks as link (link.id)}
                <li
                  class="flex items-center justify-between gap-2 rounded-lg border bg-background px-2.5 py-1.5 text-sm"
                >
                  <div class="min-w-0 flex-1">
                    <p class="truncate font-medium">{link.title}</p>
                    <p class="truncate text-xs text-muted-foreground">{link.url}</p>
                  </div>
                  <button
                    type="button"
                    class="grid size-7 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-destructive"
                    aria-label={`Linki sil: ${link.title}`}
                    onclick={() => removeStudyLink(link.id)}
                  >
                    <X class="size-3.5" />
                  </button>
                </li>
              {/each}
            </ul>
          {/if}
          <div class="grid gap-1.5 sm:grid-cols-[1fr_1fr_auto]">
            <Input
              id="task-new-link-title"
              bind:value={newLinkTitle}
              placeholder="Başlık"
              maxlength={200}
              disabled={studyLinks.length >= MAX_TASK_STUDY_LINKS}
              oninput={() => (formError = null)}
            />
            <Input
              id="task-new-link-url"
              type="url"
              bind:value={newLinkUrl}
              placeholder="https://..."
              disabled={studyLinks.length >= MAX_TASK_STUDY_LINKS}
              oninput={() => (formError = null)}
              onkeydown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  addStudyLink();
                }
              }}
            />
            <Button
              type="button"
              variant="outline"
              size="icon"
              class="size-10 shrink-0"
              aria-label="Çalışma linki ekle"
              disabled={newLinkTitle.trim() === '' ||
                newLinkUrl.trim() === '' ||
                studyLinks.length >= MAX_TASK_STUDY_LINKS}
              onclick={addStudyLink}
            >
              <Plus class="size-4" />
            </Button>
          </div>
        </div>
      </div>
    </details>

    {#if editing !== null}
      <p class="text-xs text-muted-foreground">
        {t('h.createdAt', { date: formatTimestamp(editing.createdAt) })} · {t('h.updatedAt', {
          date: formatTimestamp(editing.updatedAt)
        })}
        {#if editing.doneDate !== null} · {t('h.doneAt', { date: formatDate(editing.doneDate) })}{/if}
      </p>
    {/if}

    {#if formError}
      <p class="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">
        {formError}
      </p>
    {/if}

    <div class="flex flex-wrap justify-end gap-2">
      {#if editing !== null && app.canDelete && onDelete !== undefined}
        <Button
          type="button"
          variant="ghost"
          class="mr-auto text-destructive hover:bg-destructive/10 hover:text-destructive"
          onclick={handleDelete}
        >
          <Trash2 class="size-4" /> {t('common.delete')}
        </Button>
      {/if}
      <Button type="button" variant="outline" onclick={onClose}>
        {t('common.cancel')}
      </Button>
      <Button type="submit" disabled={app.busy}>{t('common.save')}</Button>
    </div>
  </form>
</Modal>
