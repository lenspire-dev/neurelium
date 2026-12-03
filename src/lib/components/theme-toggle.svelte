<script lang="ts">
  import { t } from '#lib/i18n/index.svelte.js';
  import { Monitor, Moon, Sun } from '@lucide/svelte';
  import { theme } from '#lib/state/theme.svelte.js';
  import type { ThemeMode } from '#lib/presentation/theme.js';
  import type { MessageKey } from '#lib/i18n/en.js';

  const options: readonly {
    value: ThemeMode;
    labelKey: MessageKey;
    icon: typeof Sun;
  }[] = [
    { value: 'light', labelKey: 'theme.light', icon: Sun },
    { value: 'dark', labelKey: 'theme.dark', icon: Moon },
    { value: 'system', labelKey: 'theme.system', icon: Monitor }
  ];
</script>

<div class="grid grid-cols-3 gap-1 rounded-full bg-muted p-1" role="group" aria-label={t('theme.label')}>
  {#each options as option (option.value)}
    <button
      type="button"
      class="grid min-h-10 place-items-center rounded-full transition-colors {theme.mode === option.value
        ? 'bg-background text-foreground shadow-sm'
        : 'text-muted-foreground hover:text-foreground'}"
      aria-pressed={theme.mode === option.value}
      aria-label={t(option.labelKey)}
      title={t(option.labelKey)}
      onclick={() => theme.setMode(option.value)}
    >
      <option.icon class="size-4" aria-hidden="true" />
    </button>
  {/each}
</div>
