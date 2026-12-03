<script lang="ts">
  import { app } from '#lib/state/app.svelte.js';
  import { t } from '#lib/i18n/index.svelte.js';
  import { ChevronRight, Target } from '@lucide/svelte';

  let urgent = $derived(app.urgentMilestones);
  let first = $derived(urgent[0]);
</script>

{#if first !== undefined}
  <a
    href="/tasks?tab=milestones"
    class="flex min-h-12 items-center gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm"
  >
    <Target class="size-4 shrink-0 text-amber-700 dark:text-amber-300" aria-hidden="true" />
    <span class="min-w-0 flex-1">
      <span class="block truncate font-medium">
        {t('milestoneAlert.behind', { name: first.milestone.title })}
      </span>
      <span class="block text-xs text-muted-foreground">
        {first.daysRemaining >= 0
          ? t('milestoneAlert.daysLeft', { n: first.daysRemaining })
          : t('milestoneAlert.overdue', { n: -first.daysRemaining })}
        {#if urgent.length > 1}· {t('milestoneAlert.more', { n: urgent.length - 1 })}{/if}
      </span>
    </span>
    <ChevronRight class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
  </a>
{/if}
