<script lang="ts">
  import { onMount } from 'svelte';
  import { t } from '#lib/i18n/index.svelte.js';
  import { app } from '#lib/state/app.svelte.js';
  import { Button } from '#lib/components/ui/button/index.js';
  import { CheckCircle2, LoaderCircle } from '@lucide/svelte';

  let status = $state<'working' | 'done' | 'error'>('working');
  let errorText = $state<string | null>(null);

  onMount(async () => {
    const params = new URL(window.location.href).searchParams;
    const userId = params.get('userId') ?? '';
    const secret = params.get('secret') ?? '';
    // Immediately scrub the verification secret from the URL and browser history.
    window.history.replaceState({}, '', '/verify-email');

    if (userId === '' || secret === '') {
      status = 'error';
      errorText = t('verify.incomplete');
      return;
    }

    app.clearError();
    const ok = await app.confirmEmailVerification(userId, secret);
    if (ok) {
      status = 'done';
    } else {
      status = 'error';
      errorText = app.error ?? t('verify.failed');
      app.clearError();
    }
  });
</script>

<svelte:head><title>{t('verify.pageTitle')} · Neurelium</title></svelte:head>

<div class="mx-auto max-w-md px-4 py-16 text-center" aria-live="polite">
  <h1 class="text-3xl font-bold tracking-tight">{t('verify.title')}</h1>
  {#if status === 'working'}
    <div class="mt-6 flex items-center justify-center gap-2 text-sm text-muted-foreground">
      <LoaderCircle class="size-5 animate-spin" aria-hidden="true" />
      <span>{t('verify.working')}</span>
    </div>
  {:else if status === 'done'}
    <div class="mt-6 flex flex-col items-center gap-3">
      <CheckCircle2 class="size-10 text-primary" aria-hidden="true" />
      <p class="text-sm text-muted-foreground">{t('verify.done')}</p>
    </div>
    <Button class="mt-6 h-11" href="/">{t('verify.goHome')}</Button>
  {:else}
    <p class="mt-3 text-sm text-destructive" role="alert">
      {errorText ?? t('verify.failed')}
    </p>
    <Button class="mt-6 h-11" href="/">{t('verify.goHome')}</Button>
  {/if}
</div>
