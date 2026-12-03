<script lang="ts">
  import { onMount } from 'svelte';
  import { app } from '#lib/state/app.svelte.js';
  import { i18n, t } from '#lib/i18n/index.svelte.js';
  import TurtleMascot from '#lib/components/turtle-mascot.svelte';
  import PageHeader from '#lib/components/page-header.svelte';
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
  // Alternatives often share the first pick's category, so a reason is shown
  // only when it says something the card above did not.
  let reasons = $derived(
    suggestions.map((item, index, all) => {
      const text = recommendationText(item, t, i18n.tag);
      const previous = index === 0 ? null : recommendationText(all[index - 1]!, t, i18n.tag);
      return text === previous ? null : text;
    })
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
  <PageHeader title={t('nav.turtle')} />

  <section class="flex items-center gap-4 surface p-4">
    <TurtleMascot {mood} class="size-20 shrink-0" />
    <div class="min-w-0">
      <h2 class="text-lg font-semibold leading-snug">{headline}</h2>
      {#if streak.current > 0}
        <p class="mt-1 flex items-center gap-1 text-sm text-muted-foreground">
          <Flame class="size-4 text-shell" aria-hidden="true" />
          {t('turtlePage.streak', { n: streak.current })}
        </p>
      {/if}
    </div>
  </section>

  {#if suggestions.length > 0}
    <section aria-labelledby="suggestions-title" class="space-y-2">
      <h2 id="suggestions-title" class="flex items-center gap-1.5 text-sm font-semibold text-muted-foreground">
        <Sparkles class="size-4 text-primary" aria-hidden="true" />{t('turtlePage.suggestions')}
      </h2>
      {#each suggestions as item, index (item.task.id)}
        <article class="surface-sm p-4">
          <p class="text-xs font-medium text-muted-foreground">
            {index === 0 ? t('turtlePage.first') : t('turtlePage.alternative', { n: index })} · {item.category.name}
          </p>
          <p class="mt-1 font-semibold">{taskDisplayName(item.task, item.topic)}</p>
          {#if reasons[index]}
            <p class="mt-1 text-sm text-muted-foreground">{reasons[index]}</p>
          {/if}
        </article>
      {/each}
    </section>
  {/if}

  {#if weekClose !== null}
    <a href="/" class="block surface-sm p-4 text-sm hover:bg-muted/50">
      <p class="font-semibold">{t('turtlePage.weekCloseTitle')}</p>
      <p class="text-muted-foreground">{t('turtlePage.weekCloseBody', { n: weekClose.progressPercent })}</p>
    </a>
  {/if}

  <section class="flex items-center gap-3 surface-dashed p-4 text-sm text-muted-foreground">
    <MessageCircle class="size-5 shrink-0" aria-hidden="true" />
    {t('turtlePage.chatSoon')}
  </section>
</div>
