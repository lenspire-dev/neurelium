<script lang="ts">
  import { app } from '#lib/state/app.svelte.js';
  import { ui, SHEET_CLASS } from '#lib/state/ui.svelte.js';
  import { i18n, t } from '#lib/i18n/index.svelte.js';
  import Modal from '#lib/components/ui/modal.svelte';
  import WeightPicker from '#lib/components/weight-picker.svelte';
  import { Button } from '#lib/components/ui/button/index.js';
  import { Input } from '#lib/components/ui/input/index.js';
  import { Label } from '#lib/components/ui/label/index.js';
  import { categoryPath } from '#lib/presentation/tree.js';
  import { parseQuickTaskLines } from '#lib/domain/algorithms/quick-tasks.js';
  import { DEFAULT_WEIGHT_GRADE, type WeightGrade } from '#lib/domain/models/weight.js';
  import { ChevronDown, Inbox, Plus } from '@lucide/svelte';

  let topicId = $state('');
  let topicQuery = $state('');
  let creatingTopic = $state(false);
  let newCategoryName = $state('');
  let newTopicName = $state('');
  let rawLines = $state('');
  let weight = $state<WeightGrade>(DEFAULT_WEIGHT_GRADE);
  let addToWeek = $state(true);
  let keepOpen = $state(false);
  let error = $state<string | null>(null);
  let success = $state<string | null>(null);
  let submitting = $state(false);
  let textareaEl = $state<HTMLTextAreaElement | null>(null);

  let workspaceExt = $derived(
    app.workspace as { simpleMode?: boolean; inboxTopicId?: string | null } | null
  );
  let isSimpleMode = $derived(workspaceExt?.simpleMode !== false);
  let inboxTopicId = $derived(workspaceExt?.inboxTopicId ?? '');

  let options = $derived(
    app.topics
      .map((topic) => {
        const path = categoryPath(topic.categoryId, app.categories);
        const rootCat = path[0];
        return {
          topic,
          chipLabel: path.length > 0 ? `${rootCat?.icon ? `${rootCat.icon} ` : ''}${rootCat?.name ?? topic.name}` : topic.name,
          label: [...path.map((c) => c.name), topic.name].join(' › ')
        };
      })
      .sort((a, b) => a.label.localeCompare(b.label, i18n.tag))
  );

  let recentChips = $derived.by(() => {
    const filtered = options.filter((o) => o.topic.id !== inboxTopicId);
    const seenCategories = new Set<string>();
    const ordered: typeof filtered = [];

    if (app.lastTopicId !== '' && app.lastTopicId !== inboxTopicId) {
      const last = filtered.find((o) => o.topic.id === app.lastTopicId);
      if (last) {
        ordered.push(last);
        seenCategories.add(last.topic.categoryId);
      }
    }

    for (const option of filtered) {
      if (ordered.length >= 6) break;
      if (seenCategories.has(option.topic.categoryId)) continue;
      seenCategories.add(option.topic.categoryId);
      ordered.push(option);
    }

    return ordered;
  });

  let filteredOptions = $derived.by(() => {
    const query = topicQuery.trim().toLocaleLowerCase(i18n.tag);
    if (query === '') return options;
    return options.filter((option) => option.label.toLocaleLowerCase(i18n.tag).includes(query));
  });

  let drafts = $derived(parseQuickTaskLines(rawLines));
  let taskCount = $derived(drafts.length);
  let isInboxSelected = $derived(!creatingTopic && (topicId === '' || (inboxTopicId !== '' && topicId === inboxTopicId)));

  $effect(() => {
    if (!ui.quickAddOpen) return;
    if (topicId !== '' && !options.some((o) => o.topic.id === topicId)) {
      topicId = inboxTopicId;
    }
    const handle = setTimeout(() => textareaEl?.focus(), 30);
    return () => clearTimeout(handle);
  });

  function onTopicQueryInput() {
    error = null;
    if (filteredOptions.length > 0 && !filteredOptions.some((o) => o.topic.id === topicId)) {
      topicId = filteredOptions[0]!.topic.id;
    }
  }

  function resetFields() {
    rawLines = '';
    topicQuery = '';
    newCategoryName = '';
    newTopicName = '';
    creatingTopic = false;
    weight = DEFAULT_WEIGHT_GRADE;
    error = null;
    success = null;
  }

  function handleTextareaKeydown(event: KeyboardEvent) {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      void submit();
    }
  }

  async function submit(event?: SubmitEvent) {
    event?.preventDefault();
    if (submitting) return;
    error = null;
    success = null;

    if (creatingTopic && newCategoryName.trim() === '' && newTopicName.trim() === '') {
      error = t('quickAdd.enterNewNames');
      return;
    }

    if (taskCount === 0) {
      error = t('quickAdd.enterTitle');
      return;
    }

    const trimmedCategory = creatingTopic ? newCategoryName.trim() : '';
    const trimmedTopic = creatingTopic ? newTopicName.trim() : '';
    const effectiveTopicId = topicId !== '' ? topicId : inboxTopicId;
    const selectedTopicId =
      !creatingTopic && effectiveTopicId !== '' && options.some((o) => o.topic.id === effectiveTopicId)
        ? effectiveTopicId
        : undefined;

    submitting = true;
    try {
      const added = await app.quickAddTasks({
        ...(selectedTopicId !== undefined ? { topicId: selectedTopicId } : {}),
        ...(trimmedCategory !== '' ? { newCategoryName: trimmedCategory } : {}),
        ...(trimmedTopic !== '' ? { newTopicName: trimmedTopic } : {}),
        lines: rawLines.split(/\r?\n/),
        weight,
        addToWeek
      });
      if (app.error !== null || added === 0) {
        error = app.error ?? t('error.generic');
        app.clearError();
        return;
      }

      if (keepOpen) {
        rawLines = '';
        if (creatingTopic) {
          creatingTopic = false;
          newCategoryName = '';
          newTopicName = '';
          if (app.lastTopicId !== '') topicId = app.lastTopicId;
        }
        success = added === 1 ? t('quickAdd.addedOne') : t('quickAdd.addedMany', { n: added });
        textareaEl?.focus();
      } else {
        ui.quickAddOpen = false;
        resetFields();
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
    if (!open) {
      error = null;
      success = null;
      topicQuery = '';
    }
  }}
>
  <form class="mt-2 space-y-4" onsubmit={submit} novalidate>
    <div class="space-y-2">
      <div class="flex items-center justify-between gap-2">
        <Label for="quick-lines">{t('quickAdd.linesLabel')}</Label>
        {#if taskCount > 0}
          <span class="rounded-full bg-primary/10 px-2.5 py-0.5 text-[11px] font-bold tabular-nums text-primary">
            {taskCount === 1
              ? t('quickAdd.countBadgeOne')
              : t('quickAdd.countBadgeMany', { n: taskCount })}
          </span>
        {/if}
      </div>
      <textarea
        id="quick-lines"
        bind:this={textareaEl}
        bind:value={rawLines}
        rows="3"
        placeholder={t('quickAdd.linesPlaceholder')}
        class="w-full resize-y rounded-xl border bg-card px-3 py-2.5 text-sm leading-relaxed outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        onkeydown={handleTextareaKeydown}
        oninput={() => {
          error = null;
          success = null;
        }}
      ></textarea>
      <p class="text-[11px] text-muted-foreground">{t('quickAdd.shortcutHint')}</p>
    </div>

    <div class="space-y-2">
      <div class="flex items-center justify-between gap-2">
        <span class="text-xs font-medium text-muted-foreground">{t('quickAdd.topic')}</span>
        <button
          type="button"
          class="inline-flex min-h-7 items-center gap-1 rounded-md px-2 text-xs font-medium text-primary hover:bg-primary/10"
          onclick={() => {
            creatingTopic = !creatingTopic;
            error = null;
          }}
        >
          {#if creatingTopic}
            {t('quickAdd.useExistingTopic')}
          {:else}
            {t('quickAdd.newCategoryToggle')}
          {/if}
        </button>
      </div>

      {#if creatingTopic}
        <div class="grid gap-2 sm:grid-cols-2">
          <div class="space-y-1">
            <Label for="quick-new-category" class="text-xs text-muted-foreground">
              {t('quickAdd.newCategory')}
            </Label>
            <Input
              id="quick-new-category"
              bind:value={newCategoryName}
              placeholder={t('quickAdd.newCategoryPlaceholder')}
              class="h-10"
              maxlength={80}
              oninput={() => (error = null)}
            />
          </div>
          <div class="space-y-1">
            <Label for="quick-new-topic" class="text-xs text-muted-foreground">
              {t('quickAdd.newTopic')}
            </Label>
            <Input
              id="quick-new-topic"
              bind:value={newTopicName}
              placeholder={t('quickAdd.newTopicPlaceholder')}
              class="h-10"
              maxlength={80}
              oninput={() => (error = null)}
            />
          </div>
        </div>
      {:else}
        <div class="flex gap-1.5 overflow-x-auto pb-1" role="radiogroup" aria-label={t('quickAdd.topic')}>
          <button
            type="button"
            role="radio"
            aria-checked={isInboxSelected}
            class="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition-colors {isInboxSelected
              ? 'bg-primary text-primary-foreground'
              : 'bg-muted text-muted-foreground hover:bg-muted/80 hover:text-foreground'}"
            onclick={() => {
              topicId = inboxTopicId;
              error = null;
            }}
          >
            <Inbox class="size-3.5" aria-hidden="true" />
            {t('v3.inbox')}
          </button>
          {#each recentChips as chip (chip.topic.id)}
            <button
              type="button"
              role="radio"
              aria-checked={topicId === chip.topic.id}
              class="inline-flex h-8 shrink-0 items-center rounded-full px-3 text-xs font-medium transition-colors {topicId === chip.topic.id
                ? 'bg-primary text-primary-foreground'
                : 'bg-muted text-muted-foreground hover:bg-muted/80 hover:text-foreground'}"
              onclick={() => {
                topicId = chip.topic.id;
                error = null;
              }}
            >
              {chip.chipLabel}
            </button>
          {/each}
        </div>
      {/if}
    </div>

    <div class="flex flex-wrap items-center gap-x-5 gap-y-2">
      <label class="flex min-h-9 items-center gap-2.5 text-sm">
        <input type="checkbox" class="size-4.5 accent-[var(--primary)]" bind:checked={addToWeek} />
        {t('quickAdd.addToWeek')}
      </label>
      {#if !isSimpleMode}
        <label class="flex min-h-9 items-center gap-2.5 text-sm">
          <input type="checkbox" class="size-4.5 accent-[var(--primary)]" bind:checked={keepOpen} />
          {t('quickAdd.keepOpen')}
        </label>
      {/if}
    </div>

    {#if isSimpleMode}
      <details class="group rounded-xl border bg-muted/20 px-3 py-2">
        <summary class="flex cursor-pointer list-none items-center justify-between text-xs font-semibold text-muted-foreground select-none">
          <span>{t('quickAdd.details')}</span>
          <ChevronDown class="size-4 transition-transform group-open:rotate-180" aria-hidden="true" />
        </summary>
        <div class="mt-3 space-y-3">
          {#if !creatingTopic && options.length > 0}
            <div class="space-y-2">
              {#if options.length > 5}
                <Input
                  id="quick-topic-search"
                  type="search"
                  bind:value={topicQuery}
                  placeholder={t('quickAdd.searchTopics')}
                  aria-label={t('quickAdd.searchTopics')}
                  class="h-10"
                  oninput={onTopicQueryInput}
                />
              {/if}
              {#if filteredOptions.length === 0}
                <p class="rounded-xl border px-3 py-2 text-sm text-muted-foreground">{t('quickAdd.noTopicMatch')}</p>
              {:else}
                <select id="quick-topic" class="select-field" bind:value={topicId}>
                  <option value={inboxTopicId}>{t('v3.inbox')}</option>
                  {#each filteredOptions as option (option.topic.id)}
                    <option value={option.topic.id}>{option.label}</option>
                  {/each}
                </select>
              {/if}
            </div>
          {/if}

          <WeightPicker bind:value={weight} label={t('quickAdd.weight')} />

          <label class="flex min-h-9 items-center gap-2.5 text-sm">
            <input type="checkbox" class="size-4.5 accent-[var(--primary)]" bind:checked={keepOpen} />
            {t('quickAdd.keepOpen')}
          </label>
        </div>
      </details>
    {:else}
      {#if !creatingTopic && options.length > 0}
        <div class="space-y-2">
          {#if options.length > 5}
            <Input
              id="quick-topic-search"
              type="search"
              bind:value={topicQuery}
              placeholder={t('quickAdd.searchTopics')}
              aria-label={t('quickAdd.searchTopics')}
              class="h-10"
              oninput={onTopicQueryInput}
            />
          {/if}
          {#if filteredOptions.length === 0}
            <p class="rounded-xl border px-3 py-2 text-sm text-muted-foreground">{t('quickAdd.noTopicMatch')}</p>
          {:else}
            <select id="quick-topic" class="select-field" bind:value={topicId}>
              <option value={inboxTopicId}>{t('v3.inbox')}</option>
              {#each filteredOptions as option (option.topic.id)}
                <option value={option.topic.id}>{option.label}</option>
              {/each}
            </select>
          {/if}
        </div>
      {/if}

      <WeightPicker bind:value={weight} label={t('quickAdd.weight')} />
    {/if}

    {#if error}
      <p class="rounded-xl bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">{error}</p>
    {/if}
    {#if success}
      <p class="rounded-xl bg-primary/10 px-3 py-2 text-sm text-primary" role="status">{success}</p>
    {/if}

    <Button type="submit" class="h-11 w-full" disabled={app.busy || submitting}>
      <Plus class="size-4" />
      {taskCount > 1 ? t('quickAdd.submitMany', { n: taskCount }) : t('quickAdd.submit')}
    </Button>
  </form>
</Modal>
