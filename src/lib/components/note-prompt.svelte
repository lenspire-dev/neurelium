<script lang="ts">
  import { app } from '#lib/state/app.svelte.js';
  import { t } from '#lib/i18n/index.svelte.js';
  import { Button } from '#lib/components/ui/button/index.js';
  import { Input } from '#lib/components/ui/input/index.js';
  import { CheckCircle2, X } from '@lucide/svelte';

  let {
    entryId,
    taskName,
    onclose
  }: { entryId: string; taskName: string; onclose: () => void } = $props();

  let note = $state('');
  let open = $state(false);
  let saving = $state(false);
  let noteError = $state<string | null>(null);
  let inputEl = $state<HTMLInputElement | null>(null);

  let entry = $derived(app.weekEntries.find((item) => item.id === entryId));

  $effect(() => {
    if (entry !== undefined && entry.status !== 'done') {
      onclose();
    }
  });

  $effect(() => {
    if (open) {
      inputEl?.focus();
    }
  });

  async function save(event: SubmitEvent) {
    event.preventDefault();
    if (saving) return;
    const text = note.trim();
    if (text === '') {
      noteError = t('note.empty');
      inputEl?.focus();
      return;
    }
    noteError = null;
    saving = true;
    try {
      await app.setEntryNote(entryId, text);
      if (app.error === null) {
        onclose();
      } else {
        noteError = app.error;
      }
    } finally {
      saving = false;
    }
  }
</script>

<div
  class="fixed inset-x-3 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-40 mx-auto max-w-md surface p-3 shadow-lg md:bottom-6"
  role="status"
>
  <div class="flex items-center gap-2">
    <CheckCircle2 class="size-4 shrink-0 text-moss" />
    <p class="min-w-0 flex-1 truncate text-sm font-medium">{t('note.done', { name: taskName })}</p>
    {#if !open}
      <Button variant="ghost" size="sm" class="h-10" onclick={() => (open = true)}>{t('note.add')}</Button>
    {/if}
    <Button variant="ghost" size="icon" class="size-10" aria-label={t('common.close')} onclick={onclose}>
      <X class="size-4" />
    </Button>
  </div>
  {#if open}
    <form class="mt-2 space-y-2" onsubmit={save} novalidate>
      <div class="flex gap-2">
        <Input
          bind:ref={inputEl}
          bind:value={note}
          maxlength={500}
          placeholder={t('note.placeholder')}
          aria-label={t('note.label', { name: taskName })}
          class="h-10"
          required
          oninput={() => (noteError = null)}
        />
        <Button type="submit" class="h-10" disabled={saving || app.busy}>{t('common.save')}</Button>
      </div>
      {#if noteError}
        <p class="text-xs text-destructive" role="alert">{noteError}</p>
      {/if}
    </form>
  {/if}
</div>
