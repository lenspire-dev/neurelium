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

  async function save(event: SubmitEvent) {
    event.preventDefault();
    const text = note;
    onclose();
    await app.setEntryNote(entryId, text);
  }
</script>

<div
  class="fixed inset-x-3 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-40 mx-auto max-w-md rounded-2xl border bg-card p-3 shadow-lg md:bottom-6"
  role="status"
>
  <div class="flex items-center gap-2">
    <CheckCircle2 class="size-4 shrink-0 text-emerald-600" />
    <p class="min-w-0 flex-1 truncate text-sm font-medium">{t('note.done', { name: taskName })}</p>
    {#if !open}
      <Button variant="ghost" size="sm" class="h-10" onclick={() => (open = true)}>{t('note.add')}</Button>
    {/if}
    <Button variant="ghost" size="icon" class="size-10" aria-label={t('common.close')} onclick={onclose}>
      <X class="size-4" />
    </Button>
  </div>
  {#if open}
    <form class="mt-2 flex gap-2" onsubmit={save}>
      <Input
        bind:value={note}
        maxlength={500}
        placeholder={t('note.placeholder')}
        aria-label={t('note.label', { name: taskName })}
        class="h-10"
      />
      <Button type="submit" class="h-10">{t('common.save')}</Button>
    </form>
  {/if}
</div>
