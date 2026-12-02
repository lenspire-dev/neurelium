<script lang="ts">
  import type { WeeklyPace } from '#lib/domain/models/analytics.js';
  import { cn } from '#lib/utils.js';

  let { pace, class: className }: { pace: WeeklyPace | null; class?: string } = $props();
</script>

{#if pace !== null}
  <div class={cn('space-y-1.5', className)}>
    <div class="flex items-center justify-between gap-2 text-xs">
      <span class="text-muted-foreground tabular-nums">
        Week {pace.progressPercent}% · target {pace.targetPercent}%
      </span>
      {#if pace.status === 'on-track'}
        <span class="rounded-full bg-emerald-500/10 px-2 py-0.5 font-medium text-emerald-700 dark:text-emerald-300">
          On track
        </span>
      {:else}
        <span class="rounded-full bg-amber-500/10 px-2 py-0.5 font-medium text-amber-700 dark:text-amber-300">
          Behind ({pace.gapPercent}%)
        </span>
      {/if}
    </div>
    <div
      class="relative h-2 overflow-hidden rounded-full bg-muted"
      role="img"
      aria-label="Week progress {pace.progressPercent}% against a target of {pace.targetPercent}%"
    >
      <div
        class="h-full rounded-full {pace.status === 'on-track' ? 'bg-emerald-500' : 'bg-primary'}"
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
