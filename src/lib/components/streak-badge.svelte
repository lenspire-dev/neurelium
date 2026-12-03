<script lang="ts">
  import { app } from '#lib/state/app.svelte.js';
  import { t } from '#lib/i18n/index.svelte.js';
  import { Flame } from '@lucide/svelte';

  let streak = $derived(app.streak.current);
</script>

<a
  href="/dashboard"
  class="inline-flex h-10 shrink-0 items-center gap-1 rounded-full px-3 text-sm font-semibold tabular-nums {streak > 0
    ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
    : 'bg-muted text-muted-foreground'}"
  aria-label={t('streak.badge', { n: streak })}
>
  <Flame class="size-4" aria-hidden="true" />
  {streak}
</a>
