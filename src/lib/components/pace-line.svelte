<script lang="ts">
  import type { WeeklyPace } from '#lib/domain/models/analytics.js';
  import { cn } from '#lib/utils.js';
  import { t } from '#lib/i18n/index.svelte.js';

  let { pace, class: className }: { pace: WeeklyPace | null; class?: string } = $props();
</script>

{#if pace !== null}
  <div class={cn('space-y-1.5', className)}>
    <div class="flex items-center justify-between gap-2 text-xs">
      <span class="text-muted-foreground tabular-nums">
        {t('pace.line', { progress: pace.progressPercent, target: pace.targetPercent })}
      </span>
      {#if pace.status === 'on-track'}
        <span class="rounded-full bg-primary/10 px-2 py-0.5 font-medium text-primary">
          {t('pace.onTrack')}
        </span>
      {:else}
        <span class="rounded-full bg-shell-muted px-2 py-0.5 font-medium text-shell-foreground dark:text-shell">
          {t('pace.behind', { n: pace.gapPercent })}
        </span>
      {/if}
    </div>
    <div
      class="relative h-2 overflow-hidden rounded-full bg-muted"
      role="img"
      aria-label={t('pace.line', { progress: pace.progressPercent, target: pace.targetPercent })}
    >
      <div
        class="h-full rounded-full {pace.status === 'on-track' ? 'bg-moss' : 'bg-primary'}"
        style:width={`${Math.min(100, pace.progressPercent)}%`}
      ></div>
      <div
        class="absolute inset-y-0 w-0.5 bg-foreground/60"
        style:left={`calc(${pace.targetPercent}% - 1px)`}
        aria-hidden="true"
      ></div>
    </div>
  </div>
{/if}
