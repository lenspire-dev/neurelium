<script lang="ts">
  import { onMount } from 'svelte';
  import { app } from '#lib/state/app.svelte.js';
  import { t } from '#lib/i18n/index.svelte.js';
  import TurtleMascot from '#lib/components/turtle-mascot.svelte';
  import { recommendationText } from '#lib/presentation/recommendation-text.js';
  import { taskDisplayName } from '#lib/presentation/task-display.js';
  import { startOfWeek } from '#lib/domain/algorithms/week.js';
  import { Flame, MessageCircle, Sparkles } from '@lucide/svelte';

  onMount(() => {
    const current = startOfWeek(app.today);
    if (app.weekStart !== current) void app.setWeek(current);
  });

  let suggestions = $derived(
    [app.recommendation.primary, ...app.recommendation.alternatives].filter((item) => item !== null)
  );
  let pace = $derived(app.weeklyPace);
  let streak = $derived(app.streak);
  let weekClose = $derived(app.weekClose);

  let mood = $derived<'happy' | 'calm' | 'cheer'>(
    pace === null ? 'calm' : pace.status === 'on-track' ? 'cheer' : 'happy'
  );
  let headline = $derived.by(() => {
    if (pace === null) return t('turtlePage.noPool');
    if (pace.status === 'on-track') return t('turtlePage.onTrack', { n: pace.progressPercent });
    return t('turtlePage.behind', { n: pace.gapPercent });
  });
</script>

<svelte:head><title>{t('nav.turtle')} · Neurelium</title></svelte:head>

<div class="space-y-4">
  <section class="flex flex-col items-center rounded-2xl bg-primary/10 p-5 text-center">
    <TurtleMascot {mood} class="size-28" />
    <h1 class="mt-2 text-xl font-semibold">{headline}</h1>
    {#if streak.current > 0}
      <p class="mt-1 flex items-center gap-1 text-sm text-muted-foreground">
        <Flame class="size-4 text-amber-600" aria-hidden="true" />
        {t('turtlePage.streak', { n: streak.current })}
      </p>
    {/if}
  </section>

  {#if suggestions.length > 0}
    <section aria-labelledby="suggestions-title" class="space-y-2">
      <h2 id="suggestions-title" class="flex items-center gap-1.5 text-sm font-semibold text-muted-foreground">
        <Sparkles class="size-4 text-primary" aria-hidden="true" />{t('turtlePage.suggestions')}
      </h2>
      {#each suggestions as item, index (item.task.id)}
        <article class="rounded-2xl border bg-card p-4">
          <p class="text-xs font-medium text-muted-foreground">
            {index === 0 ? t('turtlePage.first') : t('turtlePage.alternative', { n: index })} · {item.category.name}
          </p>
          <p class="mt-1 font-semibold">{taskDisplayName(item.task, item.topic)}</p>
          <p class="mt-1 text-sm text-muted-foreground">{recommendationText(item, t)}</p>
        </article>
      {/each}
    </section>
  {/if}

  {#if weekClose !== null}
    <a href="/" class="block rounded-2xl border bg-card p-4 text-sm hover:bg-muted/50">
      <p class="font-semibold">{t('turtlePage.weekCloseTitle')}</p>
      <p class="text-muted-foreground">{t('turtlePage.weekCloseBody', { n: weekClose.progressPercent })}</p>
    </a>
  {/if}

  <section class="flex items-center gap-3 rounded-2xl border border-dashed p-4 text-sm text-muted-foreground">
    <MessageCircle class="size-5 shrink-0" aria-hidden="true" />
    {t('turtlePage.chatSoon')}
  </section>
</div>
