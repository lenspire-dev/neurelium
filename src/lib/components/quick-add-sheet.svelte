<script lang="ts">
  import { app } from '#lib/state/app.svelte.js';
  import { ui, SHEET_CLASS } from '#lib/state/ui.svelte.js';
  import { t } from '#lib/i18n/index.svelte.js';
  import Modal from '#lib/components/ui/modal.svelte';
  import WeightPicker from '#lib/components/weight-picker.svelte';
  import { Button } from '#lib/components/ui/button/index.js';
  import { Input } from '#lib/components/ui/input/index.js';
  import { Label } from '#lib/components/ui/label/index.js';
  import { categoryPath } from '#lib/presentation/tree.js';
  import { startOfWeek } from '#lib/domain/algorithms/week.js';
  import { DEFAULT_WEIGHT_GRADE, type WeightGrade } from '#lib/domain/models/weight.js';
  import type { Topic } from '#lib/domain/models/hierarchy.js';

  let topicId = $state('');
  let title = $state('');
  let weight = $state<WeightGrade>(DEFAULT_WEIGHT_GRADE);
  let addToWeek = $state(true);
  let error = $state<string | null>(null);
  let submitting = $state(false);

  let options = $derived(
    app.topics
      .map((topic) => ({
        topic,
        label: [...categoryPath(topic.categoryId, app.categories).map((c) => c.name), topic.name].join(' › ')
      }))
      .sort((a, b) => a.label.localeCompare(b.label))
  );

  $effect(() => {
    if (ui.quickAddOpen && topicId === '' && options[0] !== undefined) {
      topicId = options[0].topic.id;
    }
  });

  function reset() {
    title = '';
    weight = DEFAULT_WEIGHT_GRADE;
    error = null;
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (submitting) return;
    if (topicId === '') {
      error = t('quickAdd.pickTopic');
      return;
    }
    if (title.trim() === '') {
      error = t('quickAdd.enterTitle');
      return;
    }
    const selectedTopic = topicId as Topic['id'];
    error = null;
    submitting = true;
    try {
      const taskId = await app.addTask(selectedTopic, title.trim(), weight);
      if (taskId === null) {
        // Keep the sheet and what was typed, so it can be retried.
        error = app.error ?? t('error.generic');
        app.clearError();
        return;
      }
      const toWeek = addToWeek;
      ui.quickAddOpen = false;
      reset();
      if (toWeek) {
        if (app.weekStart !== startOfWeek(app.today)) await app.setWeek(startOfWeek(app.today));
        await app.addTaskToCurrentWeek(taskId);
      }
    } finally {
      submitting = false;
    }
  }
</script>

<Modal
  bind:open={ui.quickAddOpen}
  title={t('quickAdd.title')}
  description={t('quickAdd.description')}
  class={SHEET_CLASS}
  onOpenChange={(open) => {
    if (!open) error = null;
  }}
>
  {#if options.length === 0}
    <div class="mt-4 rounded-2xl border-2 border-dashed p-4 text-sm text-muted-foreground">
      {t('quickAdd.noTopics')}
      <a href="/tasks" class="font-medium text-primary hover:underline" onclick={() => (ui.quickAddOpen = false)}>
        {t('quickAdd.openTasks')}
      </a>
    </div>
  {:else}
    <form class="mt-4 space-y-4" onsubmit={submit} novalidate>
      <div class="space-y-2">
        <Label for="quick-topic">{t('quickAdd.topic')}</Label>
        <select
          id="quick-topic"
          class="h-11 w-full rounded-xl border bg-card px-3 text-sm"
          bind:value={topicId}
        >
          {#each options as option (option.topic.id)}
            <option value={option.topic.id}>{option.label}</option>
          {/each}
        </select>
      </div>
      <div class="space-y-2">
        <Label for="quick-title">{t('quickAdd.taskTitle')}</Label>
        <Input
          id="quick-title"
          bind:value={title}
          placeholder={t('quickAdd.titlePlaceholder')}
          class="h-11"
          maxlength={120}
          oninput={() => (error = null)}
        />
      </div>
      <WeightPicker bind:value={weight} label={t('quickAdd.weight')} />
      <label class="flex min-h-11 items-center gap-3 text-sm">
        <input type="checkbox" class="size-5 accent-[var(--primary)]" bind:checked={addToWeek} />
        {t('quickAdd.addToWeek')}
      </label>
      {#if error}
        <p class="text-sm text-destructive" role="alert">{error}</p>
      {/if}
      <Button type="submit" class="h-11 w-full" disabled={app.busy || submitting}>{t('quickAdd.submit')}</Button>
    </form>
  {/if}
</Modal>
