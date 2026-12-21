<script lang="ts">
  import { t } from '#lib/i18n/index.svelte.js';
  import { cn } from '#lib/utils.js';

  const EMOJIS = [
    '📚', '📘', '📗', '📕', '📝', '📐', '📏', '🧮',
    '🧪', '🧬', '🔬', '🧠', '💻', '🖥️', '⚙️', '🛠️',
    '🌍', '🗺️', '🧭', '🎨', '🎵', '🎼', '🏛️', '🏺',
    '🗂️', '🗓️', '🎯', '🚀', '💡', '🧩', '🩺', '💼'
  ];

  let {
    value = $bindable<string | null>(null),
    label
  }: {
    value?: string | null;
    label?: string;
  } = $props();

  const heading = $derived(label ?? t('emoji.label'));

  function setCustom(event: Event) {
    const next = (event.currentTarget as HTMLInputElement).value.trim();
    value = next === '' ? null : next;
  }
</script>

<fieldset class="space-y-2">
  <legend class="text-sm font-medium">{heading}</legend>
  <div class="grid grid-cols-6 gap-1 sm:grid-cols-8">
    {#each EMOJIS as emoji (emoji)}
      <button
        type="button"
        aria-label={t('emoji.use', { emoji })}
        aria-pressed={value === emoji}
        class={cn(
          'grid size-10 min-h-10 place-items-center rounded-xl border bg-card text-lg transition-colors hover:bg-muted',
          value === emoji && 'border-primary bg-primary/10'
        )}
        onclick={() => (value = value === emoji ? null : emoji)}
      >
        {emoji}
      </button>
    {/each}
  </div>
  <div class="flex items-center gap-2">
    <input
      class="h-10 min-w-0 flex-1 rounded-xl border bg-card px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
      aria-label={t('emoji.customLabel')}
      value={value ?? ''}
      maxlength="16"
      placeholder={t('emoji.placeholder')}
      oninput={setCustom}
    />
    {#if value !== null}
      <button
        type="button"
        class="h-10 shrink-0 rounded-lg px-2.5 text-xs font-medium text-muted-foreground hover:bg-muted"
        onclick={() => (value = null)}
      >
        {t('common.clear')}
      </button>
    {/if}
  </div>
</fieldset>
