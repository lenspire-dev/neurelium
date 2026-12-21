<script lang="ts">
  import { t, type MessageKey } from '#lib/i18n/index.svelte.js';
  import { onMount } from 'svelte';
  import { app } from '#lib/state/app.svelte.js';
  import LoginScreen from '#lib/components/login-screen.svelte';
  import { Button } from '#lib/components/ui/button/index.js';
  import { LoaderCircle } from '@lucide/svelte';

  type InviteInput = {
    workspaceId: string;
    membershipId: string;
    userId: string;
    secret: string;
  };

  let invite = $state<InviteInput | null>(null);
  let status = $state<'waiting-auth' | 'wrong-account' | 'working' | 'done' | 'error'>('working');
  let messageKey = $state<MessageKey>('invite.joining');
  let attempted = $state(false);

  function localizeInviteError(raw: string | null): MessageKey {
    const text = (raw ?? '').toLowerCase();
    if (text.includes('expire') || text.includes('invalid') || text.includes('secret')) {
      return 'invite.expired';
    }
    return 'invite.failed';
  }

  onMount(() => {
    const params = new URL(window.location.href).searchParams;
    const input: InviteInput = {
      workspaceId: params.get('teamId') ?? '',
      membershipId: params.get('membershipId') ?? '',
      userId: params.get('userId') ?? '',
      secret: params.get('secret') ?? ''
    };
    // Immediately scrub the invite secret from the URL and browser history.
    window.history.replaceState({}, '', '/accept-invite');

    if (Object.values(input).some((value) => value === '')) {
      status = 'error';
      messageKey = 'invite.incomplete';
      return;
    }

    invite = input;
  });

  async function accept(input: InviteInput) {
    try {
      await app.acceptInvitation(input);
      if (app.error !== null) {
        status = 'error';
        messageKey = localizeInviteError(app.error);
        app.clearError();
        return;
      }
      status = 'done';
      messageKey = 'invite.joined';
    } catch (error) {
      status = 'error';
      messageKey = localizeInviteError(error instanceof Error ? error.message : null);
    }
  }

  async function switchAccount() {
    await app.signOut();
  }

  $effect(() => {
    if (invite === null || status === 'done' || status === 'error') return;
    if (app.session === 'loading') return;
    if (app.session === 'signed-out') {
      status = 'waiting-auth';
      attempted = false;
      return;
    }
    if (app.user !== null && invite.userId !== '' && app.user.id !== invite.userId) {
      status = 'wrong-account';
      return;
    }
    if (attempted) return;
    attempted = true;
    status = 'working';
    messageKey = 'invite.joining';
    void accept(invite);
  });
</script>

<svelte:head><title>{t('invite.pageTitle')} · Neurelium</title></svelte:head>

{#if status === 'waiting-auth'}
  <div class="min-h-dvh bg-background">
    <div class="mx-auto max-w-sm px-4 pt-6">
      <div class="rounded-2xl bg-primary/10 px-4 py-3 text-center text-sm text-primary" role="status">
        <p class="font-semibold">{t('invite.title')}</p>
        <p class="mt-0.5 text-xs opacity-90">{t('invite.signInBanner')}</p>
      </div>
    </div>
    <LoginScreen />
  </div>
{:else if status === 'wrong-account'}
  <div class="mx-auto max-w-md py-16 text-center" aria-live="polite">
    <h1 class="text-3xl font-bold tracking-tight">{t('invite.title')}</h1>
    <p class="mt-3 text-sm text-muted-foreground">
      {t('invite.wrongAccount', { email: app.user?.email ?? '' })}
    </p>
    <div class="mt-6 flex flex-col justify-center gap-2 sm:flex-row">
      <Button onclick={switchAccount} disabled={app.busy}>
        {t('invite.signOutAndSwitch')}
      </Button>
      <Button variant="outline" href="/">{t('invite.go')}</Button>
    </div>
  </div>
{:else}
  <div class="mx-auto max-w-md py-16 text-center" aria-live="polite">
    <h1 class="text-3xl font-bold tracking-tight">{t('invite.title')}</h1>
    {#if status === 'working'}
      <div class="mt-6 flex items-center justify-center gap-2 text-sm text-muted-foreground">
        <LoaderCircle class="size-5 animate-spin" aria-hidden="true" />
        <span>{t(messageKey)}</span>
      </div>
      <p class="mt-2 text-xs text-muted-foreground">{t('invite.wait')}</p>
    {:else}
      <p class="mt-3 text-sm {status === 'error' ? 'text-destructive' : 'text-muted-foreground'}">
        {t(messageKey)}
      </p>
      <Button class="mt-6" href="/">{t('invite.go')}</Button>
    {/if}
  </div>
{/if}
