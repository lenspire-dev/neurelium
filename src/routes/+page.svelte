<script lang="ts">
  import { app } from '#lib/state/app.svelte.js';
  import PaceLine from '#lib/components/pace-line.svelte';
  import PoolTaskRow from '#lib/components/pool-task-row.svelte';
  import RecommendationCard from '#lib/components/recommendation-card.svelte';
  import NotePrompt from '#lib/components/note-prompt.svelte';
  import { formatLongDate } from '#lib/presentation/format.js';
  import { ArrowRight, Sparkles } from '@lucide/svelte';

  let pool = $derived(app.entriesWithTask());
  let primary = $derived(app.recommendation.primary);
  let highlighted = $derived(
    new Set(
      [primary, ...app.recommendation.alternatives]
        .filter((item) => item !== null)
        .map((item) => item.task.id)
    )
  );
  let alternatives = $derived(
    pool.filter(
      (item) =>
        item.entry.status !== 'done' &&
        app.recommendation.alternatives.some((alt) => alt.task.id === item.task.id)
    )
  );
  let rest = $derived(
    pool
      .filter((item) => !highlighted.has(item.task.id) || item.entry.status === 'done')
      .sort((a, b) => Number(a.entry.status === 'done') - Number(b.entry.status === 'done'))
  );
  let hasData = $derived(app.categories.length > 0 || app.tasks.length > 0);

  let prompt = $state<{ entryId: string; taskName: string } | null>(null);

  function completed(entryId: string, taskName: string) {
    prompt = { entryId, taskName };
  }
</script>

<svelte:head><title>Today · Neurelium</title></svelte:head>

<div class="space-y-5">
  <header>
    <p class="text-xs font-medium uppercase tracking-wider text-muted-foreground">Today</p>
    <h1 class="text-2xl font-semibold tracking-tight">{formatLongDate(app.today)}</h1>
    <PaceLine pace={app.weeklyPace} class="mt-3" />
  </header>

  {#if !hasData && app.canEditPlan}
    <section class="rounded-2xl border border-dashed bg-card p-6 text-center">
      <div class="mx-auto grid size-12 place-items-center rounded-2xl bg-primary/10 text-primary">
        <Sparkles class="size-6" />
      </div>
      <h2 class="mt-4 text-lg font-semibold">Build your study map</h2>
      <p class="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
        Add a category, a topic and a few weighted tasks, then add them to this week.
      </p>
      <a
        href="/plan"
        class="mt-5 inline-flex h-11 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground"
      >
        Open plan <ArrowRight class="size-4" />
      </a>
    </section>
  {:else if pool.length === 0}
    <section class="rounded-2xl border border-dashed bg-card p-6 text-center">
      {#if app.canEditPlan}
        <h2 class="text-lg font-semibold">Nothing in this week yet</h2>
        <p class="mt-2 text-sm text-muted-foreground">Add tasks from your plan to get a recommendation.</p>
        <a
          href="/plan"
          class="mt-4 inline-flex h-11 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground"
        >
          Plan this week <ArrowRight class="size-4" />
        </a>
      {:else}
        <h2 class="text-lg font-semibold">No tasks assigned this week</h2>
        <p class="mt-2 text-sm text-muted-foreground">Tasks show up here once they are added to the week.</p>
      {/if}
    </section>
  {:else}
    {#if primary !== null}
      <RecommendationCard recommendation={primary} oncompleted={completed} />
    {:else}
      <section class="rounded-2xl border bg-card p-5">
        <h2 class="text-lg font-semibold">Everything in this week is done</h2>
        <p class="mt-1 text-sm text-muted-foreground">Nice. Repeats and notes are on the Week screen.</p>
      </section>
    {/if}

    {#if alternatives.length > 0}
      <section aria-label="Alternatives">
        <h2 class="mb-2 text-sm font-semibold text-muted-foreground">Or one of these</h2>
        <ul class="space-y-2">
          {#each alternatives as item (item.entry.id)}
            <PoolTaskRow entry={item.entry} task={item.task} oncompleted={completed} />
          {/each}
        </ul>
      </section>
    {/if}

    {#if rest.length > 0}
      <section aria-label="Rest of the week">
        <h2 class="mb-2 text-sm font-semibold text-muted-foreground">Rest of the week</h2>
        <ul class="space-y-2">
          {#each rest as item (item.entry.id)}
            <PoolTaskRow entry={item.entry} task={item.task} oncompleted={completed} />
          {/each}
        </ul>
      </section>
    {/if}
  {/if}
</div>

{#if prompt !== null}
  {#key prompt.entryId}
    <NotePrompt entryId={prompt.entryId} taskName={prompt.taskName} onclose={() => (prompt = null)} />
  {/key}
{/if}
