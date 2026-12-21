<script lang="ts">
  import { onMount } from 'svelte';
  import { t } from '#lib/i18n/index.svelte.js';
  import { app } from '#lib/state/app.svelte.js';
  import { Button } from '#lib/components/ui/button/index.js';
  import { Input } from '#lib/components/ui/input/index.js';
  import { Label } from '#lib/components/ui/label/index.js';
  import TurtleMascot from '#lib/components/turtle-mascot.svelte';
  import { CheckCircle2, Eye, EyeOff, LoaderCircle } from '@lucide/svelte';

  let userId = $state('');
  let secret = $state('');
  let password = $state('');
  let confirmPassword = $state('');
  let showPassword = $state(false);
  let status = $state<'form' | 'done' | 'invalid'>('form');
  let formError = $state<string | null>(null);

  onMount(() => {
    const params = new URL(window.location.href).searchParams;
    const nextUserId = params.get('userId') ?? '';
    const nextSecret = params.get('secret') ?? '';
    // Immediately scrub the recovery secret from the URL and browser history.
    window.history.replaceState({}, '', '/reset-password');

    if (nextUserId === '' || nextSecret === '') {
      status = 'invalid';
      return;
    }
    userId = nextUserId;
    secret = nextSecret;
  });

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    formError = null;
    if (password.length < 8) {
      formError = t('reset.short');
      return;
    }
    if (password !== confirmPassword) {
      formError = t('reset.mismatch');
      return;
    }
    app.clearError();
    const ok = await app.confirmPasswordReset(userId, secret, password);
    if (ok) {
      status = 'done';
    } else {
      formError = app.error ?? t('reset.failed');
      app.clearError();
    }
  }
</script>

<svelte:head><title>{t('reset.pageTitle')} · Neurelium</title></svelte:head>

<div class="flex min-h-dvh items-center justify-center bg-background px-4 py-10">
  <div class="w-full max-w-sm">
    <div class="mb-6 text-center">
      <TurtleMascot mood={status === 'done' ? 'cheer' : 'happy'} class="mx-auto mb-2 size-24" />
      <h1 class="text-3xl font-bold tracking-tight">{t('reset.title')}</h1>
      {#if status === 'form'}
        <p class="mt-1 text-sm text-muted-foreground">{t('reset.hint')}</p>
      {/if}
    </div>

    <div class="surface p-5 shadow-sm" aria-live="polite">
      {#if status === 'invalid'}
        <p class="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">
          {t('reset.incomplete')}
        </p>
        <Button class="mt-4 h-11 w-full" href="/">{t('reset.goToLogin')}</Button>
      {:else if status === 'done'}
        <div class="flex flex-col items-center gap-3 py-2 text-center">
          <CheckCircle2 class="size-10 text-primary" aria-hidden="true" />
          <p class="text-sm text-muted-foreground">{t('reset.done')}</p>
        </div>
        <Button class="mt-4 h-11 w-full" href="/">{t('reset.goToLogin')}</Button>
      {:else}
        <form class="space-y-4" onsubmit={submit} novalidate>
          <div class="space-y-2">
            <Label for="reset-password">{t('account.newPassword')}</Label>
            <div class="relative">
              <Input
                id="reset-password"
                type={showPassword ? 'text' : 'password'}
                bind:value={password}
                autocomplete="new-password"
                class="h-11 pr-12"
                minlength={8}
                required
                oninput={() => (formError = null)}
              />
              <button
                type="button"
                class="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-md text-muted-foreground hover:text-foreground"
                aria-label={t(showPassword ? 'login.hidePassword' : 'login.showPassword')}
                aria-pressed={showPassword}
                onclick={() => (showPassword = !showPassword)}
              >
                {#if showPassword}<EyeOff class="size-4" />{:else}<Eye class="size-4" />{/if}
              </button>
            </div>
          </div>

          <div class="space-y-2">
            <Label for="reset-confirm">{t('account.confirmNewPassword')}</Label>
            <Input
              id="reset-confirm"
              type={showPassword ? 'text' : 'password'}
              bind:value={confirmPassword}
              autocomplete="new-password"
              class="h-11"
              minlength={8}
              required
              oninput={() => (formError = null)}
            />
          </div>

          {#if formError}
            <p class="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">
              {formError}
            </p>
          {/if}

          <Button type="submit" class="h-11 w-full" disabled={app.busy}>
            {#if app.busy}
              <LoaderCircle class="size-4 animate-spin" aria-hidden="true" />
            {/if}
            {t('reset.submit')}
          </Button>
          <Button type="button" variant="ghost" class="h-11 w-full" href="/">
            {t('login.backToSignIn')}
          </Button>
        </form>
      {/if}
    </div>
  </div>
</div>
