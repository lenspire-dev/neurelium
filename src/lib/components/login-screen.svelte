<script lang="ts">
  import SegmentedControl from '#lib/components/ui/segmented-control.svelte';
  import { i18n, t } from '#lib/i18n/index.svelte.js';
  import { app } from '#lib/state/app.svelte.js';
  import { Button } from '#lib/components/ui/button/index.js';
  import { Input } from '#lib/components/ui/input/index.js';
  import { Label } from '#lib/components/ui/label/index.js';
  import ThemeToggle from '#lib/components/theme-toggle.svelte';
  import TurtleMascot from '#lib/components/turtle-mascot.svelte';
  import { Eye, EyeOff, LoaderCircle } from '@lucide/svelte';

  let mode = $state<'sign-in' | 'sign-up' | 'forgot'>('sign-in');
  let name = $state('');
  let email = $state('');
  let password = $state('');
  let confirmPassword = $state('');
  let showPassword = $state(false);
  let formError = $state<string | null>(null);
  let resetSentFor = $state<string | null>(null);

  function setMode(next: 'sign-in' | 'sign-up' | 'forgot') {
    mode = next;
    formError = null;
    resetSentFor = null;
    app.clearError();
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    formError = null;
    resetSentFor = null;
    if (mode === 'forgot') {
      const trimmed = email.trim();
      if (!trimmed.includes('@')) {
        formError = t('login.emailRequired');
        return;
      }
      const ok = await app.requestPasswordReset(trimmed);
      if (ok) {
        resetSentFor = trimmed;
      }
      return;
    }
    if (mode === 'sign-up' && password !== confirmPassword) {
      formError = t('login.mismatch');
      return;
    }
    if (mode === 'sign-in') {
      await app.signIn(email, password);
    } else {
      await app.signUp(name, email, password);
    }
  }
</script>

<div class="flex min-h-dvh items-center justify-center bg-background px-4 py-10">
  <div class="w-full max-w-sm">
    <div class="mb-8 text-center">
      <TurtleMascot mood="cheer" class="mx-auto mb-2 size-28" />
      <h1 class="text-4xl font-bold tracking-tight">Neurelium</h1>
      <p class="mt-1 text-sm text-muted-foreground">
        {t('login.tagline')}
      </p>
    </div>

    <div class="surface p-5 shadow-sm">
      {#if mode !== 'forgot'}
        <SegmentedControl
          class="mb-5"
          label={t('login.modeLabel')}
          options={[
            { value: 'sign-in', label: t('login.signIn') },
            { value: 'sign-up', label: t('login.signUp') }
          ]}
          value={mode}
          onselect={setMode}
        />
      {:else}
        <div class="mb-5">
          <h2 class="text-lg font-bold tracking-tight">{t('login.forgotTitle')}</h2>
          <p class="mt-1 text-xs text-muted-foreground">{t('login.forgotHint')}</p>
        </div>
      {/if}

      <form class="space-y-4" onsubmit={submit}>
        {#if mode === 'sign-up'}
          <div class="space-y-2">
            <Label for="name">{t('field.name')}</Label>
            <Input id="name" bind:value={name} autocomplete="name" class="h-11" required />
          </div>
        {/if}
        <div class="space-y-2">
          <Label for="email">{t('field.email')}</Label>
          <Input
            id="email"
            type="email"
            bind:value={email}
            autocomplete="email"
            class="h-11"
            required
          />
        </div>
        {#if mode !== 'forgot'}
          <div class="space-y-2">
            <div class="flex items-center justify-between gap-2">
              <Label for="password">{t('field.password')}</Label>
              {#if mode === 'sign-in'}
                <button
                  type="button"
                  class="min-h-8 text-xs font-medium text-primary underline-offset-4 hover:underline"
                  onclick={() => setMode('forgot')}
                >
                  {t('login.forgotPassword')}
                </button>
              {/if}
            </div>
            <div class="relative">
              <Input
                id="password"
                type={showPassword ? 'text' : 'password'}
                bind:value={password}
                autocomplete={mode === 'sign-in' ? 'current-password' : 'new-password'}
                class="h-11 pr-12"
                minlength={8}
                required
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
        {/if}
        {#if mode === 'sign-up'}
          <div class="space-y-2">
            <Label for="confirm-password">{t('login.confirmPassword')}</Label>
            <Input
              id="confirm-password"
              type={showPassword ? 'text' : 'password'}
              bind:value={confirmPassword}
              autocomplete="new-password"
              class="h-11"
              minlength={8}
              required
            />
          </div>
        {/if}

        {#if resetSentFor !== null}
          <p class="rounded-lg bg-primary/10 px-3 py-2 text-sm text-primary" role="status">
            {t('login.resetSent', { email: resetSentFor })}
          </p>
        {/if}

        {#if formError ?? app.error}
          <p class="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">
            {formError ?? app.error}
          </p>
        {/if}

        <Button type="submit" class="h-11 w-full" disabled={app.busy}>
          {#if app.busy}
            <LoaderCircle class="size-4 animate-spin" aria-hidden="true" />
          {/if}
          {t(
            mode === 'forgot'
              ? 'login.sendReset'
              : mode === 'sign-in'
                ? 'login.signIn'
                : 'login.signUp'
          )}
        </Button>

        {#if mode === 'forgot'}
          <Button
            type="button"
            variant="ghost"
            class="h-11 w-full"
            onclick={() => setMode('sign-in')}
          >
            {t('login.backToSignIn')}
          </Button>
        {/if}
      </form>
    </div>

    <div class="mt-4 flex items-center gap-3">
      <div class="min-w-0 flex-1">
        <ThemeToggle />
      </div>
      <div
        class="grid shrink-0 grid-cols-2 gap-1 rounded-full bg-muted p-1"
        role="group"
        aria-label={t('settings.language')}
      >
        {#each (['tr', 'en'] as const) as code (code)}
          <button
            type="button"
            class="min-h-10 rounded-full px-3 text-xs font-bold uppercase transition-colors {i18n.locale === code
              ? 'bg-background text-foreground shadow-sm'
              : 'text-muted-foreground hover:text-foreground'}"
            aria-pressed={i18n.locale === code}
            onclick={() => i18n.setLocale(code)}
          >
            {code}
          </button>
        {/each}
      </div>
    </div>

    <p class="mt-6 text-center text-xs text-muted-foreground">
      {t('login.footer')}
    </p>
  </div>
</div>
