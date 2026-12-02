<script lang="ts">
  import { app } from '#lib/state/app.svelte.js';
  import { Button } from '#lib/components/ui/button/index.js';
  import WeightBadge from '#lib/components/weight-badge.svelte';
  import { taskDisplayName } from '#lib/presentation/task-display.js';
  import type { StudyRecommendation } from '#lib/domain/models/analytics.js';
  import { CheckCircle2, Sparkles } from '@lucide/svelte';

  let {
    recommendation,
    oncompleted
  }: {
    recommendation: StudyRecommendation;
    oncompleted?: (entryId: string, taskName: string) => void;
  } = $props();

  let name = $derived(taskDisplayName(recommendation.task, recommendation.topic));
  let entry = $derived(
    app
      .entriesWithTask()
      .find((item) => item.task.id === recommendation.task.id && item.entry.status !== 'done')?.entry
  );

  async function done() {
    if (entry !== undefined) oncompleted?.(entry.id, name);
    await app.completeTask(recommendation.task.id);
  }
</script>

<section class="rounded-2xl border bg-card p-5" aria-label="Recommended next">
  <div class="flex items-center gap-2 text-sm font-medium text-muted-foreground">
    <Sparkles class="size-4 text-primary" /> Up next
  </div>
  <h2 class="mt-3 flex items-start gap-2 text-xl font-semibold leading-tight">
    {#if recommendation.task.icon !== null}<span aria-hidden="true">{recommendation.task.icon}</span>{/if}
    <span>{name}</span>
  </h2>
  <div class="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
    <span>{recommendation.category.name}</span>
    <WeightBadge value={recommendation.task.taskWeight} />
  </div>
  <p class="mt-4 rounded-lg bg-muted/60 px-3 py-2 text-sm">{recommendation.explanation}</p>
  {#if app.canRecordProgress}
    <Button class="mt-4 h-12 w-full text-base sm:w-auto" onclick={done} disabled={app.busy}>
      <CheckCircle2 class="size-5" /> Done
    </Button>
  {/if}
</section>
