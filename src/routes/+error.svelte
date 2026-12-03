<script lang="ts">
  import { page } from '$app/state';
  import { t } from '#lib/i18n/index.svelte.js';
  import { Button } from '#lib/components/ui/button/index.js';
  import TurtleMascot from '#lib/components/turtle-mascot.svelte';

  let notFound = $derived(page.status === 404);
</script>

<svelte:head><title>{t(notFound ? 'error.notFoundTitle' : 'error.pageTitle')} · Neurelium</title></svelte:head>

<div class="mx-auto flex max-w-md flex-col items-center py-16 text-center">
  <TurtleMascot mood="calm" class="size-24" />
  <h1 class="mt-4 text-3xl font-bold tracking-tight">
    {t(notFound ? 'error.notFoundTitle' : 'error.pageTitle')}
  </h1>
  <p class="mt-2 text-sm text-muted-foreground">
    {t(notFound ? 'error.notFoundBody' : 'error.generic')}
  </p>
  <Button href="/" class="mt-6 h-11">{t('error.goHome')}</Button>
</div>
