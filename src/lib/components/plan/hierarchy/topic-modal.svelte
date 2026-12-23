<script lang="ts">
  import { t } from '#lib/i18n/index.svelte.js';
  import { app } from '#lib/state/app.svelte.js';
  import { Button } from '#lib/components/ui/button/index.js';
  import { Input } from '#lib/components/ui/input/index.js';
  import { Label } from '#lib/components/ui/label/index.js';
  import Modal from '#lib/components/ui/modal.svelte';
  import { formatTimestamp } from '#lib/presentation/format.js';
  import type { Topic } from '#lib/domain/models/hierarchy.js';
  import type { CategoryId } from '#lib/domain/models/identifiers.js';
  import { Trash2 } from '@lucide/svelte';

  interface Props {
    open: boolean;
    editing: Topic | null;
    categoryId: CategoryId | '';
    onClose: () => void;
    onDelete?: (topic: Topic) => Promise<void>;
  }

  let { open, editing, categoryId, onClose, onDelete }: Props = $props();

  let name = $state('');
  let formError = $state<string | null>(null);

  $effect(() => {
    if (!open) return;
    name = editing !== null ? editing.name : '';
    formError = null;
  });

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen) {
      formError = null;
      onClose();
    }
  }

  async function saveTopic(event: SubmitEvent) {
    event.preventDefault();
    formError = null;
    if (name.trim() === '') {
      formError = t('topic.nameRequired');
      return;
    }
    if (editing !== null) {
      await app.updateTopic(editing.id, name.trim());
    } else {
      if (categoryId === '') return;
      await app.addTopic(categoryId, name.trim());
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
    const target = editing;
    await onDelete(target);
    if (!app.topics.some((topic) => topic.id === target.id)) {
      onClose();
    }
  }
</script>

<Modal
  {open}
  title={t(editing ? 'topic.edit' : 'h.addTopic')}
  description={editing ? t('topic.editHint') : t('topic.addHint')}
  onOpenChange={handleOpenChange}
>
  <form class="space-y-4" onsubmit={saveTopic} novalidate>
    <div class="space-y-2">
      <Label for="topic-name">{t('field.name')}</Label>
      <Input
        id="topic-name"
        bind:value={name}
        placeholder={t('topic.namePlaceholder')}
        required
        autofocus
        oninput={() => (formError = null)}
      />
    </div>
    {#if editing !== null}
      <p class="text-xs text-muted-foreground">
        {t('h.createdAt', { date: formatTimestamp(editing.createdAt) })}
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
