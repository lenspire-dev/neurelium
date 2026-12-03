<script lang="ts">
  import { t } from '#lib/i18n/index.svelte.js';
  import { cn } from '#lib/utils.js';
  import { weightMeta } from '#lib/presentation/weight.js';

  let { value, class: className }: { value: number; class?: string } = $props();
  let meta = $derived(weightMeta(value));
</script>

<span
  class={cn(
    'inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] font-medium',
    meta.badgeClass,
    className
  )}
  title={t('weight.badgeTitle', { label: t(meta.labelKey), description: t(meta.descriptionKey) })}
>
  {t(meta.labelKey)}
</span>
